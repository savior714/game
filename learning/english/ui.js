/* ═══════════════════════════════════
   영어 게임 화면 - 문제 표시, 답 확인, 한 판 흐름, 캐릭터 성장 표시
═══════════════════════════════════ */
const DOM = {};

function initDOMCache() {
  DOM.qScore    = document.getElementById('q-score');
  DOM.qCount    = document.getElementById('q-count');
  DOM.feedback  = document.getElementById('feedback');
  DOM.nextBtn   = document.getElementById('next-btn');
  DOM.gameArea  = document.getElementById('game-area');
  DOM.resultScreen = document.getElementById('result-screen');
  DOM.stars     = document.getElementById('stars');
  DOM.resultTitle = document.getElementById('result-title');
  DOM.resultMsg = document.getElementById('result-msg');
  DOM.answerBtns = document.getElementById('answer-buttons');
  DOM.question  = document.getElementById('question');
  DOM.charEmoji = document.getElementById('char-emoji');
  DOM.charName  = document.getElementById('char-name');
  DOM.charBar   = document.getElementById('char-bar-fill');
  DOM.charPanel = document.getElementById('char-panel');
}

/* ═══════════════════════════════════
   상태
═══════════════════════════════════ */
let seqBlanks = null;
let seqStep = 0;
let seqFilled = [];
let uiQuestionKind = 'mc'; // 'mc' | 'typing' | 'spelling'
let currentTimeLimit = TIME_LIMITS.choice;
let currentAnswerDisplay = '';
let roundQueue = [];
let queueIndex = 0;

const timerCore = QuizUICore.createTimerCore({
  getTimeLimit: () => currentTimeLimit,
  getTimeLeft: () => timeLeft,
  setTimeLeft: (v) => { timeLeft = v; },
  getTimerInterval: () => timerInterval,
  setTimerInterval: (id) => { timerInterval = id; },
  onTimeout: () => timeOut(),
  useGameCardDanger: true,
});

/* 타이머 상태는 엔진이 들고 있습니다. */
let timeLeft = TIME_LIMITS.choice;
let timerInterval = null;

function startTimer() {
  timerCore.startTimer();
}

function stopTimer() {
  timerCore.stopTimer();
}

function updateTimerUI() {
  timerCore.updateTimerUI();
}

/* ═══════════════════════════════════
   공통 표시 도움말
═══════════════════════════════════ */
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderTaskPrompt(text, icon = '👉') {
  return `<div class="q-hint"><strong>${icon} ${escapeHtml(text)}</strong></div>`;
}

function renderChoiceBtns(choices) {
  const container = DOM.answerBtns || document.getElementById('answer-buttons');
  container.className = 'answer-buttons';
  container.innerHTML = '';
  choices.forEach(val => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'answer-btn btn-hidden';
    btn.textContent = val;
    container.appendChild(btn);
    setTimeout(() => btn.classList.remove('btn-hidden'), 10);
  });
}

function questionIconHtml(q) {
  const icon = q.ico || '';
  if (icon && (icon.startsWith('./') || icon.endsWith('.png'))) {
    return `<img src="${escapeHtml(icon)}" class="q-img" alt="question-icon">`;
  }
  return icon ? `<span class="q-emoji">${escapeHtml(icon)}</span>` : '';
}

function spawnConfetti() {
  if (typeof ParticlePool === 'undefined' || !ParticlePool.acquire) return;
  const items = ['🎉', '🌟', '✨', '🎊', '⭐', '🍬', '🎈'];
  for (let i = 0; i < 8; i++) {
    setTimeout(() => {
      const el = ParticlePool.acquire('confetti-emoji');
      if (!el) return;
      el.textContent = items[Math.floor(Math.random() * items.length)];
      el.style.left = Math.random() * 100 + 'vw';
      el.style.top = '-40px';
      el.style.animationDuration = (1 + Math.random()) + 's';
      el._confettiTimeout = setTimeout(() => {
        el.style.display = 'none';
        ParticlePool.release(el);
      }, 2500);
    }, i * 100);
  }
}

