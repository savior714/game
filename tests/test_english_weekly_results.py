"""주간 시험 결과의 저장 형식과 동기화 병합 규칙 시험 (Node 직접 실행)."""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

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

MERGE_HARNESS = r"""
(function () {
  const out = {};
  out.merged = SyncEngine.mergeEnglishWeeklyTestResults(
    { schemaVersion: 1, results: [{ setId: 'a', submittedAt: '2026-01-02T00:00:00Z', correct: 5, total: 10 }], _updated_at: 10 },
    { schemaVersion: 1, results: [
      { setId: 'a', submittedAt: '2026-01-02T00:00:00Z', correct: 5, total: 10 },
      { setId: 'b', submittedAt: '2026-01-01T00:00:00Z', correct: 3, total: 10 }
    ], _updated_at: 20 }
  );
  out.count = out.merged.results.length;
  out.order = out.merged.results.map(r => r.setId);
  out.updatedAt = out.merged._updated_at;

  // 예전 배열 형식도 읽는다.
  const legacy = SyncEngine.mergeEnglishWeeklyTestResults(
    [{ setId: 'c', submittedAt: '2026-01-03T00:00:00Z' }],
    []
  );
  out.legacyCount = legacy.results.length;
  out.legacyId = legacy.results[0].setId;

  console.log(JSON.stringify(out));
})();
"""

ENGINE_PROLOGUE = (
    PROLOGUE
    + """
window.SyncEngine = { pushStats: (key, payload) => { window.__pushed = { key, payload }; } };
"""
)

ENGINE_HARNESS = r"""
(function () {
  const out = {};
  WeeklyTestEngine.saveResult({
    setId: 's1', total: 3, correct: 2, submittedAt: '2026-01-01T00:00:00Z',
    results: [{ answer: 'apple', correct: false }]
  });
  const stored = JSON.parse(localStorage.getItem('englishWeeklyTestResultsV1'));
  out.envelope = stored.schemaVersion === 1 && stored.results.length === 1;
  out.pushedKey = window.__pushed && window.__pushed.key;
  out.pushedHasResults = !!(window.__pushed && window.__pushed.payload && window.__pushed.payload.results.length === 1);

  // 예전 배열 형식도 계속 읽힌다.
  localStorage.setItem('englishWeeklyTestResultsV1', JSON.stringify([{ setId: 'old' }]));
  out.legacyRead = WeeklyTestEngine.getResults()[0].setId;

  console.log(JSON.stringify(out));
})();
"""


def _run_node(sources: list[str]) -> dict:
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
        raise RuntimeError(
            f"weekly results harness failed:\n{proc.stdout}\n{proc.stderr}"
        )
    return json.loads(proc.stdout.strip().splitlines()[-1])


def _merge_report() -> dict:
    return _run_node(
        [
            PROLOGUE,
            (ROOT / "learning/sync/sync-engine.js").read_text(encoding="utf-8"),
            MERGE_HARNESS,
        ]
    )


def _engine_report() -> dict:
    return _run_node(
        [
            ENGINE_PROLOGUE,
            (ROOT / "learning/english/weekly-test/weekly-test-engine.js").read_text(
                encoding="utf-8"
            ),
            ENGINE_HARNESS,
        ]
    )


def test_results_merge_unions_sets_and_keeps_newest_first() -> None:
    report = _merge_report()
    assert report["count"] == 2
    assert report["order"] == ["b", "a"]
    assert report["updatedAt"] == 20


def test_results_merge_reads_the_legacy_array_form() -> None:
    report = _merge_report()
    assert report["legacyCount"] == 1
    assert report["legacyId"] == "c"


def test_saving_a_result_writes_an_envelope_and_pushes_it() -> None:
    report = _engine_report()
    assert report["envelope"] is True
    assert report["pushedKey"] == "englishWeeklyTestResultsV1"
    assert report["pushedHasResults"] is True


def test_reading_results_still_accepts_the_legacy_array() -> None:
    assert _engine_report()["legacyRead"] == "old"
