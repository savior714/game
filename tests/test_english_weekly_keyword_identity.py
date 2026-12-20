"""
주간 시험 단어(isWeekly) 문제의 출제 대상(rendered/scored target)이
등록한 키워드와 동일한지 검증한다.

production JS(progress-engine.js, words.js, advanced-questions.js, stage-store.js, engine.js)를
Node `vm` 계열로 직접 로드해 실제 문제 생성 코드를 실행한다.
- 주간 단어에는 문장·쇼핑 대화·비슷한 철자 구별 문제를 적용할 수 있다.
  쇼핑 대화는 대화문에 맞는 단어일 때만 나오고, 아니면 문장 문제로 바뀐다.
- 주간 단어 문제의 `word`/`_wordEn`은 선택된 `englishWeeklyWords[].en`과
  동일해야 하며, 방향이 영어→뜻이면 `answer`는 한국어 뜻이어야 한다.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]

PRODUCTION_FILES = [
    "shared/domain/progress-engine.js",
    "learning/english/words.js",
    "learning/english/advanced-questions.js",
    "learning/english/weekly-vocabulary-store.js",
    "learning/english/stage-store.js",
    "learning/english/engine.js",
]

ALLOWED_WEEKLY_TYPES = {
    "kor2word",
    "en2ko",
    "spelling",
    "minimal_pair",
    "sentence",
    "shopping_dialogue",
    "typing",
}

WEEKLY_WORD = "planet"

# engine.js를 직접 실행하기 위한 최소 브라우저 전역 stub
PROLOGUE = """
const window = globalThis;
const localStorage = {
  _store: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._store, k) ? this._store[k] : null; },
  setItem(k, v) { this._store[k] = String(v); },
  removeItem(k) { delete this._store[k]; },
  clear() { this._store = {}; },
};
const document = { getElementById: () => null };
// Node 25의 내장 localStorage가 이 mock을 가리지 않게 한다.
Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true, writable: true });
"""

# production JS를 실제로 호출하고 결과를 JSON으로 출력하는 harness
HARNESS = r"""
(function () {
  var queue = [];
  var queued = false;
  var defaultCounter = 0;
  // 낮은 불일치 결정적 시퀀스: 상수 난수는 makeSpellingChoices의
  // while 루프가 같은 인덱스를 반복 선택해 무한 루프가 될 수 있으므로
  // 호출마다 값이 퍼지도록 한다. 모두 (0,1) 범위를 순회한다.
  function defaultRandom() {
    return ((defaultCounter++ * 0.6180339887498949) % 1);
  }
  function nextRandom() {
    if (queued && queue.length) return queue.shift();
    return defaultRandom();
  }
  Math.random = nextRandom;

  function withRandom(values, fn) {
    queued = true;
    queue.length = 0;
    queue.push.apply(queue, values);
    try { return fn(); } finally { queued = false; queue.length = 0; }
  }

  function resetState() {
    recentQuestions.length = 0;
    wrongPatterns.length = 0;
    weeklyTypeHistory = {};
    localStorage.removeItem('aiden_english_word_stages_v1');
    if (typeof EnglishStageStore !== 'undefined' && EnglishStageStore.reload) EnglishStageStore.reload();
  }

  function setWeekly(words) {
    if (!words.length) {
      WeeklyVocabularyStore.clear();
    } else {
      WeeklyVocabularyStore.hydrateFromRemote({
        setId: '2026-10-02',
        testDate: '2026-10-02',
        title: 'test set',
        items: words.map(function (w) {
          return { answer: w.en, prompt: w.en, ko: w.ko || '', icon: w.icon || '' };
        })
      });
    }
    loadWeeklyWords();
  }

  function forceStage(stage) {
    var key = EnglishStageStore.keyFor('planet', true);
    EnglishStageStore.putRecord(key, { stage: stage, review: false, nextDir: 'ko2en' });
  }

  var FIXTURE = [{ en: 'planet', ko: '행성', icon: '' }];

  function plain(q) {
    return {
      type: q.type,
      word: q.word,
      _wordEn: q._wordEn,
      isWeekly: q.isWeekly,
      answer: q.answer,
      blankIndices: q.blankIndices || null,
      blanks: q.blanks || null,
      id: q.id || null,
      _level: q._level,
    };
  }

  function genWeeklyQuestion(stage, randValues) {
    return withRandom(randValues, function () {
      resetState();
      setWeekly(FIXTURE);
      forceStage(stage);
      return plain(generateQuestion());
    });
  }

  var case1 = genWeeklyQuestion(3, [0.0, 0.0, 0.8, 0.0]);

  var case2 = [];
  var stageSeqs = {
    1: [[0.0, 0.0, 0.1], [0.0, 0.0, 0.4], [0.0, 0.0, 0.9]],
    2: [[0.0, 0.0, 0.1], [0.0, 0.0, 0.5], [0.0, 0.0, 0.99]],
    3: [[0.0, 0.0, 0.8], [0.0, 0.0, 0.1], [0.0, 0.0, 0.99]],
  };
  Object.keys(stageSeqs).forEach(function (stage) {
    stageSeqs[stage].forEach(function (seq) {
      case2.push({ level: Number(stage), q: genWeeklyQuestion(Number(stage), seq) });
    });
  });

  var case3 = [];
  resetState();
  setWeekly(FIXTURE);
  for (var i = 0; i < 12; i++) {
    // 매 반복마다 주간 게이트와 단어 선택만 결정적으로 고정하고 단계를 순환하며,
    // 그 뒤의 유형 선택·빌드 단계는 결정적 기본 난수를 사용한다.
    forceStage((i % 3) + 1);
    case3.push(plain(withRandom([0.0, 0.0], function () { return _generateCandidate(); })));
  }

  var case5 = null;
  withRandom([0.0, 0.0], function () {
    resetState();
    setWeekly(FIXTURE);
    forceStage(3);
    var entry = withRecord(weeklyEntries()[0]);
    var outcome = applyAttemptResult(entry, false, { attempt: 'first', timedOut: false });
    var q = plain(withRandom([0.0, 0.0], function () { return _generateCandidate(); }));
    q.stageAfterWrong = outcome.stageAfter;
    case5 = q;
  });

  var case4 = null;
  withRandom([0.5], function () {
    resetState();
    setWeekly([]);
    case4 = plain(buildQuestion('shopping_dialogue', ['apple', '사과', '🍎', 0], { cat: 'fruits' }));
  });

  console.log(JSON.stringify({ case1: case1, case2: case2, case3: case3, case4: case4, case5: case5 }));
})();
"""


def _node() -> str:
    node = shutil.which("node")
    if not node:
        raise RuntimeError(
            "node 실행 파일을 찾을 수 없습니다. production JS를 직접 실행할 수 없습니다."
        )
    return node


def _run_report() -> dict:
    sources = [PROLOGUE]
    for rel in PRODUCTION_FILES:
        path = ROOT / rel
        if not path.exists():
            raise RuntimeError(f"production 파일을 찾을 수 없습니다: {rel}")
        sources.append(path.read_text(encoding="utf-8"))
    sources.append(HARNESS)
    combined = "\n".join(sources)

    with tempfile.NamedTemporaryFile(
        "w", suffix=".js", delete=False, encoding="utf-8"
    ) as f:
        f.write(combined)
        script_path = f.name
    try:
        proc = subprocess.run(
            [_node(), script_path],
            capture_output=True,
            text=True,
            timeout=60,
        )
    finally:
        Path(script_path).unlink(missing_ok=True)

    if proc.returncode != 0:
        raise RuntimeError(
            "production JS 실행 실패:\n%s\n%s" % (proc.stdout, proc.stderr)
        )
    try:
        report = json.loads(proc.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError) as exc:
        raise RuntimeError(
            "harness 출력을 파싱할 수 없습니다. stdout=%r" % proc.stdout
        ) from exc
    return report


@pytest.fixture(scope="module")
def report() -> dict:
    return _run_report()


def _assert_weekly_contract(q: dict, expected_word: str) -> None:
    msg = "A generated weekly question is not bound to the selected weekly keyword."
    assert q["isWeekly"] is True, msg
    assert q["_wordEn"] == expected_word, msg
    assert q["word"] == expected_word, msg
    # planet은 쇼핑 대화문에 없으므로 쇼핑 대화로 직접 나오지 않고 문장 문제로 바뀝니다.
    assert q["type"] != "shopping_dialogue", msg
    assert q["type"] in ALLOWED_WEEKLY_TYPES, msg
    if q["type"] == "spelling":
        assert q["blankIndices"] is not None and q["blanks"] is not None, msg
        for pos, idx in enumerate(q["blankIndices"]):
            assert 0 <= idx < len(expected_word), msg
            assert q["blanks"][pos]["char"] == expected_word[idx], msg
    elif q["type"] == "en2ko":
        assert q["answer"] == "행성", msg
    else:
        assert q["answer"] == expected_word, msg


def test_weekly_question_bound_to_selected_keyword(report: dict) -> None:
    _assert_weekly_contract(report["case1"], WEEKLY_WORD)


def test_weekly_question_bound_at_every_stage(report: dict) -> None:
    entries = report["case2"]
    assert len(entries) == 9, f"예상 9개(단계당 3개), 실제 {len(entries)}"
    stages_checked = {entry["level"] for entry in entries}
    assert stages_checked == {1, 2, 3}, f"단계 커버리지 부족: {sorted(stages_checked)}"
    for entry in entries:
        _assert_weekly_contract(entry["q"], WEEKLY_WORD)


def test_weekly_type_rotation_stays_within_allowed_types(report: dict) -> None:
    questions = report["case3"]
    assert len(questions) >= 12
    types = set()
    for q in questions:
        _assert_weekly_contract(q, WEEKLY_WORD)
        types.add(q["type"])
    assert types <= ALLOWED_WEEKLY_TYPES, (
        f"주간 유형 순환이 허용 집합을 벗어남: {types}"
    )
    assert len(types) >= 3, f"단계 순환에도 유형 다양성이 부족함: {types}"


def test_weekly_wrong_result_lowers_stage_and_stays_bound(report: dict) -> None:
    q = report["case5"]
    _assert_weekly_contract(q, WEEKLY_WORD)
    assert q["stageAfterWrong"] == 2, (
        "주간 단어 첫 시도 오답은 단계를 한 단계 내려야 함"
    )


def test_ordinary_shopping_dialogue_preserved(report: dict) -> None:
    q = report["case4"]
    assert q is not None
    assert q["type"] == "shopping_dialogue", "일반 단어 shopping_dialogue 생성이 제거됨"
    assert q["word"] == "apple"
    assert q["answer"], "일반 shopping_dialogue 정답이 비어있음"
