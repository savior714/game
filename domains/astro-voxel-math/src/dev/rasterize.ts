/**
 * 소프트웨어 래스터라이저 — 실제 three.js 씬 그래프를 PNG로 굽는다.
 *
 * WebGL·브라우저 없이 "지금 화면에 무엇이 어디에 얼마나 크게 있는가"를
 * 눈으로 검증하기 위한 도구다. 픽셀 셰이더(그림자·금속 반사)는 재현하지 않고,
 * 인스턴스 행렬·인스턴스 색·카메라 투영·깊이 버퍼만 실제 값을 읽어 그린다.
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { Color, Matrix4, type Object3D, type PerspectiveCamera, type Scene, Vector3 } from 'three';

export interface RasterOptions {
  width: number;
  height: number;
  /** 배경 그라데이션 상단/하단 (게임 CSS와 같은 분위기). */
  skyTop: string;
  skyBottom: string;
  /** 캔버스 안쪽 여백(px). 라벨 자리 확보용. */
  padding?: number;
  /** 저장 경로. */
  path: string;
}

/** three.js 씬을 순회해 InstancedMesh 인스턴스를 월드 공간 삼각형으로 모은다. */
type Tri = { tri: Vector3[]; color: Color; alpha: number };

function collectTriangles(scene: Scene): Tri[] {
  const out: Tri[] = [];
  scene.updateMatrixWorld(true);

  const visit = (obj: Object3D, inherited: Color | null): void => {
    const anyObj = obj as unknown as {
      isInstancedMesh?: boolean;
      instanceColor?: {
        getX: (i: number) => number;
        getY: (i: number) => number;
        getZ: (i: number) => number;
      };
      geometry?: {
        attributes?: {
          position?: {
            count: number;
            getX: (i: number) => number;
            getY: (i: number) => number;
            getZ: (i: number) => number;
          };
        };
      };
      material?: {
        color?: Color;
        transparent?: boolean;
        opacity?: number;
        emissive?: Color;
        emissiveIntensity?: number;
      };
      count?: number;
      matrixWorld?: { elements: number[] };
      children?: Object3D[];
    };

    if (anyObj.isInstancedMesh && anyObj.geometry?.attributes?.position) {
      const geo = anyObj.geometry.attributes.position;
      const instCount = anyObj.count ?? 0;
      const local: Vector3[] = [];
      for (let v = 0; v < geo.count; v += 1) {
        local.push(new Vector3(geo.getX(v), geo.getY(v), geo.getZ(v)));
      }
      for (let i = 0; i < instCount; i += 1) {
        const holder = new Matrix4();
        (anyObj as unknown as { getMatrixAt: (i: number, m: Matrix4) => void }).getMatrixAt(
          i,
          holder,
        );
        const e = holder.elements;
        const color = new Color(1, 1, 1);
        if (anyObj.instanceColor) {
          color.setRGB(
            anyObj.instanceColor.getX(i),
            anyObj.instanceColor.getY(i),
            anyObj.instanceColor.getZ(i),
          );
        } else if (anyObj.material?.color) {
          color.copy(anyObj.material.color);
        }
        // 발광 재질(MeshBasicMaterial·emissive)은 조명을 받지 않으므로 밝게 둔다.
        const mat = anyObj.material;
        const emissive = mat?.emissive
          ? mat.emissive.clone().multiplyScalar(Math.min(1, mat.emissiveIntensity ?? 1))
          : null;
        if (emissive) color.add(emissive);
        const world: Vector3[] = [];
        for (const p of local) {
          const x = p.x;
          const y = p.y;
          const z = p.z;
          world.push(
            new Vector3(
              e[0]! * x + e[4]! * y + e[8]! * z + e[12]!,
              e[1]! * x + e[5]! * y + e[9]! * z + e[13]!,
              e[2]! * x + e[6]! * y + e[10]! * z + e[14]!,
            ),
          );
        }
        const alpha = mat?.transparent ? Math.max(0, Math.min(1, mat.opacity ?? 1)) : 1;
        for (let t = 0; t + 2 < world.length; t += 3) {
          out.push({
            tri: [world[t]!, world[t + 1]!, world[t + 2]!],
            color: color.clone(),
            alpha,
          });
        }
      }
    }
    for (const child of anyObj.children ?? []) visit(child, inherited);
  };

  visit(scene, null);
  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}

