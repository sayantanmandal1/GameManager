import { RACKET_COURTS } from '../../../shared';
import type { RacketCourtSpec, RacketSportKey } from '../../../shared';

// Server-side flight model for the racket sports. Clients never simulate; they replay the
// sampled trajectory produced here, so every device sees the identical rally.

export type Vec3 = [number, number, number];

export interface BallProfile {
  /** Quadratic drag coefficient k in a = -k |v| v (1/m). */
  drag: number;
  /** Magnus coefficient: a = magnus * spin * (spinAxis x v). */
  magnus: number;
  restitution: number;
  /** Horizontal speed kept through a bounce. */
  retention: number;
  /** Extra retention per unit of topspin (slice loses speed). */
  retentionSpin: number;
  /** Shuttlecocks never bounce; the first floor contact ends the flight. */
  shuttle: boolean;
}

export const BALL_PROFILES: Record<RacketSportKey, BallProfile> = {
  tennis: { drag: 0.0195, magnus: 0.22, restitution: 0.75, retention: 0.74, retentionSpin: 0.1, shuttle: false },
  badminton: { drag: 0.21, magnus: 0, restitution: 0, retention: 0, retentionSpin: 0, shuttle: true },
  'table-tennis': { drag: 0.127, magnus: 0.8, restitution: 0.9, retention: 0.86, retentionSpin: 0.08, shuttle: false },
};

export interface MovementProfile {
  /** Sprint speed in m/s. */
  speed: number;
  /** Distance from the body centre the racket can still meet the ball. */
  reach: number;
  /** Reaction time before the first step, in seconds. */
  reaction: number;
}

export const MOVEMENT_PROFILES: Record<RacketSportKey, MovementProfile> = {
  tennis: { speed: 5.4, reach: 1.3, reaction: 0.18 },
  badminton: { speed: 4.1, reach: 1.2, reaction: 0.17 },
  'table-tennis': { speed: 2.5, reach: 0.72, reaction: 0.15 },
};

export const GRAVITY = 9.81;
export const PHYSICS_DT = 1 / 240;
export const SAMPLE_STEPS = 8;
export const SAMPLE_MS = PHYSICS_DT * SAMPLE_STEPS * 1000;
const MAX_FLIGHT_SECONDS = 6;

export function surfaceHeightAt(court: RacketCourtSpec, x: number, z: number): number {
  if (court.surfaceY > 0 && Math.abs(x) <= court.halfWidth && Math.abs(z) <= court.halfLength) {
    return court.surfaceY;
  }
  return 0;
}

/** Height of the net top at lateral position x, or null when x is outside the net posts. */
export function netTopAt(court: RacketCourtSpec, x: number): number | null {
  const ax = Math.abs(x);
  if (ax > court.netHalfWidth) return null;
  return court.surfaceY + court.netHeight + (court.netPostHeight - court.netHeight) * (ax / court.netHalfWidth);
}

function accelerate(v: Vec3, spin: number, profile: BallProfile, out: Vec3): Vec3 {
  const speed = Math.hypot(v[0], v[1], v[2]);
  out[0] = -profile.drag * speed * v[0];
  out[1] = -GRAVITY - profile.drag * speed * v[1];
  out[2] = -profile.drag * speed * v[2];
  if (profile.magnus !== 0 && spin !== 0) {
    const horizontal = Math.hypot(v[0], v[2]);
    if (horizontal > 1e-6) {
      // Spin axis is horizontal and perpendicular to travel; topspin (spin > 0) pushes the ball down.
      const ax = v[2] / horizontal;
      const az = -v[0] / horizontal;
      const k = profile.magnus * spin;
      out[0] += k * (-az * v[1]);
      out[1] += k * (az * v[0] - ax * v[2]);
      out[2] += k * (ax * v[1]);
    }
  }
  return out;
}

