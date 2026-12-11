/**
 * VoxelScene — Three.js 렌더링 계층.
 *
 * - InstancedMesh로 행성·기지 모듈을 모두 그린다 (복셀 1개 = 큐브 1인스턴스).
 * - 문제 1개 정답마다 모듈 1단계가 시차를 두고 떨어진다(staggered spring drop).
 * - 10단계 완료 시 로켓이 이륙하고, 도감 모드에서는 360° 감상/재발사를 지원한다.
 */
import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  type PointsMaterialParameters,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MathProblem } from '../math/types';
import { PLANETS } from '../state/planets';
import { ASSEMBLY_DURATION, assemblyTimeline } from '../voxel/assembly';
import {
  BASE_MODULES,
  boundsEdgeCells,
  moduleBounds,
  ROCKET_MODULE_INDICES,
} from '../voxel/blueprints/baseModules';
import { MathStage } from '../voxel/mathVisuals';
import { jitterLightness } from '../voxel/palette';
import { buildIsland, type IslandBuild } from '../voxel/planetBuilder';
import { VOXEL, VOXEL_SCALE, type VoxelCell } from '../voxel/types';
import { Animator, easeInQuad } from './Animator';

import {
  CAMERA_DISTANCE_FOR_TEST as CAMERA_DISTANCE,
  CAMERA_FOV_FOR_TEST as CAMERA_FOV,
  CAMERA_TARGET_FOR_TEST as CAMERA_TARGET,
} from './framing';

const CAMERA_START = new Vector3(0, 4.1 * CAMERA_DISTANCE, 6.3 * CAMERA_DISTANCE);
const DROP_HEIGHT = 3.4;
/** 낙하 높이는 그대로 두고 착지 지점을 향해 떨어지는 시간만 늘린다. */
const SPAWN_DURATION = 0.34;

/** 완성 라벨을 붙일 모듈 하나의 world 좌표. */
export interface ModuleLabel {
  name: string;
  x: number;
  y: number;
  z: number;
  step: number;
}

export type SceneLabelsHandler = (labels: ModuleLabel[] | null) => void;

/**
 * 복셀 인스턴스 한 묶음.
 *
 * `assemblyTimeline`이 준 지연만큼 기다렸다가 위에서 아래로 떨어져 자리를 잡는다.
 * 층은 아래→위 파동 순서, 같은 층은 기둥 순서로 조금씩 시차를 둔다.
 */
class VoxelLayer {
  readonly mesh: InstancedMesh;
  private readonly baseY: Float32Array;
  private readonly baseX: Float32Array;
  private readonly baseZ: Float32Array;
  private readonly delay: Float32Array;
  private readonly spawnP: Float32Array;
  private readonly capacity: number;
  /** 진행 중인 조립의 경과 시간(초). reveal되지 않았으면 음수. */
  private clock = -1;

  constructor(cells: VoxelCell[], glowing: boolean) {
    this.capacity = cells.length;
    this.baseX = new Float32Array(this.capacity);
    this.baseY = new Float32Array(this.capacity);
    this.baseZ = new Float32Array(this.capacity);
    this.spawnP = new Float32Array(this.capacity);

    const geometry = new BoxGeometry(VOXEL, VOXEL, VOXEL);
    const material = glowing
      ? new MeshBasicMaterial({})
      : new MeshStandardMaterial({ roughness: 0.55, metalness: 0.04 });
    this.mesh = new InstancedMesh(geometry, material, Math.max(1, this.capacity));

    const color = new Color();
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i]!;
      this.baseX[i] = cell.x * VOXEL;
      this.baseY[i] = cell.y * VOXEL + VOXEL / 2;
      this.baseZ[i] = cell.z * VOXEL;
      const jittered = jitterLightness(
        cell.color,
        () => Math.abs((Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1),
        0.04,
      );
      color.set(jittered);
      this.mesh.setColorAt(i, color);
    }
    this.mesh.instanceColor!.needsUpdate = true;

