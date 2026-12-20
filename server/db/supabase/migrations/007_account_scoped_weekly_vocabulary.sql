-- 007_account_scoped_weekly_vocabulary.sql
-- 주간 영단어를 계정별 정규 테이블로 옮긴다.
--
-- 바뀌는 것
--   1. weekly_vocabulary_sets / weekly_vocabulary_items: 로그인 계정(user_id)별 정본.
--      RLS로 본인 행만 읽고, 쓰기는 SECURITY DEFINER RPC만 가능하다.
--   2. get_my_weekly_vocabulary: 로그인한 보호자/아이가 자기 세트를 읽는다.
--   3. register_weekly_vocabulary_set: 로그인 세션으로 등록(보호자 화면).
--   4. get_weekly_vocabulary_agent / register_weekly_vocabulary_agent: 에이전트 토큰용.
--   5. 예전 user_data JSONB 경로는 읽지도 쓰지도 않는다(기존 저장분 무시).
--      예전 행과 예전 함수는 지우지 않고 그대로 둔다(되돌리기 여지 보존).
--
-- 정본 조회는 이제 단어 단위 테이블이라 "사전에 없는 단어" 같은 질문을 할 수 있다.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ══════════════════════════════════════════════════════════════
-- 1. 정규 테이블
-- ══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.weekly_vocabulary_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    set_date TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL DEFAULT '',
    content_fingerprint TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT weekly_vocabulary_sets_unique_revision UNIQUE (user_id, set_date, revision)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_weekly_vocabulary_sets_one_active
    ON public.weekly_vocabulary_sets(user_id)
    WHERE is_active;

CREATE INDEX IF NOT EXISTS idx_weekly_vocabulary_sets_user_date
    ON public.weekly_vocabulary_sets(user_id, set_date DESC);

CREATE TABLE IF NOT EXISTS public.weekly_vocabulary_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    set_id UUID NOT NULL REFERENCES public.weekly_vocabulary_sets(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    item_id TEXT NOT NULL,
    word TEXT NOT NULL,
    academy_description TEXT NOT NULL,
    ko TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT '',
    accepted_answers JSONB NOT NULL DEFAULT '[]'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT weekly_vocabulary_items_unique_item UNIQUE (set_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_weekly_vocabulary_items_set_position
    ON public.weekly_vocabulary_items(set_id, position);

CREATE INDEX IF NOT EXISTS idx_weekly_vocabulary_items_word
    ON public.weekly_vocabulary_items(lower(word));

COMMENT ON TABLE public.weekly_vocabulary_sets IS
    'Account-scoped weekly English vocabulary sets. One active set per auth user. Reads: RLS owner only. Writes: SECURITY DEFINER RPCs only.';
COMMENT ON TABLE public.weekly_vocabulary_items IS
    'Word-level rows of a weekly English vocabulary set. item_id keeps the same word+prompt identity across revisions.';
COMMENT ON COLUMN public.weekly_vocabulary_sets.user_id IS
    'Auth user ID (Supabase Auth). No FK, matching public.user_data.';
COMMENT ON COLUMN public.weekly_vocabulary_items.item_id IS
    'Stable per-set identity: lower(setDate-word-promptHash), same rule as the old canonical payload.';

-- ══════════════════════════════════════════════════════════════
-- 2. RLS: 읽기는 본인만, 쓰기는 RPC만
-- ══════════════════════════════════════════════════════════════

ALTER TABLE public.weekly_vocabulary_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_vocabulary_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own weekly vocabulary sets" ON public.weekly_vocabulary_sets;
CREATE POLICY "Users can view own weekly vocabulary sets"
    ON public.weekly_vocabulary_sets
    FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own weekly vocabulary items" ON public.weekly_vocabulary_items;
CREATE POLICY "Users can view own weekly vocabulary items"
    ON public.weekly_vocabulary_items
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.weekly_vocabulary_sets s
            WHERE s.id = weekly_vocabulary_items.set_id
              AND s.user_id = auth.uid()
        )
    );

