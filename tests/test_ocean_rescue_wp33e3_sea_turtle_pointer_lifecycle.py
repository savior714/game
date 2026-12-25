"""WP-33E-3 sea-turtle pointer gesture/capture lifecycle ownership.

This package verifies that the typed SeaTurtleLifecycle controller owns the
canonical sea-turtle pointer lifecycle:

- active pointer ID and capture element state
- isSeaTurtlePointerTracked(event) validation against active session/phase/pointer
- handleSeaTurtlePointerDown(event) with coordinate mapping, capture, projection
- handleSeaTurtlePointerMove(event) with coordinate mapping and projection sync
- handleSeaTurtlePointerUp(event) with result routing via host bridge
- handleSeaTurtlePointerCancel(event) with capture release and projection sync
- cancelSeaTurtlePointerForPause() cleanup with SeaTurtle.pauseCancel()
- shutdownSeaTurtlePointer() cleanup (idempotent)
- stopSeaTurtleSession() triggers pointer shutdown to avoid leftover capture

app.js retains shared rescue mission router, bindRescuePointerInput, feedback
timer/UI, RESCUE_SUCCESS transition, and mission-success handoff. Ordered-script
fallback for pointer lifecycle remains in app.js.
"""

from __future__ import annotations

import ast
import math
import sys
from pathlib import Path
from typing import Protocol

import pytest
from playwright.sync_api import Page, sync_playwright

TESTS_DIR = Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))
from test_ocean_rescue_wp11_dev_server import ViteServerFixture  # noqa: E402

REPO_ROOT = TESTS_DIR.parent
SRC = REPO_ROOT / "games" / "ocean-rescue" / "source" / "src"
CONTROLLER = SRC / "controllers" / "sea-turtle-lifecycle.ts"
APP = SRC / "app.js"
PAUSE_CONTROLLER = SRC / "pause-controller.js"
RESCUE_RUNTIME = SRC / "rescue-runtime.js"
SEA_TURTLE_INTERACTION = SRC / "sea-turtle-interaction.js"
CRAB_INTERACTION = SRC / "crab-interaction.js"
YOUNG_WHALE_INTERACTION = SRC / "young-whale-interaction.js"
RUNTIME_ABI = SRC / "contracts" / "runtime-abi.ts"
JUSTFILE = REPO_ROOT / "Justfile"

LOGICAL_WIDTH = 1280
LOGICAL_HEIGHT = 720

FORBIDDEN_CONTROLLER_TOKENS = (
    "addEventListener",
    "setTimeout",
    "completeMission",
    "startMissionSuccessPresentation",
    "Crab",
    "YoungWhale",
    "as unknown as",
    ": any",
    "as any",
    "beginSeaTurtleSuccessFeedback",
    "beginSeaTurtleFailureFeedback",
    "applySeaTurtleSuccessVisual",
    "applySeaTurtleFailureVisual",
    "setSeaTurtleDialogue",
)


def _read(path: Path) -> str:
    assert path.is_file(), f"missing required file: {path.relative_to(REPO_ROOT)}"
    return path.read_text(encoding="utf-8")


# ---------------------------------------------------------------------------
# Static ownership tests
# ---------------------------------------------------------------------------


def test_controller_declares_pointer_lifecycle_public_api() -> None:
    """Controller public API declares all pointer lifecycle methods."""
    text = _read(CONTROLLER)
    required = (
        "isSeaTurtlePointerTracked(event: PointerEvent): boolean;",
        "handleSeaTurtlePointerDown(event: PointerEvent): boolean;",
        "handleSeaTurtlePointerMove(event: PointerEvent): boolean;",
        "handleSeaTurtlePointerUp(event: PointerEvent): boolean;",
        "handleSeaTurtlePointerCancel(event: PointerEvent): boolean;",
        "cancelSeaTurtlePointerForPause(): boolean;",
        "shutdownSeaTurtlePointer(): boolean;",
    )
    for method in required:
        assert method in text, f"AppApi must declare {method}"


def test_controller_implements_pointer_lifecycle_methods() -> None:
    """Controller implements all pointer lifecycle methods."""
    text = _read(CONTROLLER)
    implementation = [
        "function isSeaTurtlePointerTracked(",
        "function handleSeaTurtlePointerDown(",
        "function handleSeaTurtlePointerMove(",
        "function handleSeaTurtlePointerUp(",
        "function handleSeaTurtlePointerCancel(",
        "function cancelSeaTurtlePointerForPause(",
        "function shutdownSeaTurtlePointer(",
    ]
    for fn in implementation:
        assert fn in text, f"controller must implement {fn}"


def test_controller_exposes_pointer_lifecycle_via_object_assign() -> None:
    """Controller exposes pointer lifecycle methods via Object.assign."""
    text = _read(CONTROLLER)
    object_assign = [
        "isSeaTurtlePointerTracked,",
        "handleSeaTurtlePointerDown,",
        "handleSeaTurtlePointerMove,",
        "handleSeaTurtlePointerUp,",
        "handleSeaTurtlePointerCancel,",
        "cancelSeaTurtlePointerForPause,",
        "shutdownSeaTurtlePointer,",
    ]
    assign_section = text.split("Object.assign(host, {")[1].split("}")[0]
    for token in object_assign:
        assert token in assign_section, f"Object.assign must expose {token.rstrip(',')}"


def test_controller_owns_pointer_state_in_closure() -> None:
    """Controller owns activePointerId and activePointerCaptureElement."""
    text = _read(CONTROLLER)
    assert "let activePointerId: number | null = null;" in text
    assert "let activePointerCaptureElement: Element | null = null;" in text


def test_controller_host_api_declares_feedback_bridge() -> None:
    """WP-33E-4: host API declares onSeaTurtleFeedbackComplete bridge."""
    text = _read(CONTROLLER)
    assert "onSeaTurtleFeedbackComplete(" in text


def test_controller_imports_sea_turtle_rope_result() -> None:
    """Controller imports SeaTurtleRopeResult from runtime-abi."""
    text = _read(CONTROLLER)
    assert "SeaTurtleRopeResult" in text


def test_controller_uses_pointer_input_boundary() -> None:
    """Controller uses PointerInput.mapRescuePoint, not raw coordinate math."""
    text = _read(CONTROLLER)
    assert "PointerInput.mapRescuePoint(event, canvas)" in text
    assert "PointerInput.activeIntent(mapped)" in text
    assert "PointerInput.inactiveIntent()" in text


def test_controller_handle_down_validates_primary_and_button() -> None:
    """handleSeaTurtlePointerDown rejects non-primary and non-button-0."""
    text = _read(CONTROLLER)
    down_body = text.split("function handleSeaTurtlePointerDown")[1].split("function ")[
        0
    ]
    assert "event.isPrimary === false" in down_body
    assert "event.button !== 0" in down_body


def test_controller_handle_down_rejects_duplicate() -> None:
    """handleSeaTurtlePointerDown rejects second pointerdown while active."""
    text = _read(CONTROLLER)
    down_body = text.split("function handleSeaTurtlePointerDown")[1].split("function ")[
        0
    ]
    assert "activePointerId !== null" in down_body
    assert "return false" in down_body


