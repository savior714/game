/**
 * 실행: node games/origami/test_fold_motion.mjs
 *
 * 접기 "과정"이 화면에서 실제로 보이는지 수치로 고정한다.
 *
 * 배경(2026-12-28): 76° 탑다운 시선에서는 주름선을 축으로 일어서는 플랩이 거의
 * 모서리로 보여, 뒤집기 6단계는 중간 프레임에서 종이가 완전히 사라졌고(면적 0%)
 * valley/crease는 19~21%까지 줄었다(접히는 과정이 사라지고 결과만 툭 나타남).
 * 카메라 틸트-인과 접는 방향 정렬, 단계 사이 연속 피팅으로 고친 뒤(최소 26%,
 * 평균 50%) 아래 계약을 시험으로 고정한다.
 *
 * 계약:
 *  1. 단계가 바뀌는 순간 카메라(스케일·중심·각도)가 튀지 않는다(연속), 그리고 접기
 *     단계의 중간 자세에서 이동 플랩이 화면에서 사라지지 않는다(정규화 면적 ≥ 20%).
 *  2. 한 단계 안에서 카메라가 프레임마다 급하게 움직이지 않고, 종이는 어떤 진행도에서도
 *     무대 밖으로 나가지 않는다.
 *  3. 동작 줄이기(reducedMotion)에서는 카메라 연출을 끄되 접기 자체는 남긴다.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const C = require(path.join(__dirname, 'core.js'));
const S = require(path.join(__dirname, 'scene.js'));

const STAGE = 480;
const FOLD_ACTIONS = new Set([
  'valley', 'mountain', 'crease', 'turnOver', 'squashOrOpen', 'reverseFold'
]);

function polyArea(points) {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    a += points[j].x * points[i].y - points[i].x * points[j].y;
  }
  return Math.abs(a / 2);
}

function scene(model, stepIndex, progress, opts) {
  return S.buildScene(model, stepIndex, progress, Object.assign({
    width: STAGE, height: STAGE
  }, opts || {}));
}

/** 카메라 스케일을 걷어낸(정규화한) 이동 플랩 투영 면적 */
function movingFlapArea(sc) {
  const raw = sc.polygons
    .filter(function (p) { return p.isMovingFlap; })
    .reduce(function (sum, p) { return sum + polyArea(p.points); }, 0);
  return raw / (sc.camera.scale * sc.camera.scale);
}

function cameraSnapshot(sc) {
  return {
    scale: sc.camera.scale,
    cx: sc.camera.cx,
    cy: sc.camera.cy,
    pitch: sc.camera.pitchDeg,
    yaw: sc.camera.yawDeg
  };
}

// --- 1. 단계 사이 카메라 연속성 + 중간 자세 가시성 ---
let worstBoundary = { value: 0, at: '' };
const visibility = [];

for (const model of C.MODELS) {
  for (let i = 0; i < model.steps.length; i++) {
    const step = model.steps[i];
    const actionType = step.action.type;

    // 1-a. 단계 경계: (i, t=1) 의 카메라 == (i+1, t=0) 의 카메라
    const endCam = cameraSnapshot(scene(model, i, 1, { reducedMotion: false }));
    const nextCam = cameraSnapshot(scene(model, i + 1, 0, { reducedMotion: false }));
    const jump = Math.max(
      Math.abs(endCam.scale - nextCam.scale) / Math.max(1, endCam.scale),
      Math.abs(endCam.cx - nextCam.cx) / STAGE,
      Math.abs(endCam.cy - nextCam.cy) / STAGE,
      Math.abs(endCam.pitch - nextCam.pitch) / 90,
      Math.abs(endCam.yaw - nextCam.yaw) / 90
    );
    if (jump > worstBoundary.value) {
      worstBoundary = { value: jump, at: `${model.id} ${i}→${i + 1} (${actionType})` };
    }

    // 1-b. 접기 단계 중간 자세에서 이동 플랩이 실제로 보이는가
    if (!FOLD_ACTIONS.has(actionType)) continue;
    const restArea = movingFlapArea(scene(model, i, 0, { reducedMotion: true }));
    if (restArea <= 0) continue;
    const midArea = movingFlapArea(scene(model, i, 0.5, { reducedMotion: false }));
    const ratio = midArea / restArea;
    visibility.push({ key: `${model.id} ${i} ${actionType}`, ratio: ratio });
    assert.ok(
      ratio >= 0.2,
      `${model.id} ${i}단계(${actionType}) 중간 자세에서 플랩이 사라짐: ` +
        `투영 면적 ${(ratio * 100).toFixed(1)}% (>= 20% 필요)`
    );
  }
}

