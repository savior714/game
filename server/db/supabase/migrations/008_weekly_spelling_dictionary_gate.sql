-- 008_weekly_spelling_dictionary_gate.sql
-- 주간 영단어 등록 RPC에 서버 측 철자 검사를 붙인다.
--
--   1. english_dictionary: 저장소의 words_alpha 사전(370,105개)을 적재하는 테이블.
--      RLS를 켜고 정책을 두지 않는다 - 클라이언트는 읽지도 쓰지도 못하고,
--      SECURITY DEFINER 함수만 검사에 쓴다.
--   2. _weekly_spelling_suspects: 답에서 사전에 없는 토큰 목록을 만든다.
--   3. _weekly_spelling_gate: 사전이 비었으면 막고(확인 못 하면 막음),
--      미확인 철자가 있으면 NEEDS_SPELLING_CONFIRMATION을 돌려준다.
--   4. register_weekly_vocabulary_set / register_weekly_vocabulary_agent를 다시 정의해
--      등록 전에 gate를 통과시킨다. 에이전트 경로는 확인값을 받지 않는다(하드 거부).
--      보호자 경로만 SPELLING_SUSPECTS 확인으로 예외를 기록할 수 있다.
--
-- 사전 적재: bash scripts/seed_english_dictionary.sh <postgres-connection-url>

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ══════════════════════════════════════════════════════════════
-- 1. 사전 테이블 (서버 전용)
-- ══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.english_dictionary (
    word TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.english_dictionary ENABLE ROW LEVEL SECURITY;

-- 정책을 만들지 않는다: anon/authenticated는 어떤 행도 읽거나 쓸 수 없다.
REVOKE ALL ON TABLE public.english_dictionary FROM anon, authenticated;

COMMENT ON TABLE public.english_dictionary IS
    'English spelling authority loaded from scripts/weekly-english-wordlist/words_alpha.txt. Server-only: RLS with no policies, read by SECURITY DEFINER functions.';

-- ══════════════════════════════════════════════════════════════
-- 2. 미확인 토큰 찾기
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public._weekly_spelling_suspects(p_items JSONB)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
    WITH raw AS (
        SELECT lower(COALESCE(e->>'answer', e->>'word', '')) AS answer
        FROM jsonb_array_elements(COALESCE(p_items, '[]'::JSONB)) AS e
    ), chunks AS (
        SELECT regexp_split_to_table(answer, '[^a-z'']+') AS chunk FROM raw
    ), parts AS (
        SELECT regexp_split_to_table(chunk, '''') AS part FROM chunks
    ), tokens AS (
        SELECT DISTINCT regexp_replace(part, '^''+|''+$', '', 'g') AS token
        FROM parts
    )
    SELECT COALESCE(jsonb_agg(token ORDER BY token), '[]'::JSONB)
    FROM tokens
    WHERE token <> ''
      AND NOT EXISTS (
          SELECT 1 FROM public.english_dictionary d WHERE d.word = tokens.token
      );
$$;

-- ══════════════════════════════════════════════════════════════
-- 3. gate: 통과면 NULL, 막으면 상태 JSON
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public._weekly_spelling_gate(
    p_candidate JSONB,
    p_confirmation JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_dict_count INT;
    v_suspects JSONB;
    v_confirmed JSONB;
BEGIN
    SELECT COUNT(*) INTO v_dict_count FROM public.english_dictionary;
    IF v_dict_count = 0 THEN
        RETURN jsonb_build_object(
            'status', 'SPELLING_DICTIONARY_NOT_READY',
            'message', 'English dictionary is not loaded on the server; run scripts/seed_english_dictionary.sh'
        );
    END IF;

    v_suspects := public._weekly_spelling_suspects(COALESCE(p_candidate, '{}'::JSONB)->'items');
    IF jsonb_array_length(v_suspects) = 0 THEN
        RETURN NULL;
    END IF;

    IF p_confirmation IS NULL
       OR trim(COALESCE(p_confirmation->>'reason', '')) <> 'SPELLING_SUSPECTS' THEN
        RETURN jsonb_build_object(
            'status', 'NEEDS_SPELLING_CONFIRMATION',
            'message', format('%s answer token(s) not found in the English dictionary', jsonb_array_length(v_suspects)),
            'reason', 'SPELLING_SUSPECTS',
            'spellingSuspects', v_suspects
        );
    END IF;

    v_confirmed := p_confirmation->'suspects';
    IF v_confirmed IS NULL OR v_confirmed <> v_suspects THEN
        RETURN jsonb_build_object(
            'status', 'REJECTED_CONFIRMATION',
            'message', 'Spelling confirmation does not match the current suspects',
            'spellingSuspects', v_suspects
        );
    END IF;

    RETURN NULL;
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 4. 보호자 RPC: 사람 확인이 있으면 철자 예외를 기록할 수 있다
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.register_weekly_vocabulary_set(
    p_candidate JSONB,
    p_confirmation JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_user_id UUID;
    v_gate JSONB;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'UNAUTHORIZED', 'message', 'Authentication required for guardian modification');
    END IF;

    v_gate := public._weekly_spelling_gate(p_candidate, p_confirmation);
    IF v_gate IS NOT NULL THEN
        RETURN v_gate;
    END IF;

    RETURN public._register_weekly_vocabulary_internal(v_user_id, p_candidate, p_confirmation);
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 5. 에이전트 RPC: 철자 예외 없음 (하드 거부)
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.register_weekly_vocabulary_agent(
    p_agent_token TEXT,
    p_candidate JSONB,
    p_confirmation JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_user_id UUID;
    v_gate JSONB;
BEGIN
    v_user_id := public._weekly_agent_user_id(p_agent_token);
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'UNAUTHORIZED', 'message', 'Invalid, expired, or revoked token');
    END IF;

    -- 에이전트는 사람 확인을 증명할 수 없으므로 철자 예외를 받지 않는다.
    v_gate := public._weekly_spelling_gate(p_candidate, NULL);
    IF v_gate IS NOT NULL THEN
        IF v_gate->>'status' = 'NEEDS_SPELLING_CONFIRMATION' THEN
            RETURN jsonb_build_object(
                'status', 'REJECTED_SPELLING_SUSPECTS',
                'message', 'Answer spelling not found in the English dictionary; a guardian must fix or confirm it',
                'spellingSuspects', v_gate->'spellingSuspects'
            );
        END IF;
        RETURN v_gate;
    END IF;

    RETURN public._register_weekly_vocabulary_internal(v_user_id, p_candidate, p_confirmation);
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 6. 권한
-- ══════════════════════════════════════════════════════════════

GRANT EXECUTE ON FUNCTION public.register_weekly_vocabulary_set(JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_weekly_vocabulary_agent(TEXT, JSONB, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public._weekly_spelling_suspects(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._weekly_spelling_gate(JSONB, JSONB) FROM PUBLIC, anon, authenticated;
