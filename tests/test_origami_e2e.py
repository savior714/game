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
        wait_ready(page)
        assert page.evaluate("window.OrigamiGame.getState().stepIndex") == 1

        # 전개도 토글 확인
        page.locator("#btn-unfold-toggle").click()
        assert (
            page.locator("#btn-unfold-toggle").get_attribute("aria-pressed") == "true"
        )
        page.locator("#btn-unfold-toggle").click()

        # 나머지 단계 완료 → 3D 완성 화면 진입
        for _ in range(6):
            fold_once(page)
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
            fold_once(page)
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
            wait_ready(page)
            page.keyboard.press("Enter")
        page.wait_for_selector("#screen-complete:not([hidden])")
        assert "종이학" in page.locator("#complete-model-name").text_content()
        assert not errors, f"종이학 키보드 완주 오류: {errors}"
    finally:
        ctx.close()


def open_guardian_page(browser, base_url, viewport=None):
    """보호자 화면을 같은 시험용 세션 목으로 연다(PIN 미설정 → 잠금 없음)."""
    ctx = browser.new_context(viewport=viewport or {"width": 1280, "height": 900})
    page = ctx.new_page()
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
    page.goto(
        f"{base_url}/learning/reward/guardian/index.html", wait_until="networkidle"
    )
    return ctx, page, errors


def wait_ready(page, timeout=8000):
    """접기 애니메이션이 끝나 다음 입력을 받을 수 있는 상태까지 기다린다."""
    page.wait_for_function(
        "window.OrigamiGame && window.OrigamiGame.getState().busy === false",
        timeout=timeout,
    )


def fold_once(page):
    """'접기!'를 누르고 그 단계의 접기 애니메이션이 끝날 때까지 기다린다.

    접기는 결과로 툭 넘어가지 않고 접히는 과정을 재생하므로(동작 줄이기에서도 짧게
    재생된다) 누른 직후에 상태를 읽으면 아직 이전 단계다.
    """
    wait_ready(page)
    page.locator("#btn-fold-now").click()
    wait_ready(page)


def seed_origami_progress(page, payload):
    page.evaluate(
        "(p) => localStorage.setItem('aidengame.origami.progression', JSON.stringify(p))",
        payload,
    )


def test_e2e_animations_no_reduced_motion(browser, static_server):
    """④ 비-reduced-motion: 고스트 데모 중단, crease 재전개, 전개도, 완성 연출·타임랩스, RAF 정지"""
    ctx, page, errors = open_origami_page(
        browser, static_server, {"width": 1280, "height": 840}, reduced_motion=False
    )
    try:
        # 고스트 데모: 3.5초 방치 후 활성화 → 포인터 조작으로 즉시 중단 → 탭으로 1단계 확정
        page.locator('[data-model-id="cup"]').click()
        page.wait_for_selector("#screen-play:not([hidden])")
        page.wait_for_function(
            "window.OrigamiGame.getState().demoActive === true", timeout=6000
        )
        box = page.locator("#stage-box").bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.mouse.up()
        page.wait_for_function(
            "window.OrigamiGame.getState().demoActive === false && window.OrigamiGame.getState().busy === false",
            timeout=3000,
        )
        page.wait_for_function(
            "window.OrigamiGame.getState().stepIndex === 1", timeout=3000
        )

        # crease 단계 재전개: 비행기 1단계(주름)가 접힘→다림질→재전개 후 다음 단계로 간다
        page.locator("#btn-back-select").click()
        page.locator('[data-model-id="plane"]').click()
        page.locator("#btn-fold-now").click()
        page.wait_for_function(
            "window.OrigamiGame.getState().stepIndex === 1 && window.OrigamiGame.getState().busy === false",
            timeout=6000,
        )

        # 전개도 토글 애님
        page.locator("#btn-unfold-toggle").click()
        assert (
            page.locator("#btn-unfold-toggle").get_attribute("aria-pressed") == "true"
        )
        page.locator("#btn-unfold-toggle").click()
        assert (
            page.locator("#btn-unfold-toggle").get_attribute("aria-pressed") == "false"
        )

        # 비행기 9단계 완주 → 완성 무대 연출
        for _ in range(8):
            page.wait_for_function(
                "window.OrigamiGame.getState().busy === false", timeout=5000
            )
            page.locator("#btn-fold-now").click()
        page.wait_for_selector("#screen-complete:not([hidden])", timeout=6000)

        # 컨페티 캔버스가 실제로 그려졌는지 픽셀 검증
        confetti_pixels = page.evaluate("""() => {
            const c = document.getElementById('ori-confetti-canvas');
            const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let painted = 0;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 0) painted++;
            return painted;
        }""")
        assert confetti_pixels > 100, "컨페티 캔버리가 그려지지 않음"

        # 놀이 액션(날려보기) → 타임랩스 → 자동 종료
        page.locator("#btn-finale-play").click()
        page.wait_for_function(
            "window.OrigamiGame.getState().finalePlaying === true", timeout=3000
        )
        page.locator("#btn-complete-timelapse").click()
        page.wait_for_function(
            "window.OrigamiGame.getState().timelapseActive === true", timeout=3000
        )
        page.wait_for_function(
            "window.OrigamiGame.getState().timelapseActive === false", timeout=10000
        )

        # 선택 화면 복귀 후 작업대 캔버리가 더 이상 갱신되지 않음(RAF 누수 없음)
        page.locator("#btn-complete-home").click()
        page.wait_for_selector("#screen-select:not([hidden])")
        snapshot_a = page.evaluate("document.getElementById('ori-canvas').toDataURL()")
        page.wait_for_timeout(500)
        snapshot_b = page.evaluate("document.getElementById('ori-canvas').toDataURL()")
        assert snapshot_a == snapshot_b, (
            "선택 화면에서 작업대 캔버리가 계속 갱신됨(RAF 누수)"
        )
        assert not errors, f"비-reduced-motion 오류: {errors}"
    finally:
        ctx.close()


