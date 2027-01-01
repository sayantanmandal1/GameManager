import {
  RACKET_BETWEEN_POINTS_MS,
  RACKET_COURTS,
  RACKET_MATCH_FORMATS,
  RACKET_PERFECT_WINDOW_MS,
  RACKET_RETURN_GRACE_MS,
  RACKET_SERVE_TIMEOUT_MS,
  RACKET_SHOT_TYPES,
  RACKET_SWING_WINDOW_MS,
  RACKET_TIMING_LIMIT_MS,
  racketAimTarget,
  racketHomePosition,
  racketRecover,
  racketServeLayout,
} from '../../../shared';
import type {
  RacketCall,
  RacketCallReason,
  RacketFlight,
  RacketPlayerStats,
  RacketShotType,
  RacketSportAction,
  RacketSportGameState,
  RacketSportKey,
  RacketSportPlayer,
  RacketSportPlayerView,
  RacketSportResult,
  RacketStrokeKind,
  RacketTimingGrade,
} from '../../../shared';
import type { DistinctActionResult, DistinctAutomaticAction, DistinctGameAdapter } from '../distinct-game.adapter';
import { DistinctGamePhase } from '../distinct-game.adapter';
import { hasExactActionShape, isBoundedInteger } from '../action-shape';
import {
  PHYSICS_DT,
  SAMPLE_MS,
  judgeFlight,
  perturbLaunch,
  planLaunch,
  planTableTennisServe,
  sampleTrajectory,
  simulateTrajectory,
} from './racket-physics';
import type { ShotPlan, Vec3 } from './racket-physics';
import { awardPoint, createScore } from './racket-scoring';

export type RacketClock = () => number;
export type RacketSeedSource = () => number;

/** Earliest a receiver may swing after the opponent's shot leaves the racket. */
const MIN_REACTION_MS = 80;
/** How far in the past a late-arriving swing may be placed on the server timeline. */
const MAX_BACKDATE_MS = 300;
const SERVE_CLOCK_TOLERANCE_MS = 150;
const OPENING_DELAY_MS = 2600;
const FAULT_RESET_MS = 1200;
const GAME_BREAK_MS = 900;
const CALL_LINGER_MS = 420;
const BOT_SERVE_DELAY_MS = 750;
const BOT_TIMING_SIGMA_MS = 85;
const AUTO_SERVE_TIMING_MS = 140;
/** Timers may fire a few ms early relative to Date.now(); due checks allow this slack. */
const TIMER_SLACK_MS = 30;

interface ShotSpec {
  plan: ShotPlan;
  stroke: RacketStrokeKind;
  /** Aim band to use when mapping depth. */
  band: RacketShotType;
  /** Serve depth range override as aimDepth bounds (0-100). */
  serveDepth?: [number, number];
}

interface SportTuning {
  /** Base yaw error in radians for a perfectly timed shot. */
  yaw: number;
  pitch: number;
  speed: number;
}

const TUNING: Record<RacketSportKey, SportTuning> = {
  tennis: { yaw: 0.034, pitch: 0.02, speed: 0.04 },
  badminton: { yaw: 0.085, pitch: 0.033, speed: 0.075 },
  'table-tennis': { yaw: 0.046, pitch: 0.017, speed: 0.04 },
};

