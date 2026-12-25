"""WP-33E-0 sea-turtle characterization and ABI-lock contract.

This package must not move runtime ownership. It locks the concrete sea-turtle
ABI, records the existing app.js orchestration landmarks, and ensures the next
ownership package starts from an explicit characterization baseline.
"""

from __future__ import annotations

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SRC = REPO_ROOT / "games" / "ocean-rescue" / "source" / "src"
RUNTIME_ABI = SRC / "contracts" / "runtime-abi.ts"
CONTROLLER = SRC / "controllers" / "sea-turtle-lifecycle.ts"
APP = SRC / "app.js"
PAUSE_CONTROLLER = SRC / "pause-controller.js"
RESCUE_RUNTIME = SRC / "rescue-runtime.js"
SEA_TURTLE_INTERACTION = SRC / "sea-turtle-interaction.js"
SEA_TURTLE = SRC / "sea-turtle.js"
SEA_TURTLE_SCENE = SRC / "sea-turtle-scene.js"
JUSTFILE = REPO_ROOT / "Justfile"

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


def test_runtime_abi_locks_exact_sea_turtle_values() -> None:
    text = _read(RUNTIME_ABI)
    required = (
        'export type SeaTurtleRopeId = "rope-1" | "rope-2" | "rope-3";',
        "export interface SeaTurtlePoint",
        "export interface SeaTurtleConstants",
        'readonly MissionId: "sea-turtle";',
        "readonly Constants: Readonly<SeaTurtleConstants>;",
        "readonly Ropes: readonly SeaTurtleRope[];",
        "readonly Dialogues: readonly [string, string, string];",
        "readonly activeRopeId: SeaTurtleRopeId | null;",
        "readonly completedRopeIds: readonly SeaTurtleRopeId[];",
        "readonly ropeId: SeaTurtleRopeId | null;",
        "readonly nextRopeId: SeaTurtleRopeId | null;",
    )
    for token in required:
        assert token in text, f"missing concrete sea-turtle ABI token: {token}"


def test_runtime_abi_matches_current_state_machine_exports() -> None:
    abi = _read(RUNTIME_ABI)
    runtime = _read(SEA_TURTLE)
    for name in (
        "baseEndpointRadius",
        "assistedEndpointRadius",
        "basePathTolerance",
        "assistedPathTolerance",
        "tapMovementThreshold",
        "minimumTraceProgress",
        "maxBackwardProgress",
        "successFeedbackMs",
        "failureFeedbackMs",
    ):
        assert name in runtime
        assert f"readonly {name}: number;" in abi
    for exported in (
        "MissionId",
        "Constants",
        "Ropes",
        "Dialogues",
        "getSnapshot",
        "start",
        "stop",
        "pointerDown",
        "pointerMove",
        "pointerUp",
        "pointerCancel",
        "finishFeedback",
        "pauseCancel",
    ):
        assert f"{exported}:" in runtime


def test_authored_scene_sync_contract_includes_pointer_intent() -> None:
    abi = _read(RUNTIME_ABI)
    scene = _read(SEA_TURTLE_SCENE)
    assert "function sync(current, intent)" in scene
    assert "snapshot: SeaTurtleSnapshot," in abi
    assert "intent?: PointerIntent," in abi


def test_controller_exposes_concrete_snapshot_and_session_reference() -> None:
    text = _read(CONTROLLER)
    required = (
        "export interface SeaTurtleSessionRef",
        "readonly rescueSequenceId: number;",
        'readonly missionId: "sea-turtle";',
        "getSeaTurtleSnapshot(): SeaTurtleSnapshot | null;",
        "function getSeaTurtleSnapshot(): SeaTurtleSnapshot | null",
        "Object.assign(host, {",
    )
    for token in required:
        assert token in text
    assert "getSeaTurtleSnapshot(): unknown | null" not in text


def test_controller_remains_characterization_only() -> None:
    text = _read(CONTROLLER)
    for token in FORBIDDEN_CONTROLLER_TOKENS:
        assert token not in text, f"WP-33E-0 moved forbidden runtime ownership: {token}"


