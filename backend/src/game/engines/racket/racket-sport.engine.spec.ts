import { RACKET_COURTS, RACKET_RETURN_GRACE_MS, RACKET_SERVE_TIMEOUT_MS, racketAimFromPoint, racketAimTarget } from '../../../shared';
import type { RacketSportGameState, RacketSportKey } from '../../../shared';
import { BadmintonEngine, RacketSportEngine, TableTennisEngine, TennisEngine } from './racket-sport.engine';
import { judgeFlight, planLaunch, planTableTennisServe, simulateTrajectory } from './racket-physics';
import type { Vec3 } from './racket-physics';
import { awardPoint, createScore } from './racket-scoring';
import type { ScoringState } from './racket-scoring';

type AnyEngine = RacketSportEngine<RacketSportKey>;

function makeEngine(sport: RacketSportKey, seed = 7) {
  const clock = { now: 1_000_000 };
  const Engine = sport === 'tennis' ? TennisEngine : sport === 'badminton' ? BadmintonEngine : TableTennisEngine;
  const engine = new Engine(() => clock.now, () => seed) as AnyEngine;
  return { engine, clock };
}

function scoring(sport: RacketSportKey): ScoringState {
  return { gameKey: sport, score: createScore(['a', 'b']), serverId: 'a', gameFirstServerId: 'a', deuceCourt: true };
}

function play(state: ScoringState, winners: string): Array<ReturnType<typeof awardPoint>> {
  return [...winners].map((winner) => awardPoint(state, winner));
}

/** Plays automatic actions until the match ends, failing on any rejected automatic action. */
function runAutomatic(engine: AnyEngine, clock: { now: number }, state: RacketSportGameState, limit = 5000) {
  for (let step = 0; step < limit; step++) {
    const automatic = engine.getAutomaticAction(state);
    if (!automatic) return { steps: step, finished: state.phase === 'finished' };
    clock.now += automatic.delayMs;
    const outcome = engine.applyAction(state, automatic.playerId, automatic.action as never);
    if (!outcome.valid) throw new Error(`automatic action rejected: ${outcome.reason}`);
    if (outcome.result) return { steps: step + 1, finished: true, result: outcome.result };
  }
  throw new Error('match did not finish');
}

