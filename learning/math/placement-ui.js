/**
 * @fileoverview 수학 첫 실행 진단 화면 (Math Placement UI)
 * @module math/placement-ui
 *
 * 진단 문항을 보여 주고, 끝나면 시작 스킬 지점만 저장한다.
 * 숙달도·증거 저장소에는 아무 것도 쓰지 않는다.
 */
(function () {
  'use strict';

  const screen = document.getElementById('placement-screen');
  const questionEl = document.getElementById('placement-question');
  const choicesEl = document.getElementById('placement-choices');
  const feedbackEl = document.getElementById('placement-feedback');
  const stepEl = document.getElementById('placement-step');
  const skipBtn = document.getElementById('placement-skip');

  if (!screen || !questionEl || !choicesEl) return;

  let session = null;
  let current = null;
  let active = false;
  let locked = false;
  let completedThisLoad = false;

  function questionForSkill(skillId) {
    const q = MathSkills.generateQuestionForSkill(skillId);
    if (!q) return null;
    return Object.assign({}, q, {
      choices: Array.isArray(q.choices) && q.choices.length > 0
        ? q.choices.slice()
        : MathChoices.makeChoices(q.result, q.op, 1, q.a, q.b),
    });
  }

  function maybeStart() {
    if (active) return true;
    if (completedThisLoad) return false;
    const record = MathPlacement.loadPlacement();
    const guardianBaseLevel = (typeof ProgressEngine !== 'undefined' && typeof ProgressEngine.loadGuardianBaseLevel === 'function')
      ? ProgressEngine.loadGuardianBaseLevel('math')
      : null;
    const evidenceCount = typeof MathEvidenceStore !== 'undefined'
      ? MathEvidenceStore.getEvidenceList().length
      : 0;
    if (!MathPlacement.shouldOffer({ record, guardianBaseLevel, evidenceCount })) return false;
    start();
    return true;
  }

  function start() {
    session = MathPlacement.createSession({
      skillOrder: MathSkills.MATH_SKILL_ORDER,
      generate: questionForSkill,
    });
    active = true;
    locked = false;
    feedbackEl.textContent = '';
    screen.hidden = false;
    renderNext();
  }

  function renderNext() {
    if (!session) return;
    current = session.next();
    if (!current) {
      finish();
      return;
    }
    locked = false;
    feedbackEl.textContent = '';
    const asked = session.result().asked;
    stepEl.textContent = asked > 0 ? `${asked + 1}번째 문제` : '첫 번째 문제';
    questionEl.textContent = `${current.a} ${current.op} ${current.b} = ?`;
    choicesEl.innerHTML = '';
    for (const value of current.choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'answer-btn';
      btn.textContent = String(value);
      btn.addEventListener('click', () => answer(value, btn));
      choicesEl.appendChild(btn);
    }
    const first = choicesEl.querySelector('button');
    if (first) first.focus();
  }

  function answer(value, button) {
    if (locked || !current) return;
    locked = true;
    const correct = Number(value) === Number(current.result);
    choicesEl.querySelectorAll('button').forEach(btn => {
      btn.disabled = true;
      if (Number(btn.textContent) === Number(current.result)) btn.classList.add('correct');
    });
    if (!correct) button.classList.add('wrong');
    feedbackEl.textContent = correct ? '맞았어요! 👍' : `정답은 ${current.result}이에요.`;
    session.record(correct);
    window.setTimeout(renderNext, correct ? 500 : 900);
  }

  function finish() {
    const result = session.result();
    MathPlacement.savePlacement({
      startSkillId: result.startSkillId,
      questionsAsked: result.asked,
      correct: result.correct,
    });
    close();
  }

  function close() {
    active = false;
    completedThisLoad = true;
    screen.hidden = true;
    if (typeof startGame === 'function') startGame();
  }

  function skip() {
    if (!active) return;
    MathPlacement.savePlacement({ skipped: true });
    close();
  }

  if (skipBtn) skipBtn.addEventListener('click', skip);

  window.AidenMathPlacementUI = Object.freeze({ maybeStart });
})();
