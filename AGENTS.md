# AidenGame — canonical document

This file is the only governing document. Old harness documents were removed in the 2026 reset; git history preserves them.

## 제품 판단 (한국어)

- 1차 사용자는 초등 전 학년 어린이입니다. 성공 우선순위는 ①부모 도움 없이 핵심 학습 흐름을 혼자 끝낼 수 있는가 ②아이가 자발적으로 다시 들어오는가 ③세부 기술의 숙달이 누적되는가 입니다.
- 기준 기기는 Galaxy Tab급 태블릿이며 가로 화면 중심으로 만듭니다. 세로 화면과 분할 화면에서도 핵심 흐름이 막히지 않아야 합니다.
- 첫 개발 우선순위는 수학의 세부 기술 숙달과 적응형 하루 학습 흐름입니다. 수학에서 검증된 계약만 영어·국어·과학으로 넓힙니다.
- 학습을 마치면 보석과 자유시간을 얻고 보상 게임을 즐깁니다. 보상 게임을 학습 완료와 분리할지는 아직 검토 중이며, 결정 전까지는 지금 관계를 전제로 합니다.
- Space Explorer 재개도 검토 중입니다. 결정 전까지 신규 개발을 하지 않습니다.
- 보호자는 간단한 preset 목표를 추가합니다. 같은 태블릿에서의 보호자 진입을 먼저 하고 스마트폰 접근은 뒤에 둡니다. cloud sync가 없어도 되는 export/import backup을 제공합니다. streak는 전부 잃지 않고 일부만 줄입니다.
- 계정과 기기 간 동기화는 장기적으로 자체 서버(Node·TypeScript)가 맡는 것이 목표지만, 현재 런타임은 Supabase(Google OAuth 로그인 + Supabase 동기화)이고 `server/db/supabase`의 마이그레이션·RLS가 정본입니다. `server/src/`는 전환 목표용 골격이며 현재 제품 경로에 연결되지 않았습니다. 학습 판단은 기기 쪽에 둡니다.
- 실행 중 AI는 금지입니다. AI가 문제를 만들거나 숙달·난이도·다음 문제를 정하지 않습니다. AI는 콘텐츠와 자산 제작 보조로만 씁니다.
- 자산은 사람 제작 SVG·래스터와 AI 생성을 모두 허용합니다. AI 자산은 사람 승인을 받은 뒤에만 정본으로 등록하고, 사람 제작 자산은 검증만으로 등록합니다.
- 유료 도구·서비스·자산은 쓰지 않습니다. 버전은 기본 도구와 런타임은 최신 호환 버전을 쓰되, 빌드 재현성이 필요한 Ocean Rescue 툴체인(pnpm·node·pixi.js·vite·typescript)과 Python 개발 의존성은 저장소의 pin 파일과 Justfile 레시피가 정한 고정 버전을 따릅니다. 생성 파일은 직접 고칠 수 있습니다.
- 아이 화면에는 약점 수치와 숙달 비율을 직접 보이지 않습니다. 오늘 목표와 긍정적 진행을 먼저 보여 줍니다.

## Rules (English)

1. Work from the current user goal. The agent decides order inside scope. Large changes run sequentially; small independent changes may run in parallel in isolated workspaces based on `origin/main`.
2. Ask a human only before dangerous or irreversible actions: deletion, publishing, secret or authority changes, history rewrites. Never force-push, never use `--no-verify`, never silence failures with broad ignores.
3. Preserve foreign and dirty state. Never overwrite work you did not start.
4. Verify by risk. Small changes: focused run. Large or deploy-touching changes: lint, typecheck, focused tests, and browser or build proof as applicable. Report `PASS` or `BLOCKED` with evidence actually executed.
5. Publish by fast-forward to `main` only after verification, through `python3 scripts/git/publish.py` (fast-forward only; refuses a dirty tree, a moved `main`, or a failing `just lint`). If `main` moved, reapply on the latest `main` and rerun affected proof.
6. Layout: `learning/` holds subjects, auth client, reward, and sync client. `games/<name>/` holds the standalone artifact `index.html`; a game that needs a build also keeps its `source/` (today `games/ocean-rescue/` and `games/astro-voxel-math/` keep a `source/` build, while `games/electricity|magnet|bubble|marble/` are single-artifact games). `server/` holds account and sync only. `shared/` holds common domain and UI code.
7. Run commands directly; there is no single entrypoint. Examples:
   - `uv run pytest tests/<focused> -q`
   - `just lint` (decided 2026-12-23): ruff check with rules `E4,E7,E9,F,B` and `ruff format --check` over `tests scripts tools`; Biome lint over `learning games shared` and root JS, excluding `vendor/`, `*.min.js` and game `source/`. Biome errors block; Biome warnings are reported only.
8. Static client and server deploy separately. The server owns accounts, sessions, and sync only; it does not own learning decisions, runtime AI, or content generation.
9. Secrets stay out of the repository. Child-facing screens require a confirmed server session and fail closed when the session cannot be confirmed (client gate: `learning/auth/auth-gate.js`).
10. Project skills live in `.opencode/skills/`. When the user invokes `grill-with-docs` (or says "grill with docs" / "문서와 함께 그릴링"), read and follow `.opencode/skills/grill-with-docs/SKILL.md`: ask one decision at a time, grounded in the repository, and write every settled decision into the owning document, contract or code in the same turn.