/* ═══════════════════════════════════
   캐릭터 성장 표시
═══════════════════════════════════ */
const CHAR_STAGES = [
  {
    pct: 0, name: '알',
    img: './assets/characters/egg.webp',
  },
  {
    pct: 15, name: '아기 부엉이',
    img: './assets/characters/baby.webp',
  },
  {
    pct: 35, name: '어린 부엉이',
    img: './assets/characters/juvenile.webp',
  },
  {
    pct: 60, name: '어른 부엉이',
    img: './assets/characters/adult.webp',
  },
  {
    pct: 90, name: '부엉이 선생님',
    img: './assets/characters/teacher.webp',
  },
];

/**
 * 이번 주 성장률(%): 지금 주간 세트의 단어만 셈한다.
 * 단어당 단계 1이면 0점, 단계 3이면 만점이므로 새 주 단어로 바뀌면
 * 자동으로 0%(알)부터 다시 자라기 시작한다. 주간 세트가 아직 없으면 0%.
 */
function weeklyGrowthPercent() {
  const wvs = typeof WeeklyVocabularyStore !== 'undefined' ? WeeklyVocabularyStore : null;
  const store = typeof EnglishStageStore !== 'undefined' ? EnglishStageStore : null;
  if (!wvs || typeof wvs.getCurrentSet !== 'function') return 0;
  if (!store || typeof store.getRecord !== 'function' || typeof store.keyFor !== 'function') return 0;
  let set = null;
  try { set = wvs.getCurrentSet(); } catch (e) { return 0; }
  const items = set && Array.isArray(set.items) ? set.items : [];
  const seen = new Set();
  let earned = 0;
  let slots = 0;
  for (const it of items) {
    const word = String((it && (it.word || it.answer)) || '').trim().toLowerCase();
    if (!word || seen.has(word)) continue;
    seen.add(word);
    let stage = 1;
    try { stage = store.getRecord(store.keyFor(word, true)).stage; } catch (e) { stage = 1; }
    if (!(stage >= 1 && stage <= 3)) stage = 1;
    earned += stage - 1;
    slots += 2;
  }
  return slots > 0 ? Math.round((earned / slots) * 100) : 0;
}

function charStageFor(pct) {
  let stage = CHAR_STAGES[0];
  let next = null;
  for (let i = 0; i < CHAR_STAGES.length; i++) {
    if (pct >= CHAR_STAGES[i].pct) {
      stage = CHAR_STAGES[i];
      next = CHAR_STAGES[i + 1] || null;
    }
  }
  return { stage, next };
}

function updateCharacter(bounce) {
  const done = weeklyGrowthPercent();
  const { stage, next } = charStageFor(done);
  if (DOM.charEmoji) DOM.charEmoji.innerHTML = `<img src="${stage.img}" alt="${stage.name}">`;
  if (DOM.charName) DOM.charName.textContent = stage.name;
  if (DOM.charBar) {
    let pct = 100;
    if (next) {
      const span = next.pct - stage.pct;
      pct = span > 0 ? Math.round(((done - stage.pct) / span) * 100) : 100;
    }
    DOM.charBar.style.width = Math.max(0, Math.min(100, pct)) + '%';
  }
  if (bounce && DOM.charPanel) {
    DOM.charPanel.classList.remove('char-bounce');
    void DOM.charPanel.offsetWidth;
    DOM.charPanel.classList.add('char-bounce');
  }
}

