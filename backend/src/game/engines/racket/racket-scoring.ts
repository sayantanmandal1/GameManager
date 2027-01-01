import type { RacketScore, RacketSportKey } from '../../../shared';

export interface ScoringState {
  gameKey: RacketSportKey;
  score: RacketScore;
  serverId: string;
  gameFirstServerId: string;
  deuceCourt: boolean;
}

export interface PointOutcome {
  gameWon: boolean;
  /** Set to the match winner once the match is decided. */
  matchWinnerId: string | null;
}

export const TENNIS_GAMES_TO_WIN_SET = 4;
export const TENNIS_TIEBREAK_AT = 4;
export const TENNIS_TIEBREAK_POINTS = 7;
export const BADMINTON_POINTS = 21;
export const BADMINTON_CAP = 30;
export const TABLE_TENNIS_POINTS = 11;
export const TABLE_TENNIS_GAMES_TO_WIN = 2;

export function createScore(playerIds: [string, string]): RacketScore {
  const zero = () => ({ [playerIds[0]]: 0, [playerIds[1]]: 0 });
  return { points: zero(), games: zero(), sets: zero(), tiebreak: false, history: [] };
}

function opponentOf(score: RacketScore, playerId: string): string {
  const other = Object.keys(score.points).find((id) => id !== playerId);
  if (!other) throw new Error('Racket score requires two players');
  return other;
}

/** Records a rally won by `winnerId` and advances server, court and game/match state. */
export function awardPoint(state: ScoringState, winnerId: string): PointOutcome {
  switch (state.gameKey) {
    case 'tennis':
      return awardTennisPoint(state, winnerId);
    case 'badminton':
      return awardBadmintonPoint(state, winnerId);
    case 'table-tennis':
      return awardTableTennisPoint(state, winnerId);
  }
}

function awardTennisPoint(state: ScoringState, winnerId: string): PointOutcome {
  const { score } = state;
  const loserId = opponentOf(score, winnerId);
  score.points[winnerId] += 1;
  const won = score.points[winnerId];
  const lost = score.points[loserId];

  if (score.tiebreak) {
    if (won >= TENNIS_TIEBREAK_POINTS && won - lost >= 2) {
      score.games[winnerId] += 1;
      score.sets[winnerId] += 1;
      score.history.push({ ...score.games });
      score.points = { [winnerId]: 0, [loserId]: 0 };
      score.tiebreak = false;
      return { gameWon: true, matchWinnerId: winnerId };
    }
    const total = won + lost;
    // The first tiebreak server serves once, then players alternate every two points.
    const firstServer = state.gameFirstServerId;
    const otherServer = opponentOf(score, firstServer);
    state.serverId = Math.floor((total - 1) / 2) % 2 === 0 ? otherServer : firstServer;
    state.deuceCourt = total % 2 === 0;
    return { gameWon: false, matchWinnerId: null };
  }

  if (won >= 4 && won - lost >= 2) {
    score.games[winnerId] += 1;
    score.points = { [winnerId]: 0, [loserId]: 0 };
    state.serverId = opponentOf(score, state.serverId);
    state.deuceCourt = true;
    const gamesWon = score.games[winnerId];
    const gamesLost = score.games[loserId];
    if (gamesWon >= TENNIS_GAMES_TO_WIN_SET && gamesWon - gamesLost >= 2) {
      score.sets[winnerId] += 1;
      score.history.push({ ...score.games });
      return { gameWon: true, matchWinnerId: winnerId };
    }
    if (gamesWon === TENNIS_TIEBREAK_AT && gamesLost === TENNIS_TIEBREAK_AT) {
      score.tiebreak = true;
      state.gameFirstServerId = state.serverId;
    }
    return { gameWon: true, matchWinnerId: null };
  }

  state.deuceCourt = (won + lost) % 2 === 0;
  return { gameWon: false, matchWinnerId: null };
}

function awardBadmintonPoint(state: ScoringState, winnerId: string): PointOutcome {
  const { score } = state;
  const loserId = opponentOf(score, winnerId);
  score.points[winnerId] += 1;
  const won = score.points[winnerId];
  const lost = score.points[loserId];
  state.serverId = winnerId;
  state.deuceCourt = won % 2 === 0;
  if ((won >= BADMINTON_POINTS && won - lost >= 2) || won >= BADMINTON_CAP) {
    score.games[winnerId] += 1;
    score.history.push({ ...score.points });
    return { gameWon: true, matchWinnerId: winnerId };
  }
  return { gameWon: false, matchWinnerId: null };
}

function awardTableTennisPoint(state: ScoringState, winnerId: string): PointOutcome {
  const { score } = state;
  const loserId = opponentOf(score, winnerId);
  score.points[winnerId] += 1;
  const won = score.points[winnerId];
  const lost = score.points[loserId];
  if (won >= TABLE_TENNIS_POINTS && won - lost >= 2) {
    score.games[winnerId] += 1;
    score.history.push({ ...score.points });
    score.points = { [winnerId]: 0, [loserId]: 0 };
    if (score.games[winnerId] >= TABLE_TENNIS_GAMES_TO_WIN) {
      return { gameWon: true, matchWinnerId: winnerId };
    }
    state.gameFirstServerId = opponentOf(score, state.gameFirstServerId);
    state.serverId = state.gameFirstServerId;
    state.deuceCourt = true;
    return { gameWon: true, matchWinnerId: null };
  }
  const total = won + lost;
  // Serve changes every two points, and every point once the game reaches 10-10.
  const turn = total >= (TABLE_TENNIS_POINTS - 1) * 2 ? total % 2 : Math.floor(total / 2) % 2;
  state.serverId = turn === 0 ? state.gameFirstServerId : opponentOf(score, state.gameFirstServerId);
  state.deuceCourt = total % 2 === 0;
  return { gameWon: false, matchWinnerId: null };
}
