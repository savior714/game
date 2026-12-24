(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var Travel = root.Travel;
  var Terrain = root.Terrain;
  var TravelScene = root.TravelScene || null;
  var RenderRuntime = root.RenderRuntime || null;
  var Missions = root.Missions;
  var SeaTurtleDiscovery = root.SeaTurtleDiscovery || null;
  var PointerInput = root.PointerInput;
  var Rescue = root.Rescue || null;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var travelRunIdCounter = 0;
  var activeTravelRunId = null;
  var travelFrameId = null;
  var travelLastTimestamp = null;
  var travelLastY = null;
  var travelInputBound = false;
  var travelScanButtonBound = false;
  var travelCanvas = null;

  var pointerActive = false;
  var pointerId = null;
  var pointerStartClientY = null;
  var pointerStartStageY = null;
  var pointerDragging = false;

  function startTerrainRuntime() {
    if (!Terrain) {
      return;
    }
    var root = document.getElementById("ocean-rescue-root");
    var missionId = root ? root.getAttribute("data-travel-mission-id") : null;
    if (typeof missionId !== "string") {
      missionId = Missions.getSnapshot().selectedMissionId;
    }
    if (typeof missionId === "string") {
      Terrain.start(missionId);
    }
  }

  function resolveTravelProgressElements() {
    var root = document.getElementById("ocean-rescue-travel-progress");
    var bar = document.getElementById("ocean-rescue-travel-progress-bar");
    var value = document.getElementById("ocean-rescue-travel-progress-value");
    if (!root || !bar || !value) {
      return null;
    }
    return {
      root: root,
      bar: bar,
      value: value
    };
  }

  function computeTravelProgress(travelSnapshot) {
    if (!Rescue) {
      return { valid: false };
    }
    var arrivalDistance = Rescue.ArrivalDistance;
    if (
      typeof arrivalDistance !== "number" ||
      !isFinite(arrivalDistance) ||
      arrivalDistance <= 0
    ) {
      return { valid: false };
    }
    if (!travelSnapshot || typeof travelSnapshot !== "object") {
      return { valid: false };
    }
    var distance = travelSnapshot.distance;
    if (typeof distance !== "number" || !isFinite(distance) || distance < 0) {
      return { valid: false };
    }
    var ratio = distance / arrivalDistance;
    if (ratio < 0) {
      ratio = 0;
    }
    if (ratio > 1) {
      ratio = 1;
    }
    return {
      valid: true,
      percent: Math.round(ratio * 100),
      distance: distance,
      arrivalDistance: arrivalDistance
    };
  }

  function setTravelProgressDiagnostics(root, state, progress) {
    root.setAttribute("data-travel-progress-state", state);
    if (progress && progress.valid) {
      root.setAttribute("data-travel-progress-percent", String(progress.percent));
      root.setAttribute("data-travel-progress-distance", String(progress.distance));
      root.setAttribute(
        "data-travel-progress-arrival-distance",
        String(progress.arrivalDistance)
      );
    } else {
      root.removeAttribute("data-travel-progress-percent");
      root.removeAttribute("data-travel-progress-distance");
      root.removeAttribute("data-travel-progress-arrival-distance");
    }
  }

  function hideTravelProgress() {
    var els = resolveTravelProgressElements();
    if (els === null) {
      return false;
    }
    els.root.hidden = true;
    els.bar.max = 100;
    els.bar.value = 0;
    els.value.textContent = "0%";
    setTravelProgressDiagnostics(els.root, "hidden", null);
    return true;
  }

  function bindTravelScanButton() {
    if (travelScanButtonBound) {
      return;
    }
    var scanBtn = document.getElementById("ocean-rescue-travel-scan");
    if (!scanBtn) {
      return;
    }
    scanBtn.addEventListener("pointerdown", function (event) {
      event.stopPropagation();
    });
    scanBtn.addEventListener("pointerup", function (event) {
      event.stopPropagation();
    });
    scanBtn.addEventListener("pointermove", function (event) {
      event.stopPropagation();
    });
    scanBtn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (SeaTurtleDiscovery && SeaTurtleDiscovery.getSnapshot().active) {
        SeaTurtleDiscovery.triggerScan();
      }
    });
    travelScanButtonBound = true;
  }

  function syncTravelProgress(travelSnapshot) {
    var els = resolveTravelProgressElements();
    if (els === null) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.TRAVEL) {
      hideTravelProgress();
      var scanBtnHidden = document.getElementById("ocean-rescue-travel-scan");
      if (scanBtnHidden) {
        scanBtnHidden.hidden = true;
      }
      return false;
    }
    var progress = computeTravelProgress(travelSnapshot);
    if (!progress.valid) {
      els.root.hidden = true;
      setTravelProgressDiagnostics(els.root, "invalid", null);
      return false;
    }
    els.root.hidden = false;
    els.bar.max = 100;
    els.bar.value = progress.percent;
    els.value.textContent = String(progress.percent) + "%";
    setTravelProgressDiagnostics(els.root, "active", progress);

    bindTravelScanButton();
    var scanBtn = document.getElementById("ocean-rescue-travel-scan");
    if (scanBtn) {
      var progression = Missions ? Missions.getSnapshot() : null;
      var missionId = progression ? progression.selectedMissionId : null;
      if (missionId === "sea-turtle" && SeaTurtleDiscovery && SeaTurtleDiscovery.getSnapshot().active) {
        var discSnap = SeaTurtleDiscovery.getSnapshot();
        var showScan = discSnap.scanEligible && !discSnap.scanning && !discSnap.readyForRescue;
        scanBtn.hidden = !showScan;
      } else {
        scanBtn.hidden = true;
      }
    }
    return true;
  }

  function showTravelProgress(travelSnapshot) {
    var els = resolveTravelProgressElements();
    if (els === null) {
      return false;
    }
    return syncTravelProgress(travelSnapshot);
  }

  function startTravelRuntime() {
    if (!Travel) {
      return;
    }
    if (RenderRuntime && RenderRuntime.isReady() && TravelScene) {
      try {
        TravelScene.prepare();
        TravelScene.activate();
      } catch (error) {
        if (RenderRuntime) {
          RenderRuntime.setLegacyBridgeVisible(true);
        }
      }
    }
    Travel.start();
    startTerrainRuntime();

    var progression = Missions ? Missions.getSnapshot() : null;
    var selectedMissionId = progression ? progression.selectedMissionId : null;
    if (selectedMissionId === "sea-turtle" && SeaTurtleDiscovery) {
      SeaTurtleDiscovery.start();
    } else if (SeaTurtleDiscovery) {
      SeaTurtleDiscovery.stop();
    }

    hideTravelProgress();
    showTravelProgress(Travel.getSnapshot());
    showTravelChrome();
    travelRunIdCounter += 1;
    var runId = travelRunIdCounter;
    activeTravelRunId = runId;
    travelLastTimestamp = null;
    travelLastY = null;
    if (travelFrameId !== null && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(travelFrameId);
    }
    travelFrameId = null;

    var inputCanvas = host.resolveVisibleInputCanvas();
    travelCanvas = inputCanvas;
    bindTravelPointerInput(inputCanvas);
    bindTravelScanButton();

    if (typeof window.requestAnimationFrame === "function") {
      travelFrameId = window.requestAnimationFrame(function (timestamp) {
        travelAnimationFrame(runId, timestamp);
      });
    }

    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-travel-runtime", "active");
      root.setAttribute("data-travel-input", "enabled");
    }
  }

  function travelAnimationFrame(runId, timestamp) {
    if (runId !== activeTravelRunId) {
      return;
    }
    travelFrameId = null;
    if (host.getApp().isPauseActive()) {
      return;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.TRAVEL) {
      return;
    }
    var travel = Travel.getSnapshot();
    if (!travel.active) {
      return;
    }
    if (travelLastTimestamp !== null) {
      var deltaMs = timestamp - travelLastTimestamp;
      if (deltaMs > 0) {
        var terrainMultiplier = 1;
        if (Terrain && Terrain.getSnapshot().active) {
          var terrainStepTravelSnapshot = Travel.getSnapshot();
          Terrain.step(deltaMs, terrainStepTravelSnapshot);
          var terrainFrameSnapshot = Terrain.getSnapshot();
          terrainMultiplier = terrainFrameSnapshot.forwardSpeedMultiplier;
        }

        var discoveryMultiplier = 1;
        var missionSnapshot = Missions ? Missions.getSnapshot() : null;
        if (missionSnapshot && missionSnapshot.selectedMissionId === "sea-turtle" && SeaTurtleDiscovery && SeaTurtleDiscovery.getSnapshot().active) {
          var currentTravelSnap = Travel.getSnapshot();
          var currentTravelY = currentTravelSnap.y;
          var derivedVy = 0;
          if (travelLastY !== null && deltaMs > 0 && deltaMs <= 100) {
            derivedVy = ((currentTravelSnap.y - travelLastY) / (deltaMs / 1000));
          }
          travelLastY = currentTravelY;
          var terrainSnap = Terrain && Terrain.getSnapshot() ? Terrain.getSnapshot() : null;
          var motionContext = {
            verticalVelocity: derivedVy,
            isColliding: terrainSnap ? terrainSnap.collisionActive : false
          };
          SeaTurtleDiscovery.step(deltaMs, currentTravelSnap, terrainSnap, motionContext);
          discoveryMultiplier = SeaTurtleDiscovery.getSnapshot().forwardSpeedMultiplier;
        }

        Travel.step(deltaMs, terrainMultiplier * discoveryMultiplier);
      }
    }
    travelLastTimestamp = timestamp;
    syncTravelProgress(Travel.getSnapshot());
    // The rescue handoff is owned by the installed rescue-site controller when
    // one is present. Calling the public `App.handoffTravelArrival()` keeps a
    // single owner of the rescue-site flow instead of running a second, subtly
    // different copy of the arrival rules from this loop.
    if (host.getApp().handoffTravelArrival()) {
      return;
    }
    if (TravelScene && TravelScene.isMounted()) {
      var travelSnap = Travel.getSnapshot();
      var terrainSnap = Terrain && Terrain.getSnapshot() ? Terrain.getSnapshot() : null;
      TravelScene.sync(travelSnap, terrainSnap);
    }
    if (typeof window.requestAnimationFrame === "function") {
      travelFrameId = window.requestAnimationFrame(function (nextTimestamp) {
        travelAnimationFrame(runId, nextTimestamp);
      });
    }
  }

  function bindTravelPointerInput(canvas) {
    if (travelInputBound) {
      return;
    }
    if (!canvas) {
      return;
    }
    if (typeof canvas.addEventListener !== "function") {
      return;
    }
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    travelInputBound = true;
  }

  function acceptPointerEvent(event) {
    if (!event || typeof event !== "object") {
      return false;
    }
    if (host.getApp().isPauseActive()) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.TRAVEL) {
      return false;
    }
    var travel = Travel.getSnapshot();
    if (!travel.active) {
      return false;
    }
    if (event.isPrimary === false) {
      return false;
    }
    if (typeof event.button === "number" && event.button !== 0) {
      return false;
    }
    return true;
  }

  function mapClientYToStage(event) {
    return PointerInput.mapTravelStageY(event, travelCanvas);
  }

  function resetPointerGesture() {
    pointerActive = false;
    pointerId = null;
    pointerStartClientY = null;
    pointerStartStageY = null;
    pointerDragging = false;
  }

  function onPointerDown(event) {
    if (!acceptPointerEvent(event)) {
      return;
    }
    if (pointerActive) {
      return;
    }
    var stageY = mapClientYToStage(event);
    if (stageY === null) {
      return;
    }
    pointerActive = true;
    pointerId = event.pointerId;
    pointerStartClientY = event.clientY;
    pointerStartStageY = stageY;
    pointerDragging = false;
    if (travelCanvas && typeof travelCanvas.setPointerCapture === "function") {
      travelCanvas.setPointerCapture(event.pointerId);
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
  }

  function onPointerMove(event) {
    if (!acceptPointerEvent(event)) {
      return;
    }
    if (!pointerActive) {
      return;
    }
    if (event.pointerId !== pointerId) {
      return;
    }
    var stageY = mapClientYToStage(event);
    if (stageY === null) {
      return;
    }
    if (!pointerDragging) {
      if (Math.abs(event.clientY - pointerStartClientY) < 8) {
        return;
      }
      pointerDragging = true;
      Travel.beginDrag(pointerId, pointerStartStageY);
      Travel.moveDrag(pointerId, stageY);
    } else {
      Travel.moveDrag(pointerId, stageY);
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
  }

  function onPointerUp(event) {
    if (!acceptPointerEvent(event)) {
      return;
    }
    if (!pointerActive) {
      return;
    }
    if (event.pointerId !== pointerId) {
      return;
    }
    var stageY = mapClientYToStage(event);
    if (pointerDragging) {
      if (stageY !== null) {
        Travel.moveDrag(pointerId, stageY);
      }
      Travel.endDrag(pointerId);
    } else if (stageY !== null) {
      Travel.tapTo(stageY);
    }
    resetPointerGesture();
    if (travelCanvas && typeof travelCanvas.releasePointerCapture === "function") {
      travelCanvas.releasePointerCapture(event.pointerId);
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
  }

  function onPointerCancel(event) {
    if (!pointerActive) {
      return;
    }
    if (event.pointerId !== pointerId) {
      return;
    }
    if (pointerDragging) {
      Travel.endDrag(pointerId);
    }
    resetPointerGesture();
  }

  function setTravelHelpVisible(visible) {
    var help = document.getElementById("ocean-rescue-travel-help");
    if (!help) {
      return false;
    }
    help.hidden = visible !== true;
    return true;
  }

  function hideTravelChrome() {
    setTravelHelpVisible(false);
    hideTravelProgress();
    var scan = document.getElementById("ocean-rescue-travel-scan");
    if (scan) {
      scan.hidden = true;
    }
    return true;
  }

  function showTravelChrome() {
    setTravelHelpVisible(true);
    return true;
  }

  function shutdownActivePointer() {
    if (pointerActive && pointerDragging && pointerId !== null && Travel) {
      Travel.endDrag(pointerId);
    }
    if (
      pointerId !== null &&
      travelCanvas &&
      typeof travelCanvas.releasePointerCapture === "function"
    ) {
      travelCanvas.releasePointerCapture(pointerId);
    }
    resetPointerGesture();
  }

  function startTravelResume() {
    if (!Travel) {
      return;
    }
    travelLastTimestamp = null;
    if (travelFrameId !== null && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(travelFrameId);
    }
    travelFrameId = null;
    var runId = activeTravelRunId;
    if (runId === null) {
      return;
    }
    if (typeof window.requestAnimationFrame === "function") {
      travelFrameId = window.requestAnimationFrame(function (timestamp) {
        travelAnimationFrame(runId, timestamp);
      });
    }
  }

  function pauseTravelRuntime() {
    var changed = activeTravelRunId !== null;
    if (
      travelFrameId !== null &&
      typeof window.cancelAnimationFrame === "function"
    ) {
      window.cancelAnimationFrame(travelFrameId);
    }
    travelFrameId = null;
    shutdownActivePointer();
    return changed;
  }

  function resumeTravelRuntime() {
    if (!Travel || activeTravelRunId === null || !Travel.getSnapshot().active) {
      return false;
    }
    startTravelResume();
    return true;
  }

  function stopTravelRuntime() {
    var changed = activeTravelRunId !== null ||
      (Travel && Travel.getSnapshot().active);
    activeTravelRunId = null;
    if (
      travelFrameId !== null &&
      typeof window.cancelAnimationFrame === "function"
    ) {
      window.cancelAnimationFrame(travelFrameId);
    }
    travelFrameId = null;
    travelLastTimestamp = null;
    shutdownActivePointer();
    if (Travel && Travel.getSnapshot().active) {
      Travel.stop();
    }
    if (Terrain && Terrain.getSnapshot().active) {
      Terrain.stop();
    }
    if (TravelScene && TravelScene.isMounted()) {
      TravelScene.exit();
    }
    hideTravelProgress();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-travel-runtime", "stopped");
      root.setAttribute("data-travel-input", "disabled");
    }
    return changed ? true : false;
  }

  root.TravelRuntime = {
    init: init,
    startTravelRuntime: startTravelRuntime,
    pauseTravelRuntime: pauseTravelRuntime,
    resumeTravelRuntime: resumeTravelRuntime,
    stopTravelRuntime: stopTravelRuntime,
    hideTravelProgress: hideTravelProgress,
    hideTravelChrome: hideTravelChrome,
    showTravelChrome: showTravelChrome,
    computeTravelProgress: computeTravelProgress
  };
})();
