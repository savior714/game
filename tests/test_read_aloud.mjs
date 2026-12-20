import test from 'node:test';
import assert from 'node:assert/strict';
import ReadAloud from '../shared/ui/read-aloud.js';

class FakeUtterance {
  constructor(text) {
    this.text = text;
    this.lang = '';
    this.rate = 1;
    this.voice = null;
  }
}

function makeGlobals() {
  const calls = { spoken: [], cancelled: 0 };
  const koVoice = { lang: 'ko-KR', name: '한국어' };
  const enVoice = { lang: 'en-US', name: 'English' };
  const globals = {
    SpeechSynthesisUtterance: FakeUtterance,
    speechSynthesis: {
      getVoices: () => [enVoice, koVoice],
      speak: utterance => calls.spoken.push(utterance),
      cancel: () => { calls.cancelled++; },
    },
  };
  return { globals, calls, koVoice, enVoice };
}

test('ReadAloud speaks trimmed text in Korean with the Korean voice', () => {
  const { globals, calls, koVoice } = makeGlobals();
  const ok = ReadAloud.speak('  안녕   친구야  ', { globals });

  assert.equal(ok, true);
  assert.equal(calls.spoken.length, 1);
  assert.equal(calls.spoken[0].text, '안녕 친구야');
  assert.equal(calls.spoken[0].lang, 'ko-KR');
  assert.equal(calls.spoken[0].voice, koVoice);
});

test('ReadAloud uses the English voice for English-only text', () => {
  const { globals, calls, enVoice } = makeGlobals();
  ReadAloud.speak('apple', { globals });

  assert.equal(calls.spoken[0].lang, 'en-US');
  assert.equal(calls.spoken[0].voice, enVoice);
});

test('ReadAloud cancels the previous utterance before speaking', () => {
  const { globals, calls } = makeGlobals();
  ReadAloud.speak('첫 번째', { globals });
  ReadAloud.speak('두 번째', { globals });

  assert.equal(calls.cancelled, 2);
  assert.equal(calls.spoken.length, 2);
});

test('ReadAloud refuses empty text', () => {
  const { globals, calls } = makeGlobals();
  assert.equal(ReadAloud.speak('   ', { globals }), false);
  assert.equal(calls.spoken.length, 0);
});

test('ReadAloud is a silent no-op without speech synthesis', () => {
  assert.equal(ReadAloud.speak('읽어 줄 수 없어요', { globals: {} }), false);
});

test('ReadAloud.bindReadButton speaks the text source on click', () => {
  const { globals, calls } = makeGlobals();
  const listeners = {};
  const button = { addEventListener: (type, fn) => { listeners[type] = fn; } };
  const originalGlobals = globalThis.speechSynthesis;
  globalThis.speechSynthesis = globals.speechSynthesis;
  globalThis.SpeechSynthesisUtterance = FakeUtterance;
  try {
    assert.equal(ReadAloud.bindReadButton(button, () => '버튼 글'), true);
    listeners.click();
    assert.equal(calls.spoken[0].text, '버튼 글');
  } finally {
    if (originalGlobals === undefined) {
      delete globalThis.speechSynthesis;
      delete globalThis.SpeechSynthesisUtterance;
    } else {
      globalThis.speechSynthesis = originalGlobals;
    }
  }
});