export interface FreeFlight {
  end: Vec3;
  /** Smallest gap between the ball bottom and the net top while crossing; null if it never crossed. */
  netGap: number | null;
  apex: number;
}

/** Integrates a flight for a fixed time without collisions (used by the launch solver). */
export function freeFlight(sport: RacketSportKey, p0: Vec3, v0: Vec3, spin: number, seconds: number): FreeFlight {
  const court = RACKET_COURTS[sport];
  const profile = BALL_PROFILES[sport];
  const p: Vec3 = [p0[0], p0[1], p0[2]];
  const v: Vec3 = [v0[0], v0[1], v0[2]];
  const a: Vec3 = [0, 0, 0];
  const steps = Math.max(1, Math.round(seconds / PHYSICS_DT));
  const dt = seconds / steps;
  let apex = p[1];
  let netGap: number | null = null;
  for (let index = 0; index < steps; index += 1) {
    accelerate(v, spin, profile, a);
    v[0] += a[0] * dt;
    v[1] += a[1] * dt;
    v[2] += a[2] * dt;
    const previousX = p[0];
    const previousY = p[1];
    const previousZ = p[2];
    p[0] += v[0] * dt;
    p[1] += v[1] * dt;
    p[2] += v[2] * dt;
    if (p[1] > apex) apex = p[1];
    if (previousZ !== 0 && Math.sign(previousZ) !== Math.sign(p[2])) {
      const fraction = previousZ / (previousZ - p[2]);
      const crossX = previousX + (p[0] - previousX) * fraction;
      const crossY = previousY + (p[1] - previousY) * fraction;
      const top = netTopAt(court, crossX);
      if (top !== null) {
        const gap = crossY - court.ballRadius - top;
        netGap = netGap === null ? gap : Math.min(netGap, gap);
      }
    }
  }
  return { end: p, netGap, apex };
}

/** Shooting method: finds v0 so the ball is at `target` exactly `seconds` after launch. */
export function solveLaunch(
  sport: RacketSportKey,
  p0: Vec3,
  target: Vec3,
  seconds: number,
  spin: number,
  initial?: Vec3,
): Vec3 {
  const v: Vec3 = initial
    ? [initial[0], initial[1], initial[2]]
    : [
        (target[0] - p0[0]) / seconds,
        (target[1] - p0[1] + 0.5 * GRAVITY * seconds * seconds) / seconds,
        (target[2] - p0[2]) / seconds,
      ];
  // Per-axis secant gains: drag makes the landing far less sensitive to launch speed than 1/seconds implies.
  const gain: Vec3 = [seconds, seconds, seconds];
  let previousV: Vec3 | null = null;
  let previousEnd: Vec3 | null = null;
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const { end } = freeFlight(sport, p0, v, spin, seconds);
    const ex = target[0] - end[0];
    const ey = target[1] - end[1];
    const ez = target[2] - end[2];
    if (Math.abs(ex) + Math.abs(ey) + Math.abs(ez) < 0.004) break;
    if (previousV && previousEnd) {
      for (let axis = 0; axis < 3; axis += 1) {
        const dv = v[axis] - previousV[axis];
        if (Math.abs(dv) < 1e-6) continue;
        const measured = (end[axis] - previousEnd[axis]) / dv;
        if (measured > seconds * 0.05 && measured < seconds * 2) gain[axis] = measured;
      }
    }
    previousV = [v[0], v[1], v[2]];
    previousEnd = [end[0], end[1], end[2]];
    v[0] += ex / gain[0];
    v[1] += ey / gain[1];
    v[2] += ez / gain[2];
  }
  return v;
}

export interface ShotPlan {
  /** Average horizontal speed used to pick the flight time (m/s). */
  speed: number;
  spin: number;
  /** Required clearance above the net top. */
  netMargin: number;
  /** Minimum apex height above the playing surface. */
  apexMin: number;
}

export interface PlannedLaunch {
  v0: Vec3;
  seconds: number;
}