/* ═══════════════════════════════════
   순차 빈칸 표시
═══════════════════════════════════ */
function renderSeqWord() {
  const { word, blankIndices, blanks } = seqBlanks;
  let html = '';
  for (let k = 0; k < word.length; k++) {
    const bPos = blankIndices.indexOf(k);
    if (bPos === -1) {
      html += `<span class="sl">${escapeHtml(word[k])}</span>`;
    } else if (seqFilled[bPos] != null) {
      html += `<span class="sl sl-filled">${escapeHtml(seqFilled[bPos])}</span>`;
    } else if (bPos === seqStep) {
      html += `<span class="sl sl-active">&nbsp;</span>`;
    } else {
      html += `<span class="sl sl-dim">&nbsp;</span>`;
    }
  }
  const seqWord = document.getElementById('seq-word');
  if (seqWord) seqWord.innerHTML = html;
  const progress = document.getElementById('seq-progress');
  if (progress && blanks.length > 1) {
    progress.textContent = `${Math.min(seqStep + 1, blanks.length)} / ${blanks.length}번째 빈칸`;
  }
}

function renderSeqWordComplete() {
  const html = [...seqBlanks.word].map(ch => `<span class="sl sl-filled">${escapeHtml(ch)}</span>`).join('');
  const seqWord = document.getElementById('seq-word');
  if (seqWord) seqWord.innerHTML = html;
}

/* ═══════════════════════════════════
   문제 표시
═══════════════════════════════════ */
const _defaultGenerateQuestion = generateQuestion;

function entryFromQuestion(q) {
  const en = String(q._wordEn || q.word || q.answer || '');
  const isWeekly = q.isWeekly === true;
  const pools = isWeekly ? weeklyEntries() : GENERAL_ENTRIES;
  const found = pools.find(e => e.en.toLowerCase() === en.toLowerCase());
  if (found) return withRecord(Object.assign({}, found));
  const meaning = q.type === 'en2ko' ? q.main : (q.koHint || q.hint || q.main || '');
  return withRecord({
    en, ko: meaning, icon: q.ico || '', grade: q._level || 0,
    cat: q._cat || 'school', tuple: [en, meaning, q.ico || '', q._level || 0],
    isWeekly, weeklyItemId: q.weeklyItemId || null,
  });
}