function shotSpec(sport: RacketSportKey, shot: RacketShotType, contactY: number, serve: boolean): ShotSpec {
  const surface = RACKET_COURTS[sport].surfaceY;
  if (sport === 'tennis') {
    if (serve) {
      if (shot === 'drive') return { plan: { speed: 38, spin: 0.05, netMargin: 0.07, apexMin: 0 }, stroke: 'serve', band: shot };
      if (shot === 'slice' || shot === 'drop') return { plan: { speed: 31, spin: -0.5, netMargin: 0.2, apexMin: 0 }, stroke: 'serve', band: shot };
      return { plan: { speed: 28, spin: 1, netMargin: 0.35, apexMin: 0 }, stroke: 'serve', band: shot };
    }
    if (contactY >= 2.2 && shot !== 'lob' && shot !== 'drop') {
      return { plan: { speed: 32, spin: 0.2, netMargin: 0.15, apexMin: 0 }, stroke: 'smash', band: 'drive' };
    }
    switch (shot) {
      case 'drive':
        return { plan: { speed: 25, spin: 0.25, netMargin: 0.35, apexMin: 0 }, stroke: 'drive', band: shot };
      case 'topspin':
        return { plan: { speed: 21, spin: 1, netMargin: 0.8, apexMin: 0 }, stroke: 'topspin', band: shot };
      case 'slice':
        return { plan: { speed: 17, spin: -0.8, netMargin: 0.3, apexMin: 0 }, stroke: 'slice', band: shot };
      case 'lob':
        return { plan: { speed: 10, spin: 0.5, netMargin: 1.5, apexMin: 6.5 }, stroke: 'lob', band: shot };
      case 'drop':
        return { plan: { speed: 8, spin: -1, netMargin: 0.25, apexMin: 0 }, stroke: 'drop', band: shot };
    }
  }
  if (sport === 'badminton') {
    if (serve) {
      if (shot === 'lob') return { plan: { speed: 7, spin: 0, netMargin: 1, apexMin: 5 }, stroke: 'serve', band: shot, serveDepth: [75, 100] };
      if (shot === 'drive') return { plan: { speed: 9, spin: 0, netMargin: 0.5, apexMin: 2.9 }, stroke: 'serve', band: shot, serveDepth: [75, 100] };
      return { plan: { speed: 5, spin: 0, netMargin: 0.06, apexMin: 0 }, stroke: 'serve', band: shot, serveDepth: [0, 18] };
    }
    if ((shot === 'topspin' || shot === 'drive') && contactY >= 1.9) {
      return { plan: { speed: 16, spin: 0, netMargin: 0.22, apexMin: 0 }, stroke: 'smash', band: 'topspin' };
    }
    switch (shot) {
      case 'drive':
      case 'topspin':
        return { plan: { speed: 11, spin: 0, netMargin: 0.3, apexMin: 0 }, stroke: 'drive', band: 'drive' };
      case 'slice':
        return { plan: { speed: 4, spin: 0, netMargin: 0.12, apexMin: 0 }, stroke: 'slice', band: shot };
      case 'lob':
        return { plan: { speed: 7, spin: 0, netMargin: 1, apexMin: 7 }, stroke: 'lob', band: shot };
      case 'drop':
        return { plan: { speed: 6, spin: 0, netMargin: 0.3, apexMin: 0 }, stroke: 'drop', band: shot };
    }
  }
  if (serve) {
    const spin = { drive: 0.2, topspin: 0.8, slice: -0.8, lob: 0.3, drop: -0.5 }[shot];
    const speed = { drive: 6, topspin: 5, slice: 4, lob: 4, drop: 3.5 }[shot];
    return { plan: { speed, spin, netMargin: 0.03, apexMin: 0 }, stroke: 'serve', band: shot };
  }
  if (contactY >= surface + 0.5 && shot !== 'drop' && shot !== 'slice' && shot !== 'lob') {
    return { plan: { speed: 11, spin: 0.3, netMargin: 0.05, apexMin: 0 }, stroke: 'smash', band: 'drive' };
  }
  switch (shot) {
    case 'drive':
      return { plan: { speed: 7.5, spin: 0.3, netMargin: 0.05, apexMin: 0 }, stroke: 'drive', band: shot };
    case 'topspin':
      return { plan: { speed: 6.5, spin: 1, netMargin: 0.12, apexMin: 0 }, stroke: 'topspin', band: shot };
    case 'slice':
      return { plan: { speed: 4.5, spin: -0.9, netMargin: 0.08, apexMin: 0 }, stroke: 'slice', band: shot };
    case 'lob':
      return { plan: { speed: 3.2, spin: 0.6, netMargin: 0.5, apexMin: 1.6 }, stroke: 'lob', band: shot };
    case 'drop':
      return { plan: { speed: 3, spin: -0.5, netMargin: 0.04, apexMin: 0 }, stroke: 'drop', band: shot };
  }
}

