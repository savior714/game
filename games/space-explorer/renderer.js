// 태양계 3D 탐험대 — 장면 구성과 렌더링
// 실제 텍스처, 태양 플라스마 셰이더, 지구 대기/구름/야간 조명, 고리 그림자, 블룸을 담당한다.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

import { createBestRenderer, BACKEND_WEBGPU } from "./webgpu/renderer-factory.js";
import { createBillboardCloud } from "./webgpu/instanced-sprites.js";

import { BELT, KUIPER_BELT, MOONS, ORBITING_BODIES, SKY_TEXTURE, SUN } from "./data.js";
import { createCompareScene } from "./compare-scene.js";
import { createTextureLibrary } from "./textures.js";
import {
  addRingShadow,
  ATMOSPHERE_SCALE,
  createAtmosphereMaterial,
  createCloudMaterial,
  createCoronaMaterial,
  createEarthMaterial,
  createGlowTexture,
  createOrbitMaterial,
  createRingMaterial,
  createSkyMaterial,
  createStarMaterial,
  createSunMaterial,
} from "./shaders.js";
import {
  clampAngularStep,
  orbitPathPoints,
  orbitPhase,
  orbitRadiusForDistance,
  spinAngleRad,
  TAU,
  visualOrbitPosition,
} from "./simulation.js";

const DEG = Math.PI / 180;
const STAR_COUNT = 2600;
const SKY_RADIUS = 2600;
const CORONA_EXTENT = 4.6;
/** 탐험 장면의 태양 밝기. createSunMaterial에 준 값과 같아야 한다. */
const SUN_INTENSITY = 1.35;

/** 화면에서 보이는 자전 속도 상한(rad/s). 가까이에서 볼 때는 표면을 관찰할 수 있게 더 늦춘다. */
const SPIN_LIMIT_OVERVIEW = 0.9;
const SPIN_LIMIT_FOCUS = 0.07;
/** 전체보기에서는 궤도면 아래로 내려가지 않고, 가까이에서는 남반구까지 볼 수 있다. */
const OVERVIEW_MAX_POLAR = Math.PI * 0.495;
const FOCUS_MAX_POLAR = Math.PI * 0.92;

function wrapAngle(angle) {
  const wrapped = angle % TAU;
  if (wrapped > Math.PI) return wrapped - TAU;
  if (wrapped < -Math.PI) return wrapped + TAU;
  return wrapped;
}

function ensureTangents(geometry) {
  if (!geometry.attributes.tangent && geometry.attributes.uv && geometry.attributes.normal) {
    geometry.computeTangents();
  }
  return geometry;
}