describe('racket sports scoring', () => {
  it('scores a tennis game through deuce and advantage and hands over the serve', () => {
    const state = scoring('tennis');
    play(state, 'aaabbb');
    expect(state.score.points).toEqual({ a: 3, b: 3 });
    expect(play(state, 'ab').every((outcome) => !outcome.gameWon)).toBe(true);
    const [advantage, game] = play(state, 'aa');
    expect(advantage.gameWon).toBe(false);
    expect(game.gameWon).toBe(true);
    expect(state.score.games).toEqual({ a: 1, b: 0 });
    expect(state.score.points).toEqual({ a: 0, b: 0 });
    expect(state.serverId).toBe('b');
    expect(state.deuceCourt).toBe(true);
  });

  it('alternates the tennis service court every point', () => {
    const state = scoring('tennis');
    awardPoint(state, 'a');
    expect(state.deuceCourt).toBe(false);
    awardPoint(state, 'b');
    expect(state.deuceCourt).toBe(true);
  });

  it('plays a tiebreak at 4-4 with the 1-2-2 serve rotation and ends the match', () => {
    const state = scoring('tennis');
    for (let game = 0; game < 8; game++) play(state, game % 2 === 0 ? 'aaaa' : 'bbbb');
    expect(state.score.games).toEqual({ a: 4, b: 4 });
    expect(state.score.tiebreak).toBe(true);
    const first = state.serverId;
    const other = first === 'a' ? 'b' : 'a';
    const servers: string[] = [];
    for (const winner of 'abababab') {
      awardPoint(state, winner);
      servers.push(state.serverId);
    }
    expect(servers.slice(0, 5)).toEqual([other, other, first, first, other]);
    const outcomes = play(state, 'aaa');
    expect(outcomes[2].matchWinnerId).toBe('a');
    expect(state.score.sets).toEqual({ a: 1, b: 0 });
  });

  it('needs a two game margin before the tiebreak', () => {
    const state = scoring('tennis');
    play(state, 'aaaa'.repeat(3) + 'bbbb'.repeat(3));
    const outcome = play(state, 'aaaa').at(-1)!;
    expect(outcome.matchWinnerId).toBeNull();
    expect(play(state, 'aaaa').at(-1)!.matchWinnerId).toBe('a');
  });

  it('lets the badminton rally winner serve from the court matching their score', () => {
    const state = scoring('badminton');
    awardPoint(state, 'b');
    expect(state.serverId).toBe('b');
    expect(state.deuceCourt).toBe(false);
    awardPoint(state, 'b');
    expect(state.deuceCourt).toBe(true);
  });

  it('ends badminton at 21 by two or at the 30 point cap', () => {
    const byTwo = scoring('badminton');
    play(byTwo, 'ab'.repeat(20));
    expect(play(byTwo, 'a')[0].matchWinnerId).toBeNull();
    expect(play(byTwo, 'a')[0].matchWinnerId).toBe('a');

    const capped = scoring('badminton');
    play(capped, 'ab'.repeat(29));
    expect(capped.score.points).toEqual({ a: 29, b: 29 });
    expect(play(capped, 'b')[0].matchWinnerId).toBe('b');
  });

  it('rotates the table tennis serve every two points and every point from 10-10', () => {
    const state = scoring('table-tennis');
    const servers = [...'abab'].map((winner) => {
      awardPoint(state, winner);
      return state.serverId;
    });
    expect(servers).toEqual(['a', 'b', 'b', 'a']);
    play(state, 'abababababababab');
    expect(state.score.points).toEqual({ a: 10, b: 10 });
    const first = state.serverId;
    awardPoint(state, 'a');
    expect(state.serverId).not.toBe(first);
    awardPoint(state, 'b');
    expect(state.serverId).toBe(first);
  });

  it('plays table tennis as best of three games and swaps the first server each game', () => {
    const state = scoring('table-tennis');
    const gameOne = play(state, 'a'.repeat(11)).at(-1)!;
    expect(gameOne).toEqual({ gameWon: true, matchWinnerId: null });
    expect(state.serverId).toBe('b');
    expect(state.score.points).toEqual({ a: 0, b: 0 });
    play(state, 'b'.repeat(11));
    expect(play(state, 'a'.repeat(11)).at(-1)!.matchWinnerId).toBe('a');
    expect(state.score.history).toHaveLength(3);
  });
});

