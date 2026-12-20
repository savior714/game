/**
 * @fileoverview 국어 과목 엔진 - 문제 출제, 정답 평가, 진행률 관리
 * @module korean/engine
 */

/**
 * 국어 문제 데이터
 * @typedef {Array} KoreanQuestion
 * @property {string} 0 - 질문
 * @property {string} 1 - 정답
 * @property {string[]} 2 - 보기 배열
 * @property {number} 3 - 난이도 레벨 (0-6)
 * @property {string} 4 - 태그
 */

/* ═══════════════════════════════════
   데이터베이스: [질문, 정답, 보기들, 레벨, 태그]
   카테고리: spelling, antonym, honorific
   태그 예시: spelling_basic, spelling_complex, antonym_basic, antonym_abstract, hon_particle, hon_term
   ※ 실제 데이터는 korean/data/words.json에서 동적 로드됨
══════════════════════════════════ */

// DB getter: window.WORDS를 참조 (words-loaded 이벤트 후 사용)
function getDB() {
  return window.WORDS || {};
}

/* ═══════════════════════════════════
   상수 및 상태
══════════════════════════════════ */
const TOTAL              = 10;
const TIME_LIMIT         = 120;
const MIN_DATA           = 2;
const SUBJECT_DIFF_OPTS  = { upThreshold: 0.85, downThreshold: 0.75 };
const LAUNCH_STREAK      = 20;
const STATS_KEY          = ProgressEngine.createStatsKey('korean');
const MAX_WRONG_PATTERNS = 5;
const REINFORCE_PROB     = 0.45;
const RECENT_LIMIT       = 10;
const ROCKET_MAX_BOTTOM  = 330;

const DIFF_LABELS = ['입문', '기초', '중급', '숙련', '마스터', '초월', '전설'];
const DIFF_COLORS = ['#aed581', '#66bb6a', '#4fc3f7', '#29b6f6', '#ffca28', '#ab47bc', '#ef5350'];
const SUBJECT_NAME = 'korean';
// 주제 목록은 데이터 파일(words.json)이 소유한다. 데이터가 아직 없을 때만 기존 목록을 쓴다.
const LEGACY_DOMAIN_KEYS = ['spelling', 'antonym', 'honorific'];
function domainKeys() {
  const db = getDB();
  const keys = db && typeof db === 'object' ? Object.keys(db) : [];
  return keys.length > 0 ? keys : LEGACY_DOMAIN_KEYS;
}

let currentQ      = 0;
let score         = 0;
let answer        = '';
let answered      = false;
let timerInterval = null;
let timeLeft      = TIME_LIMIT;
let currentCat    = 'spelling';

var streak        = 0;
var globalBoost   = 0;
var launching     = false;
var crashing      = false;
var netStreak     = 0;
var hasNet        = false;
const NET_STREAK  = 5;
let wrongPatterns = [];
let currentQData  = null; // { cat, level, tag, isWeakness }
let recentHistory = []; // 최근 5문제 정답 여부
let recentQuestions = []; // 최근 10문제 (중복 방지용 키)

/* ═══════════════════════════════════
   통계 (localStorage)
══════════════════════════════════ */
function emptyStats() {
  return ProgressEngine.emptyStats(domainKeys());
}

let stats = loadStats();

function loadStats() {
  return ProgressEngine.loadStats(STATS_KEY, domainKeys());
}

/** 데이터 로드 뒤 주제 목록과 통계를 다시 맞춘다. 기존 주제의 기록은 보존된다. */
function refreshDomainStats() {
  stats = loadStats();
  if (typeof GrowthVisualizer !== 'undefined' && typeof GrowthVisualizer.registerDomainKeys === 'function') {
    GrowthVisualizer.registerDomainKeys(SUBJECT_NAME, domainKeys());
  }
}

function saveStats() {
  ProgressEngine.saveStats(STATS_KEY, stats);
}

function resetStats() {
  stats = emptyStats();
  saveStats();
  renderStatsTable();
}

