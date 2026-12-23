"""주제 목록이 데이터에서 오고, 목록에서 빠진 주제의 옛 기록이 보존되는지 브라우저로 검증한다."""

from __future__ import annotations

import http.server
import json
import threading
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent

CASES = [
    (
        "korean",
        "learning/korean/index.html",
        "learning/korean/data/words.json",
        "aiden_korean_stats",
    ),
    (
        "science",
        "learning/science/index.html",
        "learning/science/data/questions.json",
        "aiden_science_stats",
    ),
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
def page():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 800},
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        pg = context.new_page()
        page_errors: list[str] = []
        pg.on("pageerror", lambda error: page_errors.append(str(error)))

        yield pg, page_errors

        context.close()
        browser.close()


@pytest.mark.browser
@pytest.mark.parametrize("subject,page_path,data_path,stats_key", CASES)
def test_subject_domains_come_from_data_and_legacy_records_survive(
    static_server: str, page, subject, page_path, data_path, stats_key
) -> None:
    pg, page_errors = page
    data_file = REPO_ROOT / data_path
    extended = json.loads(data_file.read_text(encoding="utf-8"))
    extended["test_topic"] = [
        ["새 주제 시험 문제", "정답", ["정답", "다른 답"], 1, "test_tag"]
    ]

    # 목록에서 빠진 옛 주제의 기록을 심어 둔다.
    seed = json.dumps(
        {
            "retired_topic": {
                "levels": {"0": {"attempts": 4, "correct": 3, "totalTime": 10}},
                "weaknesses": {"old": {"attempts": 4, "correct": 3}},
            }
        }
    )
    pg.add_init_script(f"localStorage.setItem('{stats_key}', {json.dumps(seed)});")
    pg.route(
        f"**/data/{data_file.name}",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(extended, ensure_ascii=False),
        ),
    )

    pg.goto(f"{static_server}/{page_path}")
    pg.wait_for_function(
        "() => document.getElementById('question').textContent.trim().length > 0",
        timeout=5000,
    )

    pg.locator("#answer-buttons .answer-btn").first.click()
    pg.wait_for_selector("#next-btn", state="visible", timeout=5000)

    saved = json.loads(pg.evaluate(f"() => localStorage.getItem('{stats_key}')"))
    assert "test_topic" in saved, (
        f"{subject}: 데이터의 새 주제가 통계에 만들어지지 않았습니다."
    )
    assert "retired_topic" in saved, (
        f"{subject}: 목록에서 빠진 주제의 옛 기록이 사라졌습니다."
    )
    assert saved["retired_topic"]["levels"]["0"]["attempts"] == 4
    assert page_errors == []
