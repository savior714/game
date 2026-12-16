"""영어 문제 유형 적격성 - 본문 누수와 자료 없는 특수 유형 차단 검증.

production JS(engine.js, advanced-questions.js, weekly-vocabulary-store.js,
weekly-word-definitions.js, stage-store.js, words.js)를 Node vm 실행 틀로 직접 돌려 확인합니다.

- 주간 단어의 설명이 단어 자신과 같으면 그 단어를 본문으로 쓰지 않습니다.
  (engine.js의 뜻 정리와 weekly-word-definitions.js의 정의 채우기가 모두 해당)
- 비슷한 철자 구별 문제는 철자가 비슷한 오답 3개를 만들 수 있을 때만 나옵니다.
- 주간 단어의 특수 유형(비슷한 철자·문장·쇼핑 대화)은 stage 2부터만 나옵니다.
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
    "learning/english/words.js",
    "learning/english/advanced-questions.js",
    "learning/english/weekly-vocabulary-store.js",
    "learning/english/stage-store.js",
    "learning/english/engine.js",
    "learning/english/weekly-word-definitions.js",
]

PROLOGUE = """
const window = globalThis;
const localStorage = {
  _store: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._store, k) ? this._store[k] : null; },
  setItem(k, v) { this._store[k] = String(v); },
  removeItem(k) { delete this._store[k]; },
  clear() { this._store = {}; },
};
// 실행 환경이 자체 localStorage를 노출해도 시험용 저장소를 쓰게 고정합니다.
Object.defineProperty(window, 'localStorage', { value: localStorage, configurable: true, writable: true });
const document = { getElementById: () => null };
"""

HARNESS = r"""
(function () {
  // 시험마다 같은 결과가 나오도록 난수를 고정합니다.
  var seed = 42;
  var realRandom = Math.random;
  Math.random = function () {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  function setWeekly(items) {
    var setId = '2026-12-16';
    WeeklyVocabularyStore.saveLocalMutation({
      schemaVersion: 1,
      setId: setId,
      testDate: setId,
      title: 'test',
      items: items.map(function (it) {
        return WeeklyVocabularyStore.createItem(setId, it);
      }),
    });
    loadWeeklyWords();
  }
  function forceStage(en, stage) {
    EnglishStageStore.putRecord(EnglishStageStore.keyFor(en, true), {
      stage: stage, review: false, nextDir: 'ko2en'
    });
  }
  function typeCounts(entry, times) {
    var counts = {};
    for (var i = 0; i < times; i++) {
      var q = buildQuestionForEntry(withRecord(entry));
      counts[q.type] = (counts[q.type] || 0) + 1;
      var prompt = String(q.main || q.hint || q.koHint || '');
      if (prompt.toLowerCase() === String(q.answer || '').toLowerCase()) {
        counts.selfAnswer = (counts.selfAnswer || 0) + 1;
      }
    }
    return counts;
  }

  // 1. 설명이 단어 자신인 주간 단어 (화면에 정답이 그대로 보였던 경우)
  setWeekly([{ word: 'washbasin', academyDescription: 'washbasin', ko: '', icon: '' }]);
  forceStage('washbasin', 2);
  var brokenPrompt = typeCounts(weeklyEntries()[0], 300);

  // 2. 정상 주간 단어, 새 단어 단계
  setWeekly([{ word: 'planet', academyDescription: '', ko: '행성', icon: '' }]);
  forceStage('planet', 1);
  var stage1 = typeCounts(weeklyEntries()[0], 300);

  // 3. 정상 주간 단어, 단계 3
  forceStage('planet', 3);
  var stage3 = typeCounts(weeklyEntries()[0], 300);

  // 4. 뜻은 있지만 철자가 비슷한 단어가 없는 주간 단어, 단계 3
  setWeekly([{ word: 'intetnashial', academyDescription: '', ko: '창자의', icon: '' }]);
  forceStage('intetnashial', 3);
  var noCandidates = typeCounts(weeklyEntries()[0], 300);

  // 5. 영어 설명만 있는 주간 단어: 정답이 한국어가 아니므로 영어→뜻 방향이 나오면 안 됨
  setWeekly([{ word: 'curiosity', academyDescription: 'a strong desire to know or learn', ko: '', icon: '' }]);
  forceStage('curiosity', 1);
  var englishOnlyStage1 = typeCounts(weeklyEntries()[0], 200);

  // 6. 한국어 뜻이 있으면 영어→뜻 방향이 나올 수 있음
  setWeekly([{ word: 'curiosity', academyDescription: 'a strong desire to know or learn', ko: '호기심', icon: '' }]);
  forceStage('curiosity', 1);
  var koreanStage1 = typeCounts(weeklyEntries()[0], 200);

  // 7. 정답이 여러 개인 대화문: 다른 정답은 보기에 나오면 안 됨
  var dialogueChoices = {};
  for (var d = 0; d < 200; d++) {
    var dq = buildQuestion('shopping_dialogue', ['long', '긴', '', 7], { cat: 'clothing' });
    dq.choices.forEach(function (c) { dialogueChoices[c] = true; });
  }
  var multiAnswerLeak = ['short', 'tight', 'loose'].filter(function (w) { return dialogueChoices[w]; });

  // 5. 주간 단어 설명이 일반 단어 문제까지 덮지 않는지
  setWeekly([{ word: 'apple', academyDescription: 'a round fruit with red or green skin', ko: '사과', icon: '' }]);
  var appleGeneral = buildQuestion('kor2word', ['apple', '사과', '🍎', 1], { cat: 'fruits' }).main;
  var appleWeekly = buildQuestion('kor2word', ['apple', '사과', '🍎', 1], { cat: 'fruits', isWeekly: true }).main;

  Math.random = realRandom;
  console.log(JSON.stringify({
    brokenPrompt: brokenPrompt,
    stage1: stage1,
    stage3: stage3,
    noCandidates: noCandidates,
    englishOnlyStage1: englishOnlyStage1,
    koreanStage1: koreanStage1,
    multiAnswerLeak: multiAnswerLeak,
    appleGeneral: appleGeneral,
    appleWeekly: appleWeekly,
  }));
})();
"""

SPECIAL_TYPES = {"minimal_pair", "sentence", "shopping_dialogue"}


def _node() -> str:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node 실행 파일을 찾을 수 없습니다.")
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
        raise RuntimeError(f"production JS 실행 실패:\n{proc.stdout}\n{proc.stderr}")
    return json.loads(proc.stdout.strip().splitlines()[-1])


@pytest.fixture(scope="module")
def report() -> dict:
    return _run_report()


def test_word_used_as_description_never_becomes_the_prompt(report: dict) -> None:
    counts = report["brokenPrompt"]
    assert "selfAnswer" not in counts, f"본문에 정답이 그대로 나옴: {counts}"
    assert set(counts) == {"spelling"}, f"본문 없이 낼 수 있는 유형은 철자뿐: {counts}"


def test_special_types_wait_until_stage2(report: dict) -> None:
    counts = report["stage1"]
    leaked = SPECIAL_TYPES & set(counts)
    assert not leaked, f"새 단어(stage 1)에 특수 유형이 나옴: {counts}"


def test_special_types_still_appear_at_stage3(report: dict) -> None:
    counts = report["stage3"]
    assert "minimal_pair" in counts, (
        f"stage 3에서는 비슷한 철자 문제가 나와야 함: {counts}"
    )
    assert "sentence" not in counts, (
        f"주간 단어에 문장 유형을 쓰면 의미 없는 문장이 나옴: {counts}"
    )


def test_weekly_definition_does_not_leak_into_general_questions(report: dict) -> None:
    assert report["appleGeneral"] == "사과", "일반 단어 본문이 학원 설명으로 덮임"
    assert report["appleWeekly"] == "a round fruit with red or green skin", (
        "주간 단어 문제는 학원 설명을 써야 함"
    )


def test_minimal_pair_requires_similar_spelling_candidates(report: dict) -> None:
    counts = report["noCandidates"]
    assert "minimal_pair" not in counts, f"비슷한 철자 오답이 없는데 출제됨: {counts}"


def test_english_only_meaning_never_uses_en2ko(report: dict) -> None:
    counts = report["englishOnlyStage1"]
    assert "en2ko" not in counts, (
        f"한국어 뜻이 없는데 영어→뜻 문제가 나옴(정답이 한국어가 아님): {counts}"
    )


def test_korean_meaning_allows_en2ko(report: dict) -> None:
    counts = report["koreanStage1"]
    assert "en2ko" in counts, f"한국어 뜻이 있으면 영어→뜻 방향이 나와야 함: {counts}"


def test_multi_answer_dialogue_excludes_other_answers(report: dict) -> None:
    assert report["multiAnswerLeak"] == [], (
        f"같은 대화문에서 정답이 될 수 있는 단어가 보기에 나옴: {report['multiAnswerLeak']}"
    )
