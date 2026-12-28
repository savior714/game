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

  /** 메쉬들의 xy 바운딩 중심 (z는 작업대 바닥 0) */
  function meshesCenter3D(meshes) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    meshes.forEach(function (mesh) {
      const b = M.meshBounds3D(mesh);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    });
    if (!Number.isFinite(minX)) return M.v3(0, 0, 0);
    return M.v3((minX + maxX) / 2, (minY + maxY) / 2, 0);
  }

  /** 정규화 투영 공간(px, py)에서 메쉬들이 차지하는 범위 */
  function projectedBounds(meshes, probeCam) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    meshes.forEach(function (mesh) {
      mesh.faces.forEach(function (f) {
        f.verts.forEach(function (v) {
          const pr = projectPoint(probeCam, v);
          if (pr.px < minX) minX = pr.px;
          if (pr.px > maxX) maxX = pr.px;
          if (pr.py < minY) minY = pr.py;
          if (pr.py > maxY) maxY = pr.py;
        });
      });
    });
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
      return { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5 };
    }
    return { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  /** 양 끝에서 값과 기울기가 모두 0인 종 모양 창 (접기 중 카메라 연출용) */
  function bell(t) {
    const s = Math.sin(Math.PI * Math.max(0, Math.min(1, t)));
    return s * s;
  }

  /** 0→1 부드러운 가속·감속 곡선 */
  function smoothStep(t) {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
  }

  /**
   * 투영 범위로부터 무대에 딱 맞는 카메라를 만든다.
   * probeCam은 각도·거리·타깃(자세)만 빌려 쓴다.
   */
  function cameraFromBounds(bounds, stageW, stageH, probeCam, viewOpts) {
    const o = viewOpts || {};
    const padding = o.padding !== undefined ? o.padding : 0.14;
    const maxScaleRatio = o.maxScaleRatio || 0.78;

    const spanX = Math.max(0.25, bounds.maxX - bounds.minX);
    const spanY = Math.max(0.25, bounds.maxY - bounds.minY);
    const availW = stageW * (1 - padding * 2);
    const availH = stageH * (1 - padding * 2);
    const rawScale = Math.min(availW / spanX, availH / spanY);
    const maxScale = Math.min(stageW, stageH) * maxScaleRatio;
    const scale = Math.min(rawScale, maxScale) * (o.zoom || 1);

    // 투영 중심이 정확히 무대 중앙에 오도록 미세 중심 보정
    const midPx = (bounds.minX + bounds.maxX) / 2;
    const midPy = (bounds.minY + bounds.maxY) / 2;

    return createCamera({
      pitchDeg: probeCam.pitchDeg,
      yawDeg: probeCam.yawDeg,
      distance: probeCam.dist,
      target: probeCam.target,
      scale: scale,
      cx: stageW / 2 - midPx * scale,
      cy: stageH / 2 + midPy * scale
    });
  }

  /**
   * 3D 메쉬(들)의 바운딩을 안전 여백 안에 딱 맞추는 카메라 자동 피팅
   */
  function fitCamera(meshes, stageW, stageH, viewOpts) {
    const o = viewOpts || {};
    const target = meshesCenter3D(meshes);
    const probeCam = createCamera({
      pitchDeg: o.pitchDeg !== undefined ? o.pitchDeg : 76,
      yawDeg: o.yawDeg || 0,
      distance: o.distance || DEFAULT_CAM_DIST,
      target: target,
      scale: 1,
      cx: 0,
      cy: 0
    });
    return cameraFromBounds(projectedBounds(meshes, probeCam), stageW, stageH, probeCam, o);
  }

  /**
   * 접는 동안 카메라가 "연속"으로 움직이게 하는 피팅.
   *
   * 단계마다 [이전 자세, 중간 자세, 다음 자세] 전체를 한 번에 피팅하면 진행도와
   * 무관하게 한 값으로 고정되므로, 단계가 바뀌는 순간 줌·중심이 툭 튄다.
   * 대신 시작 자세의 범위 → 끝 자세의 범위를 진행도로 보간하고, 중간(가장 입체적인)
   * 자세의 범위를 양 끝에서 기울기가 0인 창(bell)으로 얹는다. t=0과 t=1에서는 각각
   * 시작·끝 자세의 피팅값과 정확히 일치하므로 이웃 단계와 이음새 없이 이어진다.
   */
  function fitCameraRolling(startMesh, endMesh, midMesh, t, stageW, stageH, viewOpts) {
    const o = viewOpts || {};
    const tt = Math.max(0, Math.min(1, t));
    const padding = o.padding !== undefined ? o.padding : 0.14;
    const maxScaleRatio = o.maxScaleRatio || 0.78;

    const startTarget = meshesCenter3D([startMesh]);
    const endTarget = meshesCenter3D([endMesh]);
    const relief = bell(tt);

    // 카메라는 시작→끝 자세의 중심만 따라간다. 중간 자세의 무게중심까지 섞으면
    // 접는 동안 화면이 옆으로 흔들려 아이가 종이를 놓친다.
    const target = M.v3(
      lerp(startTarget.x, endTarget.x, tt),
      lerp(startTarget.y, endTarget.y, tt),
      0
    );

    const probeCam = createCamera({
      pitchDeg: o.pitchDeg !== undefined ? o.pitchDeg : 76,
      yawDeg: o.yawDeg || 0,
      distance: o.distance || DEFAULT_CAM_DIST,
      target: target,
      scale: 1,
      cx: 0,
      cy: 0
    });

    function measure(bounds) {
      const spanX = Math.max(0.25, bounds.maxX - bounds.minX);
      const spanY = Math.max(0.25, bounds.maxY - bounds.minY);
      const availW = stageW * (1 - padding * 2);
      const availH = stageH * (1 - padding * 2);
      const rawScale = Math.min(availW / spanX, availH / spanY);
      const maxScale = Math.min(stageW, stageH) * maxScaleRatio;
      return {
        scale: Math.min(rawScale, maxScale) * (o.zoom || 1),
        centerX: (bounds.minX + bounds.maxX) / 2,
        centerY: (bounds.minY + bounds.maxY) / 2
      };
    }

    const bStart = projectedBounds([startMesh], probeCam);
    const bEnd = projectedBounds([endMesh], probeCam);
    const bMid = projectedBounds([startMesh, endMesh, midMesh], probeCam);
    // 지금 그리는 자세는 언제나 화면 안에 있어야 한다(중간 자세 봉투만으로는
    // t=0.25 같은 지점에서 종이가 무대 밖으로 살짝 나갈 수 있다).
    const bNow = o.currentMesh ? projectedBounds([o.currentMesh], probeCam) : null;

    const startFit = measure(bStart);
    const endFit = measure(bEnd);
    const cxPx = lerp(startFit.centerX, endFit.centerX, tt);
    const cyPx = lerp(startFit.centerY, endFit.centerY, tt);

    // 스케일은 로그 공간에서 보간한다. 선형 보간은 종이가 작아질수록 확대 속도가
    // 빨라져 착지 순간에 카메라가 튀어 들어가는 것처럼 보인다.
    const baseScale = Math.exp(lerp(Math.log(startFit.scale), Math.log(endFit.scale), tt));

    // 중간(가장 입체적인) 자세가 필요로 하는 만큼만, 화면 중심은 고정한 채 넓힌다.
    let midHalfW = Math.max(cxPx - bMid.minX, bMid.maxX - cxPx);
    let midHalfH = Math.max(cyPx - bMid.minY, bMid.maxY - cyPx);
    if (bNow) {
      midHalfW = Math.max(midHalfW, cxPx - bNow.minX, bNow.maxX - cxPx);
      midHalfH = Math.max(midHalfH, cyPx - bNow.minY, bNow.maxY - cyPx);
    }
    // 지금 자세는 창(window)과 무관하게 항상 담는다.
    const nowHalfW = bNow ? Math.max(cxPx - bNow.minX, bNow.maxX - cxPx) : 0;
    const nowHalfH = bNow ? Math.max(cyPx - bNow.minY, bNow.maxY - cyPx) : 0;
    const midScale = measure({
      minX: cxPx - midHalfW, maxX: cxPx + midHalfW,
      minY: cyPx - midHalfH, maxY: cyPx + midHalfH
    }).scale;
    // 착지 직전에 카메라가 튀어 들어가지 않도록, 중간 확대 완화는 양 끝에서
    // 기울기가 0인 sin² 창을 쓰고 완화 폭도 18%로 제한한다.
    const shrink = Math.max(0.78, Math.min(1, midScale / baseScale));
    const shrinkWindow = relief * relief;
    let scale = baseScale * (1 - (1 - shrink) * shrinkWindow);

    // 현재 자세가 봉투보다 크면 그만큼 더 물러난다(무대 밖으로 나가지 않게).
    if (bNow) {
      const needScale = measure({
        minX: cxPx - nowHalfW, maxX: cxPx + nowHalfW,
        minY: cyPx - nowHalfH, maxY: cyPx + nowHalfH
      }).scale;
      scale = Math.min(scale, needScale);
    }

    return createCamera({
      pitchDeg: probeCam.pitchDeg,
      yawDeg: probeCam.yawDeg,
      distance: probeCam.dist,
      target: target,
      scale: scale,
      cx: stageW / 2 - cxPx * scale,
      cy: stageH / 2 + cyPx * scale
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

  // 한 플랩(스트립 무리)의 대표 깊이: 같은 parentId(또는 자기 면)의 중심 깊이 평균.
  // 스트립 6개가 중심 깊이로 서로를 넘나들며 순서가 왕복하는 깜빡임을 막는다.
  function buildGroupDepthMap(polygons) {
    const sums = Object.create(null);
    const counts = Object.create(null);
    for (let i = 0; i < polygons.length; i++) {
      const p = polygons[i];
      const key = p.parentId !== undefined ? 'p' + p.parentId : 'f' + p.id;
      sums[key] = (sums[key] || 0) + safeNum(p.avgCamZ);
      counts[key] = (counts[key] || 0) + 1;
    }
    const map = Object.create(null);
    for (const key in sums) {
      // 대칭 기하의 그룹 간 부동소수 차이는 1e-6 수준으로 요동쳐 순서가 프레임마다 뒤집힌다.
      // 4자리 반올림으로 소음을 없앤다(서로 다른 그룹의 실제 깊이 차는 이보다 훨씬 크다).
      map[key] = Math.round((sums[key] / counts[key]) * 10000) / 10000;
    }
    return map;
  }

  function groupKeyOf(p) {
    return p.parentId !== undefined ? 'p' + p.parentId : 'f' + p.id;
  }

  function comparePolygons(a, b) {
    if (a._sortBucket !== b._sortBucket) return a._sortBucket - b._sortBucket;
    if (a._sortGroup !== b._sortGroup) return a._sortGroup - b._sortGroup;
    if (a._sortStrip !== b._sortStrip) return a._sortStrip - b._sortStrip;
    if (a._sortRank !== b._sortRank) return a._sortRank - b._sortRank;
    if (a._sortNegZ !== b._sortNegZ) return a._sortNegZ - b._sortNegZ;
    if (a._sortId !== b._sortId) return a._sortId < b._sortId ? -1 : 1;
    return a._sortIdx - b._sortIdx;
  }

  /**
   * 단항 키 튜플 사전식 정렬: 각 다각형의 키는 자기 속성만으로 계산되므로
   * 반대칭성·추이성이 수학적으로 보장된다(구 비교기의 쌍별 임계/단항 부호 결함 제거).
   * 1차 버킷, 2차 플랩 그룹 대표 깊이(원경 먼저), 3차 스트립 순서(같은 무리는 항상 같은 순서),
   * 4차 겹 위상(카메라 쪽 기준, 프레임 안에서 항상 같은 부호), 5차 자기 중심 깊이.
   */
  function sortPolygonsDeterministic(polygons, camSign, groupDepthMap) {
    for (let i = 0; i < polygons.length; i++) {
      const p = polygons[i];
      const bucket = safeNum(p.layerBucket);
      const rank = safeNum(p.stackRank);
      const avgCamZ = safeNum(p.avgCamZ);
      const gKey = groupKeyOf(p);
      const groupDepth = groupDepthMap[gKey];
      const gDepth = (typeof groupDepth === 'number' && Number.isFinite(groupDepth)) ? groupDepth : avgCamZ;

      p._sortBucket = bucket;
      // Painter's Order(오름차순 = 먼저 그릴 뒤쪽 → 나중 그릴 앞쪽)
      p._sortGroup = -gDepth;
      p._sortStrip = p.stripIndex !== undefined ? p.stripIndex : -1;
      p._sortRank = camSign * rank;
      p._sortNegZ = -avgCamZ;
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
   * 접는 방향(foldAxis)에 맞춰 시선을 조금 돌린다.
   *
   * 주름선이 세로인 단계는 위에서 내려다보는 시선을 아무리 눕혀도(pitch) 일어서는
   * 플랩의 법선이 시선과 수직이 되어 사라진다. 접는 방향과 시선의 수평 성분을
   * 맞출수록 플랩이 정면으로 보이므로, 필요한 요 각도를 "가장 가까운 쪽"으로
   * 계산해 gain만큼만, ±32°까지만 쓴다. (180° 반대 해는 같은 만족도를 주지만
   * 화면이 상하로 뒤집혀 아이가 방향을 잃는다.)
   */
  function foldViewYaw(foldAxis, gain) {
    if (!foldAxis || !gain) return 0;
    const fx = foldAxis.x || 0;
    const fy = foldAxis.y || 0;
    if (Math.hypot(fx, fy) < 1e-6) return 0;
    let deg = (Math.atan2(fx, -fy) * 180) / Math.PI;
    while (deg > 90) deg -= 180;
    while (deg < -90) deg += 180;
    return Math.max(-32, Math.min(32, deg * gain));
  }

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

    // 1. 시네마틱 카메라 각도 코레오그래피 (접기 자동 틸트-인)
    //
    // 종이 한 장을 거의 수직으로 내려다보는 76° 시선에서는, 주름선을 축으로 일어서는
    // 플랩이 화면에서 거의 "모서리"로 보인다(중간 자세 투영 면적이 20% 수준까지 줄어
    // 접히는 과정이 사라지고 결과만 툭 나타난다). 그래서 접기 동작마다 중간 자세에서
    // 시선을 옆으로 눕혀(틸트-인) 플랩이 일어서는 높이를 보게 한다. 양 끝에서 기울기가
    // 0인 창(bell)을 쓰므로 t=0·t=1에서는 기본 시선(76°, 0°)으로 정확히 돌아온다.
    const TILT_IN = {
      valley: { pitch: 20, yaw: 6, align: 0.5 },
      crease: { pitch: 18, yaw: 6, align: 0.5 },
      mountain: { pitch: 18, yaw: 9, align: 0.5 },
      // 뒤집기는 중간에 종이가 정확히 옆으로 서서 사라진다. 요(yaw)를 함께 돌려
      // 얇은 단면이 아니라 "돌아가는 판"으로 보이게 한다.
      turnOver: { pitch: 18, yaw: 0, align: 0.45 },
      squashOrOpen: { pitch: 22, yaw: 14, align: 0.4 },
      reverseFold: { pitch: 22, yaw: 14, align: 0.4 }
    };
    let pitchDeg = o.pitchDeg !== undefined ? o.pitchDeg : (isCompletedView ? 52 : 76);
    let yawDeg = o.yawDeg !== undefined ? o.yawDeg : (isCompletedView ? 28 : 0);
    if (!o.reducedMotion && !isCompletedView && state) {
      // 양 끝(t=0·t=1)에서 기울기가 0인 창을 써야 단계가 시작·종료되는 프레임에서
      // 카메라가 갑자기 출발/정지하며 화면이 튀지 않는다.
      const win = bell(t);
      const tilt = TILT_IN[actionType];
      if (tilt) {
        pitchDeg -= tilt.pitch * win;
        yawDeg += (tilt.yaw + foldViewYaw(state.foldAxis, tilt.align)) * win;
      } else if (actionType === 'sculpt3D') {
        // 입체 완성 시 자연스럽게 3D 전시 앵글(52°, 28°)로 전환!
        const k = smoothStep(t);
        pitchDeg = 76 - 24 * k;
        yawDeg = 28 * k;
      }
    }
    pitchDeg += (o.peekPitch || 0);
    yawDeg += (o.peekYaw || 0);
    pitchDeg = Math.max(-80, Math.min(89, pitchDeg));

    // 2. 단계 사이 연속 카메라 피팅.
    //    시작 자세 → 끝 자세 범위를 진행도로 보간하고, 중간(가장 입체적인) 자세의
    //    범위를 bell 창으로 얹어 서 있는 종이가 무대 밖으로 나가지 않게 한다.
    const camOpts = {
      pitchDeg: pitchDeg,
      yawDeg: yawDeg,
      padding: o.padding !== undefined ? o.padding : 0.14,
      zoom: o.zoom || 1
    };
    let cam;
    if (isCompletedView) {
      cam = fitCamera([activeMesh], stageW, stageH, camOpts);
    } else {
      let midPose = null;
      try {
        midPose = state.evaluateAt(0.5);
      } catch (_) {
        midPose = state.next;
      }
      camOpts.currentMesh = activeMesh;
      cam = fitCameraRolling(prevMesh, state.next, midPose || state.next, t, stageW, stageH, camOpts);
    }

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
    const groupDepthMap = buildGroupDepthMap(polygons);
    sortPolygonsDeterministic(polygons, camFrontSide ? 1 : -1, groupDepthMap);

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
    // 접기 진행 중(t=0)에는 가이드가 켜져 있다가 접기·다림질을 거쳐 펼침으로 넘어간다.
    // 펼침 구간에서 가이드 불투명도를 진행도에서 다시 그리면 0→1로 튀어 접기 동작이
    // 되살아 난 것처럼 보이므로, 펼침 중에는 가이드를 숨긴다.
    if (o.unfolding && actionType === 'crease') {
      guides.opacity = 0;
    }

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
    fitCameraRolling: fitCameraRolling,
    hitTestMovingFlap: hitTestMovingFlap,
    comparePolygons: comparePolygons
  };
});