/**
 * Picks the fastest flight (starting from the shot's pace) that reaches the landing target while
 * clearing the net with the requested margin and apex. Slower flights arc higher.
 */
export function planLaunch(sport: RacketSportKey, p0: Vec3, landing: { x: number; z: number }, plan: ShotPlan): PlannedLaunch {
  const court = RACKET_COURTS[sport];
  const target: Vec3 = [landing.x, surfaceHeightAt(court, landing.x, landing.z) + court.ballRadius, landing.z];
  const distance = Math.hypot(target[0] - p0[0], target[2] - p0[2]);
  let seconds = Math.max(0.12, distance / Math.max(0.5, plan.speed));
  let v0 = solveLaunch(sport, p0, target, seconds, plan.spin);
  const acceptable = (candidate: Vec3, duration: number) => {
    const flight = freeFlight(sport, p0, candidate, plan.spin, duration);
    const netOk = flight.netGap === null || flight.netGap >= plan.netMargin;
    return netOk && flight.apex - court.surfaceY >= plan.apexMin;
  };
  if (acceptable(v0, seconds)) return { v0, seconds };
  // Lengthen the flight (higher arc) in coarse steps, then bisect back to the fastest acceptable one.
  let failed = seconds;
  let found: PlannedLaunch | null = null;
  for (let attempt = 0; attempt < 14; attempt += 1) {
    seconds *= 1.25;
    v0 = solveLaunch(sport, p0, target, seconds, plan.spin, v0);
    if (acceptable(v0, seconds)) {
      found = { v0, seconds };
      break;
    }
    failed = seconds;
  }
  if (!found) return { v0, seconds };
  for (let refine = 0; refine < 5; refine += 1) {
    const middle: number = (failed + found.seconds) / 2;
    const candidate: Vec3 = solveLaunch(sport, p0, target, middle, plan.spin, found.v0);
    if (acceptable(candidate, middle)) found = { v0: candidate, seconds: middle };
    else failed = middle;
  }
  return found;
}

/**
 * Table tennis serves must bounce on the server's half first. Searches the first bounce point and
 * pace so that the second bounce lands near the requested target on the receiver's half.
 */
export function planTableTennisServe(p0: Vec3, hitterSide: 1 | -1, landing: { x: number; z: number }, plan: ShotPlan): PlannedLaunch {
  const sport: RacketSportKey = 'table-tennis';
  const court = RACKET_COURTS[sport];
  let best: { launch: PlannedLaunch; error: number } | null = null;
  const depthFractions = [0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85];
  const paces = [0.55, 0.7, 0.85, 1, 1.2, 1.45];
  for (const fraction of depthFractions) {
    for (const pace of paces) {
      const firstZ = hitterSide * court.halfLength * (1 - fraction);
      const blend = Math.abs(firstZ - p0[2]) / Math.max(0.01, Math.abs(landing.z - p0[2]));
      const firstX = p0[0] + (landing.x - p0[0]) * blend;
      const target: Vec3 = [firstX, court.surfaceY + court.ballRadius, firstZ];
      const distance = Math.hypot(target[0] - p0[0], target[2] - p0[2]);
      const seconds = Math.max(0.08, distance / (plan.speed * pace));
      const v0 = solveLaunch(sport, p0, target, seconds, plan.spin);
      const trajectory = simulateTrajectory(sport, p0, v0, plan.spin, 2.5);
      const first = trajectory.bounces[0];
      const second = trajectory.bounces[1];
      if (!first || !second || trajectory.netStep !== null) continue;
      if (Math.sign(first.z) !== hitterSide || Math.sign(second.z) === hitterSide) continue;
      if (second.y < court.surfaceY - 1e-6) continue;
      const clearance = netClearance(trajectory, court.surfaceY + court.netHeight);
      if (clearance === null) continue;
      // Favour serves that clear the tape safely and bounce near the server's end, as real serves do.
      const error =
        Math.hypot(second.x - landing.x, second.z - landing.z) +
        6 * Math.max(0, 0.06 - clearance) +
        0.15 * fraction;
      if (!best || error < best.error) best = { launch: { v0, seconds }, error };
    }
  }
  if (best) return best.launch;
  return planLaunch(sport, p0, landing, plan);
}