def test_controller_handle_down_stores_pointer_and_capture() -> None:
    """handleSeaTurtlePointerDown stores pointer ID, capture, and calls setPointerCapture."""
    text = _read(CONTROLLER)
    down_body = text.split("function handleSeaTurtlePointerDown")[1].split("function ")[
        0
    ]
    assert "activePointerId = event.pointerId;" in down_body
    assert "activePointerCaptureElement = captureElement;" in down_body
    assert "setPointerCapture(event.pointerId)" in down_body
    assert "host.hideAssistHand()" in down_body
    assert "syncSeaTurtleProjection(activeIntent)" in down_body


def test_controller_handle_move_validates_tracked_pointer() -> None:
    """handleSeaTurtlePointerMove only processes tracked pointer."""
    text = _read(CONTROLLER)
    move_body = text.split("function handleSeaTurtlePointerMove")[1].split("function ")[
        0
    ]
    assert "isSeaTurtlePointerTracked(event)" in move_body


def test_controller_handle_move_calls_sea_turtle_and_sync() -> None:
    """handleSeaTurtlePointerMove calls SeaTurtle.pointerMove and syncs projection."""
    text = _read(CONTROLLER)
    move_body = text.split("function handleSeaTurtlePointerMove")[1].split("function ")[
        0
    ]
    assert "SeaTurtle?.pointerMove(event.pointerId, mapped.x, mapped.y)" in move_body
    assert "syncSeaTurtleProjection(activeIntent)" in move_body


def test_controller_handle_up_routes_feedback() -> None:
    """WP-33E-4: handleSeaTurtlePointerUp calls beginSeaTurtleFeedback."""
    text = _read(CONTROLLER)
    up_body = text.split("function handleSeaTurtlePointerUp")[1].split("function ")[0]
    assert "beginSeaTurtleFeedback(result)" in up_body
    assert "releaseActivePointerCapture()" in up_body
    assert "clearSeaTurtlePointerState()" in up_body


def test_controller_handle_up_handles_no_mapped_point() -> None:
    """handleSeaTurtlePointerUp calls pointerCancel when no mapped point."""
    text = _read(CONTROLLER)
    up_body = text.split("function handleSeaTurtlePointerUp")[1].split("function ")[0]
    assert "SeaTurtle?.pointerCancel(event.pointerId)" in up_body


def test_controller_handle_cancel_validates_tracked_pointer() -> None:
    """handleSeaTurtlePointerCancel only processes tracked pointer."""
    text = _read(CONTROLLER)
    cancel_body = text.split("function handleSeaTurtlePointerCancel")[1].split(
        "function "
    )[0]
    assert "activePointerId === null" in cancel_body
    assert "event.pointerId !== activePointerId" in cancel_body


def test_controller_handle_cancel_releases_and_clears() -> None:
    """handleSeaTurtlePointerCancel releases capture and clears state."""
    text = _read(CONTROLLER)
    cancel_body = text.split("function handleSeaTurtlePointerCancel")[1].split(
        "function "
    )[0]
    assert "SeaTurtle?.pointerCancel(event.pointerId)" in cancel_body
    assert "releaseActivePointerCapture()" in cancel_body
    assert "clearSeaTurtlePointerState()" in cancel_body
    assert "syncSeaTurtleProjection(" in cancel_body


def test_controller_pause_cancellation_calls_pause_cancel() -> None:
    """cancelSeaTurtlePointerForPause calls SeaTurtle.pauseCancel()."""
    text = _read(CONTROLLER)
    pause_body = text.split("function cancelSeaTurtlePointerForPause")[1].split(
        "function "
    )[0]
    assert "releaseActivePointerCapture()" in pause_body
    assert "clearSeaTurtlePointerState()" in pause_body
    assert "SeaTurtle.pauseCancel()" in pause_body
    assert "syncSeaTurtleProjection(" in pause_body


def test_controller_shutdown_is_idempotent() -> None:
    """shutdownSeaTurtlePointer is safe to call multiple times."""
    text = _read(CONTROLLER)
    shutdown_body = text.split("function shutdownSeaTurtlePointer")[1].split(
        "function "
    )[0]
    assert "releaseActivePointerCapture()" in shutdown_body
    assert "clearSeaTurtlePointerState()" in shutdown_body
    assert "return true;" in shutdown_body


def test_controller_stop_session_triggers_pointer_shutdown() -> None:
    """stopSeaTurtleSession calls shutdownSeaTurtlePointer to avoid leftover capture."""
    text = _read(CONTROLLER)
    stop_body = text.split("function stopSeaTurtleSession")[1].split("function ")[0]
    assert "shutdownSeaTurtlePointer()" in stop_body


def test_controller_does_not_own_feedback_or_timer() -> None:
    """Controller must not own feedback timer, UI, or completion handoff."""
    text = _read(CONTROLLER)
    for token in FORBIDDEN_CONTROLLER_TOKENS:
        assert token not in text, f"controller must not own: {token}"


def test_controller_does_not_use_any_types() -> None:
    """Controller must not use any, unknown double-cast, or ts-ignore."""
    text = _read(CONTROLLER)
    assert ": any" not in text
    assert "as any" not in text
    assert "as unknown as" not in text
    assert "@ts-ignore" not in text
    assert "// @ts-ignore" not in text


def test_app_js_delegates_pointer_lifecycle_to_controller() -> None:
    """app.js delegates pointer lifecycle to controller when available.

    The pointer-down path goes through the sea-turtle-interaction module
    directly; the move/up/cancel/pause/shutdown paths keep the App bridge.
    """
    text = _read(APP)
    pause_text = _read(PAUSE_CONTROLLER)
    rescue_runtime = _read(RESCUE_RUNTIME)
    delegation_checks = (
        "handleSeaTurtlePointerDown(event, mapped);",
        'typeof host.getApp().isSeaTurtlePointerTracked === "function"',
        'typeof host.getApp().handleSeaTurtlePointerMove === "function"',
        'typeof host.getApp().handleSeaTurtlePointerUp === "function"',
        'typeof host.getApp().handleSeaTurtlePointerCancel === "function"',
        'typeof host.getApp().shutdownSeaTurtlePointer === "function"',
    )
    for check in delegation_checks:
        assert check in rescue_runtime, f"rescue-runtime.js must delegate to {check}"
    assert "getApp: function () { return App; }" in text, (
        "app.js must hand the live App object to PauseController"
    )
    assert "host.getApp()" in pause_text, (
        "pause-controller.js must resolve the live App through host.getApp()"
    )
    assert 'typeof app.cancelSeaTurtlePointerForPause === "function"' in pause_text, (
        "pause-controller.js must delegate cancel-for-pause to the installed App method"
    )