function createRingGeometry(inner, outer, { radialSegments = 24, angularSegments = 180 } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= radialSegments; i += 1) {
    const t = i / radialSegments;
    const radius = inner + (outer - inner) * t;
    for (let j = 0; j <= angularSegments; j += 1) {
      const angle = (j / angularSegments) * TAU;
      positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      uvs.push(t, j / angularSegments);
    }
  }

  for (let i = 0; i < radialSegments; i += 1) {
    for (let j = 0; j < angularSegments; j += 1) {
      const a = i * (angularSegments + 1) + j;
      const b = a + angularSegments + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createBelt(scene, { innerAU, outerAU, count, color, size = 0.32, spread = 1.1 }) {
  const geometry = new THREE.DodecahedronGeometry(1, 0);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 1,
    metalness: 0,
    transparent: true,
    opacity: 0.7,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  const innerRadius = orbitRadiusForDistance(innerAU);
  const outerRadius = orbitRadiusForDistance(outerAU);

  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * TAU;
    const radius = innerRadius + Math.random() * (outerRadius - innerRadius);
    const scale = size * (0.25 + Math.random() * 0.9);
    dummy.position.set(
      Math.cos(angle) * radius,
      (Math.random() - 0.5) * spread * 1.5,
      Math.sin(angle) * radius,
    );
    dummy.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

function createKuiperBelt(scene, { innerAU, outerAU, count, color }, gfx = null) {
  const positions = new Float32Array(count * 3);
  const innerRadius = orbitRadiusForDistance(innerAU);
  const outerRadius = orbitRadiusForDistance(outerAU);

  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * TAU;
    const radius = innerRadius + Math.random() * (outerRadius - innerRadius);
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 24;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }

  // WebGPU는 point가 1픽셀로 고정되므로 인스턴스 빌보드로 같은 크기감을 재현한다.
  if (gfx?.backend === BACKEND_WEBGPU) {
    const sizes = new Float32Array(count).fill(0.65);
    const alphas = new Float32Array(count).fill(0.5);
    const cloud = createBillboardCloud(gfx.three, {
      count,
      positions,
      sizes,
      alphas,
      baseColor: color,
      additive: true,
    });
    scene.add(cloud.mesh);
    return cloud.mesh;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color,
    // 그림이 없으면 가까이 지나갈 때 네모로 보인다.
    map: createGlowTexture("rgba(255,255,255,1)", "rgba(255,255,255,0.35)"),
    size: 0.9,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

function createStarLayer(scene, gfx = null) {
  const positions = new Float32Array(STAR_COUNT * 3);
  const colors = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const phases = new Float32Array(STAR_COUNT);
  const tints = [0xffffff, 0xdbe6ff, 0xffe9cf, 0xa9c8ff, 0xffd0a6].map((hex) => new THREE.Color(hex));

  for (let i = 0; i < STAR_COUNT; i += 1) {
    const u = Math.random() * 2 - 1;
    const theta = Math.random() * TAU;
    const s = Math.sqrt(1 - u * u);
    positions[i * 3] = SKY_RADIUS * 0.9 * s * Math.cos(theta);
    positions[i * 3 + 1] = SKY_RADIUS * 0.9 * u;
    positions[i * 3 + 2] = SKY_RADIUS * 0.9 * s * Math.sin(theta);
    const tint = tints[Math.floor(Math.random() * tints.length)];
    colors[i * 3] = tint.r;
    colors[i * 3 + 1] = tint.g;
    colors[i * 3 + 2] = tint.b;
    // 실제 밤하늘처럼 어두운 별이 대부분이고 밝은 별은 드물다.
    sizes[i] = 0.55 + 2.6 * Math.pow(Math.random(), 9);
    phases[i] = Math.random();
  }

  // WebGPU는 point가 1픽셀로 고정되므로 인스턴스 빌보드로 별을 그린다.
  if (gfx?.backend === BACKEND_WEBGPU) {
    const cloud = createBillboardCloud(gfx.three, {
      count: STAR_COUNT,
      positions,
      sizes: sizes.map((size) => size * 5),
      colors,
      alphas: sizes.map((size) => Math.min(1, size * 0.5)),
      additive: true,
    });
    scene.add(cloud.mesh);
    return cloud.mesh;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  const stars = new THREE.Points(geometry, createStarMaterial());
  stars.frustumCulled = false;
  scene.add(stars);
  return stars;
}

/** 궤도 한 바퀴를 따라가는 납작한 리본. 정점마다 다음 점과 좌우 방향을 함께 준다. */
function createOrbitRibbon(points, material) {
  const count = points.length;
  const positions = [];
  const nexts = [];
  const sides = [];
  const phases = [];
  const indices = [];
  for (let i = 0; i <= count; i += 1) {
    const here = points[i % count];
    const next = points[(i + 1) % count];
    for (const side of [-1, 1]) {
      positions.push(here.x, here.y, here.z);
      nexts.push(next.x, next.y, next.z);
      sides.push(side);
      phases.push(i / count);
    }
    if (i < count) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aNext", new THREE.Float32BufferAttribute(nexts, 3));
  geometry.setAttribute("aSide", new THREE.Float32BufferAttribute(sides, 1));
  geometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
  geometry.setIndex(indices);
  const ribbon = new THREE.Mesh(geometry, material);
  ribbon.frustumCulled = false;
  return ribbon;
}

function createCorona(scene, sunRadius) {
  const size = sunRadius * CORONA_EXTENT * 2;
  const corona = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    createCoronaMaterial({ extent: CORONA_EXTENT }),
  );
  scene.add(corona);
  return corona;
}

function createGlowSprites(scene, sunRadius) {
  const outerTexture = createGlowTexture("rgba(255,214,130,0.9)", "rgba(255,140,40,0.35)");
  const innerTexture = createGlowTexture("rgba(255,252,230,1)", "rgba(255,190,90,0.7)");

  const outer = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: outerTexture,
      color: 0xff9d3c,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.26,
    }),
  );
  outer.scale.setScalar(sunRadius * 6.4);
  scene.add(outer);

  const inner = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: innerTexture,
      color: 0xffd27a,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.4,
    }),
  );
  inner.scale.setScalar(sunRadius * 1.85);
  scene.add(inner);

  return { outer, inner };
}

