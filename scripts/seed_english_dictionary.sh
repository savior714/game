#!/usr/bin/env bash
# Load the bundled English word list into public.english_dictionary.
#
# 사용법:
#   bash scripts/seed_english_dictionary.sh <postgres-connection-url>
#   DATABASE_URL='postgresql://...' bash scripts/seed_english_dictionary.sh
#
# 연결 문자열은 Supabase Dashboard → Database → Connection string 에서 가져옵니다.
# 비밀번호가 들어 있으니 저장소나 채팅에 남기지 마세요.
set -euo pipefail

DB_URL="${1:-${DATABASE_URL:-}}"
if [[ -z "${DB_URL}" ]]; then
  echo "Usage: bash scripts/seed_english_dictionary.sh <postgres-connection-url>" >&2
  echo "  The URL comes from Supabase Dashboard → Database → Connection string." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORDLIST="${SCRIPT_DIR}/weekly-english-wordlist/words_alpha.txt"
if [[ ! -f "${WORDLIST}" ]]; then
  echo "Word list not found: ${WORDLIST}" >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "psql is required (install PostgreSQL client tools)." >&2
  exit 1
fi

echo "Loading $(wc -l < "${WORDLIST}") lines from ${WORDLIST} ..."

psql "${DB_URL}" -v ON_ERROR_STOP=1 <<SQL
BEGIN;
CREATE TEMP TABLE _english_dictionary_stage (word TEXT) ON COMMIT DROP;
\copy _english_dictionary_stage (word) FROM '${WORDLIST}'
TRUNCATE public.english_dictionary;
INSERT INTO public.english_dictionary (word)
SELECT DISTINCT lower(trim(word))
FROM _english_dictionary_stage
WHERE trim(word) <> ''
ON CONFLICT (word) DO NOTHING;
COMMIT;
SELECT COUNT(*) AS dictionary_words FROM public.english_dictionary;
SQL