def test_app_js_retains_ordered_script_fallback_for_pointer() -> None:
    """The ordered-script fallback for pointer lifecycle lives in the
    sea-turtle-interaction module (extracted from app.js)."""
    text = _read(SEA_TURTLE_INTERACTION)
    required = (
        "seaTurtlePointerId = event.pointerId;",
        'seaTurtlePointerCaptureEl = document.getElementById("ocean-rescue-canvas");',
        "seaTurtlePointerCaptureEl.setPointerCapture(event.pointerId)",
        "seaTurtlePointerCaptureEl.releasePointerCapture(seaTurtlePointerId)",
        "seaTurtlePointerId = null;",
        "seaTurtlePointerCaptureEl = null;",
    )
    for token in required:
        assert token in text


def test_app_js_retains_feedback_timer_and_ui() -> None:
    """Feedback timer, UI, and completion handoff live in the
    sea-turtle-interaction module (extracted from app.js)."""
    text = _read(SEA_TURTLE_INTERACTION)
    required = (
        "function beginSeaTurtleSuccessFeedback(ropeId)",
        "function beginSeaTurtleFailureFeedback(ropeId)",
        "function completeSeaTurtleFeedback(sequence)",
        'host.schedulePauseableTimer("sea-turtle-feedback"',
        "SeaTurtle.finishFeedback()",
        "State.beginTransition(State.Phases.RESCUE_SUCCESS)",
        "host.startMissionSuccessPresentation(sequence)",
    )
    for token in required:
        assert token in text


def test_app_js_retains_shared_listener_and_router() -> None:
    """The rescue runtime retains shared rescue listener binding and mission router."""
    rescue_runtime = _read(RESCUE_RUNTIME)
    assert "function bindRescuePointerInput(canvas)" in rescue_runtime
    for event_name in ("pointerdown", "pointermove", "pointerup", "pointercancel"):
        assert f'canvas.addEventListener("{event_name}"' in rescue_runtime
    for mission_branch in (
        "missionId === SeaTurtle.MissionId",
        "missionId === Crab.MissionId",
        "missionId === YoungWhale.MissionId",
    ):
        assert mission_branch in rescue_runtime


def test_crab_and_young_whale_unchanged() -> None:
    """Crab and young-whale pointer handling lives in their interaction
    modules (extracted from app.js)."""
    crab_text = _read(CRAB_INTERACTION)
    whale_text = _read(YOUNG_WHALE_INTERACTION)
    crab_required = (
        "function handleCrabPointerDown(event, mapped)",
        "crabPointerId = event.pointerId;",
        "crabPointerCaptureEl.setPointerCapture(event.pointerId)",
    )
    whale_required = (
        "function handleYoungWhalePointerDown(event, mapped)",
        "youngWhalePointerId = event.pointerId;",
        "youngWhalePointerCaptureEl.setPointerCapture(event.pointerId)",
    )
    for token in crab_required:
        assert token in crab_text, f"crab-interaction.js must retain {token}"
    for token in whale_required:
        assert token in whale_text, f"young-whale-interaction.js must retain {token}"


# ---------------------------------------------------------------------------
# Justfile recipe verification
# ---------------------------------------------------------------------------


def test_justfile_includes_wp33e3_test_in_focused_recipe() -> None:
    """Justfile includes WP-33E-3 test in sea-turtle lifecycle focused recipe."""
    text = _read(JUSTFILE)
    recipe = text.split("check-ocean-rescue-sea-turtle-lifecycle-controller:", 1)[
        1
    ].split("\n# ", 1)[0]
    assert "tests/test_ocean_rescue_wp33e3_sea_turtle_pointer_lifecycle.py" in recipe


# ---------------------------------------------------------------------------
# Browser pointer capture lifecycle proof (trusted Playwright mouse gestures)
# ---------------------------------------------------------------------------


class _PointerMouseLike(Protocol):
    """Minimum structural contract for the mouse object on a pointer page."""

    def move(self, x: int | float, y: int | float) -> None: ...

    def down(self) -> None: ...

    def up(self) -> None: ...


class _PointerPageLike(Protocol):
    """Minimum structural contract the pointer helpers consume from a page.

    Both real Playwright ``Page`` and the test-only ``_FakePage`` satisfy
    this protocol, so helpers can accept either without ``Any``, ``cast``,
    or ``type: ignore`` on the call sites.
    """

    mouse: _PointerMouseLike

    def wait_for_timeout(self, ms: int) -> None: ...

    def evaluate(self, expression: str) -> object: ...


def _instrument(page: Page, base_url: str):
    page_errors: list[str] = []
    console_errors: list[str] = []
    request_failures: list[dict[str, object]] = []
    external_requests: list[str] = []
    page.on("pageerror", lambda error: page_errors.append(str(error)))
    page.on(
        "console",
        lambda message: (
            console_errors.append(message.text) if message.type == "error" else None
        ),
    )
    page.on(
        "requestfailed",
        lambda request: request_failures.append(
            {"url": request.url, "failure": request.failure}
        ),
    )
    page.on(
        "request",
        lambda request: (
            external_requests.append(request.url)
            if not request.url.startswith(base_url)
            else None
        ),
    )
    return page_errors, console_errors, request_failures, external_requests


def _assert_quality_gates(errors) -> None:
    page_errors, console_errors, request_failures, external_requests = errors
    assert page_errors == [], f"page errors: {page_errors}"
    assert console_errors == [], f"console errors: {console_errors}"
    assert request_failures == [], f"request failures: {request_failures}"
    assert [
        url
        for url in external_requests
        if not url.startswith("data:")
        and "localhost" not in url
        and "127.0.0.1" not in url
    ] == [], f"external requests: {external_requests}"


def _boot_app(page: Page) -> None:
    page.wait_for_selector(
        "#ocean-rescue-root[data-ocean-rescue-ready=true]", timeout=20000
    )


def _force_rescue_active(page: Page) -> None:
    page.evaluate(
        """() => {
          OceanRescue.State.forcePhase(OceanRescue.State.Phases.RESCUE_ACTIVE);
        }"""
    )


def _set_active_rescue_sequence(page: Page, sequence):
    page.evaluate("(seq) => OceanRescue.App.setActiveRescueSequence(seq)", sequence)


def _make_sea_turtle_sequence(page: Page, sequence_id: int):
    return page.evaluate(
        """(id) => {
          const Rescue = OceanRescue.Rescue;
          const content = Rescue.getMissionContent('sea-turtle');
          return {
            sequenceId: id,
            missionId: 'sea-turtle',
            gupId: 'gup-c',
            missionContent: content,
            tutorialComplete: true,
            tutorialSkipped: true,
          };
        }""",
        sequence_id,
    )


def _canvas_logical_to_client(canvas_el, logical_x, logical_y):
    return canvas_el.evaluate(
        """(el, [lx, ly]) => {
          const rect = el.getBoundingClientRect();
          const logicalW = 1280;
          const logicalH = 720;
          const scaleX = rect.width / logicalW;
          const scaleY = rect.height / logicalH;
          return {
            x: Math.round(rect.left + lx * scaleX),
            y: Math.round(rect.top + ly * scaleY),
          };
        }""",
        [logical_x, logical_y],
    )