def test_e2e_sync_receive_rerenders_select(browser, static_server):
    """⑤ 클라우드 동기화 수신(cloud-sync-complete): 선택 화면 재렌더 + 플레이 중 충돌 없음"""
    ctx, page, errors = open_origami_page(
        browser, static_server, {"width": 1280, "height": 840}, reduced_motion=True
    )
    try:
        seed_origami_progress(
            page,
            {
                "schemaVersion": 2,
                "progress": {"cup": 2, "plane": 0, "boat": 0, "crane": 0},
                "completed": [],
                "resume": {"modelId": "cup", "stepIndex": 2, "paperId": "coral"},
                "gallery": [],
                "_updated_at": 1000,
            },
        )
        page.reload(wait_until="networkidle")
        assert "2 / 7단계 기록" in page.locator('[data-model-id="cup"]').inner_text()

        # 원격 수신: 컵 5단계 + 비행기 완성 + 갤러리 등록 → 새로고침 없이 재렌더
        page.evaluate("""() => {
            localStorage.setItem('aidengame.origami.progression', JSON.stringify({
                schemaVersion: 2,
                progress: { cup: 5, plane: 9, boat: 0, crane: 0 },
                completed: ['plane'],
                resume: null,
                gallery: [{ modelId: 'plane', paperId: 'coral', completedAt: 2000 }],
                _updated_at: 2000
            }));
            window.dispatchEvent(new CustomEvent('cloud-sync-complete'));
        }""")
        assert "5 / 7단계 기록" in page.locator('[data-model-id="cup"]').inner_text()
        assert page.locator("#gallery-section").is_visible()

        # 작업대 플레이 중 수신: 화면이 강제 초기화되지 않고 양쪽 진행도가 모두 보존된다
        page.locator('[data-model-id="cup"]').click()
        page.wait_for_selector("#screen-play:not([hidden])")
        fold_once(page)
        assert page.evaluate("window.OrigamiGame.getState().stepIndex") == 1
        page.evaluate("""() => {
            localStorage.setItem('aidengame.origami.progression', JSON.stringify({
                schemaVersion: 2,
                progress: { cup: 5, plane: 9, boat: 6, crane: 0 },
                completed: ['plane'],
                resume: { modelId: 'boat', stepIndex: 6, paperId: 'teal' },
                gallery: [{ modelId: 'plane', paperId: 'coral', completedAt: 2000 }],
                _updated_at: 3000
            }));
            window.dispatchEvent(new CustomEvent('cloud-sync-complete'));
        }""")
        st = page.evaluate("window.OrigamiGame.getState()")
        assert st["screen"] == "play" and st["stepIndex"] == 1, (
            "플레이 중 동기화 수신이 화면을 흔들었음"
        )
        page.locator("#btn-back-select").click()
        page.wait_for_selector("#screen-select:not([hidden])")
        assert "5 / 7단계 기록" in page.locator('[data-model-id="cup"]').inner_text()
        assert "6 / 11단계 기록" in page.locator('[data-model-id="boat"]').inner_text()
        assert not errors, f"동기화 수신 오류: {errors}"
    finally:
        ctx.close()


