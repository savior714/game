(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var Missions = root.Missions;
  var Gups = root.Gups;
  var Launch = root.Launch;
  var MissionSuccess = root.MissionSuccess;
  var Audio = root.Audio;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var missionSuccessSequenceCounter = 0;
  var activeMissionSuccessSequence = null;
  var missionSuccessTimerId = null;
  var missionSuccessInputBound = false;
  var missionCompleteActionsBound = false;
  var missionCompleteActionLock = false;
  function resolveMissionSuccessElements() {
    var section = document.getElementById("ocean-rescue-mission-success");
    var visual = document.getElementById("ocean-rescue-mission-success-visual");
    var animal = document.getElementById("ocean-rescue-mission-success-animal");
    var secondaryAnimal = document.getElementById(
      "ocean-rescue-mission-success-secondary-animal"
    );
    var destination = document.getElementById(
      "ocean-rescue-mission-success-destination"
    );
    var ecology = document.getElementById("ocean-rescue-mission-success-ecology");
    var narration = document.getElementById(
      "ocean-rescue-mission-success-narration"
    );
    var speaker = document.getElementById("ocean-rescue-mission-success-speaker");
    var line = document.getElementById("ocean-rescue-mission-success-line");
    var tapHelp = document.getElementById("ocean-rescue-mission-success-tap-help");
    var card = document.getElementById("ocean-rescue-mission-complete-card");
    var cardName = document.getElementById("ocean-rescue-mission-complete-name");
    var cardEcology = document.getElementById(
      "ocean-rescue-mission-complete-ecology"
    );
    if (
      !section ||
      !visual ||
      !animal ||
      !secondaryAnimal ||
      !destination ||
      !ecology ||
      !narration ||
      !speaker ||
      !line ||
      !tapHelp ||
      !card ||
      !cardName ||
      !cardEcology
    ) {
      return null;
    }
    return {
      section: section,
      visual: visual,
      animal: animal,
      secondaryAnimal: secondaryAnimal,
      destination: destination,
      ecology: ecology,
      narration: narration,
      speaker: speaker,
      line: line,
      tapHelp: tapHelp,
      card: card,
      cardName: cardName,
      cardEcology: cardEcology
    };
  }


  function clearMissionSuccessTimer() {
    if (missionSuccessTimerId === null) {
      return;
    }
    if (typeof window.clearTimeout === "function") {
      window.clearTimeout(missionSuccessTimerId);
    }
    missionSuccessTimerId = null;
    host.unregisterPauseableTimer("mission-success");
  }


  function setMissionSuccessAnimClass(visual, active) {
    var token = "ocean-rescue-mission-success-anim-active";
    if (
      typeof visual.classList === "object" &&
      typeof visual.classList.add === "function" &&
      typeof visual.classList.remove === "function"
    ) {
      if (active) {
        visual.classList.add(token);
      } else {
        visual.classList.remove(token);
      }
      return;
    }
    var names = String(visual.className || "").split(/\s+/);
    var index = names.indexOf(token);
    if (active && index === -1) {
      names.push(token);
    }
    if (!active && index !== -1) {
      names.splice(index, 1);
    }
    visual.className = names.join(" ").trim();
  }


  function applyMissionSuccessAnimation(els, sequence) {
    els.section.hidden = false;
    els.visual.setAttribute(
      "data-mission-success-anim",
      sequence.content.animationKey
    );
    setMissionSuccessAnimClass(els.visual, true);
    els.animal.className = "ocean-rescue-mission-success-shape";
    els.secondaryAnimal.className = "ocean-rescue-mission-success-shape";
    els.destination.className = "ocean-rescue-mission-success-shape";
    els.animal.setAttribute("data-mission-success-animal", sequence.missionId);
    els.secondaryAnimal.setAttribute(
      "data-mission-success-secondary-animal",
      sequence.missionId
    );
    els.destination.setAttribute(
      "data-mission-success-destination",
      sequence.missionId
    );
  }


  function clearMissionSuccessAnimation(els) {
    setMissionSuccessAnimClass(els.visual, false);
  }


  function isMissionSuccessStageValid(sequence, expectedStage) {
    if (activeMissionSuccessSequence === null) {
      return false;
    }
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (sequence.sequenceId !== activeMissionSuccessSequence.sequenceId) {
      return false;
    }
    if (activeMissionSuccessSequence.stage !== expectedStage) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_SUCCESS) {
      return false;
    }
    return true;
  }


  function scheduleMissionSuccessTimer(sequence, expectedStage, delayMs, fn) {
    clearMissionSuccessTimer();
    missionSuccessTimerId = host.schedulePauseableTimer("mission-success", delayMs, function () {
      if (!isMissionSuccessStageValid(sequence, expectedStage)) {
        return;
      }
      fn(sequence);
    });
    return true;
  }


  function scheduleMissionSuccessTimerById(delayMs) {
    if (activeMissionSuccessSequence === null) {
      return;
    }
    var sequence = activeMissionSuccessSequence;
    var stage = sequence.stage;
    missionSuccessTimerId = host.schedulePauseableTimer("mission-success", delayMs, function () {
      if (!isMissionSuccessStageValid(sequence, stage)) {
        return;
      }
      advanceMissionSuccessStage(sequence);
    });
  }


  function advanceMissionSuccessStage(sequence) {
    if (sequence.stage === "ecology") {
      enterMissionSuccessNarration1(sequence);
    } else if (sequence.stage === "narration-1") {
      enterMissionSuccessNarration2(sequence);
    } else if (sequence.stage === "narration-2") {
      enterMissionSuccessCard(sequence);
    }
  }


  function cancelMissionSuccessPresentationForMenu() {
    clearMissionSuccessTimer();
    activeMissionSuccessSequence = null;
    missionCompleteActionLock = false;
    var els = resolveMissionSuccessElements();
    if (els !== null) {
      clearMissionSuccessAnimation(els);
      els.visual.hidden = true;
      els.ecology.hidden = true;
      els.narration.hidden = true;
      els.tapHelp.hidden = true;
      els.card.hidden = true;
      els.section.hidden = true;
    }
    var unlock = document.getElementById(
      "ocean-rescue-mission-complete-unlock"
    );
    if (unlock) {
      unlock.hidden = true;
    }
    var unlockName = document.getElementById(
      "ocean-rescue-mission-complete-unlock-name"
    );
    if (unlockName) {
      unlockName.textContent = "";
    }
  }


  function enterMissionSuccessEcology(sequence) {
    var els = resolveMissionSuccessElements();
    if (els === null) {
      return false;
    }
    clearMissionSuccessAnimation(els);
    els.ecology.textContent = sequence.content.ecology;
    els.ecology.hidden = false;
    els.narration.hidden = true;
    els.card.hidden = true;
    sequence.stage = "ecology";
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-mission-success-stage", "ecology");
      root.setAttribute("data-mission-success-input", "disabled");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = sequence.content.ecology;
    }
    return scheduleMissionSuccessTimer(
      sequence,
      "ecology",
      MissionSuccess.EcologyDurationMs,
      enterMissionSuccessNarration1
    );
  }


  function enterMissionSuccessNarration1(sequence) {
    var els = resolveMissionSuccessElements();
    if (els === null) {
      return false;
    }
    els.narration.hidden = false;
    els.speaker.textContent = sequence.companion + ":";
    els.line.textContent = sequence.content.companionLine;
    els.tapHelp.hidden = false;
    sequence.stage = "narration-1";
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-mission-success-stage", "narration-1");
      root.setAttribute("data-mission-success-input", "enabled");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = sequence.content.companionLine;
    }
    if (Audio && typeof Audio.speak === "function") {
      Audio.speak(sequence.content.companionLine, {
        companion: (sequence.companion || "").toLowerCase()
      });
    }
    return scheduleMissionSuccessTimer(
      sequence,
      "narration-1",
      MissionSuccess.NarrationSentenceMs,
      enterMissionSuccessNarration2
    );
  }


  function enterMissionSuccessNarration2(sequence) {
    var els = resolveMissionSuccessElements();
    if (els === null) {
      return false;
    }
    els.speaker.textContent = "Narrator:";
    els.line.textContent = sequence.content.animalLine;
    els.tapHelp.hidden = false;
    sequence.stage = "narration-2";
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-mission-success-stage", "narration-2");
      root.setAttribute("data-mission-success-input", "enabled");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = sequence.content.animalLine;
    }
    if (Audio && typeof Audio.speak === "function") {
      Audio.speak(sequence.content.animalLine, {
        companion: "narrator"
      });
    }
    return scheduleMissionSuccessTimer(
      sequence,
      "narration-2",
      MissionSuccess.NarrationSentenceMs,
      finalizeMissionSuccess
    );
  }


  function finalizeMissionSuccess(sequence) {
    if (!isMissionSuccessStageValid(sequence, "narration-2")) {
      return false;
    }
    var token = State.beginTransition(State.Phases.MISSION_COMPLETE);
    if (token === null) {
      return false;
    }
    if (!State.completeTransition(token)) {
      return false;
    }
    clearMissionSuccessTimer();
    if (Audio && typeof Audio.playSuccess === "function") {
      Audio.playSuccess();
    }
    var completionResult = Missions.completeMission(sequence.missionId);
    sequence.firstCompletion = completionResult.changed ? true : false;
    sequence.newlyUnlockedMissionId =
      completionResult.newlyUnlockedMissionId;
    sequence.continueFocusMissionId = host.resolveContinueFocusMissionId(
      sequence.newlyUnlockedMissionId
    );
    var els = resolveMissionSuccessElements();
    if (els === null) {
      return false;
    }
    els.visual.hidden = true;
    els.ecology.hidden = true;
    els.narration.hidden = true;
    els.tapHelp.hidden = true;
    els.card.hidden = false;
    els.cardName.textContent = sequence.missionTitle;
    els.cardEcology.textContent = sequence.content.ecology;
    sequence.stage = "complete";
    var unlock = document.getElementById(
      "ocean-rescue-mission-complete-unlock"
    );
    var unlockName = document.getElementById(
      "ocean-rescue-mission-complete-unlock-name"
    );
    if (sequence.newlyUnlockedMissionId !== null) {
      if (unlock) {
        unlock.hidden = false;
      }
      if (unlockName) {
        unlockName.textContent =
          host.missionTitleById(sequence.newlyUnlockedMissionId) || "";
      }
    } else {
      if (unlock) {
        unlock.hidden = true;
      }
      if (unlockName) {
        unlockName.textContent = "";
      }
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-phase", "mission-complete");
      root.setAttribute("data-rescue-input", "disabled");
      root.setAttribute("data-mission-success-active", "false");
      root.setAttribute("data-mission-success-stage", "complete");
      root.setAttribute("data-mission-success-input", "disabled");
      root.setAttribute("data-mission-completion-recorded", "true");
      root.setAttribute(
        "data-mission-first-completion",
        sequence.firstCompletion ? "true" : "false"
      );
      root.setAttribute(
        "data-mission-newly-unlocked-id",
        sequence.newlyUnlockedMissionId || ""
      );
      root.setAttribute(
        "data-mission-continue-focus-id",
        sequence.continueFocusMissionId || ""
      );
      root.setAttribute("data-mission-complete-action", "ready");
      root.setAttribute("data-mission-complete-ready", "true");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "Mission complete: " + sequence.missionTitle;
    }
    resetMissionCompleteActionState();
    return true;
  }


  function bindMissionCompleteActions() {
    if (missionCompleteActionsBound) {
      return;
    }
    var continueButton = document.getElementById(
      "ocean-rescue-mission-complete-continue"
    );
    if (
      continueButton &&
      typeof continueButton.addEventListener === "function"
    ) {
      continueButton.addEventListener(
        "click",
        onMissionCompleteContinueClick
      );
    }
    var replayButton = document.getElementById(
      "ocean-rescue-mission-complete-replay"
    );
    if (replayButton && typeof replayButton.addEventListener === "function") {
      replayButton.addEventListener("click", onMissionCompleteReplayClick);
    }
    missionCompleteActionsBound = true;
  }


  function disableMissionCompleteButtons() {
    var continueButton = document.getElementById(
      "ocean-rescue-mission-complete-continue"
    );
    if (continueButton) {
      continueButton.disabled = true;
    }
    var replayButton = document.getElementById(
      "ocean-rescue-mission-complete-replay"
    );
    if (replayButton) {
      replayButton.disabled = true;
    }
  }


  function enableMissionCompleteButtons() {
    var continueButton = document.getElementById(
      "ocean-rescue-mission-complete-continue"
    );
    if (continueButton) {
      continueButton.disabled = false;
    }
    var replayButton = document.getElementById(
      "ocean-rescue-mission-complete-replay"
    );
    if (replayButton) {
      replayButton.disabled = false;
    }
  }


  function resetMissionCompleteActionState() {
    missionCompleteActionLock = false;
    enableMissionCompleteButtons();
  }


  function isMissionCompleteActionReady() {
    if (missionCompleteActionLock) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.MISSION_COMPLETE) {
      return false;
    }
    var sequence = activeMissionSuccessSequence;
    if (sequence === null) {
      return false;
    }
    if (sequence.stage !== "complete") {
      return false;
    }
    var root = document.getElementById("ocean-rescue-root");
    if (
      root === null ||
      root.getAttribute("data-mission-complete-ready") !== "true"
    ) {
      return false;
    }
    return true;
  }


  function cleanupMissionCompletePresentation() {
    clearMissionSuccessTimer();
    var els = resolveMissionSuccessElements();
    if (els !== null) {
      clearMissionSuccessAnimation(els);
      els.visual.hidden = true;
      els.ecology.hidden = true;
      els.narration.hidden = true;
      els.tapHelp.hidden = true;
      els.card.hidden = true;
      els.section.hidden = true;
    }
    var unlock = document.getElementById(
      "ocean-rescue-mission-complete-unlock"
    );
    if (unlock) {
      unlock.hidden = true;
    }
    var unlockName = document.getElementById(
      "ocean-rescue-mission-complete-unlock-name"
    );
    if (unlockName) {
      unlockName.textContent = "";
    }
    host.shutdownRescueInteractionState();
  }


  function onMissionCompleteContinueClick(event) {
    if (!isMissionCompleteActionReady()) {
      return;
    }
    if (event && typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (event && typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
    missionCompleteActionLock = true;
    disableMissionCompleteButtons();
    var sequence = activeMissionSuccessSequence;
    var focusMissionId = sequence.continueFocusMissionId;
    var token = State.beginTransition(State.Phases.MISSION_SELECT);
    if (token === null || !State.completeTransition(token)) {
      missionCompleteActionLock = false;
      enableMissionCompleteButtons();
      return;
    }
    cleanupMissionCompletePresentation();
    activeMissionSuccessSequence = null;
    host.clearActiveRescueSequence();
    var stage = document.getElementById("ocean-rescue-stage");
    if (stage) {
      stage.hidden = true;
    }
    var launchSection = document.getElementById("ocean-rescue-launch");
    if (launchSection) {
      launchSection.hidden = true;
    }
    var gupSection = document.getElementById("ocean-rescue-gup-select");
    if (gupSection) {
      gupSection.hidden = true;
    }
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-mission-complete-action", "continue");
      root.setAttribute("data-rescue-phase", "inactive");
      root.setAttribute("data-rescue-input", "disabled");
      root.removeAttribute("data-mission-complete-ready");
    }
    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "Choose a mission";
    }
    host.renderMissionSelect({ focusMissionId: focusMissionId });
    missionCompleteActionLock = false;
  }


  function onMissionCompleteReplayClick(event) {
    if (!isMissionCompleteActionReady()) {
      return;
    }
    if (event && typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (event && typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
    missionCompleteActionLock = true;
    disableMissionCompleteButtons();
    var sequence = activeMissionSuccessSequence;
    var missionId = sequence.missionId;
    var mission = host.missionById(missionId);
    if (mission === null) {
      missionCompleteActionLock = false;
      enableMissionCompleteButtons();
      return;
    }
    var gupSnapshot = Gups.getSnapshot();
    var gup = host.gupById(gupSnapshot.lastGupId);
    if (gup === null) {
      missionCompleteActionLock = false;
      enableMissionCompleteButtons();
      return;
    }
    var content = Launch.getMissionContent(missionId);
    var token = State.beginTransition(State.Phases.LAUNCH);
    if (token === null || !State.completeTransition(token)) {
      missionCompleteActionLock = false;
      enableMissionCompleteButtons();
      return;
    }
    cleanupMissionCompletePresentation();
    activeMissionSuccessSequence = null;
    host.clearActiveRescueSequence();
    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-launch-mission-id", mission.id);
      root.setAttribute("data-launch-gup-id", gup.id);
      root.setAttribute("data-launch-ready", "true");
      root.setAttribute("data-mission-complete-action", "replay");
      root.removeAttribute("data-mission-complete-ready");
      root.removeAttribute("data-rescue-sequence");
    }
    var launchEls = host.resolveLaunchElements();
    if (launchEls !== null && content !== null) {
      host.startLaunchPresentation(mission, gup, content, launchEls);
    }
  }


  function bindMissionSuccessPointerInput(section) {
    if (missionSuccessInputBound) {
      return;
    }
    if (typeof section.addEventListener !== "function") {
      return;
    }
    section.addEventListener("pointerdown", onMissionSuccessPointerDown);
    missionSuccessInputBound = true;
  }


  function onMissionSuccessPointerDown(event) {
    if (!event || typeof event !== "object") {
      return;
    }
    if (event.isPrimary === false) {
      return;
    }
    if (typeof event.button === "number" && event.button !== 0) {
      return;
    }
    if (activeMissionSuccessSequence === null) {
      return;
    }
    var sequence = activeMissionSuccessSequence;
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_SUCCESS) {
      return;
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === "function") {
      event.stopPropagation();
    }
    if (sequence.stage === "animation") {
      return;
    }
    if (sequence.stage === "ecology") {
      return;
    }
    if (sequence.stage === "narration-1") {
      clearMissionSuccessTimer();
      enterMissionSuccessNarration2(sequence);
      return;
    }
    if (sequence.stage === "narration-2") {
      clearMissionSuccessTimer();
      finalizeMissionSuccess(sequence);
    }
  }


  function startMissionSuccessPresentation(sequence) {
    if (activeMissionSuccessSequence !== null) {
      return false;
    }
    if (!MissionSuccess) {
      return false;
    }
    if (!sequence || typeof sequence !== "object") {
      return false;
    }
    if (typeof sequence.missionId !== "string") {
      return false;
    }
    var content = MissionSuccess.getContent(sequence.missionId);
    if (content === null) {
      return false;
    }
    var snapshot = State.getSnapshot();
    if (snapshot.phase !== State.Phases.RESCUE_SUCCESS) {
      return false;
    }
    var mission = host.missionById(sequence.missionId);
    if (mission === null) {
      return false;
    }
    var els = resolveMissionSuccessElements();
    if (els === null) {
      return false;
    }
    if (typeof window.setTimeout !== "function") {
      return false;
    }
    host.shutdownRescueInteractionState();

    missionSuccessSequenceCounter += 1;
    var successSequence = {
      sequenceId: missionSuccessSequenceCounter,
      missionId: mission.id,
      missionTitle: mission.title,
      companion: mission.companion,
      content: content,
      stage: "animation"
    };
    activeMissionSuccessSequence = successSequence;

    var stageEl = document.getElementById("ocean-rescue-stage");
    if (stageEl) {
      stageEl.hidden = true;
    }
    var overlay = document.getElementById("ocean-rescue-rescue-overlay");
    if (overlay) {
      overlay.hidden = true;
    }

    bindMissionSuccessPointerInput(els.section);
    applyMissionSuccessAnimation(els, successSequence);

    var root = document.getElementById("ocean-rescue-root");
    if (root) {
      root.setAttribute("data-rescue-phase", "success-presentation");
      root.setAttribute("data-rescue-input", "disabled");
      root.setAttribute("data-mission-success-active", "true");
      root.setAttribute("data-mission-success-mission-id", mission.id);
      root.setAttribute("data-mission-success-stage", "animation");
      root.setAttribute("data-mission-success-input", "disabled");
      root.removeAttribute("data-mission-complete-ready");
    }

    var status = document.getElementById("ocean-rescue-status");
    if (status) {
      status.textContent = "Mission success: " + mission.title;
    }

    return scheduleMissionSuccessTimer(
      successSequence,
      "animation",
      MissionSuccess.SuccessAnimationMs,
      enterMissionSuccessEcology
    );
  }

  root.MissionSuccessPresentation = {
    init: init,
    startMissionSuccessPresentation: startMissionSuccessPresentation,
    cancelMissionSuccessPresentationForMenu: cancelMissionSuccessPresentationForMenu,
    bindMissionCompleteActions: bindMissionCompleteActions,
  };
})();
