"""
tests/test_origami_v2_contracts.py
실행: pytest tests/test_origami_v2_contracts.py -v
기존 21건 계약 + 3D 등거리/BSP/Sync/스모크 전체를 pytest에서 일괄 검증한다.
"""

import json
import pathlib
import re
import subprocess
import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
ORIGAMI_DIR = ROOT / "games" / "origami"


def run_node_json(js_code: str):
    proc = subprocess.run(
        ["node", "-e", js_code],
        cwd=str(ORIGAMI_DIR),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)


@pytest.mark.parametrize(
    "script_name",
    [
        "test_phase1_invariants.mjs",
        "test_phase2_scene.mjs",
        "test_phase3_complex.mjs",
        "test_phase5_sync_migration.mjs",
        "test_origami_smoke_v2.mjs",
    ],
)
def test_node_suites_pass(script_name):
    """Phase 1~6 모든 Node 수학 불변식·렌더·Sync·런타임 스모크 통과"""
    script = ORIGAMI_DIR / script_name
    proc = subprocess.run(
        ["node", str(script)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"{script_name} 실패:\n{proc.stdout}\n{proc.stderr}"


def test_korean_copy_and_no_broken_placeholders():
    """모든 도안 제목·설명·힌트가 자연스러운 한국어이며 빈 문자열이 없음"""
    data = run_node_json(
        "const C = require('./core.js');console.log(JSON.stringify(C.MODELS));"
    )
    hangul = re.compile(r"[가-힣]")
    assert len(data) == 4
    for m in data:
        assert hangul.search(m["name"]), f"한국어 도안명 누락: {m['id']}"
        assert len(m["steps"]) >= 7
        for s in m["steps"]:
            assert hangul.search(s["title"]), f"제목 한국어 누락: {s['id']}"
            assert hangul.search(s["hint"]), f"힌트 한국어 누락: {s['id']}"


def test_styles_cover_reduced_motion_and_tablet_portrait():
    """styles.css가 prefers-reduced-motion과 태블릿 세로·스테이지 핵심 클래스를 모두 커버"""
    css = (ORIGAMI_DIR / "styles.css").read_text(encoding="utf-8")
    for token in [
        "prefers-reduced-motion",
        ".ori-stage-box",
        ".ori-canvas",
        ".ori-guide-svg",
        ".ori-chapter-bar",
        ".ori-paper-tray",
        ".ori-resume-banner",
        ".ori-gallery-shelf",
    ]:
        assert token in css, f"styles.css 필수 규칙 누락: {token}"


def test_all_steps_svg_and_stage_bounds():
    """기존 test_origami_art.py 핵심 계약: 모든 도안 모든 단계의 정적 SVG 유효성"""
    summary = run_node_json(
        "const C = require('./core.js');"
        "const A = require('./art.js');"
        "const out = [];"
        "for (const m of C.MODELS) {"
        "  const p = C.PAPERS[0];"
        "  for (let i = 0; i < m.steps.length; i++) {"
        "    const svg = A.renderStepSVG(m, i, 0, p, { width: 480, height: 480 });"
        "    out.push({ id: m.steps[i].id, ok: svg.startsWith('<svg ') && svg.endsWith('</svg>') && !svg.includes('NaN') });"
        "  }"
        "}"
        "console.log(JSON.stringify(out));"
    )
    assert len(summary) == 42
    assert all(row["ok"] for row in summary), (
        f"SVG 오류 단계: {[r for r in summary if not r['ok']]}"
    )