function askQuestion() {
  answered = false;
  currentAttempt = 'first';
  currentTimedOut = false;
  uiQuestionKind = 'mc';
  seqBlanks = null;
  seqStep = 0;
  seqFilled = [];
  let q;
  const forcedGenerate = (typeof window !== 'undefined' && window.generateQuestion
    && window.generateQuestion !== _defaultGenerateQuestion)
    ? window.generateQuestion
    : null;
  if (forcedGenerate) {
    q = forcedGenerate();
    currentEntry = entryFromQuestion(q);
    if (q._isRetry) currentAttempt = 'retry';
  } else {
    if (queueIndex >= roundQueue.length) {
      roundQueue = buildRoundQueue();
      queueIndex = 0;
    }
    const queued = roundQueue[queueIndex++];
    currentEntry = queued;
    if (queued && queued._isRetry) currentAttempt = 'retry';
    q = buildQuestionForEntry(currentEntry);
  }

  currentCat = q._cat;
  currentWordData = {
    cat: q._cat, level: q._level, en: q._wordEn,
    isWeakness: false, isWeekly: q.isWeekly, weeklyItemId: q.weeklyItemId || null,
    stageKey: currentEntry.key, stage: currentEntry.stage, attempt: currentAttempt,
  };
  answer = q.answer;
  currentAnswerDisplay = q.type === 'spelling' ? currentEntry.en : q.answer;
  currentTimeLimit = timeLimitForKind(q.type === 'spelling' ? 'spelling' : q.type);

  (DOM.qCount || document.getElementById('q-count')).textContent = Math.min(currentQ + 1, TOTAL);
  const fbEl = DOM.feedback || document.getElementById('feedback');
  fbEl.textContent = '';
  fbEl.className = '';
  (DOM.nextBtn || document.getElementById('next-btn')).style.display = 'none';

  const qEl = DOM.question || document.getElementById('question');
  const iconHtml = questionIconHtml(q);
  const isLong = (q.word && q.word.length > 10) || (q.main && q.main.length > 10);
  const longClass = isLong ? ' q-long' : '';
  const mainLongClass = (q.main && q.main.length > 10) ? ' q-long' : '';
  const answerBtns = DOM.answerBtns || document.getElementById('answer-buttons');

  if (q.blanks) {
    uiQuestionKind = 'spelling';
    seqBlanks = q;
    qEl.innerHTML =
      renderTaskPrompt('빈칸에 들어갈 알파벳을 골라요', '🧩') +
      iconHtml +
      (q.hint ? `<div class="q-mini">뜻: ${escapeHtml(q.hint)}</div>` : '') +
      `<div class="q-blanked${longClass}" id="seq-word"></div>` +
      (q.blanks.length > 1 ? `<div class="q-mini" id="seq-progress">1 / ${q.blanks.length}번째 빈칸</div>` : '');
    renderSeqWord();
    renderChoiceBtns(q.blanks[0].choices);
  } else if (q.type === 'typing') {
    uiQuestionKind = 'typing';
    qEl.innerHTML =
      renderTaskPrompt('뜻을 보고 영어 단어를 직접 써요', '✍️') +
      iconHtml +
      `<div class="q-main${mainLongClass}">${escapeHtml(q.main)}</div>`;
    answerBtns.className = 'answer-buttons answer-buttons--typing';
    answerBtns.innerHTML =
      `<input type="text" class="typing-input" id="typing-input" autocomplete="off" spellcheck="false" placeholder="영어 단어 쓰기" aria-label="영어 답 입력">` +
      `<button type="button" class="typing-submit" id="typing-submit">확인</button>`;
    const inp = document.getElementById('typing-input');
    const submit = () => checkTypingAnswer(inp.value);
    document.getElementById('typing-submit').addEventListener('click', submit);
    inp.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
    setTimeout(() => inp.focus(), 50);
  } else if (q.type === 'sentence' || q.type === 'shopping_dialogue') {
    const rawLine = q.sentenceLine || q.line || '';
    const parts = rawLine.split('_____');
    const sentHtml =
      escapeHtml(parts[0]) +
      '<span class="q-blank-slot">_____</span>' +
      escapeHtml(parts[1] || '');
    const sLong = rawLine.length > 36 ? ' q-long' : '';
    const taskText = q.type === 'shopping_dialogue'
      ? '대화의 빈칸에 들어갈 영어 단어를 골라요'
      : '문장의 빈칸에 들어갈 영어 단어를 골라요';
    qEl.innerHTML =
      renderTaskPrompt(taskText, q.type === 'shopping_dialogue' ? '💬' : '🧩') +
      iconHtml +
      (q.koHint ? `<div class="q-mini">뜻 힌트: ${escapeHtml(q.koHint)}</div>` : '') +
      `<div class="q-sentence${sLong}">${sentHtml}</div>`;
    renderChoiceBtns(q.choices);
  } else if (q.type === 'en2ko') {
    qEl.innerHTML =
      renderTaskPrompt('영어 단어 뜻을 골라요', '👉') +
      iconHtml +
      `<div class="q-main${mainLongClass}">${escapeHtml(q.main)}</div>`;
    renderChoiceBtns(q.choices);
  } else if (q.hint) {
    qEl.innerHTML =
      renderTaskPrompt('뜻에 맞는 영어 단어를 골라요', '👀') +
      iconHtml +
      `<div class="q-main${mainLongClass}">${escapeHtml(q.main)}</div>` +
      `<div class="q-mini">${escapeHtml(q.hint)}</div>`;
    renderChoiceBtns(q.choices);
  } else {
    qEl.innerHTML =
      renderTaskPrompt('뜻에 맞는 영어 단어를 골라요', '👉') +
      iconHtml +
      `<div class="q-main${mainLongClass}">${escapeHtml(q.main)}</div>`;
    renderChoiceBtns(q.choices);
  }

  // 읽어 주기는 문제 본문만 읽는다(정답·보기 제외).
  const readText = [q.hint, q.main, q.koHint, q.sentenceLine, q.line].filter(Boolean).join(' ');
  if (readText) qEl.dataset.readText = readText;
  else delete qEl.dataset.readText;

  startTimer();
}

