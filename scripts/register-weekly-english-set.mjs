#!/usr/bin/env node
/**
 * @fileoverview Canonical Reference Transport for Agent Weekly English Ingestion.
 *
 * Contract:
 * - Pure transport-neutral reference client.
 * - Accepts candidate JSON + scoped capability token.
 * - Invokes Supabase RPC register_weekly_vocabulary_agent.
 * - Supports confirmed override flow (p_confirmation parameter).
 * - Executes read-back via get_weekly_vocabulary_agent.
 * - Verifies both fingerprint/idempotency AND source-fidelity.
 * - Rejects completion if read-back verification fails.
 * - Emits machine-readable JSON completion payload.
 */

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WORDLIST_PATH = join(SCRIPT_DIR, 'weekly-english-wordlist', 'words_alpha.txt');

// 공개 클라이언트 설정(비밀 아님). 토큰만 있으면 --audit가 바로 동작하게 한다.
const DEFAULT_SUPABASE_URL = 'https://rxjefpmvlygunrukccgg.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_86T5zbV_IUXZDvQig6mofg_tlHYeHVx';

// 에이전트 토큰은 저장소 밖 표준 위치에 둔다. 저장소에 비밀을 커밋하지 않는다.
export const DEFAULT_TOKEN_FILE = join(homedir(), '.config', 'aiden', 'weekly-agent-token');

let wordListCache = null;

/**
 * Load the bundled English word list (dwyl/english-words, words_alpha, MIT).
 * Returns a Set of lowercase dictionary words. Cached per process.
 */
export function loadEnglishWordList() {
  if (wordListCache === null) {
    wordListCache = new Set(
      readFileSync(WORDLIST_PATH, 'utf-8')
        .split('\n')
        .map(w => w.trim().toLowerCase())
        .filter(Boolean)
    );
  }
  return wordListCache;
}

/**
 * One answer's alphabetic tokens that the dictionary does not know.
 * Multi-word answers are checked per token; apostrophes stay inside a token.
 */
export function unknownTokensForAnswer(answer, wordList = loadEnglishWordList()) {
  const normalized = normalizeText(answer);
  if (!normalized) return [];
  const tokens = normalized.split(/[^a-z']+/).flatMap(chunk =>
    chunk.split("'").map(t => t.replace(/^'+|'+$/g, '')).filter(Boolean)
  );
  return tokens.filter(t => !wordList.has(t));
}

/**
 * Spelling gate: answers not found in the English dictionary are treated as
 * potential OCR/ingestion typos (e.g. "teliport" for "teleport"). A misspelled
 * answer would otherwise be taught as correct by fill-in-letter questions.
 * Multi-word answers are checked per alphabetic token. Proper nouns and
 * intentionally unusual words pass via an explicit human confirmation
 * (--confirm-spelling / confirmSpelling=true), never silently.
 */
export function findSpellingSuspects(candidate, wordList = loadEnglishWordList()) {
  const suspects = [];
  const items = Array.isArray(candidate && candidate.items) ? candidate.items : [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i] || {};
    const answer = normalizeText(item.answer || item.word);
    if (!answer) continue;
    const unknown = unknownTokensForAnswer(answer, wordList);
    if (unknown.length > 0) {
      suspects.push({ index: i, answer, unknownTokens: unknown });
    }
  }
  return suspects;
}

export function normalizeText(str) {
  return String(str || '').trim().toLowerCase();
}

/**
 * Resolve the agent token without ever writing it into the repository:
 * explicit argument > WEEKLY_AGENT_TOKEN > token file
 * (WEEKLY_AGENT_TOKEN_FILE, default ~/.config/aiden/weekly-agent-token).
 */
