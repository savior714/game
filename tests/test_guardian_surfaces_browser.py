"""보호자 화면의 주간 시험 기록과 놀이 시간 설정을 브라우저로 검증한다."""

from __future__ import annotations

import http.server
import json
import threading
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent

RESULTS = {
    "schemaVersion": 1,
    "results": [
        {
            "setId": "2026-01-01",
            "total": 5,
            "correct": 3,
            "submittedAt": "2026-01-01T09:00:00.000Z",
            "results": [
                {"answer": "apple", "correct": False},
                {"answer": "grape", "correct": True},
            ],
        },
        {
            "setId": "2026-01-08",
            "total": 5,
            "correct": 5,
            "submittedAt": "2026-01-08T09:00:00.000Z",
            "results": [{"answer": "grape", "correct": True}],
        },
    ],
    "_updated_at": 100,
}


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
def test_guardian_shows_recent_weekly_test_results(static_server: str) -> None:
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

        seed = json.dumps(RESULTS, ensure_ascii=False)
        page.add_init_script(
            f"localStorage.setItem('englishWeeklyTestResultsV1', {json.dumps(seed)});"
        )

        page.goto(f"{static_server}/learning/reward/guardian/index.html")
        page.wait_for_selector("#tab-english", state="visible", timeout=5000)
        page.locator("#tab-english").click()
        page.wait_for_selector("#ww-results-list", state="attached", timeout=5000)

        results = page.locator("#ww-results-list")
        expect(results).to_contain_text("2026-01-08 · 5/5")
        expect(results).to_contain_text("틀린 단어 없음")
        expect(results).to_contain_text("2026-01-01 · 3/5")
        expect(results).to_contain_text("틀린 단어: apple")

        assert page_errors == []

        context.close()
        browser.close()


@pytest.mark.browser
def test_guardian_can_change_the_daily_play_limit(static_server: str) -> None:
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

        page.goto(f"{static_server}/learning/reward/guardian/index.html")
        page.wait_for_selector("#play-limit-60", state="visible", timeout=5000)
        page.locator("#play-limit-60").click()

        saved = page.evaluate(
            "() => JSON.parse(localStorage.getItem('aiden_play_time_limit_v1'))"
        )
        assert saved["minutes"] == 60
        expect(page.locator("#play-limit-current")).to_have_text("60분")
        expect(page.locator("#play-limit-60")).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#play-limit-30")).to_have_attribute(
            "aria-pressed", "false"
        )

        assert page_errors == []

        context.close()
        browser.close()


@pytest.mark.browser
def test_guardian_pin_locks_the_page_after_setup(static_server: str) -> None:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 800},
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        page = context.new_page()
        page_errors: list[str] = []
        alerts: list[str] = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on(
            "dialog", lambda dialog: (alerts.append(dialog.message), dialog.accept())
        )

        page.goto(f"{static_server}/learning/reward/guardian/index.html")

        # 처음에는 잠금이 없고 설정 버튼만 보인다.
        expect(page.locator("#guardian-lock")).to_be_hidden()
        expect(page.locator("#guardian-pin-open")).to_be_visible()

        page.locator("#guardian-pin-open").click()
        expect(page.locator("#guardian-lock")).to_be_visible()
        page.locator("#guardian-pin-new").fill("1234")
        page.locator("#guardian-pin-confirm").fill("1234")
        page.locator("#guardian-pin-save").click()

        expect(page.locator("#guardian-lock")).to_be_hidden()
        assert alerts and alerts[0].startswith("복구 코드:")

        # 다시 열면 PIN을 묻는다.
        page.reload()
        expect(page.locator("#guardian-lock")).to_be_visible()
        page.locator("#guardian-pin-input").fill("9999")
        page.locator("#guardian-pin-submit").click()
        expect(page.locator("#guardian-lock-msg")).to_contain_text("PIN이 맞지 않아요")

        page.locator("#guardian-pin-input").fill("1234")
        page.locator("#guardian-pin-submit").click()
        expect(page.locator("#guardian-lock")).to_be_hidden()

        assert page_errors == []

        context.close()
        browser.close()


@pytest.mark.browser
def test_guardian_shows_math_retention_from_evidence(static_server: str) -> None:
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

        page.add_init_script(
            """
            (() => {
              const now = Date.now();
              const day = 24 * 60 * 60 * 1000;
              const items = [
                { id: 'ev-1', timestamp: now - 9 * day, skillId: 'math.add.within_10', a: 1, b: 2, result: 3, correct: true },
                { id: 'ev-2', timestamp: now - 1 * day, skillId: 'math.add.within_10', a: 2, b: 3, result: 5, correct: true }
              ];
              localStorage.setItem('aiden_math_learning_evidence_v1', JSON.stringify({
                schemaVersion: 1,
                lastUpdated: new Date(now).toISOString(),
                items
              }));
            })();
            """
        )

        page.goto(f"{static_server}/learning/reward/guardian/index.html")
        snapshot = page.locator("#math-progress-snapshot-section")
        expect(snapshot).to_contain_text("기억하고 있어요 (유지율)", timeout=5000)
        expect(snapshot).to_contain_text("100%")
        expect(snapshot).to_contain_text("1문제 중 1개 정답")
        expect(snapshot).to_contain_text("다시 만나기까지 보통 8일 걸렸어요")

        assert page_errors == []

        context.close()
        browser.close()


@pytest.mark.browser
def test_guardian_subject_summary_shows_topic_accuracy(static_server: str) -> None:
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

        stats = json.dumps(
            {
                "spelling": {
                    "levels": {"0": {"attempts": 4, "correct": 3, "totalTime": 10}},
                    "weaknesses": {},
                },
                "reading": {
                    "levels": {"0": {"attempts": 2, "correct": 2, "totalTime": 4}},
                    "weaknesses": {},
                },
                "_updated_at": 1,
            },
            ensure_ascii=False,
        )
        page.add_init_script(
            f"localStorage.setItem('aiden_korean_stats', {json.dumps(stats)});"
        )

        page.goto(f"{static_server}/learning/reward/guardian/index.html")
        page.wait_for_selector("#tab-korean", state="visible", timeout=5000)
        page.locator("#tab-korean").click()

        expect(page.locator("#subject-summary-section")).to_be_visible()
        content = page.locator("#subject-summary-content")
        expect(content).to_contain_text("받침/맞춤법")
        expect(content).to_contain_text("75% · 4번")
        expect(content).to_contain_text("가장 도움이 필요한 주제: 받침/맞춤법")

        # 수학 탭으로 돌아가면 수학 스냅샷만 보이고 요약 카드는 숨는다.
        page.locator("#tab-math").click()
        expect(page.locator("#subject-summary-section")).to_be_hidden()

        assert page_errors == []

        context.close()
        browser.close()
