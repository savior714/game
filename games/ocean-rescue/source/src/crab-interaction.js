(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var RenderRuntime = root.RenderRuntime;
  var PointerInput = root.PointerInput;
  var CrabScene = root.CrabScene;
  var Audio = root.Audio;
  var Crab = root.Crab;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var crabTimerId = null;
  var crabFeedbackSequence = null;
  var crabHoldTimerId = null;
  var crabPointerId = null;
  var crabPointerCaptureEl = null;
  function syncCrabScene(pointerIntent) {
    if (!CrabScene || !CrabScene.isMounted() || !Crab) {
      return false;
    }
    var intent = pointerIntent || PointerInput.inactiveIntent();
    return CrabScene.sync(Crab.getSnapshot(), intent);
  }
  function markCrabSceneFailure(sequence, error) {
    sequence.sceneFailed = true;
    if (CrabScene && typeof CrabScene.getDiagnostics === "function") {
      var diagnostics = CrabScene.getDiagnostics();
      if (diagnostics && diagnostics.missingAliases && diagnostics.missingAliases.length > 0) {
        sequence.sceneFailureReason = diagnostics.missingAliases.join(", ");
      }
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-input", "disabled");
      root.setAttribute("data-crab-scene-failure", "true");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "This device could not start the authored crab rescue scene.";
    }
    if (error && typeof error.message === "string") {
      sequence.sceneFailureReason = error.message;
    }
  }
  function startCrabInteraction(sequence) {
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (!Crab) {
      return false;
    }
    if (sequence.missionId !== Crab.MissionId) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return false;
    }
    var canvas = document.getElementById("ocean-rescue-canvas");
    var overlay = document.getElementById("ocean-rescue-rescue-overlay");
    if (!canvas || !overlay) {
      return false;
    }
    Crab.start();
    if (CrabScene && RenderRuntime && RenderRuntime.isReady()) {
      if (!CrabScene.isMounted()) {
        var failedRoot = document.getElementById("ocean-rescue-root");
        if (failedRoot) {
          failedRoot.setAttribute("data-rescue-input", "disabled");
        }
        return false;
      }
      CrabScene.activate();
    }
    host.bindRescuePointerInput(canvas);
    if (CrabScene && CrabScene.isMounted()) {
      syncCrabScene();
    } else {
      host.renderCrabFrame();
    }
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = "Rock 1 of 3";
    }
    host.hideAssistHand();
    updateCrabRootMarkers();
    return true;
  }
  function releaseCrabPointerCapture(pointerId) {
    if (
      crabPointerCaptureEl &&
      typeof crabPointerCaptureEl.releasePointerCapture === "function"
    ) {
      crabPointerCaptureEl.releasePointerCapture(pointerId);
    }
  }
  function handleCrabPointerDown(event, mapped) {
    if (!Crab.pointerDown(event.pointerId, mapped.x, mapped.y)) {
      return;
    }
    crabPointerId = event.pointerId;
    crabPointerCaptureEl = document.getElementById("ocean-rescue-canvas");
    if (
      crabPointerCaptureEl &&
      typeof crabPointerCaptureEl.setPointerCapture === "function"
    ) {
      crabPointerCaptureEl.setPointerCapture(event.pointerId);
    }
    var snap = Crab.getSnapshot();
    if (snap.holding && typeof window.setTimeout === "function") {
      clearCrabHoldTimer();
      var sequence = host.getActiveRescueSequence();
      var rockId = snap.activeRockId;
      crabHoldTimerId = window.setTimeout(function () {
        completeCrabHold(sequence, rockId);
      }, Crab.Constants.holdDurationMs);
    }
    host.hideAssistHand();
    if (CrabScene && CrabScene.isMounted()) {
      syncCrabScene(PointerInput.activeIntent(mapped));
    } else {
      host.renderCrabFrame();
    }
    updateCrabRootMarkers();
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
  }
  function clearCrabHoldTimer() {
    if (crabHoldTimerId === null) {
      return;
    }
    if (typeof window.clearTimeout === "function") {
      window.clearTimeout(crabHoldTimerId);
    }
    crabHoldTimerId = null;
  }
  function completeCrabHold(sequence, rockId) {
    crabHoldTimerId = null;
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (!sequence || typeof sequence !== "object") {
      return;
    }
    if (sequence.sequenceId !== host.getActiveRescueSequence().sequenceId) {
      return;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return;
    }
    var crab = Crab.getSnapshot();
    if (crab.activeRockId !== rockId) {
      return;
    }
    if (!crab.holding) {
      return;
    }
    var result = Crab.finishHold();
    if (!result.accepted) {
      return;
    }
    if (CrabScene && CrabScene.isMounted()) {
      syncCrabScene();
    } else {
      host.renderCrabFrame();
    }
    updateCrabRootMarkers();
  }
  function routeCrabFeedback(result) {
    if (!result || typeof result !== "object") {
      return;
    }
    if (result.accepted !== true) {
      return;
    }
    if (result.outcome === "success") {
      beginCrabSuccessFeedback(result.rockId);
      return;
    }
    if (result.outcome === "failure") {
      beginCrabFailureFeedback(result.rockId);
    }
  }
  function clearCrabFeedbackTimer() {
    if (crabTimerId === null) {
      return;
    }
    if (typeof window.clearTimeout === "function") {
      window.clearTimeout(crabTimerId);
    }
    crabTimerId = null;
    host.unregisterPauseableTimer("crab-feedback");
  }
  function rescheduleCrabFeedbackTimer(durationMs) {
    if (!crabFeedbackSequence) {
      return;
    }
    crabTimerId = host.schedulePauseableTimer("crab-feedback", durationMs, function () {
      completeCrabFeedback(crabFeedbackSequence);
    });
  }
  function crabRockById(rockId) {
    if (!Crab) {
      return null;
    }
    for (var i = 0; i < Crab.Rocks.length; i += 1) {
      if (Crab.Rocks[i].id === rockId) {
        return Crab.Rocks[i];
      }
    }
    return null;
  }
  function crabRockOrderIndexById(rockId) {
    for (var i = 0; i < Crab.Rocks.length; i += 1) {
      if (Crab.Rocks[i].id === rockId) {
        return i;
      }
    }
    return -1;
  }
  function setCrabDialogue(rockId) {
    var index = crabRockOrderIndexById(rockId);
    if (index < 0 || index >= Crab.Dialogues.length) {
      return;
    }
    var dialogue = Crab.Dialogues[index];
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = dialogue;
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = dialogue;
    }
  }
  function applyCrabClass(token, active) {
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
  function applyCrabSuccessVisual() {
    applyCrabClass("ocean-rescue-crab-success", true);
  }
  function clearCrabSuccessVisual() {
    applyCrabClass("ocean-rescue-crab-success", false);
  }
  function applyCrabFailureVisual() {
    applyCrabClass("ocean-rescue-crab-failure", true);
  }
  function clearCrabFailureVisual() {
    applyCrabClass("ocean-rescue-crab-failure", false);
  }
  function updateCrabRootMarkers() {
    var root = document.getElementById("ocean-rescue-root");
    if (!root) {
      return;
    }
    var snapshot = Crab.getSnapshot();
    root.setAttribute(
      "data-crab-active",
      snapshot.active ? "true" : "false"
    );
    root.setAttribute(
      "data-crab-rock-id",
      snapshot.activeRockId === null ? "" : snapshot.activeRockId
    );
    root.setAttribute(
      "data-crab-completed-count",
      String(snapshot.completedRockIds.length)
    );
    root.setAttribute(
      "data-crab-help-level",
      String(snapshot.helpLevel)
    );
    root.setAttribute(
      "data-crab-feedback",
      snapshot.feedback === null ? "none" : snapshot.feedback
    );
    root.setAttribute(
      "data-crab-grabbed",
      snapshot.grabbed ? "true" : "false"
    );
    root.setAttribute(
      "data-crab-complete",
      snapshot.complete ? "true" : "false"
    );
  }
  function beginCrabSuccessFeedback(rockId) {
    clearCrabFeedbackTimer();
    applyCrabSuccessVisual();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-crab-feedback", "success");
    }
    setCrabDialogue(rockId);
    if (Audio) {
      if (typeof Audio.playDrop === "function") {
        Audio.playDrop();
      }
      if (typeof Audio.playSuccess === "function") {
        Audio.playSuccess();
      }
      var index = crabRockOrderIndexById(rockId);
      if (index >= 0 && index < Crab.Dialogues.length && typeof Audio.speak === "function") {
        Audio.speak(Crab.Dialogues[index], { companion: "tweak" });
      }
    }
    crabFeedbackSequence = {
      sequenceId:
        host.getActiveRescueSequence() === null ? null : host.getActiveRescueSequence().sequenceId,
      rockId: rockId,
      kind: "success"
    };
    crabTimerId = host.schedulePauseableTimer("crab-feedback", Crab.Constants.successFeedbackMs, function () {
      completeCrabFeedback(crabFeedbackSequence);
    });
  }
  function beginCrabFailureFeedback(rockId) {
    clearCrabFeedbackTimer();
    applyCrabFailureVisual();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-crab-feedback", "failure");
    }
    var rock = crabRockById(rockId);
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress && rock) {
      progress.textContent = "Try rock " + rock.order + " again";
    }
    if (Audio && typeof Audio.playWrong === "function") {
      Audio.playWrong();
    }
    crabFeedbackSequence = {
      sequenceId:
        host.getActiveRescueSequence() === null ? null : host.getActiveRescueSequence().sequenceId,
      rockId: rockId,
      kind: "failure"
    };
    crabTimerId = host.schedulePauseableTimer("crab-feedback", Crab.Constants.failureFeedbackMs, function () {
      completeCrabFeedback(crabFeedbackSequence);
    });
  }
  function completeCrabFeedback(sequence) {
    crabTimerId = null;
    if (!sequence || typeof sequence !== "object") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (sequence.sequenceId !== host.getActiveRescueSequence().sequenceId) {
      return;
    }
    var snapshot = Crab.getSnapshot();
    if (snapshot.feedback === null) {
      return;
    }
    if (snapshot.feedback !== sequence.kind) {
      return;
    }
    if (snapshot.activeRockId !== sequence.rockId) {
      return;
    }
    var result = Crab.finishFeedback();
    if (!result.changed) {
      return;
    }
    if (result.complete) {
      completeCrabSuccess();
      return;
    }
    finishCrabFeedbackVisuals(sequence, result);
  }
  function finishCrabFeedbackVisuals(sequence, result) {
    var snapshot = Crab.getSnapshot();
    if (sequence.kind === "failure") {
      clearCrabFailureVisual();
      var rock = crabRockById(snapshot.activeRockId);
      var progress = document.getElementById("ocean-rescue-rescue-progress");
      if (progress && rock) {
        progress.textContent = "Rock " + rock.order + " of 3";
      }
      host.updateAssistVisuals(snapshot);
    } else {
      clearCrabSuccessVisual();
      var nextRock = crabRockById(result.nextRockId);
      var progressEl = document.getElementById("ocean-rescue-rescue-progress");
      if (progressEl && nextRock) {
        progressEl.textContent = "Rock " + nextRock.order + " of 3";
      }
      host.hideAssistHand();
    }
    updateCrabRootMarkers();
    if (CrabScene && CrabScene.isMounted()) {
      syncCrabScene();
    } else {
      host.renderCrabFrame();
    }
  }
  function completeCrabSuccess() {
    clearCrabSuccessVisual();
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
    updateCrabRootMarkers();
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = Crab.Dialogues[2];
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = Crab.Dialogues[2];
    }
    if (CrabScene && CrabScene.isMounted()) {
      CrabScene.sync(Crab.getSnapshot());
    } else {
      host.renderCrabFrame();
    }
    host.startMissionSuccessPresentation(sequence);
    host.syncPauseButton();
  }

  function isPointerTracked(pointerId) {
    if (crabPointerId === null) {
      return false;
    }
    if (typeof pointerId !== "number" || !isFinite(pointerId)) {
      return false;
    }
    return pointerId === crabPointerId;
  }

  function hasPointer() {
    return crabPointerId !== null;
  }

  function releasePointer(pointerId) {
    releaseCrabPointerCapture(pointerId);
    crabPointerId = null;
    crabPointerCaptureEl = null;
  }

  function shutdownPointer() {
    if (
      crabPointerId !== null &&
      crabPointerCaptureEl &&
      typeof crabPointerCaptureEl.releasePointerCapture === "function"
    ) {
      crabPointerCaptureEl.releasePointerCapture(crabPointerId);
    }
    crabPointerId = null;
    crabPointerCaptureEl = null;
  }

  root.CrabInteraction = {
    init: init,
    clearCrabFeedbackTimer: clearCrabFeedbackTimer,
    clearCrabHoldTimer: clearCrabHoldTimer,
    crabRockById: crabRockById,
    handleCrabPointerDown: handleCrabPointerDown,
    markCrabSceneFailure: markCrabSceneFailure,
    releaseCrabPointerCapture: releaseCrabPointerCapture,
    routeCrabFeedback: routeCrabFeedback,
    startCrabInteraction: startCrabInteraction,
    syncCrabScene: syncCrabScene,
    updateCrabRootMarkers: updateCrabRootMarkers,
    isPointerTracked: isPointerTracked,
    hasPointer: hasPointer,
    releasePointer: releasePointer,
    shutdownPointer: shutdownPointer,
  };
})();
