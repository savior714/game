# Space Explorer 기술 참고

- **상태:** `PAUSED_REFERENCE_ONLY`
- **제품 방향 SSOT:** [`AGENTS.md`](../AGENTS.md)
- **현재 다음 작업:** 없음
- **재개 조건:** 사용자가 제품 방향에서 Space Explorer 재개를 명시적으로 결정한 경우

## 1. 역할

이 문서는 Space Explorer의 기존 runtime 구조와 유지보수 경계를 보존하는 기술 참고다. 일정, 완료율, 자동 재개 조건을 소유하지 않는다.

`AGENTS.md` 제품 판단 절에서 Space Explorer 재개는 검토 중이고, 결정 전까지 신규 개발을 하지 않는다. Core Quiz reliability 단계의 종료 여부와 무관하게, 명시적 제품 방향 변경 전에는 다음을 신규 개발하지 않는다.

- 신규 행성·천체 콘텐츠
- 2D/3D 렌더링 고도화
- 추가 제스처·카메라 기능
- 외부 데이터 연동
- 레이아웃·테마·애니메이션 확장
- 구조 이전 또는 공용 엔진 추출

2026-12-23 갱신은 사용자가 직접 요청한 페이지 완성도 개선 한 건을 반영한 것이다. 이 한 건이 상태를 active로 바꾸지는 않는다.

## 2. Runtime 위치

| 역할 | 경로 |
|---|---|
| 실험 페이지 | `games/space-explorer/index.html` |
| 모듈 엔트리 | `games/space-explorer/main.js` |
| 천체/궤도 데이터 | `games/space-explorer/data.js` |
| 상태 | `games/space-explorer/state.js` |
| 궤도·자전 계산 | `games/space-explorer/simulation.js` |
| 렌더링 | `games/space-explorer/renderer.js` |
| 셰이더/머티리얼 | `games/space-explorer/shaders.js` |
| 텍스처 로더 | `games/space-explorer/textures.js` |
| 컨트롤·패널·도감·대화 상자 | `games/space-explorer/controls.js` |
| 이름표·탐사 포인트 배치 | `games/space-explorer/labels.js` |
| 탐사 포인트·문제·미션·투어 내용 | `games/space-explorer/content.js` |
| 탐사 기록·미션 판정·등급 | `games/space-explorer/progress.js` |
| 크기·중력 계산 | `games/space-explorer/physics.js` |
| 크기 비교 장면 | `games/space-explorer/compare-scene.js` |
| 합성 배경음·효과음 | `games/space-explorer/audio.js` |
| 아이콘·천체 초상 | `games/space-explorer/icons.js`, `games/space-explorer/thumbnails.js` |
| 제스처 | `games/space-explorer/interactions.js` |
| 행성 텍스처 자산 | `games/space-explorer/assets/textures/` |
| three.js 번들 | `games/space-explorer/vendor/three/` |
| 배포 라우팅 | `vercel.json` |

루트 `/space-explorer.html`과 `games/space-explorer.html`은 현재 배포 entry가 아니다. 실제 코드와 `vercel.json`을 우선한다.

### 2.1 3D 텍스처 파이프라인

- 표면 텍스처는 저장소에 커밋된 실제 촬영·공개 지도(Solar System Scope CC BY 4.0, NASA Blue Marble, NASA SDO)를 쓴다.
- 지구는 day/night/normal/specular/cloud 5개 레이어를 각각 셰이더로 합성한다.
- 수성·금성·화성·달은 bump 맵을, 토성은 알파 스트립 고리 텍스처와 행성 그림자를 쓴다.
- 위성(이오·유로파·가니메데·칼리스토·타이탄·트리톤)·명왕성·은하수 배경은 `scripts/space/generate_textures.py`가 고정 씨앗으로 만든 그림이다. 실제 촬영 지도가 아니라는 점을 화면의 조작 가이드에 밝힌다. 표면 특징의 위치를 바꾸면 `content.js`의 포인트 좌표도 함께 맞춘다.
- 태양은 NASA SDO 텍스처에 절차적 플라스마 노이즈를 더한다.
- 텍스처 로딩은 진행률 UI와 대체(fallback) 텍스처를 함께 제공한다.
- three.js와 애드온은 `vendor/three/`에 고정 번들로 두며 CDN에 의존하지 않는다.

