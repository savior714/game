"""Origami artwork, audio, and refactored page-wiring contract tests."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ORIGAMI_DIR = ROOT / "games" / "origami"
CORE_PATH = ORIGAMI_DIR / "core.js"
ART_PATH = ORIGAMI_DIR / "art.js"
AUDIO_PATH = ORIGAMI_DIR / "audio.js"
PAGE_PATH = ORIGAMI_DIR / "index.html"
STYLES_PATH = ORIGAMI_DIR / "styles.css"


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


def _art_report(body: str) -> dict:
    return _run_node(
        f"const Art = require({json.dumps(str(ART_PATH))});\n"
        f"const Core = require({json.dumps(str(CORE_PATH))});\n{body}"
    )


def test_art_builds_valid_svg_for_every_model_and_step() -> None:
    report = _art_report(
        """
        const scenes = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step <= model.steps.length; step += 1) {
            const svg = Art.paperArt(model.id, step, { uid: `t-${model.id}-${step}` });
            const guided = Art.paperArt(model.id, step, { uid: `g-${model.id}-${step}` });
            const plain = Art.paperArt(model.id, step, { uid: `p-${model.id}-${step}`, guide: false });
            scenes.push({
              model: model.id,
              step,
              svg,
              hasGuide: guided.includes('class="fold-guide"'),
              plainHasGuide: plain.includes('class="fold-guide"'),
            });
          }
        }
        console.log(JSON.stringify({
          scenes,
          unknown: Art.paperArt('unknown', 0),
          final: Art.finalArt('boat', { uid: 'fin-boat' }),
        }));
        """
    )

    assert report["unknown"] == ""
    assert len(report["scenes"]) == 15  # 3 models x (4 steps + final)
    for scene in report["scenes"]:
        svg = scene["svg"]
        assert svg.startswith("<svg"), scene
        assert 'viewBox="0 0 360 360"' in svg
        assert 'class="origami-art"' in svg
        assert "http" not in svg  # no external references
        assert f'id="paper-t-{scene["model"]}-{scene["step"]}"' in svg
        is_final = scene["step"] == 4
        if is_final:
            assert 'class="flap"' not in svg
            assert 'class="fold-guide"' not in svg
        else:
            assert 'class="flap"' in svg
            assert 'class="flap-shade"' in svg
            assert scene["hasGuide"] is True
            assert scene["plainHasGuide"] is False
    assert 'class="fold-guide"' not in report["final"]
    assert 'class="flap"' not in report["final"]


def test_flap_transform_collapses_toward_centre_line() -> None:
    report = _art_report(
        """
        console.log(JSON.stringify({
          hBottom: Art.flapTransform('h-bottom', 0.5),
          hTop: Art.flapTransform('h-top', 0.25),
          vLeft: Art.flapTransform('v-left', 0.5),
          vRight: Art.flapTransform('v-right', 0),
          vBoth: Art.flapTransform('v-both', 0.75),
          flat: Art.flapTransform('h-bottom', 1),
        }));
        """
    )

    assert "scale(1 0.5)" in report["hBottom"]
    assert "scale(1 0.25)" in report["hTop"]
    assert "scale(0.5 1)" in report["vLeft"]
    assert "scale(0 1)" in report["vRight"]
    assert "scale(0.75 1)" in report["vBoth"]
    assert report["flat"] == ""
    for transform in report.values():
        if transform:
            assert "translate(180 180)" in transform
            assert "translate(-180 -180)" in transform


def test_core_fold_geometry_palette_and_praise_are_complete() -> None:
    report = _run_node(
        f"const Core = require({json.dumps(str(CORE_PATH))});\n"
        """
        console.log(JSON.stringify({
          modes: Core.FOLD_MODES,
          praise: Core.PRAISE,
          models: Core.MODELS.map((model) => ({
            id: model.id,
            accent: model.accent,
            folds: model.steps.map((step) => step.fold),
            stepCount: Core.stepCount(model.id),
            firstStep: Core.getStep(model.id, 0).title,
            outOfRange: Core.getStep(model.id, 99),
          })),
        }));
        """
    )

    assert set(report["modes"]) == {"h-bottom", "h-top", "v-left", "v-right", "v-both"}
    assert len(report["praise"]) >= 4
    assert all(line for line in report["praise"])
    assert [model["id"] for model in report["models"]] == ["boat", "crane", "plane"]
    for model in report["models"]:
        assert model["accent"].startswith("#")
        assert model["stepCount"] == 4
        assert model["firstStep"]
        assert model["outOfRange"] is None
        assert len(model["folds"]) == 4
        for fold in model["folds"]:
            assert fold in report["modes"]


def test_audio_is_safe_without_audio_context() -> None:
    report = _run_node(
        f"const Audio = require({json.dumps(str(AUDIO_PATH))});\n"
        """
        Audio.fold(); Audio.success(); Audio.complete();
        Audio.error(); Audio.click(); Audio.unlock();
        const before = Audio.isMuted();
        Audio.setMuted(true);
        const muted = Audio.isMuted();
        Audio.fold();
        Audio.setMuted(false);
        console.log(JSON.stringify({
          before, muted, after: Audio.isMuted(), key: Audio.MUTE_KEY,
        }));
        """
    )

    assert report["before"] is False
    assert report["muted"] is True
    assert report["after"] is False
    assert report["key"] == "aidengame.origami.muted"


def test_page_wires_new_modules_and_keeps_contract_ids() -> None:
    page = PAGE_PATH.read_text(encoding="utf-8")

    assert page.count("../../learning/auth/auth-gate.js") == 1
    assert "study-game-admission.js" not in page
    assert "play-allowance.js" not in page
    for script in (
        "./core.js",
        "./art.js",
        "./audio.js",
        "../../shared/ui/read-aloud.js",
    ):
        assert script in page
    for element_id in (
        "model-screen",
        "model-list",
        "game-screen",
        "paper-stage",
        "fold-button",
        "replay-step",
        "completion-screen",
        "sound-button",
        "read-step",
        "step-dots",
        "direction-chip",
        "confetti",
    ):
        assert f'id="{element_id}"' in page


def test_styles_cover_new_components_and_motion_safety() -> None:
    styles = STYLES_PATH.read_text(encoding="utf-8")

    for selector in (
        ".step-dots",
        ".step-dot",
        ".direction-chip",
        ".confetti-canvas",
        ".model-card__dots",
        ".model-card__dot",
        ".origami-sound-button",
        ".origami-header-actions",
        ".fold-guide",
    ):
        assert selector in styles
    assert "prefers-reduced-motion" in styles
    assert ":focus-visible" in styles
    assert "touch-action: none" in styles
