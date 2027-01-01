// Shared contract for the real-time racket sports (tennis, badminton, table tennis).
// Keep this file byte-identical in backend/src/shared/types and frontend/src/shared/types.
//
// World coordinates are metres: x = across the court, y = up, z = along the court.
// The net sits at z = 0. A player with side 1 defends z > 0, side -1 defends z < 0.

export const RACKET_SPORT_KEYS = ['tennis', 'badminton', 'table-tennis'] as const;
export type RacketSportKey = (typeof RACKET_SPORT_KEYS)[number];

export function isRacketSportKey(value: unknown): value is RacketSportKey {
  return typeof value === 'string' && RACKET_SPORT_KEYS.includes(value as RacketSportKey);
}

export const RACKET_SHOT_TYPES = ['drive', 'topspin', 'slice', 'lob', 'drop'] as const;
export type RacketShotType = (typeof RACKET_SHOT_TYPES)[number];
export type RacketStrokeKind = RacketShotType | 'serve' | 'smash';

export const RACKET_AIM_X_LIMIT = 100;
export const RACKET_AIM_DEPTH_LIMIT = 100;
/** Largest timing offset a client may report; swings outside the window are never sent. */
export const RACKET_TIMING_LIMIT_MS = 500;
/** Client swing window around the displayed contact moment. */
export const RACKET_SWING_WINDOW_MS = 380;
/** Offsets inside this band count as perfectly timed. */
export const RACKET_PERFECT_WINDOW_MS = 55;
/** Server grace after the scheduled contact before an unreturned ball is scored. */
export const RACKET_RETURN_GRACE_MS = 950;
/** Pause between the end of one point and the next serve opening. */
export const RACKET_BETWEEN_POINTS_MS = 1700;
/** A serve that is not struck within this window is played automatically. */
export const RACKET_SERVE_TIMEOUT_MS = 12000;

export interface RacketCourtSpec {
  /** Distance from the net to the baseline / end line. */
  halfLength: number;
  /** Half of the singles playing width. */
  halfWidth: number;
  /** Net height at the centre, measured from the playing surface. */
  netHeight: number;
  /** Net height at the posts, measured from the playing surface. */
  netPostHeight: number;
  /** Half width of the net including posts. */
  netHalfWidth: number;
  /** Height of the playing surface above the floor (table tennis table top). */
  surfaceY: number;
  /** Service box, measured from the net: [nearest, farthest]. */
  serviceDepth: [number, number];
  /** Whether serves must go diagonally into the receiver's service court. */
  diagonalServe: boolean;
  ballRadius: number;
  /** Extra floor visible behind each baseline, for camera framing and run-off. */
  runOff: number;
}

export const RACKET_COURTS: Record<RacketSportKey, RacketCourtSpec> = {
  tennis: {
    halfLength: 11.885,
    halfWidth: 4.115,
    netHeight: 0.914,
    netPostHeight: 1.07,
    netHalfWidth: 5.03,
    surfaceY: 0,
    serviceDepth: [0, 6.4],
    diagonalServe: true,
    ballRadius: 0.0335,
    runOff: 6.4,
  },
  badminton: {
    halfLength: 6.7,
    halfWidth: 2.59,
    netHeight: 1.524,
    netPostHeight: 1.55,
    netHalfWidth: 3.05,
    surfaceY: 0,
    serviceDepth: [1.98, 6.7],
    diagonalServe: true,
    ballRadius: 0.035,
    runOff: 2.3,
  },
  'table-tennis': {
    halfLength: 1.37,
    halfWidth: 0.7625,
    netHeight: 0.1525,
    netPostHeight: 0.1525,
    netHalfWidth: 0.9145,
    surfaceY: 0.76,
    serviceDepth: [0, 1.37],
    diagonalServe: false,
    ballRadius: 0.02,
    runOff: 3.2,
  },
};

export interface RacketShotLabel {
  label: string;
  hint: string;
}

