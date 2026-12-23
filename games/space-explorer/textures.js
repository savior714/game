// 태양계 3D 탐험대 — 텍스처 로더
// 행성 표면/범프/야간/구름/고리 텍스처를 한 번에 불러오고 진행률을 보고한다.

import * as THREE from "three";
import { ALL_BODIES, SKY_TEXTURE, TEXTURE_BASE } from "./data.js";

/** 요철·법선·반사 지도는 색이 아니라 수치이므로 색 공간 변환을 하지 않는다. */
const DATA_MAP_FIELDS = ["bumpTexture", "normalTexture", "specularTexture"];
const DATA_MAPS = new Set(ALL_BODIES.flatMap((body) => DATA_MAP_FIELDS.map((field) => body[field]).filter(Boolean)));

function collectTextureNames() {
  const names = new Set();
  for (const body of ALL_BODIES) {
    if (body.texture) names.add(body.texture);
    if (body.bumpTexture) names.add(body.bumpTexture);
    if (body.nightTexture) names.add(body.nightTexture);
    if (body.cloudTexture) names.add(body.cloudTexture);
    if (body.normalTexture) names.add(body.normalTexture);
    if (body.specularTexture) names.add(body.specularTexture);
    if (body.ringTexture) names.add(body.ringTexture);
  }
  names.add(SKY_TEXTURE);
  return [...names];
}

function createFallbackTexture(body, renderer) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = body?.color || "#8a8f98";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "rgba(255,255,255,0.18)");
  gradient.addColorStop(0.5, "rgba(255,255,255,0)");
  gradient.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 140; i += 1) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const radius = 2 + Math.random() * 16;
    ctx.fillStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.05})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {(loaded:number,total:number,label:string)=>void} onProgress
 */
export function createTextureLibrary(renderer, onProgress = () => {}) {
  const loader = new THREE.TextureLoader();
  const cache = new Map();
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const names = collectTextureNames();
  let loaded = 0;

  function configure(texture, name) {
    texture.colorSpace = DATA_MAPS.has(name) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    // 고리 지도는 한 줄만 읽으므로 비등방 필터를 쓰면 촘촘한 띠가 자글거린다.
    texture.anisotropy = name.includes("ring") ? 1 : maxAnisotropy;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  }

  function loadOne(name, fallbackBody) {
    if (cache.has(name)) return cache.get(name);

    const promise = new Promise((resolve) => {
      loader.load(
        `${TEXTURE_BASE}${name}`,
        (texture) => {
          loaded += 1;
          onProgress(loaded, names.length, name);
          resolve(configure(texture, name));
        },
        undefined,
        () => {
          loaded += 1;
          onProgress(loaded, names.length, name);
          // 텍스처가 없더라도 화면이 비지 않도록 대체 텍스처를 쓴다.
          resolve(createFallbackTexture(fallbackBody, renderer));
        },
      );
    });

    cache.set(name, promise);
    return promise;
  }

  async function loadAll() {
    const entries = await Promise.all(
      names.map((name) => {
        const body = ALL_BODIES.find(
          (candidate) =>
            candidate.texture === name ||
            candidate.bumpTexture === name ||
            candidate.nightTexture === name ||
            candidate.cloudTexture === name ||
            candidate.normalTexture === name ||
            candidate.specularTexture === name ||
            candidate.ringTexture === name,
        );
        return loadOne(name, body).then((texture) => [name, texture]);
      }),
    );
    return new Map(entries);
  }

  return {
    names,
    loadAll,
    get: (name) => cache.get(name),
    maxAnisotropy,
  };
}
