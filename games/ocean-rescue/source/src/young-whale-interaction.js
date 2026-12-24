(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var YoungWhale = root.YoungWhale;
  var Audio = root.Audio;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var youngWhaleTimerId = null;
  var youngWhaleFeedbackSequence = null;
  var youngWhalePointerId = null;
  var youngWhalePointerCaptureEl = null;
  function startYoungWhaleInteraction(sequence) {
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (!YoungWhale) {
      return false;
    }
    if (sequence.missionId !== YoungWhale.MissionId) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return false;
    }
    var canvas = host.resolveVisibleInputCanvas();
    var context = host.resolvePaintContext();
    var overlay = document.getElementById("ocean-rescue-rescue-overlay");
    if (!canvas || !context || !overlay) {
      return false;
    }
    YoungWhale.start();
    host.bindRescuePointerInput(canvas);
    host.renderYoungWhaleFrame();
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = "Debris 1 of 3";
    }
    updateYoungWhaleInstruction();
    host.hideAssistHand();
    updateYoungWhaleRootMarkers();
    return true;
  }
  function releaseYoungWhalePointerCapture(pointerId) {
    if (
      youngWhalePointerCaptureEl &&
      typeof youngWhalePointerCaptureEl.releasePointerCapture === "function"
    ) {
      youngWhalePointerCaptureEl.releasePointerCapture(pointerId);
    }
  }
  function handleYoungWhalePointerDown(event, mapped) {
    if (!YoungWhale.pointerDown(event.pointerId, mapped.x, mapped.y)) {
      return;
    }
    youngWhalePointerId = event.pointerId;
    youngWhalePointerCaptureEl = document.getElementById("ocean-rescue-canvas");
    if (
      youngWhalePointerCaptureEl &&
      typeof youngWhalePointerCaptureEl.setPointerCapture === "function"
    ) {
      youngWhalePointerCaptureEl.setPointerCapture(event.pointerId);
    }
    host.hideAssistHand();
    host.renderYoungWhaleFrame(mapped.x, mapped.y);
    updateYoungWhaleRootMarkers();
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
  }
  function routeYoungWhaleFeedback(result) {
    if (!result || typeof result !== "object") {
      return;
    }
    if (result.accepted !== true) {
      return;
    }
    if (result.outcome === "success") {
      beginYoungWhaleSuccessFeedback(result.debrisId);
      return;
    }
    if (result.outcome === "failure") {
      beginYoungWhaleFailureFeedback(result.debrisId);
    }
  }
  function clearYoungWhaleFeedbackTimer() {
    if (youngWhaleTimerId === null) {
      return;
    }
    if (typeof window.clearTimeout === "function") {
      window.clearTimeout(youngWhaleTimerId);
    }
    youngWhaleTimerId = null;
    host.unregisterPauseableTimer("young-whale-feedback");
  }
  function rescheduleYoungWhaleFeedbackTimer(durationMs) {
    if (!youngWhaleFeedbackSequence) {
      return;
    }
    youngWhaleTimerId = host.schedulePauseableTimer("young-whale-feedback", durationMs, function () {
      completeYoungWhaleFeedback(youngWhaleFeedbackSequence);
    });
  }
  function youngWhaleDebrisById(debrisId) {
    if (!YoungWhale) {
      return null;
    }
    for (var i = 0; i < YoungWhale.Debris.length; i += 1) {
      if (YoungWhale.Debris[i].id === debrisId) {
        return YoungWhale.Debris[i];
      }
    }
    return null;
  }
  function youngWhaleDebrisOrderIndexById(debrisId) {
    for (var i = 0; i < YoungWhale.Debris.length; i += 1) {
      if (YoungWhale.Debris[i].id === debrisId) {
        return i;
      }
    }
    return -1;
  }
  function setYoungWhaleDialogue(debrisId) {
    var index = youngWhaleDebrisOrderIndexById(debrisId);
    if (index < 0 || index >= YoungWhale.Dialogues.length) {
      return;
    }
    var dialogue = YoungWhale.Dialogues[index];
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = dialogue;
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = dialogue;
    }
  }
  function updateYoungWhaleInstruction() {
    if (!YoungWhale) {
      return;
    }
    var instruction = document.getElementById("ocean-rescue-rescue-instruction");
    if (!instruction) {
      return;
    }
    var snapshot = YoungWhale.getSnapshot();
    var text = null;
    if (snapshot.stage === "connection") {
      text = YoungWhale.Instructions.connection;
    } else if (snapshot.stage === "towing") {
      text = YoungWhale.Instructions.towing;
    }
    if (text !== null) {
      instruction.textContent = text;
    }
  }
  function applyYoungWhaleClass(token, active) {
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
  function applyYoungWhaleSuccessVisual() {
    applyYoungWhaleClass("ocean-rescue-young-whale-success", true);
  }
  function clearYoungWhaleSuccessVisual() {
    applyYoungWhaleClass("ocean-rescue-young-whale-success", false);
  }
  function applyYoungWhaleFailureVisual() {
    applyYoungWhaleClass("ocean-rescue-young-whale-failure", true);
  }
  function clearYoungWhaleFailureVisual() {
    applyYoungWhaleClass("ocean-rescue-young-whale-failure", false);
  }
  function updateYoungWhaleRootMarkers() {
    var root = document.getElementById("ocean-rescue-root");
    if (!root) {
      return;
    }
    if (!YoungWhale) {
      return;
    }
    var snapshot = YoungWhale.getSnapshot();
    root.setAttribute(
      "data-young-whale-active",
      snapshot.active ? "true" : "false"
    );
    root.setAttribute(
      "data-young-whale-debris-id",
      snapshot.activeDebrisId === null ? "" : snapshot.activeDebrisId
    );
    root.setAttribute(
      "data-young-whale-stage",
      snapshot.stage === null ? "" : snapshot.stage
    );
    root.setAttribute(
      "data-young-whale-completed-count",
      String(snapshot.completedDebrisIds.length)
    );
    root.setAttribute(
      "data-young-whale-help-level",
      String(snapshot.helpLevel)
    );
    root.setAttribute(
      "data-young-whale-feedback",
      snapshot.feedback === null ? "none" : snapshot.feedback
    );
    root.setAttribute(
      "data-young-whale-connected",
      snapshot.connected ? "true" : "false"
    );
    root.setAttribute(
      "data-young-whale-complete",
      snapshot.complete ? "true" : "false"
    );
  }
  function beginYoungWhaleSuccessFeedback(debrisId) {
    clearYoungWhaleFeedbackTimer();
    applyYoungWhaleSuccessVisual();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-young-whale-feedback", "success");
    }
    var snapshot = YoungWhale.getSnapshot();
    if (snapshot.stage === "towing") {
      setYoungWhaleDialogue(debrisId);
      if (Audio) {
        if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
          window.setTimeout(function () {
            if (typeof Audio.playWhaleCall === "function") {
              Audio.playWhaleCall();
            }
            if (typeof Audio.playSuccess === "function") {
              Audio.playSuccess();
            }
            var index = youngWhaleDebrisOrderIndexById(debrisId);
            if (index >= 0 && index < YoungWhale.Dialogues.length && typeof Audio.speak === "function") {
              Audio.speak(YoungWhale.Dialogues[index], { companion: "barnacles" });
            }
          }, 0);
        } else {
          if (typeof Audio.playWhaleCall === "function") {
            Audio.playWhaleCall();
          }
          if (typeof Audio.playSuccess === "function") {
            Audio.playSuccess();
          }
        }
      }
    } else {
      if (Audio && typeof Audio.playConnect === "function") {
        if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
          window.setTimeout(function () {
            Audio.playConnect();
          }, 0);
        } else {
          Audio.playConnect();
        }
      }
    }
    youngWhaleFeedbackSequence = {
      sequenceId:
        host.getActiveRescueSequence() === null ? null : host.getActiveRescueSequence().sequenceId,
      debrisId: debrisId,
      stage: snapshot.stage,
      kind: "success"
    };
    youngWhaleTimerId = host.schedulePauseableTimer("young-whale-feedback", YoungWhale.Constants.successFeedbackMs, function () {
      completeYoungWhaleFeedback(youngWhaleFeedbackSequence);
    });
  }
  function beginYoungWhaleFailureFeedback(debrisId) {
    clearYoungWhaleFeedbackTimer();
    applyYoungWhaleFailureVisual();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-young-whale-feedback", "failure");
    }
    var debris = youngWhaleDebrisById(debrisId);
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    var snapshot = YoungWhale.getSnapshot();
    if (progress && debris) {
      if (snapshot.stage === "towing") {
        progress.textContent = "Try towing debris " + debris.order + " again";
      } else {
        progress.textContent =
          "Try connecting debris " + debris.order + " again";
      }
    }
    if (Audio && typeof Audio.playWrong === "function") {
      Audio.playWrong();
    }
    youngWhaleFeedbackSequence = {
      sequenceId:
        host.getActiveRescueSequence() === null ? null : host.getActiveRescueSequence().sequenceId,
      debrisId: debrisId,
      stage: snapshot.stage,
      kind: "failure"
    };
    youngWhaleTimerId = host.schedulePauseableTimer("young-whale-feedback", YoungWhale.Constants.failureFeedbackMs, function () {
      completeYoungWhaleFeedback(youngWhaleFeedbackSequence);
    });
  }
  function completeYoungWhaleFeedback(sequence) {
    youngWhaleTimerId = null;
    if (!sequence || typeof sequence !== "object") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (sequence.sequenceId !== host.getActiveRescueSequence().sequenceId) {
      return;
    }
    var snapshot = YoungWhale.getSnapshot();
    if (snapshot.feedback === null) {
      return;
    }
    if (snapshot.feedback !== sequence.kind) {
      return;
    }
    if (snapshot.activeDebrisId !== sequence.debrisId) {
      return;
    }
    if (snapshot.stage !== sequence.stage) {
      return;
    }
    var result = YoungWhale.finishFeedback();
    if (!result.changed) {
      return;
    }
    if (result.complete) {
      completeYoungWhaleSuccess();
      return;
    }
    finishYoungWhaleFeedbackVisuals(sequence, result);
  }
  function finishYoungWhaleFeedbackVisuals(sequence, result) {
    var snapshot = YoungWhale.getSnapshot();
    if (sequence.kind === "failure") {
      clearYoungWhaleFailureVisual();
      var debris = youngWhaleDebrisById(snapshot.activeDebrisId);
      var progress = document.getElementById("ocean-rescue-rescue-progress");
      if (progress && debris) {
        progress.textContent = "Debris " + debris.order + " of 3";
      }
      updateYoungWhaleInstruction();
      host.updateAssistVisuals(snapshot);
    } else {
      clearYoungWhaleSuccessVisual();
      var nextDebris = youngWhaleDebrisById(result.nextDebrisId);
      var progressEl = document.getElementById("ocean-rescue-rescue-progress");
      if (progressEl && nextDebris) {
        progressEl.textContent = "Debris " + nextDebris.order + " of 3";
      }
      updateYoungWhaleInstruction();
      host.hideAssistHand();
    }
    updateYoungWhaleRootMarkers();
    host.renderYoungWhaleFrame();
  }
  function completeYoungWhaleSuccess() {
    clearYoungWhaleSuccessVisual();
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
    updateYoungWhaleRootMarkers();
    var progress = document.getElementById("ocean-rescue-rescue-progress");
    if (progress) {
      progress.textContent = YoungWhale.Dialogues[2];
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = YoungWhale.Dialogues[2];
    }
    host.renderYoungWhaleFrame();
    host.startMissionSuccessPresentation(sequence);
    host.syncPauseButton();
  }

  function isPointerTracked(pointerId) {
    if (youngWhalePointerId === null) {
      return false;
    }
    if (typeof pointerId !== "number" || !isFinite(pointerId)) {
      return false;
    }
    return pointerId === youngWhalePointerId;
  }

  function hasPointer() {
    return youngWhalePointerId !== null;
  }

  function releasePointer(pointerId) {
    releaseYoungWhalePointerCapture(pointerId);
    youngWhalePointerId = null;
    youngWhalePointerCaptureEl = null;
  }

  function shutdownPointer() {
    if (
      youngWhalePointerId !== null &&
      youngWhalePointerCaptureEl &&
      typeof youngWhalePointerCaptureEl.releasePointerCapture === "function"
    ) {
      youngWhalePointerCaptureEl.releasePointerCapture(youngWhalePointerId);
    }
    youngWhalePointerId = null;
    youngWhalePointerCaptureEl = null;
  }

  root.YoungWhaleInteraction = {
    init: init,
    startYoungWhaleInteraction: startYoungWhaleInteraction,
    handleYoungWhalePointerDown: handleYoungWhalePointerDown,
    routeYoungWhaleFeedback: routeYoungWhaleFeedback,
    clearYoungWhaleFeedbackTimer: clearYoungWhaleFeedbackTimer,
    youngWhaleDebrisById: youngWhaleDebrisById,
    updateYoungWhaleRootMarkers: updateYoungWhaleRootMarkers,
    isPointerTracked: isPointerTracked,
    hasPointer: hasPointer,
    releasePointer: releasePointer,
    shutdownPointer: shutdownPointer,
  };
})();
