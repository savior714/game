/**
 * @fileoverview 수학 과목 엔진 - 문제 출제, 정답 평가, 진행률 관리
 * @module math/engine
 */

/* ═══════════════════════════════════
   상수
═══════════════════════════════════ */
const TOTAL              = 10;
const TIME_LIMIT         = 120;
const MIN_DATA           = 2;    // 난이도 조정 최소 시도 횟수(레벨별 판정용)
/** ProgressEngine 승급 임계값 — 수학만 다소 완화(빠른 승급) */
const MATH_DIFF_OPTS     = { upThreshold: 0.85, downThreshold: 0.75 };
const LAUNCH_STREAK      = 20;   // 연속 정답 → 로켓 발사
const STATS_KEY          = ProgressEngine.createStatsKey('math');
const MAX_WRONG_PATTERNS = 5;    // 기억할 최대 틀린 문제 수
const REINFORCE_PROB     = 0.45; // 틀린 문제 정확 재출제 확률
const RECENT_LIMIT       = 10;    // 최근 출제 문제 기억 수

const DIFF_LABELS = ['입문', '기초', '중급', '숙련', '마스터', '초월', '전설'];
const DIFF_COLORS = ['#aed581', '#66bb6a', '#4fc3f7', '#29b6f6', '#ffca28', '#ab47bc', '#ef5350'];

// 로켓이 이동할 수 있는 최대 bottom 픽셀
const ROCKET_MAX_BOTTOM = 330;
const DOMAIN_KEYS = ['+', '-', '×', '÷'];
const SUBJECT_NAME = 'math';

/* ═══════════════════════════════════
   게임 상태
═══════════════════════════════════ */
let currentQ      = 0;
let score         = 0;
let answer        = 0;
let answered      = false;
let timerInterval = null;
let timeLeft      = TIME_LIMIT;
let currentOp     = '+';

// 적응형 난이도
var streak        = 0;
var globalBoost   = 0;
var launching     = false;
var crashing      = false;

// 그물망 시스템
var netStreak     = 0;
var hasNet        = false;
const NET_STREAK  = 5;

// 강화학습: 틀린 문제 기억
let wrongPatterns = [];
let currentQData  = null; // { op, level, a, b, tag, isWeakness, skillId, isReinforcement }
let recentHistory = []; // 최근 5문제 정답 여부
let recentQuestions = []; // 최근 10문제 (중복 방지용 키)
let _lastQuestionKey = ''; // 직전 문제 키 (강화 복습 중복 경계용)

// 커리큘럼 스킬 숙달도 및 일일 목표 상태
let mathDailyGoal = null;
let mathMasteryMap = {};
let mathStreakState = null;

function initMathLearningLoop() {
  try {
    if (typeof MathEvidenceStore !== 'undefined' && typeof MathMasteryEngine !== 'undefined' && typeof MathSkills !== 'undefined') {
      const evidenceList = MathEvidenceStore.getEvidenceList();
      mathMasteryMap = MathMasteryEngine.computeAllSkillsMastery(MathSkills.MATH_SKILL_ORDER, evidenceList);
    }
    if (typeof MathDailyGoalEngine !== 'undefined') {
      if (typeof MathSkills !== 'undefined') {
        mathDailyGoal = MathDailyGoalEngine.initOrGetDailyGoal({
          masteryMap: mathMasteryMap,
          skillCatalog: MathSkills.MATH_SKILLS,
          skillOrder: MathSkills.MATH_SKILL_ORDER,
          preferredStartSkillId: typeof MathPlacement !== 'undefined' ? MathPlacement.getStartSkillId() : null,
        });
      }
      if (typeof MathDailyGoalEngine.initOrGetStreak === 'function') {
        mathStreakState = MathDailyGoalEngine.initOrGetStreak({ now: Date.now() });
      }
    }
  } catch (err) {
    console.warn('[MathEngine] Failed to init learning loop:', err);
  }
  if (typeof updateDailyGoalUI === 'function') {
    updateDailyGoalUI();
  }
}


/* ═══════════════════════════════════
   통계 (localStorage)
═══════════════════════════════════ */
function emptyStats() {
  return ProgressEngine.emptyStats(DOMAIN_KEYS);
}

let stats = loadStats();

