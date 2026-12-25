/**
 * 영어 과목 엔진 - 출제, 정답 판정, 단어 단계 기록 반영
 *
 * 단어마다 확인 단계(1 고르기, 2 빈칸, 3 직접 입력)를 기록합니다.
 * 단계 기록 자체는 stage-store.js가 맡고, 이 파일은 문제 만들기와
 * 한 판 문제 구성, 결과 반영을 맡습니다.
 */

// 단어 필드 접근자: [en, ko, icon, grade]
const wEn  = w => w[0];
const wKo  = w => w[1];
const wIco = w => w[2];
const wLv  = w => w[3]; // 맞는 학년 표시(출제 구분에 쓰지 않음)

/* ═══════════════════════════════════
   상수
═══════════════════════════════════ */
const TOTAL = 10;
const TIME_LIMITS = { choice: 20, spelling: 30, typing: 60 };
const TIME_LIMIT = TIME_LIMITS.choice; // 기본값. 문제마다 TIME_LIMITS를 씁니다.
const RECENT_LIMIT = 10;
const WEEKLY_RATIO = 0.6;
const REVIEW_CHANCE = 0.15;
let DOMAIN_KEYS = []; // words-loaded 이벤트 후 초기화

function initDomainKeys() {
  DOMAIN_KEYS = Object.keys(WORDS);
}
initDomainKeys();

/* ═══════════════════════════════════
   게임 상태
═══════════════════════════════════ */
let currentQ = 0;
let score = 0;
let answer = '';
let answered = false;
let currentCat = 'animals';
let currentWordData = null; // { cat, level, en, isWeakness, isWeekly, weeklyItemId, stageKey, stage, attempt }
let currentEntry = null;    // 지금 문제의 단어 항목
let currentAttempt = 'first'; // 'first' | 'retry'
let currentTimedOut = false;
let recentQuestions = [];   // 최근 출제 키(중복 방지 보조)
let wrongPatterns = [];     // 기존 코드 호환용 오답 목록
let weeklyTypeHistory = {}; // 기존 코드 호환용 유형 기록

/* ═══════════════════════════════════
   주간 단어 불러오기
═══════════════════════════════════ */
let weeklyWords = [];
if (typeof window !== 'undefined') {
  window.getWeeklyWords = () => weeklyWords;
  window.loadWeeklyWords = loadWeeklyWords;
}

function loadWeeklyWords() {
  if (typeof WeeklyVocabularyStore !== 'undefined' && typeof WeeklyVocabularyStore.getCurrentSet === 'function') {
    try {
      const canonical = WeeklyVocabularyStore.getCurrentSet();
      if (canonical && Array.isArray(canonical.items) && canonical.items.length > 0) {
        weeklyWords = canonical.items.map(it => {
          const w = it.word || it.answer || '';
          const desc = it.academyDescription !== undefined ? it.academyDescription : (it.prompt || '');
          return {
            weeklyItemId: it.itemId || it.id || null,
            word: w,
            academyDescription: desc,
            en: w,
            ko: it.ko || '',
            icon: it.icon || '',
          };
        });
        return;
      }
    } catch (e) { /* 저장소를 읽지 못하면 주간 단어 없이 진행합니다. */ }
  }
  // 예전 'englishWeeklyWords' 저장값은 읽지 않습니다(기존 주간 단어장 무시).
  weeklyWords = [];
}
loadWeeklyWords();

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('weekly-vocabulary-synced', () => { loadWeeklyWords(); });
}

/* ═══════════════════════════════════
   단어 항목과 단계 기록
═══════════════════════════════════ */
function stageStore() {
  return typeof EnglishStageStore !== 'undefined' ? EnglishStageStore : null;
}

function stageKeyFor(en, isWeekly) {
  const store = stageStore();
  if (store && typeof store.keyFor === 'function') return store.keyFor(en, isWeekly);
  return (isWeekly ? 'w:' : 'g:') + String(en || '').trim().toLowerCase();
}

function defaultRecord() {
  return { stage: 1, review: false, nextDir: 'ko2en', updatedAt: 0 };
}

function recordFor(key) {
  const store = stageStore();
  if (store && typeof store.getRecord === 'function') return store.getRecord(key);
  return defaultRecord();
}

function withRecord(entry) {
  const key = stageKeyFor(entry.en, entry.isWeekly);
  const rec = recordFor(key);
  entry.key = key;
  entry.stage = rec.stage;
  entry.review = rec.review === true;
  entry.needsReview = rec.needsReview === true;
  entry.nextDir = rec.nextDir === 'en2ko' ? 'en2ko' : 'ko2en';
  return entry;
}

