// 태양계 3D 탐험대 — 천체 초상
// 이미 불러온 표면 지도를 구에 투영해 작은 그림으로 굽는다. 추가 이미지 파일이 필요 없다.

import { ALL_BODIES } from "./data.js";

const SIZE = 160;
const MAP_W = 512;
const MAP_H = 256;
const LIGHT = [-0.52, 0.5, 0.69];
/** 지도에서 특징이 잘 보이는 경도(도). */
const FACE_LONGITUDE = { earth: 118, jupiter: -40, mars: -75, neptune: 10, pluto: 178, moon: 0, io: 70, sun: 10 };

function readPixels(source, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(source, 0, 0, width, height);
  return context.getImageData(0, 0, width, height).data;
}

function paintBody(body, map, ringMap) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  const output = context.createImageData(SIZE, SIZE);
  const pixels = readPixels(map, MAP_W, MAP_H);
  const ring = ringMap ? readPixels(ringMap, 256, 1) : null;

  const radius = SIZE * (ring ? 0.21 : 0.46);
  const face = ((FACE_LONGITUDE[body.id] ?? 20) * Math.PI) / 180;
  const roll = ring ? 0.32 : 0.16;
  const pitch = ring ? 0.34 : 0.12;
  const [cosR, sinR, cosP, sinP] = [Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch)];

  for (let py = 0; py < SIZE; py += 1) {
    for (let px = 0; px < SIZE; px += 1) {
      const sx = (px + 0.5 - SIZE / 2) / radius;
      const sy = -(py + 0.5 - SIZE / 2) / radius;
      const x = sx * cosR + sy * sinR;
      const yr = -sx * sinR + sy * cosR;
      const distance = Math.hypot(sx, sy);
      const offset = (py * SIZE + px) * 4;
      let [r, g, b, a] = [0, 0, 0, 0];

      if (distance < 1 + 1 / radius) {
        const z = Math.sqrt(Math.max(0, 1 - distance * distance));
        const y = yr * cosP + z * sinP;
        const depth = -yr * sinP + z * cosP;
        const lat = Math.asin(Math.max(-1, Math.min(1, y)));
        const lon = face + Math.atan2(x, depth);
        const u = Math.floor((((lon / (2 * Math.PI) + 0.5) % 1) + 1) % 1 * MAP_W);
        const v = Math.min(MAP_H - 1, Math.floor((0.5 - lat / Math.PI) * MAP_H));
        const at = (v * MAP_W + u) * 4;
        const lambert = sx * LIGHT[0] + sy * LIGHT[1] + z * LIGHT[2];
        const shade = body.id === "sun" ? 0.95 + 0.25 * z : 0.1 + 1.18 * Math.max(0, lambert);
        [r, g, b] = [pixels[at] * shade, pixels[at + 1] * shade, pixels[at + 2] * shade];
        if (body.id === "sun") {
          // 태양 지도는 붉은 필터 사진이라 장면의 태양 색에 맞춰 다시 물들인다.
          const heat = (r * 0.3 + g * 0.6 + b * 0.1) / 255;
          [r, g, b] = [255, 128 + heat * 130, 28 + heat * 150];
        }
        a = Math.max(0, Math.min(1, (1 - distance) * radius + 0.5));
      }

      if (ring) {
        const ringRadius = Math.hypot(x, yr / sinP);
        const across = (ringRadius - body.ringInner) / (body.ringOuter - body.ringInner);
        const inFront = yr < 0 || distance >= 1;
        if (across > 0 && across < 1 && inFront) {
          const at = Math.floor(across * 255) * 4;
          const alpha = ring[at + 3] / 255;
          r = ring[at] * alpha + r * (1 - alpha);
          g = ring[at + 1] * alpha + g * (1 - alpha);
          b = ring[at + 2] * alpha + b * (1 - alpha);
          a = Math.max(a, alpha);
        }
      }
      output.data[offset] = r;
      output.data[offset + 1] = g;
      output.data[offset + 2] = b;
      output.data[offset + 3] = a * 255;
    }
  }
  context.putImageData(output, 0, 0);
  return canvas.toDataURL("image/png");
}

/** @returns {Map<string, string>} 천체 id → data URL */
export function createThumbnails(maps) {
  const thumbnails = new Map();
  for (const body of ALL_BODIES) {
    const map = maps.get(body.texture ?? "earth_day.jpg")?.image;
    if (!map) continue;
    const showRing = body.id === "saturn";
    thumbnails.set(body.id, paintBody(body, map, showRing ? maps.get(body.ringTexture)?.image : null));
  }
  return thumbnails;
}
