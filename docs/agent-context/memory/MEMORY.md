---
id: MEMORY
type: MEM
status: active
last_verified: 2026-12-21
---

# Memory

**Product SSOT:** `AGENTS.md` (제품 판단 절이 유일한 정본)

## Current direction

- 제품 목표는 초등 저학년 아이가 Galaxy Tab에서 자발적으로 매일 학습하고 실제 skill mastery를 높인 뒤 게임/현실 보상을 얻는 local-first 학습 게임 플랫폼이다.
- 성공 우선순위는 `자발적 진입 > 독립 사용 > 실제 학습 성취`다.
- Math curriculum skill → mastery → adaptive daily goal vertical slice는 **구현되어 동작 중**이다(`learning/math/{skills,evidence,mastery,adaptive-selector,daily-goal,placement,retention,choices}.js`).
- Core Quiz 4과목 reliability stabilization은 완료된 baseline이며 같은 결함이 재현될 때만 회귀로 다시 다룬다.
- Ocean Rescue는 active reward game이다. 학습 문제를 게임 안에 삽입하지 않고, 학습 goal 완료 후 free-time으로 접근한다.
- Space Explorer는 `PAUSED_REFERENCE_ONLY`다.

## Product boundaries

- 세부 skill mastery를 사용하고, 초기 알고리즘은 deterministic/explainable하게 시작한다.
- correctness, attempts/first-try, response time, practiced time 같은 raw learning evidence를 보존한다.
- adaptive selection은 약점 개선 + 숙달 skill spaced review + 성공 경험의 균형을 목표로 한다.
- 아이에게 mastery percentage를 노출하지 않고, 보호자에게 약점/성장을 자세히 보여준다.
- LLM은 콘텐츠 제작 보조까지만 허용한다. runtime 문제 생성·mastery·next-question 판단에는 사용하지 않는다.
- game layer는 gems/streak/collection/unlock/현실 보상까지 허용하지만 RPG식 level/stat/quest/meta progression은 비목표다.
- persistence는 local-first + export/import backup을 먼저 한다. child-facing 기능은 확인된 Supabase 로그인 session이 필수이며, session이 없거나 확인할 수 없으면 `learning/auth/auth-gate.js`가 fail-closed로 차단한다.
- 기준 기기는 Galaxy Tab S10급이며 landscape-first지만 portrait/split-screen/resize에서 핵심 흐름이 깨지지 않아야 한다.

## Verified baseline

- `shared/domain/progress-engine.js`에는 과목/level별 attempts, correct, totalTime, weakness tag와 최근 정답 흐름 기반 난이도 계산이 이미 존재한다. 새 mastery 작업은 이를 무조건 폐기하지 않고 현재 ownership과 migration boundary를 먼저 확인한다.
- `shared/domain/free-time-session.js`에는 독립적인 자유시간 세션 모델이 이미 존재한다. 학습→자유시간 integration에서 새 타이머 모델을 중복 만들지 않는다.
- Math, English, Korean, Science의 핵심 quiz journey reliability stabilization은 완료된 baseline이다. 그 계약 문서는 2026 리셋으로 삭제되어 git history에만 있고, 회귀 판단은 `tests/`의 회귀 시험이 소유한다.

## 이번 세션(2026-12-21)에 반영된 것

모든 변경은 `main`에 커밋·게시되었다(`origin/main`과 동일).

**수학 학습 고리**
- 증거 항목에 `given`, `givenText`, `answerText`, `timedOut`, `hintUsed`를 남긴다. 저장 봉투 `schemaVersion`은 1 그대로(배포된 옛 화면이 손상으로 보고 덮어쓰는 것을 막기 위해), 필드 세대는 `fieldsVersion: 2`로 표시한다.
- 숙달도는 시간 초과를 정답률·연속 정답에서 분리 집계한다(`timedOutAttempts`).
- 보기를 흔한 실수(받아올림 누락, 자리값, 연산 혼동)에서 만든다(`learning/math/choices.js`).
- 첫 실행 진단은 "시작 스킬 지점"만 정하고 숙달도는 건드리지 않는다(`placement.js`). 하루 목표는 기록이 전혀 없을 때만 그 지점부터 시작한다.
- 수와 연산 밖 스킬 `math.geometry.shape_recognition`(도형 알아보기)를 추가해 모델 일반성을 확인했다. 성취기준 코드는 확인 전이라 비워 두었다.
- 유지율 계산(`retention.js`)과 보호자 표시.

**영어**
- 영어 화면도 보상 HUD·상점·자유시간 스크립트를 싣고, 첫 시도에서만 `LearningReward.recordAnswer`로 기록한다(로켓은 아직 없음).
- 주간 시험에서 틀린 단어는 단계를 깎지 않고 `needsReview` 표시만 하고, 연습에서 우선 출제 후 소비한다. 동기화 병합도 이 표시를 보존한다.
- 주간 시험 결과를 봉투 형식으로 저장·동기화하고 보호자 화면에 최근 기록을 보여 준다.

**국어·과학**
- 주제 목록은 이제 데이터 파일이 소유한다. `ProgressEngine.loadStats`는 현재 목록에 없는 주제의 옛 기록도 보존한다.
- 국어 77문항(맞춤법·반대말·높임말 + 새 `reading` 주제), 과학 74문항(생물·지구·물리 + 새 `matter` 주제), 둘 다 레벨 0~3.
- 데이터 계약 시험: `tests/test_korean_data_contract.mjs`, `tests/test_science_data_contract.mjs`.

