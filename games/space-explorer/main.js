// 태양계 3D 탐험대 — 앱 엔트리
// 상태, 카메라 연출, 탐사 진행, UI, 상호작용, 렌더 루프를 연결한다.

import * as THREE from "three";

import { createAudio } from "./audio.js";
import { TOUR_STOPS, findPoint } from "./content.js";
import { createUiController } from "./controls.js";
import { DEFAULT_SPEED_ID, OBSERVE_SPEED_ID } from "./data.js";
import { attachSceneInteractions } from "./interactions.js";
import { applyEvent, clearProgress, createProgress, hasFound, loadProgress, saveProgress } from "./progress.js";
import { createSolarScene } from "./renderer.js";
import { daysSinceJ2000 } from "./simulation.js";
import { createAppState } from "./state.js";
import {
  advanceSimulation,
  clearFollow,
  resetToToday,
  setDays,
  setFollow,
  setSpeed,
  stepDays as advanceDays,
  toggleEffects,
  toggleLabels,
  toggleOrbits,
  togglePaused,
} from "./state.js";
import { createThumbnails } from "./thumbnails.js";

/** 전체보기에서 가로 폭에 맞추는 궤도 반지름(해왕성 바깥). */
const OVERVIEW_RADIUS = 168;
const OVERVIEW_ELEVATION = (33 * Math.PI) / 180;
const INTRO_BODY = "saturn";
const SETTINGS_KEY = "aiden_space_explorer_settings_v1";
const TRAVEL_SAVE_SECONDS = 2;
/** 읽는 속도에 맞춘 투어 장면 길이(초). */
const TOUR_BASE_SECONDS = 5;
const TOUR_SECONDS_PER_LETTER = 0.13;

const state = createAppState();
const canvas = document.getElementById("space-canvas");
const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

let scene = null;
let ui = null;
let interactions = null;
let cameraTween = null;
let uiTimer = 0;
let performanceWindow = { elapsed: 0, frames: 0 };
let lowPerformanceWindows = 0;
let lastFrameTime = performance.now();
let ready = false;
let viewShiftKey = "";
let progress = createProgress();
let settings = { sound: true, voice: false };
let travelDays = 0;
let travelTimer = 0;
let tour = null;
/** 가까이 가기 전 속도. 전체보기로 돌아오면 되돌린다. */
let overviewSpeedId = null;
let storyOpen = false;
let interacting = false;

state.mode = "intro";

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function loadSettings() {
  try {
    const saved = JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? "null");
    return { sound: saved?.sound !== false, voice: saved?.voice === true };
  } catch {
    return { sound: true, voice: false };
  }
}

function saveSettings() {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* 저장하지 못해도 이번 화면에서는 그대로 적용된다. */
  }
}

settings = loadSettings();
progress = storage() ? loadProgress(storage()) : createProgress();
const audio = createAudio({ enabled: settings.sound });

function speak(text) {
  window.AidenReadAloud?.speak(text);
}

function stopSpeaking() {
  window.AidenReadAloud?.cancel();
}

/** 탐사 행동을 기록하고 미션·등급 알림까지 처리한다. */
function track(event) {
  const result = applyEvent(progress, event);
  if (!result.changed) return result;
  if (storage()) saveProgress(storage(), progress);
  ui.syncProgress(progress);
  if (result.mission) {
    audio.play("celebrate");
    ui.toast({ kind: "mission", title: "미션 완료! +20점", text: result.mission.title });
  }
  if (result.rankUp) {
    ui.toast({ kind: "badge", title: "등급이 올랐어요", text: `이제 '${result.rankUp.name}'예요!` });
  }
  return result;
}

function syncViewShift() {
  if (!scene) return;
  const narrow = window.innerWidth <= 700;
  const wide = window.innerWidth > 980;
  const focused = Boolean(state.followId);
  // 모바일: 하단 시트 위로 장면을 올린다. 와이드: 우측 정보 카드 왼쪽으로 장면을 민다.
  const portrait = window.innerHeight > window.innerWidth;
  const shift =
    state.mode === "intro"
      ? portrait
        ? { x: 0, y: 0.16 }
        : { x: -0.2, y: 0 }
      : !focused || state.mode === "tour"
        ? { x: 0, y: focused ? 0.04 : 0 }
        : narrow || (portrait && !wide)
          ? { x: 0, y: narrow ? 0.21 : 0.24 }
          : wide
            ? { x: 0.12, y: 0.02 }
            : { x: 0.17, y: 0.02 };
  const key = `${shift.x.toFixed(3)}:${shift.y.toFixed(3)}`;
  if (key === viewShiftKey) return;
  viewShiftKey = key;
  scene.setViewShift(shift);
}