/** 주간 시험에서 틀린 단어(needsReview)를 먼저 꺼내도록 가중치를 준다. */
function entryWeight(e) {
  return e.needsReview ? 20 : (4 - e.stage);
}

const GENERAL_ENTRIES = [];
(function buildGeneralEntries() {
  for (const [cat, data] of Object.entries(WORDS)) {
    for (const tuple of data.words) {
      GENERAL_ENTRIES.push({
        en: wEn(tuple), ko: wKo(tuple), icon: wIco(tuple), grade: wLv(tuple),
        cat, tuple, isWeekly: false, weeklyItemId: null,
      });
    }
  }
})();

function weeklyEntries() {
  const seen = new Set();
  const entries = [];
  for (const w of weeklyWords) {
    const en = String(w.en || w.word || '').trim();
    if (!en) continue;
    const lower = en.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    const meaning = weeklyMeaning(en, w);
    entries.push({
      en, ko: meaning, desc: w.academyDescription || '', icon: w.icon || '',
      grade: 0, cat: 'school', tuple: [en, meaning, w.icon || '', 0],
      isWeekly: true, weeklyItemId: w.weeklyItemId || null,
    });
  }
  return entries;
}

/** 주간 단어의 뜻: 한국어 뜻을 먼저 쓰고, 없으면 학원 설명을 씁니다. 단어 자체는 뜻으로 쓰지 않습니다. */
function weeklyMeaning(en, w) {
  for (const raw of [w.ko, w.academyDescription]) {
    const value = String(raw || '').trim();
    if (value && value.toLowerCase() !== en.toLowerCase()) return value;
  }
  return '';
}

/** 문제 본문으로 쓸 뜻·설명이 정답 단어와 다른지 확인합니다. */
function hasDistinctPrompt(entry) {
  const prompt = String(entry.ko || '').trim();
  const en = String(entry.en || '').trim();
  return prompt !== '' && prompt.toLowerCase() !== en.toLowerCase();
}

function hasShoppingDialogue(en) {
  if (typeof EnglishAdvancedQuestions === 'undefined') return false;
  const dialogues = EnglishAdvancedQuestions.SHOP_DIALOGUES || [];
  const lower = String(en || '').toLowerCase();
  return dialogues.some(d => d.answer.some(ans => String(ans).toLowerCase() === lower));
}

/** 비슷한 철자 구별 문제는 본문이 있고 철자가 비슷한 오답 3개를 실제로 만들 수 있을 때만 냅니다. */
function canUseMinimalPair(entry) {
  if (!hasDistinctPrompt(entry)) return false;
  if (typeof EnglishAdvancedQuestions === 'undefined' ||
      typeof EnglishAdvancedQuestions.minimalPairCandidates !== 'function') {
    return false;
  }
  return EnglishAdvancedQuestions.minimalPairCandidates(entry.en, WORDS, wEn).length >= 3;
}

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }
  return arr;
}

function pickWeightedDistinct(pool, count, usedKeys, weightOf) {
  const picked = [];
  const available = pool.filter(e => !usedKeys.has(stageKeyFor(e.en, e.isWeekly)));
  while (picked.length < count && available.length > 0) {
    let total = 0;
    for (const e of available) total += weightOf(withRecord(e));
    let r = Math.random() * total;
    let idx = 0;
    for (let i = 0; i < available.length; i++) {
      r -= weightOf(withRecord(available[i]));
      if (r <= 0) { idx = i; break; }
    }
    const [entry] = available.splice(idx, 1);
    picked.push(withRecord(entry));
    usedKeys.add(entry.key);
  }
  return picked;
}

/** 한 판(10문제) 구성을 만듭니다. 주간 단어 우선, 복습 단어는 가끔 섞습니다. */
function buildRoundQueue() {
  const used = new Set();
  const weekly = weeklyEntries();
  const weeklyTarget = weekly.length ? Math.min(weekly.length, Math.round(TOTAL * WEEKLY_RATIO)) : 0;
  const pickedWeekly = pickWeightedDistinct(weekly, weeklyTarget, used, entryWeight);
  const generalSlots = TOTAL - pickedWeekly.length;
  const reviewPool = GENERAL_ENTRIES.filter(e => recordFor(stageKeyFor(e.en, false)).review);
  const pickedGeneral = [];
  for (let i = 0; i < generalSlots; i++) {
    if (reviewPool.length && Math.random() < REVIEW_CHANCE) {
      const one = pickWeightedDistinct(reviewPool, 1, used, () => 1);
      if (one.length) { pickedGeneral.push(one[0]); continue; }
    }
    const one = pickWeightedDistinct(GENERAL_ENTRIES, 1, used, entryWeight);
    if (one.length) pickedGeneral.push(one[0]);
  }
  return shuffle([...pickedWeekly, ...pickedGeneral].map(e => withRecord(e)));
}