export const RACKET_SHOT_LABELS: Record<RacketSportKey, Record<RacketShotType, RacketShotLabel>> = {
  tennis: {
    drive: { label: 'Flat', hint: 'Fast and low over the net' },
    topspin: { label: 'Topspin', hint: 'Heavy dip, high kick' },
    slice: { label: 'Slice', hint: 'Skids low after the bounce' },
    lob: { label: 'Lob', hint: 'High over the opponent' },
    drop: { label: 'Drop', hint: 'Dies just past the net' },
  },
  badminton: {
    drive: { label: 'Drive', hint: 'Flat and fast, or a smash from high' },
    topspin: { label: 'Smash', hint: 'Steep kill when the shuttle is high' },
    slice: { label: 'Net', hint: 'Tumbles just over the tape' },
    lob: { label: 'Clear', hint: 'High to the back line' },
    drop: { label: 'Drop', hint: 'Soft and steep to the front' },
  },
  'table-tennis': {
    drive: { label: 'Drive', hint: 'Fast flat counter' },
    topspin: { label: 'Loop', hint: 'Heavy topspin arc' },
    slice: { label: 'Chop', hint: 'Backspin that floats and stalls' },
    lob: { label: 'Lob', hint: 'High defensive ball' },
    drop: { label: 'Touch', hint: 'Short, just over the net' },
  },
};

/** Depth band per shot as fractions of the half-court length, measured from the net. */
export const RACKET_DEPTH_BANDS: Record<RacketSportKey, Record<RacketShotType, [number, number]>> = {
  tennis: {
    drive: [0.38, 0.94],
    topspin: [0.38, 0.94],
    slice: [0.35, 0.92],
    lob: [0.6, 0.94],
    drop: [0.1, 0.32],
  },
  badminton: {
    drive: [0.35, 0.93],
    topspin: [0.3, 0.9],
    slice: [0.04, 0.22],
    lob: [0.72, 0.96],
    drop: [0.08, 0.42],
  },
  'table-tennis': {
    drive: [0.4, 0.93],
    topspin: [0.4, 0.93],
    slice: [0.3, 0.9],
    lob: [0.55, 0.93],
    drop: [0.08, 0.35],
  },
};

/** Safety margins (m) that keep fully extreme aims inside the lines so only execution error misses. */
const AIM_MARGINS: Record<RacketSportKey, { side: number; serveSide: number; serveNear: number; serveFar: number }> = {
  tennis: { side: 0.45, serveSide: 0.35, serveNear: 0.6, serveFar: 0.45 },
  badminton: { side: 0.3, serveSide: 0.28, serveNear: 0.45, serveFar: 0.35 },
  'table-tennis': { side: 0.12, serveSide: 0.14, serveNear: 0.42, serveFar: 0.18 },
};

/**
 * Legal serve band across the court, in the hitter's right-handed frame (positive = hitter's right).
 * Diagonal serves from the deuce (right) court land in the receiver's deuce court, on the hitter's left.
 */
function serveLateralRange(sport: RacketSportKey, deuce: boolean): [number, number] {
  const court = RACKET_COURTS[sport];
  const margin = AIM_MARGINS[sport].serveSide;
  if (!court.diagonalServe) {
    const edge = court.halfWidth - margin;
    return [-edge, edge];
  }
  const outer = court.halfWidth - margin;
  return deuce ? [-outer, -margin] : [margin, outer];
}

export interface RacketAim {
  aimX: number;
  aimDepth: number;
}

/** Sprint speed players use to drift back to their ready position between shots (m/s). */
export const RACKET_RECOVERY_SPEED: Record<RacketSportKey, number> = {
  tennis: 4.6,
  badminton: 4.2,
  'table-tennis': 2.6,
};

/** Ready position a player recovers to during a rally. */
export function racketHomePosition(sport: RacketSportKey, side: 1 | -1): [number, number] {
  const court = RACKET_COURTS[sport];
  const depth = sport === 'tennis' ? court.halfLength + 1.0 : sport === 'badminton' ? 3.6 : court.halfLength + 0.6;
  return [0, side * depth];
}

export interface RacketServeLayout {
  server: [number, number];
  receiver: [number, number];
  /** Where the server's racket meets the ball. */
  contact: [number, number, number];
}

