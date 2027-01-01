import {
  RACKET_COURTS,
  RACKET_SWING_WINDOW_MS,
  racketHomePosition,
  racketRecover,
  racketServeLayout,
  type RacketFlight,
  type RacketSportKey,
  type RacketSportPlayerView,
} from '@/shared';

export type Vec3 = [number, number, number];

/**
 * Estimates the server clock from the `serverNow` stamp on each view. The newest lowest-latency
 * sample wins immediately; slower samples only nudge the estimate so the clock never jitters.
 */
export class ServerClock {
  private offset: number | null = null;

  sync(serverNow: number, localNow = Date.now()): void {
    if (!Number.isFinite(serverNow)) return;
    const sample = serverNow - localNow;
    if (this.offset === null || sample > this.offset || Math.abs(sample - this.offset) > 1500) {
      this.offset = sample;
      return;
    }
    this.offset += (sample - this.offset) * 0.04;
  }

  now(localNow = Date.now()): number {
    return localNow + (this.offset ?? 0);
  }
}

const EXTENSION_MS = 1600;
const DRAG: Record<RacketSportKey, number> = { tennis: 0.12, badminton: 2.2, 'table-tennis': 0.35 };

export interface BallTrack {
  seq: number;
  sampleMs: number;
  points: Vec3[];
  /** Index of the last server-provided sample; later points are a cosmetic continuation. */
  serverEnd: number;
}

export function surfaceUnder(sport: RacketSportKey, x: number, z: number): number {
  const court = RACKET_COURTS[sport];
  if (sport !== 'table-tennis') return 0;
  return Math.abs(x) <= court.halfWidth && Math.abs(z) <= court.halfLength ? court.surfaceY : 0;
}

/**
 * Builds the displayed path for a flight: the server samples plus a short physical continuation so
 * an unreturned or dead ball keeps rolling and bouncing instead of freezing in mid-air.
 */
export function buildBallTrack(sport: RacketSportKey, flight: RacketFlight): BallTrack {
  const points: Vec3[] = [];
  for (let index = 0; index + 2 < flight.samples.length; index += 3) {
    points.push([flight.samples[index], flight.samples[index + 1], flight.samples[index + 2]]);
  }
  if (points.length === 0) points.push([0, 1, 0]);
  const serverEnd = points.length - 1;
  const dt = flight.sampleMs / 1000;
  const court = RACKET_COURTS[sport];
  const last = points[serverEnd];
  const before = points[Math.max(0, serverEnd - 1)];
  let velocity: Vec3 = serverEnd > 0
    ? [(last[0] - before[0]) / dt, (last[1] - before[1]) / dt, (last[2] - before[2]) / dt]
    : [0, 0, 0];
  if (flight.outcome === 'net') velocity = [velocity[0] * 0.15, Math.min(0, velocity[1]) * 0.2, -velocity[2] * 0.12];
  let position: Vec3 = [...last];
  const steps = Math.round(EXTENSION_MS / flight.sampleMs);
  const drag = DRAG[sport];
  let resting = false;
  for (let step = 0; step < steps && !resting; step += 1) {
    const sub = 4;
    const h = dt / sub;
    for (let index = 0; index < sub; index += 1) {
      const decay = Math.exp(-drag * h);
      velocity = [velocity[0] * decay, velocity[1] * decay - 9.81 * h, velocity[2] * decay];
      position = [position[0] + velocity[0] * h, position[1] + velocity[1] * h, position[2] + velocity[2] * h];
      const floor = surfaceUnder(sport, position[0], position[2]) + court.ballRadius;
      if (position[1] < floor && velocity[1] < 0) {
        position[1] = floor;
        const restitution = sport === 'badminton' ? 0.05 : 0.62;
        velocity = [velocity[0] * 0.8, -velocity[1] * restitution, velocity[2] * 0.8];
        if (Math.abs(velocity[1]) < 0.4 && Math.hypot(velocity[0], velocity[2]) < 0.3) resting = true;
      }
    }
    points.push([position[0], position[1], position[2]]);
  }
  return { seq: flight.seq, sampleMs: flight.sampleMs, points, serverEnd };
}