export function resolveAgentToken(options = {}) {
  const explicit = String(options.token || '').trim();
  if (explicit) return explicit;
  const env = options.env || process.env;
  const fromEnv = String(env.WEEKLY_AGENT_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  const tokenFile = String(env.WEEKLY_AGENT_TOKEN_FILE || DEFAULT_TOKEN_FILE);
  try {
    const fromFile = readFileSync(tokenFile, 'utf-8').trim();
    if (fromFile) return fromFile;
  } catch (e) {
    // 토큰 파일이 없으면 그냥 토큰 없음으로 본다.
  }
  return null;
}

/**
 * Pull weekly vocabulary items out of any payload shape a survey may receive:
 * canonical set, legacy array, guardian backup snapshot, or read-back response.
 */
export function extractWeeklyItems(payload) {
  if (payload == null) return null;
  if (Array.isArray(payload)) {
    return {
      source: 'legacy-array',
      items: payload.map(it => (typeof it === 'string' ? { answer: it } : it))
    };
  }
  if (typeof payload !== 'object') return null;

  const readBack = payload.currentSet || payload.set;
  if (readBack && typeof readBack === 'object' && Array.isArray(readBack.items)) {
    return {
      source: 'read-back',
      setId: readBack.setId || readBack.testDate,
      revision: readBack.revision,
      items: readBack.items
    };
  }

  if (Array.isArray(payload.items)) {
    return {
      source: 'canonical',
      setId: payload.setId || payload.testDate,
      revision: payload.revision,
      items: payload.items
    };
  }

  const datasets = payload.datasets;
  if (datasets && typeof datasets === 'object') {
    const canonical = datasets.canonicalWeeklyVocabulary && datasets.canonicalWeeklyVocabulary.data;
    if (canonical && Array.isArray(canonical.items)) {
      return {
        source: 'backup-canonical',
        setId: canonical.setId || canonical.testDate,
        revision: canonical.revision,
        items: canonical.items
      };
    }
    const legacy = datasets.guardianWeeklyWords && datasets.guardianWeeklyWords.data;
    if (Array.isArray(legacy)) {
      return { source: 'backup-legacy', items: legacy };
    }
  }

  return null;
}

/**
 * Full survey of one weekly vocabulary payload against the bundled dictionary.
 * Returns every item plus the ones whose answer contains unknown tokens, so a
 * report shows both the suspects and the complete set they came from.
 */
export function auditWeeklyPayload(payload, wordList = loadEnglishWordList()) {
  const extracted = extractWeeklyItems(payload);
  if (!extracted) {
    return {
      status: 'AUDIT_UNAVAILABLE',
      message: 'Payload contains no weekly vocabulary items (expected items array, legacy array, backup snapshot, or read-back set)'
    };
  }

  const items = extracted.items.map((raw, index) => {
    const it = raw && typeof raw === 'object' ? raw : {};
    return {
      index,
      answer: normalizeText(it.answer || it.word || it.en),
      prompt: String(it.prompt || it.academyDescription || it.desc || ''),
      ko: String(it.ko || '')
    };
  });

  const suspects = [];
  for (const item of items) {
    if (!item.answer) {
      suspects.push({ index: item.index, answer: '', unknownTokens: [], reason: 'MISSING_ANSWER' });
      continue;
    }
    const unknownTokens = unknownTokensForAnswer(item.answer, wordList);
    if (unknownTokens.length > 0) {
      suspects.push({ index: item.index, answer: item.answer, unknownTokens });
    }
  }

  return {
    status: suspects.length > 0 ? 'AUDIT_SUSPECTS' : 'AUDIT_CLEAN',
    source: extracted.source,
    setId: extracted.setId || null,
    revision: Number.isInteger(extracted.revision) ? extracted.revision : null,
    itemCount: items.length,
    suspectCount: suspects.length,
    suspects,
    items
  };
}

/**
 * Validate that a testDate string represents an actual calendar date.
 */
export function isValidCalendarDate(dateStr) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function validateCandidateShape(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return { valid: false, error: 'Candidate must be an object' };
  }
  const testDate = String(candidate.testDate || '').trim();
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(testDate)) {
    return { valid: false, error: 'Candidate testDate must be in YYYY-MM-DD format' };
  }
  // Calendar date validation (#9)
  if (!isValidCalendarDate(testDate)) {
    return { valid: false, error: `Candidate testDate ${testDate} is not a valid calendar date` };
  }
  if (Array.isArray(candidate.ambiguities) && candidate.ambiguities.length > 0) {
    return { valid: false, error: 'Candidate contains unresolved ambiguities; cannot ingest automatically' };
  }
  if (!Array.isArray(candidate.items)) {
    return { valid: false, error: 'Candidate items must be an array' };
  }
  if (candidate.items.length === 0) {
    return { valid: false, error: 'Candidate items array must not be empty' };
  }

  // Per-item validation
  const seenPairs = new Set();
  for (let i = 0; i < candidate.items.length; i++) {
    const item = candidate.items[i];
    if (!item || typeof item !== 'object') {
      return { valid: false, error: `Item at index ${i} is invalid` };
    }
    const ans = normalizeText(item.answer || item.word);
    const prompt = normalizeText(item.prompt || item.academyDescription);
    if (!ans || !prompt) {
      return { valid: false, error: `Item at index ${i} is missing answer or prompt` };
    }

    // Duplicate pair detection (#8)
    const pairKey = `${ans}::${prompt}`;
    if (seenPairs.has(pairKey)) {
      return { valid: false, error: `Duplicate (answer, prompt) pair at index ${i}: "${ans}" / "${prompt}"` };
    }
    seenPairs.add(pairKey);
  }
  return { valid: true };
}

