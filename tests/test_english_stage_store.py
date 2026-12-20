"""단어 단계 기록 저장소와 동기화 병합 규칙 시험 (Node 직접 실행)."""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]

PROLOGUE = """
const window = globalThis;
window.addEventListener = () => {};
const localStorage = {
  _store: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._store, k) ? this._store[k] : null; },
  setItem(k, v) { this._store[k] = String(v); },
  removeItem(k) { delete this._store[k]; },
  clear() { this._store = {}; },
};
const document = { getElementById: () => null, addEventListener: () => {}, readyState: 'complete' };
const navigator = { onLine: true };
"""

HARNESS = r"""
(function () {
  const S = EnglishStageStore;
  const out = {};

  function fresh() {
    localStorage.clear();
    S.reload();
  }

  // 1) 첫 시도 정답: 단계 올림. 직접 입력 정답: 복습 표시.
  fresh();
  S.putRecord('g:apple', { stage: 1, review: false, nextDir: 'ko2en' });
  out.upFromChoice = S.applyFirstResult('g:apple', true, false).stage;
  out.upFromBlank = S.applyFirstResult('g:apple', true, false).stage;
  const reviewRec = S.applyFirstResult('g:apple', true, false);
  out.typingCorrect = { stage: reviewRec.stage, review: reviewRec.review };

  // 2) 첫 시도 오답: 한 단계 내림. 1단계 오답은 1단계 유지.
  fresh();
  S.putRecord('g:dog', { stage: 2, review: false, nextDir: 'ko2en' });
  out.downOnWrong = S.applyFirstResult('g:dog', false, false).stage;
  S.putRecord('g:cat', { stage: 1, review: false, nextDir: 'ko2en' });
  out.floorOnWrong = S.applyFirstResult('g:cat', false, false).stage;

  // 3) 다시 풀어 맞히면 원래 단계 유지, 다시 틀리면 원래보다 한 단계 아래 유지.
  fresh();
  S.putRecord('g:bird', { stage: 3, review: false, nextDir: 'ko2en' });
  S.applyFirstResult('g:bird', false, false); // 3 -> 2 로 내려간 상태
  out.retryCorrectKeeps = S.applyRetryResult('g:bird', true, 3, false).stage;
  fresh();
  S.putRecord('g:fish', { stage: 3, review: false, nextDir: 'ko2en' });
  S.applyFirstResult('g:fish', false, false); // 3 -> 2
  out.retryWrongStaysDown = S.applyRetryResult('g:fish', false, 3, false).stage;

  // 4) 복습 단어는 틀리면 1단계로 돌아갑니다.
  fresh();
  S.putRecord('g:lion', { stage: 3, review: true, nextDir: 'ko2en' });
  const reviewWrong = S.applyFirstResult('g:lion', false, true);
  out.reviewWrong = { stage: reviewWrong.stage, review: reviewWrong.review };

  // 5) 주간 단어 기록은 일반 단어와 나뉘고, 같은 영어 단어는 주간 기록으로 이어집니다.
  fresh();
  const gw = S.keyFor('Planet', false);
  const ww = S.keyFor('planet', true);
  out.keysSeparate = gw !== ww;
  S.putRecord(ww, { stage: 2, review: false, nextDir: 'ko2en' });
  out.weeklyContinues = S.getRecord(S.keyFor('PLANET', true)).stage;
  out.generalUnaffected = S.getRecord(gw).stage;

  // 6) 동기화 병합: 합집합, 더 최근 기록 우선, 동률은 높은 단계 우선.
  const merged = SyncEngine.mergeEnglishStagePayload(
    { schemaVersion: 1, words: { 'g:a': { stage: 1, review: false, nextDir: 'ko2en', updatedAt: 10 }, 'g:b': { stage: 2, review: false, nextDir: 'ko2en', updatedAt: 5 } }, _updated_at: 10 },
    { schemaVersion: 1, words: { 'g:a': { stage: 3, review: true, nextDir: 'en2ko', updatedAt: 20 }, 'g:c': { stage: 1, review: false, nextDir: 'ko2en', updatedAt: 1 } }, _updated_at: 20 }
  );
  out.merge = {
    a: merged.words['g:a'],
    b: merged.words['g:b'],
    c: merged.words['g:c'],
  };

  // 7) 주간 시험 복습 표시: 단계는 유지되고, 단계 갱신 후에도 남으며, 소비하면 지워집니다.
  fresh();
  S.putRecord('w:comet', { stage: 2, review: false, nextDir: 'ko2en' });
  S.markNeedsReview('w:comet');
  out.marked = S.getRecord('w:comet').needsReview;
  const afterStage = S.applyFirstResult('w:comet', true, false);
  out.reviewKeptAcrossStage = afterStage.needsReview;
  out.reviewStageAfter = afterStage.stage;
  S.consumeNeedsReview('w:comet');
  out.reviewConsumed = S.getRecord('w:comet').needsReview;

  // 8) 동기화 병합도 복습 표시를 보존합니다.
  const mergedReview = SyncEngine.mergeEnglishStagePayload(
    { schemaVersion: 1, words: { 'w:x': { stage: 1, review: false, needsReview: true, nextDir: 'ko2en', updatedAt: 30 } }, _updated_at: 30 },
    { schemaVersion: 1, words: { 'w:x': { stage: 1, review: false, nextDir: 'ko2en', updatedAt: 10 } }, _updated_at: 10 }
  );
  out.mergeKeepsReview = mergedReview.words['w:x'].needsReview;

  console.log(JSON.stringify(out));
})();
"""