describe('racket sports physics', () => {
  it('plans a tennis drive that clears the net and lands on target', () => {
    const p0: Vec3 = [1, 1, 12.5];
    const plan = { speed: 25, spin: 0.25, netMargin: 0.35, apexMin: 0 };
    const launch = planLaunch('tennis', p0, { x: -2, z: -9 }, plan);
    const trajectory = simulateTrajectory('tennis', p0, launch.v0, plan.spin);
    expect(trajectory.netMs).toBeNull();
    const bounce = trajectory.bounces[0];
    expect(Math.hypot(bounce.x + 2, bounce.z + 9)).toBeLessThan(0.35);
  });

  it('dips topspin shorter than a flat shot launched the same way', () => {
    const p0: Vec3 = [0, 1, 12];
    const v0: Vec3 = [0, 4, -24];
    const flat = simulateTrajectory('tennis', p0, v0, 0).bounces[0];
    const heavy = simulateTrajectory('tennis', p0, v0, 1).bounces[0];
    expect(-heavy.z).toBeLessThan(-flat.z - 1);
  });

  it('stops the shuttle where it lands instead of bouncing', () => {
    const p0: Vec3 = [0, 2.3, 5];
    const plan = { speed: 7, spin: 0, netMargin: 1, apexMin: 7 };
    const launch = planLaunch('badminton', p0, { x: 0, z: -6 }, plan);
    const trajectory = simulateTrajectory('badminton', p0, launch.v0, 0);
    expect(trajectory.bounces).toHaveLength(1);
    const last = (trajectory.steps - 1) * 3;
    expect(trajectory.positions[last + 1]).toBeLessThan(0.1);
  });

  it('plans table tennis serves that bounce on each side of the net once', () => {
    const p0: Vec3 = [0.1, 0.98, 1.49];
    const plan = { speed: 4, spin: -0.8, netMargin: 0.03, apexMin: 0 };
    const launch = planTableTennisServe(p0, 1, { x: 0, z: -0.75 }, plan);
    const trajectory = simulateTrajectory('table-tennis', p0, launch.v0, plan.spin);
    expect(trajectory.netMs).toBeNull();
    expect(trajectory.bounces[0].z).toBeGreaterThan(0);
    expect(trajectory.bounces[1].z).toBeLessThan(0);
    expect(Math.abs(trajectory.bounces[1].x)).toBeLessThan(RACKET_COURTS['table-tennis'].halfWidth);
  });

  it('judges a low ball into the net and a long ball out', () => {
    const p0: Vec3 = [0, 0.5, 10];
    const intoNet = simulateTrajectory('tennis', p0, [0, 0.5, -20], 0);
    expect(judgeFlight({ sport: 'tennis', trajectory: intoNet, hitterSide: 1, serve: null, receiverFrom: [0, -12] }).outcome).toBe('net');
    const long = simulateTrajectory('tennis', [0, 1, 10], [0, 8, -30], 0);
    expect(judgeFlight({ sport: 'tennis', trajectory: long, hitterSide: 1, serve: null, receiverFrom: [0, -12] }).outcome).toBe('out');
  });

  it('keeps every extreme aim inside the court and round-trips aims', () => {
    for (const sport of ['tennis', 'badminton', 'table-tennis'] as const) {
      const court = RACKET_COURTS[sport];
      for (const side of [1, -1] as const) {
        for (const aimX of [-100, 0, 100]) {
          for (const aimDepth of [0, 100]) {
            const target = racketAimTarget(sport, side, 'drive', { aimX, aimDepth }, null);
            expect(Math.abs(target.x)).toBeLessThan(court.halfWidth);
            expect(Math.abs(target.z)).toBeLessThan(court.halfLength);
            expect(Math.sign(target.z)).toBe(-side);
            expect(racketAimFromPoint(sport, side, 'drive', target, null)).toEqual({ aimX, aimDepth });
          }
        }
      }
    }
  });

  it('maps deuce serves into the receiver deuce court diagonally', () => {
    const target = racketAimTarget('tennis', 1, 'drive', { aimX: 0, aimDepth: 50 }, { deuce: true });
    // The server stands at +x (their right); the diagonal deuce box is at -x from above.
    expect(target.x).toBeLessThan(0);
    expect(target.z).toBeLessThan(0);
    expect(-target.z).toBeLessThan(RACKET_COURTS.tennis.serviceDepth[1]);
  });
});