/** Height of the ball above the net tape where it crosses z = 0, or null if it never crosses. */
function netClearance(trajectory: Trajectory, tapeY: number): number | null {
  const { positions, steps } = trajectory;
  for (let step = 1; step < steps; step++) {
    const z0 = positions[(step - 1) * 3 + 2];
    const z1 = positions[step * 3 + 2];
    if (z0 === 0 || Math.sign(z0) !== Math.sign(z1)) {
      const t = z0 === z1 ? 0 : z0 / (z0 - z1);
      const y = positions[(step - 1) * 3 + 1] + (positions[step * 3 + 1] - positions[(step - 1) * 3 + 1]) * t;
      return y - tapeY;
    }
  }
  return null;
}

export interface TrajectoryBounce {
  ms: number;
  x: number;
  y: number;
  z: number;
  /** Index into the fine-grained step arrays. */
  step: number;
}

export interface Trajectory {
  /** Fine-grained positions, 3 values per physics step, starting at launch. */
  positions: Float64Array;
  velocities: Float64Array;
  steps: number;
  bounces: TrajectoryBounce[];
  /** When the ball was stopped by the net, if it was. */
  netMs: number | null;
  netStep: number | null;
  /** When the ball crossed the net plane cleanly. */
  crossStep: number | null;
}

/** Full collision simulation: net, surface bounces with spin response, and the table edge. */
export function simulateTrajectory(
  sport: RacketSportKey,
  p0: Vec3,
  v0: Vec3,
  spin0: number,
  maxSeconds = MAX_FLIGHT_SECONDS,
): Trajectory {
  const court = RACKET_COURTS[sport];
  const profile = BALL_PROFILES[sport];
  const maxSteps = Math.round(maxSeconds / PHYSICS_DT);
  const positions = new Float64Array((maxSteps + 1) * 3);
  const velocities = new Float64Array((maxSteps + 1) * 3);
  const p: Vec3 = [p0[0], p0[1], p0[2]];
  const v: Vec3 = [v0[0], v0[1], v0[2]];
  const a: Vec3 = [0, 0, 0];
  let spin = spin0;
  const bounces: TrajectoryBounce[] = [];
  let netMs: number | null = null;
  let netStep: number | null = null;
  let crossStep: number | null = null;
  const bound = court.halfLength + court.runOff + 6;
  positions.set(p, 0);
  velocities.set(v, 0);
  let step = 0;
  while (step < maxSteps) {
    accelerate(v, spin, profile, a);
    v[0] += a[0] * PHYSICS_DT;
    v[1] += a[1] * PHYSICS_DT;
    v[2] += a[2] * PHYSICS_DT;
    const previousX = p[0];
    const previousY = p[1];
    const previousZ = p[2];
    p[0] += v[0] * PHYSICS_DT;
    p[1] += v[1] * PHYSICS_DT;
    p[2] += v[2] * PHYSICS_DT;
    step += 1;

    if (netStep === null && crossStep === null && previousZ !== 0 && Math.sign(previousZ) !== Math.sign(p[2])) {
      const fraction = previousZ / (previousZ - p[2]);
      const crossX = previousX + (p[0] - previousX) * fraction;
      const crossY = previousY + (p[1] - previousY) * fraction;
      const top = netTopAt(court, crossX);
      if (top !== null && crossY - court.ballRadius < top && crossY + court.ballRadius > court.surfaceY - 0.02) {
        // The net absorbs the ball: it drops back on the hitter's side.
        netStep = step;
        netMs = step * PHYSICS_DT * 1000;
        const back = Math.sign(previousZ) || 1;
        p[0] = crossX;
        p[1] = Math.min(crossY, top - court.ballRadius);
        p[2] = back * (court.ballRadius + 0.01);
        v[0] *= 0.25;
        v[1] = Math.min(0, v[1]) * 0.3;
        v[2] = -v[2] * 0.08;
        spin = 0;
      } else {
        crossStep = step;
      }
    }

    const surface = surfaceHeightAt(court, p[0], p[2]);
    if (p[1] - court.ballRadius <= surface && v[1] < 0 && previousY - court.ballRadius >= surface - 0.05) {
      p[1] = surface + court.ballRadius;
      bounces.push({ ms: step * PHYSICS_DT * 1000, x: p[0], y: surface, z: p[2], step });
      if (profile.shuttle) {
        v[0] = 0;
        v[1] = 0;
        v[2] = 0;
        positions.set(p, step * 3);
        velocities.set(v, step * 3);
        break;
      }
      const slice = Math.min(0, spin);
      v[1] = -v[1] * profile.restitution * (1 + 0.14 * slice);
      const retention = Math.min(0.97, Math.max(0.4, profile.retention + profile.retentionSpin * spin));
      v[0] *= retention;
      v[2] *= retention;
      spin *= 0.35;
    } else if (p[1] < court.ballRadius) {
      p[1] = court.ballRadius;
    }

    positions.set(p, step * 3);
    velocities.set(v, step * 3);
    if (bounces.length >= 3) break;
    if (Math.abs(p[2]) > bound || Math.abs(p[0]) > bound) break;
    if (bounces.length > 0 && Math.abs(v[1]) < 0.35 && p[1] - court.ballRadius <= surface + 0.001) break;
  }
  return {
    positions: positions.subarray(0, (step + 1) * 3),
    velocities: velocities.subarray(0, (step + 1) * 3),
    steps: step,
    bounces,
    netMs,
    netStep,
    crossStep,
  };
}

