/** 검증 스크린샷 생성기. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    domElement: Record<string, unknown> = {
      style: {},
      remove: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      setPointerCapture: () => {},
      releasePointerCapture: () => {},
      getRootNode: () => globalThis,
      ownerDocument: { addEventListener: () => {}, removeEventListener: () => {} },
    };
    setPixelRatio() {}
    setClearColor() {}
    setSize() {}
    render() {}
    dispose() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

function stubDom(): void {
  const el = () => ({
    style: {} as Record<string, string>,
    clientWidth: 390,
    clientHeight: 520,
    appendChild: () => {},
    remove: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    setAttribute: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    getRootNode: () => ({}),
    ownerDocument: { addEventListener: () => {}, removeEventListener: () => {} },
  });
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = {
    devicePixelRatio: 1,
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: () => 0,
  };
  g.document = {
    createElement: el,
    createElementNS: el,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  g.requestAnimationFrame = () => 0;
  g.cancelAnimationFrame = () => {};
  g.performance = { now: () => 0 };
  g.self = g;
}

const OUT = '/home/user/game/artifacts/astro-voxel-math';

// 기본 테스트 실행에서는 건너뛴다(수 초 걸리고 PNG를 쓴다).
// 수동 실행: SHOOT=1 npx vitest run src/dev/shoot.test.ts
const enabled = process.env.SHOOT === '1';

describe.skipIf(!enabled)('스크린샷', () => {
  it('상태별 PNG를 만든다', async () => {
    stubDom();
    const { VoxelScene } = await import('../scene/VoxelScene');
    const { shoot, labelBoxes, rawLabelBoxes, overlaps } = await import('./render-scene');
    const { BASE_MODULES } = await import('../voxel/blueprints/baseModules');

    const scene = new VoxelScene(
      {
        clientWidth: 390,
        clientHeight: 520,
        appendChild: () => {},
      } as unknown as HTMLElement,
      {},
    );

    const sizes: Array<[string, number, number]> = [
      ['phone', 390, 520],
      ['desktop', 1280, 640],
    ];
    for (const [label, w, h] of sizes) {
      // 1) 시작: 첫 부품 예고만
      shoot(scene, {
        path: `${OUT}/${label}-01-start.png`,
        width: w,
        height: h,
        planetIndex: 0,
        previewStep: 0,
        builtThrough: 0,
      });
      // 2) 3단계까지 조립 + 4단계 예고
      shoot(scene, {
        path: `${OUT}/${label}-02-mid.png`,
        width: w,
        height: h,
        planetIndex: 0,
        previewStep: 3,
        builtThrough: 3,
      });
      // 3) 거의 완성 + 로켓 예고
      shoot(scene, {
        path: `${OUT}/${label}-03-near.png`,
        width: w,
        height: h,
        planetIndex: 0,
        previewStep: 8,
        builtThrough: 8,
      });
      // 4) 완성
      shoot(scene, {
        path: `${OUT}/${label}-04-complete.png`,
        width: w,
        height: h,
        planetIndex: 0,
        previewStep: -1,
        builtThrough: 10,
      });
      // 5) 다른 행성 (지형 평탄화 확인)
      shoot(scene, {
        path: `${OUT}/${label}-05-verdant.png`,
        width: w,
        height: h,
        planetIndex: 3,
        previewStep: 5,
        builtThrough: 5,
      });

      // 라벨 겹침 판정 — 재배치 전/후를 둘 다 본다.
      const countHits = (list: ReturnType<typeof rawLabelBoxes>): string[] => {
        const hits: string[] = [];
        for (let i = 0; i < list.length; i += 1) {
          for (let j = i + 1; j < list.length; j += 1) {
            if (overlaps(list[i]!, list[j]!)) hits.push(`${list[i]!.name} × ${list[j]!.name}`);
          }
        }
        return hits;
      };
      const rawHits = countHits(rawLabelBoxes(scene, w, h));
      const fixed = labelBoxes(scene, w, h);
      const fixedHits = countHits(fixed);
      const offscreen = fixed.filter((b) => b.x < 0 || b.x > w || b.y < 0 || b.y > h);
      console.log(
        `[${label} ${w}x${h}] 재배치 전 겹침 ${rawHits.length}건 → 후 ${fixedHits.length}건 | 화면 밖 ${offscreen.length}건`,
      );
    }

    expect(BASE_MODULES.length).toBe(10);
    scene.dispose();
  }, 60000);
});