### 2.1.1 탐험 진행 계약

- 화면 상태는 `state.mode`(`intro`·`explore`·`tour`·`compare`) 하나로 구분한다. 상태 전환은 `main.js`의 `actions`만 수행한다.
- 천체마다 탐사 포인트를 모두 찾으면 도전 문제가 열리고, 문제를 풀면 배지를 받는다. 오답은 감점하지 않는다.
- 점수·등급·배지는 이 페이지 안에서만 쓰며 보석 경제(`study_rewards`)와 연결하지 않는다.
- 기록은 `aiden_space_explorer_v1`에 저장하고 계정 동기화·보호자 백업 키 목록에 포함한다. 기록은 늘어나기만 하므로 저장할 때 기존 값과 합친다.
- 이야기나 문제를 보는 동안에는 시뮬레이션 시간을 붙잡아 포인트가 돌아가 버리지 않게 한다.
- 탐험 화면의 크기와 거리는 관찰용으로 조정한 값이다. 실제 비율은 `compare-scene.js`가 `radiusKm`으로만 계산한다.
- 아이콘은 이모지 대신 `icons.js`의 선 아이콘을 쓰고, 조작 버튼은 44px 이상을 유지한다.

### 2.2 Dino Escape 3D (공룡 추격 탈출)

`dino-escape.html`은 태양계 페이지와 독립된 3D 추격 러너이며, 자체 스타일시트
(`dino-escape.css`)와 폰트(`assets/fonts/`)를 소유한다. 런타임 네트워크 의존성은 없다.

| 역할 | 경로 |
|---|---|
| 페이지 셸 | `games/space-explorer/dino-escape.html` |
| 스타일 | `games/space-explorer/dino-escape.css` |
| 엔트리(렌더 루프·HUD·오디오 배선) | `games/space-explorer/dino-escape.js` |
| 규칙·상수 | `games/space-explorer/dino/{constants,run-model,player,spawner,storage,util}.js` |
| 추격 연출(카메라·렉스 스테이징) | `games/space-explorer/dino/chase.js` |
| 3D 월드·모델·파티클 | `games/space-explorer/dino/{world,models,entities,particles}.js` |
| 프레임 회귀 검사 | `scripts/dino/frame-check.mjs` |

- 카메라와 렉스 위치는 `chase.js`가 단독으로 소유한다. 엔트리에 카메라 수식을 다시 넣지 않는다.
- 프레이밍 규칙을 바꾸면 `node scripts/dino/frame-check.mjs`를 실행하고,
  `tests/test_space_explorer_phase14_dino_escape_page.py`로 계약을 유지한다.
- 한국어 UI는 자체 호스팅 Pretendard를 쓰고, 아이콘은 이모지 글리프 대신 인라인 SVG를 쓴다.

실제 플레이 피드백으로 굳힌 계약(2026-10):

- **조작 방향**: 추격 카메라는 러너 뒤에서 +z를 바라보므로 화면 기준 오른쪽은 월드 −x다.
  화면 축 → 월드 축 변환은 `dino/player.js`에서 한 번만 수행하고, 키보드·드래그·게임패드·터치 패들이
  모두 그 결과를 공유한다. 입력 모듈에서 부호를 따로 뒤집지 않는다.
- **음악**: `dino-escape.js`의 프레임 루프가 매 프레임 `audio.tick()`을 호출해야 104 BPM 스케줄러가
  돈다. 바람은 저역 저이득 + 느린 LFO로 변조하고(지속적인 고역 노이즈 금지), kick·snare·bass·pad·
  펜타토닉 플럭 멜로디가 실제 음악을 만든다. 앰비언스는 '음악' 스위치가 아니라 '전체 소리'를 따른다.
- **태블릿**: 좌하단 92px 좌우 패들, 우하단 점프 108px·슬라이드 88px, HUD 버튼 48px, safe-area 여백,
  화면 탭 = 점프, 세로 화면 회전 안내, 전체화면 버튼. hover 전용 affordance를 두지 않는다.
