import { act, fireEvent, render, screen } from '@testing-library/react';
import { RACKET_SWING_WINDOW_MS, type RacketFlight, type RacketPlayerStats, type RacketSportPlayerView } from '@/shared';
import { RacketSportRenderer } from './RacketSportRenderer';
import { ServerClock, buildBallTrack, sampleTrack, swingTiming } from './racketTimeline';

const stats = (): RacketPlayerStats => ({ winners: 0, errors: 0, aces: 0, doubleFaults: 0, perfectShots: 0, fastestKmh: 0, pointsWon: 0 });

function makeView(overrides: Partial<RacketSportPlayerView> = {}): RacketSportPlayerView {
  const now = Date.now();
  return {
    gameKey: 'tennis',
    youId: 'a',
    serverNow: now,
    players: [
      { id: 'a', name: 'Alex', side: 1, isBot: false, position: [0, 12.9], positionAt: now },
      { id: 'b', name: 'Blair', side: -1, isBot: true, position: [0, -12.9], positionAt: now },
    ],
    phase: 'playing',
    stage: 'serve',
    serverId: 'a',
    deuceCourt: true,
    faults: 0,
    serveOpensAt: now - 1000,
    serveExpiresAt: now + 10000,
    flight: null,
    lastCall: null,
    score: { points: { a: 2, b: 1 }, games: { a: 1, b: 0 }, sets: { a: 0, b: 0 }, tiebreak: false, history: [] },
    rallyLength: 0,
    longestRally: 0,
    stats: { a: stats(), b: stats() },
    winnerId: null,
    isDraw: false,
    canAct: true,
    canServe: true,
    canHit: false,
    contactAt: null,
    matchFormat: 'One short set',
    ...overrides,
  };
}

function incomingFlight(now: number): RacketFlight {
  const samples: number[] = [];
  for (let index = 0; index <= 40; index += 1) samples.push(0, 1 + Math.sin(index / 12), -11 + index * 0.55);
  return {
    seq: 4,
    hitterId: 'b',
    receiverId: 'a',
    stroke: 'drive',
    launchAt: now - 500,
    sampleMs: 20,
    samples,
    bounces: [{ ms: 500, x: 0, y: 0.03, z: 6, inside: true }],
    contactMs: 800,
    contactPoint: [0, 1, 11],
    netMs: null,
    target: { x: 0, z: 6 },
    outcome: 'in',
    timing: 'good',
    speedKmh: 120,
    spin: 0,
    hitterFrom: [0, -12],
    receiverFrom: [0, 12.9],
    receiverTo: [0.4, 12],
    receiverStretch: 0.2,
  };
}

function rallyView(contactOffsetMs: number, overrides: Partial<RacketSportPlayerView> = {}) {
  const view = makeView({ stage: 'rally', serverId: 'b', canServe: false, canHit: true, rallyLength: 1 });
  return { ...view, flight: incomingFlight(view.serverNow), contactAt: view.serverNow + contactOffsetMs, ...overrides };
}

describe('RacketSportRenderer', () => {
  afterEach(() => jest.restoreAllMocks());

  it('shows the scoreboard and sends a serve inside the meter range, even right after page load', () => {
    jest.spyOn(performance, 'now').mockReturnValue(120);
    const onAction = jest.fn();
    render(<RacketSportRenderer view={makeView()} disabled={false} onAction={onAction} />);
    expect(screen.getByLabelText('Scoreboard')).toHaveTextContent('Alex');
    expect(screen.getByLabelText('Scoreboard')).toHaveTextContent('30');
    expect(screen.getByRole('img', { name: 'Tennis court' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Serve' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    const action = onAction.mock.calls[0][0];
    expect(action).toMatchObject({ type: 'rally_shot', shot: 'drive' });
    expect(Math.abs(action.timingMs)).toBeLessThanOrEqual(320);
    expect(Math.abs(action.aimX)).toBeLessThanOrEqual(100);
    expect(action.aimDepth).toBeGreaterThanOrEqual(0);
  });

  it('plays the selected shot on Space inside the swing window, once per incoming ball', () => {
    const onAction = jest.fn();
    render(<RacketSportRenderer view={rallyView(250)} disabled={false} onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Topspin' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0]).toMatchObject({ type: 'rally_shot', shot: 'topspin' });
    const { timingMs } = onAction.mock.calls[0][0];
    expect(timingMs).toBeGreaterThanOrEqual(-RACKET_SWING_WINDOW_MS);
    expect(timingMs).toBeLessThanOrEqual(RACKET_SWING_WINDOW_MS);

    fireEvent.keyDown(window, { key: ' ' });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('only selects a shot when the ball is still far away and whiffs an early swing without sending', () => {
    const onAction = jest.fn();
    render(<RacketSportRenderer view={rallyView(1500)} disabled={false} onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Slice' }));
    expect(screen.getByRole('button', { name: 'Slice' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: ' ' });
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Too early!');
  });

  it('ignores input while disabled and shows match stats when finished', () => {
    const onAction = jest.fn();
    const { rerender } = render(<RacketSportRenderer view={rallyView(0)} disabled onAction={onAction} />);
    fireEvent.keyDown(window, { key: ' ' });
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Swing' }));
    });
    expect(onAction).not.toHaveBeenCalled();

    rerender(<RacketSportRenderer view={makeView({ phase: 'finished', winnerId: 'a', canAct: false, canServe: false })} disabled onAction={onAction} />);
    expect(screen.getByRole('heading', { name: 'Match stats' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Swing' })).not.toBeInTheDocument();
  });
});

describe('racket timeline', () => {
  it('keeps the lowest-latency server clock estimate', () => {
    const clock = new ServerClock();
    clock.sync(10_000, 1_000);
    clock.sync(10_050, 1_000);
    expect(clock.now(1_000)).toBe(10_050);
    clock.sync(9_900, 1_000);
    expect(clock.now(1_000)).toBeGreaterThan(10_000);
  });

  it('grades swing timing against the contact moment', () => {
    expect(swingTiming(1_000, null)).toBeNull();
    expect(swingTiming(1_000, 1_000)).toEqual({ timingMs: 0, verdict: 'ok' });
    expect(swingTiming(1_000 - RACKET_SWING_WINDOW_MS - 1, 1_000)?.verdict).toBe('early');
    expect(swingTiming(1_000 + RACKET_SWING_WINDOW_MS + 1, 1_000)?.verdict).toBe('late');
  });

  it('interpolates server samples and continues a dead ball along the floor', () => {
    const flight = incomingFlight(0);
    const track = buildBallTrack('tennis', flight);
    expect(track.points.length).toBeGreaterThan(track.serverEnd + 1);
    const mid = sampleTrack(track, 30);
    expect(mid.position[2]).toBeCloseTo(-11 + 1.5 * 0.55, 5);
    expect(mid.velocity[2]).toBeCloseTo(0.55 / 0.02, 5);
    for (const point of track.points.slice(track.serverEnd)) expect(point[1]).toBeGreaterThanOrEqual(0.0335 - 1e-9);
  });
});
