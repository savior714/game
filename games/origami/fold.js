/**
 * games/origami/fold.js
 * 3D 정통 종이접기 키네매틱 엔진 (DOM 없음, 브라우저·Node 양용)
 *
 * Phase 1 지원 프리미티브:
 *   - valley   : 계곡접기 (레이어 선택 + 대칭 다중 접기 + 등거리 곡면 탄성)
 *   - mountain : 산접기 (뒤로 넘기기 + 레이어 선택 + 등거리 곡면 탄성)
 *   - crease   : 접었다 펴기 (주름 확정 후 자동 전개 + 영구 주름선 기록)
 *   - turnOver : 종이 180도 3D 뒤집기 (stackRank 역전 + 앞/뒷면 반전)
 *   - rotate   : 종이 평면 회전
 * Phase 3 확장 훅:
 *   - registerSolver(type, fn)로 squashOrOpen / reverseFold / sculpt3D 무중단 추가
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./mesh3d.js'));
  } else {
    root.OrigamiFold = factory(root.OrigamiMesh3D);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (M) {
  'use strict';

  const Z_AXIS = M.v3(0, 0, 1);

  // --- 기하 헬퍼 (도안 데이터에서 정확한 주름선 자동 파생) ---

  /** 두 점 a, b를 맞대는 수직이등분선 */
  function meet(a, b) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: 0 };
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    // 법선 방향에 수직인 선 위의 두 점
    return {
      p1: { x: mid.x - dy, y: mid.y + dx, z: 0 },
      p2: { x: mid.x + dy, y: mid.y - dx, z: 0 }
    };
  }

  /** 두 점 p1, p2를 직접 잇는 주름선 */
  function line(p1, p2) {
    return {
      p1: { x: p1.x, y: p1.y, z: 0 },
      p2: { x: p2.x, y: p2.y, z: 0 }
    };
  }

  /** 꼭짓점 vertex에서 두 방향 벡터 dirA, dirB의 각이등분선 */
  function angleBisector(vertex, dirA, dirB) {
    const ua = M.normalize({ x: dirA.x, y: dirA.y, z: 0 });
    const ub = M.normalize({ x: dirB.x, y: dirB.y, z: 0 });
    const bis = M.normalize(M.add(ua, ub));
    return {
      p1: { x: vertex.x, y: vertex.y, z: 0 },
      p2: { x: vertex.x + bis.x, y: vertex.y + bis.y, z: 0 }
    };
  }

  /**
   * 주름선(p1, p2)과 이동 기준점(sidePoint)으로부터
   * 표준화된 이동 법선(moveNormal)과 계곡접기 회전축(valleyAxis = moveNormal × Z)을 산출
   */
  function resolveHingeFrame(crease, sidePoint) {
    const p1 = M.v3(crease.p1.x, crease.p1.y, 0);
    const p2 = M.v3(crease.p2.x, crease.p2.y, 0);
    const lineDir = M.normalize(M.sub(p2, p1));
    // 선에 수직인 후보 법선
    let moveNormal = M.v3(-lineDir.y, lineDir.x, 0);
    const sp = M.v3(sidePoint.x, sidePoint.y, 0);
    if (M.dot(M.sub(sp, p1), moveNormal) < 0) {
      moveNormal = M.scale(moveNormal, -1);
    }
    // valleyAxis × moveNormal = +Z 보장!
    const valleyAxis = M.normalize(M.cross(moveNormal, Z_AXIS));
    return {
      origin: p1,
      p1: p1,
      p2: p2,
      moveNormal: moveNormal,
      valleyAxis: valleyAxis
    };
  }

  /**
   * 등거리(Isometric) 연쇄 관절 곡면 분할기:
   * 움직이는 플랩 면을 주름선과 평행한 K개 스트립으로 분할해 실제 종이 탄성 곡률을 만든다.
   * - 모든 스트립의 변 길이가 100% 보존됨 (등거리성 보장)
   * - t=0, t=1에서는 정확히 평면으로 수렴
   */
  function tessellateCurvedFace(face, frame, theta, t, opts) {
    const o = opts || {};
    const strips = o.curved && t > 1e-4 && t < 1 - 1e-4 ? (o.strips || 6) : 1;
    const bendStrength = o.bendStrength !== undefined ? o.bendStrength : 0.72;

    if (strips <= 1) {
      const f = M.cloneFace(face);
      f.verts = f.verts.map(function (v) {
        return M.rodriguesRotate(v, frame.origin, frame.valleyAxis, theta);
      });
      return [f];
    }

    // 1. 주름선에서 이 면까지의 수직 거리 [dMin, dMax] 측정
    let dMin = Infinity;
    let dMax = -Infinity;
    for (let i = 0; i < face.verts.length; i++) {
      const d = M.dot(M.sub(face.verts[i], frame.origin), frame.moveNormal);
      if (d < dMin) dMin = d;
      if (d > dMax) dMax = d;
    }
    if (dMax - dMin < 1e-4) {
      const f = M.cloneFace(face);
      f.verts = f.verts.map(function (v) {
        return M.rodriguesRotate(v, frame.origin, frame.valleyAxis, theta);
      });
      return [f];
    }

    // 2. [0, dMax] 구간을 연쇄 관절 마디로 분할
    const stepD = dMax / strips;
    const nodes = [{ d: 0, r: 0, z: 0 }];
    const sinPiT = Math.sin(Math.PI * t);
    const sign = theta >= 0 ? 1 : -1;
    const absTheta = Math.abs(theta);

    for (let k = 0; k < strips; k++) {
      const u = strips > 1 ? (2 * k) / (strips - 1) - 1 : 0; // -1(주름선) ~ +1(끝단)
      // 바닥 관통을 막기 위해 0 < |psi| < π 범위로 안전 클램프
      const factor = 1 + (bendStrength / Math.PI) * sinPiT * u;
      const psiAbs = Math.max(1e-4, Math.min(Math.PI - 1e-4, absTheta * factor));
      const psi = sign * psiAbs;
      const prev = nodes[k];
      nodes.push({
        d: (k + 1) * stepD,
        r: prev.r + stepD * Math.cos(psi),
        z: prev.z + stepD * Math.sin(psi)
      });
    }

    // 3. 면을 각 구간 [d_k, d_{k+1}]로 평면 절단하고 관절 좌표계로 매핑
    const outFaces = [];
    let remainder = M.cloneFace(face);

    for (let k = 0; k < strips && remainder; k++) {
      const dEnd = nodes[k + 1].d;
      let stripFace;
      if (k === strips - 1) {
        stripFace = remainder;
        remainder = null;
      } else {
        const cutOrigin = M.add(frame.origin, M.scale(frame.moveNormal, dEnd));
        const res = M.splitFaceByPlane(remainder, cutOrigin, frame.moveNormal);
        stripFace = res.neg;
        remainder = res.pos;
      }

      if (!stripFace) continue;

      const n0 = nodes[k];
      const n1 = nodes[k + 1];
      const mapped = M.cloneFace(stripFace);
      mapped.stripIndex = k;
      mapped.verts = stripFace.verts.map(function (v) {
        const rel = M.sub(v, frame.origin);
        const aCoord = M.dot(rel, frame.valleyAxis);
        const dCoord = M.dot(rel, frame.moveNormal);
        const lam = (dCoord - n0.d) / (n1.d - n0.d);
        const r = n0.r + (n1.r - n0.r) * lam;
        const z = n0.z + (n1.z - n0.z) * lam;
        const pos = M.add(
          M.add(frame.origin, M.scale(frame.valleyAxis, aCoord)),
          M.add(M.scale(frame.moveNormal, r), M.scale(Z_AXIS, z))
        );
        return { u: v.u, v: v.v, x: pos.x, y: pos.y, z: pos.z };
      });
      outFaces.push(mapped);
    }

    return outFaces;
  }

  /**
   * 단일 또는 대칭 다중 직선 접기(valley / mountain / crease) 준비
   */
  function preparePlanarFolds(prevMesh, action) {
    const foldSpecs = Array.isArray(action.folds)
      ? action.folds
      : [{ crease: action.crease, sidePoint: action.sidePoint, layerScope: action.layerScope }];

    const isMountain = action.type === 'mountain';
    const isCrease = action.type === 'crease';
    const directionSign = isMountain ? -1 : 1;

    const frames = foldSpecs.map(function (spec) {
      return {
        spec: spec,
        frame: resolveHingeFrame(spec.crease, spec.sidePoint)
      };
    });

    const baseFaces = [];
    const movingGroups = frames.map(function (entry, idx) {
      return {
        index: idx,
        frame: entry.frame,
        directionSign: directionSign,
        faces: [],
        cutEdges: []
      };
    });

    let nextId = prevMesh.nextFaceId;

    // 각 면에 대해 해당 접기 대상인지 판정 후 절단
    let pool = prevMesh.faces.map(M.cloneFace);

    frames.forEach(function (entry, gIdx) {
      const scope = entry.spec.layerScope || action.layerScope || 'all';
      const targetIds = M.matchesLayerScope(pool, scope, entry.frame.origin, entry.frame.moveNormal);
      const nextPool = [];

      pool.forEach(function (face) {
        if (!targetIds.has(face.id)) {
          nextPool.push(face);
          return;
        }
        const split = M.splitFaceByPlane(face, entry.frame.origin, entry.frame.moveNormal);
        if (split.cutEdge) {
          movingGroups[gIdx].cutEdges.push(split.cutEdge);
        }
        if (split.neg) {
          split.neg.id = nextId++;
          split.neg.parentId = face.id;
          nextPool.push(split.neg);
        }
        if (split.pos) {
          split.pos.id = nextId++;
          split.pos.parentId = face.id;
          movingGroups[gIdx].faces.push(split.pos);
        }
      });

      pool = nextPool;
    });

    // 남은 면들이 고정(base) 면
    pool.forEach(function (f) { baseFaces.push(f); });

    // 완료(t=1) 시점의 다음 메쉬 계산
    const nextMesh = M.cloneMesh(prevMesh);
    nextMesh.nextFaceId = nextId;

    // 영구 주름 기록 (UV 좌표)
    const creaseKind = isMountain ? 'mountain' : 'valley';
    movingGroups.forEach(function (g) {
      g.cutEdges.forEach(function (edge) {
        nextMesh.creases.push({
          u1: edge[0].u, v1: edge[0].v,
          u2: edge[1].u, v2: edge[1].v,
          kind: creaseKind
        });
      });
    });

    if (isCrease) {
      // 접었다 펴기: 최종 메쉬는 원래 평면 형태 유지 + 주름 메모리만 추가!
      nextMesh.faces = prevMesh.faces.map(M.cloneFace);
    } else {
      // 실제 접힘 확정: 이동 면들을 ±π 회전 후 stackRank 재배치 및 정규화
      const maxBaseRank = baseFaces.length
        ? Math.max.apply(null, baseFaces.map(function (f) { return f.stackRank; }))
        : 0;
      const minBaseRank = baseFaces.length
        ? Math.min.apply(null, baseFaces.map(function (f) { return f.stackRank; }))
        : 0;

      const finalFaces = baseFaces.map(function (f) {
        const nf = M.normalizeFlatFace(f);
        if (action.assignTag && action.assignTag.base) {
          nf.tags = nf.tags.concat([action.assignTag.base]);
        }
        return nf;
      });

      // 동시 대칭 접기 그룹들은 겹치지 않으므로 동일한 rank 기준에서 역전 배치
      movingGroups.forEach(function (g) {
        if (!g.faces.length) return;
        const maxMovRank = Math.max.apply(null, g.faces.map(function (f) { return f.stackRank; }));
        const minMovRank = Math.min.apply(null, g.faces.map(function (f) { return f.stackRank; }));

        g.faces.forEach(function (f) {
          const rotated = M.cloneFace(f);
          rotated.verts = f.verts.map(function (v) {
            return M.rodriguesRotate(v, g.frame.origin, g.frame.valleyAxis, directionSign * Math.PI);
          });
          const flat = M.normalizeFlatFace(rotated);
          // 계곡접기는 바탕 위에서 역순으로, 산접기는 바탕 아래에서 역순으로 얹힘
          if (!isMountain) {
            flat.stackRank = maxBaseRank + 1 + (maxMovRank - f.stackRank);
          } else {
            flat.stackRank = minBaseRank - 1 - (f.stackRank - minMovRank);
          }
          if (action.assignTag && action.assignTag.moving) {
            flat.tags = flat.tags.concat([action.assignTag.moving]);
          }
          finalFaces.push(flat);
        });
      });

      M.normalizeRanks(finalFaces);
      nextMesh.faces = finalFaces;
    }

    // 대표 입력 방향 벡터 자동 파생 (이동 플랩 중심 → 반사 착지점)
    const primary = movingGroups.find(function (g) { return g.faces.length > 0; }) || movingGroups[0];
    let foldAxis = M.v3(0, 1, 0);
    let guideFrom = M.v3(0, 0, 0);
    let guideTo = M.v3(0, 0, 0);
    if (primary && primary.faces.length) {
      let cx = 0, cy = 0, totalA = 0;
      primary.faces.forEach(function (f) {
        const a = M.faceArea3D(f.verts);
        const c = M.faceCentroid(f.verts);
        cx += c.x * a; cy += c.y * a; totalA += a;
      });
      guideFrom = M.v3(cx / totalA, cy / totalA, 0);
      const refPt = M.rodriguesRotate(
        { u: 0, v: 0, x: guideFrom.x, y: guideFrom.y, z: 0 },
        primary.frame.origin,
        primary.frame.valleyAxis,
        directionSign * Math.PI
      );
      guideTo = M.v3(refPt.x, refPt.y, 0);
      foldAxis = M.normalize(M.sub(guideTo, guideFrom));
    }

    function evaluateAt(progress, opts) {
      const t = Math.max(0, Math.min(1, progress));
      // crease의 경우: [0, 1] 구간은 드래그로 접히는 모션(0→π), unfoldPhase 옵션으로 펼침 재생 가능
      const effT = (isCrease && opts && opts.unfolding) ? (1 - t) : t;
      const out = M.cloneMesh(prevMesh);
      const renderedFaces = baseFaces.map(M.cloneFace);

      movingGroups.forEach(function (g) {
        const theta = g.directionSign * Math.PI * effT;
        g.faces.forEach(function (f) {
          const pieces = tessellateCurvedFace(f, g.frame, theta, effT, opts);
          pieces.forEach(function (p) {
            p.isMovingFlap = true;
            p.flapGroupIndex = g.index;
            renderedFaces.push(p);
          });
        });
      });

      out.faces = renderedFaces;
      // 영구 주름선: 접힌 채(effT=1)와 펼침 중(unfolding) 내내 보여 준다.
      // 펼침 중에는 주름이 확정된 상태이므로 주름선이 사라지면 접기가 되돌아간 것처럼 보인다.
      if (isCrease && (effT >= 0.999 || (opts && opts.unfolding))) {
        out.creases = nextMesh.creases.slice();
      }
      return out;
    }

    return {
      actionType: action.type,
      base: baseFaces,
      groups: movingGroups,
      next: nextMesh,
      foldAxis: foldAxis,
      guide: { from: guideFrom, to: guideTo },
      evaluateAt: evaluateAt
    };
  }

  /**
   * 종이 전체 180도 뒤집기 (turnOver)
   * axis: 'y' (좌우 책장 넘기기, 기본값) | 'x' (상하 뒤집기)
   */
  function prepareTurnOver(prevMesh, action) {
    const axisName = action.axis === 'x' ? 'x' : 'y';
    const rotAxis = axisName === 'x' ? M.v3(1, 0, 0) : M.v3(0, 1, 0);
    const bounds = M.meshBounds3D(prevMesh);
    const center = M.v3((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2, 0);

    const maxRank = Math.max.apply(null, prevMesh.faces.map(function (f) { return f.stackRank; }));

    const nextMesh = M.cloneMesh(prevMesh);
    nextMesh.faces = prevMesh.faces.map(function (f) {
      const rot = M.cloneFace(f);
      rot.verts = f.verts.map(function (v) {
        return M.rodriguesRotate(v, center, rotAxis, Math.PI);
      });
      const flat = M.normalizeFlatFace(rot);
      flat.stackRank = maxRank - f.stackRank;
      return flat;
    });
    M.normalizeRanks(nextMesh.faces);
    // 뒤집으면 영구 주름의 산/계곡도 반전!
    nextMesh.creases = prevMesh.creases.map(function (c) {
      return {
        u1: c.u1, v1: c.v1, u2: c.u2, v2: c.v2,
        kind: c.kind === 'valley' ? 'mountain' : 'valley'
      };
    });

    function evaluateAt(progress) {
      const t = Math.max(0, Math.min(1, progress));
      const theta = Math.PI * t;
      // 3D 회전 시 바닥에 닿지 않게 살짝 들어 올림 (연속적 z lift, t=0,1에서 0)
      const liftZ = 0.22 * Math.sin(Math.PI * t);
      const out = M.cloneMesh(prevMesh);
      out.faces = prevMesh.faces.map(function (f) {
        const rf = M.cloneFace(f);
        rf.isMovingFlap = true;
        rf.verts = f.verts.map(function (v) {
          const p = M.rodriguesRotate(v, center, rotAxis, theta);
          p.z += liftZ;
          return p;
        });
        return rf;
      });
      return out;
    }

    return {
      actionType: 'turnOver',
      base: [],
      groups: [{ index: 0, faces: prevMesh.faces }],
      next: nextMesh,
      foldAxis: axisName === 'x' ? M.v3(0, 1, 0) : M.v3(-1, 0, 0),
      guide: {
        from: M.v3(center.x + 0.35, center.y, 0),
        to: M.v3(center.x - 0.35, center.y, 0)
      },
      evaluateAt: evaluateAt
    };
  }

  /**
   * 종이 전체 평면 회전 (rotate)
   * angleDeg: 양수 반시계, 음수 시계 방향
   */
  function prepareRotate(prevMesh, action) {
    const rad = ((action.angleDeg || -90) * Math.PI) / 180;
    /* 회전 축은 원점이다. 도안 데이터의 접는 선 좌표와 단계 경계 시험이 모두
       원점 기준 회전 결과(종이 띠가 축 대칭으로 놓이는 자리)를 전제로 적혀 있다. */
    const center = M.v3(0, 0, 0);

    function rotateMesh(t) {
      const angle = rad * t;
      const out = M.cloneMesh(prevMesh);
      out.faces = prevMesh.faces.map(function (f) {
        const rf = M.cloneFace(f);
        rf.verts = f.verts.map(function (v) {
          return M.rodriguesRotate(v, center, Z_AXIS, angle);
        });
        return t >= 1 - 1e-6 ? M.normalizeFlatFace(rf) : rf;
      });
      return out;
    }

    return {
      actionType: 'rotate',
      base: [],
      groups: [{ index: 0, faces: prevMesh.faces }],
      next: rotateMesh(1),
      foldAxis: rad < 0 ? M.v3(1, -1, 0) : M.v3(-1, 1, 0),
      guide: { center: center, angleDeg: action.angleDeg || -90 },
      evaluateAt: function (progress) {
        return rotateMesh(Math.max(0, Math.min(1, progress)));
      }
    };
  }

  // --- Phase 3 복합 3D 솔버 확장 레지스트리 ---
  const customSolvers = Object.create(null);

  function registerSolver(actionType, solverFn) {
    customSolvers[actionType] = solverFn;
  }

  function prepareStep(prevMesh, step) {
    const action = step.action;
    if (action.type === 'valley' || action.type === 'mountain' || action.type === 'crease') {
      return preparePlanarFolds(prevMesh, action);
    }
    if (action.type === 'turnOver') {
      return prepareTurnOver(prevMesh, action);
    }
    if (action.type === 'rotate') {
      return prepareRotate(prevMesh, action);
    }
    if (customSolvers[action.type]) {
      return customSolvers[action.type](prevMesh, action, M);
    }
    throw new Error('지원하지 않는 접기 액션 타입: ' + action.type);
  }

  // --- 모델별 단계 스택 캐시 (기존 layersAt / stepState API 철학 계승) ---
  const cache = new WeakMap();

  function getModelCache(model) {
    let entry = cache.get(model);
    if (!entry) {
      const initial = M.createPaperMesh({
        aspect: model.paperAspect || 1,
        initialRotationDeg: model.initialRotationDeg || 0
      });
      entry = { meshes: [initial], states: [] };
      cache.set(model, entry);
    }
    return entry;
  }

  function meshAt(model, stepIndex) {
    const entry = getModelCache(model);
    const target = Math.max(0, Math.min(model.steps.length, stepIndex));
    for (let i = entry.meshes.length - 1; i < target; i++) {
      const st = prepareStep(entry.meshes[i], model.steps[i]);
      entry.states[i] = st;
      entry.meshes[i + 1] = st.next;
    }
    return entry.meshes[target];
  }

  function stepState(model, stepIndex) {
    const entry = getModelCache(model);
    meshAt(model, stepIndex + 1);
    return entry.states[stepIndex];
  }

  return {
    meet: meet,
    line: line,
    angleBisector: angleBisector,
    resolveHingeFrame: resolveHingeFrame,
    tessellateCurvedFace: tessellateCurvedFace,
    registerSolver: registerSolver,
    meshAt: meshAt,
    stepState: stepState
  };
});