def test_e2e_gallery_same_model_different_paper(browser, static_server):
    """⑥ 갤러리 (도안+색종이) 조합별 1건 누적: 다른 색종이는 추가, 같은 조합은 갱신"""
    ctx, page, errors = open_origami_page(
        browser, static_server, {"width": 1280, "height": 840}, reduced_motion=True
    )
    try:

        def complete_cup_with_swatch(index):
            page.locator(".ori-swatch").nth(index).click()
            page.locator('[data-model-id="cup"]').click()
            page.wait_for_selector("#screen-play:not([hidden])")
            for _ in range(7):
                fold_once(page)
            page.wait_for_selector("#screen-complete:not([hidden])")
            page.locator("#btn-complete-home").click()
            page.wait_for_selector("#screen-select:not([hidden])")

        complete_cup_with_swatch(0)  # 코랄 분홍
        assert page.locator(".ori-gallery-item").count() == 1
        complete_cup_with_swatch(1)  # 하늘 파랑
        assert page.locator(".ori-gallery-item").count() == 2
        complete_cup_with_swatch(0)  # 코랄 분홍 다시 → 중복 생성 없음
        assert page.locator(".ori-gallery-item").count() == 2

        page.reload(wait_until="networkidle")
        assert page.locator(".ori-gallery-item").count() == 2, "새로고침 후 갤러리 유실"
        assert not errors, f"갤러리 누적 오류: {errors}"
    finally:
        ctx.close()


def test_e2e_guardian_origami_summary(browser, static_server):
    """⑦ 보호자 화면: 데이터 없음 비노출 → 노출·4건 상한 → cloud-sync-complete 갱신"""
    ctx, page, errors = open_guardian_page(browser, static_server)
    try:
        section = page.locator("#origami-summary-section")
        assert section.is_hidden(), "데이터 없는데 종이접기 요약이 보임"

        seed_origami_progress(
            page,
            {
                "schemaVersion": 2,
                "progress": {"cup": 7, "plane": 4, "boat": 0, "crane": 0},
                "completed": ["cup"],
                "resume": {"modelId": "plane", "stepIndex": 4, "paperId": "coral"},
                "gallery": [
                    {"modelId": "cup", "paperId": "sky", "completedAt": 100},
                    {"modelId": "plane", "paperId": "coral", "completedAt": 200},
                ],
                "_updated_at": 300,
            },
        )
        page.reload(wait_until="networkidle")
        section = page.locator("#origami-summary-section")
        assert section.is_visible()
        text = section.inner_text()
        assert "1 / 4 도안 완성" in text
        assert "종이컵" in text
        assert "접는 중" in text and "종이비행기" in text

        # 갤러리 5건 세팅 후 동기화 이벤트 → 최근 4건만 노출 + 수치 갱신
        page.evaluate("""() => {
            localStorage.setItem('aidengame.origami.progression', JSON.stringify({
                schemaVersion: 2,
                progress: { cup: 7, plane: 9, boat: 3, crane: 0 },
                completed: ['cup', 'plane'],
                resume: { modelId: 'boat', stepIndex: 3, paperId: 'teal' },
                gallery: [
                    { modelId: 'cup', paperId: 'sky', completedAt: 100 },
                    { modelId: 'plane', paperId: 'coral', completedAt: 200 },
                    { modelId: 'cup', paperId: 'mint', completedAt: 300 },
                    { modelId: 'plane', paperId: 'sky', completedAt: 400 },
                    { modelId: 'boat', paperId: 'teal', completedAt: 500 }
                ],
                _updated_at: 600
            }));
            window.dispatchEvent(new CustomEvent('cloud-sync-complete'));
        }""")
        section = page.locator("#origami-summary-section")
        assert "2 / 4 도안 완성" in section.inner_text()
        assert section.locator(".ori-g-gallery-item").count() == 4, (
            "갤러리 4건 상한 위반"
        )
        overflow = page.evaluate(
            "document.documentElement.scrollWidth > window.innerWidth"
        )
        assert not overflow, "보호자 화면 가로 넘침"
        assert not errors, f"보호자 화면 오류: {errors}"
    finally:
        ctx.close()


