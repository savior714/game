---
id: MEMORY
type: MEM
status: active
last_verified: 2026-12-26
---

# Memory

**Product SSOT:** `AGENTS.md` (제품 판단 절이 유일한 정본)

## Current state

- 제품 방향과 경계는 `AGENTS.md` 제품 판단 절이 소유한다.
- Math curriculum skill → mastery → adaptive daily goal vertical slice는 **구현되어 동작 중**이다(`learning/math/{skills,evidence,mastery,adaptive-selector,daily-goal,placement,retention,choices}.js`).
- child-facing 기능은 확인된 Supabase 로그인 session이 필수이며, session이 없거나 확인할 수 없으면 `learning/auth/auth-gate.js`가 fail-closed로 차단한다.
- 종이접기 자유 놀이(`games/origami/index.html`)는 로그인 gate를 유지하되 학습 적격·5분 제한 없이 컵·비행기·배·학 4개 도안(총 42단계)을 제공한다. 놀이 시간 하루 상한(`shared/domain/play-allowance.js`)을 다른 보상 게임과 동일하게 적용하고, 진행 키 `aidengame.origami.progression`은 SyncEngine과 LocalBackup의 게임 진행 목록에 등록되어 있다. 보호자 화면에는 `games/origami/guardian-summary.js` 요약 카드가 마운트되고 `cloud-sync-complete` 때 갱신된다. 이어 접기는 도안 1건만 저장하는 단일 `resume`을 의도적으로 유지한다(다른 도안을 열면 이전 이어 접기가 덮어써진다). 렌더·동작 결함의 진단·교정·검증 내역은 `docs/troubleshooting.md` 장부가 소유한다. 접기 애니메이션의 계약(중간 자세 플랩 가시성 ≥20%, 단계 경계 카메라 연속, 동작 줄이기에서도 접기 과정 유지)은 `games/origami/test_fold_motion.mjs`가 소유한다.
- pstack(백노프로프 미러, MIT)에서는 스킬을 들이지 않는다. 요지 — 변경의 안전 사실 하나를 실행으로 증명, 반복 교정은 최고 수준에서 차단, 측정 수치·컨텍스트·전제 원칙 — 만 이 저장소 AGENTS.md 실행 규칙 11~15에 문구로 흡수했다. 2026-12-27 결정: 전역 설정(emr 저장소)에는 남기지 않는다.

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

**빠른 시험 (`uv run pytest tests`): 1,592 통과, 0 실패** (2026-12-21 기준, browser·live 제외)

**브라우저 시험**
- 이전에 남아 있던 wp31c·wp32b·wp20·wp21·travel obstacle·young whale 시험은 수정 뒤 통과한다.
- 전체 브라우저 묶음(624건) 재실행 완료: 유일한 실패였던 보호자 수학 지도 4건은 나눗셈 묶음 추가 뒤 해당 파일 8건 모두 통과.

**결정은 했지만 구현하지 않은 것**
- 28 성장 피드백 공용 부품: 소비자가 수학 로켓·영어 캐릭터 둘뿐이라 지금 만들면 쓰지 않는 추상화가 된다고 판단해 보류.
- 주간 단어 등록 감사 기록: Supabase 쪽 백엔드 작업.
- 콘텐츠: 교육과정 전체 단원으로 계속 확장 중.

## 이번 세션(2026-12-26)에 반영된 것

종이접기 페이지 개선 계획안(`main` @ `bb16ee7` 기준)의 Phase A·B·D를 실행했다.