assert.ok(
  worstBoundary.value < 0.002,
  `단계 전환 순간 카메라가 튐: ${(worstBoundary.value * 100).toFixed(2)}% @ ${worstBoundary.at}`
);
console.log(
  `✓ 1. 단계 경계 카메라 연속(최대 변화 ${(worstBoundary.value * 100).toFixed(3)}% @ ${worstBoundary.at || '없음'})`
);

visibility.sort(function (a, b) { return a.ratio - b.ratio; });
const meanVisibility = visibility.reduce(function (s, v) { return s + v.ratio; }, 0) / visibility.length;
assert.ok(
  meanVisibility >= 0.4,
  `접기 중간 자세 평균 가시성 부족: ${(meanVisibility * 100).toFixed(0)}% (>= 40% 필요)`
);
console.log(
  `✓ 2. 접기 중간 자세 플랩 가시성: 최소 ${(visibility[0].ratio * 100).toFixed(0)}% ` +
    `(${visibility[0].key}), 평균 ${(meanVisibility * 100).toFixed(0)}% — 42단계 전 구간`
);

// --- 2. 프레임 간 카메라 급이동·무대 이탈 검사 ---
let worstScaleStep = { value: 0, at: '' };
let worstPan = { value: 0, at: '' };
let worstOverflow = { value: -Infinity, at: '' };

for (const model of C.MODELS) {
  for (let i = 0; i <= model.steps.length; i++) {
    let prev = null;
    for (let k = 0; k <= 60; k++) {
      const t = k / 60;
      const sc = scene(model, i, t, { reducedMotion: false });
      const cam = cameraSnapshot(sc);

      if (prev) {
        const dScale = Math.abs(cam.scale - prev.scale) / Math.max(1, prev.scale);
        const dPan = Math.hypot(cam.cx - prev.cx, cam.cy - prev.cy);
        if (dScale > worstScaleStep.value) {
          worstScaleStep = { value: dScale, at: `${model.id} ${i} t=${t.toFixed(2)}` };
        }
        if (dPan > worstPan.value) {
          worstPan = { value: dPan, at: `${model.id} ${i} t=${t.toFixed(2)}` };
        }
      }
      prev = cam;

      for (const poly of sc.polygons) {
        for (const p of poly.points) {
          const over = Math.max(-p.x, p.x - STAGE, -p.y, p.y - STAGE);
          if (over > worstOverflow.value) {
            worstOverflow = { value: over, at: `${model.id} ${i} t=${t.toFixed(2)}` };
          }
        }
      }
    }
  }
}

assert.ok(
  worstScaleStep.value < 0.06,
  `한 프레임에 카메라 스케일이 급변: ${(worstScaleStep.value * 100).toFixed(1)}% @ ${worstScaleStep.at}`
);
assert.ok(
  worstPan.value < 14,
  `한 프레임에 화면 중심이 급이동: ${worstPan.value.toFixed(1)}px @ ${worstPan.at}`
);
assert.ok(
  worstOverflow.value < 0,
  `종이가 무대 밖으로 나감: ${worstOverflow.value.toFixed(1)}px @ ${worstOverflow.at}`
);
console.log(
  `✓ 3. 프레임당 카메라 변화 스케일 ${(worstScaleStep.value * 100).toFixed(1)}% ` +
    `(@ ${worstScaleStep.at}) / 중심 ${worstPan.value.toFixed(1)}px, 무대 이탈 0px`
);

// --- 3. 동작 줄이기: 카메라 연출만 끄고 접기는 남긴다 ---
for (const model of C.MODELS) {
  for (let i = 0; i < model.steps.length; i++) {
    const rest = scene(model, i, 0, { reducedMotion: true });
    const mid = scene(model, i, 0.5, { reducedMotion: true });
    assert.equal(
      mid.camera.pitchDeg.toFixed(6), rest.camera.pitchDeg.toFixed(6),
      `${model.id} ${i}단계: 동작 줄이기에서 카메라가 기울어짐`
    );
    assert.equal(
      mid.camera.yawDeg.toFixed(6), rest.camera.yawDeg.toFixed(6),
      `${model.id} ${i}단계: 동작 줄이기에서 카메라가 돌아감`
    );
    // 접기 자체(종이 자세)는 진행도에 따라 달라져야 한다.
    const midMeshArea = mid.polygons.reduce(function (s, p) { return s + polyArea(p.points); }, 0);
    const restMeshArea = rest.polygons.reduce(function (s, p) { return s + polyArea(p.points); }, 0);
    assert.ok(
      Math.abs(midMeshArea - restMeshArea) > 1,
      `${model.id} ${i}단계: 동작 줄이기에서 접기 자세가 변하지 않음`
    );
  }
}
console.log('✓ 4. 동작 줄이기: 카메라 연출 0, 종이 접기 진행은 유지');

console.log('\n🎉 접기 애니메이션 가시성·연속성 계약 4종 통과!\n');
