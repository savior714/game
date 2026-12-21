"""주별 부엉이 성장 계약: 지금 주간 세트의 숙달률만으로 캐릭터가 자란다.

과거에는 전체 단어의 누적 점수(알 0점 ~ 선생님 25점)를 써서, 일반 단어를
25개만 익혀도 첫 주부터 부엉이 선생님이 됐다. 주간 세트가 교체되면 성장률이
0%로 돌아가 알부터 다시 자라는지, 주간 단어 외의 기록이 성장을 막지 않는지
실제 브라우저에서 확인한다.
"""

from __future__ import annotations

import http.server
import socketserver
import threading
from pathlib import Path

import pytest
from playwright.sync_api import Page, sync_playwright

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
        # 성장률은 '이번 주 세트' 기준이라, 주간 단어 세트를 심어 둔다.
        browser_page.add_init_script(
            """
            (() => {
              const items = Array.from({ length: 10 }, (_, i) => ({
                itemId: 'w' + (i + 1),
                word: 'word' + (i + 1),
                academyDescription: '뜻' + (i + 1),
                ko: '뜻' + (i + 1),
                icon: '📘'
              }));
              localStorage.setItem('aiden_weekly_vocabulary_v2', JSON.stringify({
                schemaVersion: 1, setId: '2026-09-25', title: '주간 영단어', items
              }));
            })();
            """
        )
        errors: list[str] = []
        browser_page.on("pageerror", lambda error: errors.append(str(error)))
        browser_page.goto(f"{static_server}{ENGLISH_URL}")
        browser_page.wait_for_selector("#game-area", state="visible", timeout=5000)
        yield browser_page
        assert errors == [], f"page errors: {errors}"
        context.close()
        browser.close()


def _seed_weekly_stages(
    page: Page, mastered_ratio: float | None, general_stage: int = 0
) -> None:
    """주간 단어 중 비율만큼 단계 3으로, 원하면 일반 단어도 지정 단계로 심는다."""
    page.evaluate(
        """([ratio, generalStage]) => {
            const set = WeeklyVocabularyStore.getCurrentSet();
            const words = [...new Set(set.items.map(i => String(i.word || i.answer).toLowerCase()))];
            const records = {};
            if (ratio !== null) {
                const mastered = Math.round(words.length * ratio);
                for (const w of words.slice(0, mastered)) {
                    records['w:' + w] = { stage: 3, review: false, nextDir: 'ko2en', updatedAt: 1 };
                }
            }
            if (generalStage > 0) {
                for (const w of words) {
                    records['g:' + w] = { stage: generalStage, review: false, nextDir: 'ko2en', updatedAt: 1 };
                }
            }
            localStorage.setItem('aiden_english_word_stages_v1', JSON.stringify({
                schemaVersion: EnglishStageStore.SCHEMA_VERSION, words: records, _updated_at: 1,
            }));
            EnglishStageStore.reload();
            updateCharacter(false);
        }""",
        [mastered_ratio, general_stage],
    )


def _char_state(page: Page) -> tuple[str, str]:
    return page.evaluate(
        """() => [
            document.getElementById('char-name').textContent,
            document.getElementById('char-bar-fill').style.width,
        ]"""
    )


@pytest.mark.browser
def test_caption_names_weekly_growth(page: Page) -> None:
    caption = page.locator("#char-caption").text_content() or ""
    assert "이번 주 단어를 익히면" in caption
    assert "부엉이가 자라요" in caption


@pytest.mark.browser
def test_fresh_week_starts_as_egg(page: Page) -> None:
    page.evaluate(
        "() => { localStorage.removeItem('aiden_english_word_stages_v1'); "
        "EnglishStageStore.reload(); updateCharacter(false); }"
    )
    name, bar = _char_state(page)
    assert name == "알"
    assert bar == "0%"


@pytest.mark.browser
def test_general_word_stages_do_not_grow_owl(page: Page) -> None:
    _seed_weekly_stages(page, None, general_stage=3)
    name, bar = _char_state(page)
    assert name == "알"
    assert bar == "0%"


@pytest.mark.browser
def test_partial_weekly_mastery_shows_intermediate_stage(page: Page) -> None:
    _seed_weekly_stages(page, 0.7)
    name, bar = _char_state(page)
    assert name == "어른 부엉이"
    assert bar != "0%"


@pytest.mark.browser
def test_full_weekly_mastery_reaches_teacher(page: Page) -> None:
    _seed_weekly_stages(page, 1.0)
    name, bar = _char_state(page)
    assert name == "부엉이 선생님"
    assert bar == "100%"
