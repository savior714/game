# AidenGame 문서 권위와 상태

이 색인은 현재 개발 방향을 결정하는 문서와 참고·legacy 문서를 구분한다. 문서의 수정 시각, 분량, `ACTIVE`/WP 같은 내부 문자열이 권위를 결정하지 않는다.

2026 리셋(커밋 `203ec36`)에서 `docs/specs/` 트리와 `PROJECT_RULES.md`가 삭제되었다. 과거 spec의 원문은 git history에만 있고, 회귀 계약은 `tests/`가 소유한다.

## 1. 권위 범위

- 실행 환경이 지정한 workspace, branch/ref, 권한, 도구 제약은 저장소 기본값보다 우선한다.
- 사용자의 현재 요청은 원하는 결과와 범위를 정한다.
- 저장소 실행 경계와 제품 방향(목표·우선순위·active/paused/frozen)은 모두 [`AGENTS.md`](../AGENTS.md)가 소유한다. AGENTS.md가 유일한 정본 문서다.
- 현재 workspace의 코드·테스트·설정은 구현 증거이며, 활성 계약과 다르면 자동으로 의도를 덮어쓰지 않고 drift를 조사한다.

과거 plan, evidence, 완료 보고, WP 번호, runbook의 `ACTIVE` 문구는 현재 제품 우선순위를 정하지 않는다.

## 2. 현재 권위 문서

| 문서 | 역할 | 갱신 조건 |
|---|---|---|
| [`AGENTS.md`](../AGENTS.md) | 유일한 정본: 제품 판단(방향·우선순위·금지어)과 저장소 실행 규칙 | 제품 방향이나 실행 규칙이 실제로 변경될 때 |
| [`MEMORY.md`](agent-context/memory/MEMORY.md) | 새 세션 handoff와 바로 다음 실행 경계 | 현재 방향/다음 실행 경계가 바뀔 때 |
| [`README.md`](../README.md) | 저장소 진입점과 제품 요약 | 사용자·개발자 진입 정보가 변경될 때 |

범위가 지정되지 않은 "다음 작업"은 `AGENTS.md` 제품 판단 절의 첫 개발 우선순위(수학 세부 기술 숙달 + 적응형 하루 학습 흐름)에서 시작한다.

## 3. 완료된 계약의 위치

2026-08의 Core Quiz reliability 안정화 문서는 리셋으로 삭제되어 git history에만 있다. 동일 신뢰성 결함의 회귀 판단은 `tests/`의 회귀 시험이 소유한다.

## 4. Ocean Rescue 문서 참고

Ocean Rescue의 제품 지위와 현재 우선순위는 [`AGENTS.md`](../AGENTS.md)의 제품 판단 절이 소유한다. 제품 PRD와 rendering·architecture spec은 리셋에서 삭제되었으므로, 게임 내부 동작 판단은 현재 코드·시험과 아래 남아 있는 참고 문서로 한다.

| 문서 | 역할 | 분류 |
|---|---|---|
| [`PLAN_ocean_rescue_vite_esm_typescript_migration.md`](plans/PLAN_ocean_rescue_vite_esm_typescript_migration.md) | 현재 Vite/ESM/TypeScript/rollback 구조의 기술 참고 | `STABLE_TECHNICAL_REFERENCE_NOT_CURRENT_PRIORITY` |
| [`PLAN_A_TRACK_RUNTIME_EXECUTION_RUNBOOK.md`](plans/PLAN_A_TRACK_RUNTIME_EXECUTION_RUNBOOK.md), [`TRACK_B runbooks`](plans/AIDENGAME_OCEAN_RESCUE_TRACK_B_EXECUTION_RUNBOOK.md) | A/B track 실행 범위 참고 | `RUNBOOK_SCOPE_ONLY` |
| [`docs/evidence/ocean-rescue/`](evidence/ocean-rescue/) | migration phase별 시점 증거 | `EVIDENCE_NOT_AUTHORITY` |

`IMPLEMENTATION_READY`, `CANONICAL`, `ACTIVE` 같은 문서 내부 성숙도/작업 문자열은 현재 priority를 덮어쓰지 않는다. runbook은 사용자가 해당 트랙을 명시적으로 요청한 경우에만 실행 범위 참고로 사용한다.

## 5. Paused reference