const followPrevious = new THREE.Vector3();
const scratchOffset = new THREE.Vector3();
const poleScratch = new THREE.Vector3();
const sunFacingScratch = new THREE.Vector3();
const tangentScratch = new THREE.Vector3();
const scratchTarget = new THREE.Vector3();
const pointPosition = new THREE.Vector3();
const pointNormal = new THREE.Vector3();
const stepRotation = new THREE.Quaternion();

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function overviewPosition() {
  if (!scene) return new THREE.Vector3(0, 150, 250);
  const camera = scene.camera;
  const tanVertical = Math.tan((camera.fov * Math.PI) / 360);
  const tanHorizontal = tanVertical * (camera.aspect || 1);
  // 카메라에 가까운 궤도 앞쪽이 더 크게 보이는 것까지 넣어 가로 폭에 맞춘다.
  const fitted = OVERVIEW_RADIUS * Math.sqrt(1 / (tanHorizontal * tanHorizontal) + 1) * 1.02;
  // 세로 화면에서는 안쪽 행성이 점이 되지 않도록 바깥 궤도 일부를 화면 밖에 둔다.
  const distance = Math.max(230, Math.min(520, fitted));
  return new THREE.Vector3(
    0,
    distance * Math.sin(OVERVIEW_ELEVATION),
    distance * Math.cos(OVERVIEW_ELEVATION),
  );
}

/** 천체를 중심으로 도는 카메라 이동. 방향은 구면으로 보간해 천체를 뚫고 지나가지 않는다. */
function flyToOffset(body, toOffset, duration) {
  const fromOffset = scene.camera.position.clone().sub(body.position);
  cameraTween = {
    kind: "focus",
    fromLength: fromOffset.length(),
    toLength: toOffset.length(),
    fromDirection: fromOffset.normalize(),
    rotation: new THREE.Quaternion().setFromUnitVectors(fromOffset, toOffset.clone().normalize()),
    fromTarget: scene.controls.target.clone().sub(body.position),
    elapsed: 0,
    duration: reducedMotion ? 0.02 : duration,
  };
  followPrevious.copy(body.position);
}

function viewingDistance(body) {
  const base = body.data.focusDistance ?? Math.max(body.radius * 4.2, 6);
  // 좁은 화면에서는 천체가 화면을 가득 채우지 않도록 조금 더 멀리서 본다.
  const { aspect } = scene.camera;
  const ringRoom = body.data.ringTexture ? 1.22 : 1;
  return base * ringRoom * (aspect < 1 ? 1.65 : aspect < 1.4 ? 1.1 : 1);
}

/** 낮과 밤의 경계가 화면에 남도록 태양 쪽에서 비껴선 자리. */
function framingOffset(id, body) {
  const pole = scene.getBodyPole(id, poleScratch);
  const sunDirection = body.position.lengthSq() > 1e-6
    ? sunFacingScratch.copy(body.position).multiplyScalar(-1).normalize()
    : sunFacingScratch.set(0, 0.35, 1).normalize();
  const tangent = tangentScratch.crossVectors(sunDirection, pole);
  if (tangent.lengthSq() < 1e-3) tangent.set(0, 0, 1);
  tangent.normalize();
  const poleWeight = body.data.ringTexture ? 0.42 : 0.26;
  return scratchOffset
    .copy(sunDirection)
    .multiplyScalar(1)
    .addScaledVector(tangent, 1.15)
    .addScaledVector(pole, poleWeight)
    .normalize()
    .multiplyScalar(viewingDistance(body))
    .clone();
}

function followBody(id, duration) {
  const body = scene.getBody(id);
  setFollow(state, id);
  scene.setOrbitHighlight(id, { focused: true });
  scene.setFocusMode(true, id);
  if (overviewSpeedId === null) {
    overviewSpeedId = state.speedId;
    const wasPaused = state.paused;
    setSpeed(state, OBSERVE_SPEED_ID);
    state.paused = wasPaused;
  }
  flyToOffset(body, framingOffset(id, body), duration);
  syncViewShift();
  ui.syncTime();
  return body;
}