/**
 * Normalized fingerprint comparison: for idempotency/dedup purposes.
 * Uses trim + lowercase for both answer and prompt.
 */
export function verifyReadBackMatch(candidate, readBackSet) {
  if (!readBackSet || typeof readBackSet !== 'object') {
    return { ok: false, reason: 'Read-back set is missing or not an object' };
  }
  const candidateDate = String(candidate.testDate || '').trim();
  const remoteDate = String(readBackSet.testDate || readBackSet.setId || '').trim();
  if (candidateDate !== remoteDate) {
    return {
      ok: false,
      reason: `Set identity mismatch: candidate testDate ${candidateDate} vs remote setId ${remoteDate}`
    };
  }

  const candidateItems = candidate.items || [];
  const remoteItems = readBackSet.items || [];
  if (candidateItems.length !== remoteItems.length) {
    return {
      ok: false,
      reason: `Item count mismatch: candidate ${candidateItems.length} vs remote ${remoteItems.length}`
    };
  }

  // Verify that every prompt <-> answer pair in candidate is present in remote (normalized)
  for (const cItem of candidateItems) {
    const cAns = normalizeText(cItem.answer || cItem.word);
    const cPrompt = normalizeText(cItem.prompt || cItem.academyDescription);

    const found = remoteItems.some(rItem => {
      const rAns = normalizeText(rItem.answer || rItem.word);
      const rPrompt = normalizeText(rItem.prompt || rItem.academyDescription);
      return cAns === rAns && cPrompt === rPrompt;
    });

    if (!found) {
      return {
        ok: false,
        reason: `Missing matching pair in remote set for answer="${cAns}", prompt="${cPrompt}"`
      };
    }
  }

  return { ok: true };
}

/**
 * Source fidelity verification (#10):
 * Verifies that the remote set preserves exact original text of prompts.
 * - answer: normalized comparison is acceptable (case-insensitive)
 * - prompt: exact text must be preserved (capitalization, punctuation)
 */
export function verifySourceFidelity(candidate, readBackSet) {
  if (!readBackSet || typeof readBackSet !== 'object') {
    return { ok: false, reason: 'Read-back set is missing or not an object' };
  }

  const candidateItems = candidate.items || [];
  const remoteItems = readBackSet.items || [];

  for (const cItem of candidateItems) {
    const cAns = normalizeText(cItem.answer || cItem.word);
    const cPromptRaw = String(cItem.prompt || cItem.academyDescription || '').trim();

    const found = remoteItems.some(rItem => {
      const rAns = normalizeText(rItem.answer || rItem.word);
      const rPromptRaw = String(rItem.prompt || rItem.academyDescription || '').trim();
      // Answer: normalized match. Prompt: exact text match.
      return cAns === rAns && cPromptRaw === rPromptRaw;
    });

    if (!found) {
      return {
        ok: false,
        reason: `Source fidelity violation for answer="${cAns}": prompt text not exactly preserved`
      };
    }
  }

  return { ok: true };
}

/**
 * Fetch current weekly English set from Supabase RPC via agent capability token.
 */
export async function fetchCurrentWeeklyEnglishSet({
  token,
  supabaseUrl,
  anonKey,
  fetchFn = globalThis.fetch
}) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    return {
      status: 'UNAUTHORIZED',
      message: 'Scoped agent token is required'
    };
  }

  const cleanUrl = String(supabaseUrl || '').replace(/\/$/, '');
  const rpcReadBackUrl = `${cleanUrl}/rest/v1/rpc/get_weekly_vocabulary_agent`;

  const headers = {
    'apikey': anonKey,
    'Authorization': `Bearer ${anonKey}`,
    'Content-Type': 'application/json'
  };

  try {
    const res = await fetchFn(rpcReadBackUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_agent_token: token.trim()
      })
    });
    if (!res.ok) {
      const errText = await res.text();
      return {
        status: res.status === 401 ? 'UNAUTHORIZED' : 'ERROR',
        httpStatus: res.status,
        message: `Failed to fetch current weekly set: ${errText}`
      };
    }
    const data = await res.json();
    return data;
  } catch (err) {
    return {
      status: 'NETWORK_ERROR',
      message: err.message
    };
  }
}

