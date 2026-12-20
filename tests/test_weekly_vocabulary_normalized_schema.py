"""Static contract for the account-scoped weekly vocabulary structure (migration 007).

The SQL itself needs a PostgreSQL instance (scripts/setup_test_db.sh) to run.
This file checks the invariants that must hold even before it is applied:
- per-account normalized tables with RLS and no direct client writes
- internal functions are not callable directly
- the client reads/writes only the new RPCs and ignores the old JSONB keys
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION_007 = (
    ROOT / "server/db/supabase/migrations/007_account_scoped_weekly_vocabulary.sql"
)
SETUP_DB = ROOT / "scripts/setup_test_db.sh"
SYNC_ENGINE = ROOT / "learning/sync/sync-engine.js"
STORE_JS = ROOT / "learning/english/weekly-vocabulary-store.js"
GUARDIAN_JS = ROOT / "learning/reward/guardian/guardian.js"
TRANSPORT_MJS = ROOT / "scripts/register-weekly-english-set.mjs"


def _sql() -> str:
    return MIGRATION_007.read_text(encoding="utf-8")


def test_migration_defines_account_scoped_normalized_tables() -> None:
    sql = _sql()
    assert "CREATE TABLE IF NOT EXISTS public.weekly_vocabulary_sets" in sql
    assert "CREATE TABLE IF NOT EXISTS public.weekly_vocabulary_items" in sql
    assert "user_id UUID NOT NULL" in sql
    # one active set per account, word-level rows keyed by stable item identity
    assert "WHERE is_active" in sql
    assert "UNIQUE (set_id, item_id)" in sql
    assert "REFERENCES public.weekly_vocabulary_sets(id) ON DELETE CASCADE" in sql


def test_migration_enables_rls_and_blocks_direct_writes() -> None:
    sql = _sql()
    assert "ALTER TABLE public.weekly_vocabulary_sets ENABLE ROW LEVEL SECURITY" in sql
    assert "ALTER TABLE public.weekly_vocabulary_items ENABLE ROW LEVEL SECURITY" in sql
    assert "USING (auth.uid() = user_id)" in sql
    assert (
        "REVOKE ALL ON TABLE public.weekly_vocabulary_sets FROM anon, authenticated"
        in sql
    )
    assert (
        "REVOKE ALL ON TABLE public.weekly_vocabulary_items FROM anon, authenticated"
        in sql
    )
    assert "GRANT SELECT ON TABLE public.weekly_vocabulary_sets TO authenticated" in sql
    # no insert/update/delete policy may be defined on the canonical tables
    for table in ("weekly_vocabulary_sets", "weekly_vocabulary_items"):
        assert f"ON public.{table}\n    FOR INSERT" not in sql
        assert f"ON public.{table}\n    FOR UPDATE" not in sql
        assert f"ON public.{table}\n    FOR DELETE" not in sql


def test_migration_revokes_internal_function_execution() -> None:
    sql = _sql()
    assert (
        "REVOKE ALL ON FUNCTION public._register_weekly_vocabulary_internal(UUID, JSONB, JSONB) FROM PUBLIC, anon, authenticated"
        in sql
    )
    # the old internal function also accepted an arbitrary p_user_id
    assert (
        "REVOKE ALL ON FUNCTION public._register_weekly_english_set_internal(UUID, JSONB, JSONB) FROM PUBLIC, anon, authenticated"
        in sql
    )


def test_migration_exposes_guardian_and_agent_rpcs() -> None:
    sql = _sql()
    for fn in (
        "public.get_my_weekly_vocabulary()",
        "public.register_weekly_vocabulary_set(JSONB, JSONB)",
        "public.get_weekly_vocabulary_agent(TEXT)",
        "public.register_weekly_vocabulary_agent(TEXT, JSONB, JSONB)",
    ):
        assert fn in sql, f"missing RPC {fn}"
    assert "v_user_id := auth.uid();" in sql
    assert "public._weekly_agent_user_id(p_agent_token)" in sql
    assert "scope = 'weekly_english_ingestion'" in sql


def test_setup_db_applies_migration_007() -> None:
    script = SETUP_DB.read_text(encoding="utf-8")
    assert "007_account_scoped_weekly_vocabulary.sql" in script
    assert script.index(
        "006_weekly_vocabulary_item_count_unbounded.sql"
    ) < script.index("007_account_scoped_weekly_vocabulary.sql")


def test_client_uses_new_rpcs_and_ignores_old_weekly_keys() -> None:
    sync = SYNC_ENGINE.read_text(encoding="utf-8")
    assert "rpc('get_my_weekly_vocabulary')" in sync
    assert "aiden_canonical_weekly_vocabulary_v1" in sync  # retired list only
    assert "RETIRED_WEEKLY_KEYS" in sync
    assert "DEFAULT_PULL_KEYS" in sync
    pull_block = sync.split("const DEFAULT_PULL_KEYS = [", 1)[1].split("];", 1)[0]
    assert "aiden_canonical_weekly_vocabulary_v1" not in pull_block
    assert "englishWeeklyWords" not in pull_block

    store = STORE_JS.read_text(encoding="utf-8")
    assert "aiden_weekly_vocabulary_v2" in store
    assert "SEED_ITEMS" not in store
    assert "buildDefaultSet" not in store

    guardian = GUARDIAN_JS.read_text(encoding="utf-8")
    assert "rpc('register_weekly_vocabulary_set'" in guardian

    transport = TRANSPORT_MJS.read_text(encoding="utf-8")
    assert "register_weekly_vocabulary_agent" in transport
    assert "get_weekly_vocabulary_agent" in transport


# ── Migration 008: server-side spelling gate ─────────────────

MIGRATION_008 = (
    ROOT / "server/db/supabase/migrations/008_weekly_spelling_dictionary_gate.sql"
)
SEED_SCRIPT = ROOT / "scripts/seed_english_dictionary.sh"
MCP_SERVER = ROOT / "integrations/weekly-english/antigravity/mcp-server.mjs"
INSTRUCTIONS = ROOT / "integrations/weekly-english/antigravity/instructions.md"


def _sql8() -> str:
    return MIGRATION_008.read_text(encoding="utf-8")


def test_dictionary_table_is_server_only() -> None:
    sql = _sql8()
    assert "CREATE TABLE IF NOT EXISTS public.english_dictionary" in sql
    assert "ALTER TABLE public.english_dictionary ENABLE ROW LEVEL SECURITY" in sql
    assert (
        "REVOKE ALL ON TABLE public.english_dictionary FROM anon, authenticated" in sql
    )
    # no policy may expose the dictionary to clients
    assert "ON public.english_dictionary\n    FOR SELECT" not in sql


def test_spelling_gate_blocks_unknown_tokens() -> None:
    sql = _sql8()
    assert "public._weekly_spelling_suspects" in sql
    assert "public._weekly_spelling_gate" in sql
    assert "'NEEDS_SPELLING_CONFIRMATION'" in sql
    assert "'SPELLING_DICTIONARY_NOT_READY'" in sql
    # the agent path never forwards a confirmation into the gate
    agent_block = sql.split("FUNCTION public.register_weekly_vocabulary_agent", 1)[1]
    assert "public._weekly_spelling_gate(p_candidate, NULL)" in agent_block
    assert "'REJECTED_SPELLING_SUSPECTS'" in agent_block
    # the guardian path can record an explicit human exception
    guardian_block = sql.split("FUNCTION public.register_weekly_vocabulary_set(", 1)[
        1
    ].split("FUNCTION public.register_weekly_vocabulary_agent", 1)[0]
    assert "public._weekly_spelling_gate(p_candidate, p_confirmation)" in guardian_block


def test_dictionary_seed_path_is_documented_and_wired() -> None:
    seed = SEED_SCRIPT.read_text(encoding="utf-8")
    assert "words_alpha.txt" in seed
    assert "COPY" in seed.upper()
    assert "english_dictionary" in seed
    justfile = (ROOT / "Justfile").read_text(encoding="utf-8")
    assert "seed-english-dictionary" in justfile
    setup = SETUP_DB.read_text(encoding="utf-8")
    assert "008_weekly_spelling_dictionary_gate.sql" in setup


def test_agent_cannot_override_spelling_and_guardian_can_confirm() -> None:
    transport = TRANSPORT_MJS.read_text(encoding="utf-8")
    assert "--confirm-spelling" not in transport
    assert "if (spellingSuspects.length > 0)" in transport
    mcp = MCP_SERVER.read_text(encoding="utf-8")
    assert "confirmSpelling" not in mcp
    instructions = INSTRUCTIONS.read_text(encoding="utf-8")
    assert "REJECTED_SPELLING_SUSPECTS" in instructions
    guardian = GUARDIAN_JS.read_text(encoding="utf-8")
    assert "NEEDS_SPELLING_CONFIRMATION" in guardian
    assert "SPELLING_SUSPECTS" in guardian
