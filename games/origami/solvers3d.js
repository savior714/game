/**
 * games/origami/solvers3d.js
 * 복합 3D 리지드 오리가미 솔버 3종 (squashOrOpen / reverseFold / sculpt3D)
 * OrigamiFold.registerSolver를 통해 자동 등록된다. (DOM 없음, 브라우저·Node 양용)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./mesh3d.js'), require('./fold.js'));
  } else {
    root.OrigamiSolvers3D = factory(root.OrigamiMesh3D, root.OrigamiFold);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (M, F) {
  'use strict';

  const Z_AXIS = M.v3(0, 0, 1);

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  /**
   * 3개의 비공선 3D 점 (a, b, c)로 오른손 정규직교 기저 [e1, e2, e3] 생성
   */
  function orthoFrameFromTri(a, b, c) {
    const e1 = M.normalize(M.sub(b, a));
    const ab = M.sub(c, a);
    const e3 = M.normalize(M.cross(e1, ab));
    const e2 = M.cross(e3, e1);
    return { o: a, e1: e1, e2: e2, e3: e3 };
  }

  /**
   * 강체 3D 프레임 변환: src 프레임의 점 p를 dst 프레임으로 등거리 매핑
   */
  function mapPointBetweenFrames(p, src, dst) {
    const rel = M.sub(p, src.o);
    const c1 = M.dot(rel, src.e1);
    const c2 = M.dot(rel, src.e2);
    const c3 = M.dot(rel, src.e3);
    return {
      u: p.u,
      v: p.v,
      x: dst.o.x + dst.e1.x * c1 + dst.e2.x * c2 + dst.e3.x * c3,
      y: dst.o.y + dst.e1.y * c1 + dst.e2.y * c2 + dst.e3.y * c3,
      z: dst.o.z + dst.e1.z * c1 + dst.e2.z * c2 + dst.e3.z * c3
    };
  }

  /**
   * 두 단위벡터 u, v (u·v = c >= 0) 둘 다와 각도 45도(내적 1/√2)를 이루는 단위벡터
   * @param {Object} fallbackDir - u≈v 극한(t→1)에서의 안정적인 e2 방향
   */
  function solveMidpoint45(u, v, sign, fallbackDir) {
    const c = Math.max(0, Math.min(1, M.dot(u, v)));
    const e1 = M.normalize(M.add(u, v));
    const cr = M.cross(u, v);
    const crLen = M.len(cr);
    const e2 = crLen > 1e-6 ? M.scale(cr, 1 / crLen) : M.normalize(fallbackDir);
    const a = 1 / Math.sqrt(1 + c);
    const b = Math.sqrt(Math.max(0, c / (1 + c))) * sign;
    return M.normalize(M.add(M.scale(e1, a), M.scale(e2, b)));
  }

  // =========================================================================
  // 1-A. 사각주머니 (Square Base) 1-DOF 구면 8절 리지드 솔버
  // =========================================================================
  function solveSquareBase(prevMesh, action) {
    const h = 0.5;
    const hDiag = h * Math.SQRT2;
    // 원래 정사각형 UV 정점을 8개 직각이등변삼각형으로 분할
    // 대칭축을 45도 회전한 좌표계(d0=위, d1=좌, d2=아래, d3=우)에서 풀고 원래 방향에 정합
    const SQ2_2 = Math.SQRT1_2;

    // 기준 대칭좌표 → 월드좌표(45도 회전된 마름모 정면 배치)
    function toWorld(p, t) {
      // t=0에서는 원래 정사각형 축(45도 회전 전), t=1에서는 마름모 정면(O가 위쪽 +y)
      const rot = (Math.PI / 4) * (1 - t);
      const c = Math.cos(rot), s = Math.sin(rot);
      const liftY = (hDiag / 2) * t;
      return M.v3(p.x * c - p.y * s, p.x * s + p.y * c + liftY, p.z);
    }

    // 8개 외곽 꼭짓점의 UV 좌표 (원래 1x1 정사각형, 중심 (0.5, 0.5))
    // d0=(1,1) TR, m0=(1,0.5) R, d3=(1,0) BR, m3=(0.5,0) B,
    // d2=(0,0) BL, m2=(0,0.5) L, d1=(0,1) TL, m1=(0.5,1) T
    const uvO = { u: 0.5, v: 0.5 };
    const uvRing = [
      { key: 'd0', u: 1.0, v: 1.0 },
      { key: 'm1', u: 0.5, v: 1.0 },
      { key: 'd1', u: 0.0, v: 1.0 },
      { key: 'm2', u: 0.0, v: 0.5 },
      { key: 'd2', u: 0.0, v: 0.0 },
      { key: 'm3', u: 0.5, v: 0.0 },
      { key: 'd3', u: 1.0, v: 0.0 },
      { key: 'm0', u: 1.0, v: 0.5 }
    ];

    // 사각주머니 최종 4개 면 레이어 태그 (앞면 좌/우, 뒷면 좌/우)
    const triMeta = [
      { tags: ['sqFront', 'sqLeft'],  side: 'front' }, // O-d0-m1
      { tags: ['sqMidA',  'sqLeft'],  side: 'inner' }, // O-m1-d1
      { tags: ['sqMidB',  'sqLeft'],  side: 'inner' }, // O-d1-m2
      { tags: ['sqBack',  'sqLeft'],  side: 'back'  }, // O-m2-d2
      { tags: ['sqBack',  'sqRight'], side: 'back'  }, // O-d2-m3
      { tags: ['sqMidB',  'sqRight'], side: 'inner' }, // O-m3-d3
      { tags: ['sqMidA',  'sqRight'], side: 'inner' }, // O-d3-m0
      { tags: ['sqFront', 'sqRight'], side: 'front' }  // O-m0-d0
    ];

    // t=0에서 prevMesh가 뒤집혀 있었는지 여부 보존
    const initialFrontUp = prevMesh.faces.length ? prevMesh.faces[0].frontUp : false;

    function computePoints(t) {
      const theta = Math.PI * t;
      const half = theta / 2;
      const cosHalf = Math.cos(half);
      const sinHalf = Math.sin(half);

      // 극한 t→1에서 납작 마름모(z=0) 수렴을 보장하는 등거리 파라미터: cos(psi) = cos^2(theta/2)
      const cosPsi = cosHalf * cosHalf;
      const sinPsi = Math.sqrt(Math.max(0, 1 - cosPsi * cosPsi));

      const bVec = M.v3(0, -sinHalf, cosHalf);
      const d0 = M.v3(0, Math.cos(theta), Math.sin(theta));
      const d2 = M.v3(0, -1, 0);
      const d3 = M.v3(cosPsi, sinPsi * bVec.y, sinPsi * bVec.z);
      const d1 = M.v3(-cosPsi, sinPsi * bVec.y, sinPsi * bVec.z);

      const m0 = solveMidpoint45(d0, d3, +1, M.v3(1, 0, 0));
      const m3 = solveMidpoint45(d3, d2, +1, M.v3(1, 0, 0));
      const m1 = solveMidpoint45(d1, d0, +1, M.v3(-1, 0, 0));
      const m2 = solveMidpoint45(d2, d1, +1, M.v3(-1, 0, 0));

      return {
        O:  toWorld(M.v3(0, 0, 0), t),
        d0: toWorld(M.scale(d0, hDiag), t),
        d1: toWorld(M.scale(d1, hDiag), t),
        d2: toWorld(M.scale(d2, hDiag), t),
        d3: toWorld(M.scale(d3, hDiag), t),
        m0: toWorld(M.scale(m0, h), t),
        m1: toWorld(M.scale(m1, h), t),
        m2: toWorld(M.scale(m2, h), t),
        m3: toWorld(M.scale(m3, h), t)
      };
    }

    function buildMeshAt(t, finalize) {
      const pts = computePoints(t);
      const out = M.cloneMesh(prevMesh);
      const faces = [];

      for (let i = 0; i < 8; i++) {
        const aMeta = uvRing[i];
        const bMeta = uvRing[(i + 1) % 8];
        const pO = pts.O;
        const pA = pts[aMeta.key];
        const pB = pts[bMeta.key];

        let face = {
          id: i,
          verts: [
            { u: uvO.u, v: uvO.v, x: pO.x, y: pO.y, z: pO.z },
            { u: aMeta.u, v: aMeta.v, x: pA.x, y: pA.y, z: pA.z },
            { u: bMeta.u, v: bMeta.v, x: pB.x, y: pB.y, z: pB.z }
          ],
          frontUp: initialFrontUp,
          stackRank: 0,
          tags: ['root'].concat(triMeta[i].tags),
          isMovingFlap: true
        };
        if (finalize) {
          face = M.normalizeFlatFace(face);
          face.isMovingFlap = false;
        }
        faces.push(face);
      }

      // 닫히기 직전(t=0.985) 실제 3D z 깊이로 물리적 stackRank 자동 결정!
      const probePts = computePoints(0.985);
      const zOrder = faces.map(function (_, i) {
        const aKey = uvRing[i].key;
        const bKey = uvRing[(i + 1) % 8].key;
        const avgZ = (probePts.O.z + probePts[aKey].z + probePts[bKey].z) / 3;
        return { i: i, avgZ: avgZ };
      }).sort(function (a, b) { return a.avgZ - b.avgZ; });

      // 같은 높이의 좌우 비겹침 짝은 동일한 stackRank 공유 (예: 4층 0,1,2,3)
      let currentRank = 0;
      for (let k = 0; k < zOrder.length; k++) {
        if (k > 0 && Math.abs(zOrder[k].avgZ - zOrder[k - 1].avgZ) > 1e-4) {
          currentRank++;
        }
        faces[zOrder[k].i].stackRank = currentRank;
      }
      M.normalizeRanks(faces);

      out.faces = faces;
      out.nextFaceId = 8;
      // 4개 사각주머니 기본 주름선 기록
      if (finalize) {
        const extraCreases = [
          { u1: 0, v1: 0, u2: 1, v2: 1, kind: 'valley' },
          { u1: 1, v1: 0, u2: 0, v2: 1, kind: 'valley' },
          { u1: 0.5, v1: 0, u2: 0.5, v2: 1, kind: 'mountain' },
          { u1: 0, v1: 0.5, u2: 1, v2: 0.5, kind: 'mountain' }
        ];
        extraCreases.forEach(function (c) { out.creases.push(c); });
      }
      return out;
    }

    const nextMesh = buildMeshAt(1, true);
    return {
      actionType: 'squashOrOpen',
      subType: 'squareBase',
      base: [],
      groups: [{ index: 0, faces: prevMesh.faces }],
      next: nextMesh,
      foldAxis: M.v3(0, -1, 0),
      guideArrows3D: [
        { from: M.v3(-0.42, 0.0, 0.03), ctrl: M.v3(-0.22, -0.18, 0.28), to: M.v3(-0.08, -0.32, 0.04) },
        { from: M.v3(0.42, 0.0, 0.03),  ctrl: M.v3(0.22, -0.18, 0.28),  to: M.v3(0.08, -0.32, 0.04) },
        { from: M.v3(0.0, 0.44, 0.03),  ctrl: M.v3(0.0, 0.05, 0.36),    to: M.v3(0.0, -0.32, 0.04) }
      ],
      evaluateAt: function (progress) {
        const t = Math.max(0, Math.min(1, progress));
        return buildMeshAt(t, t >= 1 - 1e-6);
      }
    };
  }

  // =========================================================================
  // 1-B. 모자 → 마름모 벌려 누르기 (Hat Squash, 종이배 7단계)
  // =========================================================================
  function solveHatSquash(prevMesh, action) {
    // 모자 꼭짓점 T=(0,0), 좌 L=(-s, -s), 우 R=(s, -s), 밑변 중점 M=(0, -s)
    const s = action.halfWidth || 0.5;
    const topY = action.topY || 0;
    const dDiag = s * Math.SQRT2;
    const T0 = M.v3(0, topY, 0);
    const L0 = M.v3(-s, topY - s, 0);
    const R0 = M.v3(s, topY - s, 0);
    const M0 = M.v3(0, topY - s, 0);

    // 모자 메쉬를 세로선 x=0으로 먼저 나누어 좌/우 4섹터(frontL, frontR, backL, backR)로 분류
    const midPlaneOrigin = M.v3(0, topY, 0);
    const midPlaneNormal = M.v3(1, 0, 0);
    const maxRank = Math.max.apply(null, prevMesh.faces.map(function (f) { return f.stackRank; }));
    const halfRank = maxRank / 2;

    const sectorFaces = { FL: [], FR: [], BL: [], BR: [] };
    let nextId = prevMesh.nextFaceId;

    prevMesh.faces.forEach(function (face) {
      const isFrontSide = (face.tags && face.tags.indexOf('frontSheet') !== -1)
        ? true
        : (face.tags && face.tags.indexOf('backSheet') !== -1)
          ? false
          : face.stackRank > halfRank;

      const sp = M.splitFaceByPlane(face, midPlaneOrigin, midPlaneNormal);
      if (sp.neg) {
        sp.neg.id = nextId++;
        (isFrontSide ? sectorFaces.FL : sectorFaces.BL).push(sp.neg);
      }
      if (sp.pos) {
        sp.pos.id = nextId++;
        (isFrontSide ? sectorFaces.FR : sectorFaces.BR).push(sp.pos);
      }
    });

    // t=0 기준 4개 섹터 직교 프레임 (FL/BL은 T-L-M, FR/BR은 T-R-M)
    const srcFrames = {
      FL: orthoFrameFromTri(T0, L0, M0),
      FR: orthoFrameFromTri(T0, R0, M0),
      BL: orthoFrameFromTri(T0, L0, M0),
      BR: orthoFrameFromTri(T0, R0, M0)
    };

    // t에서의 구면 4절 꼭짓점 + Y축 90도 부드러운 정면 회전 + 중앙 정렬
    function dstFramesAt(t) {
      const alpha = (Math.PI / 4) * (1 - t);
      const ca = Math.cos(alpha);
      const sa = Math.sin(alpha);

      const dL = M.v3(-sa * dDiag, -ca * dDiag, 0);
      const dR = M.v3(sa * dDiag, -ca * dDiag, 0);
      const my = -1 / (Math.SQRT2 * ca);
      const mz = Math.sqrt(Math.max(0, 1 - my * my));
      const mF = M.v3(0, my * s, mz * s);
      const mB = M.v3(0, my * s, -mz * s);

      // Y축으로 90*t 도 회전하여 t=1에 정면 XY 마름모로 깔끔하게 착지
      const yaw = (Math.PI / 2) * t;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const shiftY = (dDiag / 2) * t; // T=(0,0) → (0, +dDiag/2)로 중앙 배치

      function xform(p) {
        return M.v3(
          p.x * cy + p.z * sy,
          p.y + topY + shiftY,
          -p.x * sy + p.z * cy
        );
      }

      const T = xform(M.v3(0, 0, 0));
      const L = xform(dL);
      const R = xform(dR);
      const MF = xform(mF);
      const MB = xform(mB);

      return {
        FL: orthoFrameFromTri(T, L, MF),
        FR: orthoFrameFromTri(T, R, MF),
        BL: orthoFrameFromTri(T, L, MB),
        BR: orthoFrameFromTri(T, R, MB)
      };
    }

    function buildMeshAt(t, finalize) {
      const dst = dstFramesAt(t);
      const out = M.cloneMesh(prevMesh);
      out.nextFaceId = nextId;
      const faces = [];

      // 마름모 완성 시 앞쪽 2섹터(FR+BR → +z쪽)와 뒷쪽 2섹터(FL+BL → -z쪽)에 boatFront/boatBack 태그 부여
      // Y축 +90도 회전 후: 원래 -x(L)가 +z(앞쪽), +x(R)가 -z(뒤쪽)!
      const keys = ['FL', 'FR', 'BL', 'BR'];
      keys.forEach(function (k) {
        const isNewFront = (k === 'FL' || k === 'BL'); // L쪽이 +z(앞면)!
        sectorFaces[k].forEach(function (f) {
          let nf = M.cloneFace(f);
          nf.verts = f.verts.map(function (v) {
            return mapPointBetweenFrames(v, srcFrames[k], dst[k]);
          });
          nf.isMovingFlap = !finalize;
          if (finalize) {
            nf = M.normalizeFlatFace(nf);
            nf.tags = nf.tags.concat([isNewFront ? 'boatFront' : 'boatBack']);
            // 앞/뒤 덩어리 스택 순서 재정렬
            nf.stackRank = isNewFront ? (10 + f.stackRank) : (5 - f.stackRank);
          }
          faces.push(nf);
        });
      });

      if (finalize) {
        M.normalizeRanks(faces);
      }
      out.faces = faces;
      return out;
    }

    return {
      actionType: 'squashOrOpen',
      subType: 'hatSquash',
      base: [],
      groups: [{ index: 0, faces: prevMesh.faces }],
      next: buildMeshAt(1, true),
      foldAxis: M.v3(0, -1, 0),
      guideArrows3D: [
        { from: M.v3(-0.36, topY - 0.44, 0.03), ctrl: M.v3(-0.18, topY - 0.56, 0.24), to: M.v3(-0.04, topY - 0.48, 0.03) },
        { from: M.v3(0.36, topY - 0.44, 0.03),  ctrl: M.v3(0.18, topY - 0.56, 0.24),  to: M.v3(0.04, topY - 0.48, 0.03) }
      ],
      evaluateAt: function (progress) {
        const t = Math.max(0, Math.min(1, progress));
        return buildMeshAt(t, t >= 1 - 1e-6);
      }
    };
  }

  // =========================================================================
  // 1-C. 꽃잎접기 (Petal Fold — 학 기본형 Bird Base, 8단계 & 11단계)
  // =========================================================================
  function solvePetalFold(prevMesh, action) {
    // 사각주머니 마름모 반 대각선 hDiag = 0.5 / √2 = 0.35355339
    const hd = 0.5 * Math.SQRT1_2;
    const yH = hd * (Math.SQRT2 - 1);
    const xH = hd * (2 - Math.SQRT2);
    const HL = M.v3(-xH, yH, 0);
    const HR = M.v3(xH, yH, 0);
    const B = M.v3(0, -hd, 0);

    // 앞면 최상단(아이스크림 접기된 좌우 날개 + 중앙 앞판)을 분리
    const wingTag = action.wingTag || 'craneWingFront';
    const legPrefix = action.legPrefix || 'front';

    // 앞면의 가로 주름선 y = yH 아래쪽 중 최상위 2개 rank(아이스크림 접힌 앞겹 + 바탕 앞겹)를 꽃잎접기 대상으로 선별
    const ranksDesc = Array.from(new Set(prevMesh.faces.map(function (f) { return f.stackRank; })))
      .sort(function (a, b) { return b - a; });
    const topRanks = new Set(ranksDesc.slice(0, 2));

    const hingeOrigin = HL;
    const hingeAxis = M.v3(-1, 0, 0); // HL→HR 기준, 아래(B)를 위로(+z) 들어 올리는 valley 축!

    const baseFaces = [];
    const coreFaces = [];      // 가로선 아래 중앙 삼각형 (HL-HR-B)
    const leftWingFaces = [];  // 좌측 아이스크림 접힌 날개 (HL-B 힌지)
    const rightWingFaces = []; // 우측 아이스크림 접힌 날개 (HR-B 힌지)

    const lineHL_B_norm = M.normalize(M.v3(-(B.y - HL.y), B.x - HL.x, 0)); // 좌측 바깥 향함
    const lineHR_B_norm = M.normalize(M.v3(B.y - HR.y, -(B.x - HR.x), 0)); // 우측 바깥 향함
    // 부호 확인: 점 L(-hd, 0)이 바깥(+)인지 체크
    const testL = M.v3(-hd, 0, 0);
    const leftOut = M.dot(M.sub(testL, HL), lineHL_B_norm) > 0 ? lineHL_B_norm : M.scale(lineHL_B_norm, -1);
    const testR = M.v3(hd, 0, 0);
    const rightOut = M.dot(M.sub(testR, HR), lineHR_B_norm) > 0 ? lineHR_B_norm : M.scale(lineHR_B_norm, -1);

    let nextId = prevMesh.nextFaceId;

    prevMesh.faces.forEach(function (face) {
      if (!topRanks.has(face.stackRank)) {
        baseFaces.push(M.cloneFace(face));
        return;
      }
      // 가로선 y = yH 로 위(고정) / 아래(이동) 분할
      const spH = M.splitFaceByPlane(face, HL, M.v3(0, -1, 0));
      if (spH.neg) {
        spH.neg.id = nextId++;
        baseFaces.push(spH.neg);
      }
      if (!spH.pos) return;

      // 최상위 rank(아이스크림으로 접혀 올라온 좌/우 날개)와 그 아래 앞판 코어 구분
      const isIceCreamLayer = face.stackRank === ranksDesc[0];
      if (isIceCreamLayer) {
        const c = M.faceCentroid(spH.pos.verts);
        spH.pos.id = nextId++;
        if (c.x < 0) leftWingFaces.push(spH.pos);
        else rightWingFaces.push(spH.pos);
      } else {
        // 앞판 코어를 HL-B, HR-B 로 분할
        const spL = M.splitFaceByPlane(spH.pos, HL, leftOut);
        if (spL.pos) {
          spL.pos.id = nextId++;
          leftWingFaces.push(spL.pos);
        }
        if (spL.neg) {
          const spR = M.splitFaceByPlane(spL.neg, HR, rightOut);
          if (spR.pos) {
            spR.pos.id = nextId++;
            rightWingFaces.push(spR.pos);
          }
          if (spR.neg) {
            spR.neg.id = nextId++;
            coreFaces.push(spR.neg);
          }
        }
      }
    });

    function buildMeshAt(t, finalize) {
      const out = M.cloneMesh(prevMesh);
      out.nextFaceId = nextId;
      const faces = baseFaces.map(M.cloneFace);
      const maxBaseRank = faces.length
        ? Math.max.apply(null, faces.map(function (f) { return f.stackRank; }))
        : 0;

      // 1. 중앙 코어 삼각형: 가로선 HL-HR을 축으로 0 → π 위로 회전 (100% 등거리!)
      const coreTheta = Math.PI * t;
      const rotCore = function (v) {
        return M.rodriguesRotate(v, hingeOrigin, hingeAxis, coreTheta);
      };
      const B_t = rotCore({ u: 0, v: 0, x: B.x, y: B.y, z: 0 });
      const axisL_t = M.normalize(M.sub(B_t, HL));
      const axisR_t = M.normalize(M.sub(B_t, HR));

      // 2. 좌/우 날개: 0→0.35 살짝 벌어졌다가 0.35→1.0 안쪽 중앙으로 접혀 들어옴
      const wingSwing = Math.sin(Math.PI * t) * 0.55; // 부드러운 3D 꽃잎 열림 각도

      coreFaces.forEach(function (f) {
        let nf = M.cloneFace(f);
        nf.verts = f.verts.map(rotCore);
        nf.isMovingFlap = !finalize;
        if (finalize) {
          nf = M.normalizeFlatFace(nf);
          nf.stackRank = maxBaseRank + 1;
          nf.tags = nf.tags.concat([wingTag]);
        }
        faces.push(nf);
      });

      leftWingFaces.forEach(function (f) {
        let nf = M.cloneFace(f);
        nf.verts = f.verts.map(function (v) {
          const p = rotCore(v);
          return M.rodriguesRotate(p, HL, axisL_t, -wingSwing);
        });
        nf.isMovingFlap = !finalize;
        if (finalize) {
          nf = M.normalizeFlatFace(nf);
          nf.stackRank = maxBaseRank + 2;
          nf.tags = nf.tags.concat(['legLeft', legPrefix + 'LegLeft']);
        }
        faces.push(nf);
      });

      rightWingFaces.forEach(function (f) {
        let nf = M.cloneFace(f);
        nf.verts = f.verts.map(function (v) {
          const p = rotCore(v);
          return M.rodriguesRotate(p, HR, axisR_t, +wingSwing);
        });
        nf.isMovingFlap = !finalize;
        if (finalize) {
          nf = M.normalizeFlatFace(nf);
          nf.stackRank = maxBaseRank + 2;
          nf.tags = nf.tags.concat(['legRight', legPrefix + 'LegRight']);
        }
        faces.push(nf);
      });

      if (finalize) M.normalizeRanks(faces);
      out.faces = faces;
      return out;
    }

    return {
      actionType: 'squashOrOpen',
      subType: 'petalFold',
      base: baseFaces,
      groups: [{ index: 0, faces: coreFaces.concat(leftWingFaces, rightWingFaces) }],
      next: buildMeshAt(1, true),
      foldAxis: M.v3(0, 1, 0),
      guideArrows3D: [
        { from: M.v3(0, -hd * 0.85, 0.03), ctrl: M.v3(0, 0.1, 0.42), to: M.v3(0, hd * 1.6, 0.03) }
      ],
      evaluateAt: function (progress) {
        const t = Math.max(0, Math.min(1, progress));
        return buildMeshAt(t, t >= 1 - 1e-6);
      }
    };
  }

  // =========================================================================
  // 2. 안쪽 뒤집어 접기 (Inside Reverse Fold — 학 꼬리·목·부리)
  // =========================================================================
  function solveReverseFold(prevMesh, action) {
    const frame = F.resolveHingeFrame(action.crease, action.sidePoint);
    const targetIds = M.matchesLayerScope(prevMesh.faces, action.layerScope || 'all', frame.origin, frame.moveNormal);

    const baseFaces = [];
    const frontHalf = [];
    const backHalf = [];
    let nextId = prevMesh.nextFaceId;

    // 대상 면들의 rank 중간값으로 앞 겹 / 뒤 겹 자동 분리
    const targetFaces = prevMesh.faces.filter(function (f) { return targetIds.has(f.id); });
    const ranks = targetFaces.map(function (f) { return f.stackRank; });
    const midRank = ranks.length ? (Math.min.apply(null, ranks) + Math.max.apply(null, ranks)) / 2 : 0;

    prevMesh.faces.forEach(function (face) {
      if (!targetIds.has(face.id)) {
        baseFaces.push(M.cloneFace(face));
        return;
      }
      const sp = M.splitFaceByPlane(face, frame.origin, frame.moveNormal);
      if (sp.neg) {
        sp.neg.id = nextId++;
        baseFaces.push(sp.neg);
      }
      if (sp.pos) {
        sp.pos.id = nextId++;
        if (face.stackRank >= midRank) frontHalf.push(sp.pos);
        else backHalf.push(sp.pos);
      }
    });

    // 이동 플랩의 중심 → 반사 지점(안내 화살표용)
    const allMov = frontHalf.concat(backHalf);
    let cx = 0, cy = 0;
    allMov.forEach(function (f) {
      const c = M.faceCentroid(f.verts);
      cx += c.x; cy += c.y;
    });
    const from3 = allMov.length ? M.v3(cx / allMov.length, cy / allMov.length, 0.02) : M.v3(0, 0, 0);
    const to3 = M.rodriguesRotate(
      { u: 0, v: 0, x: from3.x, y: from3.y, z: 0 },
      frame.origin,
      frame.valleyAxis,
      Math.PI
    );
    const foldAxis = M.normalize(M.sub(to3, from3));

    function buildMeshAt(t, finalize) {
      const out = M.cloneMesh(prevMesh);
      out.nextFaceId = nextId;
      const faces = baseFaces.map(M.cloneFace);

      // 3단계 연속 3D 키네매틱스: 살짝 벌어짐(sin πt) + 안쪽 반전(smoothstep 0.12→0.88)
      const foldT = smoothstep(0.12, 0.88, t);
      const spread = 0.34 * Math.sin(Math.PI * t); // 최대 ~19.5도 입체 벌림
      const spreadAxis = frame.moveNormal;

      // 앞 겹: 살짝 +z로 벌어지며 주름선 기준 산접기(-π)로 안쪽으로 접혀 들어감
      frontHalf.forEach(function (f) {
        let nf = M.cloneFace(f);
        nf.verts = f.verts.map(function (v) {
          let p = M.rodriguesRotate(v, frame.origin, frame.valleyAxis, -Math.PI * foldT);
          p = M.rodriguesRotate(p, frame.origin, spreadAxis, +spread);
          return p;
        });
        nf.isMovingFlap = !finalize;
        if (finalize) {
          nf = M.normalizeFlatFace(nf);
          if (action.assignTag) nf.tags = nf.tags.concat([action.assignTag]);
        }
        faces.push(nf);
      });

      // 뒤 겹: 살짝 -z로 벌어지며 주름선 기준 계곡접기(+π)로 안쪽으로 접혀 들어감
      backHalf.forEach(function (f) {
        let nf = M.cloneFace(f);
        nf.verts = f.verts.map(function (v) {
          let p = M.rodriguesRotate(v, frame.origin, frame.valleyAxis, +Math.PI * foldT);
          p = M.rodriguesRotate(p, frame.origin, spreadAxis, -spread);
          return p;
        });
        nf.isMovingFlap = !finalize;
        if (finalize) {
          nf = M.normalizeFlatFace(nf);
          if (action.assignTag) nf.tags = nf.tags.concat([action.assignTag]);
        }
        faces.push(nf);
      });

      if (finalize) M.normalizeRanks(faces);
      out.faces = faces;
      return out;
    }

    return {
      actionType: 'reverseFold',
      base: baseFaces,
      groups: [{ index: 0, faces: allMov }],
      next: buildMeshAt(1, true),
      foldAxis: foldAxis,
      guideArrows3D: [
        {
          from: from3,
          ctrl: M.v3((from3.x + to3.x) / 2, (from3.y + to3.y) / 2, 0.26),
          to: M.v3(to3.x, to3.y, 0.02)
        }
      ],
      evaluateAt: function (progress) {
        const t = Math.max(0, Math.min(1, progress));
        return buildMeshAt(t, t >= 1 - 1e-6);
      }
    };
  }

  // =========================================================================
  // 3. 입체 완성 (Sculpt 3D — 4개 도안 모두 손그림 없이 3D 메쉬로 완성!)
  // =========================================================================
  function solveSculpt3D(prevMesh, action) {
    // action.sculpts: [{ layerScope, crease, sidePoint, angleDeg, curved? }, ...]
    const specs = (action.sculpts || []).map(function (sp) {
      return {
        spec: sp,
        frame: F.resolveHingeFrame(sp.crease, sp.sidePoint),
        rad: (sp.angleDeg * Math.PI) / 180
      };
    });

    const baseFaces = [];
    const sculptGroups = specs.map(function (s, idx) {
      return { index: idx, frame: s.frame, rad: s.rad, curved: Boolean(s.spec.curved), faces: [] };
    });

    let nextId = prevMesh.nextFaceId;
    let pool = prevMesh.faces.map(M.cloneFace);

    specs.forEach(function (entry, gIdx) {
      const targetIds = M.matchesLayerScope(pool, entry.spec.layerScope || 'all', entry.frame.origin, entry.frame.moveNormal);
      const nextPool = [];
      pool.forEach(function (face) {
        if (!targetIds.has(face.id)) {
          nextPool.push(face);
          return;
        }
        const sp = M.splitFaceByPlane(face, entry.frame.origin, entry.frame.moveNormal);
        if (sp.neg) {
          sp.neg.id = nextId++;
          nextPool.push(sp.neg);
        }
        if (sp.pos) {
          sp.pos.id = nextId++;
          sculptGroups[gIdx].faces.push(sp.pos);
        }
      });
      pool = nextPool;
    });
    pool.forEach(function (f) { baseFaces.push(f); });

    function buildMeshAt(t) {
      const out = M.cloneMesh(prevMesh);
      out.nextFaceId = nextId;
      const faces = baseFaces.map(M.cloneFace);

      sculptGroups.forEach(function (g) {
        const theta = g.rad * t;
        g.faces.forEach(function (f) {
          if (g.curved && t > 1e-4) {
            const strips = F.tessellateCurvedFace(f, g.frame, theta, t * 0.5, {
              curved: true,
              strips: 4,
              bendStrength: 0.48
            });
            strips.forEach(function (sFace) {
              sFace.isMovingFlap = true;
              faces.push(sFace);
            });
          } else {
            const nf = M.cloneFace(f);
            nf.isMovingFlap = true;
            nf.verts = f.verts.map(function (v) {
              return M.rodriguesRotate(v, g.frame.origin, g.frame.valleyAxis, theta);
            });
            faces.push(nf);
          }
        });
      });

      out.faces = faces;
      return out;
    }

    const guideArrows3D = sculptGroups.map(function (g) {
      const c = g.faces.length ? M.faceCentroid(g.faces[0].verts) : M.v3(0, 0, 0);
      const dst = M.rodriguesRotate(
        { u: 0, v: 0, x: c.x, y: c.y, z: 0 },
        g.frame.origin,
        g.frame.valleyAxis,
        g.rad
      );
      return {
        from: M.v3(c.x, c.y, 0.02),
        ctrl: M.v3((c.x + dst.x) / 2, (c.y + dst.y) / 2, (dst.z || 0.2) * 1.1),
        to: M.v3(dst.x, dst.y, dst.z)
      };
    });

    return {
      actionType: 'sculpt3D',
      base: baseFaces,
      groups: sculptGroups,
      next: buildMeshAt(1),
      foldAxis: M.v3(0, 1, 0),
      guideArrows3D: guideArrows3D,
      evaluateAt: function (progress) {
        return buildMeshAt(Math.max(0, Math.min(1, progress)));
      }
    };
  }

  // --- squashOrOpen 디스패처 및 자동 등록 ---
  function solveSquashOrOpen(prevMesh, action) {
    if (action.mode === 'squareBase') return solveSquareBase(prevMesh, action);
    if (action.mode === 'hatSquash') return solveHatSquash(prevMesh, action);
    if (action.mode === 'petalFold') return solvePetalFold(prevMesh, action);
    throw new Error('알 수 없는 squashOrOpen 모드: ' + action.mode);
  }

  F.registerSolver('squashOrOpen', solveSquashOrOpen);
  F.registerSolver('reverseFold', solveReverseFold);
  F.registerSolver('sculpt3D', solveSculpt3D);

  return {
    solveSquareBase: solveSquareBase,
    solveHatSquash: solveHatSquash,
    solvePetalFold: solvePetalFold,
    solveReverseFold: solveReverseFold,
    solveSculpt3D: solveSculpt3D
  };
});