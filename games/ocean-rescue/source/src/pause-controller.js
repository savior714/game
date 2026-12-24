(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var Audio = root.Audio;
  var RenderRuntime = root.RenderRuntime || null;
  var SeaTurtleScene = root.SeaTurtleScene || null;
  var CrabScene = root.CrabScene || null;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var pauseActive = false;
  var pauseResumeSequenceId = 0;
  var pauseCountdownTimerId = null;
  var pauseRemainingByOwner = {};
  var pauseSavedTimestamps = {};

  var pauseableTimerIds = {
    launch: null,
    "goal-banner": null,
    "site-transition": null,
    tutorial: null,
    "sea-turtle-feedback": null,
    "crab-feedback": null,
    "young-whale-feedback": null,
    "mission-success": null
  };

  var pauseableCallbacks = {};

  var pauseableDurations = {};

  function registerPauseableTimer(owner, timerId) {
    pauseableTimerIds[owner] = timerId;
  }

  function unregisterPauseableTimer(owner) {
    pauseableTimerIds[owner] = null;
  }

  function nowMs() {
    if (
      typeof window !== "undefined" &&
      window.performance &&
      typeof window.performance.now === "function"
    ) {
      return window.performance.now();
    }
    if (typeof Date !== "undefined" && typeof Date.now === "function") {
      return Date.now();
    }
    return 0;
  }

  function freezeAllPauseTimers() {
    var owners = Object.keys(pauseableTimerIds);
    for (var i = 0; i < owners.length; i += 1) {
      var owner = owners[i];
      var timerId = pauseableTimerIds[owner];
      if (timerId === null) {
        continue;
      }
      if (typeof window.clearTimeout === "function") {
        window.clearTimeout(timerId);
      }
      pauseableTimerIds[owner] = null;
      var elapsed = nowMs() - (pauseSavedTimestamps[owner] || nowMs());
      var duration = pauseableDurations[owner] || 0;
      var remaining = Math.max(0, duration - elapsed);
      pauseRemainingByOwner[owner] = remaining;
    }
  }

  function rearmAllPauseTimers() {
    var owners = Object.keys(pauseRemainingByOwner);
    for (var i = 0; i < owners.length; i += 1) {
      var owner = owners[i];
      var remaining = pauseRemainingByOwner[owner];
      if (typeof remaining !== "number" || remaining <= 0) {
        continue;
      }
      var fn = pauseableCallbacks[owner];
      if (typeof fn !== "function") {
        continue;
      }
      pauseSavedTimestamps[owner] = nowMs();
      pauseableDurations[owner] = remaining;
      var id = window.setTimeout(function (capturedFn, capturedOwner) {
        return function () {
          pauseableTimerIds[capturedOwner] = null;
          pauseableCallbacks[capturedOwner] = null;
          capturedFn();
        };
      }(fn, owner), remaining);
      registerPauseableTimer(owner, id);
    }
    pauseRemainingByOwner = {};
    pauseableCallbacks = {};
  }

  function scheduleWithRegistry(owner, durationMs, fn) {
    if (typeof window.setTimeout !== "function") {
      return null;
    }
    pauseSavedTimestamps[owner] = nowMs();
    pauseableDurations[owner] = durationMs;
    pauseableCallbacks[owner] = fn;
    var id = window.setTimeout(function () {
      pauseableTimerIds[owner] = null;
      pauseableCallbacks[owner] = null;
      fn();
    }, durationMs);
    registerPauseableTimer(owner, id);
    return id;
  }

  function cancelPauseableTimer(owner) {
    var timerId = pauseableTimerIds[owner];
    if (timerId !== null && typeof window.clearTimeout === "function") {
      window.clearTimeout(timerId);
    }
    unregisterPauseableTimer(owner);
  }

  function isPauseActive() {
    return pauseActive;
  }

  function isPauseablePhase(phase) {
    return (
      phase === State.Phases.LAUNCH ||
      phase === State.Phases.TRAVEL ||
      phase === State.Phases.RESCUE_SITE_TRANSITION ||
      phase === State.Phases.RESCUE_TUTORIAL ||
      phase === State.Phases.RESCUE_ACTIVE ||
      phase === State.Phases.RESCUE_SUCCESS
    );
  }

  function syncPauseButton() {
    var btn = document.getElementById("ocean-rescue-pause-button");
    if (!btn) {
      return;
    }
    var snapshot = State.getSnapshot();
    if (host.getApp().isPauseActive()) {
      btn.hidden = true;
      return;
    }
    btn.hidden = !isPauseablePhase(snapshot.phase);
  }

  function setPauseRootMarkers(active) {
    var root = document.getElementById("ocean-rescue-root");
    if (!root) {
      return;
    }
    root.setAttribute("data-pause-active", active ? "true" : "false");
  }

  function cancelPausePointerInteractions() {
    var app = host.getApp();
    if (typeof app.cancelSeaTurtlePointerForPause === "function") {
      app.cancelSeaTurtlePointerForPause();
    } else {
      host.cancelForPause();
    }
    host.shutdownCrabPointer();
    host.shutdownYoungWhalePointer();
    if (app && typeof app.pauseTravelRuntime === "function") {
      app.pauseTravelRuntime();
    }
  }

  function enterPause() {
    if (isPauseActive()) {
      return;
    }
    var snapshot = State.getSnapshot();
    if (!isPauseablePhase(snapshot.phase)) {
      return;
    }
    pauseActive = true;
    if (RenderRuntime && RenderRuntime.isReady()) {
      RenderRuntime.pause();
    }
    if (SeaTurtleScene && SeaTurtleScene.isMounted()) {
      SeaTurtleScene.pause();
    }
    if (CrabScene && CrabScene.isMounted()) {
      CrabScene.pause();
    }
    freezeAllPauseTimers();
    cancelPausePointerInteractions();
    host.clearCrabHoldTimer();
    if (Audio && typeof Audio.pauseSpeech === "function") {
      Audio.pauseSpeech();
    }
    setPauseRootMarkers(true);
    var overlay = document.getElementById("ocean-rescue-pause-overlay");
    var countdown = document.getElementById("ocean-rescue-pause-countdown");
    var resumeBtn = document.getElementById("ocean-rescue-pause-resume");
    if (overlay) {
      overlay.hidden = false;
    }
    if (countdown) {
      countdown.hidden = true;
      countdown.textContent = "";
    }
    if (resumeBtn) {
      resumeBtn.hidden = false;
      resumeBtn.disabled = false;
    }
    if (Audio && typeof Audio.getSettings === "function") {
      var audioSettings = Audio.getSettings();
      var soundSlider = document.getElementById("ocean-rescue-volume-sound");
      var soundVal = document.getElementById("ocean-rescue-volume-sound-val");
      var voiceSlider = document.getElementById("ocean-rescue-volume-voice");
      var voiceVal = document.getElementById("ocean-rescue-volume-voice-val");
      if (soundSlider) {
        soundSlider.value = String(audioSettings.sound);
      }
      if (soundVal) {
        soundVal.textContent = String(audioSettings.sound);
      }
      if (voiceSlider) {
        voiceSlider.value = String(audioSettings.voice);
      }
      if (voiceVal) {
        voiceVal.textContent = String(audioSettings.voice);
      }
    }
    syncPauseButton();
  }

  function exitPauseToMenu() {
    if (!pauseActive) {
      return;
    }
    pauseActive = false;
    if (Audio && typeof Audio.cancelSpeech === "function") {
      Audio.cancelSpeech();
    }
    cancelPausePointerInteractions();
    if (RenderRuntime && RenderRuntime.isReady()) {
      RenderRuntime.resume();
    }
    if (SeaTurtleScene && SeaTurtleScene.isMounted()) {
      SeaTurtleScene.exit();
    }
    if (
      pauseCountdownTimerId !== null &&
      typeof window.clearTimeout === "function"
    ) {
      window.clearTimeout(pauseCountdownTimerId);
    }
    pauseCountdownTimerId = null;
    pauseRemainingByOwner = {};
    pauseSavedTimestamps = {};
    pauseableDurations = {};
    var overlay = document.getElementById("ocean-rescue-pause-overlay");
    if (overlay) {
      overlay.hidden = true;
    }
    setPauseRootMarkers(false);
    syncPauseButton();
    var snapshot = State.getSnapshot();
    if (snapshot.phase === State.Phases.TRAVEL) {
      host.stopTravelRuntime();
    } else if (
      snapshot.phase === State.Phases.RESCUE_SITE_TRANSITION ||
      snapshot.phase === State.Phases.RESCUE_TUTORIAL
    ) {
      host.cancelRescueSiteRuntime();
    } else if (snapshot.phase === State.Phases.RESCUE_SUCCESS) {
      host.cancelMissionSuccessPresentationForMenu();
      host.clearActiveRescueSequence();
      host.shutdownRescueInteractionState();
    } else if (snapshot.phase === State.Phases.RESCUE_ACTIVE) {
      host.clearActiveRescueSequence();
      host.shutdownRescueInteractionState();
    } else if (snapshot.phase === State.Phases.LAUNCH) {
      host.cancelLaunchRuntime();
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.removeAttribute("data-travel-runtime");
      root.removeAttribute("data-travel-input");
      root.removeAttribute("data-rescue-sequence");
      root.removeAttribute("data-rescue-phase");
      root.removeAttribute("data-rescue-input");
      root.removeAttribute("data-rescue-scene-failure");
      root.removeAttribute("data-sea-turtle-scene-failure");
      root.removeAttribute("data-crab-scene-failure");
      root.removeAttribute("data-rescue-mission-id");
      root.removeAttribute("data-rescue-gup-id");
      root.removeAttribute("data-sea-turtle-active");
      root.removeAttribute("data-crab-active");
      root.removeAttribute("data-young-whale-active");
    }
    var stage = document.getElementById("ocean-rescue-stage");
    if (stage) {
      stage.hidden = true;
    }
    var launchSection = document.getElementById("ocean-rescue-launch");
    if (launchSection) {
      launchSection.hidden = true;
      host.setLaunchActiveClass(launchSection, false);
    }
    var rescueOverlay = document.getElementById("ocean-rescue-rescue-overlay");
    if (rescueOverlay) {
      rescueOverlay.hidden = true;
    }
    var missionSuccess = document.getElementById("ocean-rescue-mission-success");
    if (missionSuccess) {
      missionSuccess.hidden = true;
    }
    var goalBanner = document.getElementById("ocean-rescue-goal-banner");
    host.clearGoalBanner(goalBanner);
    var gupSection = document.getElementById("ocean-rescue-gup-select");
    if (gupSection) {
      gupSection.hidden = true;
    }
    host.hideTravelProgress();
    State.forcePhase(State.Phases.MISSION_SELECT);
    host.renderMissionSelect();
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "Choose a mission";
    }
  }

  function enterResumeCountdown() {
    if (!pauseActive) {
      return;
    }
    var resumeBtn = document.getElementById("ocean-rescue-pause-resume");
    var countdown = document.getElementById("ocean-rescue-pause-countdown");
    var menuBtn = document.getElementById("ocean-rescue-pause-menu-button");
    if (resumeBtn) {
      resumeBtn.disabled = true;
    }
    if (menuBtn) {
      menuBtn.disabled = true;
    }
    if (countdown) {
      countdown.hidden = false;
    }
    pauseResumeSequenceId += 1;
    var seq = pauseResumeSequenceId;
    runCountdownTick(seq, 3);
  }

  function runCountdownTick(seq, n) {
    if (seq !== pauseResumeSequenceId) {
      return;
    }
    if (!pauseActive) {
      return;
    }
    var countdown = document.getElementById("ocean-rescue-pause-countdown");
    if (n > 0) {
      if (countdown) {
        countdown.textContent = String(n);
      }
      pauseCountdownTimerId = window.setTimeout(function () {
        runCountdownTick(seq, n - 1);
      }, 1000);
    } else {
      if (countdown) {
        countdown.textContent = "Go!";
      }
      pauseCountdownTimerId = window.setTimeout(function () {
        completeResume(seq);
      }, 700);
    }
  }

  function completeResume(seq) {
    if (seq !== pauseResumeSequenceId) {
      return;
    }
    pauseCountdownTimerId = null;
    if (!pauseActive) {
      return;
    }
    pauseActive = false;
    if (RenderRuntime && RenderRuntime.isReady()) {
      RenderRuntime.resume();
    }
    if (SeaTurtleScene && SeaTurtleScene.isMounted()) {
      SeaTurtleScene.resume();
    }
    if (CrabScene && CrabScene.isMounted()) {
      CrabScene.resume();
    }
    var overlay = document.getElementById("ocean-rescue-pause-overlay");
    if (overlay) {
      overlay.hidden = true;
    }
    setPauseRootMarkers(false);
    if (Audio && typeof Audio.resumeSpeech === "function") {
      Audio.resumeSpeech();
    }
    rearmAllPauseTimers();
    syncPauseButton();
    var snapshot = State.getSnapshot();
    if (snapshot.phase === State.Phases.TRAVEL) {
      host.resumeTravelRuntime();
    }
  }

  function onPauseButtonClick() {
    enterPause();
  }

  function onPauseResumeClick() {
    enterResumeCountdown();
  }

  function onPauseMenuClick() {
    exitPauseToMenu();
  }

  root.PauseController = {
    init: init,
    isPauseActive: isPauseActive,
    scheduleWithRegistry: scheduleWithRegistry,
    unregisterPauseableTimer: unregisterPauseableTimer,
    cancelPauseableTimer: cancelPauseableTimer,
    freezeAllPauseTimers: freezeAllPauseTimers,
    rearmAllPauseTimers: rearmAllPauseTimers,
    syncPauseButton: syncPauseButton,
    enterPause: enterPause,
    exitPauseToMenu: exitPauseToMenu,
    enterResumeCountdown: enterResumeCountdown,
    completeResume: completeResume,
    setPauseRootMarkers: setPauseRootMarkers,
    cancelPausePointerInteractions: cancelPausePointerInteractions,
    onPauseButtonClick: onPauseButtonClick,
    onPauseResumeClick: onPauseResumeClick,
    onPauseMenuClick: onPauseMenuClick
  };
})();