/** Body positions and contact point for a serve from the given court (deuce = server's right). */
export function racketServeLayout(sport: RacketSportKey, serverSide: 1 | -1, deuce: boolean): RacketServeLayout {
  const court = RACKET_COURTS[sport];
  const s = serverSide;
  const r = -serverSide;
  const half = deuce ? 1 : -1;
  if (sport === 'tennis') {
    const serverX = s * half * 0.9;
    return {
      server: [serverX, s * (court.halfLength + 0.35)],
      receiver: [r * half * 2.7, r * (court.halfLength + 0.9)],
      contact: [serverX + s * 0.18, 2.78, s * (court.halfLength - 0.1)],
    };
  }
  if (sport === 'badminton') {
    const serverX = s * half * 0.55;
    return {
      server: [serverX, s * (court.serviceDepth[0] + 0.55)],
      receiver: [r * half * 0.75, r * (court.serviceDepth[0] + 1.35)],
      contact: [serverX + s * 0.22, 1.02, s * (court.serviceDepth[0] + 0.3)],
    };
  }
  const serverX = s * half * 0.22;
  return {
    server: [serverX, s * (court.halfLength + 0.4)],
    receiver: [0, r * (court.halfLength + 0.55)],
    contact: [serverX * 0.5, court.surfaceY + 0.22, s * (court.halfLength + 0.12)],
  };
}

/** Moves a position toward `home` at the recovery speed for `seconds`. */
export function racketRecover(
  sport: RacketSportKey,
  from: [number, number],
  home: [number, number],
  seconds: number,
): [number, number] {
  const dx = home[0] - from[0];
  const dz = home[1] - from[1];
  const distance = Math.hypot(dx, dz);
  const travel = Math.max(0, seconds) * RACKET_RECOVERY_SPEED[sport];
  if (distance <= travel || distance < 1e-6) return [home[0], home[1]];
  return [from[0] + (dx / distance) * travel, from[1] + (dz / distance) * travel];
}

