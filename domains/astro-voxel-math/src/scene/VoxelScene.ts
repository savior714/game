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
import { BASE_MODULES, ROCKET_MODULE_INDICES } from '../voxel/blueprints/baseModules';
import { MathStage } from '../voxel/mathVisuals';
import { jitterLightness } from '../voxel/palette';
import { buildIsland, type IslandBuild } from '../voxel/planetBuilder';
import { VOXEL, VOXEL_SCALE, type VoxelCell } from '../voxel/types';
import { Animator, easeInQuad } from './Animator';

const CAMERA_FOV = 34;
const CAMERA_START = new Vector3(0, 4.1, 6.3);
const CAMERA_TARGET = new Vector3(0, 0.85, 0);
const DROP_HEIGHT = 3.4;
const SPAWN_DURATION = 0.55;

/** 복셀 인스턴스 한 묶음. 정답 시 아래에서 튀어오르며 나타난다. */
class VoxelLayer {
  readonly mesh: InstancedMesh;
  private readonly baseY: Float32Array;
  private readonly baseX: Float32Array;
  private readonly baseZ: Float32Array;
  private readonly spawnP: Float32Array;
  private readonly capacity: number;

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
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  get spawnDone(): boolean {
    return this.spawnP[this.capacity - 1]! >= 1;
  }

  reveal(): void {
    if (this.mesh.count > 0 || this.spawnDone) {
      this.mesh.count = this.capacity;
      return;
    }
    // 첫 등장: 전 인스턴스가 동시에 아래에서 떨어진다(인덱스별 지연은 위치 계산으로).
    for (let i = 0; i < this.capacity; i += 1) this.spawnP[i] = 0;
    this.mesh.count = this.capacity;
  }

  hide(): void {
    this.spawnP.fill(0);
    this.mesh.count = 0;
  }

  update(dt: number, dummy: Object3D): void {
    if (this.mesh.count === 0) return;
    const last = this.spawnP[this.capacity - 1]!;
    if (last >= 1) return;
    for (let i = 0; i < this.capacity; i += 1) {
      this.spawnP[i] = Math.min(1, this.spawnP[i]! + dt / SPAWN_DURATION);
    }
    for (let i = 0; i < this.capacity; i += 1) {
      const p = this.spawnP[i]!;
      const k = p <= 0 ? 0 : 1 - (1 - p) * (1 - p);
      dummy.position.set(this.baseX[i]!, this.baseY[i]! + (1 - k) * DROP_HEIGHT, this.baseZ[i]!);
      dummy.scale.setScalar(VOXEL_SCALE * (0.35 + 0.65 * k));
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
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

  private exhaust: Points | null = null;
  private exhaustVelocities: Float32Array = new Float32Array(0);
  private exhaustLife: Float32Array = new Float32Array(0);
  private exhaustSpawnAccum = 0;
  private frameHandle = 0;

  constructor(container: HTMLElement, opts: { onBadge?: (text: string | null) => void } = {}) {
    this.container = container;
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
    BASE_MODULES.forEach((module, step) => {
      const cells = module.voxels();
      const isRocket = ROCKET_MODULE_INDICES.includes(step);
      const parent = isRocket ? this.rocketRoot : this.planetRoot;
      const layers = this.stackLayers(parent, cells);
      if (isRocket) this.rocketLayers.push(...layers);
      else this.moduleLayers.push({ step, layers });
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
    this.stopExhaust();
  }

  // ---------- 진행 상호작용 ----------

  setProblem(problem: MathProblem): void {
    this.stage.setProblem(problem);
  }

  /** 정답 단계: 기지 모듈이 떨어져 내린다. */
  revealStep(step: number): void {
    const entry = this.moduleLayers.find((item) => item.step === step);
    for (const layer of entry?.layers ?? []) layer.reveal();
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