/* ═══════════════════════════════════
   답 확인과 결과 반영
═══════════════════════════════════ */
function scheduleRetry(entry, stageBefore) {
  const retryEntry = Object.assign({}, entry, {
    _isRetry: true,
    _stageBefore: stageBefore,
    stage: stageBefore,
  });
  const insertAt = Math.min(queueIndex + 2, roundQueue.length);
  roundQueue.splice(insertAt, 0, retryEntry);
}

function settleAttempt(correct, opts) {
  if (answered) return;
  const options = opts || {};
  answered = true;
  currentTimedOut = options.timedOut === true;
  stopTimer();
  const wasRetry = currentAttempt === 'retry';
  const stageBefore = currentEntry ? currentEntry.stage : 1;
  const outcome = recordResult(correct, 0) || { stageBefore, stageAfter: stageBefore };

  if (options.button && !correct) options.button.classList.add('wrong');
  if (uiQuestionKind === 'mc') {
    document.querySelectorAll('.answer-btn').forEach(b => {
      if (b.textContent === answer) b.classList.add('correct');
    });
  }

  const fb = DOM.feedback || document.getElementById('feedback');
  if (correct) {
    if (!wasRetry) {
      score++;
      (DOM.qScore || document.getElementById('q-score')).textContent = score;
    }
    fb.textContent = ['잘했어요! 🎉', '맞았어요! ⭐', '완벽해요! 🌟', '훌륭해요! 👏'][Math.floor(Math.random() * 4)];
    fb.className = 'feedback-correct';
    spawnConfetti();
  } else if (currentTimedOut) {
    fb.textContent = `⏰ 시간 초과! 정답은 "${currentAnswerDisplay}"이에요!`;
    fb.className = 'feedback-wrong';
  } else {
    fb.textContent = `정답은 "${currentAnswerDisplay}"이에요! 😊`;
    fb.className = 'feedback-wrong';
  }

  const promoted = correct && outcome.stageAfter > stageBefore;
  updateCharacter(promoted);

  if (!wasRetry && !correct && !currentTimedOut && currentEntry) {
    scheduleRetry(currentEntry, stageBefore);
  }
  (DOM.nextBtn || document.getElementById('next-btn')).style.display = 'inline-block';
}

function checkTypingAnswer(raw) {
  if (answered || uiQuestionKind !== 'typing') return;
  const ok = EnglishAdvancedQuestions.normalizeEquals(raw, answer);
  const inp = document.getElementById('typing-input');
  if (inp) {
    inp.disabled = true;
    inp.classList.add(ok ? 'correct' : 'wrong');
  }
  settleAttempt(ok, {});
}

function checkSeqAnswer(val, btn) {
  if (answered || !seqBlanks) return;
  const blank = seqBlanks.blanks[seqStep];
  if (val === blank.char) {
    btn.classList.add('correct');
    seqFilled[seqStep] = val;
    seqStep++;
    if (seqStep >= seqBlanks.blanks.length) {
      renderSeqWordComplete();
      seqBlanks = null;
      settleAttempt(true, { button: btn });
    } else {
      renderSeqWord();
      if (seqBlanks) renderChoiceBtns(seqBlanks.blanks[seqStep].choices);
    }
  } else {
    document.querySelectorAll('.answer-btn').forEach(b => {
      if (b.textContent === blank.char) b.classList.add('correct');
    });
    seqBlanks = null;
    settleAttempt(false, { button: btn });
  }
}

function checkAnswer(val, btn) {
  if (answered) return;
  if (seqBlanks) { checkSeqAnswer(val, btn); return; }
  if (uiQuestionKind === 'typing') return;
  settleAttempt(val === answer, { button: btn });
}