function loadStats() {
  return ProgressEngine.loadStats(STATS_KEY, DOMAIN_KEYS);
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
   난이도 계산
═══════════════════════════════════ */
function getBaseDiffLevel(op) {
  return ProgressEngine.getBaseDiffLevel(stats, op, MIN_DATA, MATH_DIFF_OPTS);
}

function getDifficultyLevel(op) {
  return ProgressEngine.getDifficultyLevel(stats, op, MIN_DATA, globalBoost, recentHistory, MATH_DIFF_OPTS);
}

/* ═══════════════════════════════════
   연산 선택
═══════════════════════════════════ */
function pickOperation() {
  let addAtt = 0, subAtt = 0;
  Object.values(stats['+'].levels).forEach(l => { addAtt += l.attempts; });
  Object.values(stats['-'].levels).forEach(l => { subAtt += l.attempts; });
  const combined = addAtt + subAtt;
  const w = { '+': 0.45, '-': 0.35, '×': combined >= 8 ? 0.20 : 0, '÷': 0 };
  let multAtt = 0;
  Object.values(stats['×'].levels).forEach(l => { multAtt += l.attempts; });
  if (combined >= 8 && multAtt >= 8) {
    // 나눗셈은 곱셈을 여러 번 접한 뒤 소량 등장하고, 기존 비율은 비례 축소한다.
    ['+', '-', '×'].forEach(op => { w[op] *= 0.9; });
    w['÷'] = 0.10;
  }
  for (const op of DOMAIN_KEYS) {
    let opAtt = 0, opCorr = 0;
    Object.values(stats[op].levels).forEach(l => { opAtt += l.attempts; opCorr += l.correct; });
    if (opAtt >= MIN_DATA && opCorr / opAtt < 0.5) w[op] += 0.15;
  }
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const [op, wt] of Object.entries(w)) {
    r -= wt;
    if (r <= 0) return op;
  }
  return '+';
}

/* ═══════════════════════════════════
   문제 생성 및 패턴 분석
═══════════════════════════════════ */
function extractPatternTag(a, b, op) {
  if (op === '+') {
    const d1 = a % 10;
    const d2 = b % 10;
    const [min, max] = [Math.min(d1, d2), Math.max(d1, d2)];
    return `add_unit_${min}_${max}`;
  }
  if (op === '-') {
    return `sub_unit_${a % 10}_${b % 10}`;
  }
  if (op === '÷') {
    return `div_table_${b}`;
  }
  return 'basic';
}

function generateByPattern(op, level, tag) {
  let a, b, tries = 0;
  while (tries < 100) {
    const q = generateByOpLevel(op, level);
    if (q.tag === tag) return q;
    tries++;
  }
  return generateByOpLevel(op, level); // 실패 시 일반 생성 위임
}

function generateByOpLevel(op, level) {
  let a, b, result, tag;
  if (op === '+') {
    const maxSums = [10, 20, 40, 60, 100, 150, 200];
    const maxAs   = [5, 10, 20, 35, 70, 100, 150];
    const maxBs   = [5, 10, 15, 20, 40, 60, 80];
    a = Math.floor(Math.random() * maxAs[level]) + 1;
    b = Math.floor(Math.random() * Math.min(maxSums[level] - a, maxBs[level])) + 1;
    result = a + b;
    tag = extractPatternTag(a, b, op);
  } else if (op === '-') {
    const minAs = [3, 7, 15, 30, 60, 100, 150];
    const maxAs = [8, 20, 40, 80, 120, 160, 200];
    a = Math.floor(Math.random() * (maxAs[level] - minAs[level] + 1)) + minAs[level];
    b = Math.floor(Math.random() * (a - 1)) + 1;
    result = a - b;
    tag = extractPatternTag(a, b, op);
  } else if (op === '×') {
    const baseSets = [[2,5,10], [2,3,5,10], [2,3,4,5,6,7,8,9], [11,12,13,14,15], [16,17,18,19], [21,23,25,30], [31,37,43,47]];
    const bases = baseSets[level];
    a  = bases[Math.floor(Math.random() * bases.length)];
    const mult = level >= 3 ? Math.floor(Math.random() * 18) + 2 : Math.floor(Math.random() * 9) + 2;
    b = mult;
    result = a * b;
    tag = level >= 3 ? 'mult_complex' : 'mult_table';
  } else {
    const divisorSets = [
      [2, 3, 4, 5],
      [2, 3, 4, 5, 6],
      [2, 3, 4, 5, 6, 7, 8, 9],
      [2, 3, 4, 5, 6, 7, 8, 9],
      [2, 3, 4, 5, 6, 7, 8, 9],
      [2, 3, 4, 5, 6, 7, 8, 9],
      [2, 3, 4, 5, 6, 7, 8, 9],
    ];
    const divisors = divisorSets[Math.min(level, divisorSets.length - 1)];
    b = divisors[Math.floor(Math.random() * divisors.length)];
    if (level >= 3) {
      const maxQuotient = Math.floor(99 / b);
      result = Math.floor(Math.random() * (maxQuotient - 9)) + 10;
    } else {
      result = Math.floor(Math.random() * (level >= 2 ? 9 : 5)) + 1;
    }
    a = b * result;
    tag = extractPatternTag(a, b, op);
  }
  return { a, b, op, result, tag };
}

