import { beforeEach, describe, expect, it } from 'vitest';
import { GameStore, type StorageLike } from './gameStore';
import { PLANETS } from './planets';

function memoryStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

/** 현재 문제의 정답을 입력하고 제출한다. */
function answerCorrectly(store: GameStore): 'correct' | 'wrong' | 'ignored' {
  const answer = String(store.currentProblem().answer);
  for (const digit of answer) store.pressDigit(digit);
  return store.submit();
}

/** 10문제를 모두 맞혀 발사까지 끝낸다. */
function clearCurrentPlanet(store: GameStore): void {
  for (let i = 0; i < 10; i += 1) answerCorrectly(store);
  store.notifyLaunchComplete();
}

describe('GameStore', () => {
  let storage: ReturnType<typeof memoryStorage>;
  let store: GameStore;

  beforeEach(() => {
    storage = memoryStorage();
    store = new GameStore(storage);
  });

  it('처음에는 1번 행성과 워밍업 문제 10개로 시작한다', () => {
    const state = store.getState();
    expect(state.planetIndex).toBe(0);
    expect(state.problems).toHaveLength(10);
    expect(state.phase).toBe('playing');
    expect(state.save.unlocked).toBe(1);
    expect(state.correctCount).toBe(0);
  });

  it('정답을 입력하면 카운트가 늘고 입력이 비워진다', () => {
    expect(answerCorrectly(store)).toBe('correct');
    const state = store.getState();
    expect(state.correctCount).toBe(1);
    expect(state.input).toBe('');
    expect(state.phase).toBe('playing');
    expect(state.lastResult).toBe('correct');
  });

  it('오답 2회면 자동 힌트가 트리거된다', () => {
    const problem = store.currentProblem();
    const wrong = String(problem.answer + 1);
    for (const digit of wrong) store.pressDigit(digit);
    const before = store.getState().hintNonce;
    expect(store.submit()).toBe('wrong');
    expect(store.getState().hintNonce).toBe(before);
    expect(store.getState().attemptsOnCurrent).toBe(1);
    expect(store.getState().input).toBe('');

    for (const digit of wrong) store.pressDigit(digit);
    expect(store.submit()).toBe('wrong');
    const state = store.getState();
    expect(state.hintNonce).toBe(before + 1);
    expect(state.attemptsOnCurrent).toBe(2);
    expect(state.feedback).toContain('힌트');
  });

  it('입력은 3자리를 넘기지 않고 빈 값은 제출되지 않는다', () => {
    for (const digit of '12345') store.pressDigit(digit);
    expect(store.getState().input).toBe('123');
    store.clearInput();
    expect(store.submit()).toBe('ignored');
  });

  it('10문제를 맞히면 피날레 → 발사 완료 후 클리어와 저장이 된다', () => {
    for (let i = 0; i < 10; i += 1) expect(answerCorrectly(store)).toBe('correct');
    expect(store.getState().phase).toBe('finale');

    store.notifyLaunchComplete();
    const state = store.getState();
    expect(state.phase).toBe('cleared');
    expect(state.save.cleared).toContain(PLANETS[0]!.id);
    expect(state.save.unlocked).toBe(2);

    const raw = storage.getItem('astrovoxel.save.v1');
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).cleared).toContain(PLANETS[0]!.id);
  });

  it('저장된 진행도를 복원해 잠금 해제한 행성으로 시작한다', () => {
    for (let i = 0; i < 10; i += 1) answerCorrectly(store);
    store.notifyLaunchComplete();
    const reloaded = new GameStore(storage);
    const state = reloaded.getState();
    expect(state.planetIndex).toBe(1);
    expect(state.save.cleared).toEqual([PLANETS[0]!.id]);
  });

  it('잠긴 행성은 선택할 수 없다', () => {
    store.selectPlanet(2);
    expect(store.getState().planetIndex).toBe(0);
  });

  it('행성을 고르면 그 행성 문제로 다시 시작한다', () => {
    clearCurrentPlanet(store);
    expect(store.advanceToNextPlanet()).toBe(true);
    expect(store.getState().planetIndex).toBe(1);
    expect(store.getState().correctCount).toBe(0);
    expect(store.getState().problems[0]!.slot).toBe(1);
  });

  it('도감 열기·행성 보기·닫기가 동작한다', () => {
    store.openMuseum();
    expect(store.getState().museumOpen).toBe(true);
    store.viewMuseumPlanet(1);
    expect(store.getState().museumPlanet).toBe(1);
    store.closeMuseum();
    expect(store.getState().museumOpen).toBe(false);
  });

  it('도감 기본 대상은 클리어한 행성이다', () => {
    clearCurrentPlanet(store);
    store.advanceToNextPlanet();
    store.openMuseum();
    expect(store.getState().museumPlanet).toBe(0);
    store.closeMuseum();
    store.openMuseum(1);
    expect(store.getState().museumPlanet).toBe(1);
  });

  it('곱셈 범위를 바꾸면 문제가 다시 만들어진다', () => {
    const before = store.getState().problems;
    store.setMulRange('2-9');
    const after = store.getState().problems;
    expect(after).not.toEqual(before);
    expect(store.getState().save.mulRange).toBe('2-9');
  });

  it('진행도 초기화는 1번 행성과 빈 클리어 목록으로 돌아간다', () => {
    for (let i = 0; i < 10; i += 1) answerCorrectly(store);
    store.notifyLaunchComplete();
    store.resetProgress();
    const state = store.getState();
    expect(state.save.cleared).toEqual([]);
    expect(state.save.unlocked).toBe(1);
    expect(state.planetIndex).toBe(0);
    expect(state.correctCount).toBe(0);
  });

  it('소리 설정은 명시적으로 켜고 끌 수 있다', () => {
    store.setSound(false);
    expect(store.getState().save.sound).toBe(false);
    store.setSound(false);
    expect(store.getState().save.sound).toBe(false);
    store.setSound(true);
    expect(store.getState().save.sound).toBe(true);
  });

  it('깨진 저장 데이터는 기본값으로 대체한다', () => {
    storage.setItem('astrovoxel.save.v1', 'not json');
    const reloaded = new GameStore(storage);
    expect(reloaded.getState().planetIndex).toBe(0);
    expect(reloaded.getState().save.unlocked).toBe(1);

    storage.setItem(
      'astrovoxel.save.v1',
      JSON.stringify({ unlocked: 99, cleared: ['nope'], mulRange: '1-3' }),
    );
    const sanitized = new GameStore(storage);
    expect(sanitized.getState().save.unlocked).toBe(5);
    expect(sanitized.getState().save.cleared).toEqual([]);
    expect(sanitized.getState().save.mulRange).toBe('2-5');
  });

  it('구독자는 상태 변화를 받는다', () => {
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    store.pressDigit('5');
    expect(calls).toBeGreaterThan(0);
    unsubscribe();
    const before = calls;
    store.pressDigit('6');
    expect(calls).toBe(before);
  });

  it('세 문제를 연속으로 맞히면 난이도 단계가 올라간다', () => {
    expect(store.getState().difficultyStep).toBe(3);
    answerCorrectly(store);
    answerCorrectly(store);
    expect(store.getState().difficultyStep).toBe(3);
    answerCorrectly(store);
    expect(store.getState().difficultyStep).toBe(4);
    expect(store.getState().correctStreak).toBe(0);
  });

  it('두 번 틀리면 난이도 단계가 내려가고 지금 문제는 그대로다', () => {
    const submitWrong = () => {
      const problem = store.currentProblem();
      for (const digit of String(problem.answer + 1)) store.pressDigit(digit);
      store.submit();
    };
    const problem = store.currentProblem();
    submitWrong();
    expect(store.getState().difficultyStep).toBe(3);
    expect(store.currentProblem()).toEqual(problem);
    submitWrong();
    expect(store.getState().difficultyStep).toBe(2);
  });

  it('난이도 단계는 1 아래로 내려가지 않는다', () => {
    for (let i = 0; i < 12; i += 1) {
      const problem = store.currentProblem();
      for (const digit of String(problem.answer + 1)) store.pressDigit(digit);
      store.submit();
    }
    expect(store.getState().difficultyStep).toBe(1);
  });

  it('행성을 고르면 난이도 단계가 기본값으로 돌아간다', () => {
    clearCurrentPlanet(store);
    store.advanceToNextPlanet();
    expect(store.getState().difficultyStep).toBe(3);
    expect(store.getState().correctStreak).toBe(0);
    expect(store.getState().wrongStreak).toBe(0);
  });
});
