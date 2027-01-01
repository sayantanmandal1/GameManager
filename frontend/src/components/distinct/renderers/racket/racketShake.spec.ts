import { addTrauma, createShake, SHAKE_DECAY_PER_SECOND, SHAKE_TRAUMA, stepShake } from './racketShake';

describe('racket camera shake', () => {
  it('returns to rest within 1 / decay seconds even after overlapping hits', () => {
    const state = createShake();
    addTrauma(state, SHAKE_TRAUMA.perfect);
    stepShake(state, 0.03);
    addTrauma(state, SHAKE_TRAUMA.perfect);
    expect(state.trauma).toBeLessThanOrEqual(1);

    let offset = stepShake(state, 0);
    for (let elapsed = 0; elapsed <= 1 / SHAKE_DECAY_PER_SECOND + 0.02; elapsed += 1 / 60) {
      offset = stepShake(state, 1 / 60);
    }
    expect(state.trauma).toBe(0);
    expect(offset).toEqual({ x: 0, y: 0, roll: 0 });
  });

  it('moves smoothly between frames instead of jumping randomly', () => {
    const state = createShake();
    addTrauma(state, 1);
    let previous = stepShake(state, 1 / 60);
    for (let frame = 0; frame < 10; frame += 1) {
      const next = stepShake(state, 1 / 60);
      expect(Math.abs(next.x - previous.x)).toBeLessThan(0.9);
      expect(Math.abs(next.y - previous.y)).toBeLessThan(0.9);
      previous = next;
    }
  });

  it('scales with trauma squared so a normal hit is much softer than a perfect one', () => {
    const peak = (amount: number) => {
      const state = createShake();
      addTrauma(state, amount);
      let max = 0;
      for (let frame = 0; frame < 30; frame += 1) max = Math.max(max, Math.abs(stepShake(state, 1 / 120).x));
      return max;
    };
    expect(peak(SHAKE_TRAUMA.hit)).toBeLessThan(peak(SHAKE_TRAUMA.perfect) / 2);
    expect(peak(-1)).toBe(0);
  });
});