/* ═══════════════════════════════════
   보기 만들기
═══════════════════════════════════ */
// 뜻이 겹치는 짝. 보기에 같이 내보지 않고, 직접 입력 대신 빈칸 철자 문제로 냅니다.
const CONFUSABLE = {
  '주황색': ['주홍색'], '주홍색': ['주황색'],
    'orange': ['vermilion'], 'vermilion': ['orange'],
    '무지개': ['무지개색'], '무지개색': ['무지개'],
    // 같은 뜻을 가진 단어가 보기에 함께 나오면 정답이 둘인데 하나만 정답 처리되어
    // 아이가 틀린 영어로 공부하게 된다. 짝을 서로의 보기에서 뺀다.
    'sheep': ['amount'], 'amount': ['sheep'],
    'leg': ['bridge'], 'bridge': ['leg'],
    'speak': ['tell'], 'tell': ['speak'],
    'climb': ['rise'], 'rise': ['climb'],
    'take': ['receive'], 'receive': ['take'],
    'find': ['search'], 'search': ['find'],
    'fast': ['rapid'], 'rapid': ['fast'],
    'quiet': ['silent'], 'silent': ['quiet'],
    'certain': ['sure'], 'sure': ['certain'],
    'normal': ['usual'], 'usual': ['normal'],
    'author': ['writer'], 'writer': ['author'],
    'essay': ['writing'], 'writing': ['essay'],
    'idea': ['thought'], 'thought': ['idea'],
    'skill': ['technology'], 'technology': ['skill'],
    'fridge': ['refrigerator'], 'refrigerator': ['fridge'],
    'shoes': ['shoe'], 'shoe': ['shoes'],
    'socks': ['sock'], 'sock': ['socks'],
    'gloves': ['glove'], 'glove': ['gloves'],
    'boots': ['boot'], 'boot': ['boots'],
    'bike': ['bicycle'], 'bicycle': ['bike'],
    'plane': ['airplane'], 'airplane': ['plane'],
    // 뜻이 겹쳐 보기에 같이 나오면 정답이 둘이 되는 쌍. 서로의 보기에서 뺀다.
    'short': ['brief'], 'brief': ['short'],
    'journey': ['travel'], 'travel': ['journey'],
    'police': ['officer'], 'officer': ['police'],
    'doctor': ['dentist'], 'dentist': ['doctor'],
    'small': ['tiny'], 'tiny': ['small'],
    'relax': ['rest'], 'rest': ['relax'],
    'borrow': ['lend'], 'lend': ['borrow'],
    'shake': ['wave'], 'wave': ['shake'],
    'fall': ['drop'], 'drop': ['fall'],
    'create': ['build'], 'build': ['create'],
    'artist': ['painter'], 'painter': ['artist'],
  'town': ['village'], 'village': ['town'],
};

/** 뜻이 겹치는 짝이 있는 단어인지. 있으면 직접 입력 대신 빈칸 철자 문제로 냅니다. */
function isConfusablePaired(en) {
  const list = CONFUSABLE[String(en || '').toLowerCase()];
  return Array.isArray(list) && list.length > 0;
}

// 문장 빈칸의 일상 활동 틀에 안 어울리는 동사. 문장 유형을 쓰지 않고 빈칸으로 우회합니다.
const SENTENCE_AWKWARD = new Set([
  'die', 'love', 'hate', 'sleep', 'surround', 'happen', 'dream', 'hope',
  'want', 'prefer', 'believe', 'know', 'remember', 'forget', 'imagine',
  'surprise', 'matter', 'mean',
]);