/** Down-samples the fine trajectory to the replay rate, always ending on the exact final step. */
export function sampleTrajectory(trajectory: Trajectory, untilStep = trajectory.steps): number[] {
  const samples: number[] = [];
  const last = Math.max(0, Math.min(trajectory.steps, untilStep));
  const push = (step: number) => {
    samples.push(
      round3(trajectory.positions[step * 3]),
      round3(trajectory.positions[step * 3 + 1]),
      round3(trajectory.positions[step * 3 + 2]),
    );
  };
  for (let step = 0; step <= last; step += SAMPLE_STEPS) push(step);
  if (last % SAMPLE_STEPS !== 0) push(Math.min(trajectory.steps, Math.ceil(last / SAMPLE_STEPS) * SAMPLE_STEPS));
  return samples;
}

/** Applies yaw, pitch and pace errors to a planned launch velocity. */
export function perturbLaunch(v0: Vec3, yawRadians: number, pitchRadians: number, speedScale: number): Vec3 {
  const cosYaw = Math.cos(yawRadians);
  const sinYaw = Math.sin(yawRadians);
  const x = v0[0] * cosYaw - v0[2] * sinYaw;
  const z = v0[0] * sinYaw + v0[2] * cosYaw;
  const horizontal = Math.hypot(x, z);
  const elevation = Math.atan2(v0[1], horizontal) + pitchRadians;
  const speed = Math.hypot(v0[0], v0[1], v0[2]) * speedScale;
  const newHorizontal = Math.cos(elevation) * speed;
  const scale = horizontal > 1e-9 ? newHorizontal / horizontal : 0;
  return [x * scale, Math.sin(elevation) * speed, z * scale];
}

export interface FlightJudgement {
  outcome: 'in' | 'out' | 'net' | 'winner';
  /** True when a serve broke a serving rule (net, out, wrong box, own-half bounce). */
  serveFault: boolean;
  /** When the deciding event happens, ms after launch. */
  decisionMs: number;
  /** The bounce that decided in/out. */
  landing: TrajectoryBounce | null;
  contactStep: number | null;
  contactPoint: Vec3 | null;
  receiverTo: [number, number];
  stretch: number;
  /** Last step worth replaying. */
  endStep: number;
}

