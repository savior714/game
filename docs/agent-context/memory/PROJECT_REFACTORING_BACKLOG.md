# Refactoring Backlog

> `/discuss`·에이전트 앵커용. 항목은 필요할 때만 추가합니다.

## Open
- (없음)

## Done
- Ocean Rescue `app.js` 모듈 분리 (첫 조각: 오디오·음성)
  - `app.js`의 오디오·음성 구현(옮기기 전 22–479줄, 약 458줄)을 `src/audio.js`(classic 모듈, `window.OceanRescue.Audio`)로 순수 이동했다. `esm/app.js`는 side-effect로 불러오고, legacy manifest에 `OceanRescue.Audio` 항목을 더했으며, `app.js`는 `window.OceanRescue.Audio` 별칭만 둔다.
  - 시험 쪽은 위치·개수 계약만 새 구조에 맞췄다(오디오 시험 경로, legacy 스크립트 21개, 대화 하네스의 `audio.js` 실행).
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,589 통과, 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험 21건 통과.
- Ocean Rescue `app.js` 모듈 분리 (2번째 조각: 미션 선택·발사)
  - `app.js`의 미션 선택·발사 함수 21개와 상태 5개, `selectMission`, `cancelLaunchRuntime`을 `src/mission-flow.js`(`window.OceanRescue.MissionFlow`)로 순수 이동했다. `app.js`는 별칭을 두고, `MissionFlow.init({...})`로 일시정지·여행 함수를 넘긴다.
  - 시험 쪽은 하네스의 스크립트 목록과 legacy 스크립트 개수(22개) 계약만 새 구조에 맞췄다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,589 통과, 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험.
- Ocean Rescue `app.js` 모듈 분리 (3번째 조각: 캔버스 그리기)
  - 그리기 함수 40개에 `drawRescueSiteBackground`, `youngWhaleTowingGeometry`를 더해 `src/drawing.js`(`window.OceanRescue.Drawing`)로 순수 이동했다. `app.js`는 별칭을 두고, `Drawing.init({...})`로 화면·조회 함수와 현재 구명 순서·지형 팔레트 getter를 넘긴다.
  - 시험 쪽은 하네스의 스크립트 목록과 legacy 스크립트 개수(23개) 계약, 해수 거북 구현 위치 단언만 새 구조에 맞췄다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`, 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험 21건.
- Ocean Rescue `app.js` 모듈 분리 (4번째 조각: 입장·부트)
  - 입장·놀이 시간·부트 함수 22개와 관련 상수·상태 15개를 `src/admission.js`(`window.OceanRescue.Admission`)로 순수 이동했다. `app.js`는 별칭을 두고, `Admission.init({ getApp })`으로 `App` 파사드를 넘긴다.
  - 시험 쪽은 하네스 16개의 스크립트 목록과 legacy 스크립트 개수(24개) 계약, 구현 위치 단언 2개만 새 구조에 맞췄다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`, 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험.
- Ocean Rescue `app.js` 모듈 분리 (5번째 조각: 해수 거북 상호작용)
  - 거북 상호작용 함수 24개와 거북 전용 상태 5개, `ropeById`·`ropeOrderIndexById`를 `src/sea-turtle-interaction.js`(`window.OceanRescue.SeaTurtleInteraction`)로 옮겼다. 거북 포인터 상태는 모듈이 소유하고, 공용부 5곳은 `isPointerTracked`·`releasePointer`·`shutdownPointer`·`clearRenderMarker`·`cancelForPause`를 부른다.
  - 시험 쪽은 하네스 9개의 스크립트 목록과 legacy 스크립트 개수(25개) 계약, 거북 구현 위치를 잠그는 단언만 새 구조에 맞췄다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`, 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험.
- Ocean Rescue `app.js` 모듈 분리 (6번째 조각: 게 상호작용)
  - 게 상호작용 함수 24개와 게 전용 상태 5개를 `src/crab-interaction.js`(`window.OceanRescue.CrabInteraction`)로 옮겼다. 게 포인터 상태는 모듈이 소유하고, 공용부는 `isPointerTracked`·`hasPointer`·`releasePointer`·`shutdownPointer`를 부른다.
  - 시험 쪽은 하네스 9개의 스크립트 목록과 legacy 스크립트 개수(26개) 계약만 새 구조에 맞췄다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`, 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험.