def _install_pointer_trace(page: Page) -> None:
    page.evaluate(
        """() => {
          window.__wp33e3Trace = {
            pointerId: null,
            downCount: 0,
            downTrusted: null,
            downPointerType: null,
            moveCount: 0,
            upCount: 0,
            cancelCount: 0,
            upPointerId: null,
            upTrusted: null,
            cancelPointerId: null,
            cancelTrusted: null,
            cancelPointerType: null
          };
          const canvas = document.getElementById('ocean-rescue-canvas');
          if (!canvas) return;
          canvas.addEventListener('pointerdown', (e) => {
            window.__wp33e3Trace.pointerId = e.pointerId;
            window.__wp33e3Trace.downCount += 1;
            window.__wp33e3Trace.downTrusted = e.isTrusted;
            window.__wp33e3Trace.downPointerType = e.pointerType;
          });
          canvas.addEventListener('pointermove', (e) => {
            window.__wp33e3Trace.moveCount += 1;
          });
          canvas.addEventListener('pointerup', (e) => {
            window.__wp33e3Trace.upCount += 1;
            window.__wp33e3Trace.upPointerId = e.pointerId;
            window.__wp33e3Trace.upTrusted = e.isTrusted;
          });
          canvas.addEventListener('pointercancel', (e) => {
            window.__wp33e3Trace.cancelCount += 1;
            window.__wp33e3Trace.cancelPointerId = e.pointerId;
            window.__wp33e3Trace.cancelTrusted = e.isTrusted;
            window.__wp33e3Trace.cancelPointerType = e.pointerType;
          });
        }"""
    )


def _start_session(page: Page, seq) -> None:
    result = page.evaluate("(seq) => OceanRescue.App.startSeaTurtleSession(seq)", seq)
    assert result is True, "startSeaTurtleSession must return true"


def _ensure_canvas_visible(page: Page) -> None:
    page.evaluate(
        """() => {
          const profile = document.getElementById('ocean-rescue-profile-choice');
          if (profile) {
            profile.style.display = 'none';
          }
          const c = document.getElementById('ocean-rescue-canvas');
          if (c && c.parentElement) {
            c.parentElement.style.display = 'block';
          }
        }"""
    )
    page.wait_for_function(
        "() => { "
        "  const c = document.getElementById('ocean-rescue-canvas'); "
        "  return c && c.offsetWidth > 0 && c.offsetHeight > 0; "
        "}",
        timeout=5000,
    )


def _trigger_pointer_down(
    page: Page | _PointerPageLike, start_client: dict
) -> int | float:
    """Move to position and press mouse button so the browser generates a trusted pointerdown.

    The canvas trace listener records the real browser-assigned pointerId,
    which is returned for subsequent capture/release verification.
    """
    page.mouse.move(start_client["x"], start_client["y"])
    page.mouse.down()
    pointer_id = page.evaluate("() => window.__wp33e3Trace.pointerId")
    assert pointer_id is not None, (
        "trusted pointerdown did not fire or trace listener did not record pointerId"
    )
    assert isinstance(pointer_id, (int, float)) and not isinstance(pointer_id, bool), (
        f"observed pointerId must be a number, got {type(pointer_id).__name__}"
    )
    assert math.isfinite(pointer_id), (
        f"observed pointerId must be finite, got {pointer_id}"
    )
    assert pointer_id == math.trunc(pointer_id), (
        f"observed pointerId must be integer-valued, got {pointer_id}"
    )
    return pointer_id


def _begin_sea_turtle_touch_gesture(
    page: Page | _PointerPageLike, context, client_x: int, client_y: int
) -> tuple:
    """Begin a native touch gesture: create CDP session, enable touch, dispatch touchStart.

    Returns (cdp_session, observed_pointer_id) so the caller can perform
    intermediate checks (capture verification, snapshot, tracking) before
    completing the gesture with _end_sea_turtle_touch_gesture.

    The CDP session remains open and touch emulation stays enabled until
    _end_sea_turtle_touch_gesture is called.

    If an exception occurs after session creation, partial resources are
    cleaned up via _end_sea_turtle_touch_gesture before re-raising.
    """
    cdp = context.new_cdp_session(page)
    try:
        cdp.send(
            "Emulation.setTouchEmulationEnabled",
            {
                "enabled": True,
                "maxTouchPoints": 1,
            },
        )
        cdp.send(
            "Input.dispatchTouchEvent",
            {
                "type": "touchStart",
                "touchPoints": [{"x": client_x, "y": client_y, "id": 100}],
            },
        )
        page.wait_for_timeout(150)
        pointer_id = page.evaluate("() => window.__wp33e3Trace.pointerId")
        assert pointer_id is not None, (
            "trusted pointerdown did not fire or trace listener did not record pointerId"
        )
        assert isinstance(pointer_id, (int, float)) and not isinstance(
            pointer_id, bool
        ), f"observed pointerId must be a number, got {type(pointer_id).__name__}"
        assert math.isfinite(pointer_id), (
            f"observed pointerId must be finite, got {pointer_id}"
        )
        assert pointer_id == math.trunc(pointer_id), (
            f"observed pointerId must be integer-valued, got {pointer_id}"
        )
        return cdp, pointer_id
    except Exception:
        _end_sea_turtle_touch_gesture(cdp, page, cancel=True)
        raise


def _end_sea_turtle_touch_gesture(
    cdp, page: Page | _PointerPageLike, *, cancel: bool = False
) -> None:
    """Complete a native touch gesture: optionally dispatch touchCancel, then cleanup.

    If cancel=True, dispatches touchCancel with an empty touchPoints array
    through the same CDP session. Then disables touch emulation and detaches
    the session. Safe to call even if an exception occurred.
    """
    if cancel and cdp is not None:
        try:
            cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchCancel",
                    "touchPoints": [],
                },
            )
        except Exception:
            pass
    if cdp is None:
        return
    try:
        cdp.send(
            "Emulation.setTouchEmulationEnabled",
            {
                "enabled": False,
                "maxTouchPoints": 0,
            },
        )
    except Exception:
        pass
    try:
        cdp.detach()
    except Exception:
        pass


def _trigger_pointer_up(page: Page, client_x: int, client_y: int) -> None:
    """Generate a trusted browser pointerup via Playwright mouse input.

    Moves the cursor to (client_x, client_y) and releases the mouse button
    using page.mouse.up(), which produces a native isTrusted=true PointerEvent
    with the same browser-assigned pointerId that was observed during the
    preceding trusted pointerdown.
    """
    page.mouse.move(client_x, client_y)
    page.mouse.up()


def _check_pointer_capture(page: Page, pointer_id: int | float) -> None:
    """Verify native hasPointerCapture is true. Controller state is not a fallback."""
    has_capture = page.evaluate(
        "(id) => { "
        "  const canvas = document.getElementById('ocean-rescue-canvas'); "
        "  if (!canvas || typeof canvas.hasPointerCapture !== 'function') return null; "
        "  return canvas.hasPointerCapture(id); "
        "}",
        pointer_id,
    )
    assert has_capture is True, (
        f"native hasPointerCapture({pointer_id}) must be true after pointerdown, got {has_capture}"
    )


