/**
 * 실행: node games/origami/test_phase2_scene.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('./core.js');
const S = require('./scene.js');
const A = require('./art.js');
const R = require('./render-canvas.js');

const STAGE_W = 480;
const STAGE_H = 480;
const SAMPLES = [0, 0.25, 0.5, 0.75, 1.0];

// Node 스모크용 경량 Canvas 2D Mock
function createMockCanvas(w = STAGE_W, h = STAGE_H) {
  const calls = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt',
    globalAlpha: 1, shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    save() { calls.push('save'); },
    restore() { calls.push('restore'); },
    setTransform() {},
    transform() {},
    beginPath() { calls.push('beginPath'); },
    closePath() {},
    moveTo(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y), 'moveTo NaN'); },
    lineTo(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y), 'lineTo NaN'); },
    arc() {},
    clip() {},
    fill() { calls.push('fill'); },
    stroke() { calls.push('stroke'); },
    fillRect() { calls.push('fillRect'); },
    drawImage() { calls.push('drawImage'); },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; }
  };
  return {
    width: w,
    height: h,
    style: {},
    _calls: calls,
    getContext() { return ctx; }
  };
}

// 1. 모든 도안 × 모든 단계 × 모든 진행도: 투영 경계·BSP 정렬·그림자·SVG 유효성 검증
for (const model of C.MODELS) {
  const paper = C.PAPERS.find((p) => p.id === model.defaultPaper) || C.PAPERS[0];
  console.log(`\n[씬/렌더 검증] ${model.name} (${model.steps.length}단계)`);

  for (let i = 0; i < model.steps.length; i++) {
    const step = model.steps[i];

    for (const t of SAMPLES) {
      const scene = S.buildScene(model, i, t, { width: STAGE_W, height: STAGE_H });

      // 1-a. 모든 투영 정점이 무대 상자 안 유지 & 유한 수치 확인
      assert.ok(scene.polygons.length > 0, `${step.id} 폴리곤 0개`);
      for (const poly of scene.polygons) {
        assert.ok(Number.isFinite(poly.shade) && poly.shade > 0.5 && poly.shade < 1.3);
        for (const pt of poly.points) {
          assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), `${step.id} 투영 NaN`);
          assert.ok(
            pt.x >= -12 && pt.x <= STAGE_W + 12 && pt.y >= -12 && pt.y <= STAGE_H + 12,
            `${step.id} (t=${t}) 무대 이탈: (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`
          );
        }
      }

      // 1-b. BSP 가림 순서 수학 검증: valley 플랩은 바탕 뒤(나중에), mountain 플랩은 바탕 앞(먼저)
      if (t === 0.5 && (step.action.type === 'valley' || step.action.type === 'mountain')) {
        const baseIndices = [];
        const flapIndices = [];
        scene.polygons.forEach((p, idx) => {
          if (p.isMovingFlap) flapIndices.push(idx);
          else baseIndices.push(idx);
        });
        assert.ok(baseIndices.length > 0 && flapIndices.length > 0);
        if (step.action.type === 'valley') {
          assert.ok(
            Math.min(...flapIndices) > Math.max(...baseIndices),
            `${step.id} valley 플랩이 바탕 뒤에 가려짐!`
          );
          // 1-c. valley t=0.5에서 실시간 투사 그림자 생성 검증
          assert.ok(scene.castShadows.length > 0, `${step.id} 투사 그림자 미생성`);
        } else {
          assert.ok(
            Math.max(...flapIndices) < Math.min(...baseIndices),
            `${step.id} mountain 플랩이 바탕 위로 튀어나옴!`
          );
        }
      }
    }

    // 1-d. 대기 상태(t=0) 요시자와 가이드 존재 & 정적 SVG 유효성 검증
    const svg = A.renderStepSVG(model, i, 0, paper, { width: STAGE_W, height: STAGE_H, includeBackground: true });
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), `${step.id} SVG 구조 오류`);
    assert.ok(!svg.includes('NaN') && !svg.includes('undefined'), `${step.id} SVG에 NaN/undefined 포함`);
    assert.ok(svg.includes('data-layer="guides"'), `${step.id} 가이드 레이어 누락`);
    assert.ok(svg.includes('<path '), `${step.id} 안내 화살표 누락`);

    // 1-e. plane 2단계 이후에는 1단계의 영구 주름선(crease memory)이 면 위에 투영되어야 함
    if (model.id === 'plane' && i === 1) {
      const s2 = S.buildScene(model, 1, 0, { width: STAGE_W, height: STAGE_H });
      const totalCreases = s2.polygons.reduce((acc, p) => acc + p.creases.length, 0);
      assert.ok(totalCreases > 0, 'plane 1단계 영구 주름선이 2단계 면에 투영되지 않음');
    }

    console.log(`  ✓ [${i + 1}/${model.steps.length}] ${step.id} (${step.action.type}) 투영·BSP·그림자·SVG 통과`);
  }

  // 1-f. 완성 뷰 & 전개도(Crease Pattern) 펼침 + 360도 턴테이블 각도 검증
  for (const yaw of [0, 45, 135, 225, 315]) {
    const turnScene = S.buildScene(model, model.steps.length, 0, {
      width: STAGE_W, height: STAGE_H, pitchDeg: 55, yawDeg: yaw
    });
    assert.ok(turnScene.polygons.length > 0);
  }
  const unfoldScene = S.buildScene(model, model.steps.length, 0, {
    width: STAGE_W, height: STAGE_H, unfoldT: 1.0
  });
  assert.ok(unfoldScene.polygons.some((p) => p.creases.length > 0), `${model.id} 전개도에 주름선이 없음`);
}

// 2. Canvas 2D 렌더러: 10종 색종이(단색 + 4종 패턴) 전체 드로우 + 다림질 글로우 스모크 검증
{
  const mockCanvas = createMockCanvas();
  const renderer = R.createRenderer(mockCanvas, {
    offscreenFactory: (w, h) => createMockCanvas(w, h)
  });
  renderer.resize(STAGE_W, STAGE_H, 2);

  const plane = C.getModel('plane');
  for (const paper of C.PAPERS) {
    const scene = S.buildScene(plane, 1, 0.5, {
      width: STAGE_W, height: STAGE_H, ironingProgress: 0.5
    });
    renderer.render(scene, paper);
  }
  assert.ok(mockCanvas._calls.includes('drawImage'), '오프스크린 한지 텍스처 매핑 미실행');
  assert.ok(mockCanvas._calls.includes('fill'), '폴리곤 드로우 미실행');
  console.log(`\n✓ Canvas 2D 렌더러 10종 색종이 텍스처·음영·그림자·다림질 스모크 통과 (호출 ${mockCanvas._calls.length}건)`);
}

// 3. 직접 플랩 잡기 히트 테스트 검증
{
  const cup = C.getModel('cup');
  const sc = S.buildScene(cup, 0, 0, { width: STAGE_W, height: STAGE_H, idlePhase: 1.0 });
  // cup 1단계는 아래쪽 절반이 이동 플랩이므로 하단 중앙 근처를 찍으면 히트되어야 함
  assert.equal(S.hitTestMovingFlap(sc, STAGE_W / 2, STAGE_H * 0.65), true);
  assert.equal(S.hitTestMovingFlap(sc, STAGE_W / 2, STAGE_H * 0.28), false);
  console.log('✓ 직접 플랩 잡기(hitTestMovingFlap) 검증 통과');
}

console.log('\n🎉 Phase 2 모든 3D 씬·렌더러·SVG 가이드 테스트 통과!\n');