export function rasterizeScene(scene: Scene, camera: PerspectiveCamera, opts: RasterOptions): void {
  const { width, height } = opts;
  const pad = opts.padding ?? 0;
  const pixels = new Float32Array(width * height * 3);
  const depth = new Float32Array(width * height).fill(Infinity);

  // 하늘 배경 그라데이션
  const top = hexToRgb(opts.skyTop);
  const bottom = hexToRgb(opts.skyBottom);
  for (let y = 0; y < height; y += 1) {
    const t = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      pixels[i] = top[0] + (bottom[0] - top[0]) * t;
      pixels[i + 1] = top[1] + (bottom[1] - top[1]) * t;
      pixels[i + 2] = top[2] + (bottom[2] - top[2]) * t;
    }
  }

  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const project = (p: Vector3): { x: number; y: number; z: number } | null => {
    const v = p.clone().project(camera);
    if (v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * (width - pad * 2) + pad,
      y: (-v.y * 0.5 + 0.5) * (height - pad * 2) + pad,
      z: v.z,
    };
  };

  const tris = collectTriangles(scene);
  const light = new Vector3(0.45, 0.85, 0.35).normalize();

  // 반투명은 뒤에서 앞으로 그려야 알파 블렌딩이 맞는다.
  tris.sort((a, b) => Number(a.alpha === 1) - Number(b.alpha === 1));

  for (const { tri, color, alpha } of tris) {
    const p0 = project(tri[0]!);
    const p1 = project(tri[1]!);
    const p2 = project(tri[2]!);
    if (!p0 || !p1 || !p2) continue;

    // 면 법선으로 간단한 램버트 셰이딩 — 복셀 육면체가 읽히게.
    const edge1 = tri[1]!.clone().sub(tri[0]!);
    const edge2 = tri[2]!.clone().sub(tri[0]!);
    const normal = edge1.clone().cross(edge2).normalize();
    const lambert = Math.abs(normal.dot(light));
    const shade = 0.55 + lambert * 0.55;

    const minX = Math.max(0, Math.floor(Math.min(p0.x, p1.x, p2.x)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(p0.x, p1.x, p2.x)));
    const minY = Math.max(0, Math.floor(Math.min(p0.y, p1.y, p2.y)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(p0.y, p1.y, p2.y)));
    if (minX > maxX || minY > maxY) continue;

    const area = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y);
    if (Math.abs(area) < 1e-9) continue;

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const cx = x + 0.5;
        const cy = y + 0.5;
        const w0 = ((p1.x - cx) * (p2.y - cy) - (p2.x - cx) * (p1.y - cy)) / area;
        const w1 = ((p2.x - cx) * (p0.y - cy) - (p0.x - cx) * (p2.y - cy)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * p0.z + w1 * p1.z + w2 * p2.z;
        const idx = y * width + x;
        if (z >= depth[idx]!) continue;
        depth[idx] = z;
        const i = idx * 3;
        const r = Math.min(1, color.r * shade);
        const g = Math.min(1, color.g * shade);
        const b = Math.min(1, color.b * shade);
        if (alpha >= 1) {
          pixels[i] = r;
          pixels[i + 1] = g;
          pixels[i + 2] = b;
        } else {
          // depthWrite: false 인 발광 골조는 가산 합성(실제 화면에서 빛나는 느낌).
          pixels[i] = Math.min(1, pixels[i]! + r * alpha);
          pixels[i + 1] = Math.min(1, pixels[i + 1]! + g * alpha);
          pixels[i + 2] = Math.min(1, pixels[i + 2]! + b * alpha);
        }
      }
    }
  }

  writePng(opts, pixels, opts.path);
}

/** 최소 PNG 인코더(zlib deflate 사용) — 추가 의존성 없이 저장한다. */
function writePng(opts: RasterOptions, pixels: Float32Array, path: string): void {
  const { width, height } = opts;
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0; // 필터 없음
    for (let x = 0; x < width; x += 1) {
      const src = (y * width + x) * 3;
      const dst = y * (width * 3 + 1) + 1 + x * 3;
      raw[dst] = Math.round(Math.min(1, Math.max(0, pixels[src]!)) * 255);
      raw[dst + 1] = Math.round(Math.min(1, Math.max(0, pixels[src + 1]!)) * 255);
      raw[dst + 2] = Math.round(Math.min(1, Math.max(0, pixels[src + 2]!)) * 255);
    }
  }
  const chunks: Buffer[] = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])];
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcTable: number[] = [];
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    let crc = 0xffffffff;
    for (const byte of Buffer.concat([typeBuf, data])) {
      crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
    }
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  chunks.push(chunk('IHDR', ihdr));
  chunks.push(chunk('IDAT', deflateSync(raw)));
  chunks.push(chunk('IEND', Buffer.alloc(0)));
  writeFileSync(path, Buffer.concat(chunks));
}
