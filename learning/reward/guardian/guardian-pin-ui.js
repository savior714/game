/**
 * @fileoverview 보호자 PIN 잠금 화면 (Guardian PIN UI)
 * @module guardian-pin-ui
 *
 * PIN이 설정되어 있으면 보호자 화면을 덮고, 맞히면 치운다.
 * 아직 없으면 "PIN 설정" 버튼으로 직접 켠다(강제하지 않는다).
 * 복구 코드는 설정할 때 한 번만 보여 준다.
 */
(function () {
  'use strict';

  const lock = document.getElementById('guardian-lock');
  if (!lock) return;

  const els = {
    open: document.getElementById('guardian-pin-open'),
    title: document.getElementById('guardian-lock-title'),
    desc: document.getElementById('guardian-lock-desc'),
    setup: document.getElementById('guardian-lock-setup'),
    newPin: document.getElementById('guardian-pin-new'),
    confirmPin: document.getElementById('guardian-pin-confirm'),
    save: document.getElementById('guardian-pin-save'),
    enter: document.getElementById('guardian-lock-enter'),
    pin: document.getElementById('guardian-pin-input'),
    submit: document.getElementById('guardian-pin-submit'),
    forgot: document.getElementById('guardian-pin-forgot'),
    recover: document.getElementById('guardian-lock-recover'),
    recovery: document.getElementById('guardian-recovery-input'),
    recoverySubmit: document.getElementById('guardian-recovery-submit'),
    msg: document.getElementById('guardian-lock-msg'),
  };

  let record = GuardianPin.loadRecord();

  function message(text) {
    els.msg.textContent = text;
  }

  function showState(state) {
    // Tailwind CDN이 없어도 동작하도록 hidden 클래스 대신 display를 직접 쓴다.
    els.setup.style.display = state === 'setup' ? 'block' : 'none';
    els.enter.style.display = state === 'enter' ? 'block' : 'none';
    els.recover.style.display = state === 'recover' ? 'block' : 'none';
    if (state === 'setup') {
      els.title.textContent = '보호자 PIN 정하기';
      els.desc.textContent = '보호자 화면을 아이가 열지 못하게 짧은 PIN으로 막아요.';
      els.newPin.focus();
    } else if (state === 'enter') {
      els.title.textContent = '보호자 확인';
      els.desc.textContent = '보호자만 볼 수 있는 화면이에요. PIN을 입력해 주세요.';
      els.pin.focus();
    } else {
      els.title.textContent = 'PIN 다시 정하기';
      els.desc.textContent = '설정할 때 보여 준 복구 코드를 입력해 주세요.';
      els.recovery.focus();
    }
  }

  function openLock(state) {
    lock.classList.add('is-open');
    showState(state);
  }

  function closeLock() {
    lock.classList.remove('is-open');
    message('');
  }

  function syncOpenButton() {
    if (!els.open) return;
    els.open.style.display = record ? 'none' : 'inline-block';
  }

  async function savePin() {
    const pin = els.newPin.value.trim();
    const confirm = els.confirmPin.value.trim();
    if (!GuardianPin.isValidPin(pin)) {
      message('숫자 4~6자리로 정해 주세요.');
      return;
    }
    if (pin !== confirm) {
      message('두 번 입력한 PIN이 달라요.');
      return;
    }
    const created = await GuardianPin.setup(pin);
    if (!created) {
      message('PIN을 저장하지 못했어요.');
      return;
    }
    record = GuardianPin.saveRecord(created.record);
    els.newPin.value = '';
    els.confirmPin.value = '';
    window.alert(`복구 코드: ${created.recoveryCode}\n\nPIN을 잊으면 이 코드로 다시 정할 수 있어요. 꼭 적어 두세요.`);
    closeLock();
    syncOpenButton();
  }

  async function submitPin() {
    if (!record) {
      showState('setup');
      return;
    }
    if (!GuardianPin.canAttempt(record)) {
      message(`${Math.ceil(GuardianPin.remainingLockMs(record) / 1000)}초 뒤에 다시 시도해 주세요.`);
      return;
    }
    const ok = await GuardianPin.verifyPin(record, els.pin.value.trim());
    els.pin.value = '';
    if (ok) {
      record = GuardianPin.saveRecord(GuardianPin.registerSuccess(record));
      closeLock();
      return;
    }
    record = GuardianPin.saveRecord(GuardianPin.registerFailure(record));
    if (!GuardianPin.canAttempt(record)) {
      message('5번 틀려서 1분 동안 잠겼어요.');
    } else {
      message(`PIN이 맞지 않아요. ${GuardianPin.MAX_ATTEMPTS - record.attempts}번 더 시도할 수 있어요.`);
    }
  }

  async function submitRecovery() {
    if (!record) {
      showState('setup');
      return;
    }
    const ok = await GuardianPin.verifyRecoveryCode(record, els.recovery.value);
    if (!ok) {
      message('복구 코드가 맞지 않아요.');
      return;
    }
    GuardianPin.clearRecord();
    record = null;
    els.recovery.value = '';
    message('새 PIN을 정해 주세요.');
    showState('setup');
    syncOpenButton();
  }

  if (els.open) els.open.addEventListener('click', () => openLock(record ? 'enter' : 'setup'));
  if (els.save) els.save.addEventListener('click', savePin);
  if (els.submit) els.submit.addEventListener('click', submitPin);
  if (els.forgot) {
    els.forgot.addEventListener('click', () => {
      message('');
      showState('recover');
    });
  }
  if (els.recoverySubmit) els.recoverySubmit.addEventListener('click', submitRecovery);
  if (els.pin) {
    els.pin.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitPin();
    });
  }
  if (els.recovery) {
    els.recovery.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitRecovery();
    });
  }

  syncOpenButton();
  if (record) openLock('enter');
})();
