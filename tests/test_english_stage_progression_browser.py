"""Browser checks for the redesigned English word-stage flow."""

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
def page(static_server: str):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 720},
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        browser_page = context.new_page()
        errors: list[str] = []
        browser_page.on("pageerror", lambda error: errors.append(str(error)))
        browser_page.goto(f"{static_server}{ENGLISH_URL}")
        browser_page.wait_for_selector("#game-area", state="visible", timeout=5000)
        browser_page.evaluate(
            "() => { localStorage.removeItem('aiden_english_word_stages_v1'); "
            "if (typeof EnglishStageStore !== 'undefined') EnglishStageStore.reload(); "
            "if (typeof startGame === 'function') startGame(); }"
        )
        yield browser_page
        assert errors == [], f"page errors: {errors}"
        context.close()
        browser.close()


def _answer_current_correctly(page: Page) -> None:
    """Answer the current choice question correctly (stage-1 questions are choices)."""
    answer = page.evaluate("String(answer)")
    page.locator(".answer-btn", has_text=answer).first.click()
    page.wait_for_function("answered === true", timeout=5000)


def _answer_current_wrongly(page: Page) -> None:
    answer = page.evaluate("String(answer)")
    buttons = page.locator(".answer-btn")
    for i in range(buttons.count()):
        if buttons.nth(i).inner_text() != answer:
            buttons.nth(i).click()
            break
    page.wait_for_function("answered === true", timeout=5000)


@pytest.mark.browser
def test_correct_first_try_raises_word_stage(page: Page) -> None:
    key = page.evaluate("currentEntry.key")
    assert page.evaluate(f"EnglishStageStore.getRecord('{key}').stage") == 1
    _answer_current_correctly(page)
    assert page.evaluate(f"EnglishStageStore.getRecord('{key}').stage") == 2
    # The character panel is present and the stats screen is gone.
    expect(page.locator("#char-panel")).to_be_visible()
    assert page.locator("#stats-btn").count() == 0
    assert page.locator("#stats-modal").count() == 0
    assert page.locator("#rocket-panel").count() == 0


@pytest.mark.browser
def test_wrong_answer_retries_later_in_same_round_and_correct_retry_keeps_stage(
    page: Page,
) -> None:
    key = page.evaluate("currentEntry.key")
    queue_before = page.evaluate("roundQueue.length")
    _answer_current_wrongly(page)
    # Stage 1 has nowhere to fall, and a retry is scheduled in this round.
    assert page.evaluate(f"EnglishStageStore.getRecord('{key}').stage") == 1
    assert page.evaluate("roundQueue.length") == queue_before + 1

    # Walk intervening questions (answering them correctly) until the retry shows.
    for _ in range(6):
        page.locator("#next-btn").click()
        page.wait_for_function("answered === false", timeout=5000)
        if page.evaluate("currentAttempt") == "retry":
            break
        _answer_current_correctly(page)
    else:
        raise AssertionError("retry question never appeared in this round")

    assert page.evaluate("currentEntry.key") == key
    _answer_current_correctly(page)
    # Retry success keeps the original stage instead of raising it.
    assert page.evaluate(f"EnglishStageStore.getRecord('{key}').stage") == 1


@pytest.mark.browser
def test_stage_time_limits_and_round_composition(page: Page) -> None:
    limits = page.evaluate(
        "() => ({ choice: EnglishEngine.timeLimitForKind('kor2word'), "
        "spelling: EnglishEngine.timeLimitForKind('spelling'), "
        "typing: EnglishEngine.timeLimitForKind('typing') })"
    )
    assert limits == {"choice": 20, "spelling": 30, "typing": 60}

    # 1. A fresh account has no weekly set: the round is all general words.
    queue = page.evaluate(
        "() => EnglishEngine.buildRoundQueue().map(e => ({ en: e.en, isWeekly: e.isWeekly }))"
    )
    assert len(queue) == 10
    assert sum(1 for item in queue if item["isWeekly"]) == 0
    assert len({item["en"].lower() for item in queue}) == 10

    # 2. With a registered weekly set, weekly words keep their 60% priority.
    page.evaluate(
        "(seed) => { window.WeeklyVocabularyStore.hydrateFromRemote(seed); loadWeeklyWords(); }",
        {
            "schemaVersion": 1,
            "setId": "2026-10-02",
            "testDate": "2026-10-02",
            "title": "2026-10-02 주간 영단어",
            "revision": 1,
            "items": [
                {"answer": w, "prompt": w, "ko": "", "icon": ""}
                for w in [
                    "across",
                    "surround",
                    "relaxing",
                    "peaceful",
                    "mystery",
                    "clear",
                    "bottom",
                    "explore",
                    "calm",
                    "imagine",
                ]
            ],
        },
    )
    weekly_queue = page.evaluate(
        "() => EnglishEngine.buildRoundQueue().map(e => ({ en: e.en, isWeekly: e.isWeekly }))"
    )
    assert len(weekly_queue) == 10
    assert (
        sum(1 for item in weekly_queue if item["isWeekly"]) == 6
    )  # 60% weekly priority
