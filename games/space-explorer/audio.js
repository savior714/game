// 태양계 3D 탐험대 — 소리
// 음원 파일 없이 Web Audio로 배경음과 효과음을 합성한다. 첫 조작 전에는 아무 소리도 내지 않는다.

const MASTER_LEVEL = 0.5;
const PAD_CHORDS = [
  [110, 164.81, 220, 329.63],
  [98, 146.83, 220, 293.66],
  [87.31, 130.81, 196, 329.63],
  [98, 164.81, 196, 246.94],
];
const CHORD_SECONDS = 14;

export function createAudio({ enabled = true } = {}) {
  let context = null;
  let master = null;
  let on = enabled;
  let started = false;
  let chordTimer = 0;
  let chordIndex = 0;

  function ensureContext() {
    if (context) return true;
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return false;
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0;
    const limiter = context.createDynamicsCompressor();
    master.connect(limiter).connect(context.destination);
    return true;
  }

  function tone({ frequency, at = 0, attack = 0.01, release = 0.4, level = 0.1, type = "sine", slide = null }) {
    const start = context.currentTime + at;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(slide, start + attack + release);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + release);
    oscillator.connect(gain).connect(master);
    oscillator.start(start);
    oscillator.stop(start + attack + release + 0.05);
  }

  function sweep() {
    const seconds = 1.1;
    const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.9;
    const gain = context.createGain();
    const now = context.currentTime;
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.5);
    filter.frequency.exponentialRampToValueAtTime(220, now + seconds);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start();
  }

  function playChord() {
    const chord = PAD_CHORDS[chordIndex % PAD_CHORDS.length];
    chordIndex += 1;
    chord.forEach((frequency, index) => {
      for (const detune of [0.998, 1.002]) {
        tone({ frequency: frequency * detune, attack: 5, release: CHORD_SECONDS - 2, level: 0.022 / (1 + index * 0.35) });
      }
    });
  }

  function syncPlayback() {
    if (!started) return;
    const audible = on && !document.hidden;
    window.clearInterval(chordTimer);
    if (audible) {
      if (!ensureContext()) return;
      context.resume();
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(MASTER_LEVEL, context.currentTime, 0.4);
      playChord();
      chordTimer = window.setInterval(playChord, CHORD_SECONDS * 1000 * 0.72);
    } else if (context) {
      context.suspend();
    }
  }

  const effects = {
    tap: () => tone({ frequency: 620, release: 0.09, level: 0.07, slide: 760 }),
    travel: () => sweep(),
    discover: () => [523.25, 783.99, 1046.5].forEach((frequency, i) => tone({ frequency, at: i * 0.09, release: 0.7, level: 0.12 })),
    correct: () => [659.25, 987.77].forEach((frequency, i) => tone({ frequency, at: i * 0.1, release: 0.45, level: 0.12 })),
    retry: () => tone({ frequency: 294, release: 0.3, level: 0.09, type: "triangle", slide: 247 }),
    celebrate: () =>
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((frequency, i) =>
        tone({ frequency, at: i * 0.11, release: 1.1, level: 0.12 }),
      ),
  };

  document.addEventListener("visibilitychange", syncPlayback);

  return {
    /** 브라우저가 소리를 허용하는 첫 사용자 조작에서 부른다. */
    start() {
      if (started) return;
      started = true;
      syncPlayback();
    },
    setEnabled(next) {
      on = next;
      syncPlayback();
    },
    play(name) {
      if (!started || !on || document.hidden || !context) return;
      effects[name]();
    },
  };
}