- 허브 카드 문구를 실제 4도안(컵·비행기·배·학)에 맞게 고치고, 계약 테스트로 문구-도안 일치를 고정했다.
- 종이접기에 놀이 시간 하루 상한을 적용했다(Gate A = 적용). 시간 종료 시 진행 중 단계를 저장한 채 차단 오버레이를 띄우고 RAF·타이머·음성을 정지한다.
- 작업대 전역 키보드가 포커스된 버튼과 겹쳐 1회 입력으로 2단계가 접히던 충돌을 막았다(인터랙티브 요소 위에서는 Enter/Space/화살표를 버튼에 양보).
- 캔버스 우클릭 3D 엿보기에서 브라우저 컨텍스트 메뉴가 뜨던 것을 차단하고, 포인터 캡처 상실·창 이탈 시 엿보기 상태가 고착되지 않게 했다.
- 보호자 화면에 종이접기 요약 카드를 마운트했다(데이터 없을 때 자동 숨김, `cloud-sync-complete`·백업 복원 후 재렌더).
- 필수 모듈 로드 실패 시 폴백 화면, 저장 실패·JSON 파손 시 비차단 안내(파손 시 `_updated_at: 0`으로 클라우드를 덮어쓰지 않음), 3개 화면 전체 전체화면 버튼, 화면 전환 포커스·단계 스크린리더 안내·TTS 정리를 넣었다.
- 종이접기의 `sync-stats-updated` 리스너는 발행자가 없는 죽은 리스너였다. 실제 동기화 완료 이벤트인 `cloud-sync-complete`도 함께 수신하도록 고쳤다.
- 브라우저 E2E 사각지대를 채웠다: 비-reduced-motion 애니메이션, 동기화 수신, 갤러리 동일 도안·다른 색종이 누적, 보호자 화면, 키보드·우클릭·태블릿 가로 회귀.
- Phase E1: `origami.js`(1,275줄)에서 `origami-input.js`(포인터·키보드·엿보기·턴테이블, 236줄)와 `origami-storage.js`(저장·동기화·저장 실패 안내·놀이 시간 상한, 166줄)를 떼어 냈다. 컨트롤러는 3화면 전환·렌더·연출·버튼·전체화면·시험 표면만 소유한다.
- Phase E2: 오프라인 캐시 서비스 워커(`games/origami/origami-sw.js`)를 추가했다. 페이지 쉘·게이트·상한 모듈·supabase CDN을 캐싱해 이미 로그인한 기기는 네트워크 없이도 플레이하고, 처음 오는 기기는 기존대로 fail-closed로 막힌다(게이트 계약 변경 없음). E2E로 오프라인 새로고침을 검증한다.
- Phase E3(문구 테이블화/i18n)은 다국어 요구가 생기기 전이라 보류한다. 지금 문자열을 뽑으면 쓰는 쪽이 없어 추상화만 남는다.

## 다음 실행 경계

1. 종이접기 브라우저 시험: Playwright 캐시 Chromium으로 `uv run pytest tests/test_origami_e2e.py`가 통과한다(이전 기록의 "Chromium 없음 BLOCKED"는 낡은 정보다).
2. 콘텐츠 확장: 다음 교육과정 단원과 새 주제(수학 스킬 추가, 국어·과학 상위 주제).
3. 전체 브라우저 시험 재실행으로 흔들리는 시험 포함 잔여 확인.

Ocean Rescue 시험 격리는 2026-12-23에 끝났다(다시 하지 않는다): 각 모듈이 `--outDir`·`--emptyOutDir`로 자기 임시 `dist`에 빌드하고(`tmp_path_factory` 모듈 픽스처), `wp20` 브라우저 시험은 `/src`·`/dist` URL을 유지하는 임시 서빙 루트를 쓴다. `render_packaging`만 세션 공유 `ocean_production_bundle`을 읽는다.

## Environment notes

- Ocean 시험은 `corepack`이 PATH에 있어야 한다. 이 머신에서는 전역 설치가 막히므로(도구 보호 규칙), 이미 있는 node@24의 corepack을 PATH 끝에 붙여 실행한다:
  `PATH="$PATH:/opt/homebrew/Cellar/node@24/24.19.0/bin" uv run pytest -m browser <files> -o "addopts=-q --timeout=300 --timeout-method=signal"`
- `cairocffi`는 설치된 Homebrew cairo(`/opt/homebrew/lib`, 1.18.6)를 스스로 찾지 못한다. 렌더링 시험은 `DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib`를 붙여 실행한다.
- `games/astro-voxel-math/source/vite.config.ts`의 `outDir`은 `source/`의 부모다. `emptyOutDir`를 켜면 소스가 지워진다(한 번 발생해 git으로 복구했음). 반드시 꺼 둔다.
- 첫 실행 진단 모달 때문에 수학 화면을 여는 시험은 `aiden_math_placement_v1`(`skipped: true`) 시드를 넣어야 한다.
- 자정 근처에는 `test_reward_ledger_integration.py`의 자유시간 경계 시험이 흔들릴 수 있다(시간 의존).

## Verify

```bash
just test   # uv run pytest tests (browser·live 제외, 30s timeout)
node --test tests/test_math_*.mjs tests/test_english_*.mjs tests/test_reward_record.mjs tests/test_play_allowance.mjs
```