def test_e2e_keyboard_contextmenu_and_tablet_landscape(browser, static_server):
    """⑧ 회귀: 버튼 포커스 충돌, 우클릭 차단, 단계 낭독, 태블릿 가로(1024×768) 레이아웃"""
    ctx, page, errors = open_origami_page(
        browser, static_server, {"width": 1024, "height": 768}, reduced_motion=True
    )
    try:
        assert not page.evaluate(
            "document.documentElement.scrollWidth > window.innerWidth"
        ), "태블릿 가로 도안 선택 화면 가로 넘침"
        page.locator('[data-model-id="cup"]').click()
        page.wait_for_selector("#screen-play:not([hidden])")
        assert not page.evaluate(
            "document.documentElement.scrollWidth > window.innerWidth"
        ), "태블릿 가로 작업대 화면 가로 넘침"

        # 음소거 버튼 포커스: Space/Enter가 접기를 건드리지 않고 버튼만 동작
        page.locator("#btn-mute-play").focus()
        page.keyboard.press(" ")
        page.keyboard.press("Enter")
        assert page.evaluate("window.OrigamiGame.getState().stepIndex") == 0, (
            "버튼 포커스 키 입력이 접기로 새어 나감"
        )

        # 접기 버튼 포커스 Space 1회 → 정확히 1단계
        page.locator("#btn-fold-now").focus()
        page.keyboard.press(" ")
        page.wait_for_function(
            "window.OrigamiGame.getState().stepIndex === 1", timeout=3000
        )

        # 스테이지 포커스 Space → 다음 1단계 + 스크린리더 낭독 갱신
        page.locator("#stage-box").focus()
        page.keyboard.press(" ")
        page.wait_for_function(
            "window.OrigamiGame.getState().stepIndex === 2", timeout=3000
        )
        assert "3단계" in page.locator("#origami-step-announcer").text_content()

        # 우클릭 contextmenu 차단(캔버스 한정)
        prevented = page.evaluate("""() => {
            const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
            document.getElementById('stage-box').dispatchEvent(ev);
            return ev.defaultPrevented;
        }""")
        assert prevented, "작업대 캔버스 우클릭 메뉴가 차단되지 않음"

        # 3개 화면 전체화면 버튼 존재
        for selector in (
            "#btn-fullscreen-select",
            "#btn-fullscreen-play",
            "#btn-fullscreen-complete",
        ):
            assert page.locator(selector).count() == 1, (
                f"전체화면 버튼 누락: {selector}"
            )

        # 완성 화면 진입 후에도 전체화면 버튼 존재 + 가로 넘침 없음
        for _ in range(5):
            fold_once(page)
        page.wait_for_selector("#screen-complete:not([hidden])")
        assert page.locator("#btn-fullscreen-complete").is_visible()
        assert not page.evaluate(
            "document.documentElement.scrollWidth > window.innerWidth"
        ), "태블릿 가로 완성 화면 가로 넘침"
        assert not errors, f"키보드·우클릭·태블릿 가로 오류: {errors}"
    finally:
        ctx.close()


def test_e2e_service_worker_offline_reload(browser, static_server):
    """⑨ 오프라인: 서비스 워커가 쉘을 캐싱해 네트워크 없이 새로고침해도 페이지가 열린다"""
    ctx = browser.new_context(
        viewport={"width": 1280, "height": 840}, reduced_motion="reduce"
    )
    page = ctx.new_page()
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
    try:
        page.goto(f"{static_server}/games/origami/index.html", wait_until="networkidle")
        page.wait_for_selector("#screen-select:not([hidden])")

        # 서비스 워커 등록과 사전 캐시 완료를 기다린다.
        sw_state = page.evaluate(
            "() => navigator.serviceWorker.ready.then(r => (r.active ? r.active.state : 'none'))"
        )
        assert sw_state == "activated", f"서비스 워커 미활성: {sw_state}"

        # 오프라인 전환 후 새로고침: 쉘이 캐시에서 서빙되고 게이트(mock 세션)가 열린다.
        ctx.set_offline(True)
        page.reload(wait_until="load")
        page.wait_for_selector("#screen-select:not([hidden])", timeout=10000)
        assert page.evaluate("navigator.serviceWorker.controller !== null"), (
            "새로고침 페이지가 워커 제어 없음"
        )
        assert page.locator(".ori-model-card").count() == 4
        assert not errors, f"오프라인 새로고침 오류: {errors}"
    finally:
        ctx.close()
