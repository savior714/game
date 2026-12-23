(function () {
  var root = window.OceanRescue = window.OceanRescue || {};

  var RenderRuntime = root.RenderRuntime;
  var PlayAllowance = root.PlayAllowance || null;

  var host = null;

  function init(nextHost) {
    host = nextHost;
  }

  var ADMISSION_KEY = "aiden_study_game_admission_v1";
  var ADMISSION_REQUIRED = 5;
  var ADMISSION_DURATION = 5 * 60 * 1000;
  var ADMISSION_GAME_ID = "ocean-rescue";
  var ADMISSION_GAME_LABEL = "🌊 바다 구조대";
  var ADMISSION_KNOWN_GAMES = {
    electricity: true,
    dino: true,
    marble: true,
    bubble: true,
    "ocean-rescue": true
  };
  var ADMISSION_KNOWN_SUBJECTS = {
    math: true,
    english: true,
    korean: true,
    science: true
  };
  var ADMISSION_SUBJECTS = [
    ["math", "🔢 수학", "learning/math/index.html"],
    ["english", "🔤 영어", "learning/english/index.html"],
    ["korean", "📚 국어", "learning/korean/index.html"],
    ["science", "🔬 과학", "learning/science/index.html"]
  ];
  var admissionDialog = null;
  var admissionClock = null;
  var admissionTimer = null;
  var oceanRuntimeBooted = false;
  function isBrowserAdmissionEnforced() {
    return Boolean(window && window.location && typeof window.location.href === "string");
  }
  function resolveRepoTargetUrl(relativeTarget) {
    var pathname = window.location && typeof window.location.pathname === "string"
      ? window.location.pathname
      : "";
    var prefix = "../../";
    if (pathname.indexOf("/games/ocean-rescue/source/dist/") !== -1) {
      prefix = "../../../../";
    } else if (pathname.indexOf("/games/ocean-rescue/source/") !== -1) {
      prefix = "../../../";
    }
    return new URL(prefix + relativeTarget, window.location.href).href;
  }
  function readAdmission() {
    try {
      if (!window.sessionStorage) {
        return null;
      }
      var raw = window.sessionStorage.getItem(ADMISSION_KEY);
      if (!raw) {
        return null;
      }
      var s = JSON.parse(raw);
      if (!s || s.version !== 1 || !ADMISSION_KNOWN_GAMES[s.game] || !ADMISSION_KNOWN_SUBJECTS[s.subject]) {
        return null;
      }
      if (s.phase === "learning" && Number.isInteger(s.correct) && s.correct >= 0 && s.correct <= ADMISSION_REQUIRED) {
        return s;
      }
      if (
        s.phase === "playing" &&
        s.correct === ADMISSION_REQUIRED &&
        Number.isFinite(s.startedAt) &&
        Number.isFinite(s.deadline) &&
        s.deadline - s.startedAt === ADMISSION_DURATION &&
        s.startedAt <= Date.now()
      ) {
        return s;
      }
    } catch (_err) {
      return null;
    }
    return null;
  }
  function writeAdmission(value) {
    try {
      window.sessionStorage.setItem(ADMISSION_KEY, JSON.stringify(value));
      return true;
    } catch (_err) {
      if (typeof window.alert === "function") {
        window.alert("학습 기록을 저장할 수 없어요. 브라우저 저장 공간을 확인해 주세요.");
      }
      return false;
    }
  }
  function clearAdmission() {
    try {
      if (window.sessionStorage) {
        window.sessionStorage.removeItem(ADMISSION_KEY);
      }
    } catch (_err) {
      /* ignore storage errors on cleanup */
    }
  }
  function isAdmissionPlaying(gameId) {
    var s = readAdmission();
    var target = gameId || ADMISSION_GAME_ID;
    return Boolean(s && s.phase === "playing" && s.game === target && s.deadline > Date.now());
  }
  function setDocumentLocked(locked) {
    if (!document || !document.documentElement) {
      return;
    }
    if (locked) {
      if (typeof document.documentElement.setAttribute === "function") {
        document.documentElement.setAttribute("data-study-game-locked", "true");
      } else if (document.documentElement.dataset) {
        document.documentElement.dataset.studyGameLocked = "true";
      }
      return;
    }
    if (typeof document.documentElement.removeAttribute === "function") {
      document.documentElement.removeAttribute("data-study-game-locked");
    }
    if (document.documentElement.dataset) {
      delete document.documentElement.dataset.studyGameLocked;
    }
  }
  function appendChildCompat(parent, child) {
    if (!parent || !child) {
      return;
    }
    if (typeof parent.append === "function") {
      parent.append(child);
    } else if (typeof parent.appendChild === "function") {
      parent.appendChild(child);
    }
  }
  function stopOceanRescueForAdmissionExit() {
    if (!oceanRuntimeBooted) {
      return;
    }
    try {
      host.getApp().stopTravelRuntime();
      host.getApp().cancelLaunchRuntime();
      host.getApp().cancelRescueSiteRuntime();
      host.getApp().shutdownActiveRescueForMenu();
      host.getApp().cancelMissionSuccessPresentationForMenu();
    } catch (_err) {
      /* best-effort shutdown before leaving page */
    }
  }
  function redirectAdmissionHome() {
    clearAdmission();
    setDocumentLocked(true);
    if (window.location && typeof window.location.replace === "function") {
      window.location.replace(resolveRepoTargetUrl("index.html"));
    }
  }
  var playTickAt = 0;
  var playPendingMs = 0;
  var playFlushAt = 0;
  function remainingPlayMs() {
    if (!PlayAllowance) {
      return Infinity;
    }
    return PlayAllowance.remainingMs(
      PlayAllowance.loadUsage(),
      PlayAllowance.getLimitMinutes()
    );
  }
  function remainingPlayText() {
    var remaining = remainingPlayMs();
    if (!isFinite(remaining)) {
      return "";
    }
    return (
      "오늘 놀이 시간 " +
      Math.max(0, Math.ceil(remaining / PlayAllowance.MS_PER_MINUTE)) +
      "분 남음"
    );
  }
  function flushPlayUsage(now) {
    if (!PlayAllowance || playPendingMs <= 0) {
      return;
    }
    var at = typeof now === "number" ? now : Date.now();
    PlayAllowance.addUsageMs(playPendingMs, at);
    playPendingMs = 0;
    playFlushAt = at;
  }
  function trackPlayUsage() {
    if (!PlayAllowance) {
      return;
    }
    var now = Date.now();
    if (!playTickAt) {
      playTickAt = now;
      return;
    }
    var delta = now - playTickAt;
    playTickAt = now;
    // 배경 탭에서 돌아온 큰 공백은 노는 시간으로 세지 않는다.
    if (delta > 0 && delta <= 5000) {
      playPendingMs += delta;
    }
    if (playPendingMs > 0 && now - playFlushAt >= 2000) {
      flushPlayUsage(now);
    }
  }
  function ensureAdmissionDialog() {
    if (admissionDialog) {
      return admissionDialog;
    }
    admissionDialog = document.createElement("dialog");
    admissionDialog.className = "study-game-choice";
    if (typeof admissionDialog.setAttribute === "function") {
      admissionDialog.setAttribute("aria-labelledby", "study-game-title");
    }
    if (typeof admissionDialog.addEventListener === "function") {
      admissionDialog.addEventListener("cancel", function (event) {
        if (event && typeof event.preventDefault === "function") {
          event.preventDefault();
        }
        redirectAdmissionHome();
      });
    }
    appendChildCompat(document.body, admissionDialog);
    return admissionDialog;
  }
  function openNoPlayTimeDialog() {
    if (!document || !document.body || typeof document.createElement !== "function") {
      return;
    }
    var dialog = ensureAdmissionDialog();
    var heading = document.createElement("h2");
    heading.id = "study-game-title";
    heading.textContent = "오늘은 다 놀았어요!";
    var used = document.createElement("p");
    used.textContent = "오늘은 놀이 시간을 다 썼어요.";
    var tomorrow = document.createElement("p");
    tomorrow.textContent = "내일 또 만나요! 공부를 더 하고 싶다면 홈에서 이어서 할 수 있어요.";
    var homeBtn = document.createElement("button");
    homeBtn.type = "button";
    homeBtn.textContent = "홈으로 돌아가기";
    homeBtn.addEventListener("click", function () {
      redirectAdmissionHome();
    });
    if (typeof dialog.replaceChildren === "function") {
      dialog.replaceChildren(heading, used, tomorrow, homeBtn);
    } else {
      dialog.innerHTML = "";
      appendChildCompat(dialog, heading);
      appendChildCompat(dialog, used);
      appendChildCompat(dialog, tomorrow);
      appendChildCompat(dialog, homeBtn);
    }
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.open = true;
      }
    }
  }
  function openSubjectChoiceDialog() {
    if (!document || !document.body || typeof document.createElement !== "function") {
      return;
    }
    if (remainingPlayMs() <= 0) {
      openNoPlayTimeDialog();
      return;
    }
    ensureAdmissionDialog();
    var heading = document.createElement("h2");
    heading.id = "study-game-title";
    heading.textContent = "어떤 과목을 풀고 싶어?";
    var intro = document.createElement("p");
    intro.textContent = ADMISSION_GAME_LABEL + " 입장 전에 정답 " + ADMISSION_REQUIRED + "개에 도전해요!";
    var note = document.createElement("p");
    var remainingText = remainingPlayText();
    note.textContent =
      "보석 1개를 얻을 만큼 공부하면 5분 동안 놀 수 있어요. 보석은 쓰지 않아요." +
      (remainingText ? " (" + remainingText + ")" : "");
    var wrap = document.createElement("div");
    wrap.className = "study-game-subjects";
    for (var i = 0; i < ADMISSION_SUBJECTS.length; i += 1) {
      (function (entry) {
        var subjectId = entry[0];
        var subjectLabel = entry[1];
        var subjectPath = entry[2];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = subjectLabel;
        btn.addEventListener("click", function () {
          if (!writeAdmission({
            version: 1,
            phase: "learning",
            game: ADMISSION_GAME_ID,
            subject: subjectId,
            correct: 0
          })) {
            return;
          }
          window.location.assign(resolveRepoTargetUrl(subjectPath));
        });
        appendChildCompat(wrap, btn);
      })(ADMISSION_SUBJECTS[i]);
    }
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "홈으로 돌아가기";
    cancelBtn.addEventListener("click", function () {
      redirectAdmissionHome();
    });
    if (typeof admissionDialog.replaceChildren === "function") {
      admissionDialog.replaceChildren(heading, intro, note, wrap, cancelBtn);
    } else {
      admissionDialog.innerHTML = "";
      appendChildCompat(admissionDialog, heading);
      appendChildCompat(admissionDialog, intro);
      appendChildCompat(admissionDialog, note);
      appendChildCompat(admissionDialog, wrap);
      appendChildCompat(admissionDialog, cancelBtn);
    }
    if (!admissionDialog.open) {
      if (typeof admissionDialog.showModal === "function") {
        admissionDialog.showModal();
      } else {
        admissionDialog.open = true;
      }
    }
  }
  function cancelAdmissionTick() {
    if (admissionTimer !== null && typeof window.clearTimeout === "function") {
      window.clearTimeout(admissionTimer);
      admissionTimer = null;
    }
  }
  function scheduleAdmissionTick() {
    if (!isBrowserAdmissionEnforced() || admissionTimer !== null || typeof window.setTimeout !== "function") {
      return;
    }
    admissionTimer = window.setTimeout(function () {
      admissionTimer = null;
      if (checkAdmission()) {
        scheduleAdmissionTick();
      }
    }, 250);
  }
  function checkAdmission() {
    if (!isBrowserAdmissionEnforced()) {
      return true;
    }
    var s = readAdmission();
    if (!s || s.phase !== "playing" || s.game !== ADMISSION_GAME_ID || s.deadline <= Date.now()) {
      cancelAdmissionTick();
      stopOceanRescueForAdmissionExit();
      if (s && s.phase === "playing") {
        redirectAdmissionHome();
        return false;
      }
      setDocumentLocked(true);
      var authLocked = Boolean(
        window.AidenAuthGate &&
        typeof window.AidenAuthGate.isLocked === "function" &&
        window.AidenAuthGate.isLocked()
      );
      if ((!admissionDialog || !admissionDialog.open) && !authLocked) {
        openSubjectChoiceDialog();
      }
      return false;
    }
    setDocumentLocked(false);
    if (admissionDialog && admissionDialog.open && typeof admissionDialog.close === "function") {
      admissionDialog.close();
    }
    trackPlayUsage();
    if (remainingPlayMs() <= 0) {
      flushPlayUsage();
      redirectAdmissionHome();
      return false;
    }
    if (!admissionClock && document && document.body && typeof document.createElement === "function") {
      admissionClock = document.createElement("aside");
      admissionClock.className = "study-game-clock";
      appendChildCompat(document.body, admissionClock);
    }
    if (admissionClock) {
      var seconds = Math.ceil((s.deadline - Date.now()) / 1000);
      var mins = Math.floor(seconds / 60);
      var rem = String(seconds % 60);
      if (rem.length < 2) {
        rem = "0" + rem;
      }
      var remainingText = remainingPlayText();
      admissionClock.textContent =
        "⏱ " + mins + ":" + rem + " 남음 · 5분 뒤 홈으로 돌아가요" +
        (remainingText ? " · " + remainingText : "");
    }
    return true;
  }
  function bootOceanRescueRuntimeOnce() {
    if (oceanRuntimeBooted) {
      return;
    }
    oceanRuntimeBooted = true;
    if (RenderRuntime) {
      RenderRuntime.boot()
        .then(function () {
          host.getApp().boot();
        })
        .catch(function () {
          RenderRuntime.showCompatibilityFailure();
        });
      return;
    }
    host.getApp().boot();
  }
  function startOrCheckOceanAdmission() {
    if (!checkAdmission()) {
      return;
    }
    scheduleAdmissionTick();
    bootOceanRescueRuntimeOnce();
  }

  root.Admission = {
    init: init,
    GAME_ID: ADMISSION_GAME_ID,
    checkAdmission: checkAdmission,
    flushPlayUsage: flushPlayUsage,
    isAdmissionPlaying: isAdmissionPlaying,
    isBrowserAdmissionEnforced: isBrowserAdmissionEnforced,
    openSubjectChoiceDialog: openSubjectChoiceDialog,
    setDocumentLocked: setDocumentLocked,
    startOrCheckOceanAdmission: startOrCheckOceanAdmission,
  };
})();
