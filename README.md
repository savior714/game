# 🎮 어린이 학습 게임 놀이터 (AidenGame)

AidenGame은 초등 저학년 어린이가 스스로 반복해서 사용하면서 실제 학습 숙련도를 높이고, 학습 완료 후 게임과 현실 보상을 얻는 개인용 학습 게임 플랫폼입니다.

**제품 방향 SSOT:** [`AGENTS.md`](AGENTS.md) — 제품 판단 절이 방향·우선순위를 소유합니다

## 🧭 현재 엔트리/라우팅

- 메인 허브: `index.html`
- 우주 탐험 페이지: `games/space-explorer/index.html`
- 우주 탐험 모듈 엔트리: `games/space-explorer/main.js`
- 전기 발전 실험실: `games/electricity/index.html`
- 전기 발전 실험실 3D 월드: `games/electricity/world.js`
- 전기 발전 실험실 물리 엔진: `games/electricity/electricity-physics.js`
- 자석 실험실: `games/magnet/index.html`
- 자석 실험실 물리 엔진: `games/magnet/magnet-physics.js`
- 과목별 학습: `learning/{math,english,korean,science}/index.html`
- 보호자 관리: `learning/reward/guardian/index.html`
- Ocean Rescue source/package: `games/ocean-rescue/source/`
- Ocean Rescue production artifact: `games/ocean-rescue/index.html`
- 종이접기 자유 놀이: `games/origami/index.html`
- 배포 라우팅 설정: `vercel.json`
- 로그인 gate: `learning/auth/auth-gate.js`
- 검증 진입점: 루트 `verify.sh`

### 운영 / 실험 / 레거시 경로 구분표

| 구분 | 경로 | 상태 | 용도 |
|---|---|---|---|
| 메인 허브 | `index.html` | 운영중 | 학습·보상·게임 진입점 |
| Core Quiz 4과목 | `learning/{math,english,korean,science}/index.html` | 운영중 | adaptive learning의 학습 surface |
| Guardian / Reward | `learning/reward/guardian/index.html` | 운영중 | 성장·목표·보상 관리 |
| Ocean Rescue | `games/ocean-rescue/index.html` | 운영중·active feature | 학습 완료 후 reward game |
| 종이접기 자유 놀이 | `games/origami/index.html` | 운영중 | 로그인 후 학습 없이 자유 플레이. 놀이 시간 하루 상한은 다른 보상 게임과 동일하게 적용 |
| 우주 탐험 실험 페이지 | `games/space-explorer/index.html` | 배포된 artifact·`PAUSED_REFERENCE_ONLY` | 참고 전용 |
| 전기 발전 실험실 | `games/electricity/index.html` | 운영중 | 전기 발전 일곱 가지 실험 |
| 자석 실험실 | `games/magnet/index.html` | 운영중 | 자기장·자석 놀이 실험 |
| 과거 우주 탐험 alias | `/space-explorer.html`, `games/space-explorer.html` | 없음 | 레거시 경로 |

과거 alias나 plan의 WP 번호를 현재 runtime entry 또는 다음 작업의 근거로 사용하지 않습니다.

## 🎮 Ocean Rescue toolchain

Ocean Rescue 작업이 명시적으로 선택되었을 때는 가장 가까운 feature/technical spec과 할당된 workspace/ref를 기준으로 수행합니다 (별도 지정이 없으면 최신 main).

대표 명령:

- `just sync-ocean-rescue-node`
- `just check-ocean-rescue-toolchain`
- `just typecheck-ocean-rescue`
- `just dev-ocean-rescue`
- `just build-ocean-rescue`
- `just check-ocean-rescue-drift`
- `just check-ocean-rescue-rollback`

제약:

- Node는 Ocean Rescue build-time/tooling boundary에 한정합니다.
- `games/ocean-rescue/index.html`은 production build pipeline이 생성하는 artifact입니다.
- generated artifact, provenance, registry identity를 손으로 우회 편집하지 않습니다.
- Vite/ESM/TypeScript migration 참고는 [`docs/plans/PLAN_ocean_rescue_vite_esm_typescript_migration.md`](docs/plans/PLAN_ocean_rescue_vite_esm_typescript_migration.md)를 사용하되, 그 문서가 현재 제품 우선순위를 소유하지 않습니다.

## 🛠️ 로컬 개발 / 검증

통합 검증 (`verify.sh`):

```bash
bash ./verify.sh
```

현재 runtime은 정적 웹 중심이며 필요에 따라 feature별 tooling을 다르게 사용할 수 있습니다.

주요 문서:

- 실행 규약 · 제품 방향 SSOT: `AGENTS.md` (2026 리셋 이후 유일한 권위 문서)
- 문서 권위 색인: `docs/README.md`
- 세션 handoff: `docs/agent-context/memory/MEMORY.md`

## 📁 주요 디렉토리

- `/`: 사용자 runtime HTML/CSS/JS entry (메인 허브 `index.html`)
- `shared/`: 과목/제품 공용 domain·UI 로직
- `learning/`: Core Quiz(국어·수학·영어·과학), auth, reward·guardian, sync 클라이언트
- `games/`: 게임별 standalone artifact. `games/ocean-rescue/`와 `games/astro-voxel-math/`가 `source/` 빌드 대상이고 electricity·magnet 같은 단순 게임은 source 없이 단일 아티팩트다. Space Explorer는 paused 상태이며, 디렉터리 전체가 동결된 것은 아니다.
- `server/`: 계정·동기화 백엔드. 현재 런타임은 Supabase Google OAuth와 Supabase 동기화이고(`server/db/supabase`에 마이그레이션·RLS), `server/src/`는 향후 자체 서버 전환 목표용 골격으로 현재 제품 경로에 연결되지 않았다
- `docs/`: 문서 권위 색인, plan·runbook, evidence, 기술 참고
- `tests/`: 제품·회귀 계약
