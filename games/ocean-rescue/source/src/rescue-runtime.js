(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var Audio = root.Audio;
  var Rescue = root.Rescue || null;
  var SeaTurtle = root.SeaTurtle || null;
  var Crab = root.Crab || null;
  var YoungWhale = root.YoungWhale || null;
  var SeaTurtleScene = root.SeaTurtleScene || null;
  var CrabScene = root.CrabScene || null;
  var Terrain = root.Terrain || null;
  var PointerInput = root.PointerInput;
  var SeaTurtleInteraction = root.SeaTurtleInteraction || null;
  var CrabInteraction = root.CrabInteraction || null;
  var YoungWhaleInteraction = root.YoungWhaleInteraction || null;
  var Drawing = root.Drawing || null;
  var MissionFlow = root.MissionFlow || null;
  var PauseController = root.PauseController;

  var startSeaTurtleInteraction = SeaTurtleInteraction && SeaTurtleInteraction.startSeaTurtleInteraction;
  var handleSeaTurtlePointerDown = SeaTurtleInteraction && SeaTurtleInteraction.handleSeaTurtlePointerDown;
  var isPointerTracked = SeaTurtleInteraction && SeaTurtleInteraction.isPointerTracked;
  var isSeaTurtlePointerOwned = SeaTurtleInteraction && SeaTurtleInteraction.isSeaTurtlePointerOwned;
  var releasePointer = SeaTurtleInteraction && SeaTurtleInteraction.releasePointer;
  var updateSeaTurtleRootMarkers = SeaTurtleInteraction && SeaTurtleInteraction.updateSeaTurtleRootMarkers;
  var syncSeaTurtleScene = SeaTurtleInteraction && SeaTurtleInteraction.syncSeaTurtleScene;
  var beginSeaTurtleSuccessFeedback = SeaTurtleInteraction && SeaTurtleInteraction.beginSeaTurtleSuccessFeedback;
  var beginSeaTurtleFailureFeedback = SeaTurtleInteraction && SeaTurtleInteraction.beginSeaTurtleFailureFeedback;
  var clearRenderMarker = SeaTurtleInteraction && SeaTurtleInteraction.clearRenderMarker;
  var shutdownPointer = SeaTurtleInteraction && SeaTurtleInteraction.shutdownPointer;

  var startCrabInteraction = CrabInteraction && CrabInteraction.startCrabInteraction;
  var handleCrabPointerDown = CrabInteraction && CrabInteraction.handleCrabPointerDown;
  var isCrabPointerTracked = CrabInteraction && CrabInteraction.isPointerTracked;
  var hasCrabPointer = CrabInteraction && CrabInteraction.hasPointer;
  var releaseCrabPointer = CrabInteraction && CrabInteraction.releasePointer;
  var updateCrabRootMarkers = CrabInteraction && CrabInteraction.updateCrabRootMarkers;
  var syncCrabScene = CrabInteraction && CrabInteraction.syncCrabScene;
  var clearCrabFeedbackTimer = CrabInteraction && CrabInteraction.clearCrabFeedbackTimer;
  var clearCrabHoldTimer = CrabInteraction && CrabInteraction.clearCrabHoldTimer;
  var shutdownCrabPointer = CrabInteraction && CrabInteraction.shutdownPointer;
  var routeCrabFeedback = CrabInteraction && CrabInteraction.routeCrabFeedback;

  var startYoungWhaleInteraction = YoungWhaleInteraction && YoungWhaleInteraction.startYoungWhaleInteraction;
  var handleYoungWhalePointerDown = YoungWhaleInteraction && YoungWhaleInteraction.handleYoungWhalePointerDown;
  var isYoungWhalePointerTracked = YoungWhaleInteraction && YoungWhaleInteraction.isPointerTracked;
  var hasYoungWhalePointer = YoungWhaleInteraction && YoungWhaleInteraction.hasPointer;
  var releaseYoungWhalePointer = YoungWhaleInteraction && YoungWhaleInteraction.releasePointer;
  var updateYoungWhaleRootMarkers = YoungWhaleInteraction && YoungWhaleInteraction.updateYoungWhaleRootMarkers;
  var clearYoungWhaleFeedbackTimer = YoungWhaleInteraction && YoungWhaleInteraction.clearYoungWhaleFeedbackTimer;
  var shutdownYoungWhalePointer = YoungWhaleInteraction && YoungWhaleInteraction.shutdownPointer;
  var routeYoungWhaleFeedback = YoungWhaleInteraction && YoungWhaleInteraction.routeYoungWhaleFeedback;

  var renderSeaTurtleFrame = Drawing && Drawing.renderSeaTurtleFrame;
  var renderCrabFrame = Drawing && Drawing.renderCrabFrame;
  var renderYoungWhaleFrame = Drawing && Drawing.renderYoungWhaleFrame;
  var drawRescueSiteBackground = Drawing && Drawing.drawRescueSiteBackground;

  var gupById = MissionFlow && MissionFlow.gupById;

  var scheduleWithRegistry = PauseController.scheduleWithRegistry;
  var unregisterPauseableTimer = PauseController.unregisterPauseableTimer;
  var cancelPauseableTimer = PauseController.cancelPauseableTimer;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var siteTransitionTimerId = null;
  var tutorialTimerId = null;
  var seaTurtleInputBound = false;

  function scheduleSiteTransitionCompletion(sequence, overrideDurationMs) {
    var duration = typeof overrideDurationMs === "number" ? overrideDurationMs : Rescue.SiteTransitionMs;
    siteTransitionTimerId = scheduleWithRegistry("site-transition", duration, function () {
      completeSiteTransition(sequence);
    });
  }

  function completeSiteTransition(sequence) {
    siteTransitionTimerId = null;
    unregisterPauseableTimer("site-transition");
    if (host.getActiveRescueSequence() === null) {
      return false;
    }
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (sequence.sequenceId !== host.getActiveRescueSequence().sequenceId) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_SITE_TRANSITION) {
      return false;
    }
    var els = host.resolveRescueElements();
    if (els === null) {
      return false;
    }
    var token = State.beginTransition(State.Phases.RESCUE_TUTORIAL);
    if (token === null) {
      return false;
    }
    if (!State.completeTransition(token)) {
      return false;
    }
    els.ready.hidden = true;
    els.tutorial.hidden = false;
    els.instruction.textContent = sequence.missionContent.tutorial;
    setTutorialActiveClass(els.tutorial, true);
    if (sequence.missionId === "crab") {
      setTutorialHoldClass(els.tutorial, true);
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-phase", "tutorial");
      root.setAttribute("data-rescue-input", "disabled");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = sequence.missionContent.tutorial;
    }
    if (Audio && typeof Audio.speak === "function") {
      Audio.speak(sequence.missionContent.tutorial, {
        companion: (sequence.companion || "").toLowerCase()
      });
    }
    scheduleTutorialCompletion(sequence);
    return true;
  }

  function scheduleTutorialCompletion(sequence, overrideDurationMs) {
    var duration = typeof overrideDurationMs === "number" ? overrideDurationMs : Rescue.TutorialDurationMs;
    tutorialTimerId = scheduleWithRegistry("tutorial", duration, function () {
      completeTutorial(sequence);
    });
  }

  function completeTutorial(sequence) {
    tutorialTimerId = null;
    if (host.getActiveRescueSequence() === null) {
      return false;
    }
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (sequence.sequenceId !== host.getActiveRescueSequence().sequenceId) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_TUTORIAL) {
      return false;
    }
    return finalizeTutorial(sequence, false);
  }

  function skipTutorial() {
    var sequence = host.getActiveRescueSequence();
    if (sequence === null) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_TUTORIAL) {
      return false;
    }
    if (sequence.tutorialComplete) {
      return false;
    }
    clearTutorialTimer();
    return finalizeTutorial(sequence, true);
  }

  function finalizeTutorial(sequence, skipped) {
    if (host.getActiveRescueSequence() === null) {
      return false;
    }
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (sequence.sequenceId !== host.getActiveRescueSequence().sequenceId) {
      return false;
    }
    if (sequence.tutorialComplete) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_TUTORIAL) {
      return false;
    }
    var els = host.resolveRescueElements();
    if (els === null) {
      return false;
    }
    var token = State.beginTransition(State.Phases.RESCUE_ACTIVE);
    if (token === null) {
      return false;
    }
    if (!State.completeTransition(token)) {
      return false;
    }
    sequence.tutorialComplete = true;
    sequence.tutorialSkipped = skipped ? true : false;
    clearTutorialTimer();
    setTutorialActiveClass(els.tutorial, false);
    setTutorialHoldClass(els.tutorial, false);
    els.hand.hidden = true;
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-phase", "active");
      root.setAttribute("data-rescue-input", "enabled");
      root.setAttribute(
        "data-rescue-tutorial-skipped",
        skipped ? "true" : "false"
      );
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "Rescue controls ready";
    }
    if (!startRescueInteraction(sequence)) {
      markRescueSceneFailure("Rescue scene could not start — tap to return to menu");
    }
    host.getApp().syncPauseButton();
    return true;
  }

  function startRescueInteraction(sequence) {
    var seaTurtleStarted = startSeaTurtleInteraction(sequence);
    var crabStarted = startCrabInteraction(sequence);
    var youngWhaleStarted = startYoungWhaleInteraction(sequence);
    return seaTurtleStarted || crabStarted || youngWhaleStarted;
  }

  function cancelRescueSiteRuntime() {
    var changed = host.getActiveRescueSequence() !== null;
    if (
      siteTransitionTimerId !== null &&
      typeof window.clearTimeout === "function"
    ) {
      window.clearTimeout(siteTransitionTimerId);
    }
    siteTransitionTimerId = null;
    cancelPauseableTimer("site-transition");
    clearTutorialTimer();
    host.setActiveRescueSequence(null);
    host.hideRescueSpeech();
    if (SeaTurtleScene && SeaTurtleScene.isMounted()) {
      SeaTurtleScene.exit();
    }
    if (CrabScene && CrabScene.isMounted()) {
      CrabScene.exit();
    }
    return changed;
  }

  function clearTutorialTimer() {
    if (tutorialTimerId === null) {
      return;
    }
    if (typeof window.clearTimeout === "function") {
      window.clearTimeout(tutorialTimerId);
    }
    tutorialTimerId = null;
    unregisterPauseableTimer("tutorial");
  }

  function setTutorialClass(container, token, active) {
    if (
      typeof container.classList === "object" &&
      typeof container.classList.add === "function" &&
      typeof container.classList.remove === "function"
    ) {
      if (active) {
        container.classList.add(token);
      } else {
        container.classList.remove(token);
      }
      return;
    }
    var names = String(container.className || "").split(/\s+/);
    var index = names.indexOf(token);
    if (active && index === -1) {
      names.push(token);
    }
    if (!active && index !== -1) {
      names.splice(index, 1);
    }
    container.className = names.join(" ").trim();
  }

  function setTutorialActiveClass(container, active) {
    setTutorialClass(container, "ocean-rescue-tutorial-active", active);
  }

  function setTutorialHoldClass(container, active) {
    setTutorialClass(container, "ocean-rescue-tutorial-hold", active);
  }

  function rescueSceneHasFailed() {
    var root = document.getElementById("ocean-rescue-root");
    if (!root) {
      return false;
    }
    return (
      root.getAttribute("data-rescue-scene-failure") === "true" ||
      root.getAttribute("data-sea-turtle-scene-failure") === "true" ||
      root.getAttribute("data-crab-scene-failure") === "true"
    );
  }

  function markRescueSceneFailure(message) {
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-scene-failure", "true");
      root.setAttribute("data-rescue-input", "disabled");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = message;
    }
  }

  function abandonRescueFromSceneFailure() {
    if (typeof host.getApp().abandonRescueToMenu === "function") {
      host.getApp().abandonRescueToMenu();
      return;
    }
    host.getApp().exitPauseToMenu();
  }

  function onRescueStagePointerDown(event) {
    if (!event || typeof event !== "object") {
      return;
    }
    if (host.getApp().isPauseActive()) {
      if (typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      if (typeof event.stopPropagation === "function") {
        event.stopPropagation();
      }
      return;
    }
    var snapshot = State.getSnapshot();
    if (
      snapshot.phase === State.Phases.RESCUE_SITE_TRANSITION ||
      snapshot.phase === State.Phases.RESCUE_ACTIVE
    ) {
      if (rescueSceneHasFailed()) {
        if (typeof event.preventDefault === "function") {
          event.preventDefault();
        }
        if (typeof event.stopPropagation === "function") {
          event.stopPropagation();
        }
        abandonRescueFromSceneFailure();
        return;
      }
    }
    if (snapshot.phase === State.Phases.RESCUE_SITE_TRANSITION) {
      if (typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      if (typeof event.stopPropagation === "function") {
        event.stopPropagation();
      }
      return;
    }
    if (snapshot.phase === State.Phases.RESCUE_TUTORIAL) {
      if (typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      if (typeof event.stopPropagation === "function") {
        event.stopPropagation();
      }
      skipTutorial();
    }
  }

  function renderRescueSiteFrame(canvas, context) {
    if (!canvas || !context) {
      return;
    }
    if (typeof context.clearRect !== "function") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (
      SeaTurtleScene &&
      SeaTurtle &&
      host.getActiveRescueSequence().missionId === SeaTurtle.MissionId
    ) {
      return;
    }
    if (
      CrabScene &&
      Crab &&
      host.getActiveRescueSequence().missionId === Crab.MissionId
    ) {
      return;
    }
    var width = canvas.width;
    var height = canvas.height;
    if (typeof width !== "number" || typeof height !== "number") {
      return;
    }
    var sequence = host.getActiveRescueSequence();
    var layout = null;
    if (Terrain && typeof Terrain.getLayout === "function") {
      layout = Terrain.getLayout(sequence.missionId);
    }
    var palette = host.getTerrainPalettes()["coral-reef"];
    if (layout && layout.environment && host.getTerrainPalettes()[layout.environment]) {
      palette = host.getTerrainPalettes()[layout.environment];
    }
    context.clearRect(0, 0, width, height);
    drawRescueSiteBackground(context, width, height, palette);

    var gup = gupById(sequence.gupId);
    var gupName = gup === null ? sequence.gupId : gup.name;
    var gupY = Math.floor(height * 0.72);
    context.beginPath();
    context.arc(220, gupY, 36, 0, Math.PI * 2);
    context.fillStyle = "#ffd166";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "18px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(gupName, 220, gupY);

    context.beginPath();
    context.arc(520, gupY, 30, 0, Math.PI * 2);
    context.fillStyle = "#9ad0ff";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "16px system-ui, sans-serif";
    context.fillText(sequence.missionContent.toolLabel, 520, gupY - 44);

    context.beginPath();
    context.arc(900, gupY, 48, 0, Math.PI * 2);
    context.fillStyle = "#8fd3a8";
    context.fill();
    context.fillStyle = "#0a1e33";
    context.font = "18px system-ui, sans-serif";
    context.fillText(sequence.missionContent.targetLabel, 900, gupY);
    host.presentPaintFrame();
  }

  function bindRescuePointerInput(canvas) {
    if (seaTurtleInputBound) {
      return;
    }
    if (!canvas) {
      return;
    }
    if (typeof canvas.addEventListener !== "function") {
      return;
    }
    canvas.addEventListener("pointerdown", onRescuePointerDown);
    canvas.addEventListener("pointermove", onRescuePointerMove);
    canvas.addEventListener("pointerup", onRescuePointerUp);
    canvas.addEventListener("pointercancel", onRescuePointerCancel);
    canvas.addEventListener("lostpointercapture", onRescuePointerLostCapture);
    seaTurtleInputBound = true;
  }

  function onRescuePointerLostCapture(event) {
    if (!event || typeof event !== "object") {
      return;
    }
    if (typeof event.pointerId !== "number" || !isFinite(event.pointerId)) {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    if (host.getActiveRescueSequence().missionId === SeaTurtle.MissionId) {
      if (
        typeof host.getApp().isTrackedSeaTurtlePointer === "function" &&
        host.getApp().isTrackedSeaTurtlePointer(event.pointerId)
      ) {
        onRescuePointerCancel(event);
      }
      return;
    }
    if (Crab && host.getActiveRescueSequence().missionId === Crab.MissionId) {
      if (isCrabPointerTracked(event.pointerId)) {
        onRescuePointerCancel(event);
      }
      return;
    }
    if (YoungWhale && host.getActiveRescueSequence().missionId === YoungWhale.MissionId) {
      if (isYoungWhalePointerTracked(event.pointerId)) {
        onRescuePointerCancel(event);
      }
    }
  }

  function acceptRescuePointerEvent(event) {
    if (!event || typeof event !== "object") {
      return false;
    }
    if (host.getApp().isPauseActive()) {
      return false;
    }
    if (host.getActiveRescueSequence() === null) {
      return false;
    }
    var missionId = host.getActiveRescueSequence().missionId;
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return false;
    }
    if (missionId === SeaTurtle.MissionId) {
      if (!SeaTurtle) {
        return false;
      }
      var seaTurtle = SeaTurtle.getSnapshot();
      if (!seaTurtle.active) {
        return false;
      }
      if (isSeaTurtlePointerOwned()) {
        return false;
      }
    } else if (Crab && missionId === Crab.MissionId) {
      var crab = Crab.getSnapshot();
      if (!crab.active) {
        return false;
      }
      if (hasCrabPointer()) {
        return false;
      }
    } else if (YoungWhale && missionId === YoungWhale.MissionId) {
      var youngWhale = YoungWhale.getSnapshot();
      if (!youngWhale.active) {
        return false;
      }
      if (hasYoungWhalePointer()) {
        return false;
      }
    } else {
      return false;
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root && root.getAttribute("data-rescue-input") === "disabled") {
      return false;
    }
    if (event.isPrimary === false) {
      return false;
    }
    if (typeof event.button === "number" && event.button !== 0) {
      return false;
    }
    if (typeof event.clientX !== "number" || !isFinite(event.clientX)) {
      return false;
    }
    if (typeof event.clientY !== "number" || !isFinite(event.clientY)) {
      return false;
    }
    return true;
  }

  function isTrackedRescuePointer(event) {
    if (!event || typeof event !== "object") {
      return false;
    }
    if (host.getActiveRescueSequence() === null) {
      return false;
    }
    var missionId = host.getActiveRescueSequence().missionId;
    if (missionId === SeaTurtle.MissionId) {
      if (typeof host.getApp().isSeaTurtlePointerTracked === "function") {
        return host.getApp().isSeaTurtlePointerTracked(event);
      }
      if (!SeaTurtle) {
        return false;
      }
      if (!isPointerTracked(event.pointerId)) {
        return false;
      }
    } else if (Crab && missionId === Crab.MissionId) {
      if (!isCrabPointerTracked(event.pointerId)) {
        return false;
      }
    } else if (YoungWhale && missionId === YoungWhale.MissionId) {
      if (!isYoungWhalePointerTracked(event.pointerId)) {
        return false;
      }
    } else {
      return false;
    }
    if (typeof event.clientX !== "number" || !isFinite(event.clientX)) {
      return false;
    }
    if (typeof event.clientY !== "number" || !isFinite(event.clientY)) {
      return false;
    }
    return true;
  }

  function mapRescueCoordinates(event) {
    return PointerInput.mapRescuePoint(event, host.resolveVisibleInputCanvas());
  }

  function onRescuePointerDown(event) {
    if (!acceptRescuePointerEvent(event)) {
      return;
    }
    var mapped = mapRescueCoordinates(event);
    if (mapped === null) {
      return;
    }
    var missionId = host.getActiveRescueSequence().missionId;
    if (missionId === SeaTurtle.MissionId) {
      handleSeaTurtlePointerDown(event, mapped);
      return;
    }
    if (Crab && missionId === Crab.MissionId) {
      handleCrabPointerDown(event, mapped);
      return;
    }
    if (YoungWhale && missionId === YoungWhale.MissionId) {
      handleYoungWhalePointerDown(event, mapped);
    }
  }

  function onRescuePointerMove(event) {
    if (!isTrackedRescuePointer(event)) {
      return;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return;
    }
    var mapped = mapRescueCoordinates(event);
    if (mapped === null) {
      return;
    }
    var missionId = host.getActiveRescueSequence().missionId;
    if (missionId === SeaTurtle.MissionId) {
      if (typeof host.getApp().handleSeaTurtlePointerMove === "function") {
        host.getApp().handleSeaTurtlePointerMove(event);
      } else if (isTrackedRescuePointer(event)) {
        SeaTurtle.pointerMove(event.pointerId, mapped.x, mapped.y);
        if (typeof host.getApp().syncSeaTurtleProjection === "function") {
          host.getApp().syncSeaTurtleProjection(PointerInput.activeIntent(mapped));
        } else {
          renderSeaTurtleFrame(PointerInput.activeIntent(mapped));
          updateSeaTurtleRootMarkers();
        }
      }
    } else if (Crab && missionId === Crab.MissionId) {
      Crab.pointerMove(event.pointerId, mapped.x, mapped.y);
      if (CrabScene && CrabScene.isMounted()) {
        syncCrabScene(PointerInput.activeIntent(mapped));
      } else {
        renderCrabFrame();
      }
      updateCrabRootMarkers();
    } else if (YoungWhale && missionId === YoungWhale.MissionId) {
      YoungWhale.pointerMove(event.pointerId, mapped.x, mapped.y);
      renderYoungWhaleFrame(mapped.x, mapped.y);
      updateYoungWhaleRootMarkers();
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
  }

  function onRescuePointerUp(event) {
    if (!isTrackedRescuePointer(event)) {
      return;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_ACTIVE) {
      return;
    }
    var mapped = mapRescueCoordinates(event);
    var missionId = host.getActiveRescueSequence().missionId;
    var result = null;
    if (missionId === SeaTurtle.MissionId) {
      if (typeof host.getApp().handleSeaTurtlePointerUp === "function") {
        host.getApp().handleSeaTurtlePointerUp(event);
      } else {
        if (mapped !== null) {
          result = SeaTurtle.pointerUp(event.pointerId, mapped.x, mapped.y);
        } else {
          SeaTurtle.pointerCancel(event.pointerId);
        }
        releasePointer(event.pointerId);
        if (result && result.accepted) {
          if (typeof host.getApp().syncSeaTurtleProjection === "function") {
            host.getApp().syncSeaTurtleProjection(PointerInput.inactiveIntent());
          } else {
            renderSeaTurtleFrame(PointerInput.inactiveIntent());
            updateSeaTurtleRootMarkers();
          }
          routeRescueFeedback(result);
        }
      }
    } else if (Crab && missionId === Crab.MissionId) {
      clearCrabHoldTimer();
      if (mapped !== null) {
        result = Crab.pointerUp(event.pointerId, mapped.x, mapped.y);
      } else {
        Crab.pointerCancel(event.pointerId);
      }
      releaseCrabPointer(event.pointerId);
      if (result && result.accepted) {
        if (CrabScene && CrabScene.isMounted()) {
          syncCrabScene(PointerInput.inactiveIntent());
        } else {
          renderCrabFrame();
        }
        updateCrabRootMarkers();
        routeCrabFeedback(result);
      }
    } else if (YoungWhale && missionId === YoungWhale.MissionId) {
      if (mapped !== null) {
        result = YoungWhale.pointerUp(event.pointerId, mapped.x, mapped.y);
      } else {
        YoungWhale.pointerCancel(event.pointerId);
      }
      releaseYoungWhalePointer(event.pointerId);
      if (result && result.accepted) {
        renderYoungWhaleFrame(
          mapped === null ? null : mapped.x,
          mapped === null ? null : mapped.y
        );
        updateYoungWhaleRootMarkers();
        routeYoungWhaleFeedback(result);
      }
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
  }

  function onRescuePointerCancel(event) {
    if (!event || typeof event !== "object") {
      return;
    }
    if (host.getActiveRescueSequence() === null) {
      return;
    }
    var missionId = host.getActiveRescueSequence().missionId;
    if (missionId === SeaTurtle.MissionId) {
      if (typeof host.getApp().handleSeaTurtlePointerCancel === "function") {
        host.getApp().handleSeaTurtlePointerCancel(event);
      } else if (isPointerTracked(event.pointerId)) {
        SeaTurtle.pointerCancel(event.pointerId);
        releasePointer(event.pointerId);
        if (typeof host.getApp().syncSeaTurtleProjection === "function") {
          host.getApp().syncSeaTurtleProjection(PointerInput.inactiveIntent());
        } else {
          syncSeaTurtleScene(PointerInput.inactiveIntent());
        }
      }
      return;
    }
    if (!Crab || missionId !== Crab.MissionId) {
      if (!YoungWhale || missionId !== YoungWhale.MissionId) {
        return;
      }
      if (!isYoungWhalePointerTracked(event.pointerId)) {
        return;
      }
      YoungWhale.pointerCancel(event.pointerId);
      releaseYoungWhalePointer(event.pointerId);
      renderYoungWhaleFrame();
      updateYoungWhaleRootMarkers();
      return;
    }
    clearCrabHoldTimer();
    if (!isCrabPointerTracked(event.pointerId)) {
      return;
    }
    Crab.pointerCancel(event.pointerId);
    releaseCrabPointer(event.pointerId);
    if (CrabScene && CrabScene.isMounted()) {
      syncCrabScene(PointerInput.inactiveIntent());
    } else {
      renderCrabFrame();
    }
    updateCrabRootMarkers();
  }

  function routeRescueFeedback(result) {
    if (!result || typeof result !== "object") {
      return;
    }
    if (result.accepted !== true) {
      return;
    }
    if (result.outcome === "success") {
      beginSeaTurtleSuccessFeedback(result.ropeId);
      return;
    }
    if (result.outcome === "failure") {
      beginSeaTurtleFailureFeedback(result.ropeId);
    }
  }

  function showAssistHand() {
    var hand = document.getElementById("ocean-rescue-rescue-assist-hand");
    if (!hand) {
      return;
    }
    if (
      typeof hand.classList === "object" &&
      typeof hand.classList.add === "function" &&
      typeof hand.classList.remove === "function"
    ) {
      hand.classList.remove("ocean-rescue-assist-hand-visible");
      hand.classList.add("ocean-rescue-assist-hand-visible");
    }
    hand.hidden = false;
  }

  function hideAssistHand() {
    var hand = document.getElementById("ocean-rescue-rescue-assist-hand");
    if (!hand) {
      return;
    }
    if (
      typeof hand.classList === "object" &&
      typeof hand.classList.remove === "function"
    ) {
      hand.classList.remove("ocean-rescue-assist-hand-visible");
    }
    hand.hidden = true;
  }

  function updateAssistVisuals(snapshot) {
    if (snapshot.helpLevel >= 1) {
      showAssistHand();
    } else {
      hideAssistHand();
    }
  }

  function shutdownRescueInteractionState() {
    host.hideRescueSpeech();
    if (typeof host.getApp().stopSeaTurtleSession === "function") {
      host.getApp().stopSeaTurtleSession();
    } else {
      if (SeaTurtleScene && SeaTurtleScene.isMounted()) {
        SeaTurtleScene.exit();
      }
    }
    if (CrabScene && CrabScene.isMounted()) {
      CrabScene.exit();
    }
    clearCrabFeedbackTimer();
    clearYoungWhaleFeedbackTimer();
    clearCrabHoldTimer();
    if (typeof host.getApp().shutdownSeaTurtlePointer === "function") {
      host.getApp().shutdownSeaTurtlePointer();
    } else {
      shutdownPointer();
    }
    clearRenderMarker();
    seaTurtleInputBound = false;
    shutdownCrabPointer();
    shutdownYoungWhalePointer();
  }

  root.RescueRuntime = {
    init: init,
    scheduleSiteTransitionCompletion: scheduleSiteTransitionCompletion,
    renderRescueSiteFrame: renderRescueSiteFrame,
    onRescueStagePointerDown: onRescueStagePointerDown,
    skipTutorial: skipTutorial,
    cancelRescueSiteRuntime: cancelRescueSiteRuntime,
    startRescueInteraction: startRescueInteraction,
    bindRescuePointerInput: bindRescuePointerInput,
    hideAssistHand: hideAssistHand,
    updateAssistVisuals: updateAssistVisuals,
    shutdownRescueInteractionState: shutdownRescueInteractionState,
    routeRescueFeedback: routeRescueFeedback
  };
})();