- Ocean Rescue `app.js` 모듈 분리 (7번째 조각: 해수 고래 상호작용)
  - 고래 상호작용 함수 21개와 고래 전용 상태 4개를 `src/young-whale-interaction.js`(`window.OceanRescue.YoungWhaleInteraction`)로 순수 이동했다(이동 전 본문과 비교해 의도한 host 치환만 있음). 고래 포인터 상태는 모듈이 소유하고, 공용 구명 포인터 핸들러 9곳은 `isPointerTracked`·`hasPointer`·`releasePointer`·`shutdownPointer`와 `handleYoungWhalePointerDown`·`routeYoungWhaleFeedback`·`updateYoungWhaleRootMarkers` 등 모듈 내보내기를 부른다.
  - 시험 쪽은 하네스 9개의 스크립트 목록과 legacy 스크립트 개수(27개) 계약, scaffold 매니페스트 계약을 새 구조에 맞췄다. 함께 거북·게 분리 이후 손상돼 있던 `wp32b`의 포인터 핸들러 위치 단언(옮긴 함수를 app.js에서 찾던 것)을 세 모듈 위치를 보도록 고쳤다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,589 통과; 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험 20건 + 브라우저 parity, 고래 브라우저 세션·네이티브 포인터 캡처 시험.
- Ocean Rescue `app.js` 모듈 분리 (8번째 조각: 미션 성공 연출)
  - 미션 성공 함수 25개와 전용 상태 6개를 `src/mission-success-presentation.js`(`window.OceanRescue.MissionSuccessPresentation`)로 순수 이동했다(이동 전 본문과 비교해 의도한 host 치환만 있음). 성공 시퀀스 상태는 모듈이 소유하고, 공용 구명 종료(`shutdownRescueInteractionState`)·일시정지 메뉴 취소·정적 컨트롤 바인딩·세 상호작용 모듈의 `startMissionSuccessPresentation` host는 app.js 별칭/host로 부른다.
  - 주의할 점: `advanceMissionSuccessStage`의 `narration-2` 분기가 없는 함수 `enterMissionSuccessCard`를 부른다 — 리셋 이후 존재하던 죽은 코드다(`scheduleMissionSuccessTimerById`를 부르는 곳이 없어 도달 불가). 순수 이동 원칙대로 고치지 않고 그대로 옮겼다.
  - 시험 쪽은 app.js를 부팅하는 하네스 16개의 스크립트 목록과 legacy 스크립트 개수(28개) 계약, scaffold 매니페스트 계약을 새 구조에 맞췄다. `bindStaticControls`가 새 모듈 함수를 항상 호출하므로 모듈을 로드하지 않는 하네스는 부팅 실패했다 — 7곳에 로드를 추가했다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,589 통과; 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험 + 브라우저 parity, 고래 브라우저 세션·네이티브 포인터 캡처, 거북 completion handoff 브라우저 시험.
- 거북·게·고래 분리 이후 남은 낡은 위치 단언 수리(브라우저 시험에서만 드러남)
  - `sea_turtle_completion_handoff` 3건, `wp33e3` 4건, `wp33e4` 2건, `wp33e_pointer_controller` 5건: 이미 상호작용 모듈로 옮긴 함수를 app.js에서 찾던 단언을 모듈 위치를 보도록 고쳤다. 레거시 레인 단언은 app.js + sea-turtle-interaction.js 결합 텍스트를 보는다.
  - 검증: 관련 정적 시험 전체 통과, `wp33e_pointer_controller`의 브라우저 1건은 corepack PATH를 붙여 통과.
