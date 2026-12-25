"""Origami game data, persistence, sync, and page-contract tests."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ORIGAMI_DIR = ROOT / "games" / "origami"
CORE_PATH = ORIGAMI_DIR / "core.js"
SYNC_PATH = ROOT / "learning" / "sync" / "sync-engine.js"
BACKUP_PATH = ROOT / "learning" / "reward" / "guardian" / "local-backup.js"
STORAGE_KEY = "aidengame.origami.progression"


def _node() -> str:
    executable = shutil.which("node")
    if not executable:
        pytest.skip("node is required for JavaScript contract tests")
    return executable


def _run_node(source: str) -> dict:
    result = subprocess.run(
        [_node(), "-e", source],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert result.returncode == 0, result.stderr or result.stdout
    return json.loads(result.stdout.strip().splitlines()[-1])


def _core_report(body: str) -> dict:
    return _run_node(f"const Core = require({json.dumps(str(CORE_PATH))});\n{body}")


def test_hub_links_origami_as_free_play_not_study_reward() -> None:
    hub = (ROOT / "index.html").read_text(encoding="utf-8")
    page = (ORIGAMI_DIR / "index.html").read_text(encoding="utf-8")

    origami_href = "./games/origami/index.html"
    assert hub.count(origami_href) == 1
    assert 'id="origami-entry-button"' in hub

    play_heading = '<span aria-hidden="true">🎮</span> 놀이</h2>'
    play_section = hub.split(play_heading, 1)[1].split("<!-- 작은 놀이와 실험 -->", 1)[
        0
    ]
    assert origami_href in play_section

    entry_id = hub.index('id="origami-entry-button"')
    entry_start = hub.rfind("<a ", 0, entry_id)
    entry_end = hub.index("</a>", entry_id) + len("</a>")
    entry_card = hub[entry_start:entry_end]
    assert "console-card console-card--origami" in entry_card
    assert 'aria-labelledby="origami-card-title"' in entry_card
    assert "입장하기" in entry_card
    assert "종이접기 놀이" in entry_card
    assert "배·학·비행기를 접어 봐요" in entry_card

    quick_labs = hub.split('<div class="quick-labs-list">', 1)[1]
    assert origami_href not in quick_labs
    assert page.count("../../learning/auth/auth-gate.js") == 1
    assert "study-game-admission.js" not in page
    assert "play-allowance.js" not in page
    for element_id in (
        "model-screen",
        "model-list",
        "game-screen",
        "paper-stage",
        "fold-button",
        "replay-step",
        "completion-screen",
    ):
        assert f'id="{element_id}"' in page


def test_three_models_have_complete_guided_step_data() -> None:
    report = _core_report(
        """
        console.log(JSON.stringify({
          storageKey: Core.STORAGE_KEY,
          models: Core.MODELS.map((model) => ({
            id: model.id,
            name: model.name,
            steps: model.steps.map((step) => ({
              title: step.title,
              instruction: step.instruction,
              hint: step.hint,
              direction: step.direction,
            })),
          })),
        }));
        """
    )

    assert report["storageKey"] == STORAGE_KEY
    assert [model["id"] for model in report["models"]] == ["boat", "crane", "plane"]
    for model in report["models"]:
        assert len(model["steps"]) == 4
        for step in model["steps"]:
            assert step["title"]
            assert step["instruction"]
            assert step["hint"]
            assert step["direction"] in {"up", "down", "left", "right"}


def test_progress_never_decreases_and_device_merge_keeps_furthest_fold() -> None:
    report = _core_report(
        """
        let state = Core.emptyProgress();
        state = Core.recordFold(state, 'boat', 2, 100);
        const replay = Core.recordFold(state, 'boat', 1, 200);
        const local = Core.recordFold(state, 'crane', 2, 300);
        const remote = Core.recordFold(Core.emptyProgress(), 'plane', 3, 400);
        const merged = Core.mergeProgress(local, remote);
        const completed = Core.recordFold(merged, 'boat', 4, 500);
        const corrupted = Core.normalizeProgress({
          progress: { boat: 99, crane: -2, plane: 'bad' },
          completed: ['boat', 'unknown'],
        });
        console.log(JSON.stringify({ replay, merged, completed, corrupted }));
        """
    )

    assert report["replay"]["progress"]["boat"] == 2
    assert report["merged"]["progress"] == {"boat": 2, "crane": 2, "plane": 3}
    assert report["completed"]["progress"]["boat"] == 4
    assert report["completed"]["completed"] == ["boat"]
    assert report["corrupted"]["progress"] == {"boat": 4, "crane": 0, "plane": 0}
    assert report["corrupted"]["completed"] == ["boat"]


def test_sync_engine_registers_origami_and_merges_without_losing_progress() -> None:
    prologue = r"""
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
    harness = r"""
    const local = {
      schemaVersion: 1,
      progress: { boat: 2, crane: 1 },
      completed: [],
      _updated_at: 100,
    };
    const remote = {
      schemaVersion: 1,
      progress: { boat: 1, plane: 3 },
      completed: ['boat'],
      _updated_at: 200,
    };
    const merged = window.SyncEngine.mergeOrigamiProgression(local, remote);
    const corrupted = window.SyncEngine.mergeOrigamiProgression(null, 'bad');
    console.log(JSON.stringify({ merged, corrupted }));
    """
    report = _run_node(
        prologue + "\n" + SYNC_PATH.read_text(encoding="utf-8") + harness
    )

    assert report["merged"]["progress"] == {"boat": 2, "crane": 1, "plane": 3}
    assert report["merged"]["completed"] == ["boat"]
    assert report["merged"]["_updated_at"] == 200
    assert report["corrupted"]["progress"] == {}
    assert report["corrupted"]["completed"] == []
    assert STORAGE_KEY in SYNC_PATH.read_text(encoding="utf-8")


def test_origami_progress_is_included_in_backup_and_restore() -> None:
    report = _run_node(
        f"""
        const Backup = require({json.dumps(str(BACKUP_PATH))});
        const key = {json.dumps(STORAGE_KEY)};
        const values = new Map();
        const storage = {{
          getItem(k) {{ return values.has(k) ? values.get(k) : null; }},
          setItem(k, v) {{ values.set(k, String(v)); }},
          removeItem(k) {{ values.delete(k); }},
          get length() {{ return values.size; }},
          key(index) {{ return Array.from(values.keys())[index] || null; }},
        }};
        storage.setItem(key, JSON.stringify({{
          schemaVersion: 1,
          progress: {{ boat: 2, crane: 0, plane: 1 }},
          completed: [],
        }}));
        const snapshot = Backup.createBackupSnapshot({{ storage }});
        const validated = Backup.validateBackup(snapshot);
        storage.removeItem(key);
        const restored = Backup.restoreBackup(snapshot, {{ storage }});
        console.log(JSON.stringify({{
          present: snapshot.datasets.gameProgress.present,
          saved: snapshot.datasets.gameProgress.data[key],
          valid: validated.valid,
          restored,
          value: JSON.parse(storage.getItem(key)),
        }}));
        """
    )

    assert report["present"] is True
    assert report["saved"]["progress"]["boat"] == 2
    assert report["valid"] is True
    assert report["restored"]["success"] is True
    assert report["value"]["progress"]["plane"] == 1
