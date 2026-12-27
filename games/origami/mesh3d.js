/**
 * games/origami/mesh3d.js
 * 순수 3D 종이 전개도 메쉬 엔진 (DOM 없음, 브라우저·Node 양용)
 *
 * 좌표계: 오른손 좌표계 (+x 오른쪽, +y 위쪽, +z 카메라 쪽)
 * 모든 면은 정지(평면) 상태에서 CCW(법선 +z)로 정규화되며,
 * 각 정점은 원래 평면 종이 위의 불변 (u, v)와 현재 3D (x, y, z)를 함께 유지한다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiMesh3D = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const EPS = 1e-6;
  const AREA_EPS = 1e-7;

  // --- 3D 벡터 연산 ---
  function v3(x, y, z) { return { x, y, z: z || 0 }; }
  function add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function scale(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  }
  function len(a) { return Math.hypot(a.x, a.y, a.z); }
  function normalize(a) {
    const l = len(a);
    return l > EPS ? { x: a.x / l, y: a.y / l, z: a.z / l } : { x: 0, y: 0, z: 0 };
  }
  function dist3(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
  function distUV(a, b) { return Math.hypot(a.u - b.u, a.v - b.v); }

  /**
   * 로드리게스 3D 회전 공식:
   * 점 p를 기준점 origin을 지나는 단위축 axisUnit 둘레로 angle(라디안) 회전
   */
  function rodriguesRotate(p, origin, axisUnit, angle) {
    const r = sub(p, origin);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const kDotR = dot(axisUnit, r);
    const kCrossR = cross(axisUnit, r);
    return {
      u: p.u,
      v: p.v,
      x: origin.x + r.x * c + kCrossR.x * s + axisUnit.x * kDotR * (1 - c),
      y: origin.y + r.y * c + kCrossR.y * s + axisUnit.y * kDotR * (1 - c),
      z: origin.z + r.z * c + kCrossR.z * s + axisUnit.z * kDotR * (1 - c)
    };
  }

  function cloneVert(p) {
    return { u: p.u, v: p.v, x: p.x, y: p.y, z: p.z };
  }

  function cloneFace(f) {
    return {
      id: f.id,
      parentId: f.parentId,
      verts: f.verts.map(cloneVert),
      frontUp: f.frontUp,
      stackRank: f.stackRank,
      tags: Array.isArray(f.tags) ? f.tags.slice() : []
    };
  }

  function cloneMesh(mesh) {
    return {
      width: mesh.width,
      height: mesh.height,
      aspect: mesh.aspect,
      nextFaceId: mesh.nextFaceId,
      faces: mesh.faces.map(cloneFace),
      creases: mesh.creases.map(function (c) {
        return { u1: c.u1, v1: c.v1, u2: c.u2, v2: c.v2, kind: c.kind };
      })
    };
  }

  /**
   * 초기 평면 종이 메쉬 생성
   * @param {Object} opts
   * @param {number} [opts.aspect=1] - height / width 비율 (1 = 정사각형, Math.SQRT2 = A4 세로)
   * @param {number} [opts.initialRotationDeg=0] - 초기 평면 회전 각도 (예: 종이컵 마름모 45도)
   */
  function createPaperMesh(opts) {
    const o = opts || {};
    const aspect = o.aspect || 1;
    const width = 1;
    const height = aspect;
    const hw = width / 2;
    const hh = height / 2;
    const rad = ((o.initialRotationDeg || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    function makeV(u, v) {
      const lx = u - hw;
      const ly = v - hh;
      return {
        u: u,
        v: v,
        x: lx * cos - ly * sin,
        y: lx * sin + ly * cos,
        z: 0
      };
    }

    const verts = [
      makeV(0, 0),
      makeV(width, 0),
      makeV(width, height),
      makeV(0, height)
    ];

    return {
      width: width,
      height: height,
      aspect: aspect,
      nextFaceId: 1,
      faces: [
        {
          id: 0,
          verts: verts,
          frontUp: true,
          stackRank: 0,
          tags: ['root']
        }
      ],
      creases: []
    };
  }

  // --- 면 기하 계산 ---
  function faceNormal(verts) {
    if (verts.length < 3) return v3(0, 0, 1);
    let nx = 0, ny = 0, nz = 0;
    // 뉴웰(Newell) 방법으로 볼록 폴리곤의 안정적 법선 계산
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      nx += (a.y - b.y) * (a.z + b.z);
      ny += (a.z - b.z) * (a.x + b.x);
      nz += (a.x - b.x) * (a.y + b.y);
    }
    return normalize({ x: nx, y: ny, z: nz });
  }

  function faceArea3D(verts) {
    if (verts.length < 3) return 0;
    let sx = 0, sy = 0, sz = 0;
    const o = verts[0];
    for (let i = 1; i < verts.length - 1; i++) {
      const c = cross(sub(verts[i], o), sub(verts[i + 1], o));
      sx += c.x; sy += c.y; sz += c.z;
    }
    return 0.5 * Math.hypot(sx, sy, sz);
  }

  function faceAreaUV(verts) {
    if (verts.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      sum += a.u * b.v - b.u * a.v;
    }
    return Math.abs(sum) * 0.5;
  }

  function faceCentroid(verts) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < verts.length; i++) {
      x += verts[i].x; y += verts[i].y; z += verts[i].z;
    }
    const n = verts.length || 1;
    return { x: x / n, y: y / n, z: z / n };
  }

  function dedupePolygonVerts(verts) {
    const out = [];
    for (let i = 0; i < verts.length; i++) {
      const cur = verts[i];
      const prev = out.length ? out[out.length - 1] : null;
      if (!prev || dist3(cur, prev) > EPS) {
        out.push(cur);
      }
    }
    if (out.length > 1 && dist3(out[0], out[out.length - 1]) <= EPS) {
      out.pop();
    }
    return out;
  }

  /**
   * 3D 평면(planeOrigin, planeNormal)으로 볼록 면을 분할
   * - neg: dot(v - origin, normal) <= 0  (고정 쪽)
   * - pos: dot(v - origin, normal) >= 0  (이동 쪽)
   * - intersectionEdge: 절단선 위 두 교점(있는 경우, UV 주름 기록에 사용)
   */
  function splitFaceByPlane(face, planeOrigin, planeNormal) {
    const verts = face.verts;
    const dists = verts.map(function (p) {
      return dot(sub(p, planeOrigin), planeNormal);
    });

    let hasPos = false;
    let hasNeg = false;
    for (let i = 0; i < dists.length; i++) {
      if (dists[i] > EPS) hasPos = true;
      if (dists[i] < -EPS) hasNeg = true;
    }

    if (!hasPos) {
      return { neg: cloneFace(face), pos: null, cutEdge: null };
    }
    if (!hasNeg) {
      return { neg: null, pos: cloneFace(face), cutEdge: null };
    }

    const negVerts = [];
    const posVerts = [];
    const cutPoints = [];

    for (let i = 0; i < verts.length; i++) {
      const j = (i + 1) % verts.length;
      const a = verts[i];
      const b = verts[j];
      const da = dists[i];
      const db = dists[j];

      if (da <= EPS) negVerts.push(cloneVert(a));
      if (da >= -EPS) posVerts.push(cloneVert(a));
      if (Math.abs(da) <= EPS) cutPoints.push(cloneVert(a));

      if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
        const t = da / (da - db);
        const inter = {
          u: a.u + (b.u - a.u) * t,
          v: a.v + (b.v - a.v) * t,
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t
        };
        negVerts.push(cloneVert(inter));
        posVerts.push(cloneVert(inter));
        cutPoints.push(cloneVert(inter));
      }
    }

    const cleanNeg = dedupePolygonVerts(negVerts);
    const cleanPos = dedupePolygonVerts(posVerts);
    const cleanCut = dedupePolygonVerts(cutPoints);

    const negFace = cleanNeg.length >= 3 && faceArea3D(cleanNeg) > AREA_EPS
      ? Object.assign(cloneFace(face), { verts: cleanNeg })
      : null;
    const posFace = cleanPos.length >= 3 && faceArea3D(cleanPos) > AREA_EPS
      ? Object.assign(cloneFace(face), { verts: cleanPos })
      : null;

    const cutEdge = cleanCut.length >= 2 ? [cleanCut[0], cleanCut[cleanCut.length - 1]] : null;
    return { neg: negFace, pos: posFace, cutEdge: cutEdge };
  }

  /**
   * 평면(z ≈ 0)에 놓인 면을 항상 CCW(법선 +z)로 정규화.
   * 정점 순서를 뒤집었을 때만 frontUp을 반전시켜 물리적 앞/뒷면을 보존한다.
   */
  function normalizeFlatFace(face) {
    const f = cloneFace(face);
    for (let i = 0; i < f.verts.length; i++) {
      if (Math.abs(f.verts[i].z) < 1e-5) f.verts[i].z = 0;
    }
    const n = faceNormal(f.verts);
    if (n.z < -0.5) {
      f.verts.reverse();
      f.frontUp = !f.frontUp;
    }
    return f;
  }

  /**
   * stackRank를 0부터 시작하는 연속 정수로 압축(같은 rank를 공유하던 면들은 계속 공유).
   */
  function normalizeRanks(faces) {
    const unique = Array.from(new Set(faces.map(function (f) { return f.stackRank; })))
      .sort(function (a, b) { return a - b; });
    const map = new Map();
    unique.forEach(function (r, idx) { map.set(r, idx); });
    faces.forEach(function (f) { f.stackRank = map.get(f.stackRank); });
    return faces;
  }

  /**
   * layerScope 규칙에 따라 이동 대상 면(Face)을 선별한다.
   * - 'all': 평면의 이동 쪽에 걸치는 모든 면
   * - 'top': 이동 쪽에 걸치는 면들 중 최상단 stackRank 그룹
   * - { topN: k }: 이동 쪽에 걸치는 면들 중 상위 k개 stackRank 그룹
   * - 'bottom': 이동 쪽에 걸치는 면들 중 최하단 stackRank 그룹
   * - { tag: 'wingA' }: 해당 태그를 보유한 면들
   */
  function matchesLayerScope(faces, scope, planeOrigin, planeNormal) {
    const s = scope || 'all';
    const candidates = faces.filter(function (f) {
      return f.verts.some(function (p) {
        return dot(sub(p, planeOrigin), planeNormal) > EPS;
      });
    });

    if (s === 'all') {
      return new Set(candidates.map(function (f) { return f.id; }));
    }
    if (typeof s === 'object' && s.tag) {
      return new Set(
        candidates
          .filter(function (f) { return f.tags && f.tags.indexOf(s.tag) !== -1; })
          .map(function (f) { return f.id; })
      );
    }

    const ranksDesc = Array.from(new Set(candidates.map(function (f) { return f.stackRank; })))
      .sort(function (a, b) { return b - a; });

    let allowedRanks;
    if (s === 'top') {
      allowedRanks = new Set(ranksDesc.slice(0, 1));
    } else if (s === 'bottom') {
      allowedRanks = new Set(ranksDesc.slice(-1));
    } else if (typeof s === 'object' && s.topN) {
      allowedRanks = new Set(ranksDesc.slice(0, s.topN));
    } else if (typeof s === 'object' && s.bottomN) {
      allowedRanks = new Set(ranksDesc.slice(-s.bottomN));
    } else {
      allowedRanks = new Set(ranksDesc);
    }

    return new Set(
      candidates
        .filter(function (f) { return allowedRanks.has(f.stackRank); })
        .map(function (f) { return f.id; })
    );
  }

  /**
   * 전개도(Crease Pattern) 펼치기 보간: t=0 현재 3D 상태, t=1 원래 평면 종이
   */
  function unfoldToCreasePattern(mesh, t) {
    const k = Math.max(0, Math.min(1, t));
    const hw = mesh.width / 2;
    const hh = mesh.height / 2;
    const copy = cloneMesh(mesh);
    copy.faces.forEach(function (f) {
      f.verts.forEach(function (p) {
        const tx = p.u - hw;
        const ty = p.v - hh;
        const tz = 0;
        p.x = p.x + (tx - p.x) * k;
        p.y = p.y + (ty - p.y) * k;
        p.z = p.z + (tz - p.z) * k;
      });
    });
    return copy;
  }

  function meshBounds3D(mesh) {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    mesh.faces.forEach(function (f) {
      f.verts.forEach(function (p) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.z < minZ) minZ = p.z;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
        if (p.z > maxZ) maxZ = p.z;
      });
    });
    return { minX, minY, minZ, maxX, maxY, maxZ };
  }

  /**
   * 등거리(Isometry) 불변식 검증:
   * 모든 면의 3D 변 길이와 면적이 원래 UV 평면 변 길이·면적과 일치하는지 측정
   */
  function verifyIsometry(mesh) {
    let maxEdgeError = 0;
    let maxAreaError = 0;
    let totalUVArea = 0;
    let total3DArea = 0;

    mesh.faces.forEach(function (f) {
      const n = f.verts.length;
      for (let i = 0; i < n; i++) {
        const a = f.verts[i];
        const b = f.verts[(i + 1) % n];
        const err = Math.abs(dist3(a, b) - distUV(a, b));
        if (err > maxEdgeError) maxEdgeError = err;
      }
      const aUV = faceAreaUV(f.verts);
      const a3D = faceArea3D(f.verts);
      totalUVArea += aUV;
      total3DArea += a3D;
      const aErr = Math.abs(a3D - aUV);
      if (aErr > maxAreaError) maxAreaError = aErr;
    });

    const expectedTotalArea = mesh.width * mesh.height;
    const totalAreaError = Math.abs(totalUVArea - expectedTotalArea);

    return {
      ok: maxEdgeError < 1e-4 && maxAreaError < 1e-4 && totalAreaError < 1e-4,
      maxEdgeError: maxEdgeError,
      maxAreaError: maxAreaError,
      totalAreaError: totalAreaError,
      total3DArea: total3DArea,
      expectedTotalArea: expectedTotalArea
    };
  }

  return {
    EPS: EPS,
    v3: v3,
    add: add,
    sub: sub,
    scale: scale,
    dot: dot,
    cross: cross,
    len: len,
    normalize: normalize,
    dist3: dist3,
    distUV: distUV,
    rodriguesRotate: rodriguesRotate,
    cloneVert: cloneVert,
    cloneFace: cloneFace,
    cloneMesh: cloneMesh,
    createPaperMesh: createPaperMesh,
    faceNormal: faceNormal,
    faceArea3D: faceArea3D,
    faceAreaUV: faceAreaUV,
    faceCentroid: faceCentroid,
    splitFaceByPlane: splitFaceByPlane,
    normalizeFlatFace: normalizeFlatFace,
    normalizeRanks: normalizeRanks,
    matchesLayerScope: matchesLayerScope,
    unfoldToCreasePattern: unfoldToCreasePattern,
    meshBounds3D: meshBounds3D,
    verifyIsometry: verifyIsometry
  };
});