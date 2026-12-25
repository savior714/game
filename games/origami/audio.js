/*
 * Origami sound effects — tiny procedural WebAudio synth.
 * No audio assets: paper rustle is filtered noise, praise chimes are
 * sine/triangle oscillators. The context is created lazily on the first
 * user gesture and every method is a safe no-op when audio is unavailable
 * (Node tests, blocked autoplay, muted preference).
 */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.OrigamiAudio = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const MUTE_KEY = 'aidengame.origami.muted';

  let context = null;
  let noiseBuffer = null;
  let muted = readMuted();

  function readMuted() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
    } catch (_error) {
      return false;
    }
  }

  function persistMuted() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      }
    } catch (_error) {
      /* storage unavailable — mute still applies for this session */
    }
  }

  function ensureContext() {
    if (muted) return null;
    const g = typeof window !== 'undefined' ? window : globalThis;
    const Ctor = g.AudioContext || g.webkitAudioContext;
    if (typeof Ctor !== 'function') return null;
    try {
      if (!context) context = new Ctor();
      if (context.state === 'suspended' && typeof context.resume === 'function') {
        context.resume().catch(() => {});
      }
      return context;
    } catch (_error) {
      return null;
    }
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer) return noiseBuffer;
    const length = Math.floor(ctx.sampleRate * 0.5);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      channel[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
  }

  function tone(ctx, frequency, startAt, duration, type, gainValue) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(gainValue || 0.12, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.05);
  }

  function fold() {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const source = ctx.createBufferSource();
      source.buffer = getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.8;
      const now = ctx.currentTime;
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.16);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start(now);
      source.stop(now + 0.22);
    } catch (_error) {
      /* audio is decorative — never break the fold flow */
    }
  }

  function success() {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      tone(ctx, 659.25, now, 0.16, 'sine', 0.1);
      tone(ctx, 880, now + 0.09, 0.22, 'sine', 0.1);
    } catch (_error) {
      /* ignore */
    }
  }

  function complete() {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      tone(ctx, 523.25, now, 0.18, 'triangle', 0.12);
      tone(ctx, 659.25, now + 0.1, 0.18, 'triangle', 0.12);
      tone(ctx, 783.99, now + 0.2, 0.18, 'triangle', 0.12);
      tone(ctx, 1046.5, now + 0.3, 0.34, 'sine', 0.12);
    } catch (_error) {
      /* ignore */
    }
  }

  /**
   * 드래그 중 종이가 스치는 소리. 접힐수록 필터가 낮아져 "무게가 내려앉는" 느낌.
   * 손이 움직이는 동안 계속 트리거되면 소란스러우므로 컨트롤러가 간격을 조절한다.
   */
  function rustle(intensity) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const strength = Math.min(1, Math.max(0.1, Number(intensity) || 0.3));
      const source = ctx.createBufferSource();
      source.buffer = getNoiseBuffer(ctx);
      source.playbackRate.value = 0.7 + strength * 0.5;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.7;
      const now = ctx.currentTime;
      filter.frequency.setValueAtTime(1600 - strength * 700, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.03 + strength * 0.05, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start(now);
      source.stop(now + 0.15);
    } catch (_error) {
      /* audio is decorative */
    }
  }

  function error() {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      tone(ctx, 150, ctx.currentTime, 0.14, 'sine', 0.08);
    } catch (_error) {
      /* ignore */
    }
  }

  function click() {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      tone(ctx, 1200, ctx.currentTime, 0.05, 'sine', 0.05);
    } catch (_error) {
      /* ignore */
    }
  }

  function unlock() {
    ensureContext();
  }

  function setMuted(value) {
    muted = Boolean(value);
    persistMuted();
    return muted;
  }

  function isMuted() {
    return muted;
  }

  return Object.freeze({
    MUTE_KEY,
    fold,
    rustle,
    success,
    complete,
    error,
    click,
    unlock,
    setMuted,
    isMuted,
  });
});
