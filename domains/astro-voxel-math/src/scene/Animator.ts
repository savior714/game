export type EaseFn = (t: number) => number;

export const linear: EaseFn = (t) => t;
export const easeInQuad: EaseFn = (t) => t * t;
export const easeOutCubic: EaseFn = (t) => 1 - (1 - t) ** 3;
export const easeOutBack: EaseFn = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
};
export const easeOutBounce: EaseFn = (t) => {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) {
    const u = t - 1.5 / d1;
    return n1 * u * u + 0.75;
  }
  if (t < 2.5 / d1) {
    const u = t - 2.25 / d1;
    return n1 * u * u + 0.9375;
  }
  const u = t - 2.625 / d1;
  return n1 * u * u + 0.984375;
};

export interface TweenOptions {
  duration: number;
  delay?: number;
  ease?: EaseFn;
  /** 같은 태그의 트윈만 지우고 싶을 때 사용. */
  tag?: string;
  /** 없으면 진행만 세는 지연 트윈으로 쓸 수 있다. */
  onUpdate?: (k: number, rawT: number) => void;
  onComplete?: () => void;
}

interface ActiveTween extends TweenOptions {
  elapsed: number;
  delay: number;
  ease: EaseFn;
}

/** 프레임 루프에서 구동하는 경량 트윈 관리자. */
export class Animator {
  private tweens: ActiveTween[] = [];

  add(options: TweenOptions): void {
    this.tweens.push({
      ...options,
      elapsed: 0,
      delay: options.delay ?? 0,
      ease: options.ease ?? easeOutCubic,
    });
  }

  clearByTag(tag: string): void {
    this.tweens = this.tweens.filter((tween) => tween.tag !== tag);
  }

  update(dt: number): void {
    if (this.tweens.length === 0) return;
    const remaining: ActiveTween[] = [];
    for (const tween of this.tweens) {
      tween.elapsed += dt;
      const local = tween.elapsed - tween.delay;
      if (local < 0) {
        remaining.push(tween);
        continue;
      }
      const rawT = Math.min(1, local / tween.duration);
      tween.onUpdate?.(tween.ease(rawT), rawT);
      if (rawT >= 1) {
        tween.onComplete?.();
      } else {
        remaining.push(tween);
      }
    }
    this.tweens = remaining;
  }

  clear(): void {
    this.tweens = [];
  }
}