def _check_pointer_release(page: Page, pointer_id: int | float) -> None:
    """Verify native hasPointerCapture is false. Controller state is not a fallback."""
    has_capture = page.evaluate(
        "(id) => { "
        "  const canvas = document.getElementById('ocean-rescue-canvas'); "
        "  if (!canvas || typeof canvas.hasPointerCapture !== 'function') return null; "
        "  return canvas.hasPointerCapture(id); "
        "}",
        pointer_id,
    )
    assert has_capture is False, (
        f"native hasPointerCapture({pointer_id}) must be false after release, got {has_capture}"
    )


def test_pointer_down_acquires_capture_and_sets_active() -> None:
    """pointerdown on rope-1 start acquires capture and sets pointerActive=true."""
    with ViteServerFixture() as server:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": LOGICAL_WIDTH, "height": LOGICAL_HEIGHT}
            )
            context.add_init_script("localStorage.clear(); sessionStorage.clear();")
            page = context.new_page()
            errors = _instrument(page, server.base_url)
            page.goto(f"{server.base_url}/index.dev.html")
            _boot_app(page)
            _force_rescue_active(page)

            seq = _make_sea_turtle_sequence(page, 1)
            _set_active_rescue_sequence(page, seq)
            _start_session(page, seq)

            _ensure_canvas_visible(page)
            _install_pointer_trace(page)

            rope_start = page.evaluate(
                "() => { "
                "  const r = OceanRescue.SeaTurtle.Ropes[0]; "
                "  return { x: r.start.x, y: r.start.y }; "
                "}"
            )

            canvas = page.locator("#ocean-rescue-canvas")
            start_client = _canvas_logical_to_client(
                canvas, rope_start["x"], rope_start["y"]
            )

            observed_pointer_id = _trigger_pointer_down(page, start_client)

            snapshot = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot["pointerActive"] is True, (
                "pointerActive must be true after pointerdown"
            )

            trace = page.evaluate("() => window.__wp33e3Trace")
            assert trace["downCount"] == 1, "pointerdown listener must fire once"
            assert isinstance(observed_pointer_id, (int, float)), (
                "observed pointerId must be a number"
            )
            assert observed_pointer_id == observed_pointer_id, (
                "pointerId must be finite"
            )

            _check_pointer_capture(page, observed_pointer_id)

            tracked = page.evaluate(
                "(id) => OceanRescue.App.isTrackedSeaTurtlePointer(id)",
                observed_pointer_id,
            )
            assert tracked is True, "controller must track the captured pointerId"

            _assert_quality_gates(errors)
            context.close()
            browser.close()


def test_pointer_move_keeps_same_captured_pointer() -> None:
    """pointermove after down uses the same captured pointer and keeps active."""
    with ViteServerFixture() as server:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": LOGICAL_WIDTH, "height": LOGICAL_HEIGHT}
            )
            context.add_init_script("localStorage.clear(); sessionStorage.clear();")
            page = context.new_page()
            errors = _instrument(page, server.base_url)
            page.goto(f"{server.base_url}/index.dev.html")
            _boot_app(page)
            _force_rescue_active(page)

            seq = _make_sea_turtle_sequence(page, 2)
            _set_active_rescue_sequence(page, seq)
            _start_session(page, seq)

            _ensure_canvas_visible(page)
            _install_pointer_trace(page)

            rope_start = page.evaluate(
                "() => { "
                "  const r = OceanRescue.SeaTurtle.Ropes[0]; "
                "  return { x: r.start.x, y: r.start.y }; "
                "}"
            )
            rope_end = page.evaluate(
                "() => { "
                "  const r = OceanRescue.SeaTurtle.Ropes[0]; "
                "  return { x: r.end.x, y: r.end.y }; "
                "}"
            )

            canvas = page.locator("#ocean-rescue-canvas")
            start_client = _canvas_logical_to_client(
                canvas, rope_start["x"], rope_start["y"]
            )
            end_client = _canvas_logical_to_client(canvas, rope_end["x"], rope_end["y"])

            observed_pointer_id = _trigger_pointer_down(page, start_client)

            steps = 5
            for i in range(1, steps + 1):
                frac = i / steps
                move_x = int(
                    start_client["x"] + (end_client["x"] - start_client["x"]) * frac
                )
                move_y = int(
                    start_client["y"] + (end_client["y"] - start_client["y"]) * frac
                )
                page.mouse.move(move_x, move_y)

            trace_after = page.evaluate("() => window.__wp33e3Trace")
            assert trace_after["moveCount"] > 0, (
                "pointermove listener must fire during drag"
            )

            snapshot = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot["pointerActive"] is True, (
                "pointerActive must remain true during pointermove"
            )

            _check_pointer_capture(page, observed_pointer_id)

            tracked = page.evaluate(
                "(id) => OceanRescue.App.isTrackedSeaTurtlePointer(id)",
                observed_pointer_id,
            )
            assert tracked is True, (
                "controller must still track the same pointerId after moves"
            )

            _trigger_pointer_up(page, end_client["x"], end_client["y"])
            _assert_quality_gates(errors)
            context.close()
            browser.close()


def test_pointer_up_releases_capture_and_clears_active() -> None:
    """pointerup releases capture and sets pointerActive=false."""
    with ViteServerFixture() as server:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": LOGICAL_WIDTH, "height": LOGICAL_HEIGHT}
            )
            context.add_init_script("localStorage.clear(); sessionStorage.clear();")
            page = context.new_page()
            errors = _instrument(page, server.base_url)
            page.goto(f"{server.base_url}/index.dev.html")
            _boot_app(page)
            _force_rescue_active(page)

            seq = _make_sea_turtle_sequence(page, 3)
            _set_active_rescue_sequence(page, seq)
            _start_session(page, seq)

            _ensure_canvas_visible(page)
            _install_pointer_trace(page)

            rope_start = page.evaluate(
                "() => { "
                "  const r = OceanRescue.SeaTurtle.Ropes[0]; "
                "  return { x: r.start.x, y: r.start.y }; "
                "}"
            )

            canvas = page.locator("#ocean-rescue-canvas")
            start_client = _canvas_logical_to_client(
                canvas, rope_start["x"], rope_start["y"]
            )

            observed_pointer_id = _trigger_pointer_down(page, start_client)

            _check_pointer_capture(page, observed_pointer_id)

            _trigger_pointer_up(page, start_client["x"], start_client["y"])

            trace_after = page.evaluate("() => window.__wp33e3Trace")
            assert trace_after["upCount"] == 1, "pointerup listener must fire once"
            assert trace_after["upTrusted"] is True, (
                f"pointerup must be trusted (isTrusted=true), got {trace_after['upTrusted']}"
            )
            assert trace_after["upPointerId"] == observed_pointer_id, (
                f"pointerup pointerId must match pointerdown pointerId, "
                f"got upPointerId={trace_after['upPointerId']}, "
                f"observed_pointer_id={observed_pointer_id}"
            )

            snapshot = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot["pointerActive"] is False, (
                "pointerActive must be false after pointerup"
            )

            _check_pointer_release(page, observed_pointer_id)

            tracked = page.evaluate(
                "(id) => OceanRescue.App.isTrackedSeaTurtlePointer(id)",
                observed_pointer_id,
            )
            assert tracked is False, (
                "controller must not track the pointerId after pointerup"
            )

            _assert_quality_gates(errors)
            context.close()
            browser.close()