/** 1 inside the perfect window, falling linearly to 0 at the edge of the swing window. */
export function timingQuality(timingMs: number): number {
  const off = Math.abs(timingMs);
  if (off <= RACKET_PERFECT_WINDOW_MS) return 1;
  return Math.max(0, 1 - (off - RACKET_PERFECT_WINDOW_MS) / (RACKET_SWING_WINDOW_MS - RACKET_PERFECT_WINDOW_MS));
}

export function timingGrade(timingMs: number): RacketTimingGrade {
  const off = Math.abs(timingMs);
  if (off <= RACKET_PERFECT_WINDOW_MS) return 'perfect';
  if (off <= 150) return 'good';
  return timingMs < 0 ? 'early' : 'late';
}

function nextRandom(state: { rng: number }): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function gaussian(state: { rng: number }): number {
  const u = Math.max(1e-9, nextRandom(state));
  const v = nextRandom(state);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Stateless hash so automatic bot decisions are identical when re-read at timer fire time. */
function hashUnit(a: number, b: number, salt: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + salt, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function emptyStats(): RacketPlayerStats {
  return { winners: 0, errors: 0, aces: 0, doubleFaults: 0, perfectShots: 0, fastestKmh: 0, pointsWon: 0 };
}

const CALL_HEADLINES: Record<RacketCallReason, string> = {
  ace: 'Ace',
  winner: 'Winner',
  unreturned: 'Unreturned',
  out: 'Out',
  net: 'Net',
  fault: 'Fault',
  double_fault: 'Double fault',
  serve_fault: 'Service fault',
};

export abstract class RacketSportEngine<Key extends RacketSportKey>
  implements DistinctGameAdapter<RacketSportGameState, RacketSportAction, RacketSportPlayerView, RacketSportResult, Key>
{
  abstract readonly key: Key;
  abstract readonly rulesetId: string;
  readonly minPlayers = 2;
  readonly maxPlayers = 2;

  constructor(
    private readonly clock: RacketClock = () => Date.now(),
    private readonly seedSource: RacketSeedSource = () => Math.floor(Math.random() * 4294967296) >>> 0,
  ) {}

  initGame(playerIds: string[], playerNames: Record<string, string>): RacketSportGameState {
    if (playerIds.length !== 2 || new Set(playerIds).size !== 2) {
      throw new Error(`${this.key} requires exactly two distinct players`);
    }
    const now = this.clock();
    const layout = racketServeLayout(this.key, 1, true);
    const players: [RacketSportPlayer, RacketSportPlayer] = [
      {
        id: playerIds[0],
        name: playerNames[playerIds[0]] || 'Player 1',
        side: 1,
        isBot: playerIds[0].startsWith('bot-'),
        position: layout.server,
        positionAt: now,
      },
      {
        id: playerIds[1],
        name: playerNames[playerIds[1]] || 'Player 2',
        side: -1,
        isBot: playerIds[1].startsWith('bot-'),
        position: layout.receiver,
        positionAt: now,
      },
    ];
    return {
      gameKey: this.key,
      players,
      phase: DistinctGamePhase.PLAYING as 'playing',
      stage: 'serve',
      serverId: playerIds[0],
      gameFirstServerId: playerIds[0],
      deuceCourt: true,
      faults: 0,
      serveOpensAt: now + OPENING_DELAY_MS,
      flight: null,
      pending: null,
      lastCall: null,
      score: createScore([playerIds[0], playerIds[1]]),
      rallyLength: 0,
      longestRally: 0,
      stats: { [playerIds[0]]: emptyStats(), [playerIds[1]]: emptyStats() },
      seq: 0,
      rng: this.seedSource() >>> 0,
      winnerId: null,
      isDraw: false,
      finishReason: null,
    };
  }

  applyAction(
    state: RacketSportGameState,
    playerId: string,
    action: RacketSportAction,
  ): DistinctActionResult<RacketSportResult> {
    if (state.phase !== DistinctGamePhase.PLAYING) return { valid: false, reason: 'Game already finished' };
    const player = state.players.find((candidate) => candidate.id === playerId);
    if (!player) return { valid: false, reason: 'Player not found' };

    if (hasExactActionShape(action, 'rally_resolve', [])) {
      return this.resolve(state);
    }
    if (
      hasExactActionShape(action, 'rally_shot', ['shot', 'aimX', 'aimDepth', 'timingMs'])
      && typeof action.shot === 'string'
      && RACKET_SHOT_TYPES.includes(action.shot as RacketShotType)
      && isBoundedInteger(action.aimX, -100, 100)
      && isBoundedInteger(action.aimDepth, 0, 100)
      && isBoundedInteger(action.timingMs, -RACKET_TIMING_LIMIT_MS, RACKET_TIMING_LIMIT_MS)
    ) {
      return this.shoot(state, player, {
        shot: action.shot as RacketShotType,
        aimX: action.aimX,
        aimDepth: action.aimDepth,
        timingMs: action.timingMs,
      });
    }
    return { valid: false, reason: 'Invalid rally action' };
  }

  getPlayerView(state: RacketSportGameState, playerId: string): RacketSportPlayerView {
    const now = this.clock();
    const playing = state.phase === DistinctGamePhase.PLAYING;
    const canServe = playing && state.stage === 'serve' && state.serverId === playerId && !state.pending;
    const flight = state.flight;
    const canHit = Boolean(
      playing
        && state.stage === 'rally'
        && !state.pending
        && flight
        && flight.outcome === 'in'
        && flight.receiverId === playerId
        && flight.contactMs !== null,
    );
    return {
      gameKey: state.gameKey,
      youId: playerId,
      serverNow: now,
      players: state.players,
      phase: state.phase,
      stage: state.stage,
      serverId: state.serverId,
      deuceCourt: state.deuceCourt,
      faults: state.faults,
      serveOpensAt: state.serveOpensAt,
      serveExpiresAt: state.serveOpensAt + RACKET_SERVE_TIMEOUT_MS,
      flight,
      lastCall: state.lastCall,
      score: state.score,
      rallyLength: state.rallyLength,
      longestRally: state.longestRally,
      stats: state.stats,
      winnerId: state.winnerId,
      isDraw: false,
      canAct: canServe || canHit,
      canServe,
      canHit,
      contactAt: canHit && flight && flight.contactMs !== null ? flight.launchAt + flight.contactMs : null,
      matchFormat: RACKET_MATCH_FORMATS[state.gameKey],
    };
  }

  getAutomaticAction(state: RacketSportGameState): DistinctAutomaticAction | null {
    if (state.phase !== DistinctGamePhase.PLAYING) return null;
    const now = this.clock();
    if (state.pending) {
      return { playerId: state.pending.strikerId, action: { type: 'rally_resolve' }, delayMs: Math.max(0, state.pending.resolveAt - now) };
    }
    if (state.stage === 'serve') {
      const server = this.playerById(state, state.serverId);
      if (server.isBot) {
        return {
          playerId: server.id,
          action: this.botShot(state, server, true),
          delayMs: Math.max(0, state.serveOpensAt + BOT_SERVE_DELAY_MS - now),
        };
      }
      return {
        playerId: server.id,
        action: { type: 'rally_shot', shot: 'drive', aimX: 0, aimDepth: 55, timingMs: AUTO_SERVE_TIMING_MS },
        delayMs: Math.max(0, state.serveOpensAt + RACKET_SERVE_TIMEOUT_MS - now),
      };
    }
    const flight = state.flight;
    if (!flight || flight.contactMs === null) return null;
    const contactAt = flight.launchAt + flight.contactMs;
    const receiver = this.playerById(state, flight.receiverId);
    if (receiver.isBot) {
      const action = this.botShot(state, receiver, false);
      const swingAt = Math.max(contactAt + action.timingMs, flight.launchAt + MIN_REACTION_MS + 40);
      return { playerId: receiver.id, action, delayMs: Math.max(0, swingAt - now) };
    }
    return {
      playerId: flight.hitterId,
      action: { type: 'rally_resolve' },
      delayMs: Math.max(0, contactAt + RACKET_RETURN_GRACE_MS - now),
    };
  }

  surrender(state: RacketSportGameState, playerId: string): DistinctActionResult<RacketSportResult> {
    if (state.phase !== DistinctGamePhase.PLAYING) return { valid: false, reason: 'Game already finished' };
    const loser = state.players.find((player) => player.id === playerId);
    if (!loser) return { valid: false, reason: 'Player not found' };
    const winner = this.opponent(state, playerId);
    state.phase = DistinctGamePhase.FINISHED as 'finished';
    state.winnerId = winner.id;
    state.finishReason = 'surrender';
    state.pending = null;
    return { valid: true, result: this.getResult(state) };
  }

  getResult(state: RacketSportGameState): RacketSportResult {
    if (!state.finishReason || !state.winnerId) throw new Error(`${this.key} game is not finished`);
    return {
      gameKey: state.gameKey,
      winnerId: state.winnerId,
      isDraw: false,
      reason: state.finishReason,
      score: state.score,
      stats: state.stats,
    };
  }

  private shoot(
    state: RacketSportGameState,
    player: RacketSportPlayer,
    input: { shot: RacketShotType; aimX: number; aimDepth: number; timingMs: number },
  ): DistinctActionResult<RacketSportResult> {
    const now = this.clock();
    if (state.pending) return { valid: false, reason: 'Point is being decided' };

    if (state.stage === 'serve') {
      if (state.serverId !== player.id) return { valid: false, reason: 'Not your serve' };
      if (now + SERVE_CLOCK_TOLERANCE_MS < state.serveOpensAt) return { valid: false, reason: 'Serve not ready' };
      const layout = racketServeLayout(this.key, player.side, state.deuceCourt);
      this.launch(state, player, input, {
        launchAt: now,
        contact: layout.contact,
        hitterFrom: layout.server,
        stretch: 0,
        serve: true,
      });
      return { valid: true };
    }

    const flight = state.flight;
    if (!flight || flight.outcome !== 'in' || flight.contactMs === null || !flight.contactPoint) {
      return { valid: false, reason: 'No ball to play' };
    }
    if (flight.receiverId !== player.id) return { valid: false, reason: 'Not your shot' };
    const contactAt = flight.launchAt + flight.contactMs;
    if (now + TIMER_SLACK_MS < flight.launchAt + MIN_REACTION_MS) return { valid: false, reason: 'Too early' };
    if (now > contactAt + RACKET_RETURN_GRACE_MS) return { valid: false, reason: 'Too late' };
    const launchAt = Math.min(now, Math.max(now - MAX_BACKDATE_MS, flight.launchAt + MIN_REACTION_MS, contactAt + input.timingMs));
    this.launch(state, player, input, {
      launchAt,
      contact: flight.contactPoint,
      hitterFrom: flight.receiverTo,
      stretch: flight.receiverStretch,
      serve: false,
    });
    return { valid: true };
  }

  private launch(
    state: RacketSportGameState,
    hitter: RacketSportPlayer,
    input: { shot: RacketShotType; aimX: number; aimDepth: number; timingMs: number },
    context: { launchAt: number; contact: [number, number, number]; hitterFrom: [number, number]; stretch: number; serve: boolean },
  ): void {
    const sport = this.key;
    const receiver = this.opponent(state, hitter.id);
    const spec = shotSpec(sport, input.shot, context.contact[1], context.serve);
    const serveRule = context.serve ? { deuce: state.deuceCourt } : null;
    let aimDepth = input.aimDepth;
    if (spec.serveDepth) {
      aimDepth = Math.round(spec.serveDepth[0] + ((spec.serveDepth[1] - spec.serveDepth[0]) * input.aimDepth) / 100);
    }
    const target = racketAimTarget(sport, hitter.side, spec.band, { aimX: input.aimX, aimDepth }, serveRule);

    const quality = timingQuality(input.timingMs);
    const grade = timingGrade(input.timingMs);
    const plan: ShotPlan = { ...spec.plan, speed: spec.plan.speed * (grade === 'perfect' ? 1.06 : 1 - 0.08 * (1 - quality)) };
    const p0: Vec3 = [context.contact[0], context.contact[1], context.contact[2]];
    const planned = context.serve && sport === 'table-tennis'
      ? planTableTennisServe(p0, hitter.side, target, plan)
      : planLaunch(sport, p0, target, plan);

    const tuning = TUNING[sport];
    const stretch = Math.max(0, Math.min(1, context.stretch));
    const miss = 1 - quality;
    const composure = context.serve ? (sport === 'table-tennis' ? 0.5 : state.faults > 0 ? 0.55 : 0.8) : 1;
    const timingBias = Math.max(-1, Math.min(1, input.timingMs / RACKET_SWING_WINDOW_MS));
    const yaw = composure * tuning.yaw * ((0.35 + 1.9 * miss) * gaussian(state) + 1.2 * timingBias * miss) + 0.06 * stretch * stretch * gaussian(state);
    const pitch = composure * tuning.pitch * (1 + 3.5 * miss) * gaussian(state) + 0.04 * stretch * stretch * gaussian(state);
    const speedScale = 1 + composure * tuning.speed * (1 + 3 * miss) * gaussian(state) + 0.06 * stretch * stretch * gaussian(state);
    const v0 = perturbLaunch(planned.v0, yaw, pitch, Math.max(0.6, speedScale));

    const trajectory = simulateTrajectory(sport, p0, v0, spec.plan.spin);
    const receiverFrom = racketRecover(
      sport,
      receiver.position,
      racketHomePosition(sport, receiver.side),
      (context.launchAt - receiver.positionAt) / 1000,
    );
    const judged = judgeFlight({ sport, trajectory, hitterSide: hitter.side, serve: serveRule, receiverFrom });

    state.seq += 1;
    const speedKmh = Math.round(Math.hypot(v0[0], v0[1], v0[2]) * 3.6);
    const flight: RacketFlight = {
      seq: state.seq,
      hitterId: hitter.id,
      receiverId: receiver.id,
      stroke: spec.stroke,
      launchAt: context.launchAt,
      sampleMs: SAMPLE_MS,
      samples: sampleTrajectory(trajectory, judged.endStep),
      bounces: trajectory.bounces
        .filter((bounce) => bounce.step <= judged.endStep)
        .map((bounce) => ({
          ms: Math.round(bounce.ms),
          x: Math.round(bounce.x * 1000) / 1000,
          y: Math.round(bounce.y * 1000) / 1000,
          z: Math.round(bounce.z * 1000) / 1000,
          inside: bounce !== judged.landing || (judged.outcome !== 'out' && judged.outcome !== 'net'),
        })),
      contactMs: judged.contactStep === null || judged.outcome !== 'in' ? null : Math.round(judged.contactStep * PHYSICS_DT * 1000),
      contactPoint: judged.outcome === 'in' ? judged.contactPoint : null,
      netMs: trajectory.netMs === null ? null : Math.round(trajectory.netMs),
      target: { x: Math.round(target.x * 1000) / 1000, z: Math.round(target.z * 1000) / 1000 },
      outcome: judged.outcome,
      timing: grade,
      speedKmh,
      spin: spec.plan.spin,
      hitterFrom: context.hitterFrom,
      receiverFrom,
      receiverTo: judged.receiverTo,
      receiverStretch: judged.stretch,
    };
    state.flight = flight;
    state.stage = 'rally';
    state.rallyLength += 1;

    const stats = state.stats[hitter.id];
    if (grade === 'perfect') stats.perfectShots += 1;
    if (speedKmh > stats.fastestKmh) stats.fastestKmh = speedKmh;

    hitter.position = context.hitterFrom;
    hitter.positionAt = context.launchAt;
    if (judged.outcome === 'in' && flight.contactMs !== null) {
      receiver.position = judged.receiverTo;
      receiver.positionAt = context.launchAt + flight.contactMs;
    } else {
      receiver.position = receiverFrom;
      receiver.positionAt = context.launchAt;
    }

    if (judged.outcome === 'in') return;
    const resolveAt = context.launchAt + Math.round(judged.decisionMs) + CALL_LINGER_MS;
    if (context.serve) {
      if (judged.serveFault) {
        if (sport === 'tennis' && state.faults === 0) {
          state.pending = { winnerId: null, reason: 'fault', strikerId: hitter.id, resolveAt };
        } else {
          state.pending = {
            winnerId: receiver.id,
            reason: sport === 'tennis' ? 'double_fault' : 'serve_fault',
            strikerId: hitter.id,
            resolveAt,
          };
        }
        return;
      }
      state.pending = { winnerId: hitter.id, reason: 'ace', strikerId: hitter.id, resolveAt };
      return;
    }
    if (judged.outcome === 'winner') {
      state.pending = { winnerId: hitter.id, reason: 'winner', strikerId: hitter.id, resolveAt };
    } else {
      state.pending = { winnerId: receiver.id, reason: judged.outcome, strikerId: hitter.id, resolveAt };
    }
  }

  private resolve(state: RacketSportGameState): DistinctActionResult<RacketSportResult> {
    const now = this.clock();
    if (state.pending) {
      if (now + TIMER_SLACK_MS < state.pending.resolveAt) return { valid: false, reason: 'Point not decided yet' };
      const pending = state.pending;
      state.pending = null;
      return this.finishPoint(state, pending.winnerId, pending.reason, pending.strikerId, now);
    }
    const flight = state.flight;
    if (state.stage === 'rally' && flight && flight.outcome === 'in' && flight.contactMs !== null) {
      if (now + TIMER_SLACK_MS < flight.launchAt + flight.contactMs + RACKET_RETURN_GRACE_MS) {
        return { valid: false, reason: 'Ball still in play' };
      }
      return this.finishPoint(state, flight.hitterId, 'unreturned', flight.hitterId, now);
    }
    return { valid: false, reason: 'Nothing to resolve' };
  }

  private finishPoint(
    state: RacketSportGameState,
    winnerId: string | null,
    reason: RacketCallReason,
    strikerId: string,
    now: number,
  ): DistinctActionResult<RacketSportResult> {
    const callId = (state.lastCall?.id ?? 0) + 1;
    if (winnerId === null) {
      state.faults = 1;
      state.stage = 'serve';
      state.serveOpensAt = now + FAULT_RESET_MS;
      state.lastCall = { id: callId, kind: 'fault', reason, winnerId: null, strikerId, at: now, rallyLength: 1, headline: CALL_HEADLINES[reason] };
      this.placeForServe(state, state.serveOpensAt);
      return { valid: true };
    }

    const winnerStats = state.stats[winnerId];
    const strikerStats = state.stats[strikerId];
    winnerStats.pointsWon += 1;
    if (reason === 'ace') {
      winnerStats.aces += 1;
      winnerStats.winners += 1;
    } else if (reason === 'winner' || reason === 'unreturned') {
      winnerStats.winners += 1;
    } else if (reason === 'double_fault') {
      strikerStats.doubleFaults += 1;
      strikerStats.errors += 1;
    } else {
      strikerStats.errors += 1;
    }

    const rallyLength = state.rallyLength;
    state.longestRally = Math.max(state.longestRally, rallyLength);
    const outcome = awardPoint(state, winnerId);
    const winnerName = this.playerById(state, winnerId).name;
    let headline = `${CALL_HEADLINES[reason]} · point ${winnerName}`;
    if (outcome.matchWinnerId) headline = `${CALL_HEADLINES[reason]} · match ${winnerName}`;
    else if (outcome.gameWon) headline = `${CALL_HEADLINES[reason]} · game ${winnerName}`;
    const call: RacketCall = { id: callId, kind: 'point', reason, winnerId, strikerId, at: now, rallyLength, headline };
    state.lastCall = call;
    state.faults = 0;
    state.rallyLength = 0;

    if (outcome.matchWinnerId) {
      state.phase = DistinctGamePhase.FINISHED as 'finished';
      state.winnerId = outcome.matchWinnerId;
      state.finishReason = 'match';
      state.stage = 'serve';
      return { valid: true, result: this.getResult(state) };
    }
    state.stage = 'serve';
    state.serveOpensAt = now + RACKET_BETWEEN_POINTS_MS + (outcome.gameWon ? GAME_BREAK_MS : 0);
    this.placeForServe(state, state.serveOpensAt);
    return { valid: true };
  }

  private placeForServe(state: RacketSportGameState, at: number): void {
    const server = this.playerById(state, state.serverId);
    const receiver = this.opponent(state, server.id);
    const layout = racketServeLayout(this.key, server.side, state.deuceCourt);
    server.position = layout.server;
    server.positionAt = at;
    receiver.position = layout.receiver;
    receiver.positionAt = at;
  }

  private botShot(
    state: RacketSportGameState,
    bot: RacketSportPlayer,
    serve: boolean,
  ): { type: 'rally_shot'; shot: RacketShotType; aimX: number; aimDepth: number; timingMs: number } {
    const roll = (salt: number) => hashUnit(state.seq, state.rng, salt);
    const opponent = this.opponent(state, bot.id);
    const contactY = serve ? 0 : state.flight?.contactPoint?.[1] ?? 1;
    let shot: RacketShotType;
    if (serve) {
      const serves: RacketShotType[] = this.key === 'badminton' ? ['drop', 'drop', 'lob', 'drive'] : ['drive', 'topspin', 'topspin', 'slice'];
      shot = state.faults > 0 && this.key === 'tennis' ? 'topspin' : serves[Math.floor(roll(1) * serves.length)];
    } else {
      const high = this.key === 'tennis' ? contactY >= 2.2 : this.key === 'badminton' ? contactY >= 1.9 : contactY >= RACKET_COURTS[this.key].surfaceY + 0.5;
      const weights: Array<[RacketShotType, number]> = high
        ? [['topspin', 6], ['drive', 2], ['drop', 1]]
        : [['drive', 32], ['topspin', 30], ['slice', 16], ['lob', 8], ['drop', 14]];
      const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
      let pick = roll(2) * total;
      shot = weights[weights.length - 1][0];
      for (const [candidate, weight] of weights) {
        pick -= weight;
        if (pick < 0) {
          shot = candidate;
          break;
        }
      }
    }
    // Aim away from where the opponent stands (in the bot's own left/right frame).
    const opponentRight = opponent.position[0] * bot.side;
    const away = opponentRight > 0 ? -1 : 1;
    const aimX = Math.round(away * (25 + roll(3) * 60) * (roll(4) < 0.2 ? -1 : 1));
    const aimDepth = Math.round(40 + roll(5) * 55);
    const u = Math.max(1e-9, roll(6));
    const normal = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * roll(7));
    const timingMs = serve
      ? Math.round(Math.max(-140, Math.min(140, normal * 45)))
      : Math.round(Math.max(-RACKET_SWING_WINDOW_MS + 20, Math.min(RACKET_SWING_WINDOW_MS - 20, normal * BOT_TIMING_SIGMA_MS)));
    return { type: 'rally_shot', shot, aimX, aimDepth, timingMs };
  }

  private playerById(state: RacketSportGameState, playerId: string): RacketSportPlayer {
    const player = state.players.find((candidate) => candidate.id === playerId);
    if (!player) throw new Error('Player not found');
    return player;
  }

  private opponent(state: RacketSportGameState, playerId: string): RacketSportPlayer {
    const other = state.players.find((candidate) => candidate.id !== playerId);
    if (!other) throw new Error('Opponent not found');
    return other;
  }
}

export class TennisEngine extends RacketSportEngine<'tennis'> {
  readonly key = 'tennis' as const;
  readonly rulesetId = 'tennis.short-set-physics.v1';
}

export class BadmintonEngine extends RacketSportEngine<'badminton'> {
  readonly key = 'badminton' as const;
  readonly rulesetId = 'badminton.rally-21-physics.v1';
}

export class TableTennisEngine extends RacketSportEngine<'table-tennis'> {
  readonly key = 'table-tennis' as const;
  readonly rulesetId = 'table-tennis.best-of-3-physics.v1';
}