function materialForPlanet(planet, maps, gfx, gpuMaterials) {
  if (planet.id === "earth") {
    if (gfx.backend === BACKEND_WEBGPU) {
      return gpuMaterials.createEarthMaterial(gfx.three, {
        day: maps.get("earth_day.jpg"),
        night: maps.get("earth_night.jpg"),
        normal: maps.get("earth_normal.jpg"),
        specular: maps.get("earth_specular.jpg"),
      }).material;
    }
    return createEarthMaterial({
      day: maps.get("earth_day.jpg"),
      night: maps.get("earth_night.jpg"),
      normal: maps.get("earth_normal.jpg"),
      specular: maps.get("earth_specular.jpg"),
    });
  }

  const config = {
    map: maps.get(planet.texture),
    roughness: planet.roughness ?? 0.9,
    metalness: 0,
  };
  if (planet.bumpTexture) {
    config.bumpMap = maps.get(planet.bumpTexture);
    config.bumpScale = planet.bumpScale ?? 0.02;
  }
  return new THREE.MeshStandardMaterial(config);
}

function createPlanetGroup(planet, maps, scene, gfx, gpuMaterials) {
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  // 기울기(z)를 준 뒤 기운 방향(황경)으로 돌린다. rotation.z만 쓰면 북극은 언제나 황경 180°로 기운다.
  tilt.rotation.set(0, ((planet.poleLongitude ?? 180) - 180) * DEG, planet.axialTilt * DEG, "YXZ");
  group.add(tilt);

  const geometry = new THREE.SphereGeometry(planet.displayRadius, 128, 64);
  if (planet.id === "earth") ensureTangents(geometry);

  const material = materialForPlanet(planet, maps, gfx, gpuMaterials);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.bodyId = planet.id;
  tilt.add(mesh);

  const record = {
    data: planet,
    kind: "planet",
    group,
    tilt,
    mesh,
    material,
    radius: planet.displayRadius,
    position: new THREE.Vector3(),
    spinCurrent: 0,
    cloudMesh: null,
    atmosphere: null,
    ring: null,
    orbitLine: null,
  };

  if (planet.id === "earth") {
    const cloudGeometry = new THREE.SphereGeometry(planet.displayRadius * 1.012, 96, 48);
    const cloudMaterial =
      gfx.backend === BACKEND_WEBGPU
        ? gpuMaterials.createCloudMaterial(gfx.three, maps.get(planet.cloudTexture), { opacity: 0.82 }).material
        : createCloudMaterial(maps.get(planet.cloudTexture), { opacity: 0.82 });
    const clouds = new THREE.Mesh(cloudGeometry, cloudMaterial);
    clouds.userData.bodyId = planet.id;
    tilt.add(clouds);
    record.cloudMesh = clouds;
    record.cloudMaterial = cloudMaterial;
  }

  if (planet.atmosphereColor) {
    const atmosphereGeometry = new THREE.SphereGeometry(planet.displayRadius * ATMOSPHERE_SCALE, 96, 48);
    const atmosphereMaterial =
      gfx.backend === BACKEND_WEBGPU
        ? gpuMaterials.createAtmosphereMaterial(gfx.three, planet.atmosphereColor, {
            strength: planet.atmosphereStrength ?? 0.9,
            planetRadius: planet.displayRadius,
          }).material
        : createAtmosphereMaterial(planet.atmosphereColor, {
            strength: planet.atmosphereStrength ?? 0.9,
            planetRadius: planet.displayRadius,
          });
    const atmosphere = new THREE.Mesh(atmosphereGeometry, atmosphereMaterial);
    atmosphere.userData.bodyId = planet.id;
    tilt.add(atmosphere);
    record.atmosphere = atmosphere;
    record.atmosphereMaterial = atmosphereMaterial;
  }

  if (planet.ringTexture) {
    const inner = planet.displayRadius * (planet.ringInner ?? 1.3);
    const outer = planet.displayRadius * (planet.ringOuter ?? 2.2);
    const ringGeometry = createRingGeometry(inner, outer);
    const ringMaterial =
      gfx.backend === BACKEND_WEBGPU
        ? gpuMaterials.createRingMaterial(gfx.three, maps.get(planet.ringTexture), {
            opacity: 0.96,
            planetRadius: planet.displayRadius,
          }).material
        : createRingMaterial(maps.get(planet.ringTexture), {
            opacity: 0.96,
            planetRadius: planet.displayRadius,
          });
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.userData.bodyId = planet.id;
    ring.rotation.x = 0;
    tilt.add(ring);
    record.ring = ring;
    record.ringMaterial = ringMaterial;
    if (gfx.backend !== BACKEND_WEBGPU) {
      record.ringShadow = addRingShadow(material, { map: maps.get(planet.ringTexture), inner, outer });
    }
  }

  if (planet.faintRings) {
    const faintRings = new THREE.Group();
    for (const [offset, width, opacity] of [
      [1.55, 0.03, 0.22],
      [1.78, 0.018, 0.16],
      [2.02, 0.025, 0.12],
    ]) {
      const geometry = createRingGeometry(
        planet.displayRadius * offset,
        planet.displayRadius * (offset + width),
        { radialSegments: 2, angularSegments: 128 },
      );
      const material = new THREE.MeshBasicMaterial({
        color: 0xbfe9f2,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      faintRings.add(new THREE.Mesh(geometry, material));
    }
    tilt.add(faintRings);
  }

  const orbitPoints = orbitPathPoints(planet.orbit, 320);
  const orbitColor = new THREE.Color(planet.color).lerp(new THREE.Color(0x9fdcff), 0.45);
  if (gfx.backend === BACKEND_WEBGPU) {
    const geometry = new THREE.BufferGeometry().setFromPoints(
      orbitPoints.map((point) => new THREE.Vector3(point.x, point.y, point.z)),
    );
    record.orbitMaterial = new THREE.LineBasicMaterial({
      color: orbitColor,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    record.orbitLine = new THREE.LineLoop(geometry, record.orbitMaterial);
  } else {
    record.orbitMaterial = createOrbitMaterial(orbitColor);
    record.orbitLine = createOrbitRibbon(orbitPoints, record.orbitMaterial);
  }
  scene.add(record.orbitLine);

  scene.add(group);
  return record;
}

function createMoonRecord(moon, maps, scene) {
  const radius = moon.displayRadius;
  const geometry = new THREE.SphereGeometry(radius, 64, 32);
  const config = { roughness: 0.95, metalness: 0 };
  if (moon.texture) {
    config.map = maps.get(moon.texture);
  } else {
    config.color = new THREE.Color(moon.color);
  }
  if (moon.bumpTexture) {
    config.bumpMap = maps.get(moon.bumpTexture);
    config.bumpScale = moon.bumpScale ?? 0.02;
  } else if (moon.texture) {
    // 전용 범프 지도가 없는 위성은 표면 그림의 명암을 요철로 함께 쓴다.
    config.bumpMap = maps.get(moon.texture);
    config.bumpScale = 0.6;
  }
  const material = new THREE.MeshStandardMaterial(config);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.bodyId = moon.id;
  scene.add(mesh);

  return {
    data: moon,
    kind: "moon",
    group: mesh,
    mesh,
    material,
    radius,
    position: new THREE.Vector3(),
    spinCurrent: 0,
  };
}

function attachMoonAtmosphere(record, scene, gfx, gpuMaterials) {
  const { atmosphereColor, atmosphereStrength: strength } = record.data;
  const options = { strength, planetRadius: record.radius };
  record.atmosphereMaterial =
    gfx.backend === BACKEND_WEBGPU
      ? gpuMaterials.createAtmosphereMaterial(gfx.three, atmosphereColor, options).material
      : createAtmosphereMaterial(atmosphereColor, options);
  record.atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(record.radius * ATMOSPHERE_SCALE, 64, 32),
    record.atmosphereMaterial,
  );
  scene.add(record.atmosphere);
}

function findMoonParentPosition(moon, planetRecords) {
  const parent = planetRecords.get(moon.parent);
  return parent ? parent.position : new THREE.Vector3();
}

/**
 * 3D 태양계 장면을 만든다.
 * @param {{canvas: HTMLCanvasElement, onTextureProgress?: Function}} options
 */
export async function createSolarScene({ canvas, onTextureProgress = () => {} }) {
  // WebGPU 지원 기기에서는 WebGPURenderer를, 그 외에는 기존 WebGLRenderer를 쓴다.
  // 초기화에 실패하면 팩토리가 동일 옵션으로 WebGL에 자동 폴백한다.
  const selected = await createBestRenderer(THREE, {
    canvas,
    parameters: {
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    },
  });
  const renderer = selected.renderer;
  const backend = selected.backend;
  const gfx = { backend, three: selected.three, tsl: selected.tsl };
  // TSL 머티리얼/후처리는 WebGPU 경로에서만 적재해 WebGL 기기의 적재 비용을 막는다.
  const gpuMaterials =
    backend === BACKEND_WEBGPU ? await import("./webgpu/solar-webgpu.js") : null;
  let pixelRatioCap = Math.min(window.devicePixelRatio || 1, 1.85);
  renderer.setPixelRatio(pixelRatioCap);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 8000);
  camera.position.set(0, 110, 300);

  const activeCanvas = selected.canvas;
  const controls = new OrbitControls(camera, activeCanvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.52;
  controls.zoomSpeed = 0.85;
  controls.enablePan = false;
  controls.minDistance = 3.2;
  controls.maxDistance = 760;
  controls.maxPolarAngle = OVERVIEW_MAX_POLAR;
  controls.minPolarAngle = Math.PI * 0.08;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_ROTATE,
  };

  const textures = createTextureLibrary(renderer, onTextureProgress);
  const maps = await textures.loadAll();

  // 은하수 배경 + 가까운 별 입자
  const skyGeometry = new THREE.SphereGeometry(SKY_RADIUS, 64, 32);
  const skyMaterial =
    backend === BACKEND_WEBGPU
      ? gpuMaterials.createSkyMaterial(gfx.three, maps.get(SKY_TEXTURE), { brightness: 0.42 }).material
      : createSkyMaterial(maps.get(SKY_TEXTURE), { brightness: 0.42 });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.frustumCulled = false;
  scene.add(sky);
  const starLayer = createStarLayer(scene, gfx);

  scene.add(new THREE.HemisphereLight(0x35507a, 0x080a12, 0.34));
  const sunLight = new THREE.PointLight(0xfff1dc, 3.1, 0, 0);
  scene.add(sunLight);
  // 카메라를 따라다니는 약한 탐사 조명. 밤인 쪽도 새까맣게 사라지지 않는다.
  const headlight = new THREE.DirectionalLight(0xcfe2ff, 0.24);
  scene.add(headlight, headlight.target);

  // 태양
  const sunGeometry = new THREE.SphereGeometry(SUN.displayRadius, 128, 64);
  const sunMaterial =
    backend === BACKEND_WEBGPU
      ? gpuMaterials.createSunMaterial(gfx.three, maps.get(SUN.texture), { intensity: 1.35 }).material
      : createSunMaterial(maps.get(SUN.texture), { intensity: 1.35 });
  const sunMesh = new THREE.Mesh(sunGeometry, sunMaterial);
  sunMesh.userData.bodyId = SUN.id;
  scene.add(sunMesh);
  // 코로나 셰이더는 GLSL 전용이라 WebGPU에서는 스프라이트 후광으로 대신한다.
  const corona = backend === BACKEND_WEBGPU ? null : createCorona(scene, SUN.displayRadius);
  if (!corona) createGlowSprites(scene, SUN.displayRadius);

  const bodies = new Map();
  const planetRecords = new Map();
  const pickables = [sunMesh];

  bodies.set(SUN.id, {
    data: SUN,
    kind: "sun",
    mesh: sunMesh,
    material: sunMaterial,
    radius: SUN.displayRadius,
    position: new THREE.Vector3(),
    spinCurrent: 0,
  });

  for (const planet of ORBITING_BODIES) {
    const record = createPlanetGroup(planet, maps, scene, gfx, gpuMaterials);
    planetRecords.set(planet.id, record);
    bodies.set(planet.id, record);
    pickables.push(record.mesh);
    if (record.ring) pickables.push(record.ring);
    if (record.cloudMesh) pickables.push(record.cloudMesh);
  }

  for (const moon of MOONS) {
    const record = createMoonRecord(moon, maps, scene);
    if (moon.atmosphereColor) attachMoonAtmosphere(record, scene, gfx, gpuMaterials);
    bodies.set(moon.id, record);
    pickables.push(record.mesh);
  }

  const asteroidBelt = createBelt(scene, {
    innerAU: BELT.innerAU,
    outerAU: BELT.outerAU,
    count: BELT.count,
    color: BELT.color,
    size: 0.17,
    spread: 2.2,
  });
  const kuiperBelt = createKuiperBelt(scene, {
    innerAU: KUIPER_BELT.innerAU,
    outerAU: KUIPER_BELT.outerAU,
    count: KUIPER_BELT.count,
    color: KUIPER_BELT.color,
  }, gfx);

  // 후처리 — 블룸(태양/도시 불빛)과 톤매핑.
  // WebGPU 경로는 TSL BloomNode 기반 PostProcessing으로 동일한 효과를 낸다.
  let composer = null;
  let bloomPass = null;
  let gpuPost = null;
  if (backend === BACKEND_WEBGPU) {
    gpuPost = gpuMaterials.createSolarPostProcessing(renderer, scene, camera, {
      strength: 0.52,
      radius: 0.4,
      threshold: 0.86,
    });
  } else {
    // 후처리 — 블룸(태양/도시 불빛)과 톤매핑
    composer = new EffectComposer(renderer);
    // 후처리를 거치면 캔버스의 계단 현상 제거가 적용되지 않으므로 렌더 타깃에서 직접 한다.
    composer.renderTarget1.samples = 4;
    composer.renderTarget2.samples = 4;
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.92);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  const compare = createCompareScene({ maps, sky: { geometry: skyGeometry, material: skyMaterial }, sunMaterial });
  let compareActive = false;

  let bloomEnabled = true;
  let orbitsVisible = true;
  let width = 1;
  let height = 1;
  let viewShiftY = 0;
  let viewShiftX = 0;

  /**
   * 초점을 맞춘 천체가 정보 패널에 가리지 않도록 렌더 중심을 옮긴다.
   * viewShiftY > 0 이면 장면이 화면 위로, viewShiftX > 0 이면 화면 왼쪽으로 이동한다.
   */
  function setViewShift({ y = 0, x = 0 } = {}) {
    viewShiftY = Math.max(-0.3, Math.min(0.3, y));
    viewShiftX = Math.max(-0.3, Math.min(0.3, x));
    applyViewOffset();
  }

  function applyViewOffset() {
    if (Math.abs(viewShiftY) <= 0.001 && Math.abs(viewShiftX) <= 0.001) {
      camera.clearViewOffset();
      return;
    }
    const offsetX = Math.round(width * viewShiftX);
    const offsetY = Math.round(height * viewShiftY);
    camera.setViewOffset(width, height, offsetX, offsetY, width, height);
  }

  function resize() {
    const parent = activeCanvas.parentElement || document.body;
    width = Math.max(1, parent.clientWidth);
    height = Math.max(1, parent.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    if (composer) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    } else if (gpuPost) {
      gpuPost.setSize(width, height);
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    applyViewOffset();
    compare.resize(width, height);
    if (starLayer.material.uniforms?.uPixelRatio) {
      starLayer.material.uniforms.uPixelRatio.value = pixelRatio;
    }
    for (const record of planetRecords.values()) {
      record.orbitMaterial.uniforms?.uResolution.value.set(width, height);
    }
  }

  function setBloomEnabled(enabled) {
    bloomEnabled = enabled;
    if (gpuPost) gpuPost.setBloomEnabled(enabled);
  }

  function setPixelRatioCap(cap) {
    pixelRatioCap = Math.max(1, cap);
    resize();
  }

  function setOrbitsVisible(visible) {
    orbitsVisible = visible;
    for (const record of planetRecords.values()) {
      record.orbitLine.visible = visible;
    }
  }

  /** 고른 천체의 궤도는 밝게, 가까이에서 볼 때 나머지 궤도는 배경으로 물러나게 한다. */
  function setOrbitHighlight(id, { focused = false } = {}) {
    for (const record of planetRecords.values()) {
      const active = record.data.id === id;
      const opacity = active ? (focused ? 0.55 : 1) : focused ? 0.16 : 0.62;
      if (record.orbitMaterial.uniforms) {
        record.orbitMaterial.uniforms.uOpacity.value = opacity;
        record.orbitMaterial.uniforms.uWidth.value = active && !focused ? 3.4 : 2.4;
      } else {
        record.orbitMaterial.opacity = opacity * 0.6;
      }
    }
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function raycastFromEvent(event) {
    const rect = activeCanvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    for (const hit of hits) {
      const id = hit.object.userData.bodyId;
      if (id) return id;
    }
    return null;
  }

  const tempSunDirection = new THREE.Vector3();
  const axisQuaternion = new THREE.Quaternion();
  let elapsed = 0;

  let previousDays = null;

  /**
   * 실제 자전 각도를 따라가되 눈으로 볼 수 있는 속도를 넘지 않는다.
   * 자전 방향은 축 기울기(90° 초과면 역방향)에 이미 들어 있으므로 여기서는 크기만 쓴다.
   */
  function updateSpin(record, days, dt, limit) {
    if (!record.mesh) return;
    if (dt > 0) {
      const hours = Math.abs(record.data.rotationHours);
      const elapsedDays = previousDays === null ? 0 : days - previousDays;
      const rate = Math.abs(spinAngleRad(hours, elapsedDays)) / dt;
      if (rate > limit) {
        record.spinCurrent += Math.sign(elapsedDays) * limit * dt;
      } else {
        const delta = wrapAngle(spinAngleRad(hours, days) - record.spinCurrent);
        record.spinCurrent += clampAngularStep(delta, limit * 2 * dt);
      }
      record.spinCurrent %= TAU;
    }
    record.mesh.rotation.y = record.spinCurrent;
  }

  const cloudDrift = new Map();

  function update(days, dt, { focused = false, hold = false } = {}) {
    elapsed += dt;
    const spinLimit = hold ? 0 : focused ? SPIN_LIMIT_FOCUS : SPIN_LIMIT_OVERVIEW;

    // 태양 자전과 표면 플라스마 애니메이션
    const sunRecord = bodies.get(SUN.id);
    updateSpin(sunRecord, days, dt, spinLimit);
    sunMaterial.uniforms.uTime.value = elapsed;
    if (corona) corona.material.uniforms.uTime.value = elapsed;
    if (starLayer.material.uniforms?.uTime) starLayer.material.uniforms.uTime.value = elapsed;

    for (const planet of ORBITING_BODIES) {
      const record = planetRecords.get(planet.id);
      const position = visualOrbitPosition(planet.orbit, days);
      if (record.cloudMesh && dt > 0) {
        cloudDrift.set(planet.id, (cloudDrift.get(planet.id) ?? 0) + dt * (planet.cloudDrift ?? 0.01));
      }
      record.position.set(position.x, position.y, position.z);
      record.group.position.copy(record.position);

      updateSpin(record, days, dt, spinLimit);
      if (record.orbitMaterial.uniforms) {
        record.orbitMaterial.uniforms.uHead.value = orbitPhase(planet.orbit, days);
      }
      tempSunDirection.copy(record.position).multiplyScalar(-1).normalize();

      if (record.material.uniforms?.sunDirection) {
        record.material.uniforms.sunDirection.value.copy(tempSunDirection);
      }
      if (record.cloudMaterial) {
        record.cloudMaterial.uniforms.sunDirection.value.copy(tempSunDirection);
        record.cloudMesh.rotation.y = record.spinCurrent * 1.03 + (cloudDrift.get(planet.id) ?? 0);
      }
      if (record.atmosphereMaterial) {
        record.atmosphereMaterial.uniforms.sunDirection.value.copy(tempSunDirection);
        record.atmosphereMaterial.uniforms.planetCenter.value.copy(record.position);
      }
      if (record.ringMaterial) {
        record.ringMaterial.uniforms.sunDirection.value.copy(tempSunDirection);
        record.ringMaterial.uniforms.planetWorldPosition.value.copy(record.position);
      }
      if (record.ringShadow) {
        record.ringShadow.ringShadowCenter.value.copy(record.position);
        getBodyPole(planet.id, record.ringShadow.ringShadowNormal.value);
      }
    }

    // 위성: 부모 행성 위치 + 경사 궤도
    for (const moon of MOONS) {
      const record = bodies.get(moon.id);
      const parentPosition = findMoonParentPosition(moon, planetRecords);
      const parentRecord = planetRecords.get(moon.parent);
      const orbitRadius = (parentRecord?.radius ?? 1) * moon.orbitRadius;

      const angle = TAU * (days / moon.periodDays) + moon.phase;
      const inclination = (moon.inclination ?? 0) * DEG;
      const x = Math.cos(angle) * orbitRadius;
      const z = Math.sin(angle) * orbitRadius;
      record.position.set(
        parentPosition.x + x,
        parentPosition.y + Math.sin(angle) * Math.sin(inclination) * orbitRadius,
        parentPosition.z + z,
      );
      record.mesh.position.copy(record.position);
      // 조석 고정: 공전과 같은 각도로 자전한다.
      record.mesh.rotation.y = -angle + Math.PI;
      if (record.atmosphere) {
        record.atmosphere.position.copy(record.position);
        record.atmosphereMaterial.uniforms.planetCenter.value.copy(record.position);
        record.atmosphereMaterial.uniforms.sunDirection.value.copy(record.position).multiplyScalar(-1).normalize();
      }
    }

    asteroidBelt.rotation.y = (days / 1680) * TAU * 0.35;
    kuiperBelt.rotation.y = (days / 90000) * TAU * 0.35;
    kuiperBelt.rotation.x = 0.02;
    previousDays = days;
  }

  function render() {
    const view = compareActive ? compare : { scene, camera };
    if (!compareActive) {
      // 하늘은 카메라를 따라다녀 아무리 멀리 가도 가까워지지 않는다.
      sky.position.copy(camera.position);
      starLayer.position.copy(camera.position);
      if (corona) corona.quaternion.copy(camera.quaternion);
      headlight.position.copy(camera.position);
      headlight.target.position.copy(controls.target);
    }
    if (gpuPost && !compareActive) {
      // 블룸 토글 상태는 gpuPost의 outputNode가 기억한다.
      gpuPost.render();
    } else if (bloomEnabled && composer) {
      composer.passes[0].scene = view.scene;
      composer.passes[0].camera = view.camera;
      composer.render();
    } else {
      renderer.render(view.scene, view.camera);
    }
  }

  function setFocusMode(focused, id = null) {
    if (corona) corona.material.uniforms.uStrength.value = id === SUN.id ? 0.5 : 1;
    controls.maxPolarAngle = focused ? FOCUS_MAX_POLAR : OVERVIEW_MAX_POLAR;
    headlight.intensity = focused ? 0.3 : 0.24;
  }

  function setCompareActive(active) {
    compareActive = active;
    // 비교 장면에서는 태양이 화면을 크게 채우므로 눈부시지 않게 낮춘다.
    sunMaterial.uniforms.uIntensity.value = active ? 0.85 : SUN_INTENSITY;
    controls.enabled = !active;
  }

  const pointVector = new THREE.Vector3();

  /**
   * 탐사 포인트의 월드 위치와 바깥 방향.
   * 경도·위도는 텍스처 좌표이므로 자전하는 메시를, 고리는 자전하지 않는 기울기 그룹을 기준으로 삼는다.
   */
  function getPointPosition(bodyId, point, target, normal) {
    const record = bodies.get(bodyId);
    if (!record) return false;
    const lon = point.lon * DEG;
    const lat = (point.lat ?? 0) * DEG;
    const anchor = point.ring ? record.tilt : record.mesh;
    anchor.updateWorldMatrix(true, false);
    pointVector
      .set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))
      .multiplyScalar(record.radius * (point.ring ?? 1.004));
    target.copy(pointVector).applyMatrix4(anchor.matrixWorld);
    normal.copy(target).sub(record.position).normalize();
    return true;
  }

  function getBodyWorldPosition(id) {
    const body = bodies.get(id);
    return body ? body.position.clone() : new THREE.Vector3();
  }

  /** 천체의 자전축(북극) 월드 방향. 궤도면 기준으로 기울어진 실제 자전축을 돌려준다. */
  function getBodyPole(id, target = new THREE.Vector3()) {
    const record = bodies.get(id);
    if (!record) return target.set(0, 1, 0);
    if (record.kind === "planet" && record.tilt) {
      target.set(0, 1, 0).applyQuaternion(record.tilt.getWorldQuaternion(axisQuaternion));
      return target.normalize();
    }
    return target.set(0, 1, 0);
  }

  function getBodyRadius(id) {
    const body = bodies.get(id);
    return body?.radius ?? 1;
  }

  function getBody(id) {
    return bodies.get(id) ?? null;
  }

  setOrbitHighlight(null);
  resize();
  return {
    scene,
    camera,
    renderer,
    controls,
    composer,
    bloomPass,
    backend,
    postProcessing: gpuPost,
    bodies,
    pickables,
    textures,
    update,
    render,
    resize,
    setViewShift,
    setBloomEnabled,
    setPixelRatioCap,
    setOrbitsVisible,
    setOrbitHighlight,
    raycastFromEvent,
    getBodyWorldPosition,
    getBodyPole,
    getBodyRadius,
    getBody,
    getPointPosition,
    compare,
    setCompareActive,
    setFocusMode,
    maps,
    orbitPathPoints,
    dispose() {
      controls.dispose();
      if (composer) composer.dispose();
      if (gpuPost) gpuPost.dispose();
      renderer.dispose();
    },
  };
}