REVOKE ALL ON TABLE public.weekly_vocabulary_sets FROM anon, authenticated;
REVOKE ALL ON TABLE public.weekly_vocabulary_items FROM anon, authenticated;
GRANT SELECT ON TABLE public.weekly_vocabulary_sets TO authenticated;
GRANT SELECT ON TABLE public.weekly_vocabulary_items TO authenticated;

-- ══════════════════════════════════════════════════════════════
-- 3. 읽기 도우미
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public._weekly_vocabulary_set_payload(p_set_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public, extensions, pg_temp
AS $$
    SELECT jsonb_build_object(
        'schemaVersion', 1,
        'setId', s.set_date,
        'testDate', s.set_date,
        'title', s.title,
        'revision', s.revision,
        'contentFingerprint', s.content_fingerprint,
        '_updated_at', (EXTRACT(EPOCH FROM s.updated_at) * 1000)::BIGINT,
        'updatedAt', to_char(s.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'registeredAt', to_char(s.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        '_mutationAuthority', 'server_rpc',
        'items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'itemId', i.item_id,
                'id', i.item_id,
                'word', i.word,
                'answer', i.word,
                'academyDescription', i.academy_description,
                'prompt', i.academy_description,
                'ko', i.ko,
                'icon', i.icon,
                'acceptedAnswers', i.accepted_answers
            ) ORDER BY i.position)
            FROM public.weekly_vocabulary_items i
            WHERE i.set_id = s.id
        ), '[]'::JSONB)
    )
    FROM public.weekly_vocabulary_sets s
    WHERE s.id = p_set_id;
$$;