function _questionKey(candidate) {
  if (candidate && typeof candidate.problemKey === 'string' && candidate.problemKey) {
    return candidate.problemKey;
  }
  return [candidate.a, candidate.b].sort((a, b) => a - b).join(',') + candidate.op;
}

function _isPrimaryQuestionCandidateAllowed(candidate) {
  const key = _questionKey(candidate);
  if (candidate.isReinforcement) {
    // 강화 복습은 최근 10문항 중복 검사를 건너뛰되 직전 문제만은 반복하지 않는다.
    return key !== _lastQuestionKey;
  }
  return !recentQuestions.includes(key);
}

function _buildEmergencyQuestion() {
  const emergencyCandidates = [
    { a: 1, b: 1, op: '+', result: 2, tag: 'add_unit_1_1', level: 0 },
    { a: 1, b: 2, op: '+', result: 3, tag: 'add_unit_1_2', level: 0 },
  ];
  return emergencyCandidates.find(candidate => _questionKey(candidate) !== _lastQuestionKey);
}

function generateQuestion() {
  if (typeof MathAdaptiveSelector !== 'undefined' && typeof MathSkills !== 'undefined') {
    const candidate = MathAdaptiveSelector.selectNextQuestion({
      dailyGoalSkillId: mathDailyGoal ? mathDailyGoal.skillId : null,
      dailyGoalCompleted: mathDailyGoal ? Boolean(mathDailyGoal.completed) : false,
      masteryMap: mathMasteryMap,
      skillOrder: MathSkills.MATH_SKILL_ORDER,
      recentQuestions: recentQuestions,
      lastQuestionKey: _lastQuestionKey,
      wrongPatterns: wrongPatterns,
      reinforceProb: REINFORCE_PROB,
      rng: Math.random,
      MathSkills: MathSkills,
    });
    const level = getDifficultyLevel(candidate.op);
    return { ...candidate, level };
  }

  for (let tries = 0; tries < 20; tries++) {
    const candidate = _generateCandidate();
    if (_isPrimaryQuestionCandidateAllowed(candidate)) return candidate;
  }

  // 기본 중복 규칙을 20회 충족하지 못하면 최근 10문항 제한만 완화한다.
  // 직전 문제 반복 금지는 fallback의 최종 반환값까지 동일하게 유지한다.
  for (let fallbackTries = 0; fallbackTries < 20; fallbackTries++) {
    const fallback = _generateCandidate();
    if (_questionKey(fallback) !== _lastQuestionKey) return fallback;
  }

  // 난수 생성기가 계속 같은 문항만 반환해도 진행을 멈추거나 직전 문항을 반복하지 않는다.
  return _buildEmergencyQuestion();
}