function makeWordChoices(word, field, excludeValues) {
  const correctVal = word[field === 'en' ? 0 : 1];
  const confusable = CONFUSABLE;
  // 영어→한국어 보기(field 'ko')에서는 정답의 한국어 뜻으로 짝을 찾지 못하므로,
  // 영어 쌍을 한국어 뜻 쌍으로 환산해 함께 뺀다.
  const koOfEn = {};
  for (const e of GENERAL_ENTRIES) koOfEn[e.en] = e.ko;
  function synonymKoExcludes(en, field) {
    if (field !== 'ko') return [];
    const out = [];
    for (const key of Object.keys(confusable)) {
      if (key === en) continue;
      if ((confusable[key] || []).includes(en)) {
        const partnerKo = koOfEn[key];
        if (partnerKo) out.push(partnerKo);
      }
    }
    return out;
  }
  const exclude = new Set(confusable[correctVal] || []);
  for (const v of synonymKoExcludes(word[0], field)) exclude.add(String(v).toLowerCase());
  for (const v of excludeValues || []) exclude.add(String(v).toLowerCase());
  const pool = new Set();
  for (const e of GENERAL_ENTRIES) {
    const val = field === 'en' ? e.en : e.ko;
    if (val !== correctVal && !exclude.has(String(val).toLowerCase())) pool.add(val);
  }
  const unique = shuffle([...pool]);
  return shuffle([correctVal, ...unique.slice(0, 3)]);
}

// 빈칸 글자와 헷갈리기 쉬운 이웃 글자. 무작위 자음(q, x, z 등)은 배울 것이 없어
// 소리·모양이 비슷한 글자만 보기로 낸다.
const SPELLING_NEIGHBORS = {
  a: 'eoiu', e: 'aiou', i: 'eouy', o: 'aue', u: 'oea',
  b: 'pvd', c: 'ksg', d: 'tbg', f: 'vph', g: 'kcj', h: 'bkn', j: 'gzy',
  k: 'cgq', l: 'rmn', m: 'nwl', n: 'mrl', p: 'bd', q: 'cku', r: 'lmn',
  s: 'czx', t: 'dgn', v: 'fwb', w: 'vmu', x: 'ksz', y: 'ie', z: 'sjx',
};

function makeSpellingChoices(correct) {
  const key = correct.toLowerCase();
  const fallback = 'aeiou'.includes(key) ? 'aeiou' : 'bcdfghjklmnpqrstvwxyz';
  const wrong = shuffle((SPELLING_NEIGHBORS[key] || fallback).split('').filter(c => c !== key)).slice(0, 3);
  let guard = 0;
  while (wrong.length < 3 && guard++ < 100) {
    const c = fallback[Math.floor(Math.random() * fallback.length)];
    if (c !== key && !wrong.includes(c)) wrong.push(c);
  }
  return shuffle([key, ...wrong]);
}

/* ═══════════════════════════════════
   문제 만들기
═══════════════════════════════════ */
function buildQuestion(type, word, meta) {
  const cat = (meta && meta.cat) || 'animals';
  const en = wEn(word);
  const ko = wKo(word);
  const ico = wIco(word);
  let q;
  if (type === 'minimal_pair') {
    const choices = EnglishAdvancedQuestions.makeMinimalPairChoices(word, WORDS, wEn, () => makeWordChoices(word, 'en'));
    q = { type, ico, main: ko, hint: '비슷한 철자에 주목하세요!', answer: en, choices, word: en };
  } else if (type === 'sentence') {
    // 일상 활동 틀("Every day I _____ with my friends.")에 안 어울리는 동사는
    // 문장 유형을 쓰지 않고 빈칸 철자로 우회한다.
    if (SENTENCE_AWKWARD.has(String(en).toLowerCase())) {
      return buildQuestion('spelling', word, meta);
    }
    const sq = EnglishAdvancedQuestions.buildSentenceQuestion(word, cat, wEn, wKo, wIco);
    q = { type, ico: sq.ico, koHint: sq.koHint, sentenceLine: sq.sentenceLine, answer: en, choices: makeWordChoices(word, 'en'), word: en };
  } else if (type === 'shopping_dialogue') {
    const dialogues = EnglishAdvancedQuestions.SHOP_DIALOGUES || [];
    const matching = dialogues.filter(d => d.answer.some(ans => String(ans).toLowerCase() === String(en).toLowerCase()));
    if (!matching.length) {
      q = buildQuestion('sentence', word, meta);
    } else {
      const dialogue = matching[Math.floor(Math.random() * matching.length)];
      // 같은 대화문에서 정답이 여러 개면 다른 정답도 보기에서 뺍니다.
      const otherAnswers = dialogue.answer.filter(a => String(a).toLowerCase() !== en.toLowerCase());
      q = { type, id: dialogue.id, speaker: dialogue.speaker, ico, koHint: ko, line: dialogue.line, blank: true, answer: en, choices: makeWordChoices(word, 'en', otherAnswers), word: en };
    }
  } else if (type === 'typing') {
    q = { type, ico, main: ko, answer: en, word: en };
  } else if (type === 'spelling') {
    const numBlanks = en.length >= 5 && Math.random() < 0.5 ? 2 : 1;
    const validIndices = [];
    for (let k = 0; k < en.length; k++) {
      if (en[k] !== ' ') validIndices.push(k);
    }
    const blankIndices = [];
    const targetCount = Math.min(numBlanks, validIndices.length);
    let guard = 0;
    while (blankIndices.length < targetCount && guard++ < 100) {
      const candidate = validIndices[Math.floor(Math.random() * validIndices.length)];
      if (!blankIndices.includes(candidate)) blankIndices.push(candidate);
    }
    blankIndices.sort((a, b) => a - b);
    const blanks = blankIndices.map(idx => {
      const char = en[idx].toLowerCase();
      return { char, choices: makeSpellingChoices(char) };
    });
    q = { type, ico, hint: ko, answer: blanks.map(b => b.char).join(''), word: en, blankIndices, blanks };
  } else if (type === 'en2ko') {
    q = { type, ico, main: en, answer: ko, choices: makeWordChoices(word, 'ko'), word: en };
  } else {
    q = { type: 'kor2word', ico, main: ko, hint: null, answer: en, choices: makeWordChoices(word, 'en'), word: en };
  }
  q._wordEn = en;
  q._cat = cat;
  q._level = wLv(word);
  q.isWeekly = !!(meta && meta.isWeekly);
  return q;
}