**보상·보호자·허브**
- 하루 놀이 시간 상한(`shared/domain/play-allowance.js`, 기본 30분, 보호자 15/30/60분), 실제 사용 시간만 차감, 입장 확인이 남은 시간을 표시·차단.
- 게임 진행 저장을 동기화·백업 대상에 넣고 Ocean Rescue 진행은 합집합 병합.
- 간식·커스텀 보상은 기본 상점에서 숨김.
- 보호자 PIN(선택형, SHA-256+salt, 5회 실패 시 1분 잠금, 복구 코드).
- 보호자 과목 요약(영어 단계, 국어·과학 주제 정답률)과 허브 공부/놀이 구역.

**공용 모듈**
- `shared/domain/question-schema.js`(1버전 배열 ↔ 2버전 객체 정규화), `shared/learning/reward-record.js`(보상 기록 공용화), `shared/domain/question-pool.js`(빈 난이도 단계 대체), `shared/ui/read-aloud.js`(문제 본문만 읽기).

## Known red / 남은 것

**빠른 시험 (`uv run pytest tests`): 1 실패, 1,589 통과**
- `test_ocean_rescue_atlas_pipeline.py::TestDeterminism::test_tracked_output_matches_clean_rebuild` — 추적 중인 `atlas-manifest.json`·`effects-ui-0.png`가 깨끗한 재빌드와 다르다. 이 머신에서는 재빌드끼리 일치하므로 추적본이 오래되었거나 다른 환경 산출물이다. 재생성은 미술 승인 절차가 걸린 정본 자산 변경이라 하지 않았다.

**브라우저 시험 (약 7건 남음, 전체 재실행 기준 19 → 이후 수정분 제외)**
- `test_ocean_rescue_wp31c_typed_core_state_travel.py::test_browser_state_travel_flow` — 포인터 드래그 뒤 거북이 발견 스캔이 가능 상태가 되지 않는다.
- `test_ocean_rescue_wp32b_pointer_renderer_boundary.py::test_pointer_boundary_browser_flow`
- `test_ocean_rescue_wp20_shadow_bundle.py` 3건, `test_ocean_rescue_wp21_production_bundle_cutover.py::test_metadata_membership_matches_legacy_manifest`
- `test_ocean_rescue_travel_obstacle_browser_acceptance.py::test_travel_obstacle_lane_twice[webgl]` (흔들림 가능)
- `test_ocean_rescue_young_whale_browser_session.py`는 한 번 통과·한 번 외부 요청 실패로 흔들린다.

**결정은 했지만 구현하지 않은 것**
- 28 성장 피드백 공용 부품: 소비자가 수학 로켓·영어 캐릭터 둘뿐이라 지금 만들면 쓰지 않는 추상화가 된다고 판단해 보류.
- Ocean Rescue·AstroVoxel의 입장 상한: Ocean Rescue는 이제 번들 안 허용량 모듈로 하루 상한을 차감·차단한다(공용 모듈과 계약 시험으로 대조). AstroVoxel은 허브 입장 목록에도 없고 빌드에 입장 로직이 없어 아직 적용되지 않는다.
- 주간 단어 등록 감사 기록: Supabase 쪽 백엔드 작업.
- 콘텐츠: 교육과정 전체 단원으로 계속 확장 중.

## Next execution boundary

1. `wp31c` travel 흐름: 드래그 뒤 travel 상태(포인터·lane·collision)를 찍어 발견 스캔이 막히는 원인을 찾는다.
2. `wp32b` 포인터 흐름, `wp20`·`wp21` 메타데이터 묶음.
3. Ocean 미술 자산: 미술 승인 후 `just build-ocean-rescue-atlases`로 재생성할지 결정.
4. AstroVoxel 입장 상한 연결(허브 입장 목록 등록 + 빌드에 공용 입장 포함).
5. 콘텐츠 확장: 레벨 4~6 및 다음 교육과정 단원.

## Environment notes

- Ocean 시험은 `corepack`이 PATH에 있어야 한다. 이 머신에서는 전역 설치가 막히므로(도구 보호 규칙), 이미 있는 node@24의 corepack을 PATH 끝에 붙여 실행한다:
  `PATH="$PATH:/opt/homebrew/Cellar/node@24/24.19.0/bin" uv run pytest -m browser <files> -o "addopts=-q --timeout=300 --timeout-method=signal"`
- `games/astro-voxel-math/source/vite.config.ts`의 `outDir`은 `source/`의 부모다. `emptyOutDir`를 켜면 소스가 지워진다(한 번 발생해 git으로 복구했음). 반드시 꺼 둔다.
- 첫 실행 진단 모달 때문에 수학 화면을 여는 시험은 `aiden_math_placement_v1`(`skipped: true`) 시드를 넣어야 한다.
- 자정 근처에는 `test_reward_ledger_integration.py`의 자유시간 경계 시험이 흔들릴 수 있다(시간 의존).

## Verify

```bash
just test   # uv run pytest tests (browser·live 제외, 30s timeout)
node --test tests/test_math_*.mjs tests/test_english_*.mjs tests/test_reward_record.mjs tests/test_play_allowance.mjs
```