CREATE OR REPLACE FUNCTION public._get_active_weekly_vocabulary(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_set_id UUID;
    v_payload JSONB;
BEGIN
    SELECT id INTO v_set_id
    FROM public.weekly_vocabulary_sets
    WHERE user_id = p_user_id AND is_active
    LIMIT 1;

    IF v_set_id IS NULL THEN
        RETURN jsonb_build_object(
            'status', 'NOT_FOUND',
            'message', 'No weekly vocabulary set registered for this account'
        );
    END IF;

    v_payload := public._weekly_vocabulary_set_payload(v_set_id);
    RETURN jsonb_build_object('status', 'OK', 'currentSet', v_payload, 'set', v_payload);
END;
$$;

-- 에이전트 토큰 → 계정. 토큰이 없거나 틀리면 NULL.
CREATE OR REPLACE FUNCTION public._weekly_agent_user_id(p_agent_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_user_id UUID;
BEGIN
    IF p_agent_token IS NULL OR trim(p_agent_token) = '' THEN
        RETURN NULL;
    END IF;

    SELECT user_id INTO v_user_id
    FROM public.weekly_ingestion_tokens
    WHERE token_hash = encode(sha256(trim(p_agent_token)::bytea), 'hex')
      AND is_revoked = FALSE
      AND (expires_at IS NULL OR expires_at > NOW())
      AND scope = 'weekly_english_ingestion';

    RETURN v_user_id;
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 4. 등록 핵심 로직 (정규 테이블 쓰기)
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public._register_weekly_vocabulary_internal(
    p_user_id UUID,
    p_candidate JSONB,
    p_confirmation JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    C_CHANGE_THRESHOLD CONSTANT INT := 3;

    v_test_date TEXT;
    v_items JSONB;
    v_item_count INT;
    v_ambiguities JSONB;
    v_idx INT;
    v_elem JSONB;
    v_ans TEXT;
    v_prompt TEXT;
    v_new_fp TEXT;
    v_active RECORD;
    v_active_payload JSONB;
    v_active_items JSONB;
    v_added_count INT := 0;
    v_removed_count INT := 0;
    v_sym_diff_count INT := 0;
    v_new_rev INT := 1;
    v_status TEXT;
    v_now_iso TEXT;
    v_canonical_items JSONB := '[]'::JSONB;
    v_item_id TEXT;
    v_p_hash TEXT;

    v_dup_count INT;
    v_parsed_date DATE;
    v_conf_val JSONB;
    v_new_set_id UUID;
BEGIN
    -- ── 1. 후보 검증 ──────────────────────────────────────────
    IF p_candidate IS NULL OR jsonb_typeof(p_candidate) <> 'object' THEN
        RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', 'Candidate must be a JSON object');
    END IF;

    v_test_date := trim(COALESCE(p_candidate->>'testDate', ''));
    IF v_test_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
        RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', 'Candidate testDate must match YYYY-MM-DD format');
    END IF;

    BEGIN
        v_parsed_date := v_test_date::DATE;
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', format('Candidate testDate %s is not a valid calendar date', v_test_date));
    END;

    v_ambiguities := p_candidate->'ambiguities';
    IF v_ambiguities IS NOT NULL AND jsonb_typeof(v_ambiguities) = 'array' AND jsonb_array_length(v_ambiguities) > 0 THEN
        RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', 'Candidate contains unresolved ambiguities; automatic activation forbidden');
    END IF;

    v_items := p_candidate->'items';
    IF v_items IS NULL OR jsonb_typeof(v_items) <> 'array' THEN
        RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', 'Candidate items must be a non-empty array');
    END IF;

    v_item_count := jsonb_array_length(v_items);
    IF v_item_count = 0 THEN
        RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', 'Candidate items array must not be empty');
    END IF;

    -- ── 2. 항목 검증 + 정본 항목 만들기 ───────────────────────
    FOR v_idx IN 0 .. v_item_count - 1 LOOP
        v_elem := v_items->v_idx;
        IF v_elem IS NULL OR jsonb_typeof(v_elem) <> 'object' THEN
            RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', format('Item at index %s is not an object', v_idx));
        END IF;

        v_ans := trim(COALESCE(v_elem->>'answer', v_elem->>'word', ''));
        v_prompt := trim(COALESCE(v_elem->>'prompt', v_elem->>'academyDescription', ''));

        IF v_ans = '' OR v_prompt = '' THEN
            RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', format('Item at index %s has missing answer or prompt', v_idx));
        END IF;

        v_p_hash := substr(encode(sha256(v_prompt::bytea), 'hex'), 1, 8);
        v_item_id := lower(v_test_date || '-' || v_ans || '-' || v_p_hash);

        v_canonical_items := v_canonical_items || jsonb_build_object(
            'itemId', v_item_id,
            'id', v_item_id,
            'word', v_ans,
            'answer', v_ans,
            'academyDescription', v_prompt,
            'prompt', v_prompt,
            'ko', COALESCE(v_elem->>'ko', ''),
            'icon', COALESCE(v_elem->>'icon', ''),
            'acceptedAnswers', COALESCE(v_elem->'acceptedAnswers', '[]'::JSONB)
        );
    END LOOP;

    -- 같은 (단어, 설명) 짝이 두 번 들어오면 거부한다(동음이의어는 설명이 달라 통과).
    SELECT (jsonb_array_length(v_canonical_items) - COUNT(DISTINCT (
        lower(trim(COALESCE(e->>'answer', e->>'word', ''))) || '::' ||
        lower(trim(COALESCE(e->>'prompt', e->>'academyDescription', '')))
    )))::INT
    INTO v_dup_count
    FROM jsonb_array_elements(v_canonical_items) AS e;

    IF v_dup_count > 0 THEN
        RETURN jsonb_build_object('status', 'REJECTED_INVALID', 'message', format('Candidate contains %s duplicate (answer, prompt) pair(s)', v_dup_count));
    END IF;

    v_new_fp := public._compute_weekly_content_fingerprint(v_canonical_items);

    -- 같은 계정의 동시 등록을 직렬화한다(활성 세트 하나 보장).
    PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));

    -- ── 3. 지금 활성 세트와 비교 ──────────────────────────────
    SELECT * INTO v_active
    FROM public.weekly_vocabulary_sets
    WHERE user_id = p_user_id AND is_active
    LIMIT 1;

    IF v_active.id IS NOT NULL THEN
        v_active_payload := public._weekly_vocabulary_set_payload(v_active.id);
        v_active_items := COALESCE(v_active_payload->'items', '[]'::JSONB);

        IF v_active.set_date = v_test_date THEN
            IF v_active.content_fingerprint = v_new_fp THEN
                RETURN jsonb_build_object(
                    'status', 'NO_OP',
                    'setId', v_test_date,
                    'testDate', v_test_date,
                    'revision', v_active.revision,
                    'itemCount', v_item_count,
                    'contentFingerprint', v_new_fp,
                    'updatedAt', v_active_payload->>'updatedAt',
                    'currentSet', v_active_payload
                );
            END IF;

            SELECT COUNT(*) INTO v_added_count
            FROM (
                SELECT lower(trim(COALESCE(e->>'answer', e->>'word', ''))) AS w,
                       lower(trim(COALESCE(e->>'prompt', e->>'academyDescription', ''))) AS p
                FROM jsonb_array_elements(v_canonical_items) AS e
                EXCEPT
                SELECT lower(trim(COALESCE(o->>'answer', o->>'word', ''))) AS w,
                       lower(trim(COALESCE(o->>'prompt', o->>'academyDescription', ''))) AS p
                FROM jsonb_array_elements(v_active_items) AS o
            ) added_set;

            SELECT COUNT(*) INTO v_removed_count
            FROM (
                SELECT lower(trim(COALESCE(o->>'answer', o->>'word', ''))) AS w,
                       lower(trim(COALESCE(o->>'prompt', o->>'academyDescription', ''))) AS p
                FROM jsonb_array_elements(v_active_items) AS o
                EXCEPT
                SELECT lower(trim(COALESCE(e->>'answer', e->>'word', ''))) AS w,
                       lower(trim(COALESCE(e->>'prompt', e->>'academyDescription', ''))) AS p
                FROM jsonb_array_elements(v_canonical_items) AS e
            ) removed_set;

            v_sym_diff_count := v_added_count + v_removed_count;

            IF v_sym_diff_count > C_CHANGE_THRESHOLD THEN
                IF p_confirmation IS NULL THEN
                    RETURN jsonb_build_object(
                        'status', 'NEEDS_CONFIRMATION',
                        'message', format('Large content change on same date %s (%s items in symmetric diff > threshold %s)', v_test_date, v_sym_diff_count, C_CHANGE_THRESHOLD),
                        'reason', 'LARGE_SYMMETRIC_DIFF',
                        'activeSetId', v_active.set_date,
                        'activeRevision', v_active.revision,
                        'activeFingerprint', v_active.content_fingerprint,
                        'activeItemCount', jsonb_array_length(v_active_items),
                        'candidateFingerprint', v_new_fp,
                        'candidateItemCount', v_item_count,
                        'conflictDiffCount', v_sym_diff_count,
                        'addedCount', v_added_count,
                        'removedCount', v_removed_count
                    );
                END IF;

                v_conf_val := public._validate_weekly_confirmation(
                    p_confirmation, 'LARGE_SYMMETRIC_DIFF', v_new_fp, v_active.content_fingerprint, v_active.revision
                );
                IF NOT (v_conf_val->>'valid')::BOOLEAN THEN
                    RETURN v_conf_val;
                END IF;

                v_status := 'REGISTERED_CONFIRMED_REVISION';
                v_new_rev := v_active.revision + 1;
            ELSE
                v_status := 'REGISTERED_REVISION';
                v_new_rev := v_active.revision + 1;
            END IF;
        ELSE
            v_status := 'REGISTERED_NEW';
            v_new_rev := 1;
        END IF;

        UPDATE public.weekly_vocabulary_sets
        SET is_active = FALSE, updated_at = NOW()
        WHERE id = v_active.id;
    ELSE
        v_status := 'REGISTERED_NEW';
        v_new_rev := 1;
    END IF;

    -- ── 4. 새 세트 쓰기 ───────────────────────────────────────
    INSERT INTO public.weekly_vocabulary_sets (
        user_id, set_date, revision, title, content_fingerprint, is_active
    ) VALUES (
        p_user_id, v_test_date, v_new_rev, v_test_date || ' 주간 영단어', v_new_fp, TRUE
    )
    ON CONFLICT (user_id, set_date, revision) DO UPDATE
    SET title = EXCLUDED.title,
        content_fingerprint = EXCLUDED.content_fingerprint,
        is_active = TRUE,
        updated_at = NOW()
    RETURNING id INTO v_new_set_id;

    DELETE FROM public.weekly_vocabulary_items WHERE set_id = v_new_set_id;

    INSERT INTO public.weekly_vocabulary_items (
        set_id, position, item_id, word, academy_description, ko, icon, accepted_answers
    )
    SELECT
        v_new_set_id,
        (e.ordinality - 1)::INT,
        e.elem->>'itemId',
        e.elem->>'word',
        e.elem->>'prompt',
        COALESCE(e.elem->>'ko', ''),
        COALESCE(e.elem->>'icon', ''),
        COALESCE(e.elem->'acceptedAnswers', '[]'::JSONB)
    FROM jsonb_array_elements(v_canonical_items) WITH ORDINALITY AS e(elem, ordinality);

    v_now_iso := to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

    RETURN jsonb_build_object(
        'status', v_status,
        'setId', v_test_date,
        'testDate', v_test_date,
        'revision', v_new_rev,
        'itemCount', v_item_count,
        'contentFingerprint', v_new_fp,
        'updatedAt', v_now_iso,
        'currentSet', public._weekly_vocabulary_set_payload(v_new_set_id)
    );
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 5. 공개 RPC: 보호자(로그인 세션)
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.get_my_weekly_vocabulary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_user_id UUID;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'UNAUTHORIZED', 'message', 'Authentication required');
    END IF;
    RETURN public._get_active_weekly_vocabulary(v_user_id);
