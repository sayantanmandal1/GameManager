'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  RACKET_AIM_DEPTH_LIMIT,
  RACKET_AIM_X_LIMIT,
  RACKET_COURTS,
  RACKET_PERFECT_WINDOW_MS,
  RACKET_SHOT_LABELS,
  RACKET_SHOT_TYPES,
  RACKET_SWING_WINDOW_MS,
  RACKET_TIMING_LIMIT_MS,
  racketAimFromPoint,
  racketAimTarget,
  racketGameCall,
  racketPointLabel,
  racketServeLayout,
  type RacketAim,
  type RacketShotType,
  type RacketSportAction,
  type RacketSportKey,
  type RacketSportPlayerView,
} from '@/shared';
import { DISTINCT_GAME_UI } from '@/lib/distinctGames';
import { RacketAudio } from './racketAudio';
import { RacketCourt2D } from './RacketCourt2D';
import { CONTACT_PHASE, createRacketScene, type RacketSceneController, type SceneFrame } from './racketScene';
import {
  SERVE_METER_SPAN_MS,
  ServerClock,
  buildBallTrack,
  playerTargets,
  sampleTrack,
  serveMeter,
  surfaceUnder,
  swingKindFor,
  swingTiming,
  type BallTrack,
  type SwingKind,
  type Vec3,
} from './racketTimeline';

interface RacketSportRendererProps {
  view: RacketSportPlayerView;
  disabled: boolean;
  onAction: (action: RacketSportAction) => void;
}

type ViewMode = '3d' | 'lite';
type Tone = 'good' | 'bad' | 'neutral' | 'perfect';

const VIEW_KEY = 'gameverse:racket-view';
const SHIRTS: [string, string] = ['#ef4444', '#38bdf8'];
const SWING_MS: Record<RacketSportKey, number> = { tennis: 820, badminton: 640, 'table-tennis': 480 };
const SERVE_SWING_MS: Record<RacketSportKey, number> = { tennis: 1050, badminton: 700, 'table-tennis': 600 };
const HELD_HEIGHT: Record<RacketSportKey, number> = { tennis: 1.0, badminton: 1.0, 'table-tennis': 0.9 };
const MAX_SPEED: Record<RacketSportKey, number> = { tennis: 210, badminton: 330, 'table-tennis': 110 };
const HIT_LOCK_MS = 700;
const SERVE_LOCK_MS = 900;
const WHIFF_COOLDOWN_MS = 350;
const FLIGHT_BLEND_MS = 140;
const SHOT_KEYS: Record<string, RacketShotType> = { '1': 'drive', '2': 'topspin', '3': 'slice', '4': 'lob', '5': 'drop' };

interface SwingState {
  kind: SwingKind;
  contactAt: number;
  duration: number;
}

function clampInt(value: number, minimum: number, maximum: number): number {
  return Math.round(Math.min(maximum, Math.max(minimum, value)));
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function canUseWebGL(): boolean {
  if (typeof window === 'undefined' || /jsdom/i.test(navigator.userAgent)) return false;
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'));
  } catch {
    return false;
  }
}

