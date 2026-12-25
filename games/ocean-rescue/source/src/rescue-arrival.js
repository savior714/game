(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var Audio = root.Audio;
  var Rescue = root.Rescue || null;
  var Travel = root.Travel || null;
  var Missions = root.Missions;
  var Gups = root.Gups;
  var SeaTurtle = root.SeaTurtle || null;
  var Crab = root.Crab || null;
  var SeaTurtleScene = root.SeaTurtleScene || null;
  var CrabScene = root.CrabScene || null;
  var SeaTurtleDiscovery = root.SeaTurtleDiscovery || null;
  var RenderRuntime = root.RenderRuntime || null;
  var SeaTurtleInteraction = root.SeaTurtleInteraction || null;
  var CrabInteraction = root.CrabInteraction || null;
  var MissionFlow = root.MissionFlow || null;
  var TravelRuntime = root.TravelRuntime;
  var RescueRuntime = root.RescueRuntime;

  var missionById = MissionFlow && MissionFlow.missionById;
  var gupById = MissionFlow && MissionFlow.gupById;
  var markSeaTurtleSceneFailure = SeaTurtleInteraction && SeaTurtleInteraction.markSeaTurtleSceneFailure;
  var markCrabSceneFailure = CrabInteraction && CrabInteraction.markCrabSceneFailure;
  var hideTravelChrome = TravelRuntime && TravelRuntime.hideTravelChrome;
  var renderRescueSiteFrame = RescueRuntime && RescueRuntime.renderRescueSiteFrame;
  var scheduleSiteTransitionCompletion = RescueRuntime && RescueRuntime.scheduleSiteTransitionCompletion;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var rescueSequenceCounter = 0;

  function resolveRescueElements() {
    var stage = document.getElementById("ocean-rescue-stage");
    var canvas = host.resolveVisibleInputCanvas();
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
    renderRescueSiteFrame(host.resolvePaintCanvas(), host.resolvePaintContext());
    return true;
  }

  function tryBeginRescueArrival() {
    if (!Rescue) {
      return false;
    }
    if (host.getActiveRescueSequence() !== null) {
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
    host.setActiveRescueSequence(sequence);

    host.getApp().stopTravelRuntime();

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
    host.getApp().syncPauseButton();
    return true;
  }

  root.RescueArrival = {
    init: init,
    handoffTravelArrival: handoffTravelArrival,
    resolveRescueElements: resolveRescueElements,
    showRescueSpeech: showRescueSpeech,
    hideRescueSpeech: hideRescueSpeech
  };
})();
