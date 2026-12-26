/**
 * games/origami/core.js (v2.1 — 정통 4도안 완결)
 * 입문 종이컵(7) · 초급 종이비행기(9) · 중급 전통 종이배(11) · 도전 전통 종이학(15)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const F = require('./fold.js');
    require('./solvers3d.js');
    module.exports = factory(F);
  } else {
    root.OrigamiCore = factory(root.OrigamiFold);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (F) {
  'use strict';

  const SCHEMA_VERSION = 2;
  const STORAGE_KEY = 'aidengame.origami.progression';

  const PAPERS = [
    { id: 'coral',    name: '코랄 분홍', front: '#F27D72', back: '#FAF5EB', pattern: 'solid' },
    { id: 'sky',      name: '하늘 파랑', front: '#6CB8E6', back: '#FAF5EB', pattern: 'solid' },
    { id: 'mint',     name: '민트 연두', front: '#68C4A0', back: '#FAF5EB', pattern: 'solid' },
    { id: 'sun',      name: '개나리 노랑', front: '#F4C95D', back: '#FAF5EB', pattern: 'solid' },
    { id: 'lavender', name: '라벤더 보라', front: '#A88EE0', back: '#FAF5EB', pattern: 'solid' },
    { id: 'teal',     name: '바다 청록', front: '#4FA8B2', back: '#FAF5EB', pattern: 'solid' },
    { id: 'dots',     name: '땡땡이 분홍', front: '#F58F8E', back: '#FFF8F0', pattern: 'dots', accent: '#FFFDF9' },
    { id: 'stars',    name: '별빛 남색', front: '#5D79B8', back: '#FAF6ED', pattern: 'stars', accent: '#FCE38A' },
    { id: 'sunset',   name: '노을 그라데이션', front: '#F69A7B', back: '#FAF5EB', pattern: 'gradient', accent: '#F7D08A' },
    { id: 'hanji',    name: '전통 한지 격자', front: '#84B59F', back: '#F8F2E4', pattern: 'grid', accent: '#EBF4EE' }
  ];

  // --- 1. 입문 ★☆☆: 종이컵 (7단계, 마름모 1:1 + 3D 입구 벌리기) ---
  function buildCupModel() {
    const r = Math.SQRT1_2;
    const B = { x: 0, y: -r }, R = { x: r, y: 0 }, T = { x: 0, y: r }, L = { x: -r, y: 0 };
    const h = r * (2 - Math.SQRT2);
    const pLeft = { x: -r + h, y: h };
    const pRight = { x: r - h, y: h };

    return {
      id: 'cup',
      name: '종이컵',
      difficulty: 1,
      difficultyLabel: '입문',
      defaultPaper: 'sky',
      finaleAction: { id: 'pour', label: '물 채우기!' },
      paperAspect: 1,
      initialRotationDeg: 45,
      chapters: [
        { id: 0, title: '컵 모양 접기' },
        { id: 1, title: '윗입구와 입체 완성' }
      ],
      steps: [
        {
          id: 'cup-1', chapter: 0,
          title: '아래 꼭짓점을 위로 반 접어요',
          hint: '아래쪽 뾰족한 끝을 위쪽 끝에 딱 맞춰요',
          action: {
            type: 'valley', layerScope: 'all',
            crease: F.meet(B, T), sidePoint: B,
            assignTag: { base: 'cupBack', moving: 'cupFront' }
          }
        },
        {
          id: 'cup-2', chapter: 0,
          title: '오른쪽 모서리를 왼쪽 빗변에 맞춰요',
          hint: '접힌 윗선이 수평이 되도록 오른쪽을 넘겨요',
          action: { type: 'valley', layerScope: 'all', crease: F.meet(R, pLeft), sidePoint: R }
        },
        {
          id: 'cup-3', chapter: 0,
          title: '왼쪽 모서리를 오른쪽에 포개 접어요',
          hint: '오른쪽 꼭짓점에 딱 맞춰 접어요',
          action: { type: 'valley', layerScope: 'all', crease: F.meet(L, pRight), sidePoint: L }
        },
        {
          id: 'cup-4', chapter: 1,
          title: '위쪽 앞 한 겹만 아래로 접어 내려요',
          hint: '맨 앞에 있는 한 겹만 살며시 내려요',
          action: { type: 'valley', layerScope: 'top', crease: F.line(pLeft, pRight), sidePoint: T }
        },
        {
          id: 'cup-5', chapter: 1,
          title: '종이를 뒤집어요',
          hint: '반대쪽 뾰족한 끝도 접기 위해 뒤집어요',
          action: { type: 'turnOver', axis: 'y' }
        },
        {
          id: 'cup-6', chapter: 1,
          title: '남은 한 겹도 아래로 접어 내려요',
          hint: '앞쪽 한 겹을 아래로 내려 컵 테두리를 마무리해요',
          action: { type: 'valley', layerScope: 'top', crease: F.line(pLeft, pRight), sidePoint: T }
        },
        {
          id: 'cup-7', chapter: 1,
          title: '컵 입구를 입체로 살짝 벌려요',
          hint: '앞뒤 겹을 벌려 물을 담을 수 있는 3D 종이컵 완성!',
          action: {
            type: 'sculpt3D',
            sculpts: [
              { layerScope: { tag: 'cupFront' }, crease: F.line({ x: -0.5, y: 0 }, { x: 0.5, y: 0 }), sidePoint: { x: 0, y: 0.3 }, angleDeg: 16 },
              { layerScope: { tag: 'cupBack' },  crease: F.line({ x: -0.5, y: 0 }, { x: 0.5, y: 0 }), sidePoint: { x: 0, y: 0.3 }, angleDeg: -16 }
            ]
          }
        }
      ]
    };
  }

  // --- 2. 초급 ★☆☆: 정통 종이비행기 (9단계, A4 1:√2 + 3D 날개 펼치기) ---
  function buildPlaneModel() {
    const hw = 0.5, hh = Math.SQRT2 / 2;
    const TL = { x: -hw, y: hh }, TR = { x: hw, y: hh };
    const topMid = { x: 0, y: hh }, centerStop = { x: 0, y: hh - hw };
    const bodyGrip = 0.14;

    return {
      id: 'plane',
      name: '종이비행기',
      difficulty: 1,
      difficultyLabel: '초급',
      defaultPaper: 'coral',
      finaleAction: { id: 'fly', label: '날려보기!' },
      paperAspect: Math.SQRT2,
      initialRotationDeg: 0,
      chapters: [
        { id: 0, title: '뾰족한 기수' },
        { id: 1, title: '몸통과 양 날개' }
      ],
      steps: [
        {
          id: 'plane-1', chapter: 0,
          title: '세로 중심선 주름을 잡아요',
          hint: '반으로 접었다 펴서 가운데 안내선을 만들어요',
          action: { type: 'crease', layerScope: 'all', crease: F.meet(TR, TL), sidePoint: TR }
        },
        {
          id: 'plane-2', chapter: 0,
          title: '위 양쪽 모서리를 중심선에 맞춰 접어요',
          hint: '가운데 주름선에 맞춰 양쪽 삼각형을 접어요',
          action: {
            type: 'valley', layerScope: 'all',
            folds: [
              { crease: F.meet(TL, centerStop), sidePoint: TL },
              { crease: F.meet(TR, centerStop), sidePoint: TR }
            ]
          }
        },
        {
          id: 'plane-3', chapter: 0,
          title: '양쪽 빗변을 중심선에 한 번 더 접어요',
          hint: '앞부분이 더 날렵해지도록 좁게 접어요',
          action: {
            type: 'valley', layerScope: 'all',
            folds: [
              { crease: F.angleBisector(topMid, { x: 0, y: -1 }, { x: -1, y: -1 }), sidePoint: { x: -hw, y: 0 } },
              { crease: F.angleBisector(topMid, { x: 0, y: -1 }, { x: 1, y: -1 }),  sidePoint: { x: hw, y: 0 } }
            ]
          }
        },
        {
          id: 'plane-4', chapter: 1,
          title: '중심선을 따라 뒤로 반 접어요',
          hint: '산접기로 오른쪽 반을 뒤로 넘겨 몸통을 만들어요',
          action: {
            type: 'mountain', layerScope: 'all',
            crease: F.line({ x: 0, y: -hh }, { x: 0, y: hh }),
            sidePoint: { x: hw * 0.5, y: 0 },
            assignTag: { base: 'wingA', moving: 'wingB' }
          }
        },
        {
          id: 'plane-5', chapter: 1,
          title: '비행기를 가로로 돌려 놓아요',
          hint: '뾰족한 앞쪽이 오른쪽으로 가게 돌려요',
          action: { type: 'rotate', angleDeg: -90 }
        },
        {
          id: 'plane-6', chapter: 1,
          title: '앞쪽 날개를 아래로 접어 내려요',
          hint: '손잡이 선에 맞춰 앞쪽 날개를 깔끔하게 접어 내려요',
          action: {
            type: 'valley', layerScope: { tag: 'wingA' },
            crease: F.line({ x: hh, y: 0 }, { x: -hh, y: bodyGrip }),
            sidePoint: { x: -0.2, y: 0.4 },
            assignTag: { moving: 'wingAFlap' }
          }
        },
        {
          id: 'plane-7', chapter: 1,
          title: '종이를 뒤집어요',
          hint: '반대쪽 날개도 똑같이 접기 위해 뒤집어요',
          action: { type: 'turnOver', axis: 'y' }
        },
        {
          id: 'plane-8', chapter: 1,
          title: '반대쪽 날개도 아래로 접어 내려요',
          hint: '앞쪽 날개와 대칭으로 접어요',
          action: {
            type: 'valley', layerScope: { tag: 'wingB' },
            crease: F.line({ x: -hh, y: 0 }, { x: hh, y: bodyGrip }),
            sidePoint: { x: 0.2, y: 0.4 },
            assignTag: { moving: 'wingBFlap' }
          }
        },
        {
          id: 'plane-9', chapter: 1,
          title: '양쪽 날개를 펼쳐 3D 비행기 완성!',
          hint: '양 날개를 부드럽게 위로 펼쳐 날 준비를 해요',
          action: {
            type: 'sculpt3D',
            sculpts: [
              { layerScope: { tag: 'wingBFlap' }, crease: F.line({ x: -hh, y: 0 }, { x: hh, y: bodyGrip }), sidePoint: { x: 0.2, y: -0.2 }, angleDeg: 85 },
              { layerScope: { tag: 'wingAFlap' }, crease: F.line({ x: -hh, y: 0 }, { x: hh, y: bodyGrip }), sidePoint: { x: 0.2, y: -0.2 }, angleDeg: -85 }
            ]
          }
        }
      ]
    };
  }

  // --- 3. 중급 ★★☆: 전통 종이배 (11단계, A4 1:√2, 3챕터) ---
  function buildBoatModel() {
    const hw = 0.5, hh = Math.SQRT2 / 2;
    const dDia = 0.5 * Math.SQRT1_2; // 7단계 마름모 반 대각선

    return {
      id: 'boat',
      name: '종이배',
      difficulty: 2,
      difficultyLabel: '중급',
      defaultPaper: 'teal',
      finaleAction: { id: 'float', label: '물에 띄우기!' },
      paperAspect: Math.SQRT2,
      initialRotationDeg: 0,
      chapters: [
        { id: 0, title: '종이 모자 만들기' },
        { id: 1, title: '마름모 펼치기' },
        { id: 2, title: '입체 종이배 완성' }
      ],
      steps: [
        {
          id: 'boat-1', chapter: 0,
          title: '위에서 아래로 반 접어요',
          hint: '위쪽 변을 아래쪽 변에 딱 맞춰 반으로 접어요',
          action: {
            type: 'valley', layerScope: 'all',
            crease: F.line({ x: -hw, y: 0 }, { x: hw, y: 0 }),
            sidePoint: { x: 0, y: 0.4 },
            assignTag: { base: 'backSheet', moving: 'frontSheet' }
          }
        },
        {
          id: 'boat-2', chapter: 0,
          title: '세로 중심선 주름을 잡아요',
          hint: '반으로 접었다 펴서 가운데 주름을 남겨요',
          action: { type: 'crease', layerScope: 'all', crease: F.line({ x: 0, y: -hh }, { x: 0, y: 0 }), sidePoint: { x: 0.3, y: -0.3 } }
        },
        {
          id: 'boat-3', chapter: 0,
          title: '위 양쪽 모서리를 중심선에 맞춰 접어요',
          hint: '뾰족한 삼각형 지붕 모양을 만들어요',
          action: {
            type: 'valley', layerScope: 'all',
            folds: [
              { crease: F.meet({ x: -hw, y: 0 }, { x: 0, y: -hw }), sidePoint: { x: -0.45, y: -0.05 } },
              { crease: F.meet({ x: hw, y: 0 },  { x: 0, y: -hw }), sidePoint: { x: 0.45, y: -0.05 } }
            ]
          }
        },
        {
          id: 'boat-4', chapter: 0,
          title: '아래쪽 앞 한 겹 챙을 위로 접어 올려요',
          hint: '앞쪽 챙 한 겹만 삼각형 아래선에 맞춰 접어 올려요',
          action: { type: 'valley', layerScope: 'top', crease: F.line({ x: -hw, y: -hw }, { x: hw, y: -hw }), sidePoint: { x: 0, y: -0.62 } }
        },
        {
          id: 'boat-5', chapter: 0,
          title: '종이를 뒤집어요',
          hint: '반대쪽 챙도 접기 위해 뒤집어요',
          action: { type: 'turnOver', axis: 'y' }
        },
        {
          id: 'boat-6', chapter: 0,
          title: '반대쪽 챙도 위로 접어 올려요',
          hint: '짜잔! 중간 단계인 종이 모자가 완성돼요',
          milestone: '종이 모자 완성!',
          action: { type: 'valley', layerScope: 'top', crease: F.line({ x: -hw, y: -hw }, { x: hw, y: -hw }), sidePoint: { x: 0, y: -0.62 } }
        },
        {
          id: 'boat-7', chapter: 1,
          title: '모자 속을 벌려 마름모로 눌러 접어요',
          hint: '모자 안쪽을 활짝 벌려 사각형 마름모로 납작하게 접어요',
          action: { type: 'squashOrOpen', mode: 'hatSquash', halfWidth: hw, topY: 0 }
        },
        {
          id: 'boat-8', chapter: 1,
          title: '앞쪽 아래 꼭짓점을 위로 접어 올려요',
          hint: '앞판의 아래 꼭짓점을 위 꼭짓점에 딱 맞춰요',
          action: {
            type: 'valley', layerScope: { tag: 'boatFront' },
            crease: F.line({ x: -dDia, y: 0 }, { x: dDia, y: 0 }),
            sidePoint: { x: 0, y: -0.2 },
            assignTag: { moving: 'boatHullFront' }
          }
        },
        {
          id: 'boat-9', chapter: 1,
          title: '종이를 뒤집어요',
          hint: '반대쪽 꼭짓점도 올리기 위해 뒤집어요',
          action: { type: 'turnOver', axis: 'y' }
        },
        {
          id: 'boat-10', chapter: 2,
          title: '반대쪽 아래 꼭짓점도 위로 접어 올려요',
          hint: '작은 삼각형 모양이 만들어져요',
          action: {
            type: 'valley', layerScope: { tag: 'boatBack' },
            crease: F.line({ x: -dDia, y: 0 }, { x: dDia, y: 0 }),
            sidePoint: { x: 0, y: -0.2 },
            assignTag: { moving: 'boatHullBack' }
          }
        },
        {
          id: 'boat-11', chapter: 2,
          title: '뱃전을 입체로 벌려 3D 종이배 완성!',
          hint: '앞뒤 선체를 부드럽게 벌리면 가운데 돛이 솟아올라요',
          action: {
            type: 'sculpt3D',
            sculpts: [
              { layerScope: { tag: 'boatHullBack' },  crease: F.line({ x: -dDia, y: 0 }, { x: dDia, y: 0 }), sidePoint: { x: 0, y: 0.2 }, angleDeg: 44 },
              { layerScope: { tag: 'boatHullFront' }, crease: F.line({ x: -dDia, y: 0 }, { x: dDia, y: 0 }), sidePoint: { x: 0, y: 0.2 }, angleDeg: -44 }
            ]
          }
        }
      ]
    };
  }

  // --- 4. 도전 ★★★: 전통 종이학 (15단계, 1:1 정사각형, 3챕터) ---
  function buildCraneModel() {
    const hd = 0.5 * Math.SQRT1_2; // 사각주머니 마름모 반 대각선 (≈ 0.3536)
    const yH = hd * (Math.SQRT2 - 1);
    const xH = hd * (2 - Math.SQRT2);
    const B = { x: 0, y: -hd };
    const L = { x: -hd, y: 0 };
    const R = { x: hd, y: 0 };
    const HL = { x: -xH, y: yH };
    const HR = { x: xH, y: yH };

    return {
      id: 'crane',
      name: '종이학',
      difficulty: 3,
      difficultyLabel: '도전',
      defaultPaper: 'lavender',
      finaleAction: { id: 'flap', label: '날갯짓하기!' },
      paperAspect: 1,
      initialRotationDeg: 0,
      chapters: [
        { id: 0, title: '사각주머니' },
        { id: 1, title: '학 기본형' },
        { id: 2, title: '머리와 날개 완성' }
      ],
      steps: [
        // --- 챕터 1: 사각주머니 (1~5) ---
        {
          id: 'crane-1', chapter: 0,
          title: '첫 번째 대각선 주름을 잡아요',
          hint: '오른쪽 아래 모서리를 왼쪽 위에 맞췄다 펴요',
          action: { type: 'crease', layerScope: 'all', crease: F.meet({ x: 0.5, y: -0.5 }, { x: -0.5, y: 0.5 }), sidePoint: { x: 0.4, y: -0.4 } }
        },
        {
          id: 'crane-2', chapter: 0,
          title: '반대 대각선 주름도 잡아요',
          hint: '왼쪽 아래 모서리를 오른쪽 위에 맞췄다 펴요',
          action: { type: 'crease', layerScope: 'all', crease: F.meet({ x: -0.5, y: -0.5 }, { x: 0.5, y: 0.5 }), sidePoint: { x: -0.4, y: -0.4 } }
        },
        {
          id: 'crane-3', chapter: 0,
          title: '종이를 뒤집어요',
          hint: '가로·세로 주름을 반대 방향으로 잡기 위해 뒤집어요',
          action: { type: 'turnOver', axis: 'y' }
        },
        {
          id: 'crane-4', chapter: 0,
          title: '가로 반 접었다 펴요',
          hint: '아래 변을 윗변에 맞춰 주름을 남겨요',
          action: { type: 'crease', layerScope: 'all', crease: F.line({ x: -0.5, y: 0 }, { x: 0.5, y: 0 }), sidePoint: { x: 0, y: -0.4 } }
        },
        {
          id: 'crane-5', chapter: 0,
          title: '주름을 따라 사각주머니로 모아 접어요',
          hint: '네 모서리를 아래 한 점으로 모아 작은 마름모를 만들어요',
          milestone: '사각주머니 완성!',
          action: { type: 'squashOrOpen', mode: 'squareBase' }
        },

        // --- 챕터 2: 학 기본형 (6~11) ---
        {
          id: 'crane-6', chapter: 1,
          title: '앞면 양쪽을 중심선에 맞춰 아이스크림 접기',
          hint: '앞쪽 한 겹의 좌우 변을 가운데 선에 맞춰요',
          action: {
            type: 'valley', layerScope: 'top',
            folds: [
              { crease: F.angleBisector(B, { x: 0, y: 1 }, { x: -1, y: 1 }), sidePoint: L },
              { crease: F.angleBisector(B, { x: 0, y: 1 }, { x: 1, y: 1 }),  sidePoint: R }
            ]
          }
        },
        {
          id: 'crane-7', chapter: 1,
          title: '위쪽 삼각형을 아래로 접었다 펴요',
          hint: '꽃잎접기를 위한 가로 주름선을 만들어요',
          action: { type: 'crease', layerScope: 'all', crease: F.line(HL, HR), sidePoint: { x: 0, y: hd } }
        },
        {
          id: 'crane-8', chapter: 1,
          title: '앞쪽 겹을 위로 들어 올려 꽃잎접기해요',
          hint: '아래 꼭짓점을 가로 주름선에 맞춰 위로 길게 펼쳐요',
          action: { type: 'squashOrOpen', mode: 'petalFold', wingTag: 'craneWingFront', legPrefix: 'front' }
        },
        {
          id: 'crane-9', chapter: 1,
          title: '종이를 뒤집어요',
          hint: '뒷면도 똑같이 꽃잎접기를 할 차례예요',
          action: { type: 'turnOver', axis: 'y' }
        },
        {
          id: 'crane-10', chapter: 1,
          title: '뒷면도 아이스크림 접기를 해요',
          hint: '뒷면 앞쪽 한 겹의 좌우 변을 가운데 선에 맞춰요',
          action: {
            type: 'valley', layerScope: 'top',
            folds: [
              { crease: F.angleBisector(B, { x: 0, y: 1 }, { x: -1, y: 1 }), sidePoint: L },
              { crease: F.angleBisector(B, { x: 0, y: 1 }, { x: 1, y: 1 }),  sidePoint: R }
            ]
          }
        },
        {
          id: 'crane-11', chapter: 1,
          title: '뒷면도 위로 들어 올려 꽃잎접기해요',
          hint: '길쭉한 다이아몬드 모양의 학 기본형이 완성돼요!',
          milestone: '학 기본형 완성!',
          action: { type: 'squashOrOpen', mode: 'petalFold', wingTag: 'craneWingBack', legPrefix: 'back' }
        },

        // --- 챕터 3: 목·꼬리·부리·날개 (12~15) ---
        {
          id: 'crane-12', chapter: 2,
          title: '왼쪽 다리를 안쪽 뒤집어 접기로 꼬리를 세워요',
          hint: '왼쪽 가느다란 끝을 비스듬히 위로 올려 꼬리를 만들어요',
          action: {
            type: 'reverseFold',
            layerScope: { tag: 'legLeft' },
            crease: F.line({ x: -xH * 0.65, y: yH + 0.04 }, { x: -0.02, y: yH + 0.16 }),
            sidePoint: { x: -0.08, y: yH + 0.34 },
            assignTag: 'craneTail'
          }
        },
        {
          id: 'crane-13', chapter: 2,
          title: '오른쪽 다리를 안쪽 뒤집어 접기로 목을 세워요',
          hint: '오른쪽 끝을 우아하게 위로 올려 학의 목을 만들어요',
          action: {
            type: 'reverseFold',
            layerScope: { tag: 'legRight' },
            crease: F.line({ x: xH * 0.65, y: yH + 0.04 }, { x: 0.02, y: yH + 0.16 }),
            sidePoint: { x: 0.08, y: yH + 0.34 },
            assignTag: 'craneNeck'
          }
        },
        {
          id: 'crane-14', chapter: 2,
          title: '목 끝을 살짝 꺾어 부리를 만들어요',
          hint: '목의 끝부분을 안쪽으로 꺾어 귀여운 학 머리를 만들어요',
          action: {
            type: 'reverseFold',
            layerScope: { tag: 'craneNeck' },
            crease: F.line({ x: -0.16, y: 0.20 }, { x: -0.04, y: 0.40 }),
            sidePoint: { x: -0.27, y: 0.41 },
            assignTag: 'craneHead'
          }
        },
        {
          id: 'crane-15', chapter: 2,
          title: '양쪽 날개를 3D 곡면으로 펼쳐 종이학 완성!',
          hint: '양 날개를 부드럽게 펼치면 멋진 종이학이 날아올라요',
          action: {
            type: 'sculpt3D',
            sculpts: [
              { layerScope: { tag: 'craneWingBack' },  crease: F.line(HL, HR), sidePoint: { x: 0, y: 0.45 }, angleDeg: 70,  curved: true },
              { layerScope: { tag: 'craneWingFront' }, crease: F.line(HL, HR), sidePoint: { x: 0, y: 0.45 }, angleDeg: -70, curved: true }
            ]
          }
        }
      ]
    };
  }

  const MODELS = [buildCupModel(), buildPlaneModel(), buildBoatModel(), buildCraneModel()];
  const MODEL_BY_ID = Object.create(null);
  MODELS.forEach(function (m) { MODEL_BY_ID[m.id] = m; });

  function getModel(id) { return MODEL_BY_ID[id] || null; }

  // --- 진행 저장 계약 (schemaVersion: 1 → 2 무손실 마이그레이션) ---
  function emptyState(now) {
    const progress = {};
    MODELS.forEach(function (m) { progress[m.id] = 0; });
    return {
      schemaVersion: SCHEMA_VERSION,
      progress: progress,
      completed: [],
      resume: null,
      gallery: [],
      _updated_at: now || Date.now()
    };
  }

  function migrateProgress(raw, now) {
    const base = emptyState(now);
    if (!raw || typeof raw !== 'object') return base;
    const srcProg = raw.progress && typeof raw.progress === 'object' ? raw.progress : {};
    Object.keys(srcProg).forEach(function (k) {
      const val = Number(srcProg[k]);
      if (!Number.isNaN(val) && val >= 0) {
        const model = MODEL_BY_ID[k];
        base.progress[k] = model ? Math.min(val, model.steps.length) : val;
      }
    });
    if (Array.isArray(raw.completed)) {
      base.completed = Array.from(new Set(raw.completed.filter(function (id) {
        return typeof id === 'string' && id.length > 0;
      })));
    }
    if (raw.resume && typeof raw.resume === 'object' && typeof raw.resume.modelId === 'string') {
      base.resume = {
        modelId: raw.resume.modelId,
        stepIndex: Math.max(0, Number(raw.resume.stepIndex) || 0),
        paperId: raw.resume.paperId || 'coral'
      };
    }
    if (Array.isArray(raw.gallery)) base.gallery = raw.gallery.slice();
    base._updated_at = Number(raw._updated_at) || base._updated_at;
    return base;
  }

  function recordFold(state, modelId, completedStepCount, paperId, now) {
    const next = migrateProgress(state, now);
    const model = MODEL_BY_ID[modelId];
    const maxSteps = model ? model.steps.length : completedStepCount;
    const clamped = Math.max(0, Math.min(maxSteps, completedStepCount));
    next.progress[modelId] = Math.max(next.progress[modelId] || 0, clamped);
    next._updated_at = now || Date.now();
    if (clamped >= maxSteps && maxSteps > 0) {
      if (next.completed.indexOf(modelId) === -1) next.completed.push(modelId);
      next.resume = null;
      const pid = paperId || (model ? model.defaultPaper : 'coral');
      const idx = next.gallery.findIndex(function (g) { return g.modelId === modelId && g.paperId === pid; });
      const item = { modelId: modelId, paperId: pid, completedAt: next._updated_at };
      if (idx >= 0) next.gallery[idx] = item;
      else next.gallery.push(item);
    } else if (clamped > 0) {
      next.resume = { modelId: modelId, stepIndex: clamped, paperId: paperId || (model ? model.defaultPaper : 'coral') };
    }
    return next;
  }

  function mergeProgress(localRaw, remoteRaw, now) {
    const a = migrateProgress(localRaw, now);
    const b = migrateProgress(remoteRaw, now);
    const merged = emptyState(Math.max(a._updated_at, b._updated_at));
    const allKeys = Array.from(new Set(Object.keys(a.progress).concat(Object.keys(b.progress))));
    allKeys.forEach(function (k) {
      merged.progress[k] = Math.max(a.progress[k] || 0, b.progress[k] || 0);
    });
    merged.completed = Array.from(new Set(a.completed.concat(b.completed)));
    const galMap = new Map();
    a.gallery.concat(b.gallery).forEach(function (item) {
      const key = item.modelId + '::' + item.paperId;
      const prev = galMap.get(key);
      if (!prev || (item.completedAt || 0) >= (prev.completedAt || 0)) galMap.set(key, item);
    });
    merged.gallery = Array.from(galMap.values());
    merged.resume = a._updated_at >= b._updated_at ? a.resume : b.resume;
    return merged;
  }

  function suggestNext(state) {
    const s = migrateProgress(state);
    return MODELS
      .filter(function (m) { return s.completed.indexOf(m.id) === -1; })
      .sort(function (a, b) {
        const pa = (s.progress[a.id] || 0) / a.steps.length;
        const pb = (s.progress[b.id] || 0) / b.steps.length;
        return pa - pb || a.difficulty - b.difficulty;
      })
      .slice(0, 2)
      .map(function (m) { return m.id; });
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    PAPERS: PAPERS,
    MODELS: MODELS,
    getModel: getModel,
    emptyState: emptyState,
    migrateProgress: migrateProgress,
    recordFold: recordFold,
    mergeProgress: mergeProgress,
    suggestNext: suggestNext
  };
});