def test_start_eligibility_and_initial_projection_remain_characterized() -> None:
    controller = _read(CONTROLLER)
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    assert "State.getSnapshot().phase !== State.Phases.RESCUE_ACTIVE" in controller
    assert "SeaTurtle.start()" in controller
    assert "SeaTurtleScene?.isMounted()" in controller
    assert "SeaTurtleScene.activate()" in controller
    assert "syncSeaTurtleProjection();" in controller
    assert "function startSeaTurtleInteraction(sequence)" in sea_turtle
    assert 'progress.textContent = "Rope 1 of 3";' in sea_turtle


def test_shared_rescue_listener_and_mission_router_remain_in_app_js() -> None:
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


def test_pointer_capture_and_cancel_baseline_remain_in_app_js() -> None:
    rescue_runtime = _read(RESCUE_RUNTIME)
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    moved = (
        "function handleSeaTurtlePointerDown(event, mapped)",
        "function releaseSeaTurtlePointerCapture(pointerId)",
        "seaTurtlePointerCaptureEl.setPointerCapture(event.pointerId)",
        "seaTurtlePointerCaptureEl.releasePointerCapture(pointerId)",
    )
    for token in moved:
        assert token in sea_turtle
    kept = (
        "function onRescuePointerMove(event)",
        "function onRescuePointerUp(event)",
        "function onRescuePointerCancel(event)",
        "SeaTurtle.pointerCancel(event.pointerId)",
    )
    for token in kept:
        assert token in rescue_runtime


def test_feedback_timing_and_stale_sequence_guards_remain_in_app_js() -> None:
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    required = (
        "function beginSeaTurtleSuccessFeedback(ropeId)",
        "function beginSeaTurtleFailureFeedback(ropeId)",
        "function completeSeaTurtleFeedback(sequence)",
        'host.schedulePauseableTimer("sea-turtle-feedback"',
        "sequence.sequenceId !== host.getActiveRescueSequence().sequenceId",
        "snapshot.feedback !== sequence.kind",
        "snapshot.activeRopeId !== sequence.ropeId",
        "SeaTurtle.finishFeedback()",
    )
    for token in required:
        assert token in sea_turtle


def test_pause_menu_and_completion_handoff_remain_host_owned() -> None:
    pause_controller = _read(PAUSE_CONTROLLER)
    rescue_runtime = _read(RESCUE_RUNTIME)
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    assert "function cancelPausePointerInteractions()" in pause_controller
    assert "function shutdownRescueInteractionState()" in rescue_runtime
    assert "SeaTurtle.pauseCancel()" in sea_turtle
    assert "function completeSeaTurtleSuccess()" in sea_turtle
    assert "State.beginTransition(State.Phases.RESCUE_SUCCESS)" in sea_turtle
    assert "host.startMissionSuccessPresentation(sequence)" in sea_turtle


def test_pointer_state_api_is_declared_and_exposed() -> None:
    """Pointer state API must be declared in SeaTurtleLifecycleAppApi and exposed."""
    text = _read(CONTROLLER)
    interface_methods = [
        "beginSeaTurtlePointer(pointerId: number, captureElement: Element): boolean;",
        "isTrackedSeaTurtlePointer(pointerId: number): boolean;",
        "takeSeaTurtlePointer(pointerId: number): SeaTurtlePointerRef | null;",
        "clearSeaTurtlePointer(): SeaTurtlePointerRef | null;",
    ]
    for method in interface_methods:
        assert method in text, f"AppApi must declare {method}"

    implementation = [
        "function beginSeaTurtlePointer(",
        "function isTrackedSeaTurtlePointer(",
        "function takeSeaTurtlePointer(",
        "function clearSeaTurtlePointer(",
    ]
    for fn in implementation:
        assert fn in text, f"controller must implement {fn}"

    object_assign = [
        "beginSeaTurtlePointer,",
        "isTrackedSeaTurtlePointer,",
        "takeSeaTurtlePointer,",
        "clearSeaTurtlePointer,",
    ]
    assign_section = text.split("Object.assign(host, {")[1].split("}")[0]
    for token in object_assign:
        assert token in assign_section, f"Object.assign must expose {token.rstrip(',')}"


