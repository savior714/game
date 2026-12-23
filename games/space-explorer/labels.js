// 태양계 3D 탐험대 — 화면 위 표시
// 천체 이름표와 탐사 포인트를 3D 위치에 맞춰 놓는다. 가려진 천체와 겹치는 이름표는 숨긴다.

import * as THREE from "three";

import { ALL_BODIES, findBody } from "./data.js";
import { pointsOf } from "./content.js";
import { hasFound } from "./progress.js";

const LABEL_GAP = 12;
const LABEL_HEIGHT = 26;
/** 상단 바와 하단 도크에 걸치는 이름표는 내보내지 않는다. */
const EDGE_TOP = 84;
const EDGE_BOTTOM = 24;
const HANGUL_WIDTH = 15;

const projected = new THREE.Vector3();
const toBody = new THREE.Vector3();
const toBlocker = new THREE.Vector3();
const pointPosition = new THREE.Vector3();
const pointNormal = new THREE.Vector3();
const viewDirection = new THREE.Vector3();

export function createLabelLayer({ layer, state, onBody, onPoint }) {
  const labels = new Map();
  const markers = new Map();
  let markerBody = null;

  for (const body of ALL_BODIES) {
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.className = `space-label${body.parent ? " space-label--moon" : ""}`;
    button.dataset.body = body.id;
    button.textContent = body.name;
    button.addEventListener("click", () => onBody(body.id));
    layer.appendChild(button);
    labels.set(body.id, { button, width: body.name.length * HANGUL_WIDTH + 16, shown: false });
  }

  function hide(entry) {
    if (!entry.shown) return;
    entry.shown = false;
    entry.button.classList.remove("is-visible");
  }

  /** 카메라와 천체 사이를 다른 천체가 가로막는지 본다. */
  function isOccluded(scene, id, position, distance) {
    toBody.copy(position).sub(scene.camera.position).normalize();
    for (const blockerId of ["sun", state.followId]) {
      if (!blockerId || blockerId === id) continue;
      const blocker = scene.getBody(blockerId);
      toBlocker.copy(blocker.position).sub(scene.camera.position);
      const along = toBlocker.dot(toBody);
      if (along <= 0 || along >= distance) continue;
      const gap = Math.sqrt(Math.max(0, toBlocker.lengthSq() - along * along));
      if (gap < blocker.radius) return true;
    }
    return false;
  }

  function isRelevant(data) {
    const focused = state.followId ? findBody(state.followId) : null;
    if (!focused) return !data.parent;
    if (data.id === focused.id) return false;
    const family = focused.parent ?? focused.id;
    return data.parent === family || data.id === family || data.id === "sun";
  }

  function updateBodies(scene, width, height) {
    const camera = scene.camera;
    const focalPixels = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const placed = [];
    const candidates = [];

    for (const [id, entry] of labels) {
      const body = scene.getBody(id);
      if (!body || !state.showLabels || !isRelevant(body.data)) {
        hide(entry);
        continue;
      }
      projected.copy(body.position).project(camera);
      const distance = camera.position.distanceTo(body.position);
      const onScreen = projected.z < 1 && Math.abs(projected.x) < 0.98 && Math.abs(projected.y) < 0.94;
      if (!onScreen || isOccluded(scene, id, body.position, distance)) {
        hide(entry);
        continue;
      }
      candidates.push({
        entry,
        distance,
        x: (projected.x * 0.5 + 0.5) * width,
        y: (-projected.y * 0.5 + 0.5) * height,
        radius: (body.radius / distance) * focalPixels,
      });
    }

    candidates.sort((a, b) => a.distance - b.distance);
    for (const { entry, x, y, radius } of candidates) {
      const half = entry.width / 2;
      const below = y + radius + LABEL_GAP + LABEL_HEIGHT / 2;
      const above = y - radius - LABEL_GAP - LABEL_HEIGHT / 2;
      const free = [below, above].find((top) =>
        top > EDGE_TOP && top < height - EDGE_BOTTOM && placed.every((box) => Math.abs(box.x - x) > box.half + half || Math.abs(box.y - top) > LABEL_HEIGHT),
      );
      if (free === undefined) {
        hide(entry);
        continue;
      }
      placed.push({ x, y: free, half });
      entry.button.style.transform = `translate3d(${x.toFixed(1)}px, ${free.toFixed(1)}px, 0) translate(-50%, -50%)`;
      if (!entry.shown) {
        entry.shown = true;
        entry.button.classList.add("is-visible");
      }
    }
  }

  function rebuildMarkers(progress) {
    for (const marker of markers.values()) marker.remove();
    markers.clear();
    markerBody = state.followId;
    if (!markerBody) return;
    pointsOf(markerBody).forEach((point, index) => {
      const marker = document.createElement("button");
      marker.type = "button";
      marker.tabIndex = -1;
      marker.className = "scan-point";
      marker.innerHTML = `<span class="scan-point__ring"></span><span class="scan-point__core">${index + 1}</span>`;
      marker.addEventListener("click", () => onPoint(markerBody, point.id));
      layer.appendChild(marker);
      markers.set(point.id, marker);
    });
    syncMarkers(progress);
  }

  function syncMarkers(progress) {
    if (!markerBody) return;
    for (const [id, marker] of markers) marker.classList.toggle("is-found", hasFound(progress, markerBody, id));
  }

  function updateMarkers(scene, width, height, progress, visible) {
    if (markerBody !== state.followId) rebuildMarkers(progress);
    if (!markerBody) return;
    for (const point of pointsOf(markerBody)) {
      const marker = markers.get(point.id);
      scene.getPointPosition(markerBody, point, pointPosition, pointNormal);
      viewDirection.copy(scene.camera.position).sub(pointPosition).normalize();
      // 고리 위의 점은 바깥 방향이 표면 방향이 아니므로 행성에 가렸는지만 본다.
      const facing = point.ring
        ? !isOccludedPoint(scene, pointPosition)
        : viewDirection.dot(pointNormal) > 0.2;
      projected.copy(pointPosition).project(scene.camera);
      const shown = visible && facing && projected.z < 1;
      marker.classList.toggle("is-visible", shown);
      if (!shown) continue;
      const x = (projected.x * 0.5 + 0.5) * width;
      const y = (-projected.y * 0.5 + 0.5) * height;
      marker.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }

  function isOccludedPoint(scene, position) {
    const body = scene.getBody(markerBody);
    toBody.copy(position).sub(scene.camera.position);
    const distance = toBody.length();
    toBody.divideScalar(distance);
    toBlocker.copy(body.position).sub(scene.camera.position);
    const along = toBlocker.dot(toBody);
    if (along >= distance) return false;
    return toBlocker.lengthSq() - along * along < body.radius * body.radius;
  }

  return {
    labels,
    syncMarkers,
    update(scene, progress, { visible = true, markersVisible = true } = {}) {
      layer.classList.toggle("hidden", !visible);
      if (!visible) return;
      const canvas = scene.renderer.domElement;
      updateBodies(scene, canvas.clientWidth, canvas.clientHeight);
      updateMarkers(scene, canvas.clientWidth, canvas.clientHeight, progress, markersVisible);
    },
  };
}
