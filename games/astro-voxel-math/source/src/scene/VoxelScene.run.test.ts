/** VoxelScene을 DOM 없이 구동해 조립/예고 상태를 직접 검사한다. */
import { describe, expect, it, vi } from 'vitest';

// WebGL 컨텍스트가 없는 Node 환경에서도 씬 그래프 로직을 돌리기 위해
// 렌더러만 껍데기로 바꾼다(기하·인스턴스·카메라 투영은 실제 three를 쓴다).
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    domElement: Record<string, unknown>;
    constructor() {
      this.domElement = {
        style: {},
        remove: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        setPointerCapture: () => {},
        releasePointerCapture: () => {},
        getRootNode: () => globalThis,
        ownerDocument: { addEventListener: () => {}, removeEventListener: () => {} },
      };
    }
    setPixelRatio() {}
    setClearColor() {}
    setSize() {}
    render() {}
    dispose() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

// three의 WebGLRenderer가 캔버스를 요구하므로 최소 DOM 스텁을 만든다.
function stubDom() {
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

describe('VoxelScene 런타임', () => {
  it('모듈 생성 → 예고 → 조립 → 완성 라벨이 순서대로 동작한다', async () => {
    stubDom();
    const { VoxelScene } = await import('./VoxelScene');
    const badges: string[] = [];
    const labelCalls: unknown[] = [];
    const scene = new VoxelScene(stubContainer(), {
      onBadge: (t: string | null) => badges.push(String(t)),
      onLabels: (l: unknown) => labelCalls.push(l),
    });

    scene.loadPlanet(0);
    expect(
      badges.some((b) => b.startsWith('다음: ')),
      '첫 부품 예고 배지',
    ).toBe(true);

    scene.revealStep(0);
    expect(
      badges.some((b) => b.endsWith('완성!')),
      '완성 배지',
    ).toBe(true);

    // 예고 골조는 씬 그래프에 실제로 붙는다(렌더 대상이 된다).
    scene.previewStep(1);
    const scaffoldMeshes = scene.scene.children.flatMap((child) =>
      child.children.filter((grand) => (grand as { isInstancedMesh?: boolean }).isInstancedMesh),
    );
    expect(scaffoldMeshes.length).toBeGreaterThan(0);

    scene.celebrateBaseComplete();
    expect(labelCalls.at(-1)).toHaveLength(10);

    // 라벨은 매 프레임 다시 투영되고 수명이 끝나면 정리된다.
    for (let i = 0; i < 400; i += 1) scene.update(1 / 60);
    expect(labelCalls.at(-1)).toBeNull();

    scene.dispose();
  });

  it('10단계 모두 예고 배지가 뜬다 (로켓 본체 포함)', async () => {
    stubDom();
    const { VoxelScene } = await import('./VoxelScene');
    const { BASE_MODULES } = await import('../voxel/blueprints/baseModules');
    const badges: string[] = [];
    const scene = new VoxelScene(stubContainer(), {
      onBadge: (t: string | null) => badges.push(String(t)),
    });
    scene.loadPlanet(0);
    // loadPlanet이 이미 1단계를 예고한다.
    expect(badges).toContain(`다음: ${BASE_MODULES[0]!.name}`);
    for (let step = 1; step < BASE_MODULES.length; step += 1) {
      badges.length = 0;
      scene.previewStep(step);
      // 예전에는 로켓 본체(높이 3)가 조건에 걸려 예고가 조용히 빠졌다.
      expect(badges, `${step + 1}단계 ${BASE_MODULES[step]!.name}`).toContain(
        `다음: ${BASE_MODULES[step]!.name}`,
      );
    }
    // 같은 단계를 다시 예고해도 배지를 또 띄우지 않는다(매 프레임 재호출 방지).
    badges.length = 0;
    scene.previewStep(9);
    expect(badges).toEqual([]);
    scene.dispose();
  });

  it('발사 시 예고 골조가 로켓을 따라가지 않는다', async () => {
    stubDom();
    const { VoxelScene } = await import('./VoxelScene');
    const scene = new VoxelScene(stubContainer(), {});
    scene.loadPlanet(0);
    scene.previewStep(8); // 로켓 본체 예고
    scene.startLaunch();
    for (let i = 0; i < 30; i += 1) scene.update(1 / 60);
    const instanced = scene.scene.children.flatMap((child) =>
      child.children.filter((grand) => (grand as { isInstancedMesh?: boolean }).isInstancedMesh),
    );
    // 발사 후 남은 스캐폴딩(작은 반투명 골조)이 없어야 한다.
    const translucent = instanced.filter((mesh) => {
      const material = (mesh as { material?: { transparent?: boolean } }).material;
      return material?.transparent === true;
    });
    expect(translucent).toHaveLength(0);
    scene.dispose();
  });

  it('프로젝터가 화면 픽셀 좌표를 돌려준다', async () => {
    stubDom();
    const { VoxelScene } = await import('./VoxelScene');
    const scene = new VoxelScene(stubContainer(), {});
    scene.loadPlanet(0);
    const p = scene.projectToCanvas(0, 0.5, 0);
    expect(p).not.toBeNull();
    expect(p!.x).toBeGreaterThan(0);
    expect(p!.y).toBeGreaterThan(0);
    scene.dispose();
  });
});

function stubContainer(): HTMLElement {
  return {
    clientWidth: 390,
    clientHeight: 520,
    appendChild: () => {},
  } as unknown as HTMLElement;
}