def test_pointer_state_storage_uses_active_pointer_fields() -> None:
    """Pointer state must be stored in activePointerId and activePointerCaptureElement."""
    text = _read(CONTROLLER)
    assert "let activePointerId: number | null = null;" in text
    assert "let activePointerCaptureElement: Element | null = null;" in text


def test_pointer_state_api_behavior_contract() -> None:
    """Pointer state API must follow the documented behavior contract."""
    text = _read(CONTROLLER)

    assert "activePointerId !== null" in text
    assert "return false;" in text
    assert "activePointerId = pointerId;" in text
    assert "activePointerCaptureElement = captureElement;" in text
    assert "return true;" in text

    assert "activePointerId === pointerId" in text

    assert "activePointerId !== pointerId" in text
    assert "activePointerId = null;" in text
    assert "activePointerCaptureElement = null;" in text

    assert "activePointerId === null" in text


def test_pointer_ref_type_is_exported() -> None:
    """SeaTurtlePointerRef must be exported with correct shape."""
    text = _read(CONTROLLER)
    assert "export interface SeaTurtlePointerRef" in text
    assert "readonly pointerId: number;" in text
    assert "readonly captureElement: Element;" in text


def test_characterization_recipe_exists_and_includes_direct_regressions() -> None:
    justfile = _read(JUSTFILE)
    recipe = justfile.split("check-ocean-rescue-sea-turtle-lifecycle-controller:", 1)[
        1
    ].split("\n# ", 1)[0]
    required = (
        "tests/test_ocean_rescue_wp33e_sea_turtle_lifecycle_controller.py",
        "tests/test_ocean_rescue_sea_turtle_interaction.py",
        "tests/test_ocean_rescue_authored_sea_turtle_scene.py",
        "tests/test_ocean_rescue_rope_geometry_runtime.py",
        "tests/test_ocean_rescue_wp33d_pause_timer_resume_controller.py",
        "tests/test_ocean_rescue_wp33c_rescue_site_tutorial_controller.py",
        "tests/test_ocean_rescue_wp32b_pointer_renderer_boundary.py",
        "tests/test_ocean_rescue_wp30_esm_entry_module_graph.py",
    )
    for path in required:
        assert path in recipe


def test_controller_exposes_sync_sea_turtle_projection() -> None:
    text = _read(CONTROLLER)
    assert "syncSeaTurtleProjection(intent?: PointerIntent): boolean" in text
    assert "function syncSeaTurtleProjection(intent?: PointerIntent): boolean" in text


def test_controller_owns_authored_scene_sync_directly() -> None:
    text = _read(CONTROLLER)
    assert "SeaTurtleScene.sync(snapshot, resolvedIntent)" in text
    assert "SeaTurtleScene?.isMounted()" in text


def test_controller_projects_six_root_markers_directly() -> None:
    text = _read(CONTROLLER)
    required_markers = (
        '"data-sea-turtle-active"',
        '"data-sea-turtle-rope-id"',
        '"data-sea-turtle-completed-count"',
        '"data-sea-turtle-help-level"',
        '"data-sea-turtle-feedback"',
        '"data-sea-turtle-complete"',
    )
    for marker in required_markers:
        assert marker in text, f"missing root marker attribute: {marker}"