export interface JudgeInput {
  sport: RacketSportKey;
  trajectory: Trajectory;
  hitterSide: 1 | -1;
  serve: { deuce: boolean } | null;
  receiverFrom: [number, number];
}

export function isInsideBounds(
  sport: RacketSportKey,
  bounce: { x: number; y: number; z: number },
  hitterSide: 1 | -1,
  serve: { deuce: boolean } | null,
): boolean {
  const court = RACKET_COURTS[sport];
  const r = court.ballRadius;
  const depth = bounce.z * -hitterSide;
  if (depth < -r) return false;
  if (Math.abs(bounce.x) > court.halfWidth + r) return false;
  if (depth > court.halfLength + r) return false;
  if (sport === 'table-tennis' && bounce.y < court.surfaceY - 1e-6) return false;
  if (serve && court.diagonalServe) {
    if (depth < court.serviceDepth[0] - r || depth > court.serviceDepth[1] + r) return false;
    const lateral = serve.deuce ? -bounce.x * hitterSide : bounce.x * hitterSide;
    if (lateral < -r) return false;
  }
  return true;
}

// preferred: comfortable height on a falling ball. Near or behind the baseline players also take the
// ball on the rise or at shoulder height (between risingLow and high) instead of retreating further.
const CONTACT_HEIGHT: Record<
  RacketSportKey,
  { preferred: number; lowest: number; risingLow: number; high: number; baselineSlack: number }
> = {
  tennis: { preferred: 1.1, lowest: 0.22, risingLow: 0.65, high: 1.85, baselineSlack: 0.6 },
  badminton: { preferred: 1.0, lowest: 0.25, risingLow: 1.0, high: 1.0, baselineSlack: 0 },
  'table-tennis': { preferred: 0.98, lowest: 0.5, risingLow: 0.86, high: 1.3, baselineSlack: 0.15 },
};

