"""AstroVoxel Math 산출물 스모크: 페이지가 오류 없이 열리고 문제 카드·키패드가 동작한다."""

from __future__ import annotations

import http.server
import threading
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

    def log_message(self, format, *args):  # noqa: A002
        pass


@pytest.fixture(scope="module")
def static_server():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    yield f"http://127.0.0.1:{server.server_port}"

    server.shutdown()
    server.server_close()
    thread.join(timeout=2)


@pytest.mark.browser
def test_astro_voxel_artifact_boots_and_accepts_input(static_server: str) -> None:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 800},
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        page = context.new_page()
        page_errors: list[str] = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))

        # 입장 확인이 없는 방문은 잠기므로, 5분 입장 세션을 심고 연다.
        context.add_init_script(
            """(() => {
              const startedAt = Date.now();
              sessionStorage.setItem('aiden_study_game_admission_v1', JSON.stringify({
                version: 1, phase: 'playing', game: 'astro-voxel-math',
                subject: 'math', correct: 5, startedAt, deadline: startedAt + 300000
              }));
            })()"""
        )

        page.goto(f"{static_server}/games/astro-voxel-math/index.html")
        page.wait_for_selector(".problem-card", state="visible", timeout=15000)
        page.wait_for_selector(".study-game-clock", state="visible", timeout=15000)

        expect(page.locator(".answer-slot")).to_have_text("?")
        page.locator("[data-digit='5']").click()
        expect(page.locator(".answer-slot")).to_have_text("5")
        page.locator("[data-action='backspace']").click()
        expect(page.locator(".answer-slot")).to_have_text("?")

        assert page_errors == []

        context.close()
        browser.close()