/** 영어→뜻 방향은 정답이 한국어 뜻이므로 한국어 뜻이 있을 때만 낼 수 있습니다. */
function hasKoreanMeaning(entry) {
  return /[가-힣]/.test(String(entry.ko || ''));
}

function kindForEntryDefault(entry) {
  // 뜻·설명이 없으면 본문에 정답이 드러나지 않는 철자 문제만 냅니다.
  if (!hasDistinctPrompt(entry)) return 'spelling';
  if (entry.review) return 'kor2word';
  const specials = specialKindsFor(entry);
  if (specials.length && Math.random() < 0.4) {
    return specials[Math.floor(Math.random() * specials.length)];
  }
  if (entry.stage <= 1) {
    const store = stageStore();
    let dir = 'ko2en';
    if (store && typeof store.toggleDirection === 'function') {
      dir = store.toggleDirection(entry.key);
    } else if (Math.random() < 0.5) {
      dir = 'en2ko';
    }
    // 한국어 뜻이 없으면 영어→뜻 문제의 정답이 비거나 영어가 되어 풀 수 없습니다.
    if (dir === 'en2ko' && !hasKoreanMeaning(entry)) return 'kor2word';
    return dir === 'en2ko' ? 'en2ko' : 'kor2word';
  }
  if (entry.stage === 2) return 'spelling';
  // 뜻이 겹치는 짝이 있는 단어는 직접 입력으로 물으면 동의어 철자가 오답이 된다.
  // 빈칸 철자 문제는 글자 보기만 고르므로 그 문제가 없다.
  if (isConfusablePaired(entry.en)) return 'spelling';
  return 'typing';
}

/** 주간 단어의 특수 유형은 단어를 한 번 이상 확인한 뒤(stage 2부터) 자료가 받쳐 줄 때만 고릅니다.
 *  문장 유형은 주간 단어에 쓰지 않습니다. 주간 단어는 카테고리가 없어 `At school I use _____ .` 틀에
 *  동사·형용사가 명사 자리로 들어가면서 의미 없는 문장이 되기 때문입니다. */
function specialKindsFor(entry) {
  if (!entry.isWeekly || entry.stage < 2) return [];
  const kinds = [];
  if (canUseMinimalPair(entry)) kinds.push('minimal_pair');
  if (hasShoppingDialogue(entry.en)) kinds.push('shopping_dialogue');
  return kinds;
}

function _defaultPickQuestionType(level, entry) {
  return entry ? kindForEntryDefault(entry) : 'kor2word';
}
_defaultPickQuestionType.isEnglishDefault = true;
var pickQuestionType = _defaultPickQuestionType;
if (typeof window !== 'undefined') {
  window.pickQuestionType = pickQuestionType;
}

