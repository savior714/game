"""문제 읽어 주기 브라우저 검증: 네 과목 버튼 로드 + 국어 화면에서 본문만 읽는지."""

from __future__ import annotations

import http.server
import threading
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
PAGES = [
    "learning/math/index.html",
    "learning/english/index.html",
    "learning/korean/index.html",
    "learning/science/index.html",
]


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


@pytest.fixture
def page(static_server: str):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 800},
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        pg = context.new_page()
        # 진단이 수학 흐름을 가리지 않도록 이미 진단을 마친 사용자로 시작한다.
        pg.add_init_script(
            "localStorage.setItem('aiden_math_placement_v1', JSON.stringify("
            "{schemaVersion: 1, skipped: true, startSkillId: null, questionsAsked: 0, correct: 0, completedAt: 1}));"
        )
        # 음성 합성은 시험에서 기록만 하도록 바꾼다.
        pg.add_init_script(
            """
            window.__spoken = [];
            (function () {
              const synth = window.speechSynthesis || {};
              synth.speak = (u) => window.__spoken.push(u.text);
              synth.cancel = () => {};
              try { window.speechSynthesis = synth; } catch (e) {}
            })();
            """
        )

        yield pg, static_server

        context.close()
        browser.close()


@pytest.mark.browser
def test_read_question_button_on_all_learning_pages(page) -> None:
    pg, server = page
    for path in PAGES:
        pg.goto(f"{server}/{path}")
        expect(pg.locator("#read-question-btn")).to_be_visible()
        assert pg.evaluate("() => typeof AidenReadAloud") == "object", path


@pytest.mark.browser
def test_korean_read_button_speaks_only_the_question(page) -> None:
    pg, server = page
    pg.goto(f"{server}/learning/korean/index.html")
    question_el = pg.wait_for_selector("#question", state="visible", timeout=5000)
    expect(pg.locator("#answer-buttons .answer-btn").first).to_be_visible()
    question_text = question_el.inner_text().strip()
    assert question_text

    pg.locator("#read-question-btn").click()
    spoken = pg.evaluate("() => window.__spoken")
    assert spoken == [question_text]

    answer_text = pg.evaluate("() => (typeof answer !== 'undefined' ? String(answer) : '')")
    if answer_text:
        assert answer_text not in spoken[0]