function clampNumber(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function lerpNumber(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/**
 * Court-space target for an aim, seen from the hitter.
 * aimX is -100 (hitter's left) .. 100 (hitter's right); aimDepth is 0 (short) .. 100 (deep).
 * For serves the target is mapped inside the receiver's legal service area.
 */
export function racketAimTarget(
  sport: RacketSportKey,
  hitterSide: 1 | -1,
  shot: RacketShotType,
  aim: RacketAim,
  serve: { deuce: boolean } | null,
): { x: number; z: number } {
  const court = RACKET_COURTS[sport];
  const across = clampNumber(aim.aimX, -RACKET_AIM_X_LIMIT, RACKET_AIM_X_LIMIT) / RACKET_AIM_X_LIMIT;
  const deep = clampNumber(aim.aimDepth, 0, RACKET_AIM_DEPTH_LIMIT) / RACKET_AIM_DEPTH_LIMIT;
  // The hitter faces -z * side, so the hitter's right hand is +x * side.
  const rightward = hitterSide;
  if (serve) {
    const [near, far] = court.serviceDepth;
    const margins = AIM_MARGINS[sport];
    const depth = lerpNumber(near + margins.serveNear, far - margins.serveFar, deep);
    const [low, high] = serveLateralRange(sport, serve.deuce);
    return { x: rightward * lerpNumber(low, high, (across + 1) / 2), z: -hitterSide * depth };
  }
  const [bandNear, bandFar] = RACKET_DEPTH_BANDS[sport][shot];
  const depth = court.halfLength * lerpNumber(bandNear, bandFar, deep);
  return {
    x: rightward * across * (court.halfWidth - AIM_MARGINS[sport].side),
    z: -hitterSide * depth,
  };
}

/** Inverse of racketAimTarget for rallies: converts a court point to the nearest legal aim. */
export function racketAimFromPoint(
  sport: RacketSportKey,
  hitterSide: 1 | -1,
  shot: RacketShotType,
  point: { x: number; z: number },
  serve: { deuce: boolean } | null,
): RacketAim {
  const court = RACKET_COURTS[sport];
  const depthFromNet = Math.max(0, -hitterSide * point.z);
  if (serve) {
    const [near, far] = court.serviceDepth;
    const margins = AIM_MARGINS[sport];
    const nearEdge = near + margins.serveNear;
    const deep = clampNumber((depthFromNet - nearEdge) / Math.max(0.001, far - margins.serveFar - nearEdge), 0, 1);
    const [low, high] = serveLateralRange(sport, serve.deuce);
    const across = clampNumber(((hitterSide * point.x - low) / Math.max(0.001, high - low)) * 2 - 1, -1, 1);
    return { aimX: Math.round(across * RACKET_AIM_X_LIMIT), aimDepth: Math.round(deep * RACKET_AIM_DEPTH_LIMIT) };
  }
  const [bandNear, bandFar] = RACKET_DEPTH_BANDS[sport][shot];
  const deep = clampNumber((depthFromNet / court.halfLength - bandNear) / (bandFar - bandNear), 0, 1);
  const across = clampNumber((hitterSide * point.x) / (court.halfWidth - AIM_MARGINS[sport].side), -1, 1);
  return { aimX: Math.round(across * RACKET_AIM_X_LIMIT), aimDepth: Math.round(deep * RACKET_AIM_DEPTH_LIMIT) };
}

export interface RacketShotAction {
  type: 'rally_shot';
  shot: RacketShotType;
  aimX: number;
  aimDepth: number;
  /** Swing time minus the displayed contact time (negative = early). */
  timingMs: number;
}

export interface RacketResolveAction {
  type: 'rally_resolve';
}

export type RacketSportAction = RacketShotAction | RacketResolveAction;

export type RacketFlightOutcome = 'in' | 'out' | 'net' | 'winner';
export type RacketTimingGrade = 'perfect' | 'good' | 'early' | 'late' | 'auto';
export type RacketCallKind = 'point' | 'fault';
export type RacketCallReason =
  | 'ace'
  | 'winner'
  | 'unreturned'
  | 'out'
  | 'net'
  | 'fault'
  | 'double_fault'
  | 'serve_fault';

export interface RacketFlight {
  seq: number;
  hitterId: string;
  receiverId: string;
  stroke: RacketStrokeKind;
  /** Server epoch milliseconds when the ball leaves the racket. */
  launchAt: number;
  sampleMs: number;
  /** Flat [x, y, z, x, y, z, ...] positions, one per sampleMs from launch. */
  samples: number[];
  /** Milliseconds after launch for each bounce / landing. */
  bounces: Array<{ ms: number; x: number; y: number; z: number; inside: boolean }>;
  /** When and where the receiver meets the ball, if the point continues. */
  contactMs: number | null;
  contactPoint: [number, number, number] | null;
  /** When the ball hits the net, if it does. */
  netMs: number | null;
  /** Intended target the hitter aimed at. */
  target: { x: number; z: number };
  outcome: RacketFlightOutcome;
  timing: RacketTimingGrade;
  speedKmh: number;
  spin: number;
  hitterFrom: [number, number];
  receiverFrom: [number, number];
  receiverTo: [number, number];
  /** 0 when the receiver is balanced, 1 when fully stretched to reach. */
  receiverStretch: number;
}

export interface RacketCall {
  id: number;
  kind: RacketCallKind;
  reason: RacketCallReason;
  /** Player who won the point; null for a first-serve fault. */
  winnerId: string | null;
  /** Player whose shot decided the point. */
  strikerId: string;
  at: number;
  rallyLength: number;
  headline: string;
}

export interface RacketPlayerStats {
  winners: number;
  errors: number;
  aces: number;
  doubleFaults: number;
  perfectShots: number;
  fastestKmh: number;
  pointsWon: number;
}

export interface RacketSportPlayer {
  id: string;
  name: string;
  side: 1 | -1;
  isBot: boolean;
  /** Court position (x, z) at the last moment it was decided by the server. */
  position: [number, number];
  positionAt: number;
}

export interface RacketScore {
  /** Points in the current game (tennis raw points, rally points otherwise). */
  points: Record<string, number>;
  /** Games won in the current set (tennis) or games won in the match. */
  games: Record<string, number>;
  /** Sets won (tennis only). */
  sets: Record<string, number>;
  tiebreak: boolean;
  /** Finished games or sets, oldest first. */
  history: Array<Record<string, number>>;
}

export type RacketStage = 'serve' | 'rally';

export interface RacketSportGameState {
  gameKey: RacketSportKey;
  players: [RacketSportPlayer, RacketSportPlayer];
  phase: 'playing' | 'finished';
  stage: RacketStage;
  serverId: string;
  /** The first server of the current game (table tennis) or set tiebreak (tennis). */
  gameFirstServerId: string;
  deuceCourt: boolean;
  faults: number;
  serveOpensAt: number;
  flight: RacketFlight | null;
  pending: { winnerId: string | null; reason: RacketCallReason; strikerId: string; resolveAt: number } | null;
  lastCall: RacketCall | null;
  score: RacketScore;
  rallyLength: number;
  longestRally: number;
  stats: Record<string, RacketPlayerStats>;
  seq: number;
  rng: number;
  winnerId: string | null;
  isDraw: false;
  finishReason: 'match' | 'surrender' | null;
}

export interface RacketSportPlayerView {
  gameKey: RacketSportKey;
  youId: string;
  serverNow: number;
  players: [RacketSportPlayer, RacketSportPlayer];
  phase: 'playing' | 'finished';
  stage: RacketStage;
  serverId: string;
  deuceCourt: boolean;
  faults: number;
  serveOpensAt: number;
  serveExpiresAt: number;
  flight: RacketFlight | null;
  lastCall: RacketCall | null;
  score: RacketScore;
  rallyLength: number;
  longestRally: number;
  stats: Record<string, RacketPlayerStats>;
  winnerId: string | null;
  isDraw: false;
  canAct: boolean;
  canServe: boolean;
  canHit: boolean;
  /** Server epoch ms of the contact you are expected to make, when you can hit. */
  contactAt: number | null;
  matchFormat: string;
}

export interface RacketSportResult {
  gameKey: RacketSportKey;
  winnerId: string;
  isDraw: false;
  reason: 'match' | 'surrender';
  score: RacketScore;
  stats: Record<string, RacketPlayerStats>;
}

export const RACKET_MATCH_FORMATS: Record<RacketSportKey, string> = {
  tennis: 'One short set · first to 4 games · tiebreak at 4-4',
  badminton: 'One game to 21 · win by 2 · capped at 30',
  'table-tennis': 'Best of 3 games to 11 · win by 2',
};

const TENNIS_POINT_LABELS = ['0', '15', '30', '40'];

/** Broadcast-style score call for the current game, e.g. "30-15", "Deuce", "Ad Alice". */
export function racketGameCall(
  sport: RacketSportKey,
  score: RacketScore,
  serverId: string,
  receiverId: string,
  names: Record<string, string>,
): string {
  const serverPoints = score.points[serverId] ?? 0;
  const receiverPoints = score.points[receiverId] ?? 0;
  if (sport !== 'tennis' || score.tiebreak) return `${serverPoints}-${receiverPoints}`;
  if (serverPoints >= 3 && receiverPoints >= 3) {
    if (serverPoints === receiverPoints) return 'Deuce';
    const leader = serverPoints > receiverPoints ? serverId : receiverId;
    return `Ad ${names[leader] ?? 'Player'}`;
  }
  return `${TENNIS_POINT_LABELS[Math.min(3, serverPoints)]}-${TENNIS_POINT_LABELS[Math.min(3, receiverPoints)]}`;
}

/** Score label for one player's current game points (tennis uses 0/15/30/40/AD). */
export function racketPointLabel(sport: RacketSportKey, score: RacketScore, playerId: string, opponentId: string): string {
  const mine = score.points[playerId] ?? 0;
  if (sport !== 'tennis' || score.tiebreak) return String(mine);
  const theirs = score.points[opponentId] ?? 0;
  if (mine >= 3 && theirs >= 3) {
    if (mine === theirs) return '40';
    return mine > theirs ? 'AD' : '40';
  }
  return TENNIS_POINT_LABELS[Math.min(3, mine)];
}