describe('RacketSportEngine', () => {
  it('requires exactly two distinct players', () => {
    const { engine } = makeEngine('tennis');
    expect(() => engine.initGame(['a'], {})).toThrow();
    expect(() => engine.initGame(['a', 'a'], {})).toThrow();
  });

  it('rejects malformed rally actions', () => {
    const { engine, clock } = makeEngine('tennis');
    const state = engine.initGame(['a', 'b'], { a: 'A', b: 'B' });
    clock.now = state.serveOpensAt;
    const base = { type: 'rally_shot', shot: 'drive', aimX: 0, aimDepth: 50, timingMs: 0 };
    for (const action of [
      { ...base, aimX: 101 },
      { ...base, aimDepth: -1 },
      { ...base, timingMs: 12.5 },
      { ...base, timingMs: 501 },
      { ...base, shot: 'smash' },
      { ...base, extra: true },
      { type: 'rally_resolve', extra: 1 },
      { type: 'unknown' },
    ]) {
      expect(engine.applyAction(state, 'a', action as never)).toEqual({ valid: false, reason: 'Invalid rally action' });
    }
    expect(engine.applyAction(state, 'ghost', base as never).valid).toBe(false);
  });

  it('only lets the server serve once the serve opens', () => {
    const { engine, clock } = makeEngine('tennis');
    const state = engine.initGame(['a', 'b'], { a: 'A', b: 'B' });
    const serve = { type: 'rally_shot', shot: 'topspin', aimX: 0, aimDepth: 50, timingMs: 0 } as const;
    expect(engine.applyAction(state, 'a', serve)).toEqual({ valid: false, reason: 'Serve not ready' });
    clock.now = state.serveOpensAt;
    expect(engine.applyAction(state, 'b', serve)).toEqual({ valid: false, reason: 'Not your serve' });
    expect(engine.applyAction(state, 'a', serve)).toEqual({ valid: true });
    expect(state.stage).toBe('rally');
    expect(state.flight?.stroke).toBe('serve');
    expect(state.flight?.hitterId).toBe('a');
  });

  it('opens a timed hit window for the receiver and awards unreturned balls after the grace period', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { engine, clock } = makeEngine('tennis', seed);
      const state = engine.initGame(['a', 'b'], { a: 'A', b: 'B' });
      clock.now = state.serveOpensAt;
      engine.applyAction(state, 'a', { type: 'rally_shot', shot: 'topspin', aimX: 0, aimDepth: 50, timingMs: 0 });
      if (state.flight?.outcome !== 'in') continue;
      const flight = state.flight;
      const view = engine.getPlayerView(state, 'b');
      expect(view.canHit).toBe(true);
      expect(view.contactAt).toBe(flight.launchAt + flight.contactMs!);
      expect(engine.getPlayerView(state, 'a').canHit).toBe(false);
      expect('rng' in view).toBe(false);

      clock.now = flight.launchAt + flight.contactMs! + RACKET_RETURN_GRACE_MS - 100;
      expect(engine.applyAction(state, 'a', { type: 'rally_resolve' })).toEqual({ valid: false, reason: 'Ball still in play' });
      clock.now += 200;
      expect(engine.applyAction(state, 'b', { type: 'rally_shot', shot: 'drive', aimX: 0, aimDepth: 50, timingMs: 0 })).toEqual({
        valid: false,
        reason: 'Too late',
      });
      expect(engine.applyAction(state, 'a', { type: 'rally_resolve' })).toEqual({ valid: true });
      expect(state.lastCall).toMatchObject({ kind: 'point', reason: 'unreturned', winnerId: 'a' });
      expect(state.score.points).toEqual({ a: 1, b: 0 });
      expect(state.stats.a.winners).toBe(1);
      expect(state.stage).toBe('serve');
      expect(state.deuceCourt).toBe(false);
      return;
    }
    throw new Error('no legal serve found');
  });

  it('rejects returns before the reaction window and accepts a timed return', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { engine, clock } = makeEngine('badminton', seed);
      const state = engine.initGame(['a', 'b'], { a: 'A', b: 'B' });
      clock.now = state.serveOpensAt;
      engine.applyAction(state, 'a', { type: 'rally_shot', shot: 'lob', aimX: 0, aimDepth: 50, timingMs: 0 });
      if (state.flight?.outcome !== 'in') continue;
      const flight = state.flight;
      clock.now = flight.launchAt + 10;
      const shot = { type: 'rally_shot', shot: 'lob', aimX: 20, aimDepth: 60, timingMs: 0 } as const;
      expect(engine.applyAction(state, 'b', shot)).toEqual({ valid: false, reason: 'Too early' });
      expect(engine.applyAction(state, 'a', shot)).toEqual({ valid: false, reason: 'Not your shot' });
      clock.now = flight.launchAt + flight.contactMs!;
      expect(engine.applyAction(state, 'b', shot)).toEqual({ valid: true });
      expect(state.flight!.hitterId).toBe('b');
      expect(state.flight!.launchAt).toBe(clock.now);
      expect(state.flight!.timing).toBe('perfect');
      expect(state.rallyLength).toBe(2);
      return;
    }
    throw new Error('no legal serve found');
  });

  it('gives a tennis second serve after a fault and a point after a double fault', () => {
    for (let seed = 1; seed < 400; seed++) {
      const { engine, clock } = makeEngine('tennis', seed);
      const state = engine.initGame(['a', 'b'], { a: 'A', b: 'B' });
      const wild = { type: 'rally_shot', shot: 'drive', aimX: 100, aimDepth: 100, timingMs: 380 } as const;
      clock.now = state.serveOpensAt;
      engine.applyAction(state, 'a', wild);
      if (!state.pending || state.pending.reason !== 'fault') continue;
      expect(engine.applyAction(state, 'a', { type: 'rally_resolve' })).toEqual({ valid: false, reason: 'Point not decided yet' });
      expect(engine.applyAction(state, 'b', wild)).toEqual({ valid: false, reason: 'Point is being decided' });
      clock.now = state.pending.resolveAt;
      expect(engine.applyAction(state, 'a', { type: 'rally_resolve' })).toEqual({ valid: true });
      expect(state.faults).toBe(1);
      expect(state.serverId).toBe('a');
      expect(state.lastCall).toMatchObject({ kind: 'fault', winnerId: null });
      expect(state.score.points).toEqual({ a: 0, b: 0 });

      clock.now = state.serveOpensAt;
      engine.applyAction(state, 'a', wild);
      const secondServe = state as RacketSportGameState;
      if (!secondServe.pending || secondServe.pending.reason !== 'double_fault') continue;
      clock.now = secondServe.pending.resolveAt;
      engine.applyAction(state, 'a', { type: 'rally_resolve' });
      expect(state.score.points).toEqual({ a: 0, b: 1 });
      expect(state.stats.a.doubleFaults).toBe(1);
      expect(state.faults).toBe(0);
      return;
    }
    throw new Error('no double fault found');
  });

  it('auto-serves for an idle human after the serve timeout', () => {
    const { engine, clock } = makeEngine('table-tennis');
    const state = engine.initGame(['a', 'b'], { a: 'A', b: 'B' });
    const automatic = engine.getAutomaticAction(state)!;
    expect(automatic.playerId).toBe('a');
    expect(automatic.delayMs).toBe(state.serveOpensAt + RACKET_SERVE_TIMEOUT_MS - clock.now);
    clock.now += automatic.delayMs;
    expect(engine.applyAction(state, automatic.playerId, automatic.action as never).valid).toBe(true);
    expect(state.flight?.hitterId).toBe('a');
  });

  it.each(['tennis', 'badminton', 'table-tennis'] as const)('plays a full %s match between bots without rejected actions', (sport) => {
    const { engine, clock } = makeEngine(sport, 12345);
    const state = engine.initGame(['bot-a', 'bot-b'], { 'bot-a': 'Ace', 'bot-b': 'Blade' });
    const run = runAutomatic(engine, clock, state);
    expect(run.finished).toBe(true);
    expect(run.result?.winnerId).toMatch(/^bot-/);
    expect(state.winnerId).toBe(run.result?.winnerId);
    expect(state.stats['bot-a'].pointsWon + state.stats['bot-b'].pointsWon).toBeGreaterThan(10);
    expect(state.longestRally).toBeGreaterThan(2);
  });

  it('is deterministic for a given seed', () => {
    const first = makeEngine('badminton', 99);
    const second = makeEngine('badminton', 99);
    const a = first.engine.initGame(['bot-a', 'bot-b'], {});
    const b = second.engine.initGame(['bot-a', 'bot-b'], {});
    runAutomatic(first.engine, first.clock, a);
    runAutomatic(second.engine, second.clock, b);
    expect(a.score).toEqual(b.score);
    expect(a.stats).toEqual(b.stats);
  });

  it('ends the match when a player surrenders', () => {
    const { engine } = makeEngine('tennis');
    const state = engine.initGame(['a', 'b'], { a: 'A', b: 'B' });
    const outcome = engine.surrender(state, 'a');
    expect(outcome.valid).toBe(true);
    expect(outcome.result).toMatchObject({ winnerId: 'b', reason: 'surrender', isDraw: false });
    expect(engine.getAutomaticAction(state)).toBeNull();
    expect(engine.surrender(state, 'b').valid).toBe(false);
  });
});