function forcedQuestionType(entry) {
  const picker = typeof window !== 'undefined' ? window.pickQuestionType : null;
  if (!picker || picker.isEnglishDefault || typeof picker !== 'function') return null;
  try {
    const result = picker(entry.stage, entry);
    return typeof result === 'string' && result ? result : null;
  } catch (e) {
    return null;
  }
}

function buildQuestionForEntry(entry) {
  const meta = { cat: entry.cat, isWeekly: entry.isWeekly };
  const forced = forcedQuestionType(entry);
  const kind = entry.review && !forced ? 'kor2word' : (forced || kindForEntryDefault(entry));
  const q = buildQuestion(kind, entry.tuple, meta);
  q._entryKey = entry.key;
  q._stage = entry.stage;
  q._review = entry.review;
  q.weeklyItemId = entry.weeklyItemId || null;
  return q;
}

function timeLimitForKind(kind) {
  if (kind === 'typing') return TIME_LIMITS.typing;
  if (kind === 'spelling') return TIME_LIMITS.spelling;
  return TIME_LIMITS.choice;
}

/* ═══════════════════════════════════
   기존 방식 출제 경로 (시험과 다른 코드에서 부릅니다)
═══════════════════════════════════ */
function _generateCandidate() {
  const weekly = weeklyEntries();
  let entry;
  if (weekly.length && Math.random() < WEEKLY_RATIO) {
    entry = withRecord(weekly[Math.floor(Math.random() * weekly.length)]);
  } else {
    entry = withRecord(GENERAL_ENTRIES[Math.floor(Math.random() * GENERAL_ENTRIES.length)]);
  }
  return buildQuestionForEntry(entry);
}

function generateQuestion() {
  let q = null;
  let tries = 0;
  while (tries < 20) {
    q = _generateCandidate();
    const key = q._entryKey || q._wordEn;
    tries++;
    if (!recentQuestions.includes(key) || tries >= 10) break;
  }
  const key = q._entryKey || q._wordEn;
  recentQuestions.push(key);
  while (recentQuestions.length > RECENT_LIMIT) recentQuestions.shift();
  return q;
}

/* ═══════════════════════════════════
   결과 반영
═══════════════════════════════════ */
function applyAttemptResult(entry, correct, opts) {
  const options = opts || {};
  if (!entry) return { stageBefore: 1, stageAfter: 1, review: false };
  const key = entry.key || stageKeyFor(entry.en, entry.isWeekly);
  const before = recordFor(key);
  const stageBefore = Number.isFinite(entry.stage) ? entry.stage : before.stage;
  const store = stageStore();
  if (!store || typeof store.applyFirstResult !== 'function') {
    return { stageBefore, stageAfter: stageBefore, review: entry.review === true };
  }
  const isCorrect = correct === true && !options.timedOut;
  let rec;
  if (options.attempt === 'retry') {
    rec = store.applyRetryResult(key, isCorrect, stageBefore, entry.review === true);
  } else {
    rec = store.applyFirstResult(key, isCorrect, entry.review === true);
  }
  return { stageBefore, stageAfter: rec.stage, review: rec.review === true };
}

function recordResult(correct, elapsed) {
  if (!currentEntry) return null;
  const outcome = applyAttemptResult(currentEntry, correct, {
    attempt: currentAttempt,
    timedOut: currentTimedOut,
  });
  if (currentAttempt === 'first') {
    const ok = correct === true && !currentTimedOut;
    // 보상·성장 기록은 공용 모듈 하나로 모은다. 재출제는 집계하지 않는다.
    if (typeof LearningReward !== 'undefined') {
      LearningReward.recordAnswer({ subject: 'english', correct: ok, firstAttempt: true });
    }
    if (!ok) {
      wrongPatterns.unshift({
        cat: currentCat, level: currentWordData ? currentWordData.level : 0,
        en: currentEntry.en, isWeekly: currentEntry.isWeekly,
        weeklyItemId: currentEntry.weeklyItemId || null,
      });
      while (wrongPatterns.length > 20) wrongPatterns.pop();
    }
  }
  if (currentAttempt === 'first' && currentEntry.needsReview) {
    const store = stageStore();
    if (store && typeof store.consumeNeedsReview === 'function') {
      store.consumeNeedsReview(currentEntry.key);
    }
  }
  return outcome;
}

if (typeof window !== 'undefined') {
  window.EnglishEngine = {
    buildQuestion,
    buildQuestionForEntry,
    buildRoundQueue,
    generateQuestion,
    applyAttemptResult,
    timeLimitForKind,
    makeWordChoices,
    TIME_LIMITS,
    TOTAL,
  };
}