/** Decides where a flight ends: in the net, out, an unreachable winner, or a reachable ball for the receiver. */
export function judgeFlight(input: JudgeInput): FlightJudgement {
  const { sport, trajectory, hitterSide, serve, receiverFrom } = input;
  const court = RACKET_COURTS[sport];
  const shuttle = BALL_PROFILES[sport].shuttle;
  const receiverSide = (-hitterSide) as 1 | -1;
  const lastStep = trajectory.steps;
  const lastMs = lastStep * PHYSICS_DT * 1000;
  const bounces = trajectory.bounces;
  const judged = (
    partial: Partial<FlightJudgement> & Pick<FlightJudgement, 'outcome' | 'decisionMs'>,
  ): FlightJudgement => ({
    serveFault: false,
    landing: null,
    contactStep: null,
    contactPoint: null,
    receiverTo: receiverFrom,
    stretch: 0,
    endStep: lastStep,
    ...partial,
  });

  let landingIndex = 0;
  if (serve && sport === 'table-tennis') {
    const first = bounces[0];
    const ownHalf = Boolean(
      first
        && first.y >= court.surfaceY - 1e-6
        && first.z * hitterSide > 0
        && (trajectory.netStep === null || first.step < trajectory.netStep),
    );
    if (!ownHalf && trajectory.netStep === null) {
      return judged({ outcome: 'out', serveFault: true, decisionMs: first?.ms ?? lastMs, landing: first ?? null });
    }
    landingIndex = 1;
  }

  if (trajectory.netStep !== null) {
    const netStep = trajectory.netStep;
    const drop = bounces.find((bounce) => bounce.step > netStep);
    const netMs = trajectory.netMs as number;
    return judged({
      outcome: 'net',
      serveFault: serve !== null,
      decisionMs: Math.min(netMs + 600, drop ? drop.ms : netMs + 600),
    });
  }

  const landing = bounces[landingIndex];
  if (!landing) {
    return judged({ outcome: 'out', serveFault: serve !== null, decisionMs: lastMs });
  }
  if (landing.z * hitterSide > 0) {
    return judged({ outcome: 'net', serveFault: serve !== null, decisionMs: landing.ms, landing });
  }
  if (!isInsideBounds(sport, landing, hitterSide, serve)) {
    return judged({ outcome: 'out', serveFault: serve !== null, decisionMs: landing.ms, landing });
  }

  const movement = MOVEMENT_PROFILES[sport];
  const nextBounce = bounces[landingIndex + 1];
  const windowStart = Math.max(1, shuttle ? (trajectory.crossStep ?? 1) : landing.step + 1);
  const windowEnd = shuttle ? landing.step - 2 : (nextBounce ? nextBounce.step : lastStep) - 1;
  const heights = CONTACT_HEIGHT[sport];
  let apex = -Infinity;
  for (let step = 0; step <= Math.min(lastStep, landing.step); step += 1) {
    apex = Math.max(apex, trajectory.positions[step * 3 + 1]);
  }
  const preferred = shuttle && apex > 3.2 ? 2.4 : heights.preferred;

  let chosen: { step: number; stretch: number; body: [number, number] } | null = null;
  for (let step = windowStart; step <= windowEnd; step += 1) {
    const y = trajectory.positions[step * 3 + 1];
    const vy = trajectory.velocities[step * 3 + 1];
    const z = trajectory.positions[step * 3 + 2];
    if (z * receiverSide <= 0.05) continue;
    const nearBaseline = !shuttle && z * receiverSide >= court.halfLength - heights.baselineSlack;
    const comfortable = vy <= 0 && y <= preferred;
    const takenEarly = nearBaseline && y >= heights.risingLow && y <= heights.high;
    if (vy <= 0 && y < heights.lowest) break;
    if (!comfortable && !takenEarly) continue;
    const x = trajectory.positions[step * 3];
    const seconds = step * PHYSICS_DT;
    const distance = Math.hypot(x - receiverFrom[0], z - receiverFrom[1]);
    const travel = Math.max(0, distance - movement.reach);
    const available = seconds - movement.reaction;
    if (available <= 0) continue;
    if (travel <= movement.speed * available) {
      const stretch = travel <= 0 ? 0 : Math.min(1, travel / (movement.speed * available));
      let bodyX = receiverFrom[0];
      let bodyZ = receiverFrom[1];
      if (distance > movement.reach) {
        const ratio = (distance - movement.reach * 0.85) / distance;
        bodyX = receiverFrom[0] + (x - receiverFrom[0]) * ratio;
        bodyZ = receiverFrom[1] + (z - receiverFrom[1]) * ratio;
      }
      if (bodyZ * receiverSide < 0.3) bodyZ = receiverSide * 0.3;
      chosen = { step, stretch, body: [round3(bodyX), round3(bodyZ)] };
      break;
    }
  }

  if (!chosen) {
    const decisive = shuttle ? landing : nextBounce;
    return judged({
      outcome: 'winner',
      decisionMs: decisive ? decisive.ms : Math.min(lastMs, landing.ms + 1400),
      landing,
    });
  }

  return judged({
    outcome: 'in',
    decisionMs: chosen.step * PHYSICS_DT * 1000,
    landing,
    contactStep: chosen.step,
    contactPoint: [
      round3(trajectory.positions[chosen.step * 3]),
      round3(trajectory.positions[chosen.step * 3 + 1]),
      round3(trajectory.positions[chosen.step * 3 + 2]),
    ],
    receiverTo: chosen.body,
    stretch: Math.round(chosen.stretch * 100) / 100,
    endStep: Math.min(lastStep, chosen.step + Math.round(0.6 / PHYSICS_DT)),
  });
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