def test_projection_reads_snapshot_exactly_once() -> None:
    text = _read(CONTROLLER)
    snapshot_calls = text.count("SeaTurtle.getSnapshot()") + text.count(
        "SeaTurtle?.getSnapshot()"
    )
    assert snapshot_calls == 7, (
        f"expected exactly 7 SeaTurtle.getSnapshot() calls "
        f"(1 in isSeaTurtleActive + 1 in getSeaTurtleSnapshot + "
        f"1 in syncSeaTurtleProjection + 1 in startSeaTurtleSession "
        f"idempotency check + 1 in stopSeaTurtleSession active check + "
        f"1 in validateSeaTurtlePointerEvent + 1 in completeSeaTurtleFeedback), "
        f"got {snapshot_calls}"
    )
    projection_body = text.split("function syncSeaTurtleProjection")[1].split(
        "function "
    )[0]
    assert "const snapshot = SeaTurtle.getSnapshot();" in projection_body, (
        "syncSeaTurtleProjection must read snapshot exactly once into a local"
    )


def test_projection_passes_same_snapshot_to_scene_or_fallback() -> None:
    text = _read(CONTROLLER)
    projection_body = text.split("function syncSeaTurtleProjection")[1].split(
        "function "
    )[0]
    assert "SeaTurtleScene.sync(snapshot, resolvedIntent)" in projection_body
    assert "host.renderLegacySeaTurtleFrame(snapshot, intent)" in projection_body


def test_legacy_host_bridge_receives_concrete_snapshot() -> None:
    text = _read(CONTROLLER)
    assert "snapshot: SeaTurtleSnapshot," in text
    assert "host.renderLegacySeaTurtleFrame(" in text


def test_production_esm_app_js_delegates_to_controller_projection() -> None:
    rescue_runtime = _read(RESCUE_RUNTIME)
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    delegation_checks = (
        'typeof host.getApp().syncSeaTurtleProjection === "function"',
        "host.getApp().syncSeaTurtleProjection(PointerInput.activeIntent(mapped))",
        "host.getApp().syncSeaTurtleProjection(PointerInput.inactiveIntent())",
    )
    for check in delegation_checks:
        assert check in rescue_runtime, (
            f"missing controller delegation in rescue-runtime.js: {check}"
        )
    assert "host.getApp().syncSeaTurtleProjection()" in sea_turtle, (
        "missing controller delegation in sea-turtle-interaction.js"
    )


def test_ordered_script_fallback_remains_in_app_js() -> None:
    rescue_runtime = _read(RESCUE_RUNTIME)
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    drawing = _read(SRC / "drawing.js")
    assert "renderSeaTurtleFrame();" in sea_turtle
    assert "updateSeaTurtleRootMarkers();" in rescue_runtime
    assert "function renderLegacySeaTurtleFrame(snapshot, _intent)" in drawing


def test_pointer_down_move_up_cancel_ownership_remains_in_app_js() -> None:
    rescue_runtime = _read(RESCUE_RUNTIME)
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    assert "function handleSeaTurtlePointerDown(event, mapped)" in sea_turtle
    assert "SeaTurtle.pointerDown(event.pointerId, mapped.x, mapped.y)" in sea_turtle
    required = (
        "function onRescuePointerMove(event)",
        "function onRescuePointerUp(event)",
        "function onRescuePointerCancel(event)",
        "SeaTurtle.pointerMove(event.pointerId, mapped.x, mapped.y)",
        "SeaTurtle.pointerUp(event.pointerId, mapped.x, mapped.y)",
        "SeaTurtle.pointerCancel(event.pointerId)",
    )
    for token in required:
        assert token in rescue_runtime


def test_pointer_capture_release_ownership_remains_in_app_js() -> None:
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    required = (
        "seaTurtlePointerCaptureEl.setPointerCapture(event.pointerId)",
        "seaTurtlePointerCaptureEl.releasePointerCapture(pointerId)",
    )
    for token in required:
        assert token in sea_turtle


def test_feedback_scheduling_and_stale_sequence_guard_remain_in_app_js() -> None:
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    required = (
        "function beginSeaTurtleSuccessFeedback(ropeId)",
        "function beginSeaTurtleFailureFeedback(ropeId)",
        "function completeSeaTurtleFeedback(sequence)",
        'host.schedulePauseableTimer("sea-turtle-feedback"',
        "sequence.sequenceId !== host.getActiveRescueSequence().sequenceId",
        "snapshot.feedback !== sequence.kind",
        "snapshot.activeRopeId !== sequence.ropeId",
        "SeaTurtle.finishFeedback()",
    )
    for token in required:
        assert token in sea_turtle