def test_pause_releases_active_pointer_capture() -> None:
    """enterPause releases active capture and sets pointerActive=false."""
    with ViteServerFixture() as server:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": LOGICAL_WIDTH, "height": LOGICAL_HEIGHT}
            )
            context.add_init_script("localStorage.clear(); sessionStorage.clear();")
            page = context.new_page()
            errors = _instrument(page, server.base_url)
            page.goto(f"{server.base_url}/index.dev.html")
            _boot_app(page)
            _force_rescue_active(page)

            seq = _make_sea_turtle_sequence(page, 4)
            _set_active_rescue_sequence(page, seq)
            _start_session(page, seq)

            _ensure_canvas_visible(page)
            _install_pointer_trace(page)

            rope_start = page.evaluate(
                "() => { "
                "  const r = OceanRescue.SeaTurtle.Ropes[0]; "
                "  return { x: r.start.x, y: r.start.y }; "
                "}"
            )

            canvas = page.locator("#ocean-rescue-canvas")
            start_client = _canvas_logical_to_client(
                canvas, rope_start["x"], rope_start["y"]
            )

            observed_pointer_id = _trigger_pointer_down(page, start_client)

            snapshot_before = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot_before["pointerActive"] is True

            _check_pointer_capture(page, observed_pointer_id)

            page.evaluate("() => OceanRescue.App.enterPause()")
            page.wait_for_function("OceanRescue.App.isPauseActive()", timeout=3000)

            snapshot_pause = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot_pause["pointerActive"] is False, (
                "pointerActive must be false during pause"
            )

            _check_pointer_release(page, observed_pointer_id)

            tracked_pause = page.evaluate(
                "(id) => OceanRescue.App.isTrackedSeaTurtlePointer(id)",
                observed_pointer_id,
            )
            assert tracked_pause is False, (
                "controller must not track pointerId during pause"
            )

            page.mouse.up()
            snapshot_after_up_during_pause = page.evaluate(
                "() => OceanRescue.SeaTurtle.getSnapshot()"
            )
            assert snapshot_after_up_during_pause["pointerActive"] is False, (
                "mouse.up during pause must not re-activate pointer"
            )

            page.mouse.down()
            page.mouse.up()

            _assert_quality_gates(errors)
            context.close()
            browser.close()


def test_session_shutdown_releases_active_pointer_capture() -> None:
    """stopSeaTurtleSession releases capture and clears pointerActive."""
    with ViteServerFixture() as server:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": LOGICAL_WIDTH, "height": LOGICAL_HEIGHT}
            )
            context.add_init_script("localStorage.clear(); sessionStorage.clear();")
            page = context.new_page()
            errors = _instrument(page, server.base_url)
            page.goto(f"{server.base_url}/index.dev.html")
            _boot_app(page)
            _force_rescue_active(page)

            seq = _make_sea_turtle_sequence(page, 5)
            _set_active_rescue_sequence(page, seq)
            _start_session(page, seq)

            _ensure_canvas_visible(page)
            _install_pointer_trace(page)

            rope_start = page.evaluate(
                "() => { "
                "  const r = OceanRescue.SeaTurtle.Ropes[0]; "
                "  return { x: r.start.x, y: r.start.y }; "
                "}"
            )

            canvas = page.locator("#ocean-rescue-canvas")
            start_client = _canvas_logical_to_client(
                canvas, rope_start["x"], rope_start["y"]
            )

            observed_pointer_id = _trigger_pointer_down(page, start_client)

            snapshot_before = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot_before["pointerActive"] is True

            _check_pointer_capture(page, observed_pointer_id)

            result = page.evaluate("() => OceanRescue.App.stopSeaTurtleSession()")
            assert result is True, "stopSeaTurtleSession must return true"

            active_session = page.evaluate(
                "() => OceanRescue.App.getActiveSeaTurtleSession()"
            )
            assert active_session is None, (
                "active session must be null after stopSeaTurtleSession"
            )

            snapshot_after = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot_after["active"] is False, (
                "SeaTurtle must not be active after stop"
            )
            assert snapshot_after["pointerActive"] is False, (
                "pointerActive must be false after stop"
            )

            _check_pointer_release(page, observed_pointer_id)

            shutdown_result = page.evaluate(
                "() => OceanRescue.App.shutdownSeaTurtlePointer()"
            )
            assert shutdown_result is True, (
                "shutdownSeaTurtlePointer must return true on second call"
            )

            _assert_quality_gates(errors)
            context.close()
            browser.close()