/* ═══════════════════════════════════
   난이도 및 문제 생성 로직
══════════════════════════════════ */
function subjectDiffOpts() {
  const guardianBaseLevel = ProgressEngine.loadGuardianBaseLevel('korean');
  return guardianBaseLevel === null
    ? SUBJECT_DIFF_OPTS
    : Object.assign({}, SUBJECT_DIFF_OPTS, { guardianBaseLevel });
}

function getBaseDiffLevel(cat) {
  return ProgressEngine.getBaseDiffLevel(stats, cat, MIN_DATA, subjectDiffOpts());
}

function getDifficultyLevel(cat) {
  return ProgressEngine.getDifficultyLevel(stats, cat, MIN_DATA, globalBoost, recentHistory, subjectDiffOpts());
}

function pickCategory() {
  const db = getDB();
  const cats = Object.keys(db);
  const w = {};
  for (const cat of cats) {
    w[cat] = 1.0;
    let totalAtt = 0, totalCorr = 0;
    Object.values(stats[cat].levels).forEach(l => { totalAtt += l.attempts; totalCorr += l.correct; });
    if (totalAtt >= MIN_DATA && totalCorr / totalAtt < 0.6) w[cat] += 0.5;
  }
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const [cat, wt] of Object.entries(w)) {
    r -= wt;
    if (r <= 0) return cat;
  }
  return cats[0];
}

function generateQuestion() {
  let q = null;
  let tries = 0;

  while (tries < 20) {
    const candidate = _generateCandidate();
    const key = candidate.data[0]; // 질문 텍스트
    
    // 가용 문제 수가 적은 경우를 위한 동적 버퍼 크기 조절
    const db = getDB();
    const pool = db[candidate.cat].filter(item => item[3] === candidate.level);
    const limit = Math.min(RECENT_LIMIT, Math.floor(pool.length / 2));
    
    const slice = recentQuestions.slice(-limit);
    if (!slice.includes(key) || pool.length <= 1) {
      q = candidate;
      break;
    }
    tries++;
  }
  
  if (!q) q = _generateCandidate();
  return q;
}

function _generateCandidate() {
  const db = getDB();
  // 1. 태그 기반 약점 강화 (30% 확률로 가장 낮은 정답률 태그에서 추출)
  if (Math.random() < 0.3) {
    let worstTag = null, minAcc = 2;
    domainKeys().forEach(c => {
      if (!stats[c]) return;
      for (const [tag, s] of Object.entries(stats[c].weaknesses)) {
        const acc = s.attempts > 0 ? s.correct / s.attempts : 1;
        if (s.attempts >= 2 && acc < 0.7 && acc < minAcc) {
          minAcc = acc; worstTag = { cat: c, tag };
        }
      }
    });

    if (worstTag) {
      const pool = db[worstTag.cat].filter(q => q[4] === worstTag.tag);
      if (pool.length > 0) {
        const item = pool[Math.floor(Math.random() * pool.length)];
        return { cat: worstTag.cat, level: item[3], data: item, isWeakness: true };
      }
    }
  }

  // 2. 기존 틀린 패턴 (LIFO)
  if (wrongPatterns.length > 0 && Math.random() < REINFORCE_PROB) {
    const p = wrongPatterns[Math.floor(Math.random() * wrongPatterns.length)];
    const pool = db[p.cat].filter(q => q[3] === p.level);
    const item = pool.length > 0
      ? pool[Math.floor(Math.random() * pool.length)]
      : (QuestionPool.pickClosestLevelItem(db[p.cat], p.level) || db[p.cat][0]);
    return { cat: p.cat, level: item[3], data: item };
  }

  // 3. 일반 적응형 출제: 요청 단계에 문항이 없으면 실제로 고른 문항의 단계를 기록한다.
  const cat   = pickCategory();
  const requestedLevel = getDifficultyLevel(cat);
  const pool  = db[cat].filter(q => q[3] === requestedLevel);
  const item  = pool.length > 0
    ? pool[Math.floor(Math.random() * pool.length)]
    : (QuestionPool.pickClosestLevelItem(db[cat], requestedLevel) || db[cat][0]);
  return { cat, level: item[3], data: item };
}

