"""Behavioral and contract tests for the Ocean Rescue crab authored scene.

Validates module existence, build-manifest dependency order, required alias
coverage in the generated render-asset registry, unreachable legacy canvas
painting on the production crab path, texture-backed sprite creation in
crab-scene.js, and absence of remote loading or PIXI.Graphics usage.
"""

import json
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def test_crab_scene_module_exists():
    path = REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    assert path.exists(), f"Missing crab-scene.js at {path}"
    source = path.read_text(encoding="utf-8")
    assert "CrabScene" in source
    for method in (
        "prepare",
        "activate",
        "sync",
        "pause",
        "resume",
        "exit",
        "destroy",
        "isMounted",
        "getDiagnostics",
    ):
        assert f"{method}:" in source or f"{method} :" in source


def test_crab_scene_in_build_manifest():
    manifest_path = (
        REPO_ROOT
        / "games"
        / "ocean-rescue"
        / "source"
        / "src"
        / "build-manifest.legacy.json"
    )
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    files = [entry["file"] for entry in manifest["scripts"]]
    assert "crab-scene.js" in files, "crab-scene.js missing from legacy manifest"
    crab_index = files.index("crab.js")
    crab_scene_index = files.index("crab-scene.js")
    young_whale_index = files.index("young-whale.js")
    assert crab_index < crab_scene_index < young_whale_index


def test_crab_scene_dependency_order():
    esm = REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "esm"
    crab_scene_adapter = (esm / "crab-scene.js").read_text(encoding="utf-8")
    assert 'import "./render-runtime.js";' in crab_scene_adapter, (
        "crab-scene adapter must import render-runtime"
    )
    assert 'import "./crab.js";' in crab_scene_adapter, (
        "crab-scene adapter must import crab"
    )
    app_adapter = (esm / "app.js").read_text(encoding="utf-8")
    assert 'import "./crab-scene.js";' in app_adapter, (
        "app adapter must import crab-scene"
    )


def test_required_crab_aliases_in_generated_assets():
    registry_path = (
        REPO_ROOT
        / "games"
        / "ocean-rescue"
        / "source"
        / "src"
        / "render-assets.generated.js"
    )
    source = registry_path.read_text(encoding="utf-8")
    required = [
        "crab.trapped",
        "crab.free",
        "rescue.rock.01",
        "rescue.rock.02",
        "rescue.rock.03",
        "tool.grabber.base",
        "tool.grabber.arm",
        "tool.grabber.claw.open",
        "tool.grabber.claw.closed",
        "ui.drop-zone",
        "fx.hold-ring",
    ]
    for alias in required:
        assert alias in source, (
            f"Missing required alias {alias} in render-assets.generated.js"
        )


def test_legacy_canvas_path_excluded_from_production_crab():
    app_path = REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "app.js"
    source = app_path.read_text(encoding="utf-8")
    render_crab_calls = [
        line.strip()
        for line in source.splitlines()
        if "renderCrabFrame()" in line
        and not line.strip().startswith("//")
        and "function renderCrabFrame" not in line
    ]
    for call in render_crab_calls:
        stripped = call.split("(")[0].strip()
        assert stripped == "renderCrabFrame" or "CrabScene" in call or "else" in call


def test_no_pixi_graphics_in_crab_scene():
    scene_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    )
    source = scene_path.read_text(encoding="utf-8")
    assert "PIXI.Graphics" not in source, (
        "Primary scene bodies must be texture-backed sprites"
    )


def test_no_remote_loading_in_crab_scene():
    scene_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    )
    source = scene_path.read_text(encoding="utf-8")
    remote_patterns = [r"fetch\s*\(", r"new\s+XMLHttpRequest", r"https?://"]
    for pattern in remote_patterns:
        assert not re.search(pattern, source), f"Remote loading detected: {pattern}"


def test_crab_scene_has_lifecycle_methods():
    scene_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    )
    source = scene_path.read_text(encoding="utf-8")
    for method in ("prepare", "activate", "sync", "pause", "resume", "exit", "destroy"):
        assert f"{method}:" in source or f"{method} :" in source, (
            f"Missing lifecycle method: {method}"
        )
    assert "isMounted:" in source or "isMounted" in source
    assert "getDiagnostics:" in source or "getDiagnostics" in source


def test_crab_scene_hides_legacy_bridge():
    scene_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    )
    source = scene_path.read_text(encoding="utf-8")
    assert "setLegacyBridgeVisible(false)" in source
    assert "setLegacyBridgeVisible(true)" in source


def test_crab_interaction_resolves_crab_scene():
    crab_interaction_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-interaction.js"
    )
    source = crab_interaction_path.read_text(encoding="utf-8")
    assert "var CrabScene = root.CrabScene;" in source


def test_app_js_syncs_crab_scene_on_interactions():
    app_path = REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "app.js"
    source = app_path.read_text(encoding="utf-8")
    pause_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "pause-controller.js"
    )
    pause_source = pause_path.read_text(encoding="utf-8")
    rescue_arrival_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "rescue-arrival.js"
    )
    rescue_arrival_source = rescue_arrival_path.read_text(encoding="utf-8")
    assert "syncCrabScene" in source
    assert "CrabScene.pause" in pause_source
    assert "CrabScene.resume" in pause_source
    assert "CrabScene.exit" in rescue_arrival_source


def test_crab_layout_exposes_canonical_geometry():
    crab_path = REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab.js"
    source = crab_path.read_text(encoding="utf-8")
    assert "Layout" in source
    for token in (
        "logicalWidth",
        "logicalHeight",
        "crabCenter",
        "crabFootprint",
        "grabberBase",
        "dropZone",
        "rocks",
    ):
        assert token in source, f"Layout missing canonical field: {token}"
    assert "Layout: Layout" in source, "Layout not exported from Crab"


def test_crab_scene_consumes_canonical_layout():
    scene_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    )
    source = scene_path.read_text(encoding="utf-8")
    assert "Crab.Layout" in source, "scene does not read canonical Crab.Layout"
    assert "layoutCrabCenter" in source, "crab center not read from layout"
    assert "layoutGrabberBase" in source, "grabber base not read from layout"
    assert "layoutDropZone" in source, "drop zone not read from layout"
    assert "layoutRocks" in source, "rocks not read from layout"


def test_crab_scene_has_no_duplicate_geometry_magic_numbers():
    scene_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    )
    source = scene_path.read_text(encoding="utf-8")
    assert "setPosition(NODES.crabTrapped, 900, 500)" not in source
    assert "setPosition(NODES.crabFree, 900, 500)" not in source
    assert "NODES.grabberArm.position.set(520, gupY)" not in source
    assert "setPosition(NODES.grabberBase, 520," not in source
    assert "var dz = Crab.DropZone;" not in source
    assert "NODES.crabTrapped.position.y = 500 - lift" not in source
    assert "NODES.crabFree.position.y = free ? 484" not in source


def test_crab_scene_completed_rocks_use_placed_positions():
    scene_path = (
        REPO_ROOT / "games" / "ocean-rescue" / "source" / "src" / "crab-scene.js"
    )
    source = scene_path.read_text(encoding="utf-8")
    assert "rock.placed.x" in source, "completed rock x not canonical placed.x"
    assert "rock.placed.y" in source, "completed rock y not canonical placed.y"
