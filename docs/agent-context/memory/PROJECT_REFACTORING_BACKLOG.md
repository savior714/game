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
- Ocean Rescue `app.js` 모듈 분리 (9번째 조각: 일시정지·재개 + 일시중지 가능 타이머 등록부)
  - 일시정지 수명주기 함수 12개, 타이머 등록부 함수 7개, 일시정지 상태 5개, 등록부 상태 3개를 `src/pause-controller.js`(`window.OceanRescue.PauseController`)로 순수 이동했다(이동 전 본문과 비교해 의도한 host 치환 26곳만 있음). 일시정지 상태와 타이머 등록부는 모듈이 소유하고, `app.js`는 `syncPauseButton`·`scheduleWithRegistry`·`unregisterPauseableTimer`·`cancelPauseableTimer` 별칭을 두며 App 파사드는 `PauseController.*`로 위임한다. `PauseController.init({...})`로 16개 host 키(거북·게·고래 포인터 종료, 미션 성공 취소, 발사·구명·여행 런타임 종료 등)를 넘긴다.
  - 여행 런타임 함수 4개(`startTravelResume`·`pauseTravelRuntime`·`resumeTravelRuntime`·`stopTravelRuntime`)는 여행 런타임 조각에 속하므로 app.js에 남기고, 일시정지 모듈은 `host.pauseTravelRuntime` 등으로 부른다. `abandonRescueFromSceneFailure`의 레거시 폴백 호출은 `App.exitPauseToMenu()` 경유로 바꿨다.
  - 주의할 점: `onPauseButtonClick`·`onPauseResumeClick`·`onPauseMenuClick` 래퍼 3개는 호출자가 없다(`bindStaticControls`가 버튼을 `App.enterPause` 등에 직접 배선) — 리셋 이후 존재하던 죽은 코드를 순수 이동 원칙대로 그대로 옮겼다.
  - 첫 이동에서 브라우저 시험에서만 잡힌 회귀가 있었다: `cancelPausePointerInteractions`의 `App.cancelSeaTurtlePointerForPause` 검사는 죽은 코드가 아니다 — 타입 컨트롤러(`sea-turtle-lifecycle`)가 설치 시 App 객체에 메서드를 제자리로 더하고(`Object.assign(host, …)`), `pause-timer-resume` 컨트롤러가 레거시 `cancelPausePointerInteractions` 참조를 보존해 자체 enterPause/exitPauseToMenu에서 부른다. 첫 host 치환(`host.cancelSeaTurtlePointerForPause`)은 정적 키라서 dev 페이지(컨트롤러 설치)에서 일시정지 시 네이티브 포인터 캡처가 풀리지 않았다(`wp33e3` 브라우저 시험이 적발, HEAD 비교로 확인). `host.getApp()`이 호출 시점에 live App을 확인하도록 고쳤다. 상호작용 모듈이 host 계약으로 부르는 `syncPauseButton`도 `App.isPauseActive`(컨트롤러 상태)를 `host.getApp()` 경유로 확인하게 했다. `enterPause`·`exitPauseToMenu`·`completeResume`는 dev 페이지에서 컨트롤러 버전이 대체하므로 실행되지 않고, 레거시 페이지에서는 로컬/host 참조가 `App.X`와 같은 함수라 그대로 두었다.
  - 시험 쪽은 app.js를 부팅하는 하네스 16개의 스크립트 목록과 legacy 스크립트 개수(29개) 계약, scaffold 매니페스트 계약을 새 구조에 맞췄다. `wp33b`의 호출 표시 3개(pause/resume/cancel-launch)와 `wp33e_lifecycle`·`wp33e3`의 위임 단언(cancel-for-pause를 live App 경유로 확인), `crab_authored_scene`의 `CrabScene.pause`·`CrabScene.resume` 단언을 pause 모듈 위치를 보도록 옮겼다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,588 통과; 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험 + 브라우저 parity, `wp33d` 일시정지·재개 브라우저 6건, 일시정지 수명주기 하네스 8건, 브라우저 증거 배치 93건(일시정지 메뉴·거북 포인터 캡처·고래 세션 등 8개 파일).