| 문서 | 상태 | 재개 조건 |
|---|---|---|
| [`SPACE_EXPLORER_PLAN.md`](SPACE_EXPLORER_PLAN.md) | `PAUSED_REFERENCE_ONLY` | [`AGENTS.md`](../AGENTS.md) 제품 판단 절에서 재개가 결정될 때 |

Space Explorer의 존재나 과거 plan만으로 신규 기능을 시작하지 않는다.

## 6. 안정·legacy 기술 참고

| 문서 | 상태 | 역할 |
|---|---|---|
| [`TS_ADVANCED_PATTERNS.md`](TS_ADVANCED_PATTERNS.md) | `STABLE_REFERENCE_NOT_CURRENT_PRIORITY` | TypeScript 패턴 참고 |
| [`TS_TYPE_VALIDATION.md`](TS_TYPE_VALIDATION.md) | `STABLE_REFERENCE_NOT_CURRENT_PRIORITY` | TypeScript 타입 검증 참고 |

## 7. 문서 디렉터리

- `docs/plans/`: 명시적 runbook 또는 안정 기술 참고; 제품 priority authority가 아님. `docs/plans/archive/`는 종료된 plan 보관소
- `docs/evidence/`: 특정 시점의 증거; 현재 상태 권위가 아님
- `docs/discussions/`: 설계 논의 기록
- `docs/reference/`: 이미지 등 정적 참고
- `docs/agent-context/memory/`: 세션 handoff와 refactor backlog

문서와 현재 코드가 불일치하면 최신 코드·테스트·설정을 확인하고, 제품 계약 변경인지 문서 drift인지 구분한다.

## 8. 계획과 상태 기록 규칙

- 제품의 큰 방향과 dependency sequence는 `AGENTS.md`의 제품 판단 절만 소유한다. 다른 문서는 같은 내용을 요약하지 않고 참조만 한다.
- atomic 다음 작업, 진행률, 완료 이력은 정본 문서에 누적하지 않는다.
- 상태 전용 plan/evidence 파일을 새로 만들지 않는다.
- runbook은 해당 범위가 명시적으로 선택된 경우만 읽는다.
- 테스트에서 `다음 WP`, `현재 WP`, `WP COMPLETE` 같은 일정 상태를 검증하지 않는다.
- 완료 근거는 현재 할당된 workspace/ref의 코드, focused test, 브라우저 증거, build/artifact 계약이다 (별도 지정이 없으면 최신 main).

## 9. 문서 변경 검증

문서를 변경할 때 다음을 확인한다.

1. 링크 대상이 실제로 존재하는가
2. 적힌 명령이 실제 스크립트/Justfile에 존재하는가
3. `AGENTS.md`의 제품 판단과 충돌하지 않는가
4. Ocean Rescue를 product-level frozen feature처럼 표현하지 않는가
5. Space Explorer를 명시적 결정 없이 active로 승격하지 않았는가
6. 과거 runbook/WP/internal maturity label을 현재 실행 우선순위로 오인하지 않았는가
7. 제품 테스트에 일정 상태 assertion을 추가하지 않았는가

관련 focused 검증:

```bash
uv run pytest -q tests/test_readme_identity.py
uv run pytest -q tests/test_verification_pipeline_guardrails.py
uv run pytest -q tests/test_git_workflow_guardrails.py
uv run pytest -q tests/test_auth_gate_contract.py
```

## 10. 새 문서 작성 판단

새 문서는 다음 조건을 모두 만족할 때만 추가한다.

- 기존 authority 문서에 넣으면 역할이 섞인다.
- 현재 실행이나 제품 판단에 반복적으로 필요한 안정적인 계약이다.
- 코드·테스트만으로 설명하기 어려운 관계가 있다.
- 갱신 책임과 검증 방법이 명확하다.

`AGENTS.md`의 제품 판단과 같은 내용을 다른 문서에 복제하기 위한 새 문서는 만들지 않는다.

문장 단위에서도 같은 기준을 지킨다. 지침에 새 문장은 그 문장 때문에 실제로 잘못된 일이 있을 때만 넣고, 옛 문장은 틀렸거나 없어진 기능을 말하거나 다른 곳에 같은 내용이 있을 때만 뺀다. 넣는 일과 빼는 일은 따로 정하고, 하나를 넣으려고 다른 것을 빼지 않는다.