function flyToOverview(duration) {
  clearFollow(state);
  scene.controls.minDistance = 3.2;
  scene.setFocusMode(false);
  scene.setOrbitHighlight(null);
  if (overviewSpeedId !== null) {
    const wasPaused = state.paused;
    // 가까이 있는 동안 직접 바꾼 속도는 존중한다.
    if (state.speedId === OBSERVE_SPEED_ID) setSpeed(state, overviewSpeedId);
    state.paused = wasPaused;
    overviewSpeedId = null;
  }
  cameraTween = {
    kind: "overview",
    fromPosition: scene.camera.position.clone(),
    fromTarget: scene.controls.target.clone(),
    toPosition: overviewPosition(),
    toTarget: new THREE.Vector3(0, 0, 0),
    elapsed: 0,
    duration: reducedMotion ? 0.02 : duration,
  };
  syncViewShift();
  ui.syncTime();
}

function showTourStop() {
  const stop = TOUR_STOPS[tour.index];
  followBody(stop.body, 2.6);
  tour.elapsed = 0;
  tour.duration = TOUR_BASE_SECONDS + stop.text.length * TOUR_SECONDS_PER_LETTER;
  ui.showTour({ index: tour.index, total: TOUR_STOPS.length, text: stop.text, paused: tour.paused });
  audio.play("travel");
  if (settings.voice) speak(stop.text);
}