export async function executeIngestionFlow({
  candidate,
  token,
  supabaseUrl,
  anonKey,
  confirmation = null,
  confirmSpelling = false,
  fetchFn = globalThis.fetch
}) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    return {
      status: 'UNAUTHORIZED',
      message: 'Scoped agent token is required'
    };
  }

  const shapeCheck = validateCandidateShape(candidate);
  if (!shapeCheck.valid) {
    return {
      status: 'REJECTED_INVALID',
      message: shapeCheck.error
    };
  }

  // Spelling gate: dictionary-unknown answers need explicit human confirmation
  // before they can be registered and taught as correct.
  const spellingSuspects = findSpellingSuspects(candidate);
  if (spellingSuspects.length > 0 && confirmSpelling !== true) {
    return {
      status: 'REJECTED_SPELLING_SUSPECTS',
      message: `${spellingSuspects.length} answer(s) not found in the English word list; rerun with explicit human spelling confirmation`,
      spellingSuspects
    };
  }

  const cleanUrl = String(supabaseUrl || '').replace(/\/$/, '');
  const rpcRegisterUrl = `${cleanUrl}/rest/v1/rpc/register_weekly_vocabulary_agent`;

  const headers = {
    'apikey': anonKey,
    'Authorization': `Bearer ${anonKey}`,
    'Content-Type': 'application/json'
  };

  // 1. Invoke Register RPC (with optional confirmation)
  let regRes;
  try {
    const rpcBody = {
      p_agent_token: token.trim(),
      p_candidate: candidate
    };
    if (confirmation) {
      rpcBody.p_confirmation = confirmation;
    }

    const res = await fetchFn(rpcRegisterUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(rpcBody)
    });
    if (!res.ok) {
      const errText = await res.text();
      return {
        status: res.status === 401 ? 'UNAUTHORIZED' : 'ERROR',
        httpStatus: res.status,
        message: errText
      };
    }
    regRes = await res.json();
  } catch (err) {
    return {
      status: 'NETWORK_ERROR',
      message: err.message
    };
  }

  const allowedStatuses = [
    'REGISTERED_NEW', 'REGISTERED_REVISION', 'REGISTERED_CONFIRMED_REVISION',
    'NO_OP', 'NEEDS_CONFIRMATION', 'CONFIRMATION_STALE', 'REJECTED_CONFIRMATION',
    'REJECTED_INVALID', 'UNAUTHORIZED'
  ];
  if (!regRes || !allowedStatuses.includes(regRes.status)) {
    return {
      status: 'UNEXPECTED_RESPONSE',
      raw: regRes
    };
  }

  // If requires confirmation, stale, invalid or unauthorized, return immediately
  if (['NEEDS_CONFIRMATION', 'CONFIRMATION_STALE', 'REJECTED_CONFIRMATION', 'REJECTED_INVALID', 'UNAUTHORIZED'].includes(regRes.status)) {
    return regRes;
  }

  // 2. Perform Read-Back Verification for Successful Registrations
  let readBackSet;
  try {
    const rbRes = await fetchCurrentWeeklyEnglishSet({
      token,
      supabaseUrl,
      anonKey,
      fetchFn
    });
    if (rbRes.status !== 'OK' || !rbRes.currentSet) {
      return {
        status: 'READ_BACK_FAILED',
        httpStatus: rbRes.httpStatus,
        message: rbRes.message || `Invalid read-back response structure: ${JSON.stringify(rbRes)}`
      };
    }
    readBackSet = rbRes.currentSet;
  } catch (err) {
    return {
      status: 'READ_BACK_NETWORK_ERROR',
      message: err.message
    };
  }

  // 3. Fingerprint/idempotency verification (normalized)
  const verification = verifyReadBackMatch(candidate, readBackSet);
  if (!verification.ok) {
    return {
      status: 'READ_BACK_VERIFICATION_FAILED',
      reason: verification.reason,
      candidateSetId: candidate.testDate,
      readBackSet
    };
  }

  // 4. Source fidelity verification (exact prompt text)
  const fidelityCheck = verifySourceFidelity(candidate, readBackSet);
  if (!fidelityCheck.ok) {
    return {
      status: 'SOURCE_FIDELITY_VERIFICATION_FAILED',
      reason: fidelityCheck.reason,
      setId: regRes.setId,
      testDate: regRes.testDate || regRes.setId,
      revision: regRes.revision,
      itemCount: regRes.itemCount,
      contentFingerprint: regRes.contentFingerprint,
      readBackVerified: true,
      sourceFidelityVerified: false,
      sourceFidelityReason: fidelityCheck.reason,
      readBackSet
    };
  }

  return {
    status: regRes.status,
    setId: regRes.setId,
    testDate: regRes.testDate || regRes.setId,
    revision: regRes.revision,
    itemCount: regRes.itemCount,
    contentFingerprint: regRes.contentFingerprint,
    updatedAt: regRes.updatedAt,
    readBackVerified: true,
    sourceFidelityVerified: true,
    ...(spellingSuspects.length > 0 ? { spellingSuspectsConfirmed: spellingSuspects } : {})
  };
}