    // 조립 순서 — 실체/발광 묶음을 따로 만들어도 각 묶음이 같은 규칙을 따른다.
    this.delay = new Float32Array(assemblyTimeline(cells).delays);

    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  get spawnDone(): boolean {
    return this.clock >= 0 && this.clock > ASSEMBLY_DURATION + SPAWN_DURATION;
  }

  reveal(): void {
    if (this.mesh.count > 0) return;
    if (this.spawnDone) {
      this.mesh.count = this.capacity;
      return;
    }
    this.clock = 0;
    this.spawnP.fill(0);
    this.mesh.count = this.capacity;
    this.update(0, null);
  }

  /** 조립을 처음부터 다시 재생한다(행성 재시작·도감 발사 재생). */
  restart(): void {
    this.hide();
    this.reveal();
  }

  hide(): void {
    this.clock = -1;
    this.spawnP.fill(0);
    this.mesh.count = 0;
  }

  update(dt: number, dummy: Object3D | null): void {
    if (this.mesh.count === 0) return;
    if (this.clock >= 0) this.clock += dt;
    if (this.spawnDone) return;
    const needDummy = dummy ?? new Object3D();
    for (let i = 0; i < this.capacity; i += 1) {
      const elapsed = Math.max(0, this.clock - this.delay[i]!);
      this.spawnP[i] = Math.min(1, elapsed / SPAWN_DURATION);
    }
    for (let i = 0; i < this.capacity; i += 1) {
      const p = this.spawnP[i]!;
      const k = p <= 0 ? 0 : 1 - (1 - p) * (1 - p);
      needDummy.position.set(
        this.baseX[i]!,
        this.baseY[i]! + (1 - k) * DROP_HEIGHT,
        this.baseZ[i]!,
      );
      needDummy.scale.setScalar(VOXEL_SCALE * (0.35 + 0.65 * k));
      needDummy.rotation.set(0, 0, 0);
      needDummy.updateMatrix();
      this.mesh.setMatrixAt(i, needDummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
  }
}

/**
 * 다음에 지을 모듈의 바운딩 박스 골조(스캐폴딩).
 *
 * "무엇이 생기는지"는 숨기고 "이 크기로 이 자리에 지어진다"만 예고한다.
 * 정답으로 실제 모듈이 등장하면 스스로 사라진다.
 */
class Scaffold {
  readonly mesh: InstancedMesh;
  private readonly material: MeshBasicMaterial;
  private readonly capacity: number;
  private flash = 0;

  constructor(cells: Array<{ x: number; y: number; z: number }>, color: string) {
    this.capacity = Math.max(1, cells.length);
    this.material = new MeshBasicMaterial({
      transparent: true,
      // 래스터라이저 실측: 0.34에서는 골조가 배경에 묻혀 "예고"로 읽히지 않았다.
      opacity: 0.62,
      depthWrite: false,
    });
    // 실제 복셀(0.95 배율)보다 크게 잡아 골조가 뒤에 있는 복셀에 가려지지 않게 한다.
    const geometry = new BoxGeometry(VOXEL * 0.86, VOXEL * 0.86, VOXEL * 0.86);
    this.mesh = new InstancedMesh(geometry, this.material, this.capacity);
    this.mesh.count = Math.min(this.capacity, cells.length);
    this.mesh.frustumCulled = false;

    const dummy = new Object3D();
    const tint = new Color(color);
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i]!;
      dummy.position.set(cell.x * VOXEL, cell.y * VOXEL + VOXEL / 2, cell.z * VOXEL);
      dummy.scale.setScalar(1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      this.mesh.setColorAt(i, tint);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** 예고 위치로 시선을 유도하는 느린 맥동. */
  update(dt: number): void {
    this.flash += dt;
    const pulse = 0.62 + Math.sin(this.flash * 2.1) * 0.38;
    this.material.opacity = 0.46 + pulse * 0.26;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

export class VoxelScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly stage: MathStage;

  private readonly container: HTMLElement;
  private readonly animator = new Animator();
  private lastFrameTime = 0;
  private readonly camShake = new Vector3();
  private readonly dummy = new Object3D();
  private readonly projectionVector = new Vector3();
  /** 표시 중인 완성 라벨. 매 프레임 카메라에 맞춰 다시 투영한다. */
  private moduleLabels: ModuleLabel[] | null = null;
  /** 라벨이 화면에 머무는 시간(초). CSS 건설 크레딧 길이와 맞춘다. */
  private labelLife = 0;

  private starField: Points | null = null;
  private ringMesh: InstancedMesh | null = null;

  private readonly planetRoot = new Group();
  private readonly rocketRoot = new Group();
  private readonly debrisRoot = new Group();
  private islandLayers: VoxelLayer[] = [];
  private moduleLayers: Array<{ step: number; layers: VoxelLayer[] }> = [];
  private rocketLayers: VoxelLayer[] = [];
  private debris: Group[] = [];
  private debrisBaseY: number[] = [];
  private rocketLaunched = false;
  private elapsed = 0;

  /** 현재 예고 중인 단계의 스캐폴딩. 없으면 null. */
  private scaffold: Scaffold | null = null;
  private scaffoldStep = -1;
  private readonly onBadge?: (text: string | null) => void;
  private readonly onLabels?: (labels: ModuleLabel[] | null) => void;

  private exhaust: Points | null = null;
  private exhaustVelocities: Float32Array = new Float32Array(0);
  private exhaustLife: Float32Array = new Float32Array(0);
  private exhaustSpawnAccum = 0;
  private frameHandle = 0;

  constructor(
    container: HTMLElement,
    opts: { onBadge?: (text: string | null) => void; onLabels?: SceneLabelsHandler } = {},
  ) {
    this.container = container;
    this.onBadge = opts.onBadge;
    this.onLabels = opts.onLabels;
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.1, 300);
    this.camera.position.copy(CAMERA_START);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.35;
    // 세로 화면에서 사용자가 위로 드래그해 로켓 골조가 잘리는 각도까지 가는 것을 막는다.
    this.controls.minAzimuthAngle = -Infinity;
    this.controls.maxAzimuthAngle = Infinity;
    this.controls.rotateSpeed = 0.75;

    const key = new DirectionalLight(0xfff2dd, 2.4);
    key.position.set(5.5, 7.5, 4.5);
    const hemi = new HemisphereLight(0x9fc6ff, 0x2b2a3d, 1.0);
    const rim = new DirectionalLight(0x88b6ff, 0.9);
    rim.position.set(-6, 2.5, -5);
    const ambient = new AmbientLight(0xffffff, 0.25);

    this.scene.add(key, hemi, rim, ambient, this.planetRoot, this.rocketRoot, this.debrisRoot);
    this.buildStars(PLANETS[0]!.starTint);
    this.stage = new MathStage(this.scene, { onBadge: opts.onBadge });

    this.resize();
    this.frameHandle = requestAnimationFrame(this.loop);
    window.addEventListener('resize', this.resize);
  }

  // ---------- 행성 구성 ----------

  loadPlanet(index: number, opts: { withRocket?: boolean } = {}): void {
    this.controls.autoRotate = false;
    this.clearPlanet();
    const planet = PLANETS[Math.max(0, Math.min(PLANETS.length - 1, index))]!;
    this.rocketLaunched = false;
    this.rocketRoot.position.set(0, 0, 0);
    this.rocketRoot.visible = true;
    if (this.starField) {
      this.starField.removeFromParent();
      this.starField.geometry.dispose();
      (this.starField.material as PointsMaterial).dispose();
    }
    this.buildStars(planet.starTint);

    const build: IslandBuild = buildIsland(planet, 1000 + index * 77);

    // 섬 본체: 실체/발광 두 묶음으로 나눠 그린다.
    const layers = this.stackLayers(this.planetRoot, build.voxels);
    this.islandLayers = layers;
    for (const layer of layers) layer.reveal();

    if (build.ringVoxels && build.ringVoxels.length > 0) {
      const material = new MeshBasicMaterial({});
      const geometry = new BoxGeometry(VOXEL, VOXEL, VOXEL);
      const mesh = new InstancedMesh(geometry, material, build.ringVoxels.length);
      const color = new Color();
      build.ringVoxels.forEach((cell, i) => {
        this.dummy.position.set(cell.x * VOXEL * 0.5, cell.y * VOXEL * 0.5, cell.z * VOXEL * 0.5);
        this.dummy.scale.setScalar(VOXEL_SCALE * 0.9);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
        color.set(cell.color);
        mesh.setColorAt(i, color);
      });
      mesh.instanceColor!.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      this.ringMesh = mesh;
      this.planetRoot.add(mesh);
    }

    // 기지 모듈 — 로켓 모듈만 별도 그룹(발사 대상).
    // 로켓 본체(9단계)와 노즈콘(10단계)은 같은 rocketRoot에 xz를 공유하며 y로
    // 쌓이므로, 단계별로 따로 조립하려면 step → layers 매핑을 둘 다 기억해야 한다.
    BASE_MODULES.forEach((module, step) => {
      const cells = module.voxels();
      const isRocket = ROCKET_MODULE_INDICES.includes(step);
      const parent = isRocket ? this.rocketRoot : this.planetRoot;
      const layers = this.stackLayers(parent, cells);
      this.moduleLayers.push({ step, layers });
      if (isRocket) this.rocketLayers.push(...layers);
      if (isRocket && opts.withRocket) for (const layer of layers) layer.reveal();
    });

    // 떠다니는 작은 잔해 섬.
    build.debris.forEach((cluster, i) => {
      const group = new Group();
      const layers = this.stackLayers(group, cluster);
      for (const layer of layers) layer.reveal();
      const angle = (i / Math.max(1, build.debris.length)) * Math.PI * 2 + 0.6;
      group.position.set(Math.cos(angle) * 4.2, 1.7 + i * 0.6, Math.sin(angle) * 4.2);
      group.scale.setScalar(0.7);
      this.debris.push(group);
      this.debrisBaseY.push(group.position.y);
      this.debrisRoot.add(group);
    });

    if (opts.withRocket) {
      for (const entry of this.moduleLayers) for (const layer of entry.layers) layer.reveal();
      this.clearScaffold();
    } else {
      // 새 행성은 아직 아무것도 지어지지 않았다 — 첫 부품을 예고한다.
      this.previewStep(0);
    }
    this.resetCamera();
  }

  /** 복셀을 실체/발광으로 나눠 InstancedMesh 묶음을 만든다. */
  private stackLayers(parent: Group, cells: VoxelCell[]): VoxelLayer[] {
    const layers: VoxelLayer[] = [];
    const groups: Array<{ list: VoxelCell[]; glow: boolean }> = [
      { list: cells.filter((cell) => !cell.glow), glow: false },
      { list: cells.filter((cell) => cell.glow), glow: true },
    ];
    for (const group of groups) {
      if (group.list.length === 0) continue;
      const layer = new VoxelLayer(group.list, group.glow);
      layers.push(layer);
      parent.add(layer.mesh);
    }
    return layers;
  }

  private clearPlanet(): void {
    for (const layer of this.islandLayers) layer.dispose();
    this.islandLayers = [];
    this.moduleLayers = [];
    for (const layer of this.rocketLayers) layer.dispose();
    this.rocketLayers = [];
    for (const group of this.debris) {
      for (const child of [...group.children]) {
        const mesh = child as InstancedMesh;
        mesh.geometry.dispose();
        (mesh.material as MeshStandardMaterial).dispose();
        mesh.removeFromParent();
      }
      group.removeFromParent();
    }
    this.debris = [];
    this.debrisBaseY = [];
    this.rocketRoot.clear();
    this.planetRoot.clear();
    this.clearScaffold();
    this.stopExhaust();
  }

  // ---------- 진행 상호작용 ----------

  setProblem(problem: MathProblem): void {
    this.stage.setProblem(problem);
  }

  /**
   * 다음에 지을 모듈을 스캐폴딩 골조로 예고한다.
   *
   * 골조는 "이 크기·이 자리"만 알려주고 세부 형태는 숨긴다. 로켓처럼 별도
   * 그룹(rocketRoot)에 속한 부품은 그 그룹에 붙여야 발사 시 함께 움직인다.
   */
  previewStep(step: number): void {
    if (this.scaffoldStep === step && this.scaffold) return;
    this.clearScaffold();
    const module = BASE_MODULES[step];
    if (!module) return;
    const isRocket = ROCKET_MODULE_INDICES.includes(step);
    if (isRocket && this.rocketLaunched) return;

    const cells = module.voxels();
    const edgeCells = boundsEdgeCells(moduleBounds(cells));

    const scaffold = new Scaffold(edgeCells, isRocket ? '#ffd84d' : '#7ee7ff');
    (isRocket ? this.rocketRoot : this.planetRoot).add(scaffold.mesh);
    this.scaffold = scaffold;
    this.scaffoldStep = step;
    this.onBadge?.(`다음: ${module.name}`);
  }

  /** 정답 단계: 예고해 둔 골조가 걷히고 모듈이 아래→위로 조립된다. */
  revealStep(step: number): void {
    const module = BASE_MODULES[step];
    const entry = this.moduleLayers.find((item) => item.step === step);
    const layers = entry?.layers ?? [];

    // 이 단계의 골조만 걷는다(다른 단계 골조는 previewStep이 관리).
    if (this.scaffoldStep === step) this.clearScaffold();
    for (const layer of layers) layer.restart();

    if (module) this.onBadge?.(`${module.name} 완성!`);
  }

  /** 예고 골조를 즉시 제거한다. */
  private clearScaffold(): void {
    if (this.scaffold) {
      this.scaffold.dispose();
      this.scaffold = null;
    }
    this.scaffoldStep = -1;
  }

  /**
   * 기지 전체가 완성됐을 때의 보상 — 모든 모듈이 한 번 크게 발광한다.
   * 부품 이름 라벨은 DOM 레이어(AppUI)가 그린다.
   */
  celebrateBaseComplete(): void {
    this.announceModules();
    this.animator.clearByTag('base-complete');
    this.animator.add({
      duration: 1.6,
      tag: 'base-complete',
      onUpdate: (k) => {
        const pulse = Math.sin(Math.min(1, k * 1.4) * Math.PI);
        this.planetRoot.scale.setScalar(1 + pulse * 0.02);
      },
      onComplete: () => this.planetRoot.scale.setScalar(1),
    });
  }

  /**
   * world 좌표를 캔버스 픽셀 좌표로 투영한다. 완성 라벨(DOM)이 쓴다.
   * 반환하는 z는 클립 공간 깊이(0=카메라 앞, 1=원거리). 화면 밖이면 null.
   */
  projectToCanvas = (
    x: number,
    y: number,
    z: number,
  ): { x: number; y: number; z: number } | null => {
    this.projectionVector.set(x, y, z).project(this.camera);
    const ndc = this.projectionVector;
    if (ndc.z > 1) return null;
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    return {
      x: (ndc.x * 0.5 + 0.5) * width,
      y: (-ndc.y * 0.5 + 0.5) * height,
      z: ndc.z,
    };
  };

  /**
   * 라벨을 매 프레임 다시 투영한다 — 사용자가 드래그로 행성을 돌려도
   * 라벨이 부품 위에 붙어 있어야 한다. 수명이 끝나면 스스로 정리한다.
   */
  private updateModuleLabels(dt: number): void {
    if (!this.moduleLabels || !this.onLabels) return;
    this.labelLife -= dt;
    if (this.labelLife <= 0) {
      this.moduleLabels = null;
      this.onLabels(null);
      return;
    }
    this.onLabels(this.moduleLabels);
  }

  /** 부품 이름 라벨이 가리킬 월드 좌표를 계산해 UI에 넘긴다. */
  private announceModules(): void {
    if (!this.onLabels) return;
    const labels: ModuleLabel[] = BASE_MODULES.map((module, step) => {
      const bounds = moduleBounds(module.voxels());
      return {
        name: module.name,
        // 모듈 상단 중앙 — 섬 표면(y=0) 기준 world 좌표.
        x: ((bounds.minX + bounds.maxX) / 2) * VOXEL,
        y: (bounds.maxY + 1) * VOXEL,
        z: ((bounds.minZ + bounds.maxZ) / 2) * VOXEL,
        step,
      };
    });
    this.moduleLabels = labels;
    // 마지막 라벨이 뜨는 시점(step*0.3) + 크레딧 3.0초.
    this.labelLife = labels.length * 0.3 + 3.0;
    this.onLabels(labels);
  }

  celebrate(): void {
    this.stage.celebrate();
  }

  playHint(): void {
    this.stage.playHint();
  }

  shake(): void {
    this.stage.shake();
  }

  /** 카운트다운 종료 후 호출 — 로켓 이륙 시퀀스. */
  startLaunch(): void {
    if (this.rocketLaunched) return;
    this.rocketLaunched = true;
    this.stage.clear();
    // 남아 있는 예고 골조는 발사 연출에 끌려가지 않도록 먼저 정리한다.
    this.clearScaffold();
    for (const layer of this.rocketLayers) layer.reveal();
    this.startExhaust();
    this.animator.clearByTag('launch');
    this.animator.add({
      duration: 3.0,
      delay: 0.15,
      ease: easeInQuad,
      tag: 'launch',
      onUpdate: (k) => {
        this.rocketRoot.position.y = k * 26;
      },
      onComplete: () => this.stopExhaust(),
    });
    this.animator.add({
      duration: 1.1,
      tag: 'launch-shake',
      onUpdate: (k) => {
        const amp = 0.06 * (1 - k);
        this.camShake.set(
          Math.sin(k * Math.PI * 17) * amp,
          Math.cos(k * Math.PI * 13) * amp * 0.7,
          0,
        );
      },
      onComplete: () => this.camShake.set(0, 0, 0),
    });
  }

  // ---------- 도감 ----------

  startMuseum(index: number, cleared: boolean): void {
    this.loadPlanet(index, { withRocket: cleared });
    this.controls.target.copy(CAMERA_TARGET);
    this.camera.position.set(4.8, 3.2, 4.8);
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.9;
    this.stage.clear();
  }

  stopMuseum(): void {
    this.controls.autoRotate = false;
    this.rocketLaunched = true;
    this.resetCamera();
  }

  replayLaunch(): void {
    this.rocketLaunched = false;
    this.rocketRoot.position.set(0, 0, 0);
    this.camShake.set(0, 0, 0);
    this.startLaunch();
  }

  // ---------- 배기 파티클 ----------

  private startExhaust(): void {
    this.stopExhaust();
    const count = 110;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) positions[i * 3 + 1] = -9999;
    this.exhaustVelocities = new Float32Array(count * 3);
    this.exhaustLife = new Float32Array(count);
    const material = new PointsMaterial({
      size: 0.34,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
    } as PointsMaterialParameters);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    this.exhaust = points;
    this.scene.add(points);
    this.exhaustSpawnAccum = 0;
  }

  private stopExhaust(): void {
    if (!this.exhaust) return;
    this.exhaust.removeFromParent();
    this.exhaust.geometry.dispose();
    (this.exhaust.material as PointsMaterial).dispose();
    this.exhaust = null;
    this.exhaustVelocities = new Float32Array(0);
    this.exhaustLife = new Float32Array(0);
  }

  private updateExhaust(dt: number): void {
    if (!this.exhaust) return;
    const geometry = this.exhaust.geometry;
    const position = geometry.getAttribute('position') as Float32BufferAttribute;
    const color = geometry.getAttribute('color') as Float32BufferAttribute;
    const rocketY = this.rocketRoot.position.y;

    this.exhaustSpawnAccum += dt;
    while (this.exhaustSpawnAccum > 0.008 && rocketY > 0.2) {
      this.exhaustSpawnAccum -= 0.008;
      const slot = this.exhaustLife.indexOf(0);
      if (slot < 0) break;
      position.setXYZ(
        slot,
        (Math.random() - 0.5) * 0.25,
        rocketY - 0.85,
        (Math.random() - 0.5) * 0.25,
      );
      color.setXYZ(slot, 1, 0.85, 0.5);
      this.exhaustVelocities[slot * 3] = (Math.random() - 0.5) * 0.6;
      this.exhaustVelocities[slot * 3 + 1] = -1.0 - Math.random() * 1.2;
      this.exhaustVelocities[slot * 3 + 2] = (Math.random() - 0.5) * 0.6;
      this.exhaustLife[slot] = 0.32 + Math.random() * 0.28;
    }

    let dirty = false;
    for (let i = 0; i < this.exhaustLife.length; i += 1) {
      if (this.exhaustLife[i]! <= 0) continue;
      dirty = true;
      this.exhaustLife[i] = Math.max(0, this.exhaustLife[i]! - dt);
      const px = position.getX(i) + this.exhaustVelocities[i * 3]! * dt;
      const py = position.getY(i) + this.exhaustVelocities[i * 3 + 1]! * dt;
      const pz = position.getZ(i) + this.exhaustVelocities[i * 3 + 2]! * dt;
      const dim = this.exhaustLife[i]! > 0 ? Math.min(1, this.exhaustLife[i]!) : 0;
      if (dim <= 0) position.setXYZ(i, 0, -9999, 0);
      else position.setXYZ(i, px, py, pz);
      color.setXYZ(i, dim, dim * dim * 0.7, dim * dim * 0.3);
    }
    if (dirty) {
      position.needsUpdate = true;
      color.needsUpdate = true;
    }
  }

  // ---------- 별빛 ----------

  private buildStars(tint: string): void {
    const count = 420;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const base = new Color(tint);
    for (let i = 0; i < count; i += 1) {
      const r = 45 + Math.random() * 45;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 1.4 - 0.4);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const shade = 0.5 + Math.random() * 0.5;
      colors[i * 3] = base.r * shade;
      colors[i * 3 + 1] = base.g * shade;
      colors[i * 3 + 2] = base.b * shade;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const material = new PointsMaterial({
      size: 0.28,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      vertexColors: true,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    this.starField = points;
    this.scene.add(points);
  }

  // ---------- 루프 ----------

  private resetCamera(): void {
    this.animator.clearByTag('camera');
    this.camShake.set(0, 0, 0);
    this.camera.position.copy(CAMERA_START);
    this.controls.target.copy(CAMERA_TARGET);
    this.controls.update();
  }

  private resize = (): void => {
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    // updateStyle 기본값 유지 — CSS 크기는 컨테이너 크기로, 비트맵만 DPR 배율로 키운다.
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  private loop = (): void => {
    this.frameHandle = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = this.lastFrameTime === 0 ? 0.016 : (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    this.update(Math.min(0.05, Math.max(0, dt)));
  };

  update(dt: number): void {
    this.elapsed += dt;
    this.animator.update(dt);
    for (const layer of this.islandLayers) layer.update(dt, this.dummy);
    for (const entry of this.moduleLayers)
      for (const layer of entry.layers) layer.update(dt, this.dummy);
    for (const layer of this.rocketLayers) layer.update(dt, this.dummy);
    this.stage.update(dt);
    this.scaffold?.update(dt);
    this.updateModuleLabels(dt);
    this.updateExhaust(dt);
    if (this.starField) this.starField.rotation.y += dt * 0.005;
    if (this.ringMesh) this.ringMesh.rotation.y += dt * 0.05;
    for (let i = 0; i < this.debris.length; i += 1) {
      const group = this.debris[i]!;
      group.position.y = this.debrisBaseY[i]! + Math.sin(this.elapsed * 0.7 + i * 1.3) * 0.12;
      group.rotation.y += dt * 0.05;
    }
    this.controls.update();
    if (this.camShake.lengthSq() > 0) this.camera.position.add(this.camShake);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameHandle);
    window.removeEventListener('resize', this.resize);
    this.clearPlanet();
    this.stage.dispose();
    if (this.starField) {
      this.starField.removeFromParent();
      this.starField.geometry.dispose();
      (this.starField.material as PointsMaterial).dispose();
    }
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }
}

export type { MathStage };