def test_pointer_cancel_releases_capture_and_clears_active_gesture() -> None:
    """Single CDP session touchStart→touchCancel generates trusted pointercancel that releases capture.

    Proves the exact transition hasPointerCapture(pointerId): false -> true -> false
    using a browser-assigned pointerId from a single native touch gesture
    (touchStart followed by touchCancel with empty touchPoints) dispatched
    through one Chromium CDP session, with no controller-state fallback and
    no synthetic PointerEvent.

    - trusted pointerdown AND pointercancel come from one CDP session
      (same input source → same browser-assigned pointerId)
    - pointerId is observed from the browser, never hardcoded
    - native hasPointerCapture() is the sole capture/release criterion
    - pointercancel comes from CDP touchCancel, producing isTrusted=true
    - same browser-assigned pointerId is observed on both pointerdown and pointercancel
    - touch emulation is enabled once, disabled after gesture completes
    """
    server = ViteServerFixture()
    browser = None
    context = None
    page = None
    try:
        server.__enter__()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": LOGICAL_WIDTH, "height": LOGICAL_HEIGHT}
            )
            context.add_init_script("localStorage.clear(); sessionStorage.clear();")
            page = context.new_page()
            errors = _instrument(page, server.base_url)
            page.goto(f"{server.base_url}/index.dev.html")
            _boot_app(page)
            _force_rescue_active(page)

            seq = _make_sea_turtle_sequence(page, 6)
            _set_active_rescue_sequence(page, seq)
            _start_session(page, seq)

            _ensure_canvas_visible(page)
            _install_pointer_trace(page)

            rope_start = page.evaluate(
                "() => { "
                "  const r = OceanRescue.SeaTurtle.Ropes[0]; "
                "  return { x: r.start.x, y: r.start.y }; "
                "}"
            )

            canvas = page.locator("#ocean-rescue-canvas")
            start_client = _canvas_logical_to_client(
                canvas, rope_start["x"], rope_start["y"]
            )

            # Step 1: begin single CDP session native touch gesture (touchStart)
            cdp, observed_pointer_id = _begin_sea_turtle_touch_gesture(
                page, context, start_client["x"], start_client["y"]
            )

            # Step 2: verify native capture acquired (false -> true)
            has_capture_before = page.evaluate(
                "(id) => { "
                "  const c = document.getElementById('ocean-rescue-canvas'); "
                "  if (!c || typeof c.hasPointerCapture !== 'function') return null; "
                "  return c.hasPointerCapture(id); "
                "}",
                observed_pointer_id,
            )
            assert has_capture_before is True, (
                f"native hasPointerCapture({observed_pointer_id}) must be true after trusted pointerdown, got {has_capture_before}"
            )

            snapshot = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot["pointerActive"] is True, (
                "SeaTurtle snapshot.pointerActive must be true after capture acquired"
            )

            tracked = page.evaluate(
                "(id) => OceanRescue.App.isTrackedSeaTurtlePointer(id)",
                observed_pointer_id,
            )
            assert tracked is True, (
                "controller must track the browser-assigned pointerId after capture"
            )

            # Step 3: dispatch touchCancel via same CDP session to complete gesture
            _end_sea_turtle_touch_gesture(cdp, page, cancel=True)
            cdp = None

            # Step 4: verify trusted event properties and counts
            trace_after = page.evaluate("() => window.__wp33e3Trace")
            assert trace_after["downCount"] == 1, (
                f"pointerdown listener must fire exactly once for single native gesture, got {trace_after['downCount']}"
            )
            assert trace_after["cancelCount"] == 1, (
                f"pointercancel listener must fire exactly once, got {trace_after['cancelCount']}"
            )

            down_trusted = trace_after["downTrusted"]
            down_pointer_type = trace_after["downPointerType"]
            cancel_pointer_id = trace_after["cancelPointerId"]
            cancel_trusted = trace_after["cancelTrusted"]
            cancel_pointer_type = trace_after["cancelPointerType"]

            assert down_trusted is True, (
                f"pointerdown must be trusted (isTrusted=true), got {down_trusted}"
            )
            assert down_pointer_type == "touch", (
                f"pointerdown pointerType must be 'touch', got {down_pointer_type}"
            )
            assert cancel_trusted is True, (
                f"pointercancel must be trusted (isTrusted=true), got {cancel_trusted}"
            )
            assert cancel_pointer_type == "touch", (
                f"pointercancel pointerType must be 'touch', got {cancel_pointer_type}"
            )
            assert cancel_pointer_id == observed_pointer_id, (
                f"pointercancel pointerId must match pointerdown pointerId, "
                f"got cancelPointerId={cancel_pointer_id}, observed={observed_pointer_id}"
            )

            # Step 5: verify native capture released (true -> false)
            has_capture_after = page.evaluate(
                "(id) => { "
                "  const c = document.getElementById('ocean-rescue-canvas'); "
                "  if (!c || typeof c.hasPointerCapture !== 'function') return null; "
                "  return c.hasPointerCapture(id); "
                "}",
                observed_pointer_id,
            )
            assert has_capture_after is False, (
                f"native hasPointerCapture({observed_pointer_id}) must be false after pointercancel, got {has_capture_after}"
            )

            snapshot_after = page.evaluate("() => OceanRescue.SeaTurtle.getSnapshot()")
            assert snapshot_after["pointerActive"] is False, (
                "SeaTurtle snapshot.pointerActive must be false after capture released"
            )

            tracked_after = page.evaluate(
                "(id) => OceanRescue.App.isTrackedSeaTurtlePointer(id)",
                observed_pointer_id,
            )
            assert tracked_after is False, (
                "controller must not track the pointerId after pointercancel"
            )

            _assert_quality_gates(errors)
    finally:
        if context:
            try:
                context.close()
            except Exception:
                pass
        if browser:
            try:
                browser.close()
            except Exception:
                pass
        try:
            server.__exit__(None, None, None)
        except Exception:
            pass


_NOT_SET = object()


