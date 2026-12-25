(function () {
  var State = window.OceanRescue.State;
  var RenderRuntime = window.OceanRescue.RenderRuntime || null;
  var PointerInput = window.OceanRescue.PointerInput;
  var Profile = window.OceanRescue.Profile || null;
  var Missions = window.OceanRescue.Missions;
  var Gups = window.OceanRescue.Gups;
  var Launch = window.OceanRescue.Launch;
  var Travel = window.OceanRescue.Travel || null;
  var SeaTurtleDiscovery = window.OceanRescue.SeaTurtleDiscovery || null;
  var Terrain = window.OceanRescue.Terrain || null;
  var Rescue = window.OceanRescue.Rescue || null;
  var SeaTurtle = window.OceanRescue.SeaTurtle || null;
  var SeaTurtleScene = window.OceanRescue.SeaTurtleScene || null;
  var Crab = window.OceanRescue.Crab || null;
  var YoungWhale = window.OceanRescue.YoungWhale || null;
  var TravelScene = window.OceanRescue.TravelScene || null;
  var CrabScene = window.OceanRescue.CrabScene || null;
  var MissionSuccess = window.OceanRescue.MissionSuccess || null;
  var PlayAllowance = window.OceanRescue.PlayAllowance || null;
  var Audio = window.OceanRescue.Audio;
  var MissionFlow = window.OceanRescue.MissionFlow || null;
  var PauseController = window.OceanRescue.PauseController;
  var syncPauseButton = PauseController.syncPauseButton;
  var scheduleWithRegistry = PauseController.scheduleWithRegistry;
  var unregisterPauseableTimer = PauseController.unregisterPauseableTimer;
  var cancelPauseableTimer = PauseController.cancelPauseableTimer;
  var TravelRuntime = window.OceanRescue.TravelRuntime;
  var startTravelRuntime = TravelRuntime.startTravelRuntime;
  var pauseTravelRuntime = TravelRuntime.pauseTravelRuntime;
  var resumeTravelRuntime = TravelRuntime.resumeTravelRuntime;
  var stopTravelRuntime = TravelRuntime.stopTravelRuntime;
  var hideTravelProgress = TravelRuntime.hideTravelProgress;
  var hideTravelChrome = TravelRuntime.hideTravelChrome;
  var showTravelChrome = TravelRuntime.showTravelChrome;
  var computeTravelProgress = TravelRuntime.computeTravelProgress;
  var RescueRuntime = window.OceanRescue.RescueRuntime;
  var scheduleSiteTransitionCompletion = RescueRuntime.scheduleSiteTransitionCompletion;
  var renderRescueSiteFrame = RescueRuntime.renderRescueSiteFrame;
  var onRescueStagePointerDown = RescueRuntime.onRescueStagePointerDown;
  var skipTutorial = RescueRuntime.skipTutorial;
  var cancelRescueSiteRuntime = RescueRuntime.cancelRescueSiteRuntime;
  var startRescueInteraction = RescueRuntime.startRescueInteraction;
  var bindRescuePointerInput = RescueRuntime.bindRescuePointerInput;
  var hideAssistHand = RescueRuntime.hideAssistHand;
  var updateAssistVisuals = RescueRuntime.updateAssistVisuals;
  var shutdownRescueInteractionState = RescueRuntime.shutdownRescueInteractionState;
  var routeRescueFeedback = RescueRuntime.routeRescueFeedback;
  var backToMissionSelect = MissionFlow && MissionFlow.backToMissionSelect;
  var cancelLaunchRuntime = MissionFlow && MissionFlow.cancelLaunchRuntime;
  var clearGoalBanner = MissionFlow && MissionFlow.clearGoalBanner;
  var gupById = MissionFlow && MissionFlow.gupById;
  var launchSelectedGup = MissionFlow && MissionFlow.launchSelectedGup;
  var missionById = MissionFlow && MissionFlow.missionById;
  var missionTitleById = MissionFlow && MissionFlow.missionTitleById;
  var renderGupSelect = MissionFlow && MissionFlow.renderGupSelect;
  var renderMissionSelect = MissionFlow && MissionFlow.renderMissionSelect;
  var resolveContinueFocusMissionId = MissionFlow && MissionFlow.resolveContinueFocusMissionId;
  var resolveLaunchElements = MissionFlow && MissionFlow.resolveLaunchElements;
  var selectGup = MissionFlow && MissionFlow.selectGup;
  var selectMission = MissionFlow && MissionFlow.selectMission;
  var setLaunchActiveClass = MissionFlow && MissionFlow.setLaunchActiveClass;
  var skipLaunch = MissionFlow && MissionFlow.skipLaunch;
  var startLaunchPresentation = MissionFlow && MissionFlow.startLaunchPresentation;

  if (MissionFlow) {
    MissionFlow.init({
      schedulePauseableTimer: scheduleWithRegistry,
      unregisterPauseableTimer: unregisterPauseableTimer,
      startTravelRuntime: startTravelRuntime,
      syncPauseButton: syncPauseButton
    });
  }

  var SeaTurtleInteraction = window.OceanRescue.SeaTurtleInteraction || null;
  var isSeaTurtlePointerOwned = SeaTurtleInteraction && SeaTurtleInteraction.isSeaTurtlePointerOwned;
  var releaseSeaTurtlePointerCapture = SeaTurtleInteraction && SeaTurtleInteraction.releaseSeaTurtlePointerCapture;
  var handleSeaTurtlePointerDown = SeaTurtleInteraction && SeaTurtleInteraction.handleSeaTurtlePointerDown;
  var startSeaTurtleInteraction = SeaTurtleInteraction && SeaTurtleInteraction.startSeaTurtleInteraction;
  var routeSeaTurtleFeedback = SeaTurtleInteraction && SeaTurtleInteraction.routeSeaTurtleFeedback;
  var updateSeaTurtleRootMarkers = SeaTurtleInteraction && SeaTurtleInteraction.updateSeaTurtleRootMarkers;
  var syncSeaTurtleScene = SeaTurtleInteraction && SeaTurtleInteraction.syncSeaTurtleScene;
  var markSeaTurtleSceneFailure = SeaTurtleInteraction && SeaTurtleInteraction.markSeaTurtleSceneFailure;
  var beginSeaTurtleFailureFeedback = SeaTurtleInteraction && SeaTurtleInteraction.beginSeaTurtleFailureFeedback;
  var beginSeaTurtleSuccessFeedback = SeaTurtleInteraction && SeaTurtleInteraction.beginSeaTurtleSuccessFeedback;
  var applySeaTurtleFeedbackVisuals = SeaTurtleInteraction && SeaTurtleInteraction.applySeaTurtleFeedbackVisuals;
  var onSeaTurtleFeedbackComplete = SeaTurtleInteraction && SeaTurtleInteraction.onSeaTurtleFeedbackComplete;
  var onSeaTurtleInteractionComplete = SeaTurtleInteraction && SeaTurtleInteraction.onSeaTurtleInteractionComplete;
  var ropeById = SeaTurtleInteraction && SeaTurtleInteraction.ropeById;
  var isPointerTracked = SeaTurtleInteraction && SeaTurtleInteraction.isPointerTracked;
  var releasePointer = SeaTurtleInteraction && SeaTurtleInteraction.releasePointer;
  var shutdownPointer = SeaTurtleInteraction && SeaTurtleInteraction.shutdownPointer;
  var clearRenderMarker = SeaTurtleInteraction && SeaTurtleInteraction.clearRenderMarker;
  var cancelForPause = SeaTurtleInteraction && SeaTurtleInteraction.cancelForPause;

  var CrabInteraction = window.OceanRescue.CrabInteraction || null;
  var clearCrabFeedbackTimer = CrabInteraction && CrabInteraction.clearCrabFeedbackTimer;
  var clearCrabHoldTimer = CrabInteraction && CrabInteraction.clearCrabHoldTimer;
  var crabRockById = CrabInteraction && CrabInteraction.crabRockById;
  var handleCrabPointerDown = CrabInteraction && CrabInteraction.handleCrabPointerDown;
  var markCrabSceneFailure = CrabInteraction && CrabInteraction.markCrabSceneFailure;
  var releaseCrabPointerCapture = CrabInteraction && CrabInteraction.releaseCrabPointerCapture;
  var routeCrabFeedback = CrabInteraction && CrabInteraction.routeCrabFeedback;
  var startCrabInteraction = CrabInteraction && CrabInteraction.startCrabInteraction;
  var syncCrabScene = CrabInteraction && CrabInteraction.syncCrabScene;
  var updateCrabRootMarkers = CrabInteraction && CrabInteraction.updateCrabRootMarkers;
  var isCrabPointerTracked = CrabInteraction && CrabInteraction.isPointerTracked;
  var hasCrabPointer = CrabInteraction && CrabInteraction.hasPointer;
  var releaseCrabPointer = CrabInteraction && CrabInteraction.releasePointer;
  var shutdownCrabPointer = CrabInteraction && CrabInteraction.shutdownPointer;

  var YoungWhaleInteraction = window.OceanRescue.YoungWhaleInteraction || null;
  var startYoungWhaleInteraction = YoungWhaleInteraction && YoungWhaleInteraction.startYoungWhaleInteraction;
  var handleYoungWhalePointerDown = YoungWhaleInteraction && YoungWhaleInteraction.handleYoungWhalePointerDown;
  var routeYoungWhaleFeedback = YoungWhaleInteraction && YoungWhaleInteraction.routeYoungWhaleFeedback;
  var clearYoungWhaleFeedbackTimer = YoungWhaleInteraction && YoungWhaleInteraction.clearYoungWhaleFeedbackTimer;
  var youngWhaleDebrisById = YoungWhaleInteraction && YoungWhaleInteraction.youngWhaleDebrisById;
  var updateYoungWhaleRootMarkers = YoungWhaleInteraction && YoungWhaleInteraction.updateYoungWhaleRootMarkers;
  var isYoungWhalePointerTracked = YoungWhaleInteraction && YoungWhaleInteraction.isPointerTracked;
  var hasYoungWhalePointer = YoungWhaleInteraction && YoungWhaleInteraction.hasPointer;
  var releaseYoungWhalePointer = YoungWhaleInteraction && YoungWhaleInteraction.releasePointer;
  var shutdownYoungWhalePointer = YoungWhaleInteraction && YoungWhaleInteraction.shutdownPointer;

  var MissionSuccessPresentation = window.OceanRescue.MissionSuccessPresentation || null;
  var startMissionSuccessPresentation = MissionSuccessPresentation && MissionSuccessPresentation.startMissionSuccessPresentation;
  var cancelMissionSuccessPresentationForMenu = MissionSuccessPresentation && MissionSuccessPresentation.cancelMissionSuccessPresentationForMenu;
  var bindMissionCompleteActions = MissionSuccessPresentation && MissionSuccessPresentation.bindMissionCompleteActions;
  var Drawing = window.OceanRescue.Drawing || null;
  var renderSeaTurtleFrame = Drawing && Drawing.renderSeaTurtleFrame;
  var renderLegacySeaTurtleFrame = Drawing && Drawing.renderLegacySeaTurtleFrame;
  var renderCrabFrame = Drawing && Drawing.renderCrabFrame;
  var renderYoungWhaleFrame = Drawing && Drawing.renderYoungWhaleFrame;
  var drawRescueSiteBackground = Drawing && Drawing.drawRescueSiteBackground;

  if (Drawing) {
    Drawing.init({
      resolvePaintCanvas: resolvePaintCanvas,
      resolvePaintContext: resolvePaintContext,
      presentPaintFrame: presentPaintFrame,
      syncSeaTurtleScene: syncSeaTurtleScene,
      youngWhaleDebrisById: youngWhaleDebrisById,
      crabRockById: crabRockById,
      ropeById: ropeById,
      gupById: gupById,
      getActiveRescueSequence: function () { return activeRescueSequence; },
      getTerrainPalettes: function () { return terrainPalettes; }
    });
  }

  if (SeaTurtleInteraction) {
    SeaTurtleInteraction.init({
      getActiveRescueSequence: function () { return activeRescueSequence; },
      getApp: function () { return App; },
      schedulePauseableTimer: scheduleWithRegistry,
      unregisterPauseableTimer: unregisterPauseableTimer,
      syncPauseButton: syncPauseButton,
      hideAssistHand: hideAssistHand,
      updateAssistVisuals: updateAssistVisuals,
      resolveVisibleInputCanvas: resolveVisibleInputCanvas,
      resolvePaintContext: resolvePaintContext,
      bindRescuePointerInput: bindRescuePointerInput,
      routeRescueFeedback: routeRescueFeedback,
      hideRescueSpeech: hideRescueSpeech,
      startMissionSuccessPresentation: startMissionSuccessPresentation,
      renderSeaTurtleFrame: renderSeaTurtleFrame
    });
  }

  if (CrabInteraction) {
    CrabInteraction.init({
      getActiveRescueSequence: function () { return activeRescueSequence; },
      getApp: function () { return App; },
      schedulePauseableTimer: scheduleWithRegistry,
      unregisterPauseableTimer: unregisterPauseableTimer,
      syncPauseButton: syncPauseButton,
      hideAssistHand: hideAssistHand,
      updateAssistVisuals: updateAssistVisuals,
      bindRescuePointerInput: bindRescuePointerInput,
      hideRescueSpeech: hideRescueSpeech,
      startMissionSuccessPresentation: startMissionSuccessPresentation,
      renderCrabFrame: renderCrabFrame
    });
  }

  if (YoungWhaleInteraction) {
    YoungWhaleInteraction.init({
      getActiveRescueSequence: function () { return activeRescueSequence; },
      schedulePauseableTimer: scheduleWithRegistry,
      unregisterPauseableTimer: unregisterPauseableTimer,
      syncPauseButton: syncPauseButton,
      hideAssistHand: hideAssistHand,
      updateAssistVisuals: updateAssistVisuals,
      resolveVisibleInputCanvas: resolveVisibleInputCanvas,
      resolvePaintContext: resolvePaintContext,
      bindRescuePointerInput: bindRescuePointerInput,
      hideRescueSpeech: hideRescueSpeech,
      startMissionSuccessPresentation: startMissionSuccessPresentation,
      renderYoungWhaleFrame: renderYoungWhaleFrame
    });
  }

  if (MissionSuccessPresentation) {
    MissionSuccessPresentation.init({
      schedulePauseableTimer: scheduleWithRegistry,
      unregisterPauseableTimer: unregisterPauseableTimer,
      shutdownRescueInteractionState: shutdownRescueInteractionState,
      clearActiveRescueSequence: function () { activeRescueSequence = null; },
      renderMissionSelect: renderMissionSelect,
      resolveContinueFocusMissionId: resolveContinueFocusMissionId,
      missionById: missionById,
      missionTitleById: missionTitleById,
      gupById: gupById,
      resolveLaunchElements: resolveLaunchElements,
      startLaunchPresentation: startLaunchPresentation
    });
  }

  PauseController.init({
    getApp: function () { return App; },
    cancelForPause: cancelForPause,
    shutdownCrabPointer: shutdownCrabPointer,
    shutdownYoungWhalePointer: shutdownYoungWhalePointer,
    clearCrabHoldTimer: clearCrabHoldTimer,
    cancelMissionSuccessPresentationForMenu: cancelMissionSuccessPresentationForMenu,
    setLaunchActiveClass: setLaunchActiveClass,
    clearGoalBanner: clearGoalBanner,
    renderMissionSelect: renderMissionSelect,
    pauseTravelRuntime: pauseTravelRuntime,
    resumeTravelRuntime: resumeTravelRuntime,
    stopTravelRuntime: stopTravelRuntime,
    cancelRescueSiteRuntime: cancelRescueSiteRuntime,
    cancelLaunchRuntime: cancelLaunchRuntime,
    hideTravelProgress: hideTravelProgress,
    shutdownRescueInteractionState: shutdownRescueInteractionState,
    clearActiveRescueSequence: function () { activeRescueSequence = null; }
  });

  TravelRuntime.init({
    getApp: function () { return App; },
    resolveVisibleInputCanvas: resolveVisibleInputCanvas
  });

  RescueRuntime.init({
    getApp: function () { return App; },
    getActiveRescueSequence: function () { return activeRescueSequence; },
    setActiveRescueSequence: function (sequence) { activeRescueSequence = sequence; },
    resolveRescueElements: resolveRescueElements,
    hideRescueSpeech: hideRescueSpeech,
    presentPaintFrame: presentPaintFrame,
    getTerrainPalettes: function () { return terrainPalettes; },
    resolveVisibleInputCanvas: resolveVisibleInputCanvas
  });

  var Admission = window.OceanRescue.Admission || null;
  var checkAdmission = Admission && Admission.checkAdmission;
  var flushPlayUsage = Admission && Admission.flushPlayUsage;
  var isAdmissionPlaying = Admission && Admission.isAdmissionPlaying;
  var isBrowserAdmissionEnforced = Admission && Admission.isBrowserAdmissionEnforced;
  var openSubjectChoiceDialog = Admission && Admission.openSubjectChoiceDialog;
  var setDocumentLocked = Admission && Admission.setDocumentLocked;
  var startOrCheckOceanAdmission = Admission && Admission.startOrCheckOceanAdmission;

  if (Admission) {
    Admission.init({
      getApp: function () { return App; }
    });
  }

  var controlsBound = false;

  var rescueSequenceCounter = 0;
  var activeRescueSequence = null;
  var rescueInputBound = false;

  var terrainPalettes = {
    "coral-reef": ["#ff6b6b", "#ff9ff3", "#3ddad7"],
    "sandy-reef": ["#e2c290", "#d4a373", "#a47551"],
    "rocky-canyon": ["#7a8b99", "#5c6b7a", "#3f4b57"]
  };

  function resolveVisibleInputCanvas() {
    return document.getElementById("ocean-rescue-canvas");
  }

  function resolvePaintCanvas() {
    if (RenderRuntime && RenderRuntime.isReady()) {
      return RenderRuntime.getLegacyCanvas();
    }
    return resolveVisibleInputCanvas();
  }

  function resolvePaintContext() {
    if (RenderRuntime && RenderRuntime.isReady()) {
      return RenderRuntime.getLegacyContext();
    }
    var canvas = resolveVisibleInputCanvas();
    return canvas && typeof canvas.getContext === "function"
      ? canvas.getContext("2d")
      : null;
  }



  function presentPaintFrame() {
    if (RenderRuntime && RenderRuntime.isReady()) {
      RenderRuntime.presentLegacyFrame();
    }
  }

  function resolveRescueElements() {
    var stage = document.getElementById("ocean-rescue-stage");
    var canvas = resolveVisibleInputCanvas();
    var overlay = document.getElementById("ocean-rescue-rescue-overlay");
    var companion = document.getElementById("ocean-rescue-rescue-companion");
    var situation = document.getElementById("ocean-rescue-rescue-situation");
    var ready = document.getElementById("ocean-rescue-rescue-ready");
    var tutorial = document.getElementById("ocean-rescue-rescue-tutorial");
    var instruction = document.getElementById("ocean-rescue-rescue-instruction");
    var hand = document.getElementById("ocean-rescue-rescue-hand");
    if (
      !stage ||
      !canvas ||
      !overlay ||
      !companion ||
      !situation ||
      !ready ||
      !tutorial ||
      !instruction ||
      !hand
    ) {
      return null;
    }
    return {
      stage: stage,
      canvas: canvas,
      overlay: overlay,
      companion: companion,
      situation: situation,
      ready: ready,
      tutorial: tutorial,
      instruction: instruction,
      hand: hand
    };
  }

  // Rescue-site speech bubbles.
  //
  // The rescue target asks for help in its own English words and the
  // companion answers, so the child reads and hears the rescue request before
  // touching anything. The copy itself is owned by `Rescue.getMissionContent`
  // so the bubble, the narration and the spoken line can never drift apart.
  function resolveRescueSpeechElements() {
    var bubbles = document.getElementById("ocean-rescue-rescue-bubbles");
    var companionBubble = document.getElementById("ocean-rescue-rescue-companion-bubble");
    var companionLine = document.getElementById("ocean-rescue-rescue-companion-line");
    var companionName = document.getElementById("ocean-rescue-rescue-companion-name");
    var targetBubble = document.getElementById("ocean-rescue-rescue-target-bubble");
    var targetLine = document.getElementById("ocean-rescue-rescue-target-line");
    var targetName = document.getElementById("ocean-rescue-rescue-target-name");
    if (
      !bubbles ||
      !companionBubble ||
      !companionLine ||
      !companionName ||
      !targetBubble ||
      !targetLine ||
      !targetName
    ) {
      return null;
    }
    return {
      bubbles: bubbles,
      companionBubble: companionBubble,
      companionLine: companionLine,
      companionName: companionName,
      targetBubble: targetBubble,
      targetLine: targetLine,
      targetName: targetName
    };
  }

  function showRescueSpeech(content, companionName) {
    var els = resolveRescueSpeechElements();
    if (els === null || !content || typeof content !== "object") {
      return false;
    }
    var targetLine = typeof content.targetLine === "string" ? content.targetLine : "";
    var companionLine = typeof content.companionLine === "string" ? content.companionLine : "";
    if (targetLine.length === 0 || companionLine.length === 0) {
      hideRescueSpeech();
      return false;
    }
    els.targetLine.textContent = targetLine;
    els.targetName.textContent =
      typeof content.targetLabel === "string" ? content.targetLabel : "";
    els.companionLine.textContent = companionLine;
    els.companionName.textContent =
      typeof companionName === "string" ? companionName : "";
    els.bubbles.hidden = false;
    return true;
  }

  function hideRescueSpeech() {
    var els = resolveRescueSpeechElements();
    if (els === null) {
      return false;
    }
    els.bubbles.hidden = true;
    els.targetLine.textContent = "";
    els.targetName.textContent = "";
    els.companionLine.textContent = "";
    els.companionName.textContent = "";
    return true;
  }

  function handoffTravelArrival() {
    if (!tryBeginRescueArrival()) {
      return false;
    }
    renderRescueSiteFrame(resolvePaintCanvas(), resolvePaintContext());
    return true;
  }

  function tryBeginRescueArrival() {
    if (!Rescue) {
      return false;
    }
    if (activeRescueSequence !== null) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.TRAVEL) {
      return false;
    }
    if (!Travel) {
      return false;
    }
    var travel = Travel.getSnapshot();
    if (!travel.active) {
      return false;
    }
    if (!Rescue.hasArrived(travel)) {
      return false;
    }
    var progression = Missions.getSnapshot();
    var mission = missionById(progression.selectedMissionId);
    if (mission === null) {
      return false;
    }
    if (mission.id === "sea-turtle" && SeaTurtleDiscovery && SeaTurtleDiscovery.getSnapshot().active) {
      if (!SeaTurtleDiscovery.getSnapshot().readyForRescue) {
        return false;
      }
    }
    var content = Rescue.getMissionContent(mission.id);
    if (content === null) {
      return false;
    }
    var gup = gupById(Gups.getSnapshot().lastGupId);
    if (gup === null) {
      return false;
    }
    var els = resolveRescueElements();
    if (els === null) {
      return false;
    }
    return beginRescueArrival(mission, gup, content, els);
  }



  function beginRescueArrival(mission, gup, content, els) {
    var token = State.beginTransition(State.Phases.RESCUE_SITE_TRANSITION);
    if (token === null) {
      return false;
    }
    if (!State.completeTransition(token)) {
      return false;
    }
    rescueSequenceCounter += 1;
    var sequence = {
      sequenceId: rescueSequenceCounter,
      missionId: mission.id,
      gupId: gup.id,
      companion: mission.companion,
      missionContent: content,
      tutorialComplete: false,
      tutorialSkipped: false
    };
    activeRescueSequence = sequence;

    App.stopTravelRuntime();

    if (SeaTurtle && mission.id === SeaTurtle.MissionId && RenderRuntime && RenderRuntime.isReady()) {
      if (!SeaTurtleScene) {
        markSeaTurtleSceneFailure(sequence, new Error("Sea-turtle authored scene module is unavailable"));
      } else {
        try {
          SeaTurtleScene.prepare(sequence);
        } catch (error) {
          markSeaTurtleSceneFailure(sequence, error);
        }
      }
    } else if (SeaTurtleScene && SeaTurtleScene.isMounted()) {
      SeaTurtleScene.exit();
    }

    if (Crab && mission.id === Crab.MissionId && RenderRuntime && RenderRuntime.isReady()) {
      if (!CrabScene) {
        markCrabSceneFailure(sequence, new Error("Crab authored scene module is unavailable"));
      } else {
        try {
          CrabScene.prepare(sequence);
        } catch (error) {
          markCrabSceneFailure(sequence, error);
        }
      }
    } else if (CrabScene && CrabScene.isMounted()) {
      CrabScene.exit();
    }

    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-travel-runtime", "stopped");
      root.setAttribute("data-travel-input", "disabled");
      root.setAttribute("data-rescue-sequence", "active");
      root.setAttribute("data-rescue-phase", "site-transition");
      root.setAttribute("data-rescue-input", "disabled");
      root.setAttribute("data-rescue-mission-id", mission.id);
      root.setAttribute("data-rescue-gup-id", gup.id);
    }

    els.overlay.hidden = false;
    els.companion.textContent = mission.companion + ":";
    els.situation.textContent = content.situation;
    els.ready.hidden = false;
    els.tutorial.hidden = true;

    // The travel chrome describes the travel stage, not the rescue site.
    hideTravelChrome();
    // The target asks for help in English; the companion answers in English.
    showRescueSpeech(content, mission.companion);

    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "Rescue site: " + content.situation;
    }

    // The target shouts for help first, then the companion answers. The queue
    // keeps both lines audible instead of cancelling one with the other.
    if (Audio && typeof Audio.speakSequence === "function") {
      var companionVoice = (mission.companion || "").toLowerCase();
      var speechItems = [];
      if (typeof content.targetLine === "string" && content.targetLine.length > 0) {
        speechItems.push({ text: content.targetLine, options: { companion: "target" } });
      }
      if (typeof content.companionLine === "string" && content.companionLine.length > 0) {
        speechItems.push({ text: content.companionLine, options: { companion: companionVoice } });
      }
      if (speechItems.length > 0) {
        Audio.speakSequence(speechItems);
      }
    } else if (Audio && typeof Audio.speak === "function") {
      if (typeof content.targetLine === "string" && content.targetLine.length > 0) {
        Audio.speak(content.targetLine, { companion: "target" });
      }
    }

    scheduleSiteTransitionCompletion(sequence);
    App.syncPauseButton();
    return true;
  }

  function bindStaticControls() {
    if (controlsBound) {
      return;
    }
    var back = document.getElementById("ocean-rescue-gup-back");
    if (back && typeof back.addEventListener === "function") {
      back.addEventListener("click", function () {
        App.backToMissionSelect();
      });
    }
    var launch = document.getElementById("ocean-rescue-gup-launch");
    if (launch && typeof launch.addEventListener === "function") {
      launch.addEventListener("click", function () {
        App.launchSelectedGup();
      });
    }
    var launchSection = document.getElementById("ocean-rescue-launch");
    if (launchSection && typeof launchSection.addEventListener === "function") {
      launchSection.addEventListener("click", function () {
        App.skipLaunch();
      });
    }
    var skipButton = document.getElementById("ocean-rescue-launch-skip");
    if (skipButton && typeof skipButton.addEventListener === "function") {
      skipButton.addEventListener("click", function (event) {
        if (event && typeof event.stopPropagation === "function") {
          event.stopPropagation();
        }
        App.skipLaunch();
      });
    }
    if (!rescueInputBound) {
      var stage = document.getElementById("ocean-rescue-stage");
      if (stage && typeof stage.addEventListener === "function") {
        stage.addEventListener("pointerdown", function (event) {
          App.handleRescueStagePointerDown(event);
        });
        rescueInputBound = true;
      }
    }
    bindMissionCompleteActions();
    var pauseButton = document.getElementById("ocean-rescue-pause-button");
    if (pauseButton && typeof pauseButton.addEventListener === "function") {
      pauseButton.addEventListener("click", function () {
        App.enterPause();
      });
    }
    var pauseResume = document.getElementById("ocean-rescue-pause-resume");
    if (pauseResume && typeof pauseResume.addEventListener === "function") {
      pauseResume.addEventListener("click", function () {
        App.enterResumeCountdown();
      });
    }
    var pauseMenu = document.getElementById("ocean-rescue-pause-menu-button");
    if (pauseMenu && typeof pauseMenu.addEventListener === "function") {
      pauseMenu.addEventListener("click", function () {
        App.exitPauseToMenu();
      });
    }
    var soundSlider = document.getElementById("ocean-rescue-volume-sound");
    if (soundSlider && typeof soundSlider.addEventListener === "function") {
      soundSlider.addEventListener("input", function () {
        var val = Number(soundSlider.value);
        if (Audio && typeof Audio.setSoundVolume === "function") {
          Audio.setSoundVolume(val);
        }
        var valSpan = document.getElementById("ocean-rescue-volume-sound-val");
        if (valSpan) {
          valSpan.textContent = String(val);
        }
      });
      soundSlider.addEventListener("change", function () {
        if (Audio && typeof Audio.testSoundVolume === "function") {
          Audio.testSoundVolume();
        }
      });
    }
    var voiceSlider = document.getElementById("ocean-rescue-volume-voice");
    if (voiceSlider && typeof voiceSlider.addEventListener === "function") {
      voiceSlider.addEventListener("input", function () {
        var val = Number(voiceSlider.value);
        if (Audio && typeof Audio.setVoiceVolume === "function") {
          Audio.setVoiceVolume(val);
        }
        var valSpan = document.getElementById("ocean-rescue-volume-voice-val");
        if (valSpan) {
          valSpan.textContent = String(val);
        }
      });
      voiceSlider.addEventListener("change", function () {
        if (Audio && typeof Audio.testVoiceVolume === "function") {
          Audio.testVoiceVolume();
        }
      });
    }
    controlsBound = true;
  }

  var CREW_PROFILE_COPY = {
    "arctic-fox": {
      role: "Ice Scout",
      line: "Sniffs out the safest path under the ice."
    },
    beaver: {
      role: "Master Builder",
      line: "Fixes nets, hulls and anything that cracks."
    },
    "red-panda": {
      role: "High Climber",
      line: "Spots animals hiding in the kelp and rocks."
    }
  };

  function crewProfileCopy(animalId) {
    if (
      typeof animalId === "string" &&
      Object.prototype.hasOwnProperty.call(CREW_PROFILE_COPY, animalId)
    ) {
      return CREW_PROFILE_COPY[animalId];
    }
    return { role: "Octonaut", line: "Ready to dive and help." };
  }

  function buildCrewPortrait(animalId) {
    var portrait = document.createElement("span");
    portrait.className = "ocean-rescue-crew-card-portrait";
    portrait.setAttribute("aria-hidden", "true");
    portrait.innerHTML =
      '<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">' +
      '<use href="#ocean-rescue-portrait-' +
      animalId +
      '"></use></svg>';
    return portrait;
  }

  function buildCrewCard(animal) {
    var copy = crewProfileCopy(animal.id);
    var button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-profile-animal-id", animal.id);
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", animal.name + ", " + copy.role);
    button.appendChild(buildCrewPortrait(animal.id));

    var body = document.createElement("span");
    body.className = "ocean-rescue-crew-card-body";

    var name = document.createElement("span");
    name.className = "ocean-rescue-crew-card-name";
    name.textContent = animal.name;
    body.appendChild(name);

    var role = document.createElement("span");
    role.className = "ocean-rescue-crew-card-role";
    role.textContent = copy.role;
    body.appendChild(role);

    var line = document.createElement("span");
    line.className = "ocean-rescue-crew-card-line";
    line.textContent = copy.line;
    body.appendChild(line);

    button.appendChild(body);

    var check = document.createElement("span");
    check.className = "ocean-rescue-crew-card-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "\u2713";
    button.appendChild(check);

    return button;
  }

  function renderProfileChoice() {
    var section = document.getElementById("ocean-rescue-profile-choice");
    var playerNameEl = document.getElementById("ocean-rescue-profile-player-name");
    var animalList = document.getElementById("ocean-rescue-profile-animal-list");
    var continueBtn = document.getElementById("ocean-rescue-profile-continue");
    if (!section || !playerNameEl || !animalList || !continueBtn) {
      return false;
    }
    playerNameEl.textContent = Profile.getSnapshot().playerName;
    animalList.innerHTML = "";
    var catalog = Profile.Catalog;
    for (var i = 0; i < catalog.length; i += 1) {
      var animal = catalog[i];
      var button = buildCrewCard(animal);
      if (typeof button.addEventListener === "function") {
        button.addEventListener("click", (function (id) {
          return function () {
            selectProfileAnimal(id);
          };
        })(animal.id));
      }
      animalList.appendChild(button);
    }
    continueBtn.disabled = true;
    if (typeof continueBtn.addEventListener === "function") {
      continueBtn.addEventListener("click", function () {
        confirmProfileSelection();
      });
    }
    section.style.display = "block";
    var missionSection = document.getElementById("ocean-rescue-mission-select");
    if (missionSection) {
      missionSection.style.display = "none";
    }
    return true;
  }

  function selectProfileAnimal(animalId) {
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.PROFILE_CHOICE) {
      return false;
    }
    if (!Profile || !Profile.selectAnimal(animalId)) {
      return false;
    }
    var animalList = document.getElementById("ocean-rescue-profile-animal-list");
    if (animalList) {
      var buttons = animalList.querySelectorAll("button");
      for (var i = 0; i < buttons.length; i += 1) {
        var id = buttons[i].getAttribute("data-profile-animal-id");
        buttons[i].setAttribute(
          "aria-pressed",
          id === animalId ? "true" : "false"
        );
      }
    }
    var continueBtn = document.getElementById("ocean-rescue-profile-continue");
    if (continueBtn) {
      continueBtn.disabled = false;
    }
    return true;
  }

  function confirmProfileSelection() {
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.PROFILE_CHOICE) {
      return false;
    }
    if (!Profile || !Profile.confirmSelection()) {
      return false;
    }
    var token = State.beginTransition(State.Phases.MISSION_SELECT);
    if (token === null) {
      return false;
    }
    if (!State.completeTransition(token)) {
      return false;
    }
    var section = document.getElementById("ocean-rescue-profile-choice");
    if (section) {
      section.style.display = "none";
    }
    var missionSection = document.getElementById("ocean-rescue-mission-select");
    var list = document.getElementById("ocean-rescue-mission-list");
    if (missionSection && list) {
      missionSection.style.display = "block";
      renderMissionSelect();
    }
    return true;
  }
























  var App = {
    boot: function () {
      if (isBrowserAdmissionEnforced() && !isAdmissionPlaying(Admission.GAME_ID)) {
        checkAdmission();
        return false;
      }
      var root = document.getElementById("ocean-rescue-root");
      var status = document.getElementById("ocean-rescue-status");
      if (!root || !status) {
        return false;
      }
      if (root.getAttribute("data-ocean-rescue-ready") === "true") {
        bindStaticControls();
        return true;
      }
      var snapshot = State.getSnapshot();
      if (snapshot.phase === State.Phases.BOOT) {
        var hasProfile = Profile && Profile.getSnapshot().complete;
        if (hasProfile || !Profile) {
          var token = State.beginTransition(State.Phases.MISSION_SELECT);
          if (token === null) {
            return false;
          }
          if (!State.completeTransition(token)) {
            return false;
          }
        } else {
          var token2 = State.beginTransition(State.Phases.PROFILE_CHOICE);
          if (token2 === null) {
            return false;
          }
          if (!State.completeTransition(token2)) {
            return false;
          }
        }
      }
      State.markReady();
      root.setAttribute("data-ocean-rescue-ready", "true");
      status.textContent = "Ocean Rescue ready";
      var currentPhase = State.getSnapshot().phase;
      if (currentPhase === State.Phases.PROFILE_CHOICE) {
        renderProfileChoice();
      } else {
        var profileSection = document.getElementById("ocean-rescue-profile-choice");
        if (profileSection) {
          profileSection.style.display = "none";
        }
        var section = document.getElementById("ocean-rescue-mission-select");
        var list = document.getElementById("ocean-rescue-mission-list");
        if (section && list) {
          section.style.display = "block";
          renderMissionSelect();
        }
      }
      bindStaticControls();
      App.syncPauseButton();
      return true;
    },
    renderMissionSelect: renderMissionSelect,
    selectMission: selectMission,
    renderGupSelect: renderGupSelect,
    selectGup: selectGup,
    backToMissionSelect: backToMissionSelect,
    launchSelectedGup: launchSelectedGup,
    skipLaunch: skipLaunch,
    cancelLaunchRuntime: cancelLaunchRuntime,
    pauseTravelRuntime: pauseTravelRuntime,
    resumeTravelRuntime: resumeTravelRuntime,
    stopTravelRuntime: stopTravelRuntime,
    schedulePauseableTimer: scheduleWithRegistry,
    cancelPauseableTimer: cancelPauseableTimer,
    isPauseActive: PauseController.isPauseActive,
    syncPauseButton: syncPauseButton,
    handoffTravelArrival: handoffTravelArrival,
    skipTutorial: skipTutorial,
    cancelRescueSiteRuntime: cancelRescueSiteRuntime,
    handleRescueStagePointerDown: onRescueStagePointerDown,
    getActiveRescueSequence: function () { return activeRescueSequence; },
    setActiveRescueSequence: function (sequence) {
      activeRescueSequence = sequence;
    },
    renderRescueSiteFrame: renderRescueSiteFrame,
    showRescueSpeech: showRescueSpeech,
    hideRescueSpeech: hideRescueSpeech,
    hideTravelChrome: hideTravelChrome,
    showTravelChrome: showTravelChrome,
    startRescueInteraction: startRescueInteraction,
    resolveVisibleInputCanvas: resolveVisibleInputCanvas,
    resolvePaintCanvas: resolvePaintCanvas,
    resolvePaintContext: resolvePaintContext,
    enterPause: PauseController.enterPause,
    enterResumeCountdown: PauseController.enterResumeCountdown,
    completeResume: PauseController.completeResume,
    exitPauseToMenu: PauseController.exitPauseToMenu,
    freezeAllPauseTimers: PauseController.freezeAllPauseTimers,
    rearmAllPauseTimers: PauseController.rearmAllPauseTimers,
    setPauseRootMarkers: PauseController.setPauseRootMarkers,
    cancelPausePointerInteractions: PauseController.cancelPausePointerInteractions,
    clearPauseSensitiveHoldTimer: clearCrabHoldTimer,
    shutdownActiveRescueForMenu: shutdownRescueInteractionState,
    cancelMissionSuccessPresentationForMenu: cancelMissionSuccessPresentationForMenu,
    renderSeaTurtleFrame: renderSeaTurtleFrame,
    updateSeaTurtleRootMarkers: updateSeaTurtleRootMarkers,
    renderLegacySeaTurtleFrame: renderLegacySeaTurtleFrame,
    hideAssistHand: hideAssistHand,
    ensureRescuePointerInputBound: bindRescuePointerInput,
    routeSeaTurtleFeedback: routeSeaTurtleFeedback,
    syncSeaTurtleScene: syncSeaTurtleScene,
    onSeaTurtleFeedbackComplete: onSeaTurtleFeedbackComplete,
    onSeaTurtleInteractionComplete: onSeaTurtleInteractionComplete,
    applySeaTurtleFeedbackVisuals: applySeaTurtleFeedbackVisuals
  };

  window.OceanRescue.App = App;

  window.OceanRescue.TravelProgress = Object.freeze({
    compute: computeTravelProgress
  });

  if (!window.StudyGameAdmission) {
    window.StudyGameAdmission = {
      request: function () {
        openSubjectChoiceDialog();
      },
      recordAnswer: function () {},
      isPlaying: isAdmissionPlaying
    };
  }

  if (isBrowserAdmissionEnforced() && !isAdmissionPlaying(Admission.GAME_ID)) {
    setDocumentLocked(true);
  }


  document.addEventListener("DOMContentLoaded", function () {
    if (isBrowserAdmissionEnforced()) {
      if (typeof window.addEventListener === "function") {
        window.addEventListener("pageshow", startOrCheckOceanAdmission);
        window.addEventListener("auth-gate-unlocked", startOrCheckOceanAdmission);
        window.addEventListener("pagehide", function () {
          flushPlayUsage();
        });
      }
      if (typeof document.addEventListener === "function") {
        document.addEventListener("visibilitychange", startOrCheckOceanAdmission);
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "hidden") {
            flushPlayUsage();
          }
        });
      }
    }
    startOrCheckOceanAdmission();
  });
})();
