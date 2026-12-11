/**
 * 프로시저럴 Web Audio 사운드 — 외부 음원 파일 없이 신스로 합성한다.
 */

export type SoundName = 'tap' | 'voxel' | 'correct' | 'wrong' | 'hint' | 'launch';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** 첫 pointerdown에서 호출해 AudioContext를 깨운다. */
  unlock(): void {
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  private tone(options: {
    type: OscillatorType;
    freq: number;
    freqEnd?: number;
    duration: number;
    delay?: number;
    peak?: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master || !this.enabled) return;
    const start = ctx.currentTime + (options.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type;
    osc.frequency.setValueAtTime(options.freq, start);
    if (options.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(1, options.freqEnd),
        start + options.duration,
      );
    }
    const peak = options.peak ?? 0.35;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + options.duration + 0.05);
  }

  private noiseBurst(options: {
    duration: number;
    delay?: number;
    peak?: number;
    lowpassFrom?: number;
    lowpassTo?: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master || !this.enabled) return;
    const start = ctx.currentTime + (options.delay ?? 0);
    const length = Math.max(1, Math.floor(ctx.sampleRate * options.duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const falloff = 1 - i / length;
      data[i] = (Math.random() * 2 - 1) * falloff * falloff;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(options.lowpassFrom ?? 400, start);
    filter.frequency.exponentialRampToValueAtTime(
      options.lowpassTo ?? 90,
      start + options.duration,
    );
    const gain = ctx.createGain();
    const peak = options.peak ?? 0.5;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(start);
    source.stop(start + options.duration + 0.02);
  }

  play(name: SoundName): void {
    if (!this.enabled) return;
    this.unlock();
    switch (name) {
      case 'tap':
        // 부드러운 우드블록 톡
        this.tone({ type: 'sine', freq: 740, freqEnd: 620, duration: 0.09, peak: 0.28 });
        this.tone({ type: 'triangle', freq: 1480, duration: 0.05, peak: 0.1 });
        break;
      case 'voxel': {
        // 연속 팝/딸깍 아르페지오
        const notes = [660, 880, 1174, 1568];
        notes.forEach((freq, i) => {
          this.tone({ type: 'triangle', freq, duration: 0.16, delay: i * 0.055, peak: 0.22 });
        });
        break;
      }
      case 'correct': {
        // 밝은 펜타토닉 차임 화음
        const chord = [523.25, 659.25, 783.99, 1046.5];
        chord.forEach((freq, i) => {
          this.tone({ type: 'sine', freq, duration: 0.55, delay: i * 0.07, peak: 0.3 });
          this.tone({
            type: 'triangle',
            freq: freq * 2,
            duration: 0.3,
            delay: i * 0.07,
            peak: 0.08,
          });
        });
        break;
      }
      case 'wrong':
        // 부드럽고 유쾌한 낮은 보잉 통 (부저음 아님)
        this.tone({ type: 'sine', freq: 220, freqEnd: 130, duration: 0.32, peak: 0.3 });
        this.tone({
          type: 'triangle',
          freq: 165,
          freqEnd: 98,
          duration: 0.34,
          delay: 0.06,
          peak: 0.18,
        });
        break;
      case 'hint': {
        // 잔잔한 반짝임
        const sparkles = [1568, 2093, 2637, 3136];
        sparkles.forEach((freq, i) => {
          this.tone({ type: 'sine', freq, duration: 0.24, delay: i * 0.09, peak: 0.12 });
        });
        break;
      }
      case 'launch': {
        // 저역 럼블 + 상승 팡파르
        this.noiseBurst({ duration: 2.4, peak: 0.55, lowpassFrom: 500, lowpassTo: 80 });
        this.tone({ type: 'sine', freq: 45, freqEnd: 32, duration: 2.2, peak: 0.5 });
        const fanfare = [392, 523.25, 659.25, 783.99, 1046.5];
        fanfare.forEach((freq, i) => {
          this.tone({ type: 'triangle', freq, duration: 0.5, delay: 1.15 + i * 0.13, peak: 0.3 });
        });
        break;
      }
    }
  }
}
