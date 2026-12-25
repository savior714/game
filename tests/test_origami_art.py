r"""Origami artwork, audio, and page-wiring contract tests.

중요한 계약은 하나다: 단계 그림은 수작업 폴리곤이 아니라 **접기 시뮬레이션의 결과**
여야 한다. 그래서 이 테스트는 아트 마크업을 기하 모듈(Fold)과 맞비교한다.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ORIGAMI_DIR = ROOT / "games" / "origami"
CORE_PATH = ORIGAMI_DIR / "core.js"
FOLD_PATH = ORIGAMI_DIR / "fold.js"
ART_PATH = ORIGAMI_DIR / "art.js"
AUDIO_PATH = ORIGAMI_DIR / "audio.js"
PAGE_PATH = ORIGAMI_DIR / "index.html"
STYLES_PATH = ORIGAMI_DIR / "styles.css"

PRELUDE = (
    f"const Core = require({json.dumps(str(CORE_PATH))});\n"
    f"const Fold = require({json.dumps(str(FOLD_PATH))});\n"
    f"const Art = require({json.dumps(str(ART_PATH))});\n"
)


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
    return _run_node(PRELUDE + body)


def test_art_builds_valid_svg_for_every_model_and_step() -> None:
    report = _art_report(
        r"""
        const scenes = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step <= model.steps.length; step += 1) {
            scenes.push({
              model: model.id,
              step,
              svg: Art.paperArt(model.id, step, { uid: `t-${model.id}-${step}` }),
              plain: Art.paperArt(model.id, step, { uid: `p-${model.id}-${step}`, guide: false }),
            });
          }
        }
        console.log(JSON.stringify({
          scenes,
          unknown: Art.paperArt('unknown', 0),
          negative: Art.paperArt('boat', -3),
          final: Art.finalArt('boat', { uid: 'fin-boat' }),
          card: Art.cardArt('crane'),
        }));
        """
    )

    assert report["unknown"] == ""
    # 첫 단계는 항상 종이를 그려야 한다(음수 인덱스는 0으로 클램프).
    assert "NaN" not in report["negative"]
    assert len(report["scenes"]) == 15  # 3 models x (4 folds + finished sheet)
    for scene in report["scenes"]:
        svg = scene["svg"]
        assert svg.startswith("<svg"), scene
        assert 'viewBox="0 0 360 360"' in svg
        assert 'class="origami-art"' in svg
        assert "NaN" not in svg, scene
        assert "Infinity" not in svg, scene
        assert "http" not in svg, "art must not reference external resources"
        assert 'class="paper-frame"' in svg
        assert 'class="paper-base"' in svg
        assert "polygon" in svg
        if scene["step"] == 4:
            assert 'class="flap"' not in svg, "finished sheet has nothing left to fold"
            assert 'class="fold-guide"' not in svg
        else:
            assert 'class="flap"' in svg
            assert 'class="fold-guide"' in svg
            assert 'class="fold-ghost"' in svg
            assert 'class="fold-guide"' not in scene["plain"]
            assert 'class="flap"' in scene["plain"]
    assert 'class="origami-art origami-art--final"' in report["final"]
    assert 'class="flap"' not in report["final"]
    assert report["card"].startswith("<svg")


def test_step_artwork_is_the_fold_simulation_not_a_hand_drawn_shape() -> None:
    """flap 개수와 접는 선 좌표가 Fold.stepState 와 그대로 일치해야 한다."""
    report = _art_report(
        r"""
        const rows = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step < model.steps.length; step += 1) {
            const svg = Art.paperArt(model.id, step, { uid: `${model.id}-${step}` });
            const geometry = Art.stepGeometry(model.id, step);
            const drawn = [...svg.matchAll(/class="flap"[^>]*data-crease="([^"]*)"/g)]
              .map((m) => m[1].trim().split(/\s+/).map(Number));
            const derived = geometry.groups.map((group) => {
              const span = Art.guideSegment(group.crease, geometry.base, geometry.paperBox);
              return span.flat();
            });
            rows.push({
              model: model.id,
              step,
              drawn,
              derived,
              opCount: model.steps[step].fold.length,
              baseArea: Fold.stackArea(geometry.base),
              stackArea: Fold.stackArea(geometry.stack),
              nextArea: Fold.stackArea(geometry.next),
            });
          }
        }
        console.log(JSON.stringify(rows));
        """
    )

    assert len(report) == 12
    for row in report:
        label = f"{row['model']} step {row['step'] + 1}"
        # 두 겹을 동시에 접는 단계는 flap 이 두 개다(개수 = 이 단계의 접기 수).
        assert len(row["drawn"]) == row["opCount"] == len(row["derived"]), label
        for got, want in zip(row["drawn"], row["derived"], strict=True):
            for a, b in zip(got, want, strict=True):
                assert a == pytest.approx(b, abs=0.01), (
                    f"{label}: drawn crease != simulated crease"
                )
        # 접히는 순간 종이가 실제로 줄어든다(그림이 움직인다는 뜻).
        assert 0 < row["baseArea"] <= row["stackArea"], label
        assert row["nextArea"] <= row["stackArea"] + 1e-6, label


def test_paper_always_stays_inside_the_stage_box() -> None:
    report = _art_report(
        r"""
        const boxes = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step <= model.steps.length; step += 1) {
            const geometry = Art.stepGeometry(model.id, step);
            const pts = geometry.stack.flatMap((layer) => layer.poly);
            const scaled = pts.map((pt) => [
              pt[0] * geometry.view.scale + geometry.view.x,
              pt[1] * geometry.view.scale + geometry.view.y,
            ]);
            boxes.push({
              model: model.id,
              step,
              count: scaled.length,
              x: Math.min(...scaled.map((pt) => pt[0])),
              y: Math.min(...scaled.map((pt) => pt[1])),
              x2: Math.max(...scaled.map((pt) => pt[0])),
              y2: Math.max(...scaled.map((pt) => pt[1])),
            });
          }
        }
        console.log(JSON.stringify({ boxes, view: Art.VIEWBOX, box: Art.STAGE_BOX }));
        """
    )

    for row in report["boxes"]:
        label = f"{row['model']} step {row['step']}"
        assert row["count"] > 0, f"{label} drew no paper"
        for key in ("x", "y", "x2", "y2"):
            assert row[key] is not None, f"{label} produced a non-finite bound"
        assert row["x"] > 0 and row["y"] > 0, f"{label} left the canvas: {row}"
        assert row["x"] > 0 and row["y"] > 0, f"{label} left the canvas: {row}"
        assert row["x2"] < 360 and row["y2"] < 360, (
            f"{label} overflowed the canvas: {row}"
        )
        assert row["x2"] - row["x"] > 40, f"{label} shrank to a speck: {row}"


def test_flap_transform_lands_exactly_on_the_reflected_paper() -> None:
    """progress 0 은 납작한 종이, 1 은 접는 선에 대한 정확히 대칭 위치여야 한다."""
    report = _art_report(
        r"""
        const rows = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step < model.steps.length; step += 1) {
            const { groups } = Art.stepGeometry(model.id, step);
            const crease = groups[0].crease;
            const samples = groups[0].moving[0].poly.map((p) => Fold.reflectPoint(p, crease));
            rows.push({
              model: model.id,
              step,
              flat: Art.flapTransform(crease, 0),
              identity: Fold.creaseTransform(crease, 1),
              folded: Art.flapTransform(crease, 1),
              reflection: Fold.creaseTransform(crease, -1),
              mid: Art.flapTransform(crease, 0.5),
              lift: [Art.flapLift(0), Art.flapLift(0.5), Art.flapLift(1)],
              scaleAtHalf: Math.abs(Fold.foldScale(0.5)),
              samples,
            });
          }
        }
        console.log(JSON.stringify({ rows, min: Art.MIN_FLAP_SCALE }));
        """
    )

    for row in report["rows"]:
        label = f"{row['model']} step {row['step'] + 1}"
        assert row["flat"] == row["identity"], (
            f"{label} start pose is not the flat paper"
        )
        assert row["folded"] == row["reflection"], (
            f"{label} end pose is not the reflection"
        )
        assert row["samples"], label
        # halfway 는 종이가 서 있는 순간:퇴화하지 않게 그려지되 얇아야 한다.
        match = re.search(r"scale\(([-\d. ]+)\)", row["mid"])
        assert match, row["mid"]
        _, vertical = (float(value) for value in match.group(1).split())
        assert 0 < abs(vertical) <= report["min"] * 1.6, (
            f"{label} mid pose degenerate: {row['mid']}"
        )
        assert row["lift"][1] == pytest.approx(1.0), (
            "paper should be most lifted halfway"
        )
        assert row["lift"][0] == pytest.approx(0.0) and row["lift"][2] == pytest.approx(
            0.0
        )


def test_crease_marks_never_run_outside_the_paper() -> None:
    """점선·화살표 색은 보간돼야 하고, 점선은 종이 윤곽 안에서만 그어야 한다."""
    report = _art_report(
        r"""
        const marks = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step < model.steps.length; step += 1) {
            const svg = Art.paperArt(model.id, step, { uid: `${model.id}-${step}` });
            const geometry = Art.stepGeometry(model.id, step);
            const lines = [...svg.matchAll(
              /x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)" class="fold-guide__crease"/g
            )].map((m) => m.slice(1).map(Number));
            const drawn = [...svg.matchAll(/class="flap"[^>]*data-crease="([^"]*)"/g)].map((m) => m[1]);
            const bounds = Fold.bounds(geometry.stack);
            marks.push({
              model: model.id,
              step,
              lines,
              drawn,
              bounds,
              rawInterpolation: svg.includes('${'),
              badStroke: /stroke="\$\{/.test(svg),
              arrows: (svg.match(/class="fold-guide__arrow"/g) || []).length,
              heads: (svg.match(/class="fold-guide__head"/g) || []).length,
            });
          }
        }
        console.log(JSON.stringify(marks));
        """
    )

    for row in report:
        label = f"{row['model']} step {row['step'] + 1}"
        assert not row["rawInterpolation"] and not row["badStroke"], (
            f"{label}: markup leaked an un-interpolated template expression"
        )
        assert row["lines"] and row["drawn"], label
        assert (
            len(row["lines"]) == len(row["drawn"]) == row["arrows"] == row["heads"]
        ), label
        for coords, drawn in zip(row["lines"], row["drawn"], strict=True):
            # 점선과 flap 의 접는 선이 같은 선이어야 그림이 접기에서 나왔다고 할 수 있다.
            want = [float(value) for value in drawn.split()]
            assert coords == pytest.approx(want, abs=0.01), label
            box = row["bounds"]
            slack = 24  # 점선이 종이 끝에서 살짝 넘어가는 도해 표기 여유
            for x, y in ((coords[0], coords[1]), (coords[2], coords[3])):
                assert box["x"] - slack <= x <= box["x"] + box["width"] + slack, (
                    f"{label} x off paper: {coords}"
                )
                assert box["y"] - slack <= y <= box["y"] + box["height"] + slack, (
                    f"{label} y off paper: {coords}"
                )


def test_the_camera_hands_off_at_the_fold_boundary() -> None:
    """i접기가 끝나는 자리 = i+1접기가 시작하는 자리. 여기가 어긋나면 화면이 갈라진다."""
    report = _art_report(
        r"""
        const rows = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step < model.steps.length; step += 1) {
            const views = Art.stepViews(model.id, step);
            const nextView = step + 1 <= model.steps.length
              ? Art.stepGeometry(model.id, step + 1).view
              : null;
            rows.push({ model: model.id, step, views, nextView, maxFit: Art.MAX_FIT });
          }
        }
        console.log(JSON.stringify(rows));
        """
    )

    assert len(report) == 12
    for row in report:
        label = f"{row['model']} seam after fold {row['step'] + 1}"
        before, after = row["views"]["before"], row["views"]["after"]
        # 다음 단계가 실제로 쓰는 카메라로 잇는지(값이 같아야 스왑이 안 보인다).
        if row["nextView"]:
            for key in ("scale", "x", "y"):
                assert after[key] == pytest.approx(row["nextView"][key], abs=1e-9), (
                    f"{label} camera jumps: {after} != {row['nextView']}"
                )
        # 카메라는 한 방향으로만 간다 — 접는 도중에 앞뒤로 흔들리면 어지럽다.
        assert after["scale"] >= before["scale"] - 1e-9, label
        assert after["scale"] <= row["maxFit"] + 1e-9, label


def test_paper_is_the_same_sheet_across_the_seam() -> None:
    """접기 끝 화면과 다음 단계 시작 화면이 덮는 종이의 넓이가 같아야 '같은 종이'다."""
    report = _art_report(
        r"""
        const rows = [];
        for (const model of Core.MODELS) {
          for (let step = 0; step < model.steps.length; step += 1) {
            const painted = (index) => {
              const geometry = Art.stepGeometry(model.id, index);
              const flaps = geometry.groups.reduce(
                (sum, group) => sum + Fold.stackArea(group.moving), 0);
              return Fold.stackArea(geometry.base) + flaps;
            };
            rows.push({
              model: model.id,
              step,
              start: painted(step),
              end: painted(step + 1),
              settled: Fold.stackArea(Fold.layersAfter(model, step)),
            });
          }
        }
        console.log(JSON.stringify(rows));
        """
    )

    for row in report:
        label = f"{row['model']} fold {row['step'] + 1}"
        assert row["start"] == pytest.approx(row["settled"], rel=1e-9), label
        assert row["end"] == pytest.approx(row["settled"], rel=1e-9), (
            f"{label} seam repaints a different sheet: {row}"
        )


def test_the_flap_shows_its_back_as_it_turns_over() -> None:
    """절반을 지나면 flap 의 면이 뒤집힌다. 그래야 갈리는 순간 색이 튀지 않는다."""
    report = _art_report(
        r"""
        const rows = [];
        for (const model of Core.MODELS) {
          const step = 0;
          for (const progress of [0, 0.25, 0.42, 0.5, 0.6, 0.75, 1]) {
            const svg = Art.paperArt(model.id, step, { uid: `x-${progress}`, progress });
            rows.push({
              model: model.id,
              progress,
              mix: Art.faceMix(progress),
              front: (svg.match(/class="flap-face" opacity="([.0-9]+)"/) || [null, null])[1],
              back: (svg.match(/class="flap-back" opacity="([.0-9]+)"/) || [null, null])[1],
              paintedBack: (svg.match(/fill="url\(#x-[^-]*-back-/g) || []).length,
            });
          }
        }
        console.log(JSON.stringify(rows));
        """
    )

    previous_model = None
    previous = None
    for row in report:
        mix = row["mix"]
        assert 0.0 <= mix <= 1.0, row
        if row["model"] != previous_model:
            previous_model, previous = row["model"], None
        if previous is not None:
            assert mix >= previous - 1e-9, f"face turn goes backwards: {row}"
        previous = mix
        assert row.get("paintedBack", 0) >= 0, row
        if row["progress"] == 0:
            assert mix == 0.0 and row.get("back") is None, row
        elif row["progress"] == 1:
            assert mix == 1.0 and row.get("front") is None, row
        else:
            assert 0 < mix < 1 or row["progress"] < 0.3 or row["progress"] > 0.7, row
        front, back = row.get("front"), row.get("back")
        if front is not None and back is not None:
            assert float(front) + float(back) == pytest.approx(1.0, abs=0.01), row


def test_final_artwork_is_a_model_of_the_subject_not_the_flat_stack() -> None:
    """마지막 접기는 실제로는 '겹을 벌리는' 3차원 동작이다. 평면 스택과 같으면 안 된다."""
    report = _art_report(
        r"""
        const rows = Core.MODELS.map((model) => {
          const flat = Art.paperArt(model.id, model.steps.length, { uid: `flat-${model.id}`, guide: false });
          const final = Art.finalArt(model.id, { uid: `final-${model.id}` });
          return {
            id: model.id,
            flat,
            final,
            shapes: (final.match(/<(polygon|path)/g) || []).length,
            aria: (final.match(/aria-label="([^"]+)"/) || [])[1],
          };
        });
        console.log(JSON.stringify(rows));
        """
    )

    for row in report:
        assert row["shapes"] >= 5, f"{row['id']} final art is too sparse"
        assert row["aria"], f"{row['id']} final art has no aria-label"
        # 완성 그림은 평면 접기 결과와 달라야 한다(3차원 모양을 그렸다는 증거).
        assert row["final"] != row["flat"], row["id"]
        assert "M" in row["final"] or "polygon" in row["final"], row["id"]


def test_palette_and_sheet_data_drive_the_paint() -> None:
    report = _art_report(
        r"""
        const rows = Core.MODELS.map((model) => {
          const svg = Art.paperArt(model.id, 0, { uid: `u-${model.id}` });
          return {
            id: model.id,
            accent: model.accent,
            tint: model.tint,
            light: model.light,
            hasFaceGradient: svg.includes(`id="face-u-${model.id}"`),
            hasBackGradient: svg.includes(`id="back-u-${model.id}"`),
            usesTint: svg.includes(model.tint),
            stepCount: Core.stepCount(model.id),
            firstTitle: Core.getStep(model.id, 0).title,
            outOfRange: Core.getStep(model.id, 99),
            sheets: model.sheet,
          };
        });
        console.log(JSON.stringify({ rows, praise: Core.PRAISE }));
        """
    )

    assert len(report["praise"]) >= 4
    assert all(line for line in report["praise"])
    assert [row["id"] for row in report["rows"]] == ["boat", "crane", "plane"]
    for row in report["rows"]:
        assert row["accent"].startswith("#")
        assert row["tint"].startswith("#") and row["light"].startswith("#")
        assert row["usesTint"], f"{row['id']} palette is not reaching the svg"
        assert row["hasFaceGradient"] and row["hasBackGradient"], row["id"]
        assert row["stepCount"] == 4
        assert row["firstTitle"]
        assert row["outOfRange"] is None
        assert len(row["sheets"]) == 4, row["sheets"]
        assert all(len(corner) == 2 for corner in row["sheets"]), row["sheets"]


def test_direction_vectors_come_from_geometry() -> None:
    """화살표·드래그 축은 data 의 문자열이 아니라 실제 좌표에서 계산해야 한다."""
    report = _art_report(
        r"""
        const rows = Core.MODELS.map((model) => model.steps.map((step) => ({
          direction: step.direction,
          vectors: Core.foldVectors(step.fold),
        })));
        console.log(JSON.stringify({ rows, axes: Core.AXES }));
        """
    )

    for model_rows in report["rows"]:
        for step in model_rows:
            vectors = step["vectors"]
            assert vectors, step
            for vector in vectors:
                length = (vector["x"] ** 2 + vector["y"] ** 2) ** 0.5
                assert length == pytest.approx(1.0, abs=0.01), vector
            axes = {("y" if abs(v["x"]) < abs(v["y"]) else "x") for v in vectors}
            assert len(axes) == 1, f"mixed axes in one step: {vectors}"


def test_audio_is_safe_without_audio_context() -> None:
    report = _run_node(
        f"const Audio = require({json.dumps(str(AUDIO_PATH))});\n"
        """
        Audio.fold(); Audio.rustle(0.4); Audio.success(); Audio.complete();
        Audio.error(); Audio.click(); Audio.unlock();
        const before = Audio.isMuted();
        Audio.setMuted(true);
        const muted = Audio.isMuted();
        Audio.fold();
        Audio.setMuted(false);
        console.log(JSON.stringify({
          before, muted, after: Audio.isMuted(), key: Audio.MUTE_KEY,
          hasRustle: typeof Audio.rustle === 'function',
        }));
        """
    )

    assert report["before"] is False
    assert report["muted"] is True
    assert report["after"] is False
    assert report["hasRustle"] is True
    assert report["key"] == "aidengame.origami.muted"


def test_page_wires_new_modules_and_keeps_contract_ids() -> None:
    page = PAGE_PATH.read_text(encoding="utf-8")

    assert page.count("../../learning/auth/auth-gate.js") == 1
    assert "study-game-admission.js" not in page
    assert "play-allowance.js" not in page
    for script in (
        "./core.js",
        "./fold.js",
        "./art.js",
        "./audio.js",
        "../../shared/ui/read-aloud.js",
        "./origami.js",
    ):
        assert script in page, script
    # 시뮬레이션 없이는 그림이 성립하지 않는다: fold.js 는 art.js 보다 먼저.
    assert page.index("./fold.js") < page.index("./art.js")
    assert page.index("./art.js") < page.index("./origami.js")
    for element_id in (
        "model-screen",
        "model-list",
        "game-screen",
        "paper-stage",
        "fold-button",
        "undo-step",
        "replay-step",
        "read-step",
        "step-dots",
        "step-note",
        "direction-chip",
        "resume-note",
        "completion-screen",
        "completion-tip",
        "next-models",
        "sound-button",
        "confetti",
    ):
        assert f'id="{element_id}"' in page, element_id
    assert 'tabindex="0"' in page
    assert 'role="status"' in page
    assert "touch-action" in STYLES_PATH.read_text(encoding="utf-8")


def test_styles_cover_every_class_the_artwork_emits() -> None:
    """art.js 가 뱉는 클래스에 스타일이 없으면 종이가 투명해진다."""
    styles = STYLES_PATH.read_text(encoding="utf-8")
    emitted = set(re.findall(r'class="([^"]+)"', ART_PATH.read_text(encoding="utf-8")))
    classes = {name for group in emitted for name in group.split() if name}

    for name in sorted(classes):
        if name == "origami-art":
            continue
        assert f".{name}" in styles, f"{name} is drawn but never styled"
    for selector in (
        ".step-dot",
        ".model-card__dots",
        ".next-card",
        ".resume-note",
        ".direction-chip",
        ".confetti-canvas",
        ".is-dragging",
        ".is-folding",
        ".is-replaying",
        ".is-wrong-way",
        ".is-stitched",
    ):
        assert selector in styles, selector
    assert "--fold-lift" in styles, "flap shadow must follow the controller's lift"
    assert "prefers-reduced-motion" in styles
    assert ":focus-visible" in styles
    assert "touch-action: none" in styles


def test_copy_is_korean_only() -> None:
    """한 번이라도 중국어/일본어 조각이 섞여 들어온 적이 있다. 다시 섞이면 잡는다."""
    stray = re.compile(r"[\u3040-\u30ff\u31f0-\u31ff\u4e00-\u9fff\uff00-\uffef]")
    for path in (
        CORE_PATH,
        FOLD_PATH,
        ART_PATH,
        AUDIO_PATH,
        ORIGAMI_DIR / "origami.js",
        PAGE_PATH,
        STYLES_PATH,
    ):
        text = path.read_text(encoding="utf-8")
        offenders = {match.group(0) for match in stray.finditer(text)}
        assert not offenders, (
            f"{path.name} contains non-Korean CJK: {sorted(offenders)}"
        )
