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
        "test_fold_motion.mjs",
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


def test_hub_card_lists_all_four_models():
    """허브 종이접기 카드 문구가 core.js의 4종 도안(컵·비행기·배·학)을 모두 가리킨다"""
    hub = (ROOT / "index.html").read_text(encoding="utf-8")
    start = hub.index('id="origami-entry-button"')
    card = hub[start : start + 2000]
    for keyword in ("컵", "비행기", "배", "학"):
        assert keyword in card, f"허브 종이접기 카드에 도안 키워드 누락: {keyword}"


def test_origami_page_loads_play_allowance_after_gate():
    """종이접기는 놀이 시간 상한 모듈을 인증 게이트 다음에 로드한다(Gate A = 적용)"""
    html = (ORIGAMI_DIR / "index.html").read_text(encoding="utf-8")
    gate = html.index('src="../../learning/auth/auth-gate.js"')
    allowance = html.index('src="../../shared/domain/play-allowance.js"')
    assert gate < allowance, "play-allowance.js는 auth-gate.js 다음이어야 한다"
    assert "<body" in html[:gate], "인증 게이트는 <body> 안에 있어야 한다"


def test_guardian_page_mounts_origami_summary():
    """보호자 화면이 종이접기 요약 스크립트·컨테이너·마운트 호출을 모두 갖는다"""
    guardian_html = (
        ROOT / "learning" / "reward" / "guardian" / "index.html"
    ).read_text(encoding="utf-8")
    assert 'src="../../../games/origami/guardian-summary.js"' in guardian_html
    assert 'id="origami-summary-section"' in guardian_html
    guardian_js = (ROOT / "learning" / "reward" / "guardian" / "guardian.js").read_text(
        encoding="utf-8"
    )
    assert "renderOrigamiSummary" in guardian_js
    assert "OrigamiGuardianSummary" in guardian_js


def test_memory_records_four_models_and_passed_browser_tests():
    """MEMORY.md가 낡은 '3개 도안'·'Chromium 없음 BLOCKED' 서술을 남기지 않는다"""
    memory = (ROOT / "docs" / "agent-context" / "memory" / "MEMORY.md").read_text(
        encoding="utf-8"
    )
    assert "3개 도안" not in memory
    assert "4개 도안" in memory
    assert "Chromium 실행 파일이 없어 현재 BLOCKED" not in memory


def test_service_worker_caches_shell_and_is_registered():
    """오프라인 캐시: 서비스 워커가 쉘·게이트·상한 모듈·supabase CDN을 캐싱하고 origami.js가 등록한다"""
    sw = (ORIGAMI_DIR / "origami-sw.js").read_text(encoding="utf-8")
    for asset in (
        "index.html",
        "styles.css",
        "origami.js",
        "origami-input.js",
        "origami-storage.js",
        "../../learning/auth/auth-gate.js",
        "../../learning/auth/auth.js",
        "../../shared/domain/play-allowance.js",
        "../../learning/sync/sync-engine.js",
    ):
        assert asset in sw, f"서비스 워커 사전 캐시 목록 누락: {asset}"
    assert "supabase-js@2" in sw, "게이트가 쓰는 supabase CDN 스크립트 캐싱 누락"
    js = (ORIGAMI_DIR / "origami.js").read_text(encoding="utf-8")
    assert "navigator.serviceWorker.register('origami-sw.js'" in js
