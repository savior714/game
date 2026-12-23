// 태양계 3D 탐험대 — 화면 UI 바인딩
// 천체 목록, 시간 조작, 정보 패널(정보·이야기·도전 문제), 미션, 도감, 투어, 크기 비교, 알림을 담당한다.

import { ALL_BODIES, findBody, MOONS, ORBITING_BODIES, SPEED_PRESETS, SUN } from "./data.js";
import { MISSIONS, pointsOf, quizOf } from "./content.js";
import { hydrateIcons, icon } from "./icons.js";
import { createLabelLayer } from "./labels.js";
import { compareSizes, particle, weightOn } from "./physics.js";
import {
  currentMission,
  foundCount,
  hasBadge,
  hasFound,
  isScanned,
  missionMeter,
  rankOf,
  TOTAL_BADGES,
  TOTAL_POINTS,
  totalFound,
} from "./progress.js";
import { dateFromSimulationDays } from "./simulation.js";
import { currentDateLabel, neighborSpeed } from "./state.js";

const TOAST_MS = 4600;
const CHILD_WEIGHT_KG = 30;

function el(id) {
  return document.getElementById(id);
}

export function createUiController({ state, actions }) {
  const elements = {
    app: el("space-app"),
    dateDisplay: el("date-display"),
    dateBtn: el("date-btn"),
    dateModal: el("date-modal"),
    dateForm: el("date-form"),
    dateInput: el("date-input"),
    speedBadge: el("speed-badge"),
    planetRibbon: el("planet-ribbon"),
    speedControls: el("speed-controls"),
    pauseBtn: el("pause-btn"),
    todayBtn: el("today-btn"),
    prevDayBtn: el("prev-day-btn"),
    nextDayBtn: el("next-day-btn"),
    orbitsBtn: el("orbits-btn"),
    labelsBtn: el("labels-btn"),
    effectsBtn: el("effects-btn"),
    soundBtn: el("sound-btn"),
    voiceBtn: el("voice-btn"),
    resetBtn: el("reset-btn"),
    settingsBtn: el("settings-btn"),
    settingsModal: el("settings-modal"),
    helpBtn: el("help-btn"),
    helpModal: el("help-modal"),
    overviewBtn: el("overview-btn"),
    missionCard: el("mission-card"),
    missionToggle: el("mission-toggle"),
    missionStep: el("mission-step"),
    missionTitle: el("mission-title"),
    missionBrief: el("mission-brief"),
    missionHint: el("mission-hint"),
    missionHintBtn: el("mission-hint-btn"),
    missionMeter: el("mission-meter"),
    detailCard: el("detail-card"),
    detailClose: el("detail-close"),
    detailPreviewImage: el("detail-preview-image"),
    detailName: el("detail-name"),
    detailEn: el("detail-en"),
    detailCategory: el("detail-category"),
    detailInfo: el("detail-info"),
    detailStory: el("detail-story"),
    detailQuiz: el("detail-quiz"),
    detailHighlight: el("detail-highlight"),
    detailPoints: el("detail-points"),
    pointsCount: el("points-count"),
    quizBtn: el("quiz-btn"),
    detailMoonsSection: el("detail-moons-section"),
    detailMoons: el("detail-moons"),
    detailOverview: el("detail-overview"),
    detailStats: el("detail-stats"),
    detailWeight: el("detail-weight"),
    detailFacts: el("detail-facts"),
    detailRead: el("detail-read"),
    tourBtn: el("tour-btn"),
    tourBar: el("tour-bar"),
    tourStep: el("tour-step"),
    tourCaption: el("tour-caption"),
    tourProgress: el("tour-progress"),
    tourPause: el("tour-pause"),
    compareBtn: el("compare-btn"),
    compareView: el("compare-view"),
    compareLabels: el("compare-labels"),
    comparePair: el("compare-pair"),
    compareLineup: el("compare-lineup"),
    compareHeadline: el("compare-headline"),
    compareDetail: el("compare-detail"),
    comparePicker: el("compare-picker"),
    codexBtn: el("codex-btn"),
    codexCount: el("codex-count"),
    codexModal: el("codex-modal"),
    codexBody: el("codex-body"),
    toasts: el("toasts"),
    loadingScreen: el("loading-screen"),
    loadingSub: el("loading-sub"),
    loadingProgress: el("loading-progress"),
    loadingBar: el("loading-bar"),
    loadingPercent: el("loading-percent"),
    startBtn: el("start-btn"),
    fatalError: el("fatal-error"),
    fatalErrorMessage: el("fatal-error-message"),
    reloadBtn: el("reload-btn"),
    liveStatus: el("live-status"),
  };

  let progress = null;
  let thumbnails = new Map();
  let labelLayer = null;
  let lastDateText = "";
  let lastSpeedKey = "";
  let selectedBodyId = null;
  let missionOpen = true;
  let missionHintOpen = false;
  let shownMissionId = null;
  const compareSelection = ["earth", "jupiter"];
  const compareLabelNodes = new Map();

  function thumbnail(id, size = 48) {
    const source = thumbnails.get(id);
    return source ? `<img src="${source}" alt="" width="${size}" height="${size}" draggable="false">` : "";
  }

  // ── 천체 목록 ───────────────────────────────────────────
  function buildRibbon() {
    elements.planetRibbon.innerHTML = [SUN, ...ORBITING_BODIES]
      .map(
        (body) =>
          `<button type="button" data-body="${body.id}" aria-pressed="false">` +
          `${thumbnail(body.id, 40)}<span>${body.name}</span></button>`,
      )
      .join("");
  }

  function syncRibbon() {
    const selected = selectedBodyId ? (findBody(selectedBodyId).parent ?? selectedBodyId) : null;
    for (const button of elements.planetRibbon.querySelectorAll("button")) {
      const active = button.dataset.body === selected;
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("has-badge", Boolean(progress) && hasBadge(progress, button.dataset.body));
      if (active) {
        // scrollIntoView는 페이지 전체를 밀 수 있어 목록 안에서만 가로로 옮긴다.
        const ribbon = elements.planetRibbon;
        ribbon.scrollLeft = button.offsetLeft - (ribbon.clientWidth - button.offsetWidth) / 2;
      }
    }
  }

  // ── 시간 ────────────────────────────────────────────────
  function buildSpeedControls() {
    elements.speedControls.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-speed]");
      if (button) actions.setSpeed(button.dataset.speed);
    });
  }

  function syncTime() {
    const dateText = currentDateLabel(state);
    if (dateText !== lastDateText) {
      elements.dateDisplay.textContent = dateText;
      lastDateText = dateText;
    }

    const speedKey = `${state.speedId}:${state.paused}`;
    if (speedKey === lastSpeedKey) return;
    lastSpeedKey = speedKey;
    const preset = SPEED_PRESETS.find((item) => item.id === state.speedId);
    elements.speedBadge.textContent = state.paused ? "멈춤" : preset.label;
    elements.pauseBtn.innerHTML = icon(state.paused ? "play" : "pause");
    elements.pauseBtn.setAttribute("aria-pressed", String(state.paused));
    elements.pauseBtn.setAttribute("aria-label", state.paused ? "시간 다시 흐르게 하기" : "시간 멈추기");
    for (const button of elements.speedControls.querySelectorAll("button[data-step]")) {
      const next = neighborSpeed(state, Number(button.dataset.step));
      button.disabled = !next;
      if (next) button.dataset.speed = next.id;
      else delete button.dataset.speed;
    }
  }

  // ── 정보 패널 ───────────────────────────────────────────
  function showView(name) {
    elements.detailInfo.classList.toggle("hidden", name !== "info");
    elements.detailStory.classList.toggle("hidden", name !== "story");
    elements.detailQuiz.classList.toggle("hidden", name !== "quiz");
    elements.detailCard.dataset.view = name;
  }

  function renderPoints() {
    const body = findBody(selectedBodyId);
    if (!body || !progress) return;
    const points = pointsOf(body.id);
    const found = foundCount(progress, body.id);
    elements.pointsCount.textContent = `${found}/${points.length}`;
    elements.detailPoints.innerHTML = points
      .map((point, index) => {
        const done = hasFound(progress, body.id, point.id);
        return (
          `<button type="button" class="point-row${done ? " is-found" : ""}" data-point="${point.id}">` +
          `<span class="point-row__mark">${done ? icon("check") : index + 1}</span>` +
          `<span class="point-row__text"><strong>${done ? point.title : "아직 모르는 곳"}</strong>${point.clue}</span>` +
          `${icon("next")}</button>`
        );
      })
      .join("");

    const scanned = isScanned(progress, body.id);
    const badge = hasBadge(progress, body.id);
    elements.quizBtn.disabled = !scanned;
    elements.quizBtn.classList.toggle("is-done", badge);
    elements.quizBtn.innerHTML = badge
      ? `${icon("badge")}배지를 받았어요 · 문제 다시 풀기`
      : scanned
        ? `${icon("star")}도전 문제 풀고 배지 받기`
        : `${icon("lock")}포인트를 모두 찾으면 문제가 열려요`;
  }

  function showDetail(body) {
    if (!body) return;
    selectedBodyId = body.id;
    elements.detailName.textContent = body.name;
    elements.detailEn.textContent = body.en;
    elements.detailCategory.textContent = body.category;
    elements.detailHighlight.textContent = body.highlight;
    elements.detailOverview.textContent = body.overview;
    elements.detailPreviewImage.src = thumbnails.get(body.id) ?? "";
    elements.detailStats.innerHTML = body.stats
      .map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`)
      .join("");
    elements.detailFacts.innerHTML = body.facts.map((fact) => `<li>${fact}</li>`).join("");
    elements.detailWeight.innerHTML =
      body.id === "earth"
        ? `${icon("weight")}<span>지구에서 잰 몸무게를 다른 천체와 비교해 보세요.</span>`
        : `${icon("weight")}<span>지구에서 ${CHILD_WEIGHT_KG}kg인 어린이는 여기서 <strong>약 ${weightOn(body.id, CHILD_WEIGHT_KG)}kg</strong>처럼 느껴요.</span>`;

    const family = MOONS.filter((moon) => moon.parent === body.id);
    const relatives = body.parent ? [findBody(body.parent)] : family;
    elements.detailMoonsSection.classList.toggle("hidden", relatives.length === 0);
    el("moons-title").textContent = body.parent ? "함께 도는 행성" : "큰 위성";
    elements.detailMoons.innerHTML = relatives
      .map((item) => `<button type="button" class="chip" data-body="${item.id}">${thumbnail(item.id, 32)}${item.name}</button>`)
      .join("");

    renderPoints();
    showView("info");
    elements.detailInfo.scrollTop = 0;
    elements.detailCard.classList.remove("hidden");
    elements.overviewBtn.classList.remove("hidden");
    elements.app.classList.add("is-focused");
    setMissionOpen(false);
    syncRibbon();
    announce(`${body.name}에 도착했어요. ${body.highlight}`);
  }

  function hideDetail() {
    selectedBodyId = null;
    elements.detailCard.classList.add("hidden");
    elements.overviewBtn.classList.add("hidden");
    elements.app.classList.remove("is-focused");
    setMissionOpen(true);
    syncRibbon();
  }

  function showStory(bodyId, point, { isNew }) {
    const points = pointsOf(bodyId);
    const remaining = points.length - foundCount(progress, bodyId);
    const scanned = remaining === 0;
    elements.detailStory.innerHTML =
      `<button type="button" class="text-btn" data-act="info">${icon("back")}정보로 돌아가기</button>` +
      `<p class="category">${isNew ? "새로운 발견! +10점" : "다시 보는 이야기"}</p>` +
      `<h2 class="story-title" tabindex="-1">${point.title}</h2>` +
      `<p class="story-text">${point.story}</p>` +
      `<div class="story-actions">` +
      `<button type="button" class="ghost-btn" data-act="read">${icon("voice")}읽어 주기</button>` +
      (scanned
        ? `<button type="button" class="primary-btn" data-act="quiz">${icon("star")}도전 문제 풀기</button>`
        : `<button type="button" class="primary-btn" data-act="more">다음 포인트 찾기 · ${remaining}곳 남음</button>`) +
      `</div>`;
    showView("story");
    renderPoints();
    elements.detailStory.querySelector(".story-title").focus({ preventScroll: true });
  }

  /** 도전 문제. 틀려도 점수를 잃지 않고 다시 고를 수 있다. */
  function showQuiz(bodyId) {
    const questions = quizOf(bodyId);
    let index = 0;

    function renderQuestion() {
      const question = questions[index];
      elements.detailQuiz.innerHTML =
        `<button type="button" class="text-btn" data-act="info">${icon("back")}그만 풀기</button>` +
        `<p class="category">도전 문제 ${index + 1} / ${questions.length}</p>` +
        `<h2 class="story-title" tabindex="-1">${question.q}</h2>` +
        `<div class="answer-list">${question.options
          .map((option, i) => `<button type="button" class="answer" data-answer="${i}">${option}</button>`)
          .join("")}</div>` +
        `<p class="answer-feedback" role="status"></p>`;
      elements.detailQuiz.querySelector(".story-title").focus({ preventScroll: true });
    }

    elements.detailQuiz.onclick = (event) => {
      const button = event.target.closest("button[data-answer]");
      if (!button) return;
      const question = questions[index];
      const feedback = elements.detailQuiz.querySelector(".answer-feedback");
      if (Number(button.dataset.answer) !== question.answer) {
        button.classList.add("is-wrong");
        button.disabled = true;
        feedback.textContent = "아쉬워요! 다시 한번 골라 보세요.";
        actions.playSound("retry");
        return;
      }
      button.classList.add("is-right");
      for (const other of elements.detailQuiz.querySelectorAll(".answer")) other.disabled = true;
      actions.playSound("correct");
      feedback.textContent = `정답이에요! ${question.why}`;
      const next = document.createElement("button");
      next.type = "button";
      next.className = "primary-btn";
      const last = index === questions.length - 1;
      next.innerHTML = last ? `${icon("badge")}배지 받기` : `다음 문제${icon("next")}`;
      next.addEventListener("click", () => {
        if (last) {
          actions.completeQuiz(bodyId);
        } else {
          index += 1;
          renderQuestion();
        }
      });
      elements.detailQuiz.appendChild(next);
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
    };

    renderQuestion();
    showView("quiz");
  }

  function showBadge(body, isNew) {
    elements.detailQuiz.innerHTML =
      `<div class="badge-award">` +
      `<div class="badge-medal">${thumbnail(body.id, 112)}<span>${icon("check")}</span></div>` +
      `<p class="category">${isNew ? "배지를 받았어요! +20점" : "모두 맞혔어요!"}</p>` +
      `<h2 class="story-title" tabindex="-1">${body.name} 박사</h2>` +
      `<p class="story-text">${body.name}의 비밀을 모두 알아냈어요.</p>` +
      `<button type="button" class="primary-btn" data-act="overview">다른 천체로 떠나기</button>` +
      `<button type="button" class="ghost-btn" data-act="info">조금 더 둘러보기</button></div>`;
    showView("quiz");
    elements.detailQuiz.querySelector(".story-title").focus({ preventScroll: true });
  }

  // ── 이름표와 탐사 포인트 ─────────────────────────────────
  function buildLabels() {
    labelLayer = createLabelLayer({
      layer: el("labels-layer"),
      state,
      onBody: (id) => actions.focusBody(id),
      onPoint: (bodyId, pointId) => actions.discover(bodyId, pointId),
    });
  }

  function updateLabels(scene) {
    labelLayer.update(scene, progress, {
      visible: state.mode !== "compare" && state.mode !== "intro",
      // 카메라가 날아가는 동안에는 누를 수 없는 위치에 떠 보이므로 숨긴다.
      markersVisible: state.mode === "explore" && !state.cameraMoving,
    });
    if (state.mode === "compare") updateCompareLabels(scene);
  }

  // ── 미션 ────────────────────────────────────────────────
  function setMissionOpen(open) {
    missionOpen = open;
    elements.missionCard.classList.toggle("is-collapsed", !open);
    elements.missionToggle.setAttribute("aria-expanded", String(open));
  }

  function renderMission() {
    const mission = currentMission(progress);
    elements.missionCard.classList.toggle("is-complete", !mission);
    if (!mission) {
      elements.missionStep.textContent = "모든 미션 완료";
      elements.missionTitle.textContent = "태양계 박사가 되었어요!";
      elements.missionBrief.textContent = "이제 자유롭게 우주를 여행해 보세요.";
      elements.missionMeter.classList.add("hidden");
      elements.missionHintBtn.classList.add("hidden");
      elements.missionHint.classList.add("hidden");
      return;
    }
    if (mission.id !== shownMissionId) {
      shownMissionId = mission.id;
      missionHintOpen = false;
    }
    elements.missionStep.textContent = `미션 ${MISSIONS.indexOf(mission) + 1} / ${MISSIONS.length}`;
    elements.missionTitle.textContent = mission.title;
    elements.missionBrief.textContent = mission.brief;
    elements.missionHint.textContent = mission.hint;
    elements.missionHint.classList.toggle("hidden", !missionHintOpen);
    elements.missionHintBtn.classList.toggle("hidden", missionHintOpen);
    const meter = missionMeter(mission, progress);
    const useful = meter !== null && meter.count > 1;
    elements.missionMeter.classList.toggle("hidden", !useful);
    if (useful) elements.missionMeter.firstElementChild.style.width = `${(meter.value / meter.count) * 100}%`;
  }

  // ── 도감 ────────────────────────────────────────────────
  function renderCodex() {
    const rank = rankOf(progress);
    const cards = ALL_BODIES.map((body) => {
      const total = pointsOf(body.id).length;
      const found = foundCount(progress, body.id);
      const badge = hasBadge(progress, body.id);
      const dots = Array.from({ length: total }, (_, i) => `<i class="${i < found ? "on" : ""}"></i>`).join("");
      const status = badge ? "배지 획득" : found ? `${found}/${total} 발견` : "탐험 전";
      return (
        `<button type="button" class="codex-card${badge ? " has-badge" : ""}${found || badge ? "" : " is-new"}" data-body="${body.id}">` +
        `${badge ? `<span class="codex-card__badge">${icon("check")}</span>` : ""}` +
        `${thumbnail(body.id, 76)}<strong>${body.name}</strong><span>${status}</span><span class="dots" aria-hidden="true">${dots}</span></button>`
      );
    }).join("");
    const missions = MISSIONS.map((mission, i) => {
      const done = progress.missions.includes(mission.id);
      return `<li class="${done ? "is-done" : ""}"><span>${done ? icon("check") : i + 1}</span>${mission.title}</li>`;
    }).join("");
    elements.codexBody.innerHTML =
      `<section class="rank"><div><span class="category">탐험가 등급</span><strong>${rank.name}</strong></div>` +
      `<div class="rank__points">${rank.points}점</div>` +
      `<div class="meter"><span class="meter__fill" style="width:${rank.ratio * 100}%"></span></div>` +
      `<p>${rank.next ? `${rank.next.min - rank.points}점을 더 모으면 '${rank.next.name}'가 돼요.` : "가장 높은 등급이에요. 정말 대단해요!"}` +
      ` 발견 ${totalFound(progress)}/${TOTAL_POINTS} · 배지 ${progress.badges.length}/${TOTAL_BADGES} · 미션 ${progress.missions.length}/${MISSIONS.length}</p></section>` +
      `<div class="codex-grid">${cards}</div><h3>미션 기록</h3><ol class="mission-log">${missions}</ol>`;
  }

  /** 기록이 바뀔 때마다 기록을 보여 주는 화면을 모두 맞춘다. */
  function syncProgress(next) {
    progress = next;
    elements.codexCount.textContent = `${progress.badges.length}/${TOTAL_BADGES}`;
    renderMission();
    syncRibbon();
    labelLayer.syncMarkers(progress);
    if (selectedBodyId) renderPoints();
    if (elements.codexModal.open) renderCodex();
  }

  // ── 투어 ────────────────────────────────────────────────
  function showTour({ index, total, text, paused }) {
    elements.tourBar.classList.remove("hidden");
    elements.app.classList.add("is-touring");
    elements.tourStep.textContent = `우주 투어 ${index + 1} / ${total}`;
    if (elements.tourCaption.textContent !== text) elements.tourCaption.textContent = text;
    elements.tourPause.innerHTML = icon(paused ? "play" : "pause");
    elements.tourPause.setAttribute("aria-label", paused ? "투어 계속하기" : "투어 멈추기");
    el("tour-prev").disabled = index === 0;
    el("tour-next").setAttribute("aria-label", index === total - 1 ? "투어 마치기" : "다음 천체");
  }

  function setTourProgress(ratio) {
    elements.tourProgress.style.transform = `scaleX(${ratio})`;
  }

  function hideTour() {
    elements.tourBar.classList.add("hidden");
    elements.app.classList.remove("is-touring");
  }

  // ── 크기 비교 ───────────────────────────────────────────
  function buildComparePicker() {
    elements.comparePicker.innerHTML = ALL_BODIES.map(
      (body) => `<button type="button" data-body="${body.id}" aria-pressed="false">${thumbnail(body.id, 44)}<span>${body.name}</span></button>`,
    ).join("");
  }

  function syncCompare(kind) {
    const pair = kind === "pair";
    elements.comparePair.setAttribute("aria-pressed", String(pair));
    elements.compareLineup.setAttribute("aria-pressed", String(!pair));
    elements.comparePicker.classList.toggle("hidden", !pair);
    if (pair) {
      const { headline, detail } = compareSizes(...compareSelection);
      elements.compareHeadline.textContent = headline;
      elements.compareDetail.textContent = detail;
    } else {
      elements.compareHeadline.textContent = "행성들의 진짜 크기예요";
      elements.compareDetail.textContent = "왼쪽의 거대한 빛이 태양이에요. 너무 커서 끝부분만 보여요.";
    }
    for (const button of elements.comparePicker.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(compareSelection.includes(button.dataset.body)));
    }
  }

  function showCompare(show) {
    elements.compareView.classList.toggle("hidden", !show);
    elements.app.classList.toggle("is-comparing", show);
    if (show) elements.comparePair.focus({ preventScroll: true });
    else elements.compareBtn.focus({ preventScroll: true });
  }

  /** 비교 장면이 상단 바와 아래 도구에 가리지 않도록 실제 높이를 잰다. */
  function compareInsets() {
    const app = elements.app.getBoundingClientRect();
    const bar = elements.app.querySelector(".topbar").getBoundingClientRect();
    const panel = elements.compareView.querySelector(".compare__panel").getBoundingClientRect();
    return { top: bar.bottom - app.top + 12, bottom: app.bottom - panel.top };
  }

  function updateCompareLabels(scene) {
    const anchors = scene.compare.anchors();
    const live = new Set(anchors.map((anchor) => anchor.id));
    for (const [id, node] of compareLabelNodes) {
      if (live.has(id)) continue;
      node.remove();
      compareLabelNodes.delete(id);
    }
    anchors.forEach((anchor, i) => {
      let node = compareLabelNodes.get(anchor.id);
      if (!node) {
        node = document.createElement("span");
        node.textContent = anchor.name;
        elements.compareLabels.appendChild(node);
        compareLabelNodes.set(anchor.id, node);
      }
      // 이름이 이어 붙는 좁은 화면에서는 한 칸씩 엇갈려 놓는다.
      const stagger = anchors.length > 2 && scene.renderer.domElement.clientWidth < 900 && i % 2 ? 20 : 0;
      node.style.transform = `translate3d(${anchor.x.toFixed(1)}px, ${(anchor.y + stagger).toFixed(1)}px, 0) translate(-50%, 0)`;
    });
  }

  // ── 알림 ────────────────────────────────────────────────
  function toast({ kind, title, text }) {
    const node = document.createElement("div");
    node.className = `toast toast--${kind}`;
    node.innerHTML = `<span class="toast__icon">${icon(kind)}</span><span><strong>${title}</strong>${text}</span>`;
    elements.toasts.appendChild(node);
    window.setTimeout(() => {
      node.classList.add("is-leaving");
      window.setTimeout(() => node.remove(), 320);
    }, TOAST_MS);
  }

  function announce(message) {
    elements.liveStatus.textContent = message;
  }

  // ── 설정과 대화 상자 ────────────────────────────────────
  function syncToggles(settings) {
    elements.orbitsBtn.setAttribute("aria-pressed", String(state.showOrbits));
    elements.labelsBtn.setAttribute("aria-pressed", String(state.showLabels));
    elements.effectsBtn.setAttribute("aria-pressed", String(state.effects));
    if (!settings) return;
    elements.soundBtn.setAttribute("aria-pressed", String(settings.sound));
    elements.voiceBtn.setAttribute("aria-pressed", String(settings.voice));
  }

  function openHelp() {
    elements.settingsModal.close();
    elements.helpModal.showModal();
  }

  function openDate() {
    elements.dateInput.value = dateFromSimulationDays(state.days).toISOString().slice(0, 10);
    elements.dateModal.showModal();
  }

  let resetArmed = false;
  function armReset(armed) {
    resetArmed = armed;
    elements.resetBtn.textContent = armed ? "정말 지울까요? 한 번 더 누르면 모두 지워져요" : "탐험 기록 지우기";
  }

  // ── 로딩/오류 ───────────────────────────────────────────
  function setLoadingProgress(loaded, total, name) {
    const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
    elements.loadingBar.style.width = `${Math.round(ratio * 100)}%`;
    if (name) elements.loadingPercent.textContent = `${Math.round(ratio * 100)}%`;
  }

  /** 준비가 끝나면 시작 화면으로 바뀐다. 시작 버튼이 소리를 켜는 첫 조작이 된다. */
  function finishLoading() {
    const returning = progress.visited.length > 0;
    if (returning) {
      const rank = rankOf(progress);
      elements.loadingSub.textContent = `${rank.name}님, 다시 만나서 반가워요! 배지를 ${progress.badges.length}개 모았어요.`;
    }
    elements.startBtn.textContent = returning ? "이어서 탐험하기" : "탐험 시작";
    elements.loadingProgress.classList.add("hidden");
    elements.startBtn.classList.remove("hidden");
    elements.loadingScreen.classList.add("loading-screen--ready");
    elements.startBtn.addEventListener(
      "click",
      () => {
        elements.loadingScreen.classList.add("loading-screen--done");
        elements.app.classList.remove("is-intro");
        window.setTimeout(() => elements.loadingScreen.classList.add("hidden"), 700);
        actions.begin();
      },
      { once: true },
    );
  }

  function showFatalError(message) {
    elements.loadingScreen.classList.add("hidden");
    elements.fatalErrorMessage.textContent = message;
    elements.fatalError.classList.remove("hidden");
  }

  /** 표면 지도를 모두 읽은 뒤 천체 초상으로 만드는 화면을 채운다. */
  function setThumbnails(next) {
    thumbnails = next;
    buildRibbon();
    buildComparePicker();
  }

  // ── 이벤트 ──────────────────────────────────────────────
  function bind() {
    elements.planetRibbon.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-body]");
      if (button) actions.focusBody(button.dataset.body);
    });
    elements.pauseBtn.addEventListener("click", () => actions.togglePause());
    elements.prevDayBtn.addEventListener("click", () => actions.stepDays(-10));
    elements.nextDayBtn.addEventListener("click", () => actions.stepDays(10));
    elements.dateBtn.addEventListener("click", openDate);
    elements.todayBtn.addEventListener("click", () => {
      actions.goToday();
      elements.dateModal.close();
    });
    elements.dateForm.addEventListener("submit", () => actions.goToDate(elements.dateInput.value));

    elements.orbitsBtn.addEventListener("click", () => actions.toggleOrbits());
    elements.labelsBtn.addEventListener("click", () => actions.toggleLabels());
    elements.effectsBtn.addEventListener("click", () => actions.toggleEffects());
    elements.soundBtn.addEventListener("click", () => actions.toggleSetting("sound"));
    elements.voiceBtn.addEventListener("click", () => actions.toggleSetting("voice"));
    elements.settingsBtn.addEventListener("click", () => {
      armReset(false);
      elements.settingsModal.showModal();
    });
    elements.helpBtn.addEventListener("click", openHelp);
    elements.resetBtn.addEventListener("click", () => {
      if (!resetArmed) {
        armReset(true);
        return;
      }
      armReset(false);
      elements.settingsModal.close();
      actions.resetProgress();
    });

    elements.missionToggle.addEventListener("click", () => setMissionOpen(!missionOpen));
    elements.missionHintBtn.addEventListener("click", () => {
      missionHintOpen = true;
      renderMission();
    });

    elements.overviewBtn.addEventListener("click", () => actions.overview());
    elements.detailClose.addEventListener("click", () => actions.overview());
    elements.detailPoints.addEventListener("click", (event) => {
      const row = event.target.closest("button[data-point]");
      if (!row) return;
      const point = row.dataset.point;
      if (hasFound(progress, selectedBodyId, point)) actions.discover(selectedBodyId, point);
      else actions.facePoint(selectedBodyId, point);
    });
    elements.detailMoons.addEventListener("click", (event) => {
      const chip = event.target.closest("button[data-body]");
      if (chip) actions.focusBody(chip.dataset.body);
    });
    elements.quizBtn.addEventListener("click", () => actions.startQuiz(selectedBodyId));
    elements.detailRead.addEventListener("click", () => {
      const body = findBody(selectedBodyId);
      actions.read(`${body.name}. ${body.highlight} ${body.overview}`);
    });
    elements.detailCard.addEventListener("click", (event) => {
      const act = event.target.closest("button[data-act]")?.dataset.act;
      if (act === "info" || act === "more") actions.closeStory();
      if (act === "more") {
        const next = pointsOf(selectedBodyId).find((point) => !hasFound(progress, selectedBodyId, point.id));
        if (next) actions.facePoint(selectedBodyId, next.id);
      }
      if (act === "quiz") actions.startQuiz(selectedBodyId);
      if (act === "overview") actions.overview();
      if (act === "read") {
        const story = elements.detailStory;
        actions.read(`${story.querySelector(".story-title").textContent}. ${story.querySelector(".story-text").textContent}`);
      }
    });

    elements.tourBtn.addEventListener("click", () => actions.startTour());
    el("tour-prev").addEventListener("click", () => actions.stepTour(-1));
    el("tour-next").addEventListener("click", () => actions.stepTour(1));
    elements.tourPause.addEventListener("click", () => actions.toggleTourPause());
    el("tour-stop").addEventListener("click", () => actions.stopTour());

    elements.compareBtn.addEventListener("click", () => actions.openCompare());
    el("compare-close").addEventListener("click", () => actions.closeCompare());
    elements.comparePair.addEventListener("click", () => actions.setCompare("pair", compareSelection));
    elements.compareLineup.addEventListener("click", () => actions.setCompare("lineup", compareSelection));
    elements.comparePicker.addEventListener("click", (event) => {
      const id = event.target.closest("button[data-body]")?.dataset.body;
      if (!id || compareSelection.includes(id)) return;
      // 먼저 고른 쪽부터 바뀐다.
      compareSelection.shift();
      compareSelection.push(id);
      actions.setCompare("pair", compareSelection);
    });

    elements.codexBtn.addEventListener("click", () => {
      renderCodex();
      elements.codexModal.showModal();
      elements.codexBody.scrollTop = 0;
    });
    elements.codexBody.addEventListener("click", (event) => {
      const card = event.target.closest("button[data-body]");
      if (!card) return;
      elements.codexModal.close();
      actions.focusBody(card.dataset.body);
    });

    for (const modal of document.querySelectorAll("dialog.modal")) {
      modal.addEventListener("click", (event) => {
        if (event.target === modal || event.target.closest("[data-close]")) modal.close();
      });
    }
    elements.app.addEventListener("click", (event) => {
      if (event.target.closest("button") && !event.target.closest(".answer")) actions.playSound("tap");
    });
    elements.reloadBtn.addEventListener("click", () => window.location.reload());
  }

  hydrateIcons(document);
  elements.app.classList.add("is-intro");
  buildSpeedControls();
  buildLabels();
  bind();
  syncTime();
  syncToggles();

  return {
    syncTime,
    syncToggles,
    syncProgress,
    showDetail,
    hideDetail,
    showInfo: () => showView("info"),
    showStory,
    showQuiz,
    showBadge,
    updateLabels,
    showTour,
    setTourProgress,
    hideTour,
    showCompare,
    syncCompare,
    compareSelection,
    compareInsets,
    setThumbnails,
    setLoadingProgress,
    finishLoading,
    showFatalError,
    toast,
    announce,
    isDialogOpen: () => document.querySelector("dialog[open]") !== null,
    detailView: () => elements.detailCard.dataset.view,
  };
}