function initialMode(): ViewMode {
  if (!canUseWebGL()) return 'lite';
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'lite' ? 'lite' : '3d';
  } catch {
    return '3d';
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

const schedule = (callback: FrameRequestCallback): number =>
  typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(callback)
    : (setTimeout(() => callback(performance.now()), 16) as unknown as number);
const unschedule = (handle: number) => {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
  else clearTimeout(handle);
};

export function RacketSportRenderer({ view, disabled, onAction }: Readonly<RacketSportRendererProps>) {
  const sport = view.gameKey;
  const ui = DISTINCT_GAME_UI[sport];
  const me = view.players.find((player) => player.id === view.youId) ?? null;
  const opponent = view.players.find((player) => player.id !== view.youId) ?? view.players[1];
  const mySide: 1 | -1 = me?.side ?? 1;
  const playerIndex = useMemo(() => new Map(view.players.map((player, index) => [player.id, index])), [view.players]);

  const [mode, setMode] = useState<ViewMode>(initialMode);
  const [webglFailed, setWebglFailed] = useState(false);
  const [shot, setShot] = useState<RacketShotType>('drive');
  const [muted, setMuted] = useState(false);
  const [feedback, setFeedback] = useState<{ id: number; text: string; tone: Tone } | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string; tone: Tone } | null>(null);

  const viewRef = useRef(view);
  const disabledRef = useRef(disabled);
  const onActionRef = useRef(onAction);
  const shotRef = useRef<RacketShotType>('drive');
  const aimRef = useRef<RacketAim>({ aimX: 0, aimDepth: 70 });
  const clockRef = useRef(new ServerClock());
  const audioRef = useRef<RacketAudio | null>(null);
  const sceneRef = useRef<RacketSceneController | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const meterRef = useRef<HTMLDivElement | null>(null);
  const cueRef = useRef<HTMLSpanElement | null>(null);
  const trackRef = useRef<{ track: BallTrack; launchAt: number; blendFrom: Vec3 | null; blendStart: number } | null>(null);
  const flightEventsRef = useRef<{ seq: number; bounces: number; net: boolean }>({ seq: -1, bounces: 0, net: false });
  const swingsRef = useRef<Record<string, SwingState | null>>({});
  const lastBallRef = useRef<Vec3>([0, 1, 0]);
  const lastBodiesRef = useRef<[{ x: number; z: number }, { x: number; z: number }]>([{ x: 0, z: 0 }, { x: 0, z: 0 }]);
  const sentRef = useRef<{ seq: number; at: number }>({ seq: -1, at: 0 });
  // performance.now() starts near 0 on page load, so a 0 sentinel would swallow a serve made right after opening a match.
  const servedAtRef = useRef(Number.NEGATIVE_INFINITY);
  const cooldownRef = useRef(0);
  const lastCallIdRef = useRef<number | null>(view.lastCall?.id ?? null);
  const feedbackIdRef = useRef(0);

  useLayoutEffect(() => {
    viewRef.current = view;
    disabledRef.current = disabled;
    onActionRef.current = onAction;
    shotRef.current = shot;
    clockRef.current.sync(view.serverNow);
  }, [view, disabled, onAction, shot]);

  useEffect(() => {
    const audio = new RacketAudio(sport);
    audioRef.current = audio;
    setMuted(audio.isMuted);
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, [sport]);

  const flash = useCallback((text: string, tone: Tone, target: 'feedback' | 'banner' = 'feedback') => {
    feedbackIdRef.current += 1;
    const entry = { id: feedbackIdRef.current, text, tone };
    if (target === 'banner') setBanner(entry);
    else setFeedback(entry);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback((current) => (current?.id === feedback.id ? null : current)), 1100);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner((current) => (current?.id === banner.id ? null : current)), 2200);
    return () => clearTimeout(timer);
  }, [banner]);

  // Point calls: banner, crowd and celebration.
  useEffect(() => {
    const call = view.lastCall;
    if (!call || call.id === lastCallIdRef.current) return;
    lastCallIdRef.current = call.id;
    const won = call.winnerId !== null && call.winnerId === view.youId;
    const lost = call.winnerId !== null && call.winnerId !== view.youId && Boolean(me);
    const tone: Tone = won ? 'good' : lost ? 'bad' : 'neutral';
    flash(call.headline, tone, 'banner');
    const audio = audioRef.current;
    if (call.kind === 'fault' || call.reason === 'double_fault') audio?.fault();
    if (call.winnerId) audio?.crowd(Math.min(1, 0.35 + call.rallyLength / 12));
    sceneRef.current?.effect(won || !me ? 'point-won' : 'point-lost', [0, 1, 0]);
  }, [view.lastCall, view.youId, me, flash]);

  const startSwing = useCallback((playerId: string, kind: SwingKind, contactAt: number, serve = false) => {
    const sportKey = viewRef.current.gameKey;
    swingsRef.current[playerId] = { kind, contactAt, duration: serve ? SERVE_SWING_MS[sportKey] : SWING_MS[sportKey] };
  }, []);

  const mySwingKind = useCallback((stroke: string): SwingKind => {
    const current = viewRef.current;
    const mine = current.players.find((player) => player.id === current.youId);
    if (!mine) return 'forehand';
    const index = current.players.indexOf(mine);
    const body = lastBodiesRef.current[index] ?? { x: 0, z: 0 };
    const contact: Vec3 = current.flight?.contactPoint ?? [lastBallRef.current[0], lastBallRef.current[1], lastBallRef.current[2]];
    return swingKindFor(current.gameKey, mine.side, body, contact, stroke);
  }, []);

  const whiff = useCallback((message: string) => {
    const current = viewRef.current;
    cooldownRef.current = performance.now() + WHIFF_COOLDOWN_MS;
    startSwing(current.youId, mySwingKind('drive'), clockRef.current.now() + 60);
    audioRef.current?.whoosh();
    flash(message, 'bad');
  }, [flash, mySwingKind, startSwing]);

  /** Attempts a swing with the given shot. `force` whiffs when outside the window instead of ignoring. */
  const swing = useCallback((requested: RacketShotType | null, force: boolean): boolean => {
    const current = viewRef.current;
    audioRef.current?.unlock();
    if (disabledRef.current || current.phase !== 'playing' || !current.canAct) return false;
    const mine = current.players.find((player) => player.id === current.youId);
    if (!mine) return false;
    const localNow = performance.now();
    if (localNow < cooldownRef.current) return false;
    const chosen = requested ?? shotRef.current;
    const now = clockRef.current.now();
    const aim = aimRef.current;
    const aimX = clampInt(aim.aimX, -RACKET_AIM_X_LIMIT, RACKET_AIM_X_LIMIT);
    const aimDepth = clampInt(aim.aimDepth, 0, RACKET_AIM_DEPTH_LIMIT);

    if (current.canServe) {
      if (localNow - servedAtRef.current < SERVE_LOCK_MS) return false;
      if (now + 150 < current.serveOpensAt) {
        flash('Wait for the umpire…', 'neutral');
        return false;
      }
      const meter = serveMeter(now, current.serveOpensAt);
      const timingMs = clampInt(meter * SERVE_METER_SPAN_MS, -RACKET_TIMING_LIMIT_MS, RACKET_TIMING_LIMIT_MS);
      onActionRef.current({ type: 'rally_shot', shot: chosen, aimX, aimDepth, timingMs });
      servedAtRef.current = localNow;
      startSwing(mine.id, mySwingKind('serve'), now + (current.gameKey === 'tennis' ? 380 : 180), true);
      audioRef.current?.whoosh();
      const quality = Math.abs(meter);
      flash(quality < 0.18 ? 'Perfect serve!' : quality < 0.55 ? 'Good serve' : 'Off-balance serve', quality < 0.18 ? 'perfect' : quality < 0.55 ? 'good' : 'neutral');
      return true;
    }

    const flight = current.flight;
    if (current.canHit && current.contactAt !== null && flight) {
      if (sentRef.current.seq === flight.seq && localNow - sentRef.current.at < HIT_LOCK_MS) return false;
      const timing = swingTiming(now, current.contactAt);
      if (!timing) return false;
      if (timing.verdict === 'early') {
        if (force) whiff('Too early!');
        return false;
      }
      if (timing.timingMs > RACKET_TIMING_LIMIT_MS) {
        if (force) whiff('Too late!');
        return false;
      }
      onActionRef.current({ type: 'rally_shot', shot: chosen, aimX, aimDepth, timingMs: timing.timingMs });
      sentRef.current = { seq: flight.seq, at: localNow };
      startSwing(mine.id, mySwingKind(chosen), now + 40);
      return true;
    }
    if (force) whiff(current.stage === 'serve' ? 'Not your serve' : 'Wait for the ball');
    return false;
  }, [flash, mySwingKind, startSwing, whiff]);

  const chooseShot = useCallback((next: RacketShotType) => {
    setShot(next);
    shotRef.current = next;
    const current = viewRef.current;
    if (current.canServe) {
      swing(next, false);
      return;
    }
    if (current.canHit && current.contactAt !== null) {
      const timing = swingTiming(clockRef.current.now(), current.contactAt);
      if (timing && timing.verdict !== 'early') swing(next, false);
    }
  }, [swing]);

  const setAimFromPoint = useCallback((point: { x: number; z: number } | null) => {
    if (!point) return;
    const current = viewRef.current;
    const mine = current.players.find((player) => player.id === current.youId);
    if (!mine) return;
    const serve = current.stage === 'serve' && current.serverId === mine.id ? { deuce: current.deuceCourt } : null;
    // Only points on the opponent's half make sense as a target.
    if (point.z * mine.side > 0) return;
    aimRef.current = racketAimFromPoint(current.gameKey, mine.side, shotRef.current, point, serve);
  }, []);

  const pickPoint = useCallback((clientX: number, clientY: number): { x: number; z: number } | null => {
    if (sceneRef.current && mode === '3d') return sceneRef.current.pick(clientX, clientY);
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM?.();
    if (!svg || !matrix) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x * mySide, z: local.y * mySide };
  }, [mode, mySide]);

  // Pointer aiming: mouse hover aims and click swings; touch taps or drags to aim.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let dragging = false;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || dragging) setAimFromPoint(pickPoint(event.clientX, event.clientY));
    };
    const onDown = (event: PointerEvent) => {
      audioRef.current?.unlock();
      if ((event.target as HTMLElement | null)?.closest('button')) return;
      setAimFromPoint(pickPoint(event.clientX, event.clientY));
      if (event.pointerType === 'mouse') {
        if (event.button === 0) swing(null, true);
        return;
      }
      dragging = true;
    };
    const onUp = () => {
      dragging = false;
    };
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [pickPoint, setAimFromPoint, swing]);

  // Keyboard: Space/Enter swing, 1-5 pick or play a shot, arrows/WASD move the aim.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      audioRef.current?.unlock();
      const key = event.key;
      if (key === ' ' || key === 'Spacebar' || (key === 'Enter' && target?.tagName !== 'BUTTON')) {
        event.preventDefault();
        if (!event.repeat) swing(null, true);
        return;
      }
      if (SHOT_KEYS[key]) {
        chooseShot(SHOT_KEYS[key]);
        return;
      }
      const nudge: Record<string, [number, number]> = {
        ArrowLeft: [-12, 0], a: [-12, 0], A: [-12, 0],
        ArrowRight: [12, 0], d: [12, 0], D: [12, 0],
        ArrowUp: [0, 12], w: [0, 12], W: [0, 12],
        ArrowDown: [0, -12], s: [0, -12], S: [0, -12],
      };
      const step = nudge[key];
      if (!step) return;
      event.preventDefault();
      const aim = aimRef.current;
      aimRef.current = {
        aimX: clampInt(aim.aimX + step[0], -RACKET_AIM_X_LIMIT, RACKET_AIM_X_LIMIT),
        aimDepth: clampInt(aim.aimDepth + step[1], 0, RACKET_AIM_DEPTH_LIMIT),
      };
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chooseShot, swing]);

  // 3D scene lifecycle.
  useEffect(() => {
    if (mode !== '3d') return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    let disposed = false;
    let observer: ResizeObserver | null = null;
    const onLost = (event: Event) => {
      event.preventDefault();
      sceneRef.current?.dispose();
      sceneRef.current = null;
      setWebglFailed(true);
      setMode('lite');
    };
    canvas.addEventListener('webglcontextlost', onLost);
    void import('three')
      .then((THREE) => {
        if (disposed) return;
        const current = viewRef.current;
        const mine = current.players.find((player) => player.id === current.youId);
        sceneRef.current = createRacketScene(THREE, canvas, {
          sport: current.gameKey,
          mySide: mine?.side ?? 1,
          shirts: SHIRTS,
          accent: DISTINCT_GAME_UI[current.gameKey].accent,
          reducedMotion: prefersReducedMotion(),
        });
        const resize = () => sceneRef.current?.resize(stage.clientWidth, stage.clientHeight);
        resize();
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(resize);
          observer.observe(stage);
        }
      })
      .catch(() => {
        if (disposed) return;
        setWebglFailed(true);
        setMode('lite');
      });
    return () => {
      disposed = true;
      observer?.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [mode, sport, mySide]);

  // Frame loop: derives every moving thing from the authoritative view and the synced clock.
  useEffect(() => {
    let handle = 0;
    let lastLocal = performance.now();
    const loop = (timestamp: number) => {
      handle = schedule(loop);
      const localNow = performance.now();
      const dt = Math.min(0.1, Math.max(0, (localNow - lastLocal) / 1000));
      lastLocal = localNow;
      const current = viewRef.current;
      const sportKey = current.gameKey;
      const courtSpec = RACKET_COURTS[sportKey];
      const now = clockRef.current.now();
      const mine = current.players.find((player) => player.id === current.youId) ?? null;
      const flight = current.flight;
      const audio = audioRef.current;
      const scene = sceneRef.current;

      // New flight: rebuild the track, blend from where the ball was drawn, and schedule swings.
      if (flight && trackRef.current?.track.seq !== flight.seq) {
        const track = buildBallTrack(sportKey, flight);
        const hadTrack = trackRef.current !== null && current.stage === 'rally';
        trackRef.current = { track, launchAt: flight.launchAt, blendFrom: hadTrack ? [...lastBallRef.current] : null, blendStart: localNow };
        const isFresh = flightEventsRef.current.seq !== -1 || now - flight.launchAt < 1500;
        flightEventsRef.current = { seq: flight.seq, bounces: 0, net: false };
        const hitterIndex = current.players.findIndex((player) => player.id === flight.hitterId);
        const hitter = current.players[hitterIndex];
        const existing = swingsRef.current[flight.hitterId];
        if (hitter && (!existing || Math.abs(existing.contactAt - flight.launchAt) > 450)) {
          const contact: Vec3 = [flight.samples[0] ?? 0, flight.samples[1] ?? 1, flight.samples[2] ?? 0];
          startSwing(hitter.id, swingKindFor(sportKey, hitter.side, lastBodiesRef.current[hitterIndex], contact, flight.stroke), flight.launchAt, flight.stroke === 'serve');
        } else if (existing) {
          existing.contactAt = flight.launchAt;
        }
        const receiver = current.players.find((player) => player.id === flight.receiverId);
        if (receiver && receiver.id !== current.youId && flight.contactMs !== null && flight.contactPoint) {
          const receiverIndex = current.players.indexOf(receiver);
          const target = { x: flight.receiverTo[0], z: flight.receiverTo[1] };
          startSwing(receiver.id, swingKindFor(sportKey, receiver.side, target, flight.contactPoint, 'drive'), flight.launchAt + flight.contactMs);
          lastBodiesRef.current[receiverIndex] = lastBodiesRef.current[receiverIndex] ?? target;
        }
        if (isFresh) {
          const perfect = flight.timing === 'perfect';
          audio?.hit(flight.speedKmh / MAX_SPEED[sportKey], perfect);
          scene?.effect(perfect ? 'perfect' : 'hit', [flight.samples[0] ?? 0, flight.samples[1] ?? 1, flight.samples[2] ?? 0]);
          if (flight.hitterId === current.youId && flight.stroke !== 'serve') {
            const label = flight.timing === 'perfect' ? 'PERFECT' : flight.timing === 'good' ? 'Good' : flight.timing === 'early' ? 'Early' : flight.timing === 'late' ? 'Late' : 'Return';
            flash(`${label} · ${Math.round(flight.speedKmh)} km/h`, flight.timing === 'perfect' ? 'perfect' : flight.timing === 'good' ? 'good' : 'neutral');
          }
        }
      }

      // Ball.
      let ballPosition: Vec3 = lastBallRef.current;
      let ballVelocity: Vec3 = [0, 0, 0];
      let held = false;
      const serverPlayer = current.players.find((player) => player.id === current.serverId) ?? current.players[0];
      const serverIndex = current.players.indexOf(serverPlayer);
      if (current.stage === 'serve' || !flight || !trackRef.current) {
        held = true;
        const body = lastBodiesRef.current[serverIndex] ?? { x: 0, z: 0 };
        const base: Vec3 = [body.x + serverPlayer.side * (sportKey === 'table-tennis' ? 0.18 : 0.32), HELD_HEIGHT[sportKey], body.z - serverPlayer.side * 0.1];
        const serveSwing = swingsRef.current[serverPlayer.id];
        if (serveSwing && now < serveSwing.contactAt + 200) {
          const layout = racketServeLayout(sportKey, serverPlayer.side, current.deuceCourt);
          const toss = Math.min(1, Math.max(0, 1 - (serveSwing.contactAt - now) / (serveSwing.duration * CONTACT_PHASE)));
          ballPosition = lerp3(base, [layout.contact[0], layout.contact[1], layout.contact[2]], Math.sin((toss * Math.PI) / 2));
        } else {
          ballPosition = [base[0], base[1] + Math.sin(timestamp / 260) * 0.015, base[2]];
        }
      } else {
        const state = trackRef.current;
        const sample = sampleTrack(state.track, now - state.launchAt);
        ballPosition = sample.position;
        ballVelocity = sample.velocity;
        if (state.blendFrom) {
          const amount = (localNow - state.blendStart) / FLIGHT_BLEND_MS;
          if (amount >= 1) state.blendFrom = null;
          else ballPosition = lerp3(state.blendFrom, ballPosition, amount * amount * (3 - 2 * amount));
        }
        // Bounce and net sounds as the ball reaches them.
        const elapsed = now - state.launchAt;
        const events = flightEventsRef.current;
        while (events.bounces < flight.bounces.length && flight.bounces[events.bounces].ms <= elapsed) {
          const bounce = flight.bounces[events.bounces];
          events.bounces += 1;
          if (elapsed - bounce.ms > 400) continue;
          audio?.bounce(sportKey === 'table-tennis' && bounce.y > courtSpec.surfaceY - 0.05);
          scene?.effect('bounce', [bounce.x, bounce.y, bounce.z]);
        }
        if (!events.net && flight.netMs !== null && flight.netMs <= elapsed) {
          events.net = true;
          if (elapsed - flight.netMs < 400) {
            audio?.net();
            scene?.effect('net', [ballPosition[0], ballPosition[1], 0]);
          }
        }
      }
      lastBallRef.current = ballPosition;

      // Players and swings.
      const targets = playerTargets(current, now);
      const athletes = current.players.map((player, index) => {
        lastBodiesRef.current[index] = targets[index];
        const state = swingsRef.current[player.id];
        let swingKind: SwingKind | null = null;
        let progress = 0;
        if (state) {
          progress = (now - state.contactAt) / state.duration + CONTACT_PHASE;
          if (progress > 1) swingsRef.current[player.id] = null;
          else if (progress >= 0) swingKind = state.kind;
        }
        return { x: targets[index].x, z: targets[index].z, side: player.side, swing: swingKind, swingProgress: Math.max(0, progress) };
      }) as SceneFrame['players'];

      // Aim, landing and timing cues.
      const myTurnSoon = Boolean(mine) && current.phase === 'playing' && (
        current.canServe
        || current.canHit
        || (current.stage === 'serve' && current.serverId === mine?.id)
        || (current.stage === 'rally' && flight !== null && flight.receiverId === mine?.id && flight.contactMs !== null)
      );
      let aimPoint = { x: 0, z: 0 };
      if (mine) {
        const serve = current.stage === 'serve' && current.serverId === mine.id ? { deuce: current.deuceCourt } : null;
        aimPoint = racketAimTarget(sportKey, mine.side, shotRef.current, aimRef.current, serve);
      }
      const firstBounce = flight?.bounces[0];
      const sinceLaunch = flight ? now - flight.launchAt : 0;
      const landingVisible = Boolean(firstBounce) && current.stage === 'rally' && sinceLaunch < (firstBounce?.ms ?? 0) + 250;
      const contactAt = current.contactAt;
      const timingVisible = Boolean(current.canHit && contactAt !== null && flight?.contactPoint
        && now < contactAt + RACKET_SWING_WINDOW_MS && sentRef.current.seq !== flight?.seq);
      const timingProgress = contactAt === null ? 0 : Math.min(1.2, Math.max(0, 1 - (contactAt - now) / 1000));
      const perfectNow = contactAt !== null && Math.abs(now - contactAt) <= RACKET_PERFECT_WINDOW_MS * 1.5;

      const frame: SceneFrame = {
        ball: { position: ballPosition, velocity: ballVelocity, visible: true, held },
        players: athletes,
        aim: { x: aimPoint.x, z: aimPoint.z, visible: myTurnSoon },
        landing: { x: firstBounce?.x ?? 0, z: firstBounce?.z ?? 0, visible: landingVisible },
        timing: { visible: timingVisible, position: flight?.contactPoint ?? [0, 1, 0], progress: timingProgress, perfect: perfectNow },
        focusX: ballPosition[0],
      };
      scene?.render(frame, dt, timestamp / 1000);

      // Lite (SVG) court.
      const svg = svgRef.current;
      if (svg) {
        const side = mine?.side ?? 1;
        const set = (selector: string, attributes: Record<string, number | string>) => {
          const node = svg.querySelector(selector);
          if (!node) return;
          for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
        };
        const lift = sportKey === 'table-tennis' ? 0.6 : 0.35;
        const floor = surfaceUnder(sportKey, ballPosition[0], ballPosition[2]);
        const height = Math.max(0, ballPosition[1] - floor);
        set('[data-ball-shadow]', { cx: ballPosition[0] * side, cy: ballPosition[2] * side });
        set('[data-ball]', { cx: ballPosition[0] * side, cy: ballPosition[2] * side - height * lift });
        athletes.forEach((athlete, index) => set(`[data-player="${index}"]`, { cx: athlete.x * side, cy: athlete.z * side }));
        set('[data-aim]', { cx: aimPoint.x * side, cy: aimPoint.z * side, opacity: myTurnSoon ? 0.95 : 0 });
        set('[data-landing]', { cx: (firstBounce?.x ?? 0) * side, cy: (firstBounce?.z ?? 0) * side, opacity: landingVisible ? 0.8 : 0 });
        set('[data-timing]', {
          cx: (flight?.contactPoint?.[0] ?? 0) * side,
          cy: (flight?.contactPoint?.[2] ?? 0) * side,
          r: (sportKey === 'table-tennis' ? 0.08 : 0.35) * (1 + Math.max(0, 1 - timingProgress) * 2.6),
          opacity: timingVisible ? 0.9 : 0,
          stroke: perfectNow ? '#7dff8a' : '#ffffff',
        });
      }

      // HUD cues.
      const meter = meterRef.current;
      if (meter) {
        const value = current.canServe ? serveMeter(now, current.serveOpensAt) : 0;
        meter.style.left = `${((value + 1) / 2) * 100}%`;
      }
      const cue = cueRef.current;
      if (cue) {
        let text = '';
        if (current.canServe) text = now + 150 < current.serveOpensAt ? 'Ready…' : 'Serve!';
        else if (timingVisible && contactAt !== null) {
          const offset = now - contactAt;
          text = offset < -RACKET_SWING_WINDOW_MS ? 'Wait…' : Math.abs(offset) <= RACKET_PERFECT_WINDOW_MS * 1.5 ? 'NOW!' : 'Swing!';
        }
        if (cue.textContent !== text) cue.textContent = text;
      }
    };
    handle = schedule(loop);
    return () => unschedule(handle);
  }, [flash, startSwing]);

  const toggleMode = () => {
    const next: ViewMode = mode === '3d' ? 'lite' : '3d';
    if (next === '3d' && !canUseWebGL()) {
      setWebglFailed(true);
      return;
    }
    setWebglFailed(false);
    setMode(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // The preference simply won't persist.
    }
  };

  const toggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.unlock();
    audio.setMuted(!audio.isMuted);
    setMuted(audio.isMuted);
  };

  const names = Object.fromEntries(view.players.map((player) => [player.id, player.name]));
  const receiverId = view.players.find((player) => player.id !== view.serverId)?.id ?? opponent.id;
  const gameCall = racketGameCall(sport, view.score, view.serverId, receiverId, names);
  const showGames = sport !== 'badminton';
  const finished = view.phase === 'finished';
  const canControl = Boolean(me) && !finished;
  const serverName = names[view.serverId] ?? 'Server';
  let prompt = ui.prompt;
  if (finished) prompt = view.winnerId === view.youId ? 'Match won!' : `${names[view.winnerId ?? ''] ?? 'Opponent'} wins the match`;
  else if (!me) prompt = 'Spectating';
  else if (view.canServe) prompt = 'Your serve — aim, then swing as the meter crosses the centre';
  else if (view.stage === 'serve') prompt = `${serverName} to serve`;
  else if (view.flight?.receiverId === me.id) prompt = 'Get in position — swing as the ring closes';
  else prompt = `Rally · ${view.rallyLength} shot${view.rallyLength === 1 ? '' : 's'}`;

  const toneClass: Record<Tone, string> = {
    good: 'bg-emerald-500/90 text-white',
    bad: 'bg-rose-600/90 text-white',
    neutral: 'bg-slate-900/85 text-white',
    perfect: 'bg-amber-300 text-slate-950',
  };
  const litePlayers = view.players.map((player, index) => ({ player, index }));
  const bodyRadius = sport === 'table-tennis' ? 0.16 : 0.42;
  const ballRadius = sport === 'table-tennis' ? 0.035 : sport === 'badminton' ? 0.14 : 0.17;

  return (
    <section className="flex w-full flex-col gap-3" aria-label={`${ui.name} match`} data-racket-sport={sport}>
      <div
        ref={stageRef}
        className="relative w-full select-none overflow-hidden rounded-3xl border border-white/10 shadow-2xl"
        style={{ height: 'min(70vh, max(300px, calc(100dvh - 250px)))', background: ui.surface, touchAction: 'none' }}
      >
        {mode === '3d' ? (
          <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" aria-label={`${ui.name} 3D court`} />
        ) : (
          <RacketCourt2D
            sport={sport}
            viewerSide={mySide}
            svgRef={svgRef}
            label={`${ui.name} court`}
            className="absolute inset-0 block h-full w-full"
          >
            <circle data-landing r={sport === 'table-tennis' ? 0.06 : 0.3} fill="none" stroke="#ffd166" strokeWidth={sport === 'table-tennis' ? 0.012 : 0.06} opacity={0} />
            <circle data-aim r={sport === 'table-tennis' ? 0.07 : 0.34} fill={`${ui.accent}33`} stroke={ui.accent} strokeWidth={sport === 'table-tennis' ? 0.014 : 0.07} opacity={0} />
            {litePlayers.map(({ player, index }) => (
              <circle
                key={player.id}
                data-player={index}
                r={bodyRadius}
                fill={SHIRTS[index]}
                stroke={player.id === view.youId ? '#ffffff' : '#0b1020'}
                strokeWidth={bodyRadius * 0.22}
              />
            ))}
            <circle data-timing r={0.3} fill="none" stroke="#ffffff" strokeWidth={sport === 'table-tennis' ? 0.01 : 0.05} opacity={0} />
            <ellipse data-ball-shadow rx={ballRadius} ry={ballRadius * 0.6} fill="#000000" opacity={0.35} />
            <circle data-ball r={ballRadius} fill={sport === 'tennis' ? '#d7f24a' : sport === 'badminton' ? '#ffffff' : '#ff8a3d'} stroke="#0b1020" strokeWidth={ballRadius * 0.15} />
          </RacketCourt2D>
        )}

        {/* Scoreboard */}
        <div className="pointer-events-none absolute left-2 top-2 min-w-[11rem] rounded-xl bg-slate-950/80 px-3 py-2 text-white shadow-lg backdrop-blur sm:left-3 sm:top-3" aria-label="Scoreboard">
          <table className="w-full text-sm tabular-nums">
            <thead className="sr-only">
              <tr><th>Player</th>{showGames && <th>Games</th>}<th>Points</th></tr>
            </thead>
            <tbody>
              {view.players.map((player) => {
                const other = view.players.find((candidate) => candidate.id !== player.id) ?? player;
                return (
                  <tr key={player.id} className={player.id === view.youId ? 'font-bold' : 'opacity-90'}>
                    <td className="max-w-[8rem] truncate pr-2">
                      <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: SHIRTS[playerIndex.get(player.id) ?? 0] }} aria-hidden />
                      {player.name}
                      {player.id === view.serverId && !finished && <span className="ml-1 text-[10px]" style={{ color: ui.accent }} aria-label="serving">●</span>}
                    </td>
                    {showGames && <td className="px-1.5 text-center text-white/80">{view.score.games[player.id] ?? 0}</td>}
                    <td className="pl-1.5 text-right font-black" style={{ color: ui.accent }}>{racketPointLabel(sport, view.score, player.id, other.id)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!finished && <p className="mt-1 text-[11px] uppercase tracking-wide text-white/60">{view.score.tiebreak ? 'Tiebreak · ' : ''}{gameCall}</p>}
        </div>

        {/* Top-right controls */}
        <div className="absolute right-2 top-2 flex gap-2 sm:right-3 sm:top-3">
          <button type="button" onClick={toggleMute} className="min-h-11 min-w-11 rounded-xl bg-slate-950/75 px-3 text-sm font-semibold text-white backdrop-blur hover:bg-slate-900" aria-pressed={muted} aria-label={muted ? 'Unmute sound' : 'Mute sound'}>
            {muted ? '🔇' : '🔊'}
          </button>
          <button type="button" onClick={toggleMode} className="min-h-11 rounded-xl bg-slate-950/75 px-3 text-xs font-bold uppercase tracking-wide text-white backdrop-blur hover:bg-slate-900" aria-label={mode === '3d' ? 'Switch to lite 2D view' : 'Switch to 3D view'}>
            {mode === '3d' ? 'Lite' : '3D'}
          </button>
        </div>

        {/* Point call banner */}
        <div className="pointer-events-none absolute inset-x-0 top-[22%] flex justify-center" aria-live="polite">
          {banner && (
            <p key={banner.id} className={`animate-[racket-pop_0.35s_ease-out] rounded-2xl px-5 py-2 text-lg font-black uppercase tracking-wide shadow-xl sm:text-2xl ${toneClass[banner.tone]}`}>
              {banner.text}
            </p>
          )}
        </div>

        {/* Shot feedback */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[18%] flex justify-center">
          {feedback && (
            <p key={feedback.id} className={`animate-[racket-pop_0.25s_ease-out] rounded-full px-4 py-1.5 text-sm font-bold shadow-lg ${toneClass[feedback.tone]}`} role="status">
              {feedback.text}
            </p>
          )}
        </div>

        {/* Timing / serve cues */}
        {canControl && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center gap-2">
            <span ref={cueRef} className="text-2xl font-black uppercase tracking-widest text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]" />
            {view.canServe && (
              <div className="relative h-3 w-56 max-w-[70%] rounded-full bg-gradient-to-r from-rose-500 via-emerald-400 to-rose-500 shadow-inner" aria-hidden>
                <div className="absolute left-1/2 top-0 h-full w-[18%] -translate-x-1/2 rounded-full ring-2 ring-white/80" />
                <div ref={meterRef} className="absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded bg-white shadow" />
              </div>
            )}
          </div>
        )}

        {mode === 'lite' && webglFailed && (
          <p className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-950/70 px-2 py-1 text-[11px] text-white/70">3D unavailable on this device — showing lite view</p>
        )}
      </div>

      <p className="text-center text-sm font-semibold text-white/80" aria-live="polite">{prompt}</p>

      {canControl && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
          <div className="grid flex-1 grid-cols-5 gap-1.5" role="group" aria-label="Shot selection">
            {RACKET_SHOT_TYPES.map((type, index) => {
              const label = RACKET_SHOT_LABELS[sport][type];
              const active = shot === type;
              return (
                <button
                  key={type}
                  type="button"
                  disabled={disabled}
                  onClick={() => chooseShot(type)}
                  title={`${label.hint} (key ${index + 1})`}
                  aria-pressed={active}
                  className={`min-h-12 rounded-xl border px-1 text-xs font-bold transition sm:text-sm ${active ? 'border-transparent text-slate-950' : 'border-white/15 bg-white/5 text-white hover:bg-white/10'} disabled:opacity-50`}
                  style={active ? { background: ui.accent } : undefined}
                >
                  {label.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => swing(null, true)}
            className="min-h-14 rounded-2xl px-8 text-lg font-black uppercase tracking-widest text-slate-950 shadow-lg transition active:scale-95 disabled:opacity-50 sm:min-w-40"
            style={{ background: ui.accent }}
          >
            {view.canServe ? 'Serve' : 'Swing'}
          </button>
        </div>
      )}
      {canControl && (
        <p className="hidden text-center text-xs text-white/50 sm:block">
          Mouse: hover to aim, click to swing · Keys: Space swing · 1-5 shots · Arrows/WASD aim
        </p>
      )}

      {finished && (
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-white">
          <h3 className="mb-3 text-center text-lg font-black">Match stats</h3>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-white/60">
                <th className="text-left font-semibold">Stat</th>
                {view.players.map((player) => <th key={player.id} className="text-right font-semibold">{player.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {([
                ['Points won', 'pointsWon'],
                ['Winners', 'winners'],
                ['Errors', 'errors'],
                ['Aces', 'aces'],
                ['Double faults', 'doubleFaults'],
                ['Perfect shots', 'perfectShots'],
                ['Fastest (km/h)', 'fastestKmh'],
              ] as const).map(([label, key]) => (
                <tr key={key} className="border-t border-white/5">
                  <td className="py-1">{label}</td>
                  {view.players.map((player) => (
                    <td key={player.id} className="py-1 text-right">{Math.round(view.stats[player.id]?.[key] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-center text-xs text-white/60">Longest rally: {view.longestRally} shots · {view.matchFormat}</p>
        </div>
      )}
    </section>
  );
}
