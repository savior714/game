/**
 * games/origami/audio.js
 * 무에셋 절차적 WebAudio 종이 질감 효과음 엔진
 * - 연속 종이 쓸림(각도 연동 필터 변조) · 착지+손톱 다림질 · 뒤집기 휘릭 · 주머니 바스락
 * - 단계/마일스톤 차임 · 완성 멜로디 · 오류/클릭 · 음소거 영속화(aidengame.origami.muted)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiAudio = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MUTE_KEY = 'aidengame.origami.muted';

  function createAudio() {
    let ctx = null;
    let noiseBuf = null;
    let lastRustleAt = 0;
    let muted = false;

    try {
      muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
    } catch (_) {
      muted = false;
    }

    function ensureContext() {
      if (muted) return null;
      if (typeof window === 'undefined') return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        try { ctx = new AC(); } catch (_) { return null; }
      }
      if (ctx.state === 'suspended' && ctx.resume) {
        ctx.resume().catch(function () {});
      }
      if (!noiseBuf && ctx) {
        const len = Math.floor(ctx.sampleRate * 1.0);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        // 핑크 성향 부드러운 종이 노이즈 — 하드 클리핑 대신 tanh 소프트 제한
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = Math.tanh((b0 + b1 + b2 + white * 0.08) * 0.85);
        }
      }
      return ctx;
    }

    function setMuted(val) {
      muted = Boolean(val);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        }
      } catch (_) {}
      return muted;
    }

    function isMuted() { return muted; }

    function playTone(freq, startOffset, dur, gainVal, type) {
      const c = ensureContext();
      if (!c) return;
      const t0 = c.currentTime + (startOffset || 0);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gainVal || 0.12, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function playFilteredNoise(startOffset, dur, freqStart, freqEnd, q, gainVal, opts) {
      const c = ensureContext();
      if (!c || !noiseBuf) return;
      const t0 = c.currentTime + (startOffset || 0);
      const safeDur = Math.max(0.03, dur || 0.12);
      const filterType = (opts && opts.filterType) || 'bandpass';
      const rawAttack = (opts && typeof opts.attack === 'number')
        ? opts.attack
        : Math.min(0.03, safeDur * 0.25);
      const attack = Math.max(0.008, Math.min(rawAttack, safeDur * 0.55));
      const peakGain = Math.max(0.001, gainVal || 0.08);

      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const filter = c.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q || 0.8, t0);
      filter.frequency.setValueAtTime(Math.max(80, freqStart), t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), t0 + safeDur);

      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peakGain, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur);

      src.connect(filter);
      filter.connect(g);
      g.connect(c.destination);
      src.start(t0, Math.random() * 0.4, safeDur + 0.02);
    }

    /** 드래그 중 실시간 종이 쓸림 (접힘 각도 sin(πt)에 따라 필터 공명 변조) */
    function playRustle(intensity, progress) {
      const now = Date.now();
      if (now - lastRustleAt < 160) return;
      lastRustleAt = now;
      const clamped = Math.max(0.15, Math.min(1, intensity || 0.5));
      const arc = Math.sin(Math.PI * Math.max(0, Math.min(1, progress || 0.5)));
      const f0 = 1050 + arc * 850;
      playFilteredNoise(0, 0.16, f0, f0 * 0.84, 0.85, 0.052 * clamped, {
        filterType: 'bandpass',
        attack: 0.038
      });
    }

    /** 착지 + 손톱으로 주름선을 스윽 다리는 소리 (뭉근한 종이 안착) */
    function playCreaseIron() {
      // 1) 뭉근한 종이 안착 몸통 (저역 로우패스 + 둥근 32ms 어택)
      playFilteredNoise(0.000, 0.13, 340, 210, 0.70, 0.075, {
        filterType: 'lowpass',
        attack: 0.032
      });
      // 2) 종이 사이 빠져나가는 부드러운 공기 결
      playFilteredNoise(0.008, 0.11, 1400, 950, 0.65, 0.030, {
        filterType: 'bandpass',
        attack: 0.025
      });
      // 3) 손가락으로 접선 다림질 (저-Q 따뜻한 쓸림)
      playFilteredNoise(0.055, 0.24, 2100, 1350, 0.85, 0.055, {
        filterType: 'bandpass',
        attack: 0.045
      });
    }

    /** 종이 뒤집기/회전 휘릭 소리 (가벼운 색종이 스르륵) */
    function playFlipWhoosh() {
      playFilteredNoise(0.000, 0.17, 620, 1150, 0.75, 0.052, {
        filterType: 'bandpass',
        attack: 0.045
      });
      playFilteredNoise(0.120, 0.15, 480, 240, 0.70, 0.055, {
        filterType: 'lowpass',
        attack: 0.035
      });
    }

    /** 사각주머니·모자·꽃잎 펼칠 때 바스락 (부드러운 두 결 + 눌러 안착) */
    function playPocketCrinkle() {
      playFilteredNoise(0.000, 0.095, 1550, 1050, 0.95, 0.048, {
        filterType: 'bandpass',
        attack: 0.022
      });
      playFilteredNoise(0.085, 0.115, 1900, 1200, 0.90, 0.052, {
        filterType: 'bandpass',
        attack: 0.028
      });
      playFilteredNoise(0.165, 0.130, 360, 220, 0.70, 0.060, {
        filterType: 'lowpass',
        attack: 0.032
      });
    }

    /** 단계 성공 차임 (마일스톤이면 3화음 아르페지오) */
    function playSuccess(isMilestone) {
      if (isMilestone) {
        playTone(523.25, 0.00, 0.24, 0.13, 'triangle'); // C5
        playTone(659.25, 0.09, 0.24, 0.13, 'triangle'); // E5
        playTone(783.99, 0.18, 0.30, 0.14, 'triangle'); // G5
        playTone(1046.5, 0.27, 0.42, 0.13, 'sine');     // C6
      } else {
        playTone(587.33, 0.00, 0.18, 0.10, 'triangle'); // D5
        playTone(880.00, 0.08, 0.25, 0.11, 'sine');     // A5
      }
    }

    /** 작품 완성 축하 멜로디 */
    function playComplete() {
      const notes = [
        [523.25, 0.00, 0.22],
        [659.25, 0.11, 0.22],
        [783.99, 0.22, 0.22],
        [1046.5, 0.34, 0.35],
        [1318.5, 0.48, 0.55]
      ];
      notes.forEach(function (n) {
        playTone(n[0], n[1], n[2], 0.13, 'triangle');
      });
    }

    function playError() {
      playTone(240, 0.00, 0.14, 0.09, 'sine');
      playTone(196, 0.09, 0.18, 0.08, 'sine');
    }

    function playClick() {
      playTone(660, 0.00, 0.055, 0.07, 'sine');
    }

    return {
      isMuted: isMuted,
      setMuted: setMuted,
      toggleMute: function () { return setMuted(!muted); },
      playRustle: playRustle,
      playCreaseIron: playCreaseIron,
      playFlipWhoosh: playFlipWhoosh,
      playPocketCrinkle: playPocketCrinkle,
      playSuccess: playSuccess,
      playComplete: playComplete,
      playError: playError,
      playClick: playClick
    };
  }

  return { createAudio: createAudio };
});