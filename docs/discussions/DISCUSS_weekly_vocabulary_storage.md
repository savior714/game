# 주간 영어 단어장 저장 구조 개편안

- 작성: 2026-12-18
- 계기: 주간 단어 시험에 `intenational`·`internashal` 같은 잘못된 철자가 보였는데,
  에이전트가 그 데이터를 조회하거나 고칠 수 있는 경로가 없었다.
- 결론 요약: 저장 모델(서버 정본 + 기기 캐시)은 유지하되, **입구 검증·조회/수정 API·
  백업 포함 범위**를 단계적으로 보강합니다. 자체 서버 이전 때 정규 테이블로 옮깁니다.

## 1. 현재 구조

데이터가 있는 곳 (2026-12 개편 후):

1. 기기 `localStorage`
   - `aiden_weekly_vocabulary_v2` (계정별 서버 정본의 캐시, JSON)
   - 계정이 바뀌면 `sync-engine.js`가 이 캐시를 지우고 새 계정 세트를 서버에서 받습니다.
   - 예전 `aiden_canonical_weekly_vocabulary_v1`·`englishWeeklyWords`는 읽지 않습니다.
2. Supabase `weekly_vocabulary_sets` + `weekly_vocabulary_items` (계정별 정본, 정규 테이블)
   - RLS: 로그인한 본인 행만 SELECT. INSERT/UPDATE/DELETE 정책은 없고 RPC만 씁니다.
3. Supabase `user_data` (예전 JSONB 정본 - 더 이상 읽지도 쓰지도 않음, 지우지 않고 보존)
4. Supabase `weekly_vocabulary_history` (예전 되돌리기 이력 - 보존)

정본을 바꾸는 입구:

| 입구 | 코드 | 검증 |
| --- | --- | --- |
| 보호자 화면 | `learning/reward/guardian/guardian.js` → RPC `register_weekly_vocabulary_set` | 형식(영문 소문자·하이픈)만. 철자 검사는 화면의 사전 대조 장치(`1b1c6a8`) |
| 에이전트 스크립트 | `scripts/register-weekly-english-set.mjs` → RPC `register_weekly_vocabulary_agent` | 영어 사전(370,105개) 대조. 미확인 단어는 거부(예외 없음) |
| 서버 함수 | `server/db/supabase/migrations/007...008...sql` | `english_dictionary` 대조. 에이전트는 거부, 보호자는 확인 시 예외 기록 |

## 2. 확인된 문제

1. **입구마다 검증 수준이 다릅니다.** 에이전트 경로만 사전 검사를 하고, 보호자 화면과
   서버 함수는 형식만 봅니다. 보호자 화면을 거치지 않는 직접 호출은 여전히 무검증입니다.
2. ~~백업이 정본을 담지 않습니다.~~ 정본 전체를 내보냅니다(내보내기 전용).
3. ~~복원이 정본에 닿지 않습니다.~~ 복원은 여전히 정본을 덮지 않지만, 이제 정본은 단어 단위
   테이블이라 RPC로 항목을 고칠 수 있습니다.
4. ~~부분 수정·검색이 불가능합니다.~~ `weekly_vocabulary_items`에서 단어 단위 조회가 가능합니다.
5. **에이전트 조회 경로는 토큰에 막혀 있습니다.** `get_weekly_vocabulary_agent` RPC가
   있고, 토큰은 `~/.config/aiden/weekly-agent-token` 파일에 둘 수 있습니다.

## 3. 개편안

### A단계 - 지금 바로 가능한 작은 수정

- [x] 보호자 화면 철자 차단 장치(사전 대조, 미확인 단어는 확인 필요) - `1b1c6a8`
- [x] 에이전트 조회·전수 조사 도구: `node scripts/register-weekly-english-set.mjs --audit`
      (현재 세트 조회) / `--audit-file <백업·세트 JSON>` (파일 조사).
      토큰은 `WEEKLY_AGENT_TOKEN` 또는 `~/.config/aiden/weekly-agent-token` 파일에서 읽고
      저장소에는 두지 않습니다. `just audit-weekly-words`, `just audit-weekly-words-file <file>`.
- [x] 서버 함수에 같은 사전 검사 추가 - `008_weekly_spelling_dictionary_gate.sql`
      (`english_dictionary` 테이블 + gate. 에이전트는 거부, 보호자는 확인 시 예외 기록)
- [x] 백업 내보내기에 정본 전체(`aiden_canonical_weekly_vocabulary_v1`) 포함
      (내보내기 전용 - 복원은 하지 않음)
- [ ] 보호자 화면 단어 목록에 "사전에 없는 단어" 표시
- [ ] 보호자 화면에서 항목별 뜻·철자 수정 기능(지금은 삭제 후 재등록만 가능)

### B단계 - 중기: 정본을 다루기 쉬운 형태로

- [x] 정규화 테이블 `weekly_vocabulary_sets` + `weekly_vocabulary_items`로 옮김
      (`server/db/supabase/migrations/007_account_scoped_weekly_vocabulary.sql`).
      계정별 RLS, 조회·등록 RPC(`get_my_weekly_vocabulary`, `register_weekly_vocabulary_set`,
      에이전트용 `get_weekly_vocabulary_agent`, `register_weekly_vocabulary_agent`).
      예전 `user_data` JSONB 행은 읽지도 쓰지도 않으며 지우지 않고 보존합니다.
- [ ] 백업·복원은 정본까지 왕복하도록 서버 RPC 경유로 바꿉니다.

### C단계 - 장기: 자체 서버

- `server/src`가 완성되면 주간 단어장은 자체 서버의 정규 테이블과 관리 API로 옮깁니다.
- 기기의 `localStorage`는 캐시일 뿐이며, 오프라인 쓰기는 대기열에 쌓였다가 서버 확인을
  거칩니다(현재 동기화 엔진의 확인 규칙 유지).

## 4. 원장님이 정해 주실 것

1. ~~B단계 시점~~ 정규 테이블로 개편했습니다(007).
2. ~~서버 검증 방식~~ 사전을 SQL 테이블(`english_dictionary`)로 적재하고 서버 gate로 막습니다(008).
   적재 명령: `DATABASE_URL='postgresql://...' just seed-english-dictionary`
3. ~~이미 기기에 저장된 잘못된 단어의 정정 절차~~ 기존 저장분은 읽지 않고 버립니다.
   새 세트는 `just audit-weekly-words`로 조사한 뒤 RPC로 다시 등록합니다.

## 5. 참고 파일

- `learning/reward/guardian/guardian.js` (보호자 화면, 단어 등록)
- `learning/reward/guardian/local-backup.js` (백업·복원)
- `learning/english/weekly-vocabulary-store.js` (계정별 캐시 저장소)
- `learning/sync/sync-engine.js` (서버 동기화)
- `scripts/register-weekly-english-set.mjs` (에이전트 등록·전수 조사, 사전 검사)
- `scripts/weekly-english-wordlist/words_alpha.txt` (영어 사전 370,105개)
- `server/db/supabase/migrations/003~006` (예전 JSONB 등록 서버 함수와 이력)
- `server/db/supabase/migrations/007_account_scoped_weekly_vocabulary.sql` (계정별 정규 정본)
