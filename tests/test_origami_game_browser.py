"""Browser acceptance tests for the origami free-play journey."""

from __future__ import annotations

import functools
import http.server
import os
import threading
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def server():
    handler = functools.partial(
        http.server.SimpleHTTPRequestHandler, directory=str(ROOT)
    )
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{srv.server_port}"
    srv.shutdown()
    srv.server_close()
    thread.join()


@pytest.fixture
def page(server):
    with sync_playwright() as playwright:
        options = {
            "headless": True,
            "args": ["--no-sandbox", "--disable-dev-shm-usage"],
        }
        if os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"):
            options["executable_path"] = os.environ["PLAYWRIGHT_CHROMIUM_EXECUTABLE"]
        browser = playwright.chromium.launch(**options)
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        page.set_default_timeout(10000)
        page.route(
            "**/*",
            lambda route: (
                route.continue_()
                if route.request.url.startswith(server)
                else route.abort()
            ),
        )
        yield page
        browser.close()


def test_origami_drag_tap_completion_and_reentry_browser(page, server) -> None:
    page.goto(f"{server}/games/origami/index.html", wait_until="domcontentloaded")

    expect(page.locator("#aiden-auth-gate")).to_be_hidden()
    expect(page.locator("#model-screen")).to_be_visible()
    expect(page.locator(".model-card")).to_have_count(3)
    expect(page.locator(".study-game-choice")).to_have_count(0)

    page.locator('[data-model="boat"]').click()
    expect(page.locator("#step-title")).to_have_text("종이를 반으로 접어요")

    # The artwork is generated from the fold simulation: one flap group for the
    # first fold, plus the crease line and the arrow that shows the way.
    stage = page.locator("#paper-stage")
    expect(stage.locator(".paper-frame")).to_have_count(1)
    expect(stage.locator(".flap")).to_have_count(1)
    expect(stage.locator(".fold-guide__crease")).to_have_count(1)
    expect(stage.locator(".fold-guide__arrow")).to_have_count(1)
    idle_transform = stage.locator(".flap").first.get_attribute("transform")

    # A drag in the instructed direction folds the top half down onto the bottom.
    box = stage.bounding_box()
    assert box is not None
    center_x = box["x"] + box["width"] / 2
    center_y = box["y"] + box["height"] / 2
    page.mouse.move(center_x, center_y)
    page.mouse.down()
    idle_camera = stage.locator(".paper-frame").get_attribute("transform")
    page.mouse.move(center_x, center_y + 40, steps=4)
    # Mid-drag the paper is standing up: the flap transform must have changed.
    mid_transform = stage.locator(".flap").first.get_attribute("transform")
    assert mid_transform != idle_transform, "flap does not follow the finger"
    # ...and the camera moves with the hand, so the fold is one continuous motion.
    mid_camera = stage.locator(".paper-frame").get_attribute("transform")
    assert mid_camera != idle_camera, "camera does not follow the finger"
    page.mouse.move(center_x, center_y + 140, steps=4)
    page.mouse.up()
    expect(page.locator("#step-counter")).to_have_text("2 / 4접기")
    expect(stage.locator(".flap")).to_have_count(
        2
    )  # the second fold tucks both corners

    page.locator("#replay-step").click()
    expect(page.locator("#game-feedback")).to_contain_text("이렇게 접혀요")

    # The button is the tap/keyboard alternative for the remaining folds.
    for _ in range(3):
        page.locator("#fold-button").click()
    expect(page.locator("#completion-screen")).to_be_visible()
    expect(page.locator("#completion-title")).to_have_text("배 완성!")

    state = page.evaluate("OrigamiGame.getState()")
    assert state["screen"] == "completion"
    assert state["progress"]["progress"]["boat"] == 4
    assert "boat" in state["progress"]["completed"]

    page.reload(wait_until="domcontentloaded")
    expect(page.locator("#model-screen")).to_be_visible()
    expect(page.locator('[data-model="boat"] .model-card__status')).to_contain_text(
        "완성했어요"
    )


def test_origami_tablet_portrait_keeps_core_flow_visible(page, server) -> None:
    page.set_viewport_size({"width": 768, "height": 1024})
    page.goto(f"{server}/games/origami/index.html", wait_until="domcontentloaded")

    expect(page.locator("#model-screen")).to_be_visible()
    expect(page.locator(".model-card")).to_have_count(3)
    assert page.evaluate(
        "document.documentElement.scrollWidth <= window.innerWidth + 1"
    )

    page.locator('[data-model="crane"]').click()
    expect(page.locator("#game-screen")).to_be_visible()
    expect(page.locator("#paper-stage")).to_be_visible()
    page.locator("#fold-button").click()
    expect(page.locator("#step-counter")).to_have_text("2 / 4접기")