def test_pause_menu_cleanup_and_mission_success_handoff_remain_host_owned() -> None:
    pause_controller = _read(PAUSE_CONTROLLER)
    rescue_runtime = _read(RESCUE_RUNTIME)
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    assert "function cancelPausePointerInteractions()" in pause_controller
    assert "function shutdownRescueInteractionState()" in rescue_runtime
    assert "SeaTurtle.pauseCancel()" in sea_turtle
    assert "function completeSeaTurtleSuccess()" in sea_turtle
    assert "State.beginTransition(State.Phases.RESCUE_SUCCESS)" in sea_turtle
    assert "host.startMissionSuccessPresentation(sequence)" in sea_turtle


def test_controller_has_no_dom_or_timer_ownership() -> None:
    text = _read(CONTROLLER)
    forbidden = (
        "addEventListener",
        "setTimeout",
        "completeMission",
        "startMissionSuccessPresentation",
        "Crab",
        "YoungWhale",
    )
    for token in forbidden:
        assert token not in text, f"controller must not own: {token}"


def test_controller_owns_pointer_lifecycle_methods() -> None:
    """WP-33E-3: controller owns pointer down/move/up/cancel lifecycle."""
    text = _read(CONTROLLER)
    required_methods = [
        "isSeaTurtlePointerTracked(event: PointerEvent): boolean",
        "handleSeaTurtlePointerDown(event: PointerEvent): boolean",
        "handleSeaTurtlePointerMove(event: PointerEvent): boolean",
        "handleSeaTurtlePointerUp(event: PointerEvent): boolean",
        "handleSeaTurtlePointerCancel(event: PointerEvent): boolean",
        "cancelSeaTurtlePointerForPause(): boolean",
        "shutdownSeaTurtlePointer(): boolean",
    ]
    for method in required_methods:
        assert method in text, f"controller must declare {method}"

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
    """WP-33E-3: controller owns activePointerId and activePointerCaptureElement."""
    text = _read(CONTROLLER)
    assert "let activePointerId: number | null = null;" in text
    assert "let activePointerCaptureElement: Element | null = null;" in text


def test_controller_uses_pointer_input_boundary() -> None:
    """WP-33E-3: controller uses PointerInput.mapRescuePoint, not raw coordinates."""
    text = _read(CONTROLLER)
    assert "PointerInput.mapRescuePoint(event, canvas)" in text
    assert "PointerInput.activeIntent(mapped)" in text
    assert "PointerInput.inactiveIntent()" in text


def test_controller_handle_down_stores_pointer_and_capture() -> None:
    """WP-33E-3: handleSeaTurtlePointerDown stores pointer ID and capture element."""
    text = _read(CONTROLLER)
    down_body = text.split("function handleSeaTurtlePointerDown")[1].split("function ")[
        0
    ]
    assert "activePointerId = event.pointerId;" in down_body
    assert "activePointerCaptureElement = captureElement;" in down_body
    assert "setPointerCapture(event.pointerId)" in down_body
    assert "host.hideAssistHand()" in down_body
    assert "syncSeaTurtleProjection(activeIntent)" in down_body


def test_controller_handle_up_routes_feedback_via_host() -> None:
    """WP-33E-4: handleSeaTurtlePointerUp calls beginSeaTurtleFeedback."""
    text = _read(CONTROLLER)
    up_body = text.split("function handleSeaTurtlePointerUp")[1].split("function ")[0]
    assert "beginSeaTurtleFeedback(result)" in up_body
    assert "releaseActivePointerCapture()" in up_body
    assert "clearSeaTurtlePointerState()" in up_body


