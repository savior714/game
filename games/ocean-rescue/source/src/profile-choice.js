(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var State = root.State;
  var Profile = root.Profile || null;
  var MissionFlow = root.MissionFlow || null;
  var renderMissionSelect = MissionFlow && MissionFlow.renderMissionSelect;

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

  root.ProfileChoice = {
    renderProfileChoice: renderProfileChoice
  };
})();
