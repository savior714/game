"""
tests/test_origami_e2e.py
실행: pytest tests/test_origami_e2e.py -v
- 내장 로컬 HTTP 서버로 games/origami/index.html 서빙 (외부 서버 불필요)
- 인증 게이트는 시험용 Supabase 클라이언트 목으로 세션을 부여해 열린다.
- 시스템 Chrome/Chromium 자동 폴백 지원으로 BLOCKED 최소화
"""

import functools
import http.server
import os
import pathlib
import shutil
import threading
import pytest

pw = pytest.importorskip("playwright.sync_api")

ROOT = pathlib.Path(__file__).resolve().parents[1]


def find_chromium_executable():
    env_bin = os.environ.get("ORIGAMI_CHROMIUM_BIN")
    if env_bin and pathlib.Path(env_bin).exists():
        return env_bin
    for name in (
        "chromium",
        "chromium-browser",
        "google-chrome",
        "google-chrome-stable",
    ):
        found = shutil.which(name)
        if found:
            return found
    return None


@pytest.fixture(scope="module")
def static_server():
    handler = functools.partial(
        http.server.SimpleHTTPRequestHandler, directory=str(ROOT)
    )
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{port}"
    server.shutdown()


@pytest.fixture(scope="module")
def browser():
    with pw.sync_playwright() as p:
        launch_kwargs = {"headless": True}
        try:
            b = p.chromium.launch(**launch_kwargs)
        except Exception:
            exe = find_chromium_executable()
            if not exe:
                pytest.skip(
                    "Chromium 미설치: `python3 -m playwright install chromium` 실행 필요"
                )
            b = p.chromium.launch(executable_path=exe, **launch_kwargs)
        yield b
        b.close()


def open_origami_page(browser, base_url, viewport, reduced_motion=False):
    ctx = browser.new_context(
        viewport=viewport,
        reduced_motion="reduce" if reduced_motion else "no-preference",
    )
    page = ctx.new_page()
    # 인증 게이트 우회: 시험용 세션을 가진 Supabase 클라이언트를 페이지 스크립트보다 먼저 주입한다.
    # localStorage 비우기는 탭당 한 번만 (새로고침 재개 시험에서 저장분이 지워지지 않게 한다).
    page.add_init_script(
        "if (!sessionStorage.getItem('__origami_e2e_cleared')) {"
        "  localStorage.clear();"
        "  sessionStorage.setItem('__origami_e2e_cleared', '1');"
        "}"
        "window.supabase = { createClient: () => ({ auth: { "
        "getSession: async () => ({ data: { session: { user: { email: 'tester@aiden.test' } } } }), "
        "onAuthStateChange: () => {} } }) };"
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{base_url}/games/origami/index.html", wait_until="networkidle")
    return ctx, page, errors


def test_e2e_cup_full_flow_and_3d_turntable(browser, static_server):
    """① 데스크톱: 색종이 선택 → 종이컵 드래그/탭/전개도 → 3D 완성 턴테이블 & 리로드 선반"""
    ctx, page, errors = open_origami_page(
        browser, static_server, {"width": 1280, "height": 840}, reduced_motion=True
    )
    try:
        assert page.locator(".ori-model-card").count() == 4
        # 별빛 남색 색종이 선택 후 종이컵 시작
        page.locator(".ori-swatch").nth(7).click()
        page.locator('[data-model-id="cup"]').click()
        page.wait_for_selector("#screen-play:not([hidden])")

        # Canvas가 실제로 비어 있지 않은 색종이 픽셀을 렌더링했는지 픽셀 샘플링 검증!
        non_bg_pixels = page.evaluate("""() => {
            const c = document.getElementById('ori-canvas');
            const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let colored = 0;
            for (let i = 0; i < d.length; i += 40) {
                if (d[i+3] > 200 && Math.abs(d[i] - d[i+2]) > 18) colored++;
            }
            return colored;
        }""")
        assert non_bg_pixels > 50, "Canvas 2D에 색종이가 렌더링되지 않음!"

        # 1단계 포인터 드래그(아래 → 위)
        box = page.locator("#stage-box").bounding_box()
        page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.72)
        page.mouse.down()
        page.mouse.move(
            box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.22, steps=8
        )
        page.mouse.up()
        assert page.evaluate("window.OrigamiGame.getState().stepIndex") == 1

        # 전개도 토글 확인
        page.locator("#btn-unfold-toggle").click()
        assert (
            page.locator("#btn-unfold-toggle").get_attribute("aria-pressed") == "true"
        )
        page.locator("#btn-unfold-toggle").click()

        # 나머지 단계 완료 → 3D 완성 화면 진입
        for _ in range(6):
            page.locator("#btn-fold-now").click()
        page.wait_for_selector("#screen-complete:not([hidden])")

        # 360° 턴테이블 드래그 + 물 채우기 놀이 버튼
        cbox = page.locator("#complete-stage-box").bounding_box()
        page.mouse.move(cbox["x"] + 120, cbox["y"] + 200)
        page.mouse.down()
        page.mouse.move(cbox["x"] + 320, cbox["y"] + 220, steps=6)
        page.mouse.up()
        page.locator("#btn-finale-play").click()

        # 목록 복귀 시 내 작품 선반에 1개 등록 확인
        page.locator("#btn-complete-home").click()
        page.wait_for_selector("#gallery-section:not([hidden])")
        assert page.locator(".ori-gallery-item").count() == 1
        assert not errors, f"브라우저 런타임 오류: {errors}"
    finally:
        ctx.close()