def _run_report() -> dict:
    sources = [PROLOGUE]
    for rel in ["learning/english/stage-store.js", "learning/sync/sync-engine.js"]:
        sources.append((ROOT / rel).read_text(encoding="utf-8"))
    sources.append(HARNESS)
    with tempfile.NamedTemporaryFile(
        "w", suffix=".js", delete=False, encoding="utf-8"
    ) as f:
        f.write("\n".join(sources))
        script_path = f.name
    try:
        proc = subprocess.run(
            [shutil.which("node") or "node", script_path],
            capture_output=True,
            text=True,
            timeout=30,
        )
    finally:
        Path(script_path).unlink(missing_ok=True)
    if proc.returncode != 0:
        raise RuntimeError(f"stage store harness failed:\n{proc.stdout}\n{proc.stderr}")
    return json.loads(proc.stdout.strip().splitlines()[-1])


@pytest.fixture(scope="module")
def report() -> dict:
    return _run_report()


def test_first_correct_raises_stage_and_typing_correct_marks_review(
    report: dict,
) -> None:
    assert report["upFromChoice"] == 2
    assert report["upFromBlank"] == 3
    assert report["typingCorrect"] == {"stage": 3, "review": True}


def test_first_wrong_lowers_stage_with_floor(report: dict) -> None:
    assert report["downOnWrong"] == 1
    assert report["floorOnWrong"] == 1


def test_retry_correct_keeps_stage_and_retry_wrong_stays_down(report: dict) -> None:
    assert report["retryCorrectKeeps"] == 3
    assert report["retryWrongStaysDown"] == 2


def test_review_wrong_returns_to_first_stage(report: dict) -> None:
    assert report["reviewWrong"] == {"stage": 1, "review": False}


def test_weekly_record_is_separate_but_continues_by_word(report: dict) -> None:
    assert report["keysSeparate"] is True
    assert report["weeklyContinues"] == 2
    assert report["generalUnaffected"] == 1


def test_stage_sync_merge_unions_and_prefers_newer(report: dict) -> None:
    assert report["merge"]["a"]["stage"] == 3
    assert report["merge"]["a"]["review"] is True
    assert report["merge"]["b"]["stage"] == 2
    assert report["merge"]["c"]["stage"] == 1


def test_weekly_test_review_mark_keeps_stage_and_survives_merge(report: dict) -> None:
    assert report["marked"] is True
    assert report["reviewKeptAcrossStage"] is True
    assert report["reviewStageAfter"] == 3
    assert report["reviewConsumed"] is False
    assert report["mergeKeepsReview"] is True