function _generateCandidate() {
  // 1. 상세 패턴 약점 자가 치유 (30% 확률)
  if (Math.random() < 0.3) {
    let worstTag = null, minAcc = 2, tagOp = '+';
    ['+', '-'].forEach(op => {
      for (const [tag, s] of Object.entries(stats[op].weaknesses)) {
        // 상세 패턴(add_unit 등)에 대해서만 우선 처리
        if (!tag.includes('_unit_')) continue;
        const acc = s.attempts > 0 ? s.correct / s.attempts : 1;
        if (s.attempts >= 2 && acc < 0.75 && acc < minAcc) {
          minAcc = acc; worstTag = tag; tagOp = op;
        }
      }
    });

    if (worstTag) {
      const level = getDifficultyLevel(tagOp);
      const q = generateByPattern(tagOp, level, worstTag);
      return { ...q, isWeakness: true, level };
    }
  }

  // 2. 기존 틀린 문제를 정확히 재출제
  if (wrongPatterns.length > 0 && Math.random() < REINFORCE_PROB) {
    const p = wrongPatterns[Math.floor(Math.random() * wrongPatterns.length)];
    const result = typeof p.answerText === 'string' && p.answerText !== ''
      ? p.answerText
      : p.op === '+' ? p.a + p.b : p.op === '-' ? p.a - p.b : p.op === '×' ? p.a * p.b : p.a / p.b;
    return {
      a: p.a,
      b: p.b,
      op: p.op,
      result,
      tag: p.tag || extractPatternTag(p.a, p.b, p.op),
      level: p.level,
      isWeakness: true,
      isReinforcement: true,
    };
  }

  // 3. 일반 출제
  const op = pickOperation();
  const level = getDifficultyLevel(op);
  return { ...generateByOpLevel(op, level), level };
}

/* ═══════════════════════════════════
   보기 표시
═══════════════════════════════════ */

