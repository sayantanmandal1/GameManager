// Trauma-based camera shake: amplitude follows trauma² and summed sines, so it reads as a
// smooth jolt that decays to rest instead of per-frame random jitter.
export interface ShakeState {
  trauma: number;
  phase: number;
}

export interface ShakeOffset {
  x: number;
  y: number;
  roll: number;
}

const REST: ShakeOffset = { x: 0, y: 0, roll: 0 };

export const SHAKE_TRAUMA = { hit: 0.3, perfect: 0.6 } as const;
export const SHAKE_DECAY_PER_SECOND = 2.2;

export function createShake(): ShakeState {
  return { trauma: 0, phase: 0 };
}

export function addTrauma(state: ShakeState, amount: number): void {
  state.trauma = Math.min(1, state.trauma + Math.max(0, amount));
}

export function stepShake(state: ShakeState, dt: number, decay = SHAKE_DECAY_PER_SECOND): ShakeOffset {
  if (state.trauma <= 0) return REST;
  const step = Math.max(0, dt);
  state.trauma = Math.max(0, state.trauma - decay * step);
  if (state.trauma === 0) {
    state.phase = 0;
    return REST;
  }
  state.phase += step * 30;
  const strength = state.trauma * state.trauma;
  return {
    x: Math.sin(state.phase * 1.7) * strength,
    y: Math.sin(state.phase * 2.3) * strength,
    roll: Math.sin(state.phase * 1.1) * strength,
  };
}