- Ocean Rescue `app.js` 모듈 분리 (10번째 조각: 여행 런타임)
  - 여행 진행 UI(7개)·런타임 루프(2개)·라이프사이클(4개)·포인터 제스처(9개)·크롬(3개)·지형 런타임(1개) 등 함수 26개와 상태 13개를 `src/travel-runtime.js`(`window.OceanRescue.TravelRuntime`)로 순수 이동했다(이동 전 본문과 비교해 의도한 host 치환 4곳만 있음: `App.isPauseActive` 2곳, `App.handoffTravelArrival` 1곳은 `host.getApp()` 경유 호출 시점 확인, `resolveVisibleInputCanvas` 1곳은 host 키). `app.js`는 별칭 9개를 두고 `TravelRuntime.init({ getApp, resolveVisibleInputCanvas })`로 붙인다.
  - 구명 핸드오프 브리지(`handoffTravelArrival`·`tryBeginRescueArrival`·`beginRescueArrival`)와 공유 캔버스 헬퍼(`resolveVisibleInputCanvas`·`resolvePaintCanvas`·`resolvePaintContext`·`presentPaintFrame`)는 구명 런타임 조각에 속하므로 app.js에 남겼다. `beginRescueArrival`의 `App.stopTravelRuntime()`·`hideTravelChrome()` 호출은 파사드/별칭 경유로 이동 전과 동일하게 동작한다.
  - 주의할 점: app.js의 `var TravelScene = …` 캡처는 이동 후 쓰는 곳이 없다(호출자가 모두 이동된 함수) — 매니페스트 선언과 일관되게 남기고 죽은 코드로 기록한다. 여행 루프 주석의 `App.handoffTravelArrival()` 문구는 원문대로 두었다(코드 줄만 치환).
  - 시험 쪽은 app.js를 부팅하는 하네스 16개의 스크립트 목록과 legacy 스크립트 개수(30개) 계약, scaffold 매니페스트 계약을 새 구조에 맞췄다. `render_runtime`·`travel_authored_scene`·`travel_progress_hud`·`wp32b`·`rescue_site_dialogue`·`authored_sea_turtle_scene`의 정적 단언(TravelScene 수명주기, startTravelRuntime 본문, 진행 HUD 함수·본문·진단 속성, 여행 포인터 오케스트레이션 마커와 메서드 순서, 도착 핸드오프 브리지, 레거시 브리지 폴백)을 travel-runtime 모듈 위치를 보도록 옮겼다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,588 통과; 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패, `authored_sea_turtle_scene` 위치 단언 1건은 travel-runtime 모듈을 보도록 고쳐 25건 통과), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험, `wp33d` 일시정지·재개 브라우저 6건, 브라우저 증거 배치(여행 장애물·진행 HUD·baseline·고래 세션·일시정지 메뉴 등).