- **성능**: 그림자 맵은 프레임당 한 번만 갱신하고(`shadowMap.autoUpdate = false`), REX CAM 인셋은
  30 Hz로 제한하며, 태블릿 DPR은 1.75가 상한, 프레임 시간이 예산을 넘으면 적응형으로 해상도를 낮춘다.
  HUD 레이아웃 측정은 매 프레임이 아니라 이벤트/저주기로 수행한다.

**난이도·경제 규칙(phase 16, 2026-10).** 호박(amber)은 점수가 아니라 *생존 연료*다.

- 거리(`run.gap`)는 초당 `0.6 + distance × 0.0003`(최대 1.8) m/s로 줄고, `0.7 m` 이하에서 잡힌다.
  거리 상한은 `maxGap 26`이라 아무리 잘 모아도 무한정 벌어지지 않는다.
- 호박 하나는 `+0.5 m`, 10연속마다 `+1.6 m`를 돌려준다. 손대지 않고 달리면 40~140초(평균 70초) 안에 잡히고,
  호박을 챙기며 달리면 5분(약 6.4 km)을 버틴다. 이 비율을 바꾸면 반드시 시뮬레이션으로 재검증한다.
  (`tests/test_space_explorer_phase16_dino_economy.py`가 두 경우를 모두 고정한다.)
- 장애물 간격은 미터가 아니라 **초**로 정한다: `1.8 − 0.45 × 난이도` 초에 속도를 곱해 배치하므로
  속도가 올라가도 반응 시간이 줄지 않는다. 같은 차선의 연속 장애물은 최소 `0.95초`, 세 차선을 동시에
  막는 배치는 금지, 전폭 갈비뼈는 앞뒤 `1.35초`를 혼자 쓴다. 갈비뼈는 200 m 이후, 간헐천은 90 m 이후에만 나온다.
- 피격은 `2.6 m`를 깎고 `1.35 s` 무적을 준다. 충돌 박스는 `hitboxGrace`/`lateralGrace`로
  아이 기준으로 관대하게 판정한다.
- 호박을 처음 먹을 때 거리 게이지가 `is-gain`으로 반짝이고, 그 순간 `호박 = 거리!` 토스트로 규칙을 한 번만 알려준다.
  안내 문구는 `hud.setTutorial`이 2.4초 안에 겹쳐 덮어쓰지 않도록 거절하므로, 위험 안내와 충돌하지 않는다.

## 3. 보존할 기술 경계

- 상태와 렌더링을 분리한다.
- resize, visibility, pointer/touch lifecycle은 cleanup 가능한 소유권을 가져야 한다.
- 터치 제스처는 브라우저 기본 동작과 충돌하지 않게 한다.
- pointer/touch 종료·취소에서 임시 상태를 정리한다.
- Space Explorer는 `games/`에 유지하며 Core Quiz/shared runtime으로 자동 승격하지 않는다.

## 4. 유지보수 예외

동결 중에도 최신 main/production에서 다음이 실제로 재현되면 해당 원인 하나를 독립 repair할 수 있다.

- 배포 entry가 열리지 않는 치명적 회귀
- 기존 사용 흐름이 완전히 막힘
- 데이터 손상
- 보안 또는 개인정보 노출

단순 page error, console error, failed request, 정적 자산 이상만으로 신규 feature 개발을 재개하지 않는다. 해당 신호가 위 치명적 문제를 직접 증명할 때만 수정 범위를 연다.

## 5. 재개 시

사용자가 재개를 명시하면 과거 checklist를 그대로 실행하지 않는다.

1. 최신 `origin/main`의 실제 entry와 module graph 확인
2. 브라우저 baseline 확인
3. 현재 code/test와 이 문서의 stable contract drift 확인
4. 첫 failure domain/제품 목표 하나만 선택
5. 직접 영향 검증 후 게시

## 6. 검증 참고

- 저장소 통합 검증: `bash ./verify.sh`
- 라우팅 계약: `tests/test_docs_routing_ssot.py`
- 현재 제품 방향: `tests/test_active_product_scope_policy.py`
- 문서 권위 분류: `tests/test_document_authority_classification.py`

이 문서는 실제 runtime 경계, 유지보수 예외 또는 Space Explorer의 active/frozen 상태가 바뀔 때만 수정한다.