const actions = {
  /** 시작 화면에서 탐험 화면으로 넘어간다. */
  begin() {
    if (!scene || state.mode !== "intro") return;
    audio.start();
    state.mode = "explore";
    flyToOverview(3.2);
    canvas.focus({ preventScroll: true });
    ui.announce("태양계 탐험을 시작해요. 행성을 눌러 가까이에서 관찰해 보세요.");
  },

  focusBody(id) {
    if (!scene || !ready || !scene.getBody(id)) return;
    actions.returnToExplore();
    if (state.mode !== "explore") return;
    actions.closeStory();
    const body = followBody(id, 1.7);
    audio.play("travel");
    ui.showDetail(body.data);
    track({ type: "visit", body: id });
  },

  overview() {
    if (!scene || state.mode !== "explore") return;
    actions.closeStory();
    flyToOverview(1.6);
    ui.hideDetail();
    ui.announce("태양계 전체 보기로 돌아왔어요.");
  },

  /** 탐사 포인트가 정면에 오도록 천체 둘레를 돈다. */
  facePoint(bodyId, pointId) {
    const point = findPoint(bodyId, pointId);
    const body = scene?.getBody(bodyId);
    if (!point || !body || state.followId !== bodyId) return;
    scene.getPointPosition(bodyId, point, pointPosition, pointNormal);
    if (point.ring) pointNormal.addScaledVector(scene.getBodyPole(bodyId, poleScratch), 0.8).normalize();
    flyToOffset(body, pointNormal.clone().multiplyScalar(viewingDistance(body)), 1.3);
  },

  /** 탐사 포인트를 눌렀을 때. 시간을 잠시 붙잡아 포인트가 돌아가 버리지 않게 한다. */
  discover(bodyId, pointId) {
    const point = findPoint(bodyId, pointId);
    if (!point || state.mode !== "explore") return;
    const isNew = !hasFound(progress, bodyId, pointId);
    storyOpen = true;
    actions.facePoint(bodyId, pointId);
    if (isNew) audio.play("discover");
    track({ type: "discover", body: bodyId, point: pointId });
    ui.showStory(bodyId, point, { isNew });
    if (settings.voice) speak(`${point.title}. ${point.story}`);
  },

  closeStory() {
    storyOpen = false;
    stopSpeaking();
    ui.showInfo();
  },

  startQuiz(bodyId) {
    stopSpeaking();
    storyOpen = true;
    ui.showQuiz(bodyId);
  },

  completeQuiz(bodyId) {
    const { changed } = track({ type: "badge", body: bodyId });
    audio.play("celebrate");
    ui.showBadge(scene.getBody(bodyId).data, changed);
  },

  /** 투어나 크기 비교 중이면 정리하고 탐험 상태로 돌아온다. */
  returnToExplore() {
    if (state.mode === "tour") actions.stopTour({ stay: true });
    if (state.mode === "compare") actions.closeCompare();
  },

  startTour() {
    if (!scene || !ready) return;
    actions.returnToExplore();
    if (state.mode !== "explore") return;
    actions.closeStory();
    ui.hideDetail();
    state.mode = "tour";
    tour = { index: 0, elapsed: 0, duration: 1, paused: false };
    showTourStop();
  },

  stepTour(step) {
    if (!tour) return;
    const next = tour.index + step;
    if (next < 0) return;
    if (next >= TOUR_STOPS.length) {
      actions.stopTour();
      track({ type: "tour" });
      return;
    }
    tour.index = next;
    showTourStop();
  },

  toggleTourPause() {
    if (!tour) return;
    tour.paused = !tour.paused;
    if (tour.paused) stopSpeaking();
    ui.showTour({
      index: tour.index,
      total: TOUR_STOPS.length,
      text: TOUR_STOPS[tour.index].text,
      paused: tour.paused,
    });
  },

  stopTour({ stay = false } = {}) {
    if (!tour) return;
    tour = null;
    stopSpeaking();
    state.mode = "explore";
    ui.hideTour();
    if (!stay) flyToOverview(2);
  },

  openCompare() {
    if (!scene || !ready || state.mode === "compare") return;
    if (state.mode === "tour") actions.stopTour();
    if (state.mode !== "explore") return;
    actions.closeStory();
    state.mode = "compare";
    scene.setCompareActive(true);
    ui.showCompare(true);
    actions.setCompare("pair", ui.compareSelection);
  },

  setCompare(kind, selection) {
    if (kind === "pair") {
      scene.compare.setPair(...selection);
      track({ type: "compare", bodies: [...selection] });
    } else {
      scene.compare.setLineup();
    }
    ui.syncCompare(kind);
    scene.compare.setInsets(ui.compareInsets());
  },

  closeCompare() {
    if (state.mode !== "compare") return;
    state.mode = "explore";
    scene.setCompareActive(false);
    ui.showCompare(false);
  },

  read(text) {
    speak(text);
  },

  playSound(name) {
    audio.play(name);
  },

  toggleSetting(key) {
    settings[key] = !settings[key];
    if (key === "sound") audio.setEnabled(settings.sound);
    if (key === "voice" && !settings.voice) stopSpeaking();
    saveSettings();
    ui.syncToggles(settings);
  },

  resetProgress() {
    if (storage()) clearProgress(storage());
    progress = createProgress();
    travelDays = 0;
    ui.syncProgress(progress);
    ui.announce("탐험 기록을 지웠어요. 처음부터 다시 시작해요.");
  },

  togglePause() {
    togglePaused(state);
    ui.syncTime();
    ui.announce(state.paused ? "시간을 멈췄어요." : "시간이 다시 흘러요.");
  },

  setSpeed(presetId) {
    setSpeed(state, presetId);
    ui.syncTime();
    ui.announce("시간 속도를 바꿨어요.");
  },

  stepDays(delta) {
    advanceDays(state, delta);
    ui.syncTime();
    ui.announce(`${Math.abs(delta)}일 ${delta > 0 ? "뒤" : "전"} 날짜로 이동했어요.`);
  },

  goToday() {
    resetToToday(state);
    ui.syncTime();
    ui.announce("오늘 날짜로 돌아왔어요.");
  },

  goToDate(isoDate) {
    setDays(state, daysSinceJ2000(`${isoDate}T12:00:00Z`));
    ui.syncTime();
    ui.toast({ kind: "calendar", title: "시간 여행 도착!", text: "그날의 행성 자리를 살펴보세요." });
  },

  toggleOrbits() {
    toggleOrbits(state);
    scene?.setOrbitsVisible(state.showOrbits);
    ui.syncToggles();
    ui.announce(state.showOrbits ? "궤도선을 켰어요." : "궤도선을 껐어요.");
  },

  toggleLabels() {
    toggleLabels(state);
    ui.syncToggles();
    ui.announce(state.showLabels ? "이름표를 켰어요." : "이름표를 껐어요.");
  },

  toggleEffects() {
    toggleEffects(state);
    scene?.setBloomEnabled(state.effects);
    ui.syncToggles();
    ui.announce(state.effects ? "빛 번짐 효과를 켰어요." : "빛 번짐 효과를 껐어요.");
  },
};