function askQuestion() {
  try {
    answered  = false;
    const q   = generateQuestion();
    answer    = q.result;
    currentOp = q.op;
    const skillId = q.skillId || (typeof MathSkills !== 'undefined' ? MathSkills.classifyMathSkill(q.a, q.b, q.op) : 'math.add.within_10');
    const qKey = _questionKey(q);
    currentQData = {
      op: q.op,
      level: q.level,
      a: q.a,
      b: q.b,
      tag: q.tag,
      isWeakness: q.isWeakness,
      skillId: skillId,
      curriculumRef: q.curriculumRef || '',
      isReinforcement: Boolean(q.isReinforcement),
      stem: q.stem || '',
      choices: Array.isArray(q.choices) ? q.choices.slice() : null,
      problemKey: qKey,
    };

    // 중복 방지 큐에 추가
    _lastQuestionKey = qKey;
    recentQuestions.push(qKey);
    if (recentQuestions.length > RECENT_LIMIT) recentQuestions.shift();

    document.getElementById('question').textContent = q.stem ? q.stem : `${q.a}  ${q.op}  ${q.b}  =  ?`;
    document.getElementById('feedback').textContent = q.isWeakness ? '🔥 약점 연산 도전!' : '';
    document.getElementById('feedback').className   = q.isWeakness ? 'weakness-highlight' : '';
    document.getElementById('next-btn').style.display = 'none';

    const choices   = Array.isArray(q.choices) && q.choices.length > 0
      ? q.choices
      : MathChoices.makeChoices(q.result, q.op, q.level, q.a, q.b);
    const container = document.getElementById('answer-buttons');
    container.innerHTML = '';
    choices.forEach(val => {
      const btn = document.createElement('button');
      btn.className   = 'answer-btn';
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
      console.error('[Math] Question error:', err);
    }
  }
}

/* ═══════════════════════════════════
   결과 기록
═══════════════════════════════════ */
function recordResult(correct, elapsed, meta) {
  const options = meta || {};
  const oldLevel = getDifficultyLevel(currentOp);

  // 1. 공통 레거시 결과 기록 (ProgressEngine)
  ProgressEngine.recordResultCore({
    stats, domainKey: currentOp, level: currentQData.level,
    tag: currentQData.tag, correct, elapsed,
    weaknessesKey: currentQData.tag,
  });

  // 2. 원시 학습 증거 저장 (Durable Raw Evidence)
  if (typeof MathEvidenceStore !== 'undefined') {
    try {
      MathEvidenceStore.appendEvidence({
        skillId: currentQData.skillId,
        problemKey: _questionKey(currentQData),
        op: currentOp,
        a: currentQData.a,
        b: currentQData.b,
        result: answer,
        answerText: typeof answer === 'string' ? answer : '',
        given: options.given === undefined || options.given === null ? null : options.given,
        givenText: typeof options.given === 'string' ? options.given : '',
        correct: correct,
        timedOut: options.timedOut === true,
        hintUsed: options.hintUsed === true,
        firstAttempt: true,
        attempts: 1,
        elapsedSeconds: elapsed,
        isWeakness: currentQData.isWeakness,
        isReinforcement: currentQData.isReinforcement,
      });
    } catch (e) {
      console.warn('[MathEngine] Failed to append learning evidence:', e);
    }
  }

  // 3. 스킬 숙달도 갱신 (Mastery Engine V1)
  if (typeof MathMasteryEngine !== 'undefined' && typeof MathEvidenceStore !== 'undefined') {
    try {
      const evidenceList = MathEvidenceStore.getEvidenceList();
      mathMasteryMap[currentQData.skillId] = MathMasteryEngine.computeSkillMastery(currentQData.skillId, evidenceList);
    } catch (e) {
      console.warn('[MathEngine] Failed to compute mastery:', e);
    }
  }

  // 4. 일일 스킬 목표 진행 및 멱등적 보상 지급 (Daily Goal Loop)
  if (typeof MathDailyGoalEngine !== 'undefined' && mathDailyGoal) {
    try {
      const goalRes = MathDailyGoalEngine.recordGoalProgress({
        goal: mathDailyGoal,
        skillId: currentQData.skillId,
        correct: correct,
        now: Date.now(),
      });

      if (goalRes.completedJustNow) {
        if (typeof MathDailyGoalEngine.initOrGetStreak === 'function') {
          mathStreakState = MathDailyGoalEngine.initOrGetStreak({ now: Date.now() });
        }
        const rewardSys = typeof RewardSystem !== 'undefined' ? RewardSystem : null;
        const claimRes = MathDailyGoalEngine.claimGoalReward({
          goal: mathDailyGoal,
          rewardSystem: rewardSys,
          now: Date.now(),
        });
        if (claimRes.success && typeof showDailyGoalCompletedFeedback === 'function') {
          showDailyGoalCompletedFeedback();
        }
      }
      if (typeof updateDailyGoalUI === 'function') {
        updateDailyGoalUI();
      }
    } catch (e) {
      console.warn('[MathEngine] Daily goal progress error:', e);
    }
  }

  // 과목별 고유 로직: 약점 극복 피드백
  const domainStats = stats[currentOp];
  const wStats = domainStats ? domainStats.weaknesses[currentQData.tag] : null;
  if (correct && currentQData.isWeakness && wStats && wStats.attempts >= 3 && wStats.correct / wStats.attempts >= 0.8) {
    showWeaknessClear();
  }

  saveStats();
  updateStreak(correct);

  // 보상·성장 기록은 공용 모듈 하나로 모은다 (과목마다 규칙이 어긋나지 않게).
  const newLevel = getDifficultyLevel(currentOp);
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

  // 틀린 문제 기록
  if (!correct) {
    wrongPatterns.unshift({
      op: currentOp,
      level: currentQData.level,
      a: currentQData.a,
      b: currentQData.b,
      tag: currentQData.tag,
      skillId: currentQData.skillId,
      answerText: typeof answer === 'string' ? answer : '',
      stem: currentQData.stem,
      choices: currentQData.choices,
      problemKey: currentQData.problemKey,
    });
    if (wrongPatterns.length > MAX_WRONG_PATTERNS) wrongPatterns.pop();
  } else {
    const idx = wrongPatterns.findIndex(p => p.problemKey === currentQData.problemKey);
    if (idx !== -1) wrongPatterns.splice(idx, 1);
  }
  recentHistory.push(correct);
  if (recentHistory.length > 5) recentHistory.shift();
}

function showWeaknessClear() {
  const fb = document.getElementById('feedback');
  fb.textContent = '✨ 약점 연산 정복! 정말 똑똑해요! ✨';
  fb.className = 'weakness-clear-message';
}

function refreshMathFromSync() {
  try {
    stats = loadStats();
    initMathLearningLoop();
    if (typeof updateDailyGoalUI === 'function') {
      updateDailyGoalUI();
    }
  } catch (e) {
    console.warn('[MathEngine] Sync refresh error:', e);
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('cloud-sync-complete', refreshMathFromSync);
  window.addEventListener('storage', (event) => {
    if (
      event
      && event.key
      && event.key !== STATS_KEY
      && event.key !== 'aiden_math_daily_goal_v1'
      && event.key !== 'aiden_math_streak_v1'
      && event.key !== 'aiden_math_goal_preference_v1'
      && event.key !== 'aiden_math_learning_evidence_v1'
    ) {
      return;
    }
    refreshMathFromSync();
  });
}