function askQuestion() {
  try {
    answered = false;
    const q = generateQuestion();
    currentCat = q.cat;
    currentQData = { cat: q.cat, level: q.level, tag: q.data[4], isWeakness: q.isWeakness };

    const [qText, qAns, qChoices, qLv, qTag] = q.data;
    answer = qAns; // 정답 데이터 (String)

    // 중복 방지 큐에 추가
    recentQuestions.push(qText);
    if (recentQuestions.length > RECENT_LIMIT) recentQuestions.shift();

    document.getElementById('question').textContent = qText;
    document.getElementById('feedback').textContent = q.isWeakness ? '🔥 약점 집중 도전!' : '';
    document.getElementById('feedback').className   = q.isWeakness ? 'weakness-highlight' : '';
    document.getElementById('next-btn').style.display = 'none';

    const container = document.getElementById('answer-buttons');
    container.innerHTML = '';
    const choices = [...qChoices].sort(() => Math.random() - 0.5);
    choices.forEach(val => {
      const btn = document.createElement('button');
      btn.className = 'answer-btn';
      btn.textContent = val;
      btn.addEventListener('click', () => checkAnswer(val, btn));
      container.appendChild(btn);
    });
    document.getElementById('q-count').textContent = currentQ + 1;
    startTimer();
  } catch (err) {
    if (typeof QuizUICore !== 'undefined' && QuizUICore.handleQuestionError) {
      QuizUICore.handleQuestionError(err);
    } else {
      console.error('[Korean] Question error:', err);
    }
  }
}

function recordResult(correct, elapsed) {
  const oldLevel = getDifficultyLevel(currentCat);

  // 공통 결과 기록
  ProgressEngine.recordResultCore({
    stats, domainKey: currentCat, level: currentQData.level,
    tag: currentQData.tag, correct, elapsed,
    weaknessesKey: currentQData.tag,
  });

  // 과목별 고유 로직: 약점 극복 피드백
  const domainStats = stats[currentCat];
  const wStats = domainStats ? domainStats.weaknesses[currentQData.tag] : null;
  if (correct && currentQData.isWeakness && wStats.attempts >= 3 && wStats.correct / wStats.attempts >= 0.8) {
    showWeaknessClear(); // 약점 극복 시각적 피드백
  }

  saveStats();
  updateStreak(correct);

  // 보상·성장 기록은 공용 모듈 하나로 모은다 (과목마다 규칙이 어긋나지 않게).
  const newLevel = getDifficultyLevel(currentCat);
  LearningReward.recordAnswer({
    subject: SUBJECT_NAME,
    correct: correct,
    firstAttempt: true,
    oldLevel: oldLevel,
    newLevel: newLevel,
  });

  // 그물망 시스템
  if (correct) {
    netStreak++;
    if (netStreak >= NET_STREAK && !hasNet) {
      hasNet = true; netStreak = 0; showNetBanner();
    }
  } else {
    netStreak = 0;
  }

  // 틀린 패턴 기록
  if (!correct) {
    wrongPatterns.unshift({ cat: currentCat, level: currentQData.level });
    if (wrongPatterns.length > MAX_WRONG_PATTERNS) wrongPatterns.pop();
  } else {
    const idx = wrongPatterns.findIndex(p => p.cat === currentCat && p.level === currentQData.level);
    if (idx !== -1) wrongPatterns.splice(idx, 1);
  }
  recentHistory.push(correct);
  if (recentHistory.length > 5) recentHistory.shift();
}

function showWeaknessClear() {
  const fb = document.getElementById('feedback');
  fb.textContent = '✨ 약점 극복 완료! 대단해요! ✨';
  fb.className = 'weakness-clear-message';
}
