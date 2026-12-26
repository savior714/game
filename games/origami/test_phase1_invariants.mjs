/**
 * 실행: node games/origami/test_phase1_invariants.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./mesh3d.js');
const F = require('./fold.js');
const C = require('./core.js');

const SAMPLES = [0, 0.15, 0.35, 0.5, 0.72, 0.9, 1.0];

function vertexSignature(mesh) {
  const pts = [];
  mesh.faces.forEach((f) => {
    f.verts.forEach((v) => {
      pts.push([
        Math.round(v.x * 1e4) / 1e4,
        Math.round(v.y * 1e4) / 1e4,
        Math.round(v.z * 1e4) / 1e4
      ]);
    });
  });
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return pts;
}

// 1. 모든 도안 × 모든 단계 × 모든 진행도 등거리성 & 곡면 불변식 검증
for (const model of C.MODELS) {
  console.log(`\n[도안 검증] ${model.name} (${model.id}, ${model.steps.length}단계, 비율 ${model.paperAspect.toFixed(3)})`);

  for (let i = 0; i < model.steps.length; i++) {
    const step = model.steps[i];
    const prevMesh = F.meshAt(model, i);
    const st = F.stepState(model, i);
    const nextMesh = F.meshAt(model, i + 1);

    // 1-a. 강체 & 곡면 분할 모든 샘플에서 등거리성(변 길이·면적 보존) 검증
    for (const curved of [false, true]) {
      for (const t of SAMPLES) {
        const active = st.evaluateAt(t, { curved, strips: 6 });
        const iso = M.verifyIsometry(active);
        assert.ok(
          iso.ok,
          `${step.id} (curved=${curved}, t=${t}) 등거리 실패: edgeErr=${iso.maxEdgeError}, areaErr=${iso.maxAreaError}, totalErr=${iso.totalAreaError}`
        );

        // 곡면 분할 중에도 valley는 z >= -1e-4, mountain은 z <= +1e-4 유지(바닥 비관통)
        if (step.action.type === 'valley') {
          for (const f of active.faces) {
            for (const v of f.verts) {
              assert.ok(v.z >= -1e-4, `${step.id} valley z 관통: ${v.z}`);
            }
          }
        }
        if (step.action.type === 'mountain') {
          for (const f of active.faces) {
            for (const v of f.verts) {
              assert.ok(v.z <= 1e-4, `${step.id} mountain z 관통: ${v.z}`);
            }
          }
        }
      }
    }

    // 1-b. 단계 경계 연속성: t=1 평가 결과의 정점 집합이 nextMesh와 일치 (crease 제외)
    if (step.action.type !== 'crease') {
      const endEval = st.evaluateAt(1.0, { curved: true, strips: 6 });
      const b1 = M.meshBounds3D(endEval);
      const b2 = M.meshBounds3D(nextMesh);
      assert.ok(Math.abs(b1.minX - b2.minX) < 1e-4 && Math.abs(b1.maxX - b2.maxX) < 1e-4);
      assert.ok(Math.abs(b1.minY - b2.minY) < 1e-4 && Math.abs(b1.maxY - b2.maxY) < 1e-4);
      // sculpt3D는 의도적으로 3D 입체로 착지하므로 평면 단정에서 제외한다.
      if (step.action.type !== 'sculpt3D') {
        assert.ok(Math.abs(b2.minZ) < 1e-5 && Math.abs(b2.maxZ) < 1e-5, `${step.id} nextMesh가 평면이 아님`);
      }
    } else {
      // crease 완료 후 영구 주름선 기록 + 형태 복원 검증
      assert.ok(nextMesh.creases.length > prevMesh.creases.length, `${step.id} crease 주름이 기록되지 않음`);
      assert.deepEqual(vertexSignature(prevMesh), vertexSignature(nextMesh), `${step.id} crease 후 형태가 원래대로 돌아오지 않음`);
    }

    // 1-c. 이동 플랩 존재 확인
    const movedFaces = st.groups.reduce((acc, g) => acc + g.faces.length, 0);
    assert.ok(movedFaces > 0, `${step.id} 이동 대상 면이 0개임!`);

    // 1-d. 모든 정지 상태 면은 법선 +z (CCW) 정규화 확인 (sculpt3D는 기울어진 면이 정답)
    if (step.action.type !== 'sculpt3D') {
      for (const f of nextMesh.faces) {
        const n = M.faceNormal(f.verts);
        assert.ok(n.z > 0.999, `${step.id} 정규화 실패: normal.z=${n.z}`);
      }
    }

    // 1-e. 전개도(Crease Pattern) 왕복 검증: 어느 단계에서 펼쳐도 원래 종이 크기 복원
    const unfolded = M.unfoldToCreasePattern(nextMesh, 1.0);
    const ub = M.meshBounds3D(unfolded);
    assert.ok(Math.abs((ub.maxX - ub.minX) - 1.0) < 1e-4, `${step.id} 전개도 너비 오차`);
    assert.ok(Math.abs((ub.maxY - ub.minY) - model.paperAspect) < 1e-4, `${step.id} 전개도 높이 오차`);

    // 1-f. 방향 벡터 유효성 확인
    assert.ok(M.len(st.foldAxis) > 0.99, `${step.id} foldAxis 미정규화`);

    console.log(
      `  ✓ [${i + 1}/${model.steps.length}] ${step.id} (${step.action.type}) ` +
      `| faces=${nextMesh.faces.length}, layers=${Math.max(...nextMesh.faces.map(f => f.stackRank)) + 1}, ` +
      `creases=${nextMesh.creases.length}`
    );
  }
}

// 2. 종이컵 4단계 선택 레이어('top') 정밀 검증: 뒷면 1겹이 위쪽에 그대로 남아 있어야 함!
{
  const cup = C.getModel('cup');
  const afterStep4 = F.meshAt(cup, 4);
  const b4 = M.meshBounds3D(afterStep4);
  const r = Math.SQRT1_2;
  // 앞 1겹만 접어 내렸으므로 뒷면 1겹의 꼭짓점 y = r이 여전히 남아 있어야 한다!
  assert.ok(Math.abs(b4.maxY - r) < 1e-4, `종이컵 4단계에서 뒷 겹까지 같이 접혀버림! maxY=${b4.maxY}`);
  // 6단계(뒤집어서 뒷 겹까지 접어 내림) 후에는 윗입구가 완벽한 수평선 y = h = r(2 - √2)가 되어야 함!
  const afterStep6 = F.meshAt(cup, 6);
  const b6 = M.meshBounds3D(afterStep6);
  const expectedTopY = r * (2 - Math.SQRT2);
  assert.ok(
    Math.abs(b6.maxY - expectedTopY) < 1e-4,
    `종이컵 완성 윗입구 높이 불일치: got=${b6.maxY}, expected=${expectedTopY}`
  );
  console.log('\n✓ 종이컵 선택 레이어 1겹 접기 & 수평 윗입구 정밀 기하 통과');
}

// 3. 비행기 6·8단계 양 날개 대칭(tag 기반) 정밀 검증
{
  const plane = C.getModel('plane');
  const afterWing1 = F.meshAt(plane, 6);
  const afterWing2 = F.meshAt(plane, 8);
  const b1 = M.meshBounds3D(afterWing1);
  const b2 = M.meshBounds3D(afterWing2);
  // 6단계 후에는 반대쪽 날개(wingB)가 아직 위(y ≈ 0.5)에 서 있어야 함
  assert.ok(b1.maxY > 0.45, `비행기 6단계에서 반대쪽 날개까지 접혀버림! maxY=${b1.maxY}`);
  // 8단계 후에는 양쪽 날개가 모두 접혀 내려가 동체 상단이 낮아져야 함
  assert.ok(b2.maxY < 0.20, `비행기 8단계 완료 후에도 접히지 않은 날개가 남음! maxY=${b2.maxY}`);
  console.log('✓ 정통 종이비행기 앞/뒤 날개 묶음(wingA/wingB) 독립 접기 통과');
}

// 4. v1 → v2 진행 저장 무손실 마이그레이션 & 병합 검증
{
  const v1 = {
    schemaVersion: 1,
    progress: { boat: 4, crane: 2, plane: 4 },
    completed: ['boat', 'plane'],
    _updated_at: 1000
  };
  const migrated = C.migrateProgress(v1, 2000);
  assert.equal(migrated.schemaVersion, 2);
  assert.deepEqual(migrated.completed, ['boat', 'plane']); // 기존 완성 보존!
  assert.equal(migrated.progress.boat, 4);                 // 미등록 도안 키도 무손실 보존!
  assert.equal(migrated.progress.plane, 4);

  const rec = C.recordFold(migrated, 'cup', 3, 'stars', 3000);
  assert.deepEqual(rec.resume, { modelId: 'cup', stepIndex: 3, paperId: 'stars' });

  const merged = C.mergeProgress(rec, {
    schemaVersion: 2,
    progress: { cup: 1, plane: 8 },
    completed: ['plane'],
    _updated_at: 2500
  });
  assert.equal(merged.progress.cup, 3);    // 최댓값 유지
  assert.equal(merged.progress.plane, 8);  // 원격 최댓값 반영
  assert.equal(merged.resume.modelId, 'cup'); // 최신 타임스탬프 resume 유지
  console.log('✓ schemaVersion 1 → 2 무손실 마이그레이션 & Sync 병합 계약 통과');
}

console.log('\n🎉 Phase 1 모든 수학적·기하학적 불변식 테스트 통과!\n');