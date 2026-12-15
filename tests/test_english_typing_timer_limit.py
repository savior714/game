"""Browser contract for English typing question 60-second timer policy."""

from __future__ import annotations

import http.server
import socketserver
import threading
from pathlib import Path

import pytest
from playwright.sync_api import Page, expect, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
ENGLISH_URL = "/learning/english/index.html"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """Serve the repository root without request-log noise."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

    def log_message(self, format, *args):  # noqa: A002
        pass


@pytest.fixture(scope="module")
def static_server():
    socketserver.TCPServer.allow_reuse_address = True
    server = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    host, port = server.server_address
    yield f"http://{host}:{port}"

    server.shutdown()
    server.server_close()
    thread.join(timeout=2)


@pytest.fixture
def page():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 720},
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        browser_page = context.new_page()
        yield browser_page
        context.close()
        browser.close()


@pytest.mark.browser
def test_english_typing_timer_is_sixty_seconds_and_timeout_counts_wrong(
    static_server: str, page: Page
) -> None:
    page_errors: list[str] = []
    page.on("pageerror", lambda error: page_errors.append(str(error)))

    page.goto(f"{static_server}{ENGLISH_URL}")
    page.wait_for_selector("#game-area", state="visible", timeout=5000)

    # Force typing question type
    page.evaluate("() => { window.pickQuestionType = () => 'typing'; }")
    page.evaluate("() => { if (typeof startGame === 'function') startGame(); }")
    page.wait_for_selector("#typing-input", state="visible", timeout=5000)

    # Typing questions now have a 60 second limit.
    expect(page.locator("#timer-text")).to_have_text("60")
    assert page.evaluate("answered") is False
    assert page.evaluate("currentTimeLimit") == 60

    queue_len_before = page.evaluate("roundQueue.length")

    # Timeout counts as a wrong first attempt, with no retry scheduled.
    page.evaluate("() => { if (typeof timeOut === 'function') timeOut(); }")
    assert page.evaluate("answered") is True
    assert page.evaluate("score") == 0
    assert "시간 초과" in page.locator("#feedback").inner_text()
    assert page.evaluate("roundQueue.length") == queue_len_before

    assert not page_errors, f"Page errors: {page_errors}"