// ── CLI Handler ──────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  let candidatePath = null;
  let token = null;
  let supabaseUrl = process.env.SUPABASE_URL || null;
  let anonKey = process.env.SUPABASE_ANON_KEY || null;
  let confirmationPath = null;
  let confirmSpelling = false;
  let audit = false;
  let auditFilePath = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--candidate' && args[i + 1]) {
      candidatePath = args[++i];
    } else if (args[i] === '--token' && args[i + 1]) {
      token = args[++i];
    } else if (args[i] === '--url' && args[i + 1]) {
      supabaseUrl = args[++i];
    } else if (args[i] === '--key' && args[i + 1]) {
      anonKey = args[++i];
    } else if (args[i] === '--confirmation' && args[i + 1]) {
      confirmationPath = args[++i];
    } else if (args[i] === '--confirm-spelling') {
      confirmSpelling = true;
    } else if (args[i] === '--audit') {
      audit = true;
    } else if (args[i] === '--audit-file' && args[i + 1]) {
      auditFilePath = args[++i];
    }
  }

  token = resolveAgentToken({ token });

  // ── Survey mode: list every dictionary-unknown word, change nothing ──
  if (audit || auditFilePath) {
    let payload;
    let origin;
    if (auditFilePath) {
      try {
        payload = JSON.parse(readFileSync(auditFilePath, 'utf-8'));
      } catch (err) {
        console.error(`Failed to read audit JSON from ${auditFilePath}:`, err.message);
        process.exit(1);
      }
      origin = auditFilePath;
    } else {
      if (!token) {
        console.error(`--audit needs an agent token: pass --token, set WEEKLY_AGENT_TOKEN, or write it to ${DEFAULT_TOKEN_FILE}`);
        process.exit(1);
      }
      const remote = await fetchCurrentWeeklyEnglishSet({
        token,
        supabaseUrl: supabaseUrl || DEFAULT_SUPABASE_URL,
        anonKey: anonKey || DEFAULT_SUPABASE_ANON_KEY
      });
      if (remote.status !== 'OK' || !remote.currentSet) {
        console.log(JSON.stringify(remote, null, 2));
        process.exit(1);
      }
      payload = remote.currentSet;
      origin = 'remote';
    }

    const report = auditWeeklyPayload(payload);
    console.log(JSON.stringify({ ...report, origin }, null, 2));
    process.exit(report.status === 'AUDIT_CLEAN' ? 0 : 3);
  }

  if (!candidatePath) {
    console.error('Usage: node scripts/register-weekly-english-set.mjs --candidate <file.json> [--token <tok>] [--url <url>] [--key <key>] [--confirmation <file.json>] [--confirm-spelling]');
    console.error('       node scripts/register-weekly-english-set.mjs --audit [--token <tok>] [--url <url>] [--key <key>]');
    console.error('       node scripts/register-weekly-english-set.mjs --audit-file <backup-or-set.json>');
    process.exit(1);
  }

  let candidate;
  try {
    const raw = readFileSync(candidatePath, 'utf-8');
    candidate = JSON.parse(raw);
  } catch (err) {
    console.error(`Failed to read candidate JSON from ${candidatePath}:`, err.message);
    process.exit(1);
  }

  let confirmation = null;
  if (confirmationPath) {
    try {
      const raw = readFileSync(confirmationPath, 'utf-8');
      confirmation = JSON.parse(raw);
    } catch (err) {
      console.error(`Failed to read confirmation JSON from ${confirmationPath}:`, err.message);
      process.exit(1);
    }
  }

  const result = await executeIngestionFlow({
    candidate,
    token,
    supabaseUrl,
    anonKey,
    confirmation,
    confirmSpelling
  });

  console.log(JSON.stringify(result, null, 2));

  const isSuccess = [
    'REGISTERED_NEW',
    'REGISTERED_REVISION',
    'REGISTERED_CONFIRMED_REVISION',
    'NO_OP'
  ].includes(result.status) && result.readBackVerified === true && result.sourceFidelityVerified === true;

  if (isSuccess) {
    process.exit(0);
  } else {
    process.exit(2);
  }
}

if (process.argv[1] && process.argv[1].endsWith('register-weekly-english-set.mjs')) {
  main().catch(err => {
    console.error('Fatal execution error:', err);
    process.exit(1);
  });
}