/** Ball position along a track `elapsedMs` after launch, with its velocity in m/s. */
export function sampleTrack(track: BallTrack, elapsedMs: number): { position: Vec3; velocity: Vec3 } {
  const { points, sampleMs } = track;
  const maxIndex = points.length - 1;
  const raw = Math.max(0, elapsedMs) / sampleMs;
  const index = Math.min(maxIndex, Math.floor(raw));
  const next = Math.min(maxIndex, index + 1);
  const amount = index === maxIndex ? 0 : raw - index;
  const a = points[index];
  const b = points[next];
  const position: Vec3 = [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount];
  const seconds = sampleMs / 1000;
  const velocity: Vec3 = next === index
    ? [0, 0, 0]
    : [(b[0] - a[0]) / seconds, (b[1] - a[1]) / seconds, (b[2] - a[2]) / seconds];
  return { position, velocity };
}

function smoothstep(value: number): number {
  const clamped = Math.min(1, Math.max(0, value));
  return clamped * clamped * (3 - 2 * clamped);
}

export type SwingKind = 'forehand' | 'backhand' | 'overhead' | 'serve';

export interface PlayerPose {
  x: number;
  z: number;
}

/** Where each player should stand at server time `t`, derived only from the authoritative view. */
export function playerTargets(view: RacketSportPlayerView, t: number): [PlayerPose, PlayerPose] {
  const sport = view.gameKey;
  const flight = view.flight;
  return view.players.map((player) => {
    if (view.stage === 'serve' || !flight) {
      const server = view.players.find((candidate) => candidate.id === view.serverId) ?? view.players[0];
      const layout = racketServeLayout(sport, server.side, view.deuceCourt);
      const spot = player.id === server.id ? layout.server : layout.receiver;
      return { x: spot[0], z: spot[1] };
    }
    if (player.id === flight.receiverId) {
      const reachMs = flight.contactMs ?? Math.max(400, (flight.samples.length / 3) * flight.sampleMs);
      const reaction = 140;
      const progress = smoothstep((t - flight.launchAt - reaction) / Math.max(120, reachMs - reaction - 40));
      return {
        x: flight.receiverFrom[0] + (flight.receiverTo[0] - flight.receiverFrom[0]) * progress,
        z: flight.receiverFrom[1] + (flight.receiverTo[1] - flight.receiverFrom[1]) * progress,
      };
    }
    const recovered = racketRecover(
      sport,
      flight.hitterFrom,
      racketHomePosition(sport, player.side),
      Math.max(0, t - flight.launchAt - 260) / 1000,
    );
    return { x: recovered[0], z: recovered[1] };
  }) as [PlayerPose, PlayerPose];
}

/** Forehand or backhand for a right-handed player facing the net, or an overhead for high balls. */
export function swingKindFor(
  sport: RacketSportKey,
  side: 1 | -1,
  body: { x: number },
  contact: Vec3,
  stroke: string,
): SwingKind {
  if (stroke === 'serve') return sport === 'table-tennis' ? 'forehand' : 'serve';
  const court = RACKET_COURTS[sport];
  const height = contact[1] - court.surfaceY;
  if (stroke === 'smash' || (sport !== 'table-tennis' && height > (sport === 'badminton' ? 1.9 : 1.75))) return 'overhead';
  return (contact[0] - body.x) * side >= -0.05 ? 'forehand' : 'backhand';
}

/** Timing offset for a swing now relative to the contact moment, with an early/late verdict. */
export function swingTiming(now: number, contactAt: number | null): { timingMs: number; verdict: 'ok' | 'early' | 'late' } | null {
  if (contactAt === null) return null;
  const offset = Math.round(now - contactAt);
  if (offset < -RACKET_SWING_WINDOW_MS) return { timingMs: offset, verdict: 'early' };
  if (offset > RACKET_SWING_WINDOW_MS) return { timingMs: offset, verdict: 'late' };
  return { timingMs: offset, verdict: 'ok' };
}

export const SERVE_METER_PERIOD_MS = 1250;
/** Timing offset reported for a serve struck at the very edge of the meter. */
export const SERVE_METER_SPAN_MS = 320;

/** Serve power meter: oscillates -1..1; 0 is the sweet spot. */
export function serveMeter(now: number, opensAt: number): number {
  return Math.sin(((now - opensAt) / SERVE_METER_PERIOD_MS) * Math.PI * 2);
}