def test_e2e_tablet_portrait_768x1024_and_resume(browser, static_server):
    """② 태블릿 세로(768×1024): 가로 넘침 0, 종이배 6단계 중간 저장 후 새로고침 재개"""
    ctx, page, errors = open_origami_page(
        browser, static_server, {"width": 768, "height": 1024}, reduced_motion=True
    )
    try:
        # 가로 스크롤바/레이아웃 이탈 없음 검증
        overflow = page.evaluate(
            "document.documentElement.scrollWidth > window.innerWidth"
        )
        assert not overflow, "태블릿 세로 도안 선택 화면 가로 넘침 발생"

        page.locator('[data-model-id="boat"]').click()
        page.wait_for_selector("#screen-play:not([hidden])")
        overflow_play = page.evaluate(
            "document.documentElement.scrollWidth > window.innerWidth"
        )
        assert not overflow_play, "태블릿 세로 접기 화면 가로 넘침 발생"

        # 6단계(모자 마일스톤)까지 접고 새로고침
        for _ in range(6):
            page.locator("#btn-fold-now").click()
        assert page.evaluate("window.OrigamiGame.getState().stepIndex") == 6

        page.reload(wait_until="networkidle")
        page.wait_for_selector("#resume-banner:not([hidden])")
        page.locator("#btn-resume-go").click()
        assert page.evaluate("window.OrigamiGame.getState().modelId") == "boat"
        assert page.evaluate("window.OrigamiGame.getState().stepIndex") == 6
        assert not errors, f"태블릿 세로 오류: {errors}"
    finally:
        ctx.close()


def test_e2e_keyboard_only_crane_completion(browser, static_server):
    """③ 접근성: 키보드만으로 종이학 15단계(사각주머니·꽃잎접기·안쪽뒤집기·3D날개) 완주"""
    ctx, page, errors = open_origami_page(
        browser, static_server, {"width": 1024, "height": 768}, reduced_motion=True
    )
    try:
        page.locator('[data-model-id="crane"]').click()
        page.wait_for_selector("#screen-play:not([hidden])")
        for _ in range(15):
            page.keyboard.press("Enter")
        page.wait_for_selector("#screen-complete:not([hidden])")
        assert "종이학" in page.locator("#complete-model-name").text_content()
        assert not errors, f"종이학 키보드 완주 오류: {errors}"
    finally:
        ctx.close()