function updateCamera(dt) {
  if (!scene) return;
  const camera = scene.camera;
  const controls = scene.controls;

  if (cameraTween) {
    cameraTween.elapsed += dt;
    const progress = Math.min(1, cameraTween.elapsed / Math.max(0.01, cameraTween.duration));
    const eased = easeInOutCubic(progress);

    if (cameraTween.kind === "focus") {
      const body = scene.getBody(state.followId);
      if (!body) {
        cameraTween = null;
        return;
      }
      stepRotation.identity().slerp(cameraTween.rotation, eased);
      // 거리는 비율로 줄여야 멀리서 다가올 때 끝이 급하지 않다.
      const length = cameraTween.fromLength * (cameraTween.toLength / cameraTween.fromLength) ** eased;
      scratchTarget.copy(cameraTween.fromDirection).applyQuaternion(stepRotation).multiplyScalar(length);
      camera.position.copy(body.position).add(scratchTarget);
      // 시선이 어긋난 양을 남은 거리에 맞춰 줄여야 날아가는 동안 천체가 화면 밖으로 나가지 않는다.
      const drift = (1 - eased) ** 2 * Math.min(1, length / cameraTween.fromLength);
      controls.target.copy(body.position).addScaledVector(cameraTween.fromTarget, drift);
      followPrevious.copy(body.position);
    } else {
      camera.position.lerpVectors(cameraTween.fromPosition, cameraTween.toPosition, eased);
      controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, eased);
    }

    if (progress >= 1) cameraTween = null;
    return;
  }

  if (state.followId) {
    const body = scene.getBody(state.followId);
    if (!body) return;
    scratchTarget.copy(body.position).sub(followPrevious);
    camera.position.add(scratchTarget);
    controls.target.copy(body.position);
    followPrevious.copy(body.position);
    // 추적 중에는 천체 표면까지 충분히 다가갈 수 있게 최소 거리를 천체 크기에 맞춘다.
    const minDistance = body.data.parent ? body.radius * 2.1 : Math.max(2.4, body.radius * 1.35);
    if (controls.minDistance !== minDistance) controls.minDistance = minDistance;
  }
}

/** 느린 기기에서는 빛 번짐을 끄고, 그래도 느리면 해상도를 한 번 더 낮춘다. */
function monitorPerformance(dt) {
  if (reducedMotion && !state.effects) return;
  performanceWindow.elapsed += dt;
  performanceWindow.frames += 1;
  if (performanceWindow.elapsed < 1.4) return;

  const fps = performanceWindow.frames / performanceWindow.elapsed;
  performanceWindow = { elapsed: 0, frames: 0 };

  if (fps < 27) {
    lowPerformanceWindows += 1;
  } else {
    lowPerformanceWindows = 0;
  }

  if (lowPerformanceWindows >= 3) {
    lowPerformanceWindows = 0;
    if (state.effects) {
      actions.toggleEffects();
      scene?.setPixelRatioCap(1.25);
      ui.announce("화면이 부드러워지도록 빛 번짐 효과를 자동으로 줄였어요.");
    } else {
      scene?.setPixelRatioCap(1);
    }
  }
}

function updateTour(dt) {
  if (!tour || tour.paused) return;
  tour.elapsed += dt;
  ui.setTourProgress(Math.min(1, tour.elapsed / tour.duration));
  if (tour.elapsed >= tour.duration) actions.stepTour(1);
}

/** 흘러간 시간을 모아 두었다가 한 번에 기록한다. */
function trackTravel(days, dt) {
  travelDays += days;
  travelTimer += dt;
  if (travelTimer < TRAVEL_SAVE_SECONDS) return;
  travelTimer = 0;
  if (travelDays >= 1) {
    track({ type: "travel", days: travelDays });
    travelDays = 0;
  }
}

function updateExploration(dt) {
  const before = state.days;
  if (!storyOpen) advanceSimulation(state, dt);
  if (state.mode === "explore") trackTravel(state.days - before, dt);
  scene.update(state.days, state.paused ? 0 : dt, { focused: Boolean(state.followId), hold: storyOpen });
  updateTour(dt);
  updateCamera(dt);
  // 시작 화면에서는 토성 둘레를 천천히 돈다.
  scene.controls.autoRotate = !reducedMotion && !interacting && (state.mode === "intro" || state.mode === "tour");
  scene.controls.update(dt);
}

function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  if (scene && !document.hidden) {
    if (state.mode === "compare") scene.compare.update(dt);
    else updateExploration(dt);
    scene.render();
    state.cameraMoving = cameraTween !== null;
    ui.updateLabels(scene);
    monitorPerformance(dt);

    uiTimer += dt;
    if (uiTimer >= 0.12) {
      ui.syncTime();
      uiTimer = 0;
    }
  }

  requestAnimationFrame(frame);
}

