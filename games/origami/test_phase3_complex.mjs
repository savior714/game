/**
 * 실행: node games/origami/test_phase3_complex.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./mesh3d.js');
const F = require('./fold.js');
const C = require('./core.js');
const S = require('./scene.js');
const A = require('./art.js');

const SAMPLES = [0, 0.2, 0.5, 0.8, 1.0];
let totalStepsVerified = 0;

for (const model of C.MODELS) {
  const paper = C.PAPERS.find((p) => p.id === model.defaultPaper) || C.PAPERS[0];
  console.log(`\n[정통 도안 검증] ${model.name} (${model.id}, ${model.steps.length}단계, 챕터 ${model.chapters.length}개)`);

  for (let i = 0; i < model.steps.length; i++) {
    const step = model.steps[i];
    const st = F.stepState(model, i);
    const nextMesh = F.meshAt(model, i + 1);

    // 1. 모든 진행도 샘플에서 수학적 등거리성(변 길이·면적 오차 < 1e-4) 검증
    for (const t of SAMPLES) {
      const active = st.evaluateAt(t, { curved: true, strips: 6 });
      const iso = M.verifyIsometry(active);
      assert.ok(
        iso.ok,
        `${step.id} (${step.action.type}, t=${t}) 등거리 실패: edgeErr=${iso.maxEdgeError}, areaErr=${iso.maxAreaError}, totalErr=${iso.totalAreaError}`
      );
    }

    // 2. 투영 씬 및 정적 SVG 무결성 검증
    const scMid = S.buildScene(model, i, 0.5, { width: 480, height: 480 });
    assert.ok(scMid.polygons.length > 0, `${step.id} 투영 폴리곤 0개`);
    for (const poly of scMid.polygons) {
      for (const pt of poly.points) {
        assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), `${step.id} 투영 NaN`);
      }
    }

    const svg = A.renderStepSVG(model, i, 0, paper, { width: 480, height: 480 });
    assert.ok(svg.startsWith('<svg ') && !svg.includes('NaN'), `${step.id} SVG 오류`);

    // 3. 전개도 왕복 검증
    const unfolded = M.unfoldToCreasePattern(nextMesh, 1.0);
    const ub = M.meshBounds3D(unfolded);
    assert.ok(Math.abs((ub.maxX - ub.minX) - 1.0) < 1e-3, `${step.id} 전개도 너비 오차`);
    assert.ok(Math.abs((ub.maxY - ub.minY) - model.paperAspect) < 1e-3, `${step.id} 전개도 높이 오차`);

    totalStepsVerified++;
    console.log(
      `  ✓ [${i + 1}/${model.steps.length}] ${step.id} (${step.action.type}${st.subType ? ':' + st.subType : ''}) ` +
      `| faces=${nextMesh.faces.length}`
    );
  }

  // 4. 최종 sculpt3D 완성 메쉬가 실제 3D 입체 깊이(zSpan > 0.08)를 가지는지 검증!
  const finalMesh = F.meshAt(model, model.steps.length);
  const fb = M.meshBounds3D(finalMesh);
  const zSpan = fb.maxZ - fb.minZ;
  assert.ok(
    zSpan > 0.08,
    `${model.id} 최종 완성 메쉬가 평면임! zSpan=${zSpan}`
  );
  console.log(`  ★ 3D 입체 완성 깊이 검증 통과: zSpan=${zSpan.toFixed(3)} (손그림 치트 없음!)`);
}

console.log(`\n🎉 Phase 3 정통 4도안 총 ${totalStepsVerified}단계 3D 등거리·입체 완성 테스트 전부 통과!\n`);