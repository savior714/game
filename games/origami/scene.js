/**
 * games/origami/scene.js
 * 3D 원근 카메라, BSP+위상 정렬, 물리 음영, 투사 그림자, 영구 주름선 투영,
 * 요시자와-랜들렛 가이드 기하를 순수 데이터(Scene IR)로 생성한다.
 * (DOM 없음, 브라우저·Node 양용)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./mesh3d.js'), require('./fold.js'));
  } else {
    root.OrigamiScene = factory(root.OrigamiMesh3D, root.OrigamiFold);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (M, F) {
  'use strict';

  // 주 광원: 좌상단 전방 60도 (+y가 위쪽인 오른손 좌표계)
  const KEY_LIGHT = M.normalize(M.v3(-0.30, 0.38, 0.87));
  const DEFAULT_CAM_DIST = 3.4;

  // --- 3D 카메라 기저 및 투영 ---

  /**
   * 구면 각도(pitchDeg, yawDeg)로부터 Gimbal-Lock 없는 오른손 직교 기저 생성
   * - pitchDeg = 90: 완전 탑뷰 (+z 위에서 내려다봄)
   * - pitchDeg = 76: 기본 공예 작업대 시선 (약간 앞쪽에서 내려다봄)
   */
  function createCamera(opts) {
    const o = opts || {};
    const pitchRad = ((o.pitchDeg !== undefined ? o.pitchDeg : 76) * Math.PI) / 180;
    const yawRad = ((o.yawDeg || 0) * Math.PI) / 180;
    const dist = o.distance || DEFAULT_CAM_DIST;
    const target = o.target || M.v3(0, 0, 0);

    const cp = Math.cos(pitchRad);
    const sp = Math.sin(pitchRad);
    const cy = Math.cos(yawRad);
    const sy = Math.sin(yawRad);

    // 물체 → 카메라 단위 벡터 (viewDir)
    const back = M.v3(cp * sy, -cp * cy, sp);
    // 화면 오른쪽 단위 벡터 (항상 back과 직교)
    const right = M.v3(cy, sy, 0);
    // 화면 위쪽 단위 벡터 (back × right)
    const up = M.normalize(M.cross(back, right));
    const pos = M.add(target, M.scale(back, dist));

    return {
      pos: pos,
      target: target,
      dist: dist,
      right: right,
      up: up,
      back: back,
      pitchDeg: o.pitchDeg !== undefined ? o.pitchDeg : 76,
      yawDeg: o.yawDeg || 0,
      scale: o.scale || 220,
      cx: o.cx || 240,
      cy: o.cy || 240
    };
  }

  function projectPoint(cam, p) {
    const q = M.sub(p, cam.pos);
    const cx = M.dot(q, cam.right);
    const cy = M.dot(q, cam.up);
    const cz = -M.dot(q, cam.back); // 카메라 전방 깊이 (> 0)
    const persp = cam.dist / Math.max(0.25, cz);
    const px = cx * persp;
    const py = cy * persp;
    return {
      x: cam.cx + px * cam.scale,
      y: cam.cy - py * cam.scale,
      camZ: cz,
      px: px,
      py: py
    };
  }

  /**
   * 3D 메쉬(들)의 바운딩을 안전 여백 안에 딱 맞추는 카메라 자동 피팅
   */
  function fitCamera(meshes, stageW, stageH, viewOpts) {
    const o = viewOpts || {};
    const padding = o.padding !== undefined ? o.padding : 0.14;
    const maxScaleRatio = o.maxScaleRatio || 0.78;

    // 1. 대상 메쉬들의 3D 중심 계산
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    meshes.forEach(function (mesh) {
      const b = M.meshBounds3D(mesh);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    });

    const target = M.v3((minX + maxX) / 2, (minY + maxY) / 2, 0);
    const probeCam = createCamera({
      pitchDeg: o.pitchDeg !== undefined ? o.pitchDeg : 76,
      yawDeg: o.yawDeg || 0,
      distance: o.distance || DEFAULT_CAM_DIST,
      target: target,
      scale: 1,
      cx: 0,
      cy: 0
    });

    // 2. 정규화 투영 공간(px, py) 범위 측정
    let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
    meshes.forEach(function (mesh) {
      mesh.faces.forEach(function (f) {
        f.verts.forEach(function (v) {
          const pr = projectPoint(probeCam, v);
          if (pr.px < pMinX) pMinX = pr.px;
          if (pr.px > pMaxX) pMaxX = pr.px;
          if (pr.py < pMinY) pMinY = pr.py;
          if (pr.py > pMaxY) pMaxY = pr.py;
        });
      });
    });

    const spanX = Math.max(0.25, pMaxX - pMinX);
    const spanY = Math.max(0.25, pMaxY - pMinY);
    const availW = stageW * (1 - padding * 2);
    const availH = stageH * (1 - padding * 2);
    const rawScale = Math.min(availW / spanX, availH / spanY);
    const maxScale = Math.min(stageW, stageH) * maxScaleRatio;
    const scale = Math.min(rawScale, maxScale) * (o.zoom || 1);

    // 투영 중심이 정확히 무대 중앙에 오도록 미세 중심 보정
    const midPx = (pMinX + pMaxX) / 2;
    const midPy = (pMinY + pMaxY) / 2;

    return createCamera({
      pitchDeg: probeCam.pitchDeg,
      yawDeg: probeCam.yawDeg,
      distance: probeCam.dist,
      target: target,
      scale: scale,
      cx: stageW / 2 - midPx * scale,
      cy: stageH / 2 + midPy * scale
    });
  }

  // --- UV ↔ 3D 매핑 및 주름선 클리핑 ---

  /**
   * 볼록 폴리곤의 UV 경계에 선분 (u1,v1)-(u2,v2)를 클리핑 (Cyrus-Beck)
   */
  function clipSegmentToFaceUV(face, seg) {
    const verts = face.verts;
    const n = verts.length;
    if (n < 3) return null;

    // 면의 UV 권선 방향 확인
    let signed2 = 0;
    for (let i = 0; i < n; i++) {
      const a = verts[i], b = verts[(i + 1) % n];
      signed2 += a.u * b.v - b.u * a.v;
    }
    const ccwSign = signed2 >= 0 ? 1 : -1;

    const du = seg.u2 - seg.u1;
    const dv = seg.v2 - seg.v1;
    let tEnter = 0;
    let tLeave = 1;

    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      const eu = b.u - a.u;
      const ev = b.v - a.v;
      // 내부를 향하는 법선
      const inU = -ev * ccwSign;
      const inV = eu * ccwSign;

      const num = (seg.u1 - a.u) * inU + (seg.v1 - a.v) * inV;
      const den = du * inU + dv * inV;

      if (Math.abs(den) < 1e-8) {
        if (num < -1e-5) return null;
      } else {
        const t = -num / den;
        if (den > 0) {
          if (t > tEnter) tEnter = t;
        } else {
          if (t < tLeave) tLeave = t;
        }
        if (tEnter > tLeave + 1e-6) return null;
      }
    }

    if (tLeave - tEnter < 1e-4) return null;
    return {
      u1: seg.u1 + du * tEnter,
      v1: seg.v1 + dv * tEnter,
      u2: seg.u1 + du * tLeave,
      v2: seg.v1 + dv * tLeave
    };
  }

  /**
   * 면의 3개 비공선 정점으로 UV → 3D 아핀 변환 함수 생성
   */
  function buildUVTo3DMapper(verts) {
    const v0 = verts[0];
    let v1 = verts[1];
    let v2 = verts[2];
    let det = 0;

    for (let i = 1; i < verts.length - 1; i++) {
      const a = verts[i];
      const b = verts[i + 1];
      const d = (a.u - v0.u) * (b.v - v0.v) - (b.u - v0.u) * (a.v - v0.v);
      if (Math.abs(d) > Math.abs(det)) {
        det = d;
        v1 = a;
        v2 = b;
      }
    }
    if (Math.abs(det) < 1e-9) return null;

    const du1 = v1.u - v0.u, dv1 = v1.v - v0.v;
    const du2 = v2.u - v0.u, dv2 = v2.v - v0.v;
    const dx1 = v1.x - v0.x, dy1 = v1.y - v0.y, dz1 = v1.z - v0.z;
    const dx2 = v2.x - v0.x, dy2 = v2.y - v0.y, dz2 = v2.z - v0.z;

    return function mapUV(u, v) {
      const du = u - v0.u;
      const dv = v - v0.v;
      const a = (du * dv2 - dv * du2) / det;
      const b = (du1 * dv - dv1 * du) / det;
      return {
        x: v0.x + dx1 * a + dx2 * b,
        y: v0.y + dy1 * a + dy2 * b,
        z: v0.z + dz1 * a + dz2 * b
      };
    };
  }

  /**
   * 3D 선분(안내 주름선)을 종이 면들의 XY 영역에 클리핑
   */
  function clipGuideLineToMesh(mesh, p1, p2) {
    const dir = M.normalize(M.sub(p2, p1));
    const segments = [];
    // 충분히 긴 직선으로 확장 후 각 면과 교차 구간 추출
    const extA = M.sub(p1, M.scale(dir, 3));
    const extB = M.add(p1, M.scale(dir, 3));
    const dx = extB.x - extA.x;
    const dy = extB.y - extA.y;

    mesh.faces.forEach(function (f) {
      const verts = f.verts;
      const n = verts.length;
      if (n < 3) return;
      let signed2 = 0;
      for (let i = 0; i < n; i++) {
        const a = verts[i], b = verts[(i + 1) % n];
        signed2 += a.x * b.y - b.x * a.y;
      }
      const ccw = signed2 >= 0 ? 1 : -1;

      let tEnter = 0, tLeave = 1;
      for (let i = 0; i < n; i++) {
        const a = verts[i], b = verts[(i + 1) % n];
        const inX = -(b.y - a.y) * ccw;
        const inY = (b.x - a.x) * ccw;
        const num = (extA.x - a.x) * inX + (extA.y - a.y) * inY;
        const den = dx * inX + dy * inY;
        if (Math.abs(den) < 1e-8) {
          if (num < -1e-5) return;
        } else {
          const t = -num / den;
          if (den > 0) { if (t > tEnter) tEnter = t; }
          else { if (t < tLeave) tLeave = t; }
          if (tEnter > tLeave + 1e-6) return;
        }
      }
      if (tLeave - tEnter > 1e-4) {
        segments.push([tEnter, tLeave]);
      }
    });

    if (!segments.length) return [];
    // 겹치는 구간 병합 → 깔끔한 단일/연속 점선
    segments.sort(function (a, b) { return a[0] - b[0]; });
    const merged = [segments[0]];
    for (let i = 1; i < segments.length; i++) {
      const prev = merged[merged.length - 1];
      if (segments[i][0] <= prev[1] + 1e-3) {
        prev[1] = Math.max(prev[1], segments[i][1]);
      } else {
        merged.push(segments[i]);
      }
    }

    return merged.map(function (seg) {
      return {
        a: M.v3(extA.x + dx * seg[0], extA.y + dy * seg[0], 0.002),
        b: M.v3(extA.x + dx * seg[1], extA.y + dy * seg[1], 0.002)
      };
    });
  }

  // --- 물리 음영 & 투사 그림자 ---

  function computeFaceShading(normal, camBack, frontUp, isMoving, progress) {
    const facingCam = M.dot(normal, camBack) >= 0;
    const visNormal = facingCam ? normal : M.scale(normal, -1);
    const showingFront = facingCam ? frontUp : !frontUp;

    const diffuse = Math.max(0, M.dot(visNormal, KEY_LIGHT));
    const halfVec = M.normalize(M.add(KEY_LIGHT, camBack));
    const spec = Math.pow(Math.max(0, M.dot(visNormal, halfVec)), 18) * 0.14;

    // 부드러운 파스텔 색감 보존용 톤 매핑 (0.72 ~ 1.16)
    const shade = 0.72 + 0.30 * diffuse + spec;
    // 접는 골짜기 AO (중간 각도에서 주름선 부근 은은한 그림자)
    const creaseAO = isMoving ? 0.14 * Math.sin(Math.PI * progress) : 0;

    return {
      showingFront: showingFront,
      shade: shade,
      diffuse: diffuse,
      specular: spec,
      creaseAO: creaseAO,
      facingCam: facingCam
    };
  }

  // --- 전순서(Painter's Order) 정렬 헬퍼 ---

  const STACK_DEPTH_BIAS = 0.0025;

  function safeNum(v) {
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function polygonArea2D(pts) {
    let sum = 0;
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) * 0.5;
  }

  // 평면 메시에서 면의 초기 법선 z 부호(+1 / -1) — 접기 전 위상 방향의 기준값
  function computeFaceNormalZ(verts) {
    if (!verts || verts.length < 3) return 1;
    const v0 = verts[0];
    let nz = 0;
    for (let i = 1; i < verts.length - 1; i++) {
      const v1 = verts[i];
      const v2 = verts[i + 1];
      nz += (v1.x - v0.x) * (v2.y - v0.y) - (v1.y - v0.y) * (v2.x - v0.x);
    }
    return nz >= 0 ? 1 : -1;
  }

  // 접기 전(prevMesh) 면 ID → 법선 z 부호 맵. 스트립 분할 면은 parentId로 부모를 조회한다.
  function buildBaseNormalSignMap(prevMesh) {
    const map = Object.create(null);
    const faces = (prevMesh && prevMesh.faces) ? prevMesh.faces : [];
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      map[String(f.id)] = computeFaceNormalZ(f.verts);
    }
    return map;
  }

  // 동일 layerBucket 내 전체 다각형이 공유하는 평면 정렬 여부 (추이성 보장을 위해 버킷+액션 타입에만 의존)
  function isCoplanarBucket(actionType, layerBucket) {
    if (actionType === 'rotate' || actionType === 'turnOver') return true;
    if ((actionType === 'valley' || actionType === 'mountain' || actionType === 'crease') && layerBucket === 0) {
      return true;
    }
    return false;
  }

  function comparePolygons(a, b) {
    if (a._sortBucket !== b._sortBucket) return a._sortBucket - b._sortBucket;
    if (a._sortPrimary !== b._sortPrimary) return a._sortPrimary - b._sortPrimary;
    if (a._sortRank !== b._sortRank) return a._sortRank - b._sortRank;
    if (a._sortNegZ !== b._sortNegZ) return a._sortNegZ - b._sortNegZ;
    if (a._sortStrip !== b._sortStrip) return a._sortStrip - b._sortStrip;
    if (a._sortId !== b._sortId) return a._sortId < b._sortId ? -1 : 1;
    return a._sortIdx - b._sortIdx;
  }

  /**
   * 단항 키 튜플 사전식 정렬: 각 다각형의 키는 자기 속성만으로 계산되므로
   * 반대칭성·추이성이 수학적으로 보장된다(구 비교기의 쌍별 임계/단항 부호 결함 제거).
   * 평면 버킷은 위상 stackRank 순, 3D 버킷은 연속 깊이(-avgCamZ) + 겹 보정 순.
   */
  function sortPolygonsDeterministic(polygons, actionType, camFrontSide, baseSignMap, turnOverStackSign) {
    const camSign = camFrontSide ? 1 : -1;

    for (let i = 0; i < polygons.length; i++) {
      const p = polygons[i];
      const bucket = safeNum(p.layerBucket);
      const rank = safeNum(p.stackRank);
      const avgCamZ = safeNum(p.avgCamZ);
      const coplanar = isCoplanarBucket(actionType, bucket);

      let stackSign;
      if (coplanar) {
        stackSign = (actionType === 'turnOver')
          ? ((turnOverStackSign === 1 || turnOverStackSign === -1) ? turnOverStackSign : camSign)
          : camSign;
      } else {
        const key = p.parentId !== undefined ? String(p.parentId) : String(p.id);
        const baseSign = (baseSignMap && baseSignMap[key] === -1) ? -1 : 1;
        const faceSign = p.facingCam ? 1 : -1;
        stackSign = baseSign * faceSign;
      }

      const signedRank = stackSign * rank;
      p._sortBucket = bucket;
      // Painter's Order(오름차순 = 먼저 그릴 뒤쪽 → 나중 그릴 앞쪽)
      p._sortPrimary = coplanar ? signedRank : (-avgCamZ + signedRank * STACK_DEPTH_BIAS);
      p._sortRank = signedRank;
      p._sortNegZ = -avgCamZ;
      p._sortStrip = safeNum(p.stripIndex);
      p._sortId = p.id !== undefined ? String(p.id) : '';
      p._sortIdx = i;
    }

    polygons.sort(comparePolygons);
    return polygons;
  }

  /**
   * 들려 있는 플랩의 3D 정점을 주 광원 방향으로 바닥 평면(z=0)에 투영해 그림자 폴리곤 생성
   * — maxZ 컷오프를 에르미트 램프로 부드럽게 만들고, 면적×리프트 가중치를 실어 렌더러 가중평균에 쓴다.
   */
  function computeCastShadows(activeMesh, cam, actionType, camFrontSide) {
    if (actionType === 'mountain' || actionType === 'rotate' || camFrontSide === false) return [];
    const shadows = [];

    activeMesh.faces.forEach(function (f) {
      if (!f.isMovingFlap) return;
      let sumZ = 0;
      let maxZ = 0;
      f.verts.forEach(function (v) {
        if (v.z > 0) sumZ += v.z;
        if (v.z > maxZ) maxZ = v.z;
      });
      if (maxZ <= 0.002) return;

      const liftFade = smoothstep(0.002, 0.035, maxZ);
      const avgZ = sumZ / f.verts.length;
      const projPts = f.verts.map(function (v) {
        const zClamped = Math.max(0, v.z);
        const factor = zClamped / KEY_LIGHT.z;
        const sh3 = M.v3(v.x - factor * KEY_LIGHT.x, v.y - factor * KEY_LIGHT.y, 0);
        const p2 = projectPoint(cam, sh3);
        return { x: p2.x, y: p2.y };
      });

      const area = Math.max(1, polygonArea2D(projPts));
      const rawAlpha = Math.max(0.04, 0.20 / (1 + avgZ * 2.5));
      shadows.push({
        points: projPts,
        avgZ: avgZ,
        blurPx: 2.5 + Math.min(26, avgZ * 34),
        alpha: rawAlpha * liftFade,
        weight: area * liftFade
      });
    });

    return shadows;
  }

  // --- 요시자와-랜들렛 가이드 씬 생성 ---

  // 가이드 불투명도: 접기류는 드래그 즉시 페이드, 회전은 확정 임계(0.62)까지 선명 유지
  function computeGuideOpacity(type, progress) {
    const p = Math.max(0, Math.min(1, progress || 0));
    if (type === 'rotate') {
      if (p <= 0.62) return 1 - p * 0.25; // 확정 임계(0.62)까지 1.00 → 0.845 유지
      return Math.max(0, 0.845 * (1 - (p - 0.62) / 0.32));
    }
    return Math.max(0, 1 - p * 2.4);
  }

  // 회전 단계 가이드: 진행 방향(foldAxis↘)과 같은 시계 이중 아크 + 최종 위치 유령 + 착지 링 + 각도 라벨
  function buildRotateGuides(prevMesh, state, cam, fade) {
    const b = M.meshBounds3D(prevMesh);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const rad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.58;
    const deg = (state.guide && state.guide.angleDeg) || -90;
    const isCW = deg < 0;

    // foldAxis(시계: (1,-1,0)→화면↘)와 현 방향을 일치: 12시(0.52π) → 3시(0.02π) 시계 스윕
    const a0 = isCW ? Math.PI * 0.52 : -Math.PI * 0.02;
    const a1 = isCW ? Math.PI * 0.02 : Math.PI * 0.48;
    const am = (a0 + a1) / 2;
    const outerR = rad * 1.04;
    const innerR = rad * 0.90;
    const ctrlFactor = 1.29; // 90° 원호 정점이 정확히 r에 놓이는 2차 베지어 제어반경
    const innerInset = isCW ? -0.06 : 0.06;

    const outerEnd = projectPoint(cam, M.v3(cx + outerR * Math.cos(a1), cy + outerR * Math.sin(a1), 0.02));
    const labelPt = projectPoint(cam, M.v3(cx + rad * 1.28 * Math.cos(am), cy + rad * 1.28 * Math.sin(am), 0.05));

    // 최종 방향 유령 윤곽(회전 완료 메시 state.next) — 기존 ghosts 스키마 { kind, points } 준수
    const ghosts = [];
    if (state.next && state.next.faces) {
      state.next.faces.forEach(function (f) {
        const pts = f.verts.map(function (v) {
          const p = projectPoint(cam, M.v3(v.x, v.y, 0.005));
          return { x: p.x, y: p.y };
        });
        ghosts.push({ kind: 'rotate', points: pts });
      });
    }

    // 착지 링 — 기존 targets 스키마 { x, y } 준수(반지름은 art.js에서 고정)
    const targets = [{ x: outerEnd.x, y: outerEnd.y }];

    return {
      type: 'rotate',
      opacity: fade,
      creaseSegments: [],
      arrows: [
        {
          kind: 'rotate',
          start: projectPoint(cam, M.v3(cx + outerR * Math.cos(a0), cy + outerR * Math.sin(a0), 0.02)),
          ctrl: projectPoint(cam, M.v3(cx + outerR * ctrlFactor * Math.cos(am), cy + outerR * ctrlFactor * Math.sin(am), 0.05)),
          end: outerEnd
        },
        {
          kind: 'rotateInner',
          start: projectPoint(cam, M.v3(cx + innerR * Math.cos(a0 + innerInset), cy + innerR * Math.sin(a0 + innerInset), 0.02)),
          ctrl: projectPoint(cam, M.v3(cx + innerR * ctrlFactor * Math.cos(am), cy + innerR * ctrlFactor * Math.sin(am), 0.04)),
          end: projectPoint(cam, M.v3(cx + innerR * Math.cos(a1 - innerInset), cy + innerR * Math.sin(a1 - innerInset), 0.02))
        }
      ],
      ghosts: ghosts,
      targets: targets,
      labels: [
        {
          x: labelPt.x,
          y: labelPt.y,
          text: (isCW ? '↻ ' : '↺ ') + Math.abs(Math.round(deg)) + '°'
        }
      ]
    };
  }

  function buildGuides(prevMesh, state, cam, progress) {
    const type = state.actionType;
    const fade = computeGuideOpacity(type, progress);

    // 복합 3D 접기(squashOrOpen / reverseFold / sculpt3D) 커스텀 3D 아치 화살표 투영
    if (Array.isArray(state.guideArrows3D) && state.guideArrows3D.length) {
      const arrows3D = state.guideArrows3D.map(function (a) {
        return {
          kind: type === 'sculpt3D' ? 'crease' : 'valley',
          start: projectPoint(cam, a.from),
          ctrl: projectPoint(cam, a.ctrl),
          end: projectPoint(cam, a.to)
        };
      });
      const targets3D = state.guideArrows3D.map(function (a) {
        return projectPoint(cam, a.to);
      });
      return {
        type: type,
        opacity: fade,
        creaseSegments: [],
        arrows: arrows3D,
        ghosts: [],
        targets: targets3D
      };
    }

    if (type === 'turnOver') {
      const b = M.meshBounds3D(prevMesh);
      const midY = (b.minY + b.maxY) / 2;
      const rightX = b.maxX + 0.14;
      const leftX = b.minX - 0.14;
      const pStart = projectPoint(cam, M.v3(rightX, midY - 0.08, 0.04));
      const pCtrl1 = projectPoint(cam, M.v3(rightX + 0.12, midY + 0.32, 0.22));
      const pCtrl2 = projectPoint(cam, M.v3(leftX - 0.12, midY + 0.32, 0.22));
      const pEnd = projectPoint(cam, M.v3(leftX, midY - 0.04, 0.04));
      return {
        type: 'turnOver',
        opacity: fade,
        creaseSegments: [],
        arrows: [{ kind: 'turnOver', start: pStart, ctrl1: pCtrl1, ctrl2: pCtrl2, end: pEnd }],
        ghosts: [],
        targets: []
      };
    }

    if (type === 'rotate') {
      return buildRotateGuides(prevMesh, state, cam, fade);
    }

    // valley / mountain / crease
    const creaseSegments = [];
    const arrows = [];
    const ghosts = [];
    const targets = [];

    state.groups.forEach(function (g) {
      if (!g.faces || !g.faces.length) return;

      // 1. 종이 윤곽 안에만 잘린 주름선
      const clipped = clipGuideLineToMesh(prevMesh, g.frame.p1, g.frame.p2);
      clipped.forEach(function (seg) {
        creaseSegments.push({
          kind: type,
          a: projectPoint(cam, seg.a),
          b: projectPoint(cam, seg.b)
        });
      });

      // 2. 플랩 중심 → 착지 지점의 3D 아치 곡선 화살표
      let cx = 0, cy = 0, totalA = 0;
      g.faces.forEach(function (f) {
        const a = M.faceArea3D(f.verts);
        const c = M.faceCentroid(f.verts);
        cx += c.x * a; cy += c.y * a; totalA += a;
      });
      const from3 = M.v3(cx / totalA, cy / totalA, 0.01);
      const to3 = M.rodriguesRotate(
        { u: 0, v: 0, x: from3.x, y: from3.y, z: 0 },
        g.frame.origin,
        g.frame.valleyAxis,
        g.directionSign * Math.PI
      );
      const span = M.dist3(from3, to3);
      const archZ = (type === 'mountain' ? -0.18 : 0.34) * Math.max(0.45, span);
      const mid3 = M.v3((from3.x + to3.x) / 2, (from3.y + to3.y) / 2, archZ);

      arrows.push({
        kind: type, // 'valley' | 'mountain' | 'crease'
        start: projectPoint(cam, from3),
        ctrl: projectPoint(cam, mid3),
        end: projectPoint(cam, M.v3(to3.x, to3.y, 0.01))
      });

      targets.push(projectPoint(cam, M.v3(to3.x, to3.y, 0.01)));

      // 3. 착지 유령 윤곽(Ghost Outline)
      g.faces.forEach(function (f) {
        const pts = f.verts.map(function (v) {
          const r = M.rodriguesRotate(v, g.frame.origin, g.frame.valleyAxis, g.directionSign * Math.PI);
          const p = projectPoint(cam, M.v3(r.x, r.y, 0.002));
          return { x: p.x, y: p.y };
        });
        ghosts.push({ kind: type, points: pts });
      });
    });

    return {
      type: type,
      opacity: fade,
      creaseSegments: creaseSegments,
      arrows: arrows,
      ghosts: ghosts,
      targets: targets
    };
  }

  // --- 메인 씬 빌더 ---

  /**
   * 특정 모델·단계·진행도의 완전한 2D 투영 씬 그래프(IR) 생성
   * @param {Object} model - OrigamiCore 도안 객체
   * @param {number} stepIndex - 현재 단계 인덱스 (0 ~ steps.length - 1), 완성 뷰는 steps.length
   * @param {number} progress - 접기 진행도 (0 ~ 1)
   * @param {Object} [opts]
   */
  function buildScene(model, stepIndex, progress, opts) {
    const o = opts || {};
    const stageW = o.width || 480;
    const stageH = o.height || 480;
    const isCompletedView = stepIndex >= model.steps.length;
    const t = Math.max(0, Math.min(1, progress || 0));

    let activeMesh;
    let prevMesh;
    let state = null;
    let actionType = 'idle';

    // 살랑거림(Breathing Lift): 대기 상태(t=0)에서 이동 플랩을 미세하게 들썩임
    const breatheProgress = (!isCompletedView && t === 0 && o.idlePhase !== undefined && !o.reducedMotion)
      ? (0.022 + 0.018 * Math.sin(o.idlePhase))
      : t;

    if (isCompletedView) {
      prevMesh = F.meshAt(model, model.steps.length);
      activeMesh = o.unfoldT > 0 ? M.unfoldToCreasePattern(prevMesh, o.unfoldT) : prevMesh;
    } else {
      prevMesh = F.meshAt(model, stepIndex);
      state = F.stepState(model, stepIndex);
      actionType = state.actionType;
      const evalT = (actionType === 'valley' || actionType === 'crease') && t === 0
        ? breatheProgress
        : t;
      activeMesh = state.evaluateAt(evalT, {
        curved: !o.reducedMotion && o.curved !== false,
        strips: o.strips || 6,
        unfolding: Boolean(o.unfolding)
      });
      if (o.unfoldT > 0) {
        activeMesh = M.unfoldToCreasePattern(activeMesh, o.unfoldT);
      }
    }

    // 1. 시네마틱 카메라 각도 코레오그래피 (복합 3D 접기 자동 틸트-인)
    let pitchDeg = o.pitchDeg !== undefined ? o.pitchDeg : (isCompletedView ? 52 : 76);
    let yawDeg = o.yawDeg !== undefined ? o.yawDeg : (isCompletedView ? 28 : 0);
    if (!o.reducedMotion && !isCompletedView && state) {
      const sinT = Math.sin(Math.PI * t);
      if (actionType === 'mountain') {
        pitchDeg -= 12 * sinT;
        yawDeg += 11 * sinT;
      } else if (actionType === 'turnOver') {
        pitchDeg -= 10 * sinT;
      } else if (actionType === 'squashOrOpen' || actionType === 'reverseFold') {
        // 주머니 속 벌어짐과 안쪽 접힘이 한눈에 보이도록 76° → 54° 입체 틸트
        pitchDeg -= 22 * sinT;
        yawDeg += 14 * sinT;
      } else if (actionType === 'sculpt3D') {
        // 입체 완성 시 자연스럽게 3D 전시 앵글(52°, 28°)로 전환!
        pitchDeg = 76 - 24 * t;
        yawDeg = 28 * t;
      }
    }
    pitchDeg += (o.peekPitch || 0);
    yawDeg += (o.peekYaw || 0);
    pitchDeg = Math.max(-80, Math.min(89, pitchDeg));

    // 2. 단계 전후 연속 피팅 (이음새 튐 방지).
    //    중간 자세(가장 입체적인 순간)까지 피팅에 넣어 서 있는 종이가 무대 밖으로 나가지 않게 한다.
    const fitMeshes = isCompletedView
      ? [activeMesh]
      : [prevMesh, state.next, state.evaluateAt(0.5)];
    const cam = fitCamera(fitMeshes, stageW, stageH, {
      pitchDeg: pitchDeg,
      yawDeg: yawDeg,
      padding: o.padding !== undefined ? o.padding : 0.14,
      zoom: o.zoom || 1
    });

    // 3. 각 면을 투영·음영·주름선 클리핑·정렬 메타데이터로 변환
    const camFrontSide = cam.back.z >= 0; // 카메라가 종이 위(+z)에서 내려다보는지
    const polygons = [];

    activeMesh.faces.forEach(function (f) {
      const normal = M.faceNormal(f.verts);
      const shading = computeFaceShading(normal, cam.back, f.frontUp, Boolean(f.isMovingFlap), t);
      const projVerts = f.verts.map(function (v) {
        const p = projectPoint(cam, v);
        return { x: p.x, y: p.y, u: v.u, v: v.v, camZ: p.camZ, z3: v.z };
      });

      let sumCamZ = 0;
      for (let i = 0; i < projVerts.length; i++) sumCamZ += projVerts[i].camZ;
      const avgCamZ = sumCamZ / projVerts.length;

      // BSP 버킷: 계곡 플랩은 바닥 위(+1), 산 플랩은 바닥 뒤(-1)
      let layerBucket = 0;
      if (f.isMovingFlap) {
        if (actionType === 'mountain') layerBucket = camFrontSide ? -1 : 1;
        else if (actionType === 'valley' || actionType === 'crease') layerBucket = camFrontSide ? 1 : -1;
      }

      // 이 면 위에 그려질 영구 주름선(Crease Memory) 투영
      const faceCreases = [];
      if (activeMesh.creases && activeMesh.creases.length) {
        const uvMap = buildUVTo3DMapper(f.verts);
        if (uvMap) {
          activeMesh.creases.forEach(function (c) {
            const clipped = clipSegmentToFaceUV(f, c);
            if (!clipped) return;
            const pA = projectPoint(cam, uvMap(clipped.u1, clipped.v1));
            const pB = projectPoint(cam, uvMap(clipped.u2, clipped.v2));
            faceCreases.push({
              x1: pA.x, y1: pA.y,
              x2: pB.x, y2: pB.y,
              kind: shading.facingCam ? c.kind : (c.kind === 'valley' ? 'mountain' : 'valley')
            });
          });
        }
      }

      polygons.push({
        id: f.id,
        parentId: f.parentId,
        points: projVerts,
        stackRank: f.stackRank,
        layerBucket: layerBucket,
        isMovingFlap: Boolean(f.isMovingFlap),
        stripIndex: f.stripIndex,
        avgCamZ: avgCamZ,
        showingFront: shading.showingFront,
        facingCam: shading.facingCam,
        shade: shading.shade,
        creaseAO: shading.creaseAO,
        creases: faceCreases
      });
    });

    // 4. BSP 버킷 + 깊이 + 위상 stackRank 결정론적 정렬 (Painter's Order: 먼저 그릴 것 → 앞)
    //    단항 키 튜플 사전식 비교 — 쌍별 임계·단항 부호 결함 없이 대칭·추이 보장
    const baseSignMap = buildBaseNormalSignMap(prevMesh);
    let turnOverStackSign = 0;
    if (actionType === 'turnOver' && activeMesh.faces.length) {
      const sheetNormal = M.faceNormal(activeMesh.faces[0].verts);
      turnOverStackSign = M.dot(sheetNormal, cam.back) >= 0 ? 1 : -1;
    }
    sortPolygonsDeterministic(polygons, actionType, camFrontSide, baseSignMap, turnOverStackSign);

    // 5. 작업대 앰비언트 그림자 실루엣 (z=0 바탕 면들)
    const tableShadowPolys = polygons
      .filter(function (p) { return !p.isMovingFlap || actionType === 'turnOver' || actionType === 'rotate'; })
      .map(function (p) { return p.points; });

    // 6. 실시간 플랩 투사 그림자 (뒷면 관찰 시 종이 위 얹힘 방지)
    const castShadows = computeCastShadows(activeMesh, cam, actionType, camFrontSide);

    // 7. 요시자와-랜들렛 가이드
    const guides = (!isCompletedView && state && !o.hideGuides)
      ? buildGuides(prevMesh, state, cam, t)
      : { type: 'none', opacity: 0, creaseSegments: [], arrows: [], ghosts: [], targets: [] };

    // 8. 주름 확정 다림질(Ironing) 세그먼트
    const ironingLines = (o.ironingProgress > 0 && guides.creaseSegments.length)
      ? guides.creaseSegments.map(function (s) { return { a: s.a, b: s.b }; })
      : [];

    return {
      width: stageW,
      height: stageH,
      stepIndex: stepIndex,
      progress: t,
      actionType: actionType,
      paperWidth: activeMesh.width,
      paperHeight: activeMesh.height,
      camera: cam,
      polygons: polygons,
      tableShadowPolys: tableShadowPolys,
      castShadows: castShadows,
      shadowUnderPaper: actionType === 'turnOver',
      guides: guides,
      ironingLines: ironingLines,
      ironingProgress: o.ironingProgress || 0,
      foldAxis: state ? state.foldAxis : M.v3(0, 1, 0)
    };
  }

  /**
   * 포인터 좌표(sx, sy)가 움직일 플랩 위를 직접 잡았는지 히트 테스트 (Phase 4 직접 잡기 대비)
   */
  function hitTestMovingFlap(scene, sx, sy) {
    for (let i = scene.polygons.length - 1; i >= 0; i--) {
      const poly = scene.polygons[i];
      if (!poly.isMovingFlap) continue;
      if (pointInPoly2D(sx, sy, poly.points)) return true;
    }
    return false;
  }

  function pointInPoly2D(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y;
      const xj = pts[j].x, yj = pts[j].y;
      const intersect = ((yi > y) !== (yj > y)) &&
        (x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  return {
    KEY_LIGHT: KEY_LIGHT,
    createCamera: createCamera,
    projectPoint: projectPoint,
    fitCamera: fitCamera,
    buildScene: buildScene,
    hitTestMovingFlap: hitTestMovingFlap,
    comparePolygons: comparePolygons
  };
});