class _FakeCdpSession:
    """Minimal fake CDP session that records send/detach calls."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict]] = []
        self.detach_count: int = 0

    def send(self, method: str, params: dict) -> None:
        self.calls.append((method, params))

    def detach(self) -> None:
        self.detach_count += 1


class _FakeContext:
    """Minimal fake browser context that returns a fresh fake CDP session.

    Stores the last created session so callers can inspect cleanup behavior.
    """

    def __init__(self) -> None:
        self.sessions_created: int = 0
        self.last_session: _FakeCdpSession | None = None

    def new_cdp_session(self, page) -> _FakeCdpSession:
        session = _FakeCdpSession()
        self.sessions_created += 1
        self.last_session = session
        return session


class _FakePage(_PointerPageLike):
    """Minimal fake page that fails trace reads to force cleanup path.

    Pass ``eval_return`` to make ``evaluate()`` return that value instead of
    raising.  This keeps the method signature stable for the Protocol while
    letting tests configure the return value without patching the attribute.
    """

    def __init__(self, eval_return: object = _NOT_SET) -> None:
        self.wait_calls: list = []
        self.evaluate_calls: list = []
        self._eval_fail: RuntimeError | None = RuntimeError("forced trace read failure")
        self._eval_return = eval_return
        self.mouse = _FakeMouse()

    def wait_for_timeout(self, ms: int) -> None:
        self.wait_calls.append(ms)

    def evaluate(self, expression: str) -> object:
        self.evaluate_calls.append(expression)
        if self._eval_return is not _NOT_SET:  # type: ignore[comparison-overlap]
            return self._eval_return
        assert self._eval_fail is not None
        raise self._eval_fail


class _FakeMouse:
    """Minimal fake mouse with no-op move/up/down."""

    def move(self, x: int | float, y: int | float) -> None:
        pass

    def down(self) -> None:
        pass

    def up(self) -> None:
        pass


def test_begin_touch_gesture_cleans_partial_cdp_session_on_trace_failure() -> None:
    """_begin_sea_turtle_touch_gesture must cleanup on failure after session acquire.

    When trace read fails between touchStart and return, the helper must:
    - dispatch touchCancel with empty touchPoints
    - disable touch emulation
    - detach the CDP session
    - re-raise the original RuntimeError

    This proves partial-init failure does not leak CDP/touch resources.
    """
    fake_page = _FakePage()
    fake_context = _FakeContext()

    with pytest.raises(RuntimeError, match="forced trace read failure"):
        _begin_sea_turtle_touch_gesture(
            fake_page,
            fake_context,
            100,
            200,
        )

    assert fake_context.sessions_created == 1, "exactly one CDP session must be created"

    cdp = fake_context.last_session
    assert cdp is not None, "session must exist after creation"

    call_methods = [c[0] for c in cdp.calls]
    enable_calls = [
        c
        for c in cdp.calls
        if c[0] == "Emulation.setTouchEmulationEnabled" and c[1].get("enabled", False)
    ]
    assert len(enable_calls) == 1, (
        f"touch emulation enable must be called exactly once, got {len(enable_calls)}"
    )
    assert call_methods.count("Input.dispatchTouchEvent") >= 2, (
        f"touchStart + touchCancel must produce >=2 Input.dispatchTouchEvent calls, got {call_methods}"
    )

    touch_start_calls = [
        c
        for c in cdp.calls
        if c[0] == "Input.dispatchTouchEvent" and c[1].get("type") == "touchStart"
    ]
    assert len(touch_start_calls) == 1, (
        f"touchStart must be dispatched exactly once, got {len(touch_start_calls)}"
    )

    touch_cancel_calls = [
        c
        for c in cdp.calls
        if c[0] == "Input.dispatchTouchEvent" and c[1].get("type") == "touchCancel"
    ]
    assert len(touch_cancel_calls) == 1, (
        f"touchCancel must be dispatched exactly once on failure cleanup, got {len(touch_cancel_calls)}"
    )
    assert touch_cancel_calls[0][1]["touchPoints"] == [], (
        "touchCancel must use empty touchPoints array"
    )

    disable_calls = [
        c
        for c in cdp.calls
        if c[0] == "Emulation.setTouchEmulationEnabled"
        and not c[1].get("enabled", True)
    ]
    assert len(disable_calls) == 1, (
        f"touch emulation disable must be called exactly once, got {len(disable_calls)}"
    )
    assert disable_calls[0][1]["enabled"] is False, (
        "touch emulation disable must set enabled=False"
    )

    assert cdp.detach_count == 1, (
        f"session detach must be called exactly once, got {cdp.detach_count}"
    )

    expected_sequence = [
        "Emulation.setTouchEmulationEnabled",
        "Input.dispatchTouchEvent",
        "Input.dispatchTouchEvent",
        "Emulation.setTouchEmulationEnabled",
    ]
    assert call_methods[:4] == expected_sequence, (
        f"CDP call sequence must match expected order, got {call_methods}"
    )


def test_pointercancel_proof_has_only_single_session_touch_helper_path() -> None:
    """Regression: only single-session touch lifecycle helpers may exist.

    WP-33E-3 proves pointercancel via one CDP session: touchStart -> (optional
    intermediate checks) -> touchCancel. The superseded helpers that either
    bundled begin/end into one call or created a second CDP session for
    pointercancel must be removed. This test locks the current ownership
    contract in place so future changes cannot re-introduce stale paths.

    Also preserves the synthetic event path prohibition: no
    `new PointerEvent('pointercancel')` and no `canvas.dispatchEvent(...)`
    for pointercancel may remain in this file.
    """
    text = _read(Path(__file__))
    function_names = {
        node.name
        for node in ast.parse(text).body
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
    }

    required = {
        "_begin_sea_turtle_touch_gesture",
        "_end_sea_turtle_touch_gesture",
    }
    forbidden = {
        "_trigger_pointer_down_via_cdp",
        "_trigger_pointer_cancel_via_cdp",
        "_run_sea_turtle_touch_gesture",
        "_trigger_pointer_cancel",
    }

    assert required <= function_names, (
        f"single-session touch lifecycle helpers missing: {sorted(required - function_names)}"
    )
    assert forbidden.isdisjoint(function_names), (
        f"superseded helpers still defined: {sorted(forbidden & function_names)}"
    )

    synthetic_constructor = "new Pointer" + "Event(" + "'point" + "cancel'"
    synthetic_dispatch = "dispatch" + "Event(" + "e" + ")"

    assert synthetic_constructor not in text, (
        "synthetic PointerEvent constructor for pointercancel must be removed"
    )
    assert synthetic_dispatch not in text, (
        "synthetic canvas.dispatchEvent call must be removed"
    )


def _fake_page_returning(page: _FakePage, value: float) -> None:
    """Patch a fake page so every evaluate() call returns the given value."""

    page._eval_return = value
    page._eval_fail = None


def test_pointer_helpers_reject_fractional_pointer_ids() -> None:
    """Both pointer helpers must reject finite non-integer pointerId values.

    PointerEvent.pointerId is an integer-valued ID per the platform contract.
    This regression verifies that both _trigger_pointer_down and
    _begin_sea_turtle_touch_gesture raise AssertionError with the
    "must be integer-valued" contract message for fractional values that
    pass the existing finite check.
    """
    for frac_value in (1.5, -1.5):
        fake_page = _FakePage()
        _fake_page_returning(fake_page, frac_value)
        fake_context = _FakeContext()

        with pytest.raises(AssertionError, match="must be integer-valued"):
            _begin_sea_turtle_touch_gesture(
                fake_page,
                fake_context,
                100,
                200,
            )

        with pytest.raises(AssertionError, match="must be integer-valued"):
            _trigger_pointer_down(fake_page, {"x": 100, "y": 200})


def test_pointer_helpers_reject_infinite_pointer_ids() -> None:
    """Both pointer helpers must reject inf and -inf observed pointerId values.

    The browser can surface non-finite pointerId values (inf, -inf) that pass
    the existing `pointer_id == pointer_id` NaN-only check. This regression
    verifies that both _trigger_pointer_down and _begin_sea_turtle_touch_gesture
    raise AssertionError with the "must be finite" contract message for both
    positive and negative infinity.
    """
    for inf_value in (float("inf"), float("-inf")):
        fake_page = _FakePage()
        _fake_page_returning(fake_page, inf_value)
        fake_context = _FakeContext()

        with pytest.raises(AssertionError, match="must be finite"):
            _begin_sea_turtle_touch_gesture(
                fake_page,
                fake_context,
                100,
                200,
            )

        with pytest.raises(AssertionError, match="must be finite"):
            _trigger_pointer_down(fake_page, {"x": 100, "y": 200})


def test_pointer_helpers_reject_boolean_pointer_ids() -> None:
    """Both pointer helpers must reject Python bool observed pointerId values.

    Python ``bool`` is a subclass of ``int``, so ``isinstance(True, int)`` and
    ``isinstance(False, int)`` both return True. The existing numeric type
    check ``isinstance(pointer_id, (int, float))`` therefore passes for both
    ``True`` and ``False``, allowing them to reach the finite and
    integer-valued checks which also pass. This regression verifies that
    both ``_trigger_pointer_down`` and ``_begin_sea_turtle_touch_gesture``
    raise ``AssertionError`` with the "must be a number" contract message
    for both boolean values.
    """
    for bool_value in (True, False):
        fake_page = _FakePage()
        _fake_page_returning(fake_page, bool_value)
        fake_context = _FakeContext()

        with pytest.raises(AssertionError, match="must be a number"):
            _begin_sea_turtle_touch_gesture(
                fake_page,
                fake_context,
                100,
                200,
            )

        with pytest.raises(AssertionError, match="must be a number"):
            _trigger_pointer_down(fake_page, {"x": 100, "y": 200})


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-v", "--tb=short"]))