- Ocean Rescue `app.js` 모듈 분리 (11번째 조각: 구명 사이트 런타임)
  - 사이트 전환·튜토리얼·구명 포인터 라우팅 함수 31개와 상태 3개(`siteTransitionTimerId`·`tutorialTimerId`·`seaTurtleInputBound`)를 `src/rescue-runtime.js`(`window.OceanRescue.RescueRuntime`)로 순수 이동했다(이동 전 본문과 비교해 의도한 host 치환 61건만 있음: 컨트롤러가 설치하는 `App.*` 호출 26건은 `host.getApp()` 경유 호출 시점 확인, `activeRescueSequence` 읽기·쓰기 26건은 `host.getActiveRescueSequence()`/`host.setActiveRescueSequence()`, 나머지 9건은 `resolveRescueElements`·`hideRescueSpeech`·`presentPaintFrame`·`getTerrainPalettes`·`resolveVisibleInputCanvas` host 키). 상호작용 모듈·Drawing·MissionFlow·PauseController 등록부는 네임스페이스 직접 캡처로 별칭 30개를 같은 이름으로 유지했다.
  - 구명 핸드오프 브리지(`handoffTravelArrival`·`tryBeginRescueArrival`·`beginRescueArrival`)와 구명 UI 헬퍼(`resolveRescueElements`·`resolveRescueSpeechElements`·`showRescueSpeech`·`hideRescueSpeech`), 공유 캔버스 헬퍼, `activeRescueSequence`·`rescueSequenceCounter`·`rescueInputBound`·`terrainPalettes`는 app.js에 남겼다. `app.js`는 별칭 11개(파사드·host 계약이 같은 이름을 계속 사용)와 `RescueRuntime.init({ getApp, getActiveRescueSequence, setActiveRescueSequence, resolveRescueElements, hideRescueSpeech, presentPaintFrame, getTerrainPalettes, resolveVisibleInputCanvas })`로 붙인다. `app.js`는 1,822줄에서 1,015줄로 줄었다.
  - 주의할 점: `wp33c`의 `App.cancelRescueSiteRuntime();` 단언은 pause 조각에서 `exitPauseToMenu`가 pause-controller.js로 옮겨지면서 stale됐고(`-k "not browser"`가 마커와 이름이 같은 항목을 제외시켜 한 번도 발견되지 않음), 이번 조각에서 `host.cancelRescueSiteRuntime()`(pause-controller.js)를 보도록 고쳤다. `wp33d`의 `App.isPauseActive()` 단언도 travel/rescue 런타임이 `host.getApp().isPauseActive()`를 확인하는 계약으로 옮겼다.
  - 시험 쪽은 app.js를 부팅하는 하네스 16개의 스크립트 목록과 legacy 스크립트 개수(31개) 계약, scaffold 매니페스트 계약을 새 구조에 맞췄다. `render_runtime`·`wp32b`·`wp33e_lifecycle`·`wp33e2`·`wp33e3`·`wp33e_pointer_controller`·`authored_sea_turtle_scene`의 정적 단언(구명 포인터 소유권·캡처·위임·리스너 등록·미션 라우터·진단)을 rescue-runtime 모듈 위치를 보도록 옮겼다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,589 통과; 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험 + 브라우저 parity, `wp33d` 일시정지·재개 6건, 하네스·정적 계약 배치, 브라우저 증거 배치(구명 입력 복구·거북 포인터 캡처·세션·authored scene·baseline·고래 세션·일시정지 메뉴 등).
- Ocean Rescue `app.js` 모듈 분리 (12번째 조각: 프로필 선택)
  - 크루 프로필 상수(`CREW_PROFILE_COPY`)와 함수 6개(`crewProfileCopy`·`buildCrewPortrait`·`buildCrewCard`·`renderProfileChoice`·`selectProfileAnimal`·`confirmProfileSelection`)를 `src/profile-choice.js`(`window.OceanRescue.ProfileChoice`)로 순수 이동했다 — 치환 0건(이동 전 본문과 차이 0줄 확인). `renderMissionSelect`는 MissionFlow 네임스페이스 직접 캡처라 host 키가 필요 없고, `app.js`는 `renderProfileChoice` 별칭 1개(부트 호출)만 둔다. 파사드에는 원래 노출하지 않던 함수들(부트 로컬 호출 전용)이라 파사드 변경도 없다.
  - `profile-mission-selection` 타입 컨트롤러는 같은 흐름 전체를 재현해 dev 페이지에서 App에 설치하므로, 이 이동은 레거시 페이지의 부트 경로에만 영향을 준다(동작 동일). `app.js`는 1,015줄에서 828줄로 줄었다.
  - 시험 쪽은 app.js를 부팅하는 하네스 16개의 스크립트 목록과 legacy 스크립트 개수(32개) 계약, scaffold 매니페스트 계약을 새 구조에 맞췄다. `crew_selection_presentation`의 렌더러 계약 단언(레거시 렌더러 파일)을 profile-choice 모듈을 보도록 옮겼다.
  - 검증: `just lint`, `typecheck-ocean-rescue`, `just test`(1,589 통과; 커밋 전 `ai_handoff` 11건은 깨끗한 작업 트리 요구로 실패), 제품 산출물 재빌드와 drift 확인, `wp21` 산출물 시험 + `wp30`/`wp31c`/`wp32a` 개수 계약, 하네스·scaffold·프로필 배치 221건, 브라우저 증거 12건(wp02 baseline 레거시 산출물 경로·wp33a dev 페이지 컨트롤러 경로·고래 세션·일시정지 메뉴).
