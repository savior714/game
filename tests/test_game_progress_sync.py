"""게임 진행 저장의 동기화 병합 규칙 시험 (Node 직접 실행)."""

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

HARNESS = r"""
(function () {
  const out = {};

  // 완료 미션은 두 기기의 합집합으로, 새 미션 배지는 남긴다.
  const merged = SyncEngine.mergeOceanRescueProgression(
    { schemaVersion: 1, completedMissionIds: ['sea-turtle'], newMissionIds: [] },
    { schemaVersion: 1, completedMissionIds: ['crab'], newMissionIds: ['crab'] }
  );
  out.completed = merged.completedMissionIds;
  out.fresh = merged.newMissionIds;

  // 같은 값은 한 번만.
  const deduped = SyncEngine.mergeOceanRescueProgression(
    { completedMissionIds: ['a', 'a'] },
    { completedMissionIds: ['a'] }
  );
  out.deduped = deduped.completedMissionIds;

  // 손상된 값은 빈 목록으로 안전하게.
  const corrupted = SyncEngine.mergeOceanRescueProgression(null, 'nope');
  out.corrupted = {
    completed: corrupted.completedMissionIds,
    fresh: corrupted.newMissionIds
  };

  console.log(JSON.stringify(out));
})();
"""


def _run_report() -> dict:
    sources = [
        PROLOGUE,
        (ROOT / "learning/sync/sync-engine.js").read_text(encoding="utf-8"),
        HARNESS,
    ]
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
            f"game progress sync harness failed:\n{proc.stdout}\n{proc.stderr}"
        )
    return json.loads(proc.stdout.strip().splitlines()[-1])


def test_ocean_rescue_progress_merges_as_a_union() -> None:
    report = _run_report()
    assert report["completed"] == ["sea-turtle", "crab"]
    assert report["fresh"] == ["crab"]


def test_ocean_rescue_progress_merge_dedupes_and_survives_corruption() -> None:
    report = _run_report()
    assert report["deduped"] == ["a"]
    assert report["corrupted"] == {"completed": [], "fresh": []}
