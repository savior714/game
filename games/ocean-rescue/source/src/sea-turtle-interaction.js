(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var RenderRuntime = root.RenderRuntime;
  var PointerInput = root.PointerInput;
  var Rescue = root.Rescue;
  var SeaTurtle = root.SeaTurtle;
  var SeaTurtleScene = root.SeaTurtleScene;
  var Audio = root.Audio;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var seaTurtleTimerId = null;
  var seaTurtleFeedbackSequence = null;
  var seaTurtlePointerId = null;
  var seaTurtlePointerCaptureEl = null;
  var seaTurtleRenderMarker = false;
  function syncSeaTurtleScene(pointerIntent) {
    if (!SeaTurtleScene || !SeaTurtleScene.isMounted() || !SeaTurtle) {
      return false;
    }
    var intent = pointerIntent || PointerInput.inactiveIntent();
    return SeaTurtleScene.sync(SeaTurtle.getSnapshot(), intent);
  }
  function markSeaTurtleSceneFailure(sequence, error) {
    sequence.sceneFailed = true;
    if (SeaTurtleScene && typeof SeaTurtleScene.getDiagnostics === "function") {
      var diagnostics = SeaTurtleScene.getDiagnostics();
      if (diagnostics && diagnostics.missingAliases && diagnostics.missingAliases.length > 0) {
        sequence.sceneFailureReason = diagnostics.missingAliases.join(", ");
      }
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-input", "disabled");
      root.setAttribute("data-sea-turtle-scene-failure", "true");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "This device could not start the authored sea-turtle rescue scene.";
    }
    if (error && typeof error.message === "string") {
      sequence.sceneFailureReason = error.message;
    }
  }
  function startSeaTurtleInteraction(sequence) {
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (!SeaTurtle) {
      return false;
    }
    if (sequence.missionId !== SeaTurtle.MissionId) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return false;
    }
    if (seaTurtleRenderMarker) {
      return true;
    }
    var started = false;
    if (typeof host.getApp().startSeaTurtleSession === "function") {
      try {
        started = host.getApp().startSeaTurtleSession(sequence);
      } catch (bridgeError) {
        started = false;
      }
    } else if (typeof host.getApp().startSeaTurtleInteraction === "function") {
      try {
        started = host.getApp().startSeaTurtleInteraction(sequence);
      } catch (bridgeError) {
        started = false;
      }
    }
    // The legacy fallback only works when no lifecycle controller is installed:
    // the installed controller's pointer handlers reject input unless its own
    // session is active, so a fallback here would show "ready" controls that
    // ignore every drag. With the controller installed a failed start is
    // surfaced below as a scene failure instead.
    var controllerOwnsInput = typeof host.getApp().handleSeaTurtlePointerDown === "function";
    if (!started && !controllerOwnsInput) {
      var fallbackCanvas = host.resolveVisibleInputCanvas();
      var fallbackContext = host.resolvePaintContext();
      var fallbackOverlay = document.getElementById("ocean-rescue-rescue-overlay");
      if (fallbackCanvas && fallbackContext && fallbackOverlay) {
        SeaTurtle.start();
        if (SeaTurtleScene && RenderRuntime && RenderRuntime.isReady()) {
          if (!SeaTurtleScene.isMounted()) {
            var failedRoot = document.getElementById("ocean-rescue-root");
            if (failedRoot) {
              failedRoot.setAttribute("data-rescue-input", "disabled");
            }
          } else {
            SeaTurtleScene.activate();
          }
        }
        host.bindRescuePointerInput(fallbackCanvas);
        host.renderSeaTurtleFrame();
        started = true;
      }
    }
    if (!started) {
      var status = document.getElementById("ocean-rescue-status");
      if (status) {
        status.textContent = "Rescue scene could not start — tap to return to menu";
      }
      var failedRoot = document.getElementById("ocean-rescue-root");
      if (failedRoot) {
        failedRoot.setAttribute("data-sea-turtle-scene-failure", "true");
      }
      return false;
    }
    seaTurtleRenderMarker = true;
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = "Rope 1 of 3";
    }
    host.hideAssistHand();
    if (typeof host.getApp().syncSeaTurtleProjection === "function") {
      host.getApp().syncSeaTurtleProjection();
    } else {
      updateSeaTurtleRootMarkers();
    }
    return true;
  }
  // Single owner check for the sea-turtle pointer. With the lifecycle controller
  // installed (the shipped ESM host) the controller owns the pointer; the local
  // id only remains for the legacy-only fallback.
  function isSeaTurtlePointerOwned() {
    if (typeof host.getApp().hasTrackedSeaTurtlePointer === "function") {
      return host.getApp().hasTrackedSeaTurtlePointer();
    }
    return seaTurtlePointerId !== null;
  }
  function releaseSeaTurtlePointerCapture(pointerId) {
    if (
      seaTurtlePointerCaptureEl &&
      typeof seaTurtlePointerCaptureEl.releasePointerCapture === "function"
    ) {
      seaTurtlePointerCaptureEl.releasePointerCapture(pointerId);
    }
  }
  function handleSeaTurtlePointerDown(event, mapped) {
    if (typeof host.getApp().handleSeaTurtlePointerDown === "function") {
      host.getApp().handleSeaTurtlePointerDown(event);
      return;
    }
    if (!SeaTurtle.pointerDown(event.pointerId, mapped.x, mapped.y)) {
      return;
    }
    seaTurtlePointerId = event.pointerId;
    seaTurtlePointerCaptureEl = document.getElementById("ocean-rescue-canvas");
    if (
      seaTurtlePointerCaptureEl &&
      typeof seaTurtlePointerCaptureEl.setPointerCapture === "function"
    ) {
      seaTurtlePointerCaptureEl.setPointerCapture(event.pointerId);
    }
    host.hideAssistHand();
    if (typeof host.getApp().syncSeaTurtleProjection === "function") {
      host.getApp().syncSeaTurtleProjection(PointerInput.activeIntent(mapped));
    } else {
      host.renderSeaTurtleFrame(PointerInput.activeIntent(mapped));
      updateSeaTurtleRootMarkers();
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
  }
  function routeSeaTurtleFeedback(result) {
    if (typeof host.getApp().beginSeaTurtleFeedback === "function") {
      host.getApp().beginSeaTurtleFeedback(result);
      return;
    }
    host.routeRescueFeedback(result);
  }
  function clearSeaTurtleFeedbackTimer() {
    if (seaTurtleTimerId === null) {
      return;
    }
    if (typeof window.clearTimeout === "function") {
      window.clearTimeout(seaTurtleTimerId);
    }
    seaTurtleTimerId = null;
    host.unregisterPauseableTimer("sea-turtle-feedback");
  }
  function rescheduleSeaTurtleFeedbackTimer(durationMs) {
    if (!seaTurtleFeedbackSequence) {
      return;
    }
    seaTurtleTimerId = host.schedulePauseableTimer("sea-turtle-feedback", durationMs, function () {
      completeSeaTurtleFeedback(seaTurtleFeedbackSequence);
    });
  }
  function ropeById(ropeId) {
    if (!SeaTurtle) {
      return null;
    }
    for (var i = 0; i < SeaTurtle.Ropes.length; i += 1) {
      if (SeaTurtle.Ropes[i].id === ropeId) {
        return SeaTurtle.Ropes[i];
      }
    }
    return null;
  }
  function ropeOrderIndexById(ropeId) {
    if (!SeaTurtle) {
      return -1;
    }
    for (var i = 0; i < SeaTurtle.Ropes.length; i += 1) {
      if (SeaTurtle.Ropes[i].id === ropeId) {
        return i;
      }
    }
    return -1;
  }
  function setSeaTurtleDialogue(ropeId) {
    var index = ropeOrderIndexById(ropeId);
    if (index < 0 || index >= SeaTurtle.Dialogues.length) {
      return;
    }
    var dialogue = SeaTurtle.Dialogues[index];
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = dialogue;
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = dialogue;
    }
  }
  function applySeaTurtleClass(token, active) {
    var overlay = document.getElementById("ocean-rescue-rescue-overlay");
    if (!overlay) {
      return;
    }
    if (
      typeof overlay.classList === "object" &&
      typeof overlay.classList.add === "function" &&
      typeof overlay.classList.remove === "function"
    ) {
      if (active) {
        overlay.classList.add(token);
      } else {
        overlay.classList.remove(token);
      }
      return;
    }
    var names = String(overlay.className || "").split(/\s+/);
    var index = names.indexOf(token);
    if (active && index === -1) {
      names.push(token);
    }
    if (!active && index !== -1) {
      names.splice(index, 1);
    }
    overlay.className = names.join(" ").trim();
  }
  function applySeaTurtleSuccessVisual() {
    applySeaTurtleClass("ocean-rescue-sea-turtle-success", true);
  }
  function clearSeaTurtleSuccessVisual() {
    applySeaTurtleClass("ocean-rescue-sea-turtle-success", false);
  }
  function applySeaTurtleFailureVisual() {
    applySeaTurtleClass("ocean-rescue-sea-turtle-failure", true);
  }
  function clearSeaTurtleFailureVisual() {
    applySeaTurtleClass("ocean-rescue-sea-turtle-failure", false);
  }
  function updateSeaTurtleRootMarkers() {
    var root = document.getElementById("ocean-rescue-root");
    if (!root) {
      return;
    }
    var snapshot = SeaTurtle.getSnapshot();
    root.setAttribute(
      "data-sea-turtle-active",
      snapshot.active ? "true" : "false"
    );
    root.setAttribute(
      "data-sea-turtle-rope-id",
      snapshot.activeRopeId === null ? "" : snapshot.activeRopeId
    );
    root.setAttribute(
      "data-sea-turtle-completed-count",
      String(snapshot.completedRopeIds.length)
    );
    root.setAttribute(
      "data-sea-turtle-help-level",
      String(snapshot.helpLevel)
    );
    root.setAttribute(
      "data-sea-turtle-feedback",
      snapshot.feedback === null ? "none" : snapshot.feedback
    );
    root.setAttribute(
      "data-sea-turtle-complete",
      snapshot.complete ? "true" : "false"
    );
  }
  function beginSeaTurtleSuccessFeedback(ropeId) {
    clearSeaTurtleFeedbackTimer();
    applySeaTurtleSuccessVisual();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-sea-turtle-feedback", "success");
    }
    setSeaTurtleDialogue(ropeId);
    if (Audio) {
      if (typeof Audio.playCut === "function") {
        Audio.playCut();
      }
      var index = ropeOrderIndexById(ropeId);
      if (index >= 0 && index < SeaTurtle.Dialogues.length && typeof Audio.speak === "function") {
        Audio.speak(SeaTurtle.Dialogues[index], { companion: "peso" });
      }
    }
    seaTurtleFeedbackSequence = {
      sequenceId:
        host.getActiveRescueSequence() === null ? null : host.getActiveRescueSequence().sequenceId,
      ropeId: ropeId,
      kind: "success"
    };
    seaTurtleTimerId = host.schedulePauseableTimer("sea-turtle-feedback", SeaTurtle.Constants.successFeedbackMs, function () {
      completeSeaTurtleFeedback(seaTurtleFeedbackSequence);
    });
  }
  function beginSeaTurtleFailureFeedback(ropeId) {
    clearSeaTurtleFeedbackTimer();
    applySeaTurtleFailureVisual();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-sea-turtle-feedback", "failure");
    }
    var rope = ropeById(ropeId);
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress && rope) {
      progress.textContent = "Try rope " + rope.order + " again";
    }
    if (Audio && typeof Audio.playWrong === "function") {
      Audio.playWrong();
    }
    seaTurtleFeedbackSequence = {
      sequenceId:
        host.getActiveRescueSequence() === null ? null : host.getActiveRescueSequence().sequenceId,
      ropeId: ropeId,
      kind: "failure"
    };
    seaTurtleTimerId = host.schedulePauseableTimer("sea-turtle-feedback", SeaTurtle.Constants.failureFeedbackMs, function () {
      completeSeaTurtleFeedback(seaTurtleFeedbackSequence);
    });
  }
  function completeSeaTurtleFeedback(sequence) {
    seaTurtleTimerId = null;
    if (!sequence || typeof sequence !== "object") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (sequence.sequenceId !== host.getActiveRescueSequence().sequenceId) {
      return;
    }
    var snapshot = SeaTurtle.getSnapshot();
    if (snapshot.feedback === null) {
      return;
    }
    if (snapshot.feedback !== sequence.kind) {
      return;
    }
    if (snapshot.activeRopeId !== sequence.ropeId) {
      return;
    }
    var result = SeaTurtle.finishFeedback();
    if (!result.changed) {
      return;
    }
    if (result.complete) {
      completeSeaTurtleSuccess();
      return;
    }
    finishSeaTurtleFeedbackVisuals(sequence, result);
  }
  function finishSeaTurtleFeedbackVisuals(sequence, result) {
    var snapshot = SeaTurtle.getSnapshot();
    if (sequence.kind === "failure") {
      clearSeaTurtleFailureVisual();
      var rope = ropeById(snapshot.activeRopeId);
      var progress = document.getElementById("ocean-rescue-rescue-progress");
      if (progress && rope) {
        progress.textContent = "Rope " + rope.order + " of 3";
      }
      host.updateAssistVisuals(snapshot);
    } else {
      clearSeaTurtleSuccessVisual();
      var nextRope = ropeById(result.nextRopeId);
      var progressEl = document.getElementById("ocean-rescue-rescue-progress");
      if (progressEl && nextRope) {
        progressEl.textContent = "Rope " + nextRope.order + " of 3";
      }
      host.hideAssistHand();
    }
    if (typeof host.getApp().syncSeaTurtleProjection === "function") {
      host.getApp().syncSeaTurtleProjection();
    } else {
      updateSeaTurtleRootMarkers();
      host.renderSeaTurtleFrame();
    }
  }
  function onSeaTurtleFeedbackComplete(sequence, result) {
    finishSeaTurtleFeedbackVisuals(sequence, result);
  }
  function onSeaTurtleInteractionComplete(session) {
    if (!session || typeof session !== "object") {
      return;
    }
    if (session.missionId !== "sea-turtle") {
      return;
    }
    if (typeof session.rescueSequenceId !== "number" || !isFinite(session.rescueSequenceId)) {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (session.rescueSequenceId !== host.getActiveRescueSequence().sequenceId) {
      return;
    }
    if (host.getActiveRescueSequence().missionId !== "sea-turtle") {
      return;
    }
    var stateSnapshot = State.getSnapshot();
    if (stateSnapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return;
    }
    var seaTurtleSnapshot = SeaTurtle && SeaTurtle.getSnapshot();
    if (!seaTurtleSnapshot || !seaTurtleSnapshot.complete) {
      return;
    }
    completeSeaTurtleSuccess();
  }
  function applySeaTurtleFeedbackVisuals(kind, ropeId) {
    if (kind === "success") {
      applySeaTurtleSuccessVisual();
      var root = document.getElementById("ocean-rescue-root");
      if (root) {
        root.setAttribute("data-sea-turtle-feedback", "success");
      }
      setSeaTurtleDialogue(ropeId);
    } else {
      applySeaTurtleFailureVisual();
      var root = document.getElementById("ocean-rescue-root");
      if (root) {
        root.setAttribute("data-sea-turtle-feedback", "failure");
      }
      var rope = ropeById(ropeId);
      var progress = document.getElementById("ocean-rescue-rescue-progress");
      if (progress && rope) {
        progress.textContent = "Try rope " + rope.order + " again";
      }
    }
  }
  function completeSeaTurtleSuccess() {
    clearSeaTurtleSuccessVisual();
    host.hideAssistHand();
    host.hideRescueSpeech();
    var sequence = host.getActiveRescueSequence();
    if (sequence === null) {
      return;
    }
    var token = State.beginTransition(State.Phases.RESCUE_SUCCESS);
    if (token !== null) {
      State.completeTransition(token);
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-phase", "success");
      root.setAttribute("data-rescue-input", "disabled");
    }
    if (typeof host.getApp().syncSeaTurtleProjection === "function") {
      host.getApp().syncSeaTurtleProjection();
    } else {
      updateSeaTurtleRootMarkers();
    }
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = SeaTurtle.Dialogues[2];
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = SeaTurtle.Dialogues[2];
    }
    if (typeof host.getApp().syncSeaTurtleProjection === "function") {
      host.getApp().syncSeaTurtleProjection();
    } else {
      host.renderSeaTurtleFrame();
    }
    host.startMissionSuccessPresentation(sequence);
    host.syncPauseButton();
  }

  function isPointerTracked(pointerId) {
    if (seaTurtlePointerId === null) {
      return false;
    }
    if (typeof pointerId !== "number" || !isFinite(pointerId)) {
      return false;
    }
    return pointerId === seaTurtlePointerId;
  }

  function releasePointer(pointerId) {
    releaseSeaTurtlePointerCapture(pointerId);
    seaTurtlePointerId = null;
    seaTurtlePointerCaptureEl = null;
  }

  function shutdownPointer() {
    if (
      seaTurtlePointerId !== null &&
      seaTurtlePointerCaptureEl &&
      typeof seaTurtlePointerCaptureEl.releasePointerCapture === "function"
    ) {
      seaTurtlePointerCaptureEl.releasePointerCapture(seaTurtlePointerId);
    }
    seaTurtlePointerId = null;
    seaTurtlePointerCaptureEl = null;
  }

  function clearRenderMarker() {
    seaTurtleRenderMarker = false;
  }

  function cancelForPause() {
    shutdownPointer();
    if (SeaTurtle && typeof SeaTurtle.pauseCancel === "function") {
      SeaTurtle.pauseCancel();
    }
  }

  root.SeaTurtleInteraction = {
    init: init,
    isPointerTracked: isPointerTracked,
    releasePointer: releasePointer,
    shutdownPointer: shutdownPointer,
    clearRenderMarker: clearRenderMarker,
    cancelForPause: cancelForPause,
    isSeaTurtlePointerOwned: isSeaTurtlePointerOwned,
    releaseSeaTurtlePointerCapture: releaseSeaTurtlePointerCapture,
    handleSeaTurtlePointerDown: handleSeaTurtlePointerDown,
    startSeaTurtleInteraction: startSeaTurtleInteraction,
    routeSeaTurtleFeedback: routeSeaTurtleFeedback,
    updateSeaTurtleRootMarkers: updateSeaTurtleRootMarkers,
    syncSeaTurtleScene: syncSeaTurtleScene,
    markSeaTurtleSceneFailure: markSeaTurtleSceneFailure,
    beginSeaTurtleFailureFeedback: beginSeaTurtleFailureFeedback,
    beginSeaTurtleSuccessFeedback: beginSeaTurtleSuccessFeedback,
    applySeaTurtleFeedbackVisuals: applySeaTurtleFeedbackVisuals,
    onSeaTurtleFeedbackComplete: onSeaTurtleFeedbackComplete,
    onSeaTurtleInteractionComplete: onSeaTurtleInteractionComplete,
    ropeById: ropeById,
  };
})();