END;
$$;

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
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'UNAUTHORIZED', 'message', 'Authentication required for guardian modification');
    END IF;
    RETURN public._register_weekly_vocabulary_internal(v_user_id, p_candidate, p_confirmation);
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 6. 공개 RPC: 에이전트(범위 토큰)
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.get_weekly_vocabulary_agent(p_agent_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_user_id UUID;
BEGIN
    v_user_id := public._weekly_agent_user_id(p_agent_token);
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'UNAUTHORIZED', 'message', 'Invalid, expired, or revoked token');
    END IF;
    RETURN public._get_active_weekly_vocabulary(v_user_id);
END;
$$;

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
BEGIN
    v_user_id := public._weekly_agent_user_id(p_agent_token);
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('status', 'UNAUTHORIZED', 'message', 'Invalid, expired, or revoked token');
    END IF;
    RETURN public._register_weekly_vocabulary_internal(v_user_id, p_candidate, p_confirmation);
END;
$$;

-- ══════════════════════════════════════════════════════════════
-- 7. 실행 권한
-- ══════════════════════════════════════════════════════════════

GRANT EXECUTE ON FUNCTION public.get_my_weekly_vocabulary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_weekly_vocabulary_set(JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_weekly_vocabulary_agent(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_weekly_vocabulary_agent(TEXT, JSONB, JSONB) TO anon, authenticated;

-- 내부 함수는 직접 호출할 수 없다. 공개 RPC가 계정·토큰을 확인한 뒤에만 부른다.
REVOKE ALL ON FUNCTION public._weekly_vocabulary_set_payload(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._get_active_weekly_vocabulary(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._weekly_agent_user_id(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._register_weekly_vocabulary_internal(UUID, JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- 예전 내부 등록 함수도 p_user_id를 그대로 받으므로 직접 호출 권한을 회수한다.
-- (예전 공개 RPC들은 SECURITY DEFINER 소유자 권한으로 계속 동작한다.)
REVOKE ALL ON FUNCTION public._register_weekly_english_set_internal(UUID, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
