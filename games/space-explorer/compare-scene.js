// 태양계 3D 탐험대 — 실제 크기 비교 장면
// 탐험 화면의 행성은 보기 쉽게 크기를 고쳤으므로, 여기서는 반지름(km) 비율을 그대로 쓴다.

import * as THREE from "three";

import { ALL_BODIES, findBody } from "./data.js";

const DEG = Math.PI / 180;
const LARGE = 10;
/** 천체 아래 이름표가 들어갈 높이(px). 낮은 화면에서는 남는 높이의 일부만 쓴다. */
const LABEL_SPACE = 76;
/** 한 줄 세우기에서 태양은 화면 밖으로 이어지는 거대한 곡면으로만 보인다. */
const LINEUP = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];

function createRing(body, map) {
  const inner = body.ringInner;
  const outer = body.ringOuter;
  const geometry = new THREE.RingGeometry(inner, outer, 160, 1);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i += 1) {
    const radius = Math.hypot(position.getX(i), position.getY(i));
    uv.setXY(i, (radius - inner) / (outer - inner), 0.5);
  }
  const ring = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

export function createCompareScene({ maps, sky, sunMaterial }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(12, 1, 0.1, 9000);
  scene.add(new THREE.Mesh(sky.geometry, sky.material));
  scene.add(new THREE.HemisphereLight(0x4a6796, 0x0a0c14, 0.5));
  const key = new THREE.DirectionalLight(0xfff2de, 3);
  key.position.set(-0.55, 0.5, 1);
  scene.add(key);

  const models = new Map();
  const geometry = new THREE.SphereGeometry(1, 128, 64);

  function modelOf(id) {
    if (models.has(id)) return models.get(id);
    const body = findBody(id);
    const map = maps.get(body.texture);
    const material =
      id === "sun"
        ? sunMaterial
        : new THREE.MeshStandardMaterial({ map, roughness: body.roughness ?? 0.92 });
    const group = new THREE.Group();
    const tilt = new THREE.Group();
    // 옆에서 나란히 볼 때 특징이 드러나도록 기울기는 작은 쪽 각도로 표시한다.
    tilt.rotation.z = -(body.axialTilt ?? 0) * DEG;
    tilt.rotation.x = body.ringTexture ? 0.16 : 0;
    const mesh = new THREE.Mesh(geometry, material);
    tilt.add(mesh);
    if (body.ringTexture) tilt.add(createRing(body, maps.get(body.ringTexture)));
    group.add(tilt);
    group.visible = false;
    scene.add(group);
    const model = { body, group, mesh, radius: 1 };
    models.set(id, model);
    return model;
  }

  let shown = [];
  let span = { width: 1, height: 1, centerX: 0 };
  let width = 1;
  let height = 1;
  let insets = { top: 84, bottom: 240 };

  function place(id, radius, x) {
    const model = modelOf(id);
    model.radius = radius;
    model.group.scale.setScalar(radius);
    model.group.position.set(x, 0, 0);
    model.group.visible = true;
    return model;
  }

  function clear() {
    for (const model of models.values()) model.group.visible = false;
  }

  function frame() {
    const aspect = width / height;
    const tangent = Math.tan((camera.fov * DEG) / 2);
    // 상단 바와 아래쪽 도구를 뺀 영역에 이름표 자리까지 남겨 맞춘다.
    const free = Math.max(80, height - insets.top - insets.bottom);
    const labelSpace = Math.min(LABEL_SPACE, free * 0.32);
    const usable = Math.max(0.12, (free - labelSpace) / height);
    const distance = Math.max(span.height / usable, span.width / (aspect * 0.86)) / (2 * tangent);
    const centerY = insets.top + (free - labelSpace) / 2;
    const lift = (1 - (2 * centerY) / height) * distance * tangent;
    camera.position.set(span.centerX, -lift, distance);
    camera.lookAt(span.centerX, -lift, 0);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  /** 두 천체를 실제 크기 비율로 나란히 세운다. */
  function setPair(idA, idB) {
    clear();
    const a = findBody(idA);
    const b = findBody(idB);
    const scale = LARGE / Math.max(a.radiusKm, b.radiusKm);
    const reach = (body) => body.radiusKm * scale * (body.ringOuter ?? 1);
    const gap = LARGE * 0.34;
    const total = reach(a) * 2 + gap + reach(b) * 2;
    const left = -total / 2;
    shown = [
      place(idA, a.radiusKm * scale, left + reach(a)),
      place(idB, b.radiusKm * scale, left + reach(a) * 2 + gap + reach(b)),
    ];
    span = { width: total, height: LARGE * 2, centerX: 0 };
    frame();
  }

  /** 모든 행성을 실제 크기 비율로 한 줄에 세운다. */
  function setLineup() {
    clear();
    const scale = LARGE / findBody("jupiter").radiusKm;
    const gap = LARGE * 0.24;
    let x = 0;
    shown = [];
    const sunRadius = findBody("sun").radiusKm * scale;
    shown.push(place("sun", sunRadius, -sunRadius));
    x += gap * 1.6;
    for (const id of LINEUP) {
      const body = findBody(id);
      const reach = body.radiusKm * scale * (body.ringOuter ?? 1);
      shown.push(place(id, body.radiusKm * scale, x + reach));
      x += reach * 2 + gap;
    }
    const left = -LARGE * 0.7;
    span = { width: x - left, height: LARGE * 2, centerX: (x + left) / 2 };
    frame();
  }

  const anchor = new THREE.Vector3();

  /** 이름표를 놓을 화면 좌표. */
  function anchors() {
    return shown.map(({ body, group, radius }) => {
      const isSunEdge = shown.length > 2 && body.id === "sun";
      anchor.set(isSunEdge ? -LARGE * 0.35 : group.position.x, isSunEdge ? 0 : -radius, 0).project(camera);
      return {
        id: body.id,
        name: body.name,
        x: (anchor.x * 0.5 + 0.5) * width,
        y: (-anchor.y * 0.5 + 0.5) * height + (isSunEdge ? 0 : 18),
      };
    });
  }

  return {
    scene,
    camera,
    bodies: ALL_BODIES,
    setPair,
    setLineup,
    setInsets(next) {
      insets = next;
      frame();
    },
    anchors,
    resize(nextWidth, nextHeight) {
      width = nextWidth;
      height = nextHeight;
      frame();
    },
    update(dt) {
      for (const model of shown) model.mesh.rotation.y += dt * 0.16;
    },
  };
}