function bindKeyboard() {
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const tag = target?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable;
    if (typing) return;

    if (event.key === "Escape") {
      // 열린 대화 상자는 브라우저가 Esc로 닫는다.
      if (ui.isDialogOpen()) return;
      if (state.mode === "compare") actions.closeCompare();
      else if (state.mode === "tour") actions.stopTour();
      else if (storyOpen) actions.closeStory();
      else if (state.followId) actions.overview();
      return;
    }

    if (state.mode !== "explore" || ui.isDialogOpen()) return;
    if (tag === "BUTTON" || tag === "A") return;

    if (event.code === "Space") {
      event.preventDefault();
      actions.togglePause();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      actions.stepDays(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      actions.stepDays(-1);
    }
  });
}

function bindResize() {
  const onResize = () => {
    if (!scene) return;
    scene.resize();
    viewShiftKey = "";
    syncViewShift();
    if (state.mode === "compare") scene.compare.setInsets(ui.compareInsets());
    if (state.followId) {
      const body = scene.getBody(state.followId);
      if (!cameraTween) flyToOffset(body, framingOffset(state.followId, body), 0.4);
    } else if (!cameraTween) {
      scene.camera.position.copy(overviewPosition());
      scene.controls.target.set(0, 0, 0);
      scene.controls.update();
    }
  };
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("orientationchange", onResize, { passive: true });
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(onResize);
    observer.observe(document.getElementById("space-app"));
  }
  return onResize;
}

async function boot() {
  ui = createUiController({ state, actions });

  if (!canvas) {
    ui.showFatalError("화면을 준비하지 못했어요. 새로고침을 눌러 주세요.");
    return;
  }

  const loadingStartedAt = performance.now();

  try {
    scene = await createSolarScene({
      canvas,
      onTextureProgress: (loaded, total, name) => ui.setLoadingProgress(loaded, total, name),
    });
  } catch (error) {
    console.error("[space-explorer] scene init failed", error);
    ui.showFatalError(
      "3D 우주선을 띄우지 못했어요. WebGL을 지원하는 최신 브라우저인지 확인한 뒤 새로고침을 눌러 주세요.",
    );
    return;
  }

  scene.update(state.days, 0);
  scene.setOrbitsVisible(state.showOrbits);
  scene.setBloomEnabled(state.effects);

  // 시작 화면은 토성 곁에서 열린다.
  const introBody = scene.getBody(INTRO_BODY);
  setFollow(state, INTRO_BODY);
  scene.setOrbitHighlight(INTRO_BODY, { focused: true });
  scene.setFocusMode(true);
  scene.camera.position.copy(introBody.position).add(framingOffset(INTRO_BODY, introBody));
  scene.controls.target.copy(introBody.position);
  followPrevious.copy(introBody.position);
  scene.controls.autoRotateSpeed = 0.35;
  scene.controls.update();
  syncViewShift();
  ui.setThumbnails(createThumbnails(scene.maps));

  const minimumLoadingTime = 520;
  const elapsed = performance.now() - loadingStartedAt;
  if (elapsed < minimumLoadingTime) {
    await new Promise((resolve) => window.setTimeout(resolve, minimumLoadingTime - elapsed));
  }

  ui.syncProgress(progress);
  ui.finishLoading();
  ui.syncTime();
  ui.syncToggles(settings);
  bindResize();
  bindKeyboard();

  interactions = attachSceneInteractions({
    canvas,
    camera: scene.camera,
    controls: scene.controls,
    raycast: (event) => scene.raycastFromEvent(event),
    onPick: (id) => {
      // 크기 비교 중에는 화면에 보이지 않는 탐험 장면을 누른 셈이 된다.
      if (state.mode !== "compare") actions.focusBody(id);
    },
    onHover: (id) => {
      if (!state.followId) scene.setOrbitHighlight(id);
    },
    onUserInteract: () => {
      cameraTween = null;
    },
  });

  scene.controls.addEventListener("start", () => {
    cameraTween = null;
    interacting = true;
  });
  scene.controls.addEventListener("end", () => {
    interacting = false;
  });
  scene.controls.enabled = true;

  document.addEventListener("visibilitychange", () => {
    lastFrameTime = performance.now();
    if (document.hidden) stopSpeaking();
  });

  ready = true;
  lastFrameTime = performance.now();
  requestAnimationFrame(frame);

  // 디버그/확장용 최소 노출 (테스트와 개발자 도구에서 확인)
  window.__spaceExplorer = {
    state,
    scene,
    ui,
    actions,
    getProgress: () => progress,
    speedPreset: DEFAULT_SPEED_ID,
    detach: () => interactions?.detach(),
  };
}

boot();
