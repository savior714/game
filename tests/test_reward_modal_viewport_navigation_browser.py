"""보상 미니게임 진입의 현재 계약을 브라우저로 검증한다.

예전에는 마블·버블 모달이 iframe으로 떠 있었지만, 지금은 공용 입장 확인
(정답 5개 → 5분)을 거친다. 여기서는 그 흐름이 화면 크기와 무관하게 뜨고,
보석을 쓰지 않고, 닫아도 페이지를 떠나지 않는지 본다.
"""

from __future__ import annotations

import http.server
import socketserver
import threading
import time
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent


class HTTPServerFixture:
    def __init__(self) -> None:
        self.server: socketserver.TCPServer | None = None
        self.thread: threading.Thread | None = None
        self.base_url: str | None = None
        self._port: int | None = None

    def start(self) -> str:
        class QuietHandler(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

            def log_message(self, format, *args):  # noqa: A002
                pass

        socketserver.TCPServer.allow_reuse_address = True
        self.server = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
        self._port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        time.sleep(0.3)
        self.base_url = f"http://127.0.0.1:{self._port}"
        return self.base_url

    def stop(self) -> None:
        if self.server:
            self.server.shutdown()
            self.server.server_close()


@pytest.fixture(scope="module")
def server():
    srv = HTTPServerFixture()
    url = srv.start()
    yield url
    srv.stop()


@pytest.fixture(scope="module")
def playwright_instance():
    with sync_playwright() as p:
        yield p


@pytest.fixture
def browser(playwright_instance):
    b = playwright_instance.chromium.launch(headless=True)
    yield b
    b.close()


@pytest.mark.browser
@pytest.mark.parametrize("action", ["openMarbleModal", "openBubbleModal"])
@pytest.mark.parametrize("viewport", [(1280, 800), (768, 1024)])
def test_reward_entry_opens_shared_admission_dialog(server, browser, action, viewport):
    """마블·버블 카드로 들어가면 화면 크기와 무관하게 같은 입장 확인이 뜨고 보석은 쓰지 않는다."""
    context = browser.new_context(
        viewport={"width": viewport[0], "height": viewport[1]},
        locale="ko-KR",
    )
    page = context.new_page()
    try:
        page.goto(f"{server}/index.html")
        page.wait_for_load_state("domcontentloaded")
        gems_before = page.evaluate("() => RewardSystem.getState().gems")

        page.evaluate(f"() => window.RewardSystemUI.{action}()")
        dialog = page.get_by_role("dialog")
        expect(dialog).to_be_visible()
        expect(dialog).to_contain_text("어떤 과목을 풀고 싶어?")
        for label in ("🔢 수학", "🔤 영어", "📚 국어", "🔬 과학"):
            expect(dialog.get_by_role("button", name=label, exact=True)).to_be_visible()

        box = dialog.bounding_box()
        assert box is not None
        assert box["x"] >= 0 and box["y"] >= 0
        assert box["x"] + box["width"] <= viewport[0] + 1
        assert box["y"] + box["height"] <= viewport[1] + 1

        assert page.evaluate("() => RewardSystem.getState().gems") == gems_before
    finally:
        context.close()


@pytest.mark.browser
def test_admission_dialog_closes_without_leaving_the_page(server, browser):
    """입장 확인은 Escape로 닫히고 페이지는 그대로 남는다."""
    context = browser.new_context(
        viewport={"width": 1024, "height": 768}, locale="ko-KR"
    )
    page = context.new_page()
    try:
        page.goto(f"{server}/index.html")
        page.wait_for_load_state("domcontentloaded")
        before_url = page.url

        page.evaluate("() => window.RewardSystemUI.openMarbleModal()")
        dialog = page.get_by_role("dialog")
        expect(dialog).to_be_visible()

        page.keyboard.press("Escape")
        expect(dialog).to_be_hidden()
        assert page.url == before_url
    finally:
        context.close()
