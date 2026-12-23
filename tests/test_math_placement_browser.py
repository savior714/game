"""첫 실행 진단(수학) 브라우저 검증: 진단 → 시작 스킬 저장 → 게임 시작, 그리고 다시 열어도 묻지 않음."""

from __future__ import annotations

import http.server
import json
import re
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


def _correct_answer(question_text: str) -> int:
    match = re.search(r"(\d+)\s*([+\-×])\s*(\d+)", question_text or "")
    assert match, f"문제 본문을 읽지 못했습니다: {question_text!r}"
    a, op, b = int(match.group(1)), match.group(2), int(match.group(3))
    if op == "+":
        return a + b
    if op == "-":
        return a - b
    return a * b


def _click_wrong_choice(page) -> None:
    correct = _correct_answer(page.locator("#placement-question").text_content())
    page.evaluate(
        """(correct) => {
            for (const btn of document.querySelectorAll('#placement-choices button')) {
                if (Number(btn.textContent) !== correct) { btn.click(); return; }
            }
        }""",
        correct,
    )


@pytest.fixture
def math_page(static_server: str):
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

        page.goto(f"{static_server}/learning/math/index.html")

        yield page, page_errors

        context.close()
        browser.close()


@pytest.mark.browser
def test_first_run_placement_sets_start_skill_and_starts_game(math_page) -> None:
    page, page_errors = math_page

    expect(page.locator("#placement-screen")).to_be_visible()
    assert page.locator("#answer-buttons .answer-btn").count() == 0

    # 두 번 틀리면 진단이 끝나고 첫 스킬부터 시작한다.
    _click_wrong_choice(page)
    expect(page.locator("#placement-feedback")).to_have_text("")
    _click_wrong_choice(page)
    expect(page.locator("#placement-screen")).to_be_hidden()

    page.wait_for_selector("#answer-buttons .answer-btn", timeout=5000)
    record = json.loads(
        page.evaluate("() => localStorage.getItem('aiden_math_placement_v1')")
    )
    assert record["skipped"] is False
    assert record["startSkillId"] == "math.add.within_10"

    # 다시 열면 진단을 묻지 않고 바로 시작한다.
    page.reload()
    page.wait_for_selector("#answer-buttons .answer-btn", timeout=5000)
    expect(page.locator("#placement-screen")).to_be_hidden()

    assert page_errors == []


@pytest.mark.browser
def test_first_run_placement_can_be_skipped(math_page) -> None:
    page, page_errors = math_page

    expect(page.locator("#placement-screen")).to_be_visible()
    page.locator("#placement-skip").click()
    expect(page.locator("#placement-screen")).to_be_hidden()

    page.wait_for_selector("#answer-buttons .answer-btn", timeout=5000)
    record = json.loads(
        page.evaluate("() => localStorage.getItem('aiden_math_placement_v1')")
    )
    assert record["skipped"] is True
    assert record["startSkillId"] is None

    assert page_errors == []