def test_controller_handle_cancel_releases_capture() -> None:
    """WP-33E-3: handleSeaTurtlePointerCancel releases capture and clears state."""
    text = _read(CONTROLLER)
    cancel_body = text.split("function handleSeaTurtlePointerCancel")[1].split(
        "function "
    )[0]
    assert "releaseActivePointerCapture()" in cancel_body
    assert "clearSeaTurtlePointerState()" in cancel_body
    assert "syncSeaTurtleProjection(" in cancel_body


def test_controller_pause_cancellation_calls_pause_cancel() -> None:
    """WP-33E-3: cancelSeaTurtlePointerForPause calls SeaTurtle.pauseCancel()."""
    text = _read(CONTROLLER)
    pause_body = text.split("function cancelSeaTurtlePointerForPause")[1].split(
        "function "
    )[0]
    assert "SeaTurtle.pauseCancel()" in pause_body
    assert "releaseActivePointerCapture()" in pause_body
    assert "clearSeaTurtlePointerState()" in pause_body


def test_controller_shutdown_is_idempotent() -> None:
    """WP-33E-3: shutdownSeaTurtlePointer is safe to call multiple times."""
    text = _read(CONTROLLER)
    shutdown_body = text.split("function shutdownSeaTurtlePointer")[1].split(
        "function "
    )[0]
    assert "releaseActivePointerCapture()" in shutdown_body
    assert "clearSeaTurtlePointerState()" in shutdown_body
    assert "return true;" in shutdown_body


def test_controller_stop_session_triggers_pointer_shutdown() -> None:
    """WP-33E-3: stopSeaTurtleSession calls shutdownSeaTurtlePointer."""
    text = _read(CONTROLLER)
    stop_body = text.split("function stopSeaTurtleSession")[1].split("function ")[0]
    assert "shutdownSeaTurtlePointer()" in stop_body


def test_app_js_delegates_pointer_lifecycle_to_controller() -> None:
    """The app layer delegates pointer lifecycle to the controller when available."""
    text = _read(APP)
    pause_text = _read(PAUSE_CONTROLLER)
    rescue_runtime = _read(RESCUE_RUNTIME)
    delegation_checks = (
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
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    assert (
        'typeof host.getApp().handleSeaTurtlePointerDown === "function"' in sea_turtle
    )


def test_app_js_ordered_script_fallback_for_pointer_lifecycle() -> None:
    """The ordered-script lane retains the pointer lifecycle fallback."""
    sea_turtle = _read(SEA_TURTLE_INTERACTION)
    required = (
        "seaTurtlePointerId = event.pointerId;",
        'seaTurtlePointerCaptureEl = document.getElementById("ocean-rescue-canvas");',
        "seaTurtlePointerCaptureEl.setPointerCapture(event.pointerId)",
        "seaTurtlePointerId = null;",
        "seaTurtlePointerCaptureEl = null;",
    )
    for token in required:
        assert token in sea_turtle


def test_controller_host_api_declares_feedback_bridge() -> None:
    """WP-33E-4: controller host API declares onSeaTurtleFeedbackComplete."""
    text = _read(CONTROLLER)
    assert "onSeaTurtleFeedbackComplete(" in text


def test_controller_does_not_own_feedback_timer_or_ui() -> None:
    """Controller must not own visual/UI orchestration or completion handoff.

    WP-33E-4: controller now owns the feedback sequence, timer via host
    pauseable registry, and finishFeedback(). Protected boundaries: no direct
    setTimeout, no app.js visual functions, no Crab/YoungWhale, no direct
    transition/handoff calls.
    """
    text = _read(CONTROLLER)
    forbidden = (
        "setTimeout",
        "beginSeaTurtleSuccessFeedback",
        "beginSeaTurtleFailureFeedback",
        "completeMission",
        "startMissionSuccessPresentation",
        "applySeaTurtleSuccessVisual",
        "applySeaTurtleFailureVisual",
        "setSeaTurtleDialogue",
    )
    for token in forbidden:
        assert token not in text, f"controller must not own: {token}"
