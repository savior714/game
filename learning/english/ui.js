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
    points: 0, name: '알',
    svg: '<svg viewBox="0 0 120 120" role="img" aria-label="알"><ellipse cx="60" cy="66" rx="30" ry="38" fill="#FFF6E3" stroke="#E7D3A7" stroke-width="3"/><circle cx="50" cy="58" r="5" fill="#F3E2B8"/><circle cx="70" cy="76" r="4" fill="#F3E2B8"/><circle cx="62" cy="88" r="3" fill="#F3E2B8"/></svg>',
  },
  {
    points: 3, name: '병아리',
    svg: '<svg viewBox="0 0 120 120" role="img" aria-label="병아리"><circle cx="60" cy="52" r="22" fill="#FFD93D"/><path d="M52 34 Q50 24 44 20 M60 32 Q60 22 56 16 M68 34 Q70 24 76 20" fill="none" stroke="#FF9F45" stroke-width="3" stroke-linecap="round"/><circle cx="52" cy="50" r="3" fill="#333333"/><circle cx="68" cy="50" r="3" fill="#333333"/><path d="M54 57 L66 57 L60 65 Z" fill="#FF9F45"/><circle cx="44" cy="58" r="4" fill="#FFB3C1" opacity="0.8"/><circle cx="76" cy="58" r="4" fill="#FFB3C1" opacity="0.8"/><path d="M30 78 L42 66 L54 78 L66 66 L78 78 L90 66 L90 96 Q60 108 30 96 Z" fill="#FFF6E3" stroke="#E7D3A7" stroke-width="3" stroke-linejoin="round"/></svg>',
  },
  {
    points: 8, name: '아기 새',
    svg: '<svg viewBox="0 0 120 120" role="img" aria-label="아기 새"><ellipse cx="60" cy="78" rx="32" ry="28" fill="#FFD93D"/><ellipse cx="36" cy="78" rx="10" ry="16" fill="#F5C542" transform="rotate(20 36 78)"/><ellipse cx="84" cy="78" rx="10" ry="16" fill="#F5C542" transform="rotate(-20 84 78)"/><circle cx="60" cy="50" r="24" fill="#FFD93D"/><path d="M54 30 Q52 20 46 16 M66 30 Q68 20 74 16" fill="none" stroke="#FF9F45" stroke-width="3" stroke-linecap="round"/><circle cx="52" cy="48" r="3" fill="#333333"/><circle cx="68" cy="48" r="3" fill="#333333"/><path d="M54 55 L66 55 L60 63 Z" fill="#FF9F45"/><circle cx="42" cy="56" r="4" fill="#FFB3C1" opacity="0.8"/><circle cx="78" cy="56" r="4" fill="#FFB3C1" opacity="0.8"/><path d="M48 104 L48 110 M72 104 L72 110" stroke="#FF9F45" stroke-width="3" stroke-linecap="round"/></svg>',
  },
  {
    points: 15, name: '오리',
    svg: '<svg viewBox="0 0 120 120" role="img" aria-label="오리"><ellipse cx="60" cy="76" rx="36" ry="30" fill="#FFE066"/><ellipse cx="32" cy="76" rx="11" ry="17" fill="#F9D65C" transform="rotate(20 32 76)"/><ellipse cx="88" cy="76" rx="11" ry="17" fill="#F9D65C" transform="rotate(-20 88 76)"/><circle cx="60" cy="48" r="25" fill="#FFE066"/><circle cx="51" cy="46" r="3" fill="#333333"/><circle cx="69" cy="46" r="3" fill="#333333"/><ellipse cx="60" cy="56" rx="10" ry="6" fill="#FF9F45"/><path d="M34 64 Q60 76 86 64 L86 74 Q60 86 34 74 Z" fill="#EF476F"/><rect x="78" y="70" width="10" height="22" rx="4" fill="#EF476F" transform="rotate(-12 83 81)"/><path d="M48 104 L48 110 M72 104 L72 110" stroke="#FF9F45" stroke-width="3" stroke-linecap="round"/></svg>',
  },
  {
    points: 25, name: '부엉이 선생님',
    svg: '<svg viewBox="0 0 120 120" role="img" aria-label="부엉이 선생님"><polygon points="34,28 28,8 48,18" fill="#38B2A8"/><polygon points="86,28 92,8 72,18" fill="#38B2A8"/><rect x="28" y="22" width="64" height="78" rx="30" fill="#4ECDC4"/><ellipse cx="60" cy="80" rx="20" ry="21" fill="#EAF6F5"/><circle cx="46" cy="50" r="13" fill="#FFFFFF"/><circle cx="74" cy="50" r="13" fill="#FFFFFF"/><circle cx="46" cy="50" r="5" fill="#263238"/><circle cx="74" cy="50" r="5" fill="#263238"/><circle cx="48" cy="48" r="1.6" fill="#FFFFFF"/><circle cx="76" cy="48" r="1.6" fill="#FFFFFF"/><path d="M55 60 L65 60 L60 67 Z" fill="#FF9F45"/><rect x="42" y="90" width="36" height="16" rx="3" fill="#EF476F"/><path d="M60 90 L60 106" stroke="#FFFFFF" stroke-width="2"/></svg>',
  },
];

function charStageFor(points) {
  let stage = CHAR_STAGES[0];
  let next = null;
  for (let i = 0; i < CHAR_STAGES.length; i++) {
    if (points >= CHAR_STAGES[i].points) {
      stage = CHAR_STAGES[i];
      next = CHAR_STAGES[i + 1] || null;
    }
  }
  return { stage, next };
}

function updateCharacter(bounce) {
  const store = typeof EnglishStageStore !== 'undefined' ? EnglishStageStore : null;
  const points = store && typeof store.totalPoints === 'function' ? store.totalPoints() : 0;
  const { stage, next } = charStageFor(points);
  if (DOM.charEmoji) DOM.charEmoji.innerHTML = stage.svg;
  if (DOM.charName) DOM.charName.textContent = stage.name;
  if (DOM.charBar) {
    let pct = 100;
    if (next) {
      const span = next.points - stage.points;
      pct = span > 0 ? Math.round(((points - stage.points) / span) * 100) : 100;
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
startGame();

