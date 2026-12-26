/**
 * 실행: node games/origami/test_phase5_sync_migration.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('./core.js');
const FX = require('./finale-fx.js');
const GS = require('./guardian-summary.js');

// 1. v1 → v2 무손실 마이그레이션 (기존 완성 기록 손실 0건)
{
  const legacyV1 = {
    schemaVersion: 1,
    progress: { boat: 4, crane: 2, plane: 4 },
    completed: ['boat', 'plane'],
    _updated_at: 10000
  };
  const v2 = C.migrateProgress(legacyV1, 20000);
  assert.equal(v2.schemaVersion, 2);
  assert.deepEqual(v2.completed, ['boat', 'plane']);
  assert.equal(v2.progress.boat, 4);
  assert.equal(v2.progress.crane, 2);
  assert.equal(v2.progress.plane, 4);
  assert.equal(v2.progress.cup, 0);
  console.log('✓ 1. v1 → v2 무손실 마이그레이션 통과');
}

// 2. 되감기(재시도)해도 최댓값 progress 불변 + resume은 현재 단계 추적
{
  let st = C.emptyState(1000);
  st = C.recordFold(st, 'crane', 7, 'stars', 2000);
  assert.equal(st.progress.crane, 7);
  assert.deepEqual(st.resume, { modelId: 'crane', stepIndex: 7, paperId: 'stars' });

  // 아이가 3단계로 되감아 다시 접어도 최고 진행도는 7 유지!
  st = C.recordFold(st, 'crane', 3, 'stars', 3000);
  assert.equal(st.progress.crane, 7);
  assert.deepEqual(st.resume, { modelId: 'crane', stepIndex: 3, paperId: 'stars' });

  // 마지막 15단계 완성 시 resume 해제 + completed/gallery 등록
  st = C.recordFold(st, 'crane', 15, 'stars', 4000);
  assert.equal(st.progress.crane, 15);
  assert.equal(st.resume, null);
  assert.ok(st.completed.includes('crane'));
  assert.equal(st.gallery.length, 1);
  assert.deepEqual(st.gallery[0], { modelId: 'crane', paperId: 'stars', completedAt: 4000 });
  console.log('✓ 2. 최댓값 진행 불변 + 중간 저장(resume) 자동 해제 + 갤러리 등록 통과');
}

// 3. v2 기기 A ↔ v1 구버전 기기 B 양방향 Sync 병합 무손실 검증
{
  const deviceA = C.recordFold(C.emptyState(1000), 'cup', 7, 'sky', 5000);
  const deviceA2 = C.recordFold(deviceA, 'boat', 6, 'teal', 6000); // 배 모자까지 중간 저장
  const legacyDeviceB = {
    schemaVersion: 1,
    progress: { boat: 4, crane: 4, plane: 4 },
    completed: ['boat', 'crane'],
    _updated_at: 4500
  };

  const merged = C.mergeProgress(deviceA2, legacyDeviceB);
  assert.equal(merged.schemaVersion, 2);
  assert.equal(merged.progress.cup, 7);
  assert.equal(merged.progress.boat, 6);  // max(6, 4)
  assert.equal(merged.progress.crane, 4); // max(0, 4)
  assert.equal(merged.progress.plane, 4);
  assert.deepEqual(merged.completed.sort(), ['boat', 'crane', 'cup']);
  assert.deepEqual(merged.resume, { modelId: 'boat', stepIndex: 6, paperId: 'teal' }); // 최신 타임스탬프 유지
  assert.equal(merged.gallery.length, 1);
  console.log('✓ 3. v2 ↔ v1 양방향 클라우드 Sync 병합 통과');
}

// 4. LocalBackup JSON 직렬화/복원 라운드트립
{
  const orig = C.recordFold(C.recordFold(C.emptyState(1000), 'plane', 9, 'coral', 2000), 'boat', 5, 'hanji', 3000);
  const json = JSON.stringify(orig);
  const restored = C.migrateProgress(JSON.parse(json));
  assert.deepEqual(restored, orig);
  console.log('✓ 4. LocalBackup JSON 직렬화/복원 라운드트립 통과');
}

// 5. 도안별 4종 3D 완성 놀이 이펙트(finale-fx.js) 스모크 검증
{
  const calls = [];
  const mockCtx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt',
    save() { calls.push('save'); },
    restore() { calls.push('restore'); },
    fillRect() { calls.push('fillRect'); },
    beginPath() {},
    moveTo(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y)); },
    quadraticCurveTo(cx, cy, x, y) { assert.ok(Number.isFinite(cx) && Number.isFinite(y)); },
    ellipse(x, y, rx, ry) { assert.ok(rx >= 0 && ry >= 0); },
    arc(x, y, r) { assert.ok(Number.isFinite(x) && r > 0); },
    fill() { calls.push('fill'); },
    stroke() { calls.push('stroke'); },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; }
  };

  for (const actionId of ['float', 'fly', 'flap', 'pour']) {
    for (const phase of [0.2, 1.2, 2.5]) {
      FX.drawBackdrop(mockCtx, 480, 480, actionId, phase, false);
      FX.drawForeground(mockCtx, 480, 480, actionId, phase, false);
      FX.drawBackdrop(mockCtx, 480, 480, actionId, phase, true);
      FX.drawForeground(mockCtx, 480, 480, actionId, phase, true);
    }
  }
  assert.ok(calls.length > 50);
  console.log(`✓ 5. 완성 놀이 시각 연출 4종(float/fly/flap/pour) + reducedMotion 통과 (${calls.length}회 드로우)`);
}

// 6. 보호자 화면 요약 위젯(guardian-summary.js) 검증
{
  assert.equal(GS.summarize(C.emptyState()), null); // 데이터 없으면 자동 비노출
  const st = C.recordFold(C.recordFold(C.emptyState(1000), 'cup', 7, 'sky', 2000), 'crane', 6, 'lavender', 3000);
  const summary = GS.summarize(st);
  assert.equal(summary.completedCount, 1);
  assert.deepEqual(summary.completedNames, ['종이컵']);
  assert.deepEqual(summary.inProgress, { modelName: '종이학', stepIndex: 6, totalSteps: 15 });
  console.log('✓ 6. 보호자 화면 자유 놀이 요약 위젯 통과');
}

console.log('\n🎉 Phase 5 모든 완성 연출·마이그레이션·Sync·보호자 요약 테스트 통과!\n');