function timeOut() {
  if (answered) return;
  if (seqBlanks) {
    const blank = seqBlanks.blanks[seqStep];
    document.querySelectorAll('.answer-btn').forEach(b => {
      if (b.textContent === blank.char) b.classList.add('correct');
    });
    seqBlanks = null;
  }
  settleAttempt(false, { timedOut: true });
}

/* ═══════════════════════════════════
   게임 흐름
═══════════════════════════════════ */
function nextQuestion() {
  if (currentAttempt === 'first') currentQ++;
  if (queueIndex < roundQueue.length) {
    askQuestion();
  } else {
    showResult();
  }
}

function showResult() {
  stopTimer();
  (DOM.gameArea || document.getElementById('game-area')).style.display = 'none';
  (DOM.resultScreen || document.getElementById('result-screen')).style.display = 'block';
  const pct = score / TOTAL;
  let stars, title, msg;
  if (pct === 1)       { stars = '⭐⭐⭐'; title = '완벽해요!';        msg = `10문제 모두 맞췄어요! 영어 천재! 🎊`; }
  else if (pct >= 0.7) { stars = '⭐⭐';  title = '잘했어요!';        msg = `10문제 중 ${score}개 맞췄어요! 최고예요! 😄`; }
  else                 { stars = '⭐';    title = '조금 더 연습해요!'; msg = `10문제 중 ${score}개 맞췄어요. 같이 다시 해봐요! 💪`; }
  (DOM.stars || document.getElementById('stars')).textContent = stars;
  (DOM.resultTitle || document.getElementById('result-title')).textContent = title;
  (DOM.resultMsg || document.getElementById('result-msg')).textContent = msg;
  updateCharacter(true);

  if (typeof MilestoneTracker !== 'undefined') {
    MilestoneTracker.endSession();
    MilestoneTracker.onSubjectComplete('english');
  }
}

function startGame() {
  stopTimer();
  currentQ = 0;
  score = 0;
  answered = false;
  currentAttempt = 'first';
  currentTimedOut = false;
  seqBlanks = null;
  queueIndex = 0;
  roundQueue = buildRoundQueue();
  if (typeof MilestoneTracker !== 'undefined') {
    MilestoneTracker.initSession('english');
    MilestoneTracker.resetSessionData();
  }
  (DOM.qScore || document.getElementById('q-score')).textContent = 0;
  (DOM.qCount || document.getElementById('q-count')).textContent = 1;
  (DOM.resultScreen || document.getElementById('result-screen')).style.display = 'none';
  (DOM.gameArea || document.getElementById('game-area')).style.display = 'block';
  const fb = DOM.feedback || document.getElementById('feedback');
  if (fb) { fb.textContent = ''; fb.className = ''; }
  (DOM.nextBtn || document.getElementById('next-btn')).style.display = 'none';
  updateCharacter(false);
  askQuestion();
}

/* ═══════════════════════════════════
   시작과 연결
═══════════════════════════════════ */
function bindGameControls() {
  const container = DOM.answerBtns || document.getElementById('answer-buttons');
  if (container && container.dataset.englishAnswerBound !== 'true') {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('.answer-btn');
      if (!btn) return;
      checkAnswer(btn.textContent, btn);
    });
    container.dataset.englishAnswerBound = 'true';
  }
  // 다음 문제 버튼 연결은 quiz-progression-control.js가 맡습니다.
  const restartBtn = document.getElementById('restart-btn');
  if (restartBtn && restartBtn.dataset.englishRestartBound !== 'true') {
    restartBtn.addEventListener('click', startGame);
    restartBtn.dataset.englishRestartBound = 'true';
  }
}

initDOMCache();
bindGameControls();
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('cloud-sync-complete', () => {
    if (typeof EnglishStageStore !== 'undefined' && typeof EnglishStageStore.reload === 'function') {
      EnglishStageStore.reload();
    }
    updateCharacter(false);
  });
}
if (typeof AidenReadAloud !== 'undefined') AidenReadAloud.bindQuestionReader();
startGame();

