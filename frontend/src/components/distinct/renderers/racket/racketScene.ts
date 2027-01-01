import type * as ThreeTypes from 'three';
import { RACKET_COURTS, type RacketSportKey } from '@/shared';
import { surfaceUnder, type SwingKind, type Vec3 } from './racketTimeline';
import { addTrauma, createShake, SHAKE_TRAUMA, stepShake } from './racketShake';

type Three = typeof import('three');

export interface SceneAthlete {
  x: number;
  z: number;
  side: 1 | -1;
  swing: SwingKind | null;
  /** 0 = start of the backswing, CONTACT_PHASE = ball contact, 1 = recovered. */
  swingProgress: number;
}

export interface SceneFrame {
  ball: { position: Vec3; velocity: Vec3; visible: boolean; held: boolean };
  players: [SceneAthlete, SceneAthlete];
  aim: { x: number; z: number; visible: boolean };
  landing: { x: number; z: number; visible: boolean };
  timing: { visible: boolean; position: Vec3; progress: number; perfect: boolean };
  focusX: number;
}

export type SceneEffect = 'hit' | 'perfect' | 'bounce' | 'net' | 'point-won' | 'point-lost';

export interface RacketSceneOptions {
  sport: RacketSportKey;
  mySide: 1 | -1;
  shirts: [string, string];
  accent: string;
  reducedMotion: boolean;
}

export interface RacketSceneController {
  render(frame: SceneFrame, dtSeconds: number, timeSeconds: number): void;
  resize(width: number, height: number): void;
  pick(clientX: number, clientY: number): { x: number; z: number } | null;
  effect(kind: SceneEffect, at: Vec3): void;
  dispose(): void;
}

export const CONTACT_PHASE = 0.42;

const CAMERA: Record<RacketSportKey, { height: number; back: number; lookZ: number; lookY: number; hfov: number; minFov: number }> = {
  tennis: { height: 5.4, back: 8.6, lookZ: 4.5, lookY: 0.4, hfov: 66, minFov: 44 },
  badminton: { height: 4.7, back: 4.4, lookZ: 2.6, lookY: 1.2, hfov: 68, minFov: 46 },
  'table-tennis': { height: 2.55, back: 2.35, lookZ: 0.45, lookY: 0.2, hfov: 64, minFov: 46 },
};

const BALL_SCALE: Record<RacketSportKey, number> = { tennis: 2.1, badminton: 1.7, 'table-tennis': 1.9 };
const RETICLE_SCALE: Record<RacketSportKey, number> = { tennis: 1, badminton: 0.75, 'table-tennis': 0.22 };

interface Pose {
  yaw: number;
  lean: number;
  rx: number;
  rz: number;
  re: number;
  lx: number;
  lz: number;
  le: number;
  crouch: number;
  wrist: number;
}

const READY: Pose = { yaw: 0, lean: 0.2, rx: -0.55, rz: -0.28, re: -1.0, lx: -0.5, lz: 0.3, le: -1.1, crouch: 0.45, wrist: 0.5 };

const SWINGS: Record<SwingKind, [Pose, Pose, Pose]> = {
  forehand: [
    { yaw: -1.05, lean: 0.25, rx: 0.35, rz: -1.15, re: -0.45, lx: -1.2, lz: 0.5, le: -0.6, crouch: 0.6, wrist: 0.9 },
    { yaw: -0.05, lean: 0.25, rx: -1.25, rz: -0.95, re: -0.15, lx: -0.6, lz: 0.6, le: -0.8, crouch: 0.55, wrist: 0.2 },
    { yaw: 1.0, lean: 0.3, rx: -2.15, rz: 0.35, re: -1.45, lx: -0.3, lz: 0.35, le: -1.2, crouch: 0.45, wrist: 0.6 },
  ],
  backhand: [
    { yaw: 1.05, lean: 0.28, rx: -0.9, rz: 0.95, re: -0.95, lx: -0.9, lz: -0.6, le: -1.2, crouch: 0.6, wrist: 0.9 },
    { yaw: 0.1, lean: 0.25, rx: -1.35, rz: 0.55, re: -0.15, lx: -0.6, lz: 0.9, le: -0.6, crouch: 0.55, wrist: 0.2 },
    { yaw: -0.75, lean: 0.3, rx: -2.3, rz: -0.55, re: -0.6, lx: -0.3, lz: 0.9, le: -0.8, crouch: 0.45, wrist: 0.6 },
  ],
  overhead: [
    { yaw: -0.75, lean: -0.18, rx: -2.7, rz: -0.55, re: -1.9, lx: -2.6, lz: 0.2, le: -0.2, crouch: 0.3, wrist: 0.9 },
    { yaw: 0, lean: 0.12, rx: -3.0, rz: -0.2, re: -0.08, lx: -1.3, lz: 0.4, le: -0.5, crouch: 0.2, wrist: 0.1 },
    { yaw: 0.55, lean: 0.55, rx: -0.7, rz: 0.45, re: -0.5, lx: -0.5, lz: 0.4, le: -1.0, crouch: 0.5, wrist: 0.4 },
  ],
  serve: [
    { yaw: -0.9, lean: -0.25, rx: -2.5, rz: -0.75, re: -2.1, lx: -3.05, lz: 0.05, le: -0.05, crouch: 0.75, wrist: 1.0 },
    { yaw: 0, lean: 0.1, rx: -3.05, rz: -0.15, re: -0.05, lx: -1.4, lz: 0.3, le: -0.4, crouch: 0.05, wrist: 0.1 },
    { yaw: 0.6, lean: 0.6, rx: -0.6, rz: 0.55, re: -0.5, lx: -0.4, lz: 0.5, le: -1.0, crouch: 0.5, wrist: 0.4 },
  ],
};

interface AthleteRig {
  root: ThreeTypes.Group;
  pelvis: ThreeTypes.Group;
  spine: ThreeTypes.Group;
  rShoulder: ThreeTypes.Group;
  rElbow: ThreeTypes.Group;
  lShoulder: ThreeTypes.Group;
  lElbow: ThreeTypes.Group;
  rHip: ThreeTypes.Group;
  rKnee: ThreeTypes.Group;
  lHip: ThreeTypes.Group;
  lKnee: ThreeTypes.Group;
  racket: ThreeTypes.Group;
  blob: ThreeTypes.Mesh;
  shown: { x: number; z: number; initialised: boolean };
  phase: number;
  speed: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function ease(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5 ? 2 * clamped * clamped : 1 - ((-2 * clamped + 2) ** 2) / 2;
}

function mixPose(a: Pose, b: Pose, t: number): Pose {
  return {
    yaw: lerp(a.yaw, b.yaw, t),
    lean: lerp(a.lean, b.lean, t),
    rx: lerp(a.rx, b.rx, t),
    rz: lerp(a.rz, b.rz, t),
    re: lerp(a.re, b.re, t),
    lx: lerp(a.lx, b.lx, t),
    lz: lerp(a.lz, b.lz, t),
    le: lerp(a.le, b.le, t),
    crouch: lerp(a.crouch, b.crouch, t),
    wrist: lerp(a.wrist, b.wrist, t),
  };
}

/** Pose for a swing: wind up, accelerate through contact, then settle back to ready. */
export function swingPose(kind: SwingKind | null, progress: number, amplitude = 1): Pose {
  if (!kind || progress <= 0 || progress >= 1) return READY;
  const [back, contact, follow] = SWINGS[kind];
  let pose: Pose;
  if (progress < CONTACT_PHASE * 0.72) pose = mixPose(READY, back, ease(progress / (CONTACT_PHASE * 0.72)));
  else if (progress < CONTACT_PHASE) pose = mixPose(back, contact, ease((progress - CONTACT_PHASE * 0.72) / (CONTACT_PHASE * 0.28)));
  else if (progress < 0.68) pose = mixPose(contact, follow, ease((progress - CONTACT_PHASE) / (0.68 - CONTACT_PHASE)));
  else pose = mixPose(follow, READY, ease((progress - 0.68) / 0.32));
  return amplitude === 1 ? pose : mixPose(READY, pose, amplitude);
}

export function createRacketScene(THREE: Three, canvas: HTMLCanvasElement, options: RacketSceneOptions): RacketSceneController {
  const { sport, mySide } = options;
  const court = RACKET_COURTS[sport];
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const maxDpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2);
  let dpr = Math.min(maxDpr, coarse ? 1.5 : 2);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = sport === 'tennis' ? 1.05 : 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const standard = (color: string, roughness = 0.8, metalness = 0) => track(new THREE.MeshStandardMaterial({ color, roughness, metalness }));

  const canvasTexture = (width: number, height: number, draw: (context: CanvasRenderingContext2D) => void, repeat?: [number, number]) => {
    const element = document.createElement('canvas');
    element.width = width;
    element.height = height;
    const context = element.getContext('2d');
    if (context) draw(context);
    const texture = track(new THREE.CanvasTexture(element));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (repeat) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeat[0], repeat[1]);
    }
    return texture;
  };

  const radial = canvasTexture(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
  const blobTexture = canvasTexture(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(0,0,0,0.65)');
    gradient.addColorStop(0.6, 'rgba(0,0,0,0.25)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });

  const firstStatic = scene.children.length;
  buildEnvironment();
  const sun = buildLights();
  const net = buildNet();
  scene.add(net);
  // Scenery never moves: compose its matrices once instead of on every render.
  scene.children.slice(firstStatic).forEach((root) =>
    root.traverse((object) => {
      object.matrixAutoUpdate = false;
      object.updateMatrix();
    }),
  );
  const athletes: [AthleteRig, AthleteRig] = [buildAthlete(options.shirts[0], 0), buildAthlete(options.shirts[1], 1)];
  const ball = buildBall();
  const trail = buildTrail();
  const reticle = buildReticle(options.accent, 1);
  const landing = buildReticle('#ffffff', 0.7);
  const timingRing = buildTimingRing();
  const effects = buildEffects();
  const crowd = buildCrowd();

  const cameraState = { x: 0, lookX: 0, kick: 0, aspect: 1 };
  const shake = createShake();
  const quality = { ema: 16, checkAt: 0, shadows: true };

  // Compile every shader (including hidden hit/bounce effects) in parallel before the first
  // frame, so the first rally doesn't hitch. Rendering waits briefly, never indefinitely.
  let shadersReady = typeof renderer.compileAsync !== 'function';
  const warmupDeadline = performance.now() + 1500;
  if (!shadersReady) {
    renderer
      .compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => {
        shadersReady = true;
      });
  }
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -court.surfaceY);
  const hitPoint = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  let celebrateUntil = 0;
  let clock = 0;

  // ---------------------------------------------------------------- environment
  function buildEnvironment() {
    if (sport === 'tennis') {
      scene.background = new THREE.Color('#8fc3ea');
      scene.fog = new THREE.Fog('#a9d0ee', 60, 160);
      const sky = new THREE.Mesh(
        track(new THREE.SphereGeometry(180, 32, 16)),
        track(new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          uniforms: { top: { value: new THREE.Color('#3d82cf') }, bottom: { value: new THREE.Color('#d9ecf7') } },
          vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.6, h)), 1.0); }',
        })),
      );
      scene.add(sky);
    } else {
      const tone = sport === 'badminton' ? '#0f1b22' : '#0b0f1e';
      scene.background = new THREE.Color(tone);
      scene.fog = new THREE.Fog(tone, 22, 70);
    }

    const floorColor = sport === 'tennis' ? '#2d6a4a' : sport === 'badminton' ? '#a8733f' : '#7a2430';
    const floorMaterial = sport === 'badminton'
      ? new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.45, metalness: 0.05 })
      : standard(floorColor, 0.85);
    track(floorMaterial);
    const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(220, 220)), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    // Kept well below the court/mat planes so distant, grazing camera angles cannot z-fight them.
    floor.position.y = -0.04;
    floor.receiveShadow = true;
    scene.add(floor);

    if (sport === 'table-tennis') buildTable();
    else buildCourtSurface();
    buildHoardings();
    buildStands();
  }

  function woodTexture() {
    const texture = canvasTexture(512, 512, (context) => {
      context.fillStyle = '#b07a44';
      context.fillRect(0, 0, 512, 512);
      for (let plank = 0; plank < 16; plank += 1) {
        const shade = 0.85 + ((plank * 37) % 11) / 40;
        context.fillStyle = `rgba(${Math.round(150 * shade)},${Math.round(98 * shade)},${Math.round(52 * shade)},1)`;
        context.fillRect(plank * 32, 0, 31, 512);
        context.fillStyle = 'rgba(60,35,15,0.35)';
        context.fillRect(plank * 32 + 31, 0, 1, 512);
        context.fillRect(plank * 32, ((plank * 97) % 512), 32, 1);
        for (let grain = 0; grain < 10; grain += 1) {
          context.fillStyle = 'rgba(90,55,25,0.12)';
          context.fillRect(plank * 32 + ((grain * 7) % 30), 0, 1, 512);
        }
      }
    }, [30, 30]);
    return texture;
  }

  function buildCourtSurface() {
    const tennis = sport === 'tennis';
    const doublesHalf = tennis ? 5.485 : 3.05;
    const padX = tennis ? 3.7 : 0.6;
    const padZ = tennis ? 6.4 : 0.6;
    const areaW = (doublesHalf + padX) * 2;
    const areaL = (court.halfLength + padZ) * 2;
    const ppm = tennis ? 48 : 96;
    const width = Math.round(areaW * ppm);
    const height = Math.round(areaL * ppm);
    const texture = canvasTexture(width, height, (context) => {
      const toX = (x: number) => (x + areaW / 2) * ppm;
      const toY = (z: number) => (z + areaL / 2) * ppm;
      context.fillStyle = tennis ? '#2f7752' : '#a8733f';
      context.fillRect(0, 0, width, height);
      context.fillStyle = tennis ? '#2b5ea8' : '#1e7456';
      context.fillRect(toX(-doublesHalf), toY(-court.halfLength), doublesHalf * 2 * ppm, court.halfLength * 2 * ppm);
      if (tennis) {
        const noise = context.getImageData(0, 0, width, height);
        for (let index = 0; index < noise.data.length; index += 4) {
          const grain = (Math.random() - 0.5) * 10;
          noise.data[index] += grain;
          noise.data[index + 1] += grain;
          noise.data[index + 2] += grain;
        }
        context.putImageData(noise, 0, 0);
      }
      context.fillStyle = '#f4f7f2';
      const line = (tennis ? 0.05 : 0.04) * ppm;
      const hLine = (z: number, x0: number, x1: number) => context.fillRect(toX(x0), toY(z) - line / 2, (x1 - x0) * ppm, line);
      const vLine = (x: number, z0: number, z1: number) => context.fillRect(toX(x) - line / 2, toY(z0), line, (z1 - z0) * ppm);
      for (const sign of [-1, 1]) {
        hLine(sign * court.halfLength, -doublesHalf, doublesHalf);
        vLine(sign * doublesHalf, -court.halfLength, court.halfLength);
        vLine(sign * court.halfWidth, -court.halfLength, court.halfLength);
        if (tennis) {
          hLine(sign * 6.4, -court.halfWidth, court.halfWidth);
          context.fillRect(toX(0) - line / 2, toY(sign * court.halfLength) - (sign > 0 ? 0.2 * ppm : 0), line, 0.2 * ppm);
        } else {
          hLine(sign * court.serviceDepth[0], -doublesHalf, doublesHalf);
          hLine(sign * (court.halfLength - 0.76), -doublesHalf, doublesHalf);
          const near = Math.min(sign * court.serviceDepth[0], sign * court.halfLength);
          const far = Math.max(sign * court.serviceDepth[0], sign * court.halfLength);
          vLine(0, near, far);
        }
      }
      if (tennis) vLine(0, -6.4, 6.4);
      context.fillStyle = 'rgba(255,255,255,0.22)';
      context.font = `bold ${Math.round(1.1 * ppm)}px system-ui, sans-serif`;
      context.textAlign = 'center';
      if (tennis) {
        for (const sign of [-1, 1]) {
          context.save();
          context.translate(toX(0), toY(sign * (court.halfLength + 3.2)));
          if (sign < 0) context.rotate(Math.PI);
          context.fillText('GAMEVERSE', 0, 0);
          context.restore();
        }
      }
    });
    const surface = new THREE.Mesh(track(new THREE.PlaneGeometry(areaW, areaL)), track(new THREE.MeshStandardMaterial({ map: texture, roughness: tennis ? 0.78 : 0.55 })));
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = 0.002;
    surface.receiveShadow = true;
    scene.add(surface);
  }

  function buildTable() {
    const w = court.halfWidth * 2;
    const l = court.halfLength * 2;
    const topTexture = canvasTexture(512, 920, (context) => {
      context.fillStyle = '#1d4f9a';
      context.fillRect(0, 0, 512, 920);
      context.fillStyle = '#f6f8fb';
      const edge = (0.02 / w) * 512;
      context.fillRect(0, 0, edge, 920);
      context.fillRect(512 - edge, 0, edge, 920);
      context.fillRect(0, 0, 512, edge * 1.1);
      context.fillRect(0, 920 - edge * 1.1, 512, edge * 1.1);
      context.fillRect(256 - 1.5, 0, 3, 920);
    });
    const top = new THREE.Mesh(
      track(new THREE.BoxGeometry(w, 0.03, l)),
      [
        standard('#163d78', 0.5), standard('#163d78', 0.5),
        track(new THREE.MeshStandardMaterial({ map: topTexture, roughness: 0.42, metalness: 0.02 })),
        standard('#163d78', 0.5), standard('#163d78', 0.5), standard('#163d78', 0.5),
      ],
    );
    top.position.y = court.surfaceY - 0.015;
    top.castShadow = true;
    top.receiveShadow = true;
    scene.add(top);
    const legMaterial = standard('#20242c', 0.45, 0.6);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, court.surfaceY - 0.03, 0.06)), legMaterial);
        leg.position.set(sx * (court.halfWidth - 0.12), (court.surfaceY - 0.03) / 2, sz * (court.halfLength - 0.25));
        leg.castShadow = true;
        scene.add(leg);
      }
      const frame = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.05, l - 0.6)), legMaterial);
      frame.position.set(sx * (court.halfWidth - 0.12), court.surfaceY - 0.08, 0);
      scene.add(frame);
    }
    const mat = new THREE.Mesh(track(new THREE.PlaneGeometry(8, 14)), standard('#a0323c', 0.9));
    mat.rotation.x = -Math.PI / 2;
    mat.position.y = 0.003;
    mat.receiveShadow = true;
    scene.add(mat);
  }

  /** One label per 512×96 tile, shrunk to fit with padding so repeats never clip letters. */
  function hoardingTexture(label: string, background: string, color: string) {
    return canvasTexture(512, 96, (context) => {
      context.fillStyle = background;
      context.fillRect(0, 0, 512, 96);
      context.fillStyle = color;
      let size = 56;
      context.font = `bold ${size}px system-ui, sans-serif`;
      const width = context.measureText(label).width;
      if (width > 440) {
        size = Math.floor((size * 440) / width);
        context.font = `bold ${size}px system-ui, sans-serif`;
      }
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, 256, 50);
    });
  }

  function buildHoardings() {
    const spec = sport === 'tennis'
      ? { x: 9.6, z: court.halfLength + 6.6, h: 1.1, bg: '#1d4d34', fg: '#d8f34a', label: 'GAMEVERSE OPEN' }
      : sport === 'badminton'
        ? { x: 5.2, z: court.halfLength + 2.6, h: 0.8, bg: '#123b2e', fg: '#f6f1e3', label: 'GAMEVERSE SMASH' }
        : { x: 3.2, z: 4.8, h: 0.75, bg: '#10254a', fg: '#ff7a45', label: 'GAMEVERSE TT' };
    const base = hoardingTexture(spec.label, spec.bg, spec.fg);
    const tileWidth = spec.h * (512 / 96);
    const add = (width: number, x: number, z: number, rotation: number) => {
      const texture = track(base.clone());
      texture.wrapS = THREE.RepeatWrapping;
      texture.repeat.set(Math.max(1, Math.round(width / tileWidth)), 1);
      texture.needsUpdate = true;
      const material = track(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6, emissive: new THREE.Color('#ffffff'), emissiveMap: texture, emissiveIntensity: 0.25 }));
      const board = new THREE.Mesh(track(new THREE.BoxGeometry(width, spec.h, 0.12)), material);
      board.position.set(x, spec.h / 2, z);
      board.rotation.y = rotation;
      board.receiveShadow = true;
      scene.add(board);
    };
    add(spec.x * 2, 0, spec.z, Math.PI);
    add(spec.x * 2, 0, -spec.z, 0);
    add(spec.z * 2, spec.x, 0, -Math.PI / 2);
    add(spec.z * 2, -spec.x, 0, Math.PI / 2);
  }

  function buildStands() {
    const spec = sport === 'tennis'
      ? { x: 11, z: court.halfLength + 8, rows: 9, rise: 0.7, depth: 0.95, color: '#2f3b4a' }
      : sport === 'badminton'
        ? { x: 6.6, z: court.halfLength + 4.2, rows: 6, rise: 0.55, depth: 0.85, color: '#263240' }
        : { x: 4.6, z: 6.6, rows: 5, rise: 0.5, depth: 0.85, color: '#222a3c' };
    const stepMaterial = standard(spec.color, 0.9);
    const makeStand = (length: number, offset: number, axis: 'x' | 'z', sign: number) => {
      for (let row = 0; row < spec.rows; row += 1) {
        const geometry = track(new THREE.BoxGeometry(axis === 'x' ? spec.depth : length, spec.rise * (row + 1), axis === 'x' ? length : spec.depth));
        const step = new THREE.Mesh(geometry, stepMaterial);
        const distance = offset + row * spec.depth;
        const y = (spec.rise * (row + 1)) / 2;
        if (axis === 'x') step.position.set(sign * distance, y, 0);
        else step.position.set(0, y, sign * distance);
        scene.add(step);
      }
    };
    makeStand(spec.z * 2, spec.x, 'x', 1);
    makeStand(spec.z * 2, spec.x, 'x', -1);
    makeStand(spec.x * 2 + spec.rows * spec.depth * 2, spec.z, 'z', 1);
    makeStand(spec.x * 2 + spec.rows * spec.depth * 2, spec.z, 'z', -1);
    if (sport !== 'tennis') {
      const roofLights = new THREE.Group();
      const panel = track(new THREE.MeshBasicMaterial({ color: '#fdf6e2' }));
      for (let index = -2; index <= 2; index += 1) {
        for (const sx of [-1, 1]) {
          const light = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.08, 0.5)), panel);
          light.position.set(sx * (sport === 'badminton' ? 3.6 : 2.2), sport === 'badminton' ? 11 : 7, index * (sport === 'badminton' ? 4 : 2.4));
          roofLights.add(light);
        }
      }
      scene.add(roofLights);
    } else {
      const mastMaterial = standard('#c9d1da', 0.4, 0.6);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.25, 24, 8)), mastMaterial);
          mast.position.set(sx * 20, 12, sz * 26);
          scene.add(mast);
          const head = new THREE.Mesh(track(new THREE.BoxGeometry(3, 1.6, 0.4)), track(new THREE.MeshBasicMaterial({ color: '#fffbe8' })));
          head.position.set(sx * 20, 24, sz * 26);
          head.lookAt(0, 0, 0);
          scene.add(head);
        }
      }
    }
    return spec;
  }

  function buildCrowd() {
    const spec = sport === 'tennis'
      ? { x: 11, z: court.halfLength + 8, rows: 9, rise: 0.7, depth: 0.95, spacing: 0.75 }
      : sport === 'badminton'
        ? { x: 6.6, z: court.halfLength + 4.2, rows: 6, rise: 0.55, depth: 0.85, spacing: 0.7 }
        : { x: 4.6, z: 6.6, rows: 5, rise: 0.5, depth: 0.85, spacing: 0.7 };
    const seats: Array<[number, number, number]> = [];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let row = 0; row < spec.rows; row += 1) {
      const y = spec.rise * (row + 1) + 0.35;
      const distanceX = spec.x + row * spec.depth;
      const distanceZ = spec.z + row * spec.depth;
      for (let z = -spec.z + 0.6; z < spec.z - 0.4; z += spec.spacing) {
        for (const sx of [-1, 1]) if (random() < 0.86) seats.push([sx * distanceX, y, z + (random() - 0.5) * 0.15]);
      }
      for (let x = -distanceX; x < distanceX; x += spec.spacing) {
        for (const sz of [-1, 1]) if (random() < 0.86) seats.push([x, y, sz * distanceZ]);
      }
    }
    const geometry = track(new THREE.CapsuleGeometry(0.2, 0.32, 3, 6));
    const material = standard('#ffffff', 0.9);
    const mesh = new THREE.InstancedMesh(geometry, material, seats.length);
    const palette = ['#e94f37', '#f6c445', '#3c91e6', '#f4f1de', '#59c9a5', '#9b5de5', '#ff8fab', '#2b2d42', '#f7b267', '#ffffff'];
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    seats.forEach((seat, index) => {
      matrix.makeTranslation(seat[0], seat[1], seat[2]);
      mesh.setMatrixAt(index, matrix);
      color.set(palette[Math.floor(random() * palette.length)]);
      mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
    return { mesh, seats, phases: seats.map(() => random() * Math.PI * 2) };
  }

  function buildLights() {
    const hemi = new THREE.HemisphereLight(sport === 'tennis' ? '#dcefff' : '#fff2dc', sport === 'tennis' ? '#3d6b4a' : '#2a2320', sport === 'tennis' ? 1.5 : 1.25);
    scene.add(hemi);
    const light = new THREE.DirectionalLight(sport === 'tennis' ? '#fff1d6' : '#ffffff', sport === 'tennis' ? 2.6 : 2.2);
    light.position.set(sport === 'tennis' ? 14 : 3, sport === 'tennis' ? 26 : 12, sport === 'tennis' ? 9 : 2);
    light.castShadow = true;
    const spanX = court.halfWidth + (sport === 'tennis' ? 5 : 2);
    const spanZ = court.halfLength + (sport === 'tennis' ? 7 : 3);
    light.shadow.camera.left = -spanX;
    light.shadow.camera.right = spanX;
    light.shadow.camera.top = spanZ;
    light.shadow.camera.bottom = -spanZ;
    light.shadow.camera.near = 1;
    light.shadow.camera.far = 80;
    light.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.02;
    scene.add(light);
    if (sport !== 'tennis') {
      const spot = new THREE.SpotLight('#fff6e6', sport === 'badminton' ? 120 : 45, 30, 0.75, 0.5, 1.6);
      spot.position.set(0, sport === 'badminton' ? 10 : 6, 0);
      spot.target.position.set(0, 0, 0);
      scene.add(spot, spot.target);
    }
    return light;
  }

  function buildNet() {
    const group = new THREE.Group();
    const half = court.netHalfWidth;
    const bottom = sport === 'badminton' ? court.netHeight - 0.76 : sport === 'table-tennis' ? court.surfaceY : 0.02;
    const topAt = (x: number) => {
      const t = Math.abs(x) / half;
      return court.surfaceY + lerp(court.netHeight, court.netPostHeight, t * t);
    };
    const meshTexture = canvasTexture(64, 64, (context) => {
      context.clearRect(0, 0, 64, 64);
      context.strokeStyle = sport === 'badminton' ? 'rgba(120,60,20,0.9)' : 'rgba(20,20,22,0.95)';
      context.lineWidth = 5;
      context.strokeRect(0, 0, 64, 64);
    }, [half * 2 / (sport === 'table-tennis' ? 0.012 : 0.045), 20]);
    const columns = 32;
    const geometry = track(new THREE.PlaneGeometry(half * 2, 1, columns, 1));
    const positions = geometry.attributes.position as ThreeTypes.BufferAttribute;
    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const isTop = positions.getY(index) > 0;
      positions.setY(index, isTop ? topAt(x) : bottom);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    const netMaterial = track(new THREE.MeshStandardMaterial({ map: meshTexture, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.9 }));
    group.add(new THREE.Mesh(geometry, netMaterial));
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, index) => {
      const x = -half + (index / 8) * half * 2;
      return new THREE.Vector3(x, topAt(x), 0);
    }));
    const tape = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 32, sport === 'table-tennis' ? 0.006 : 0.028, 6, false)), standard('#f7f7f2', 0.5));
    tape.castShadow = true;
    group.add(tape);
    const postMaterial = standard(sport === 'badminton' ? '#1f4d3a' : '#2a2f36', 0.4, 0.5);
    for (const sx of [-1, 1]) {
      const height = topAt(half) + (sport === 'table-tennis' ? 0.01 : 0.03);
      const radius = sport === 'table-tennis' ? 0.012 : 0.045;
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(radius, radius, height - (sport === 'table-tennis' ? court.surfaceY - 0.02 : 0), 12)), postMaterial);
      post.position.set(sx * (half + radius), sport === 'table-tennis' ? (court.surfaceY - 0.02 + height) / 2 : height / 2, 0);
      post.castShadow = true;
      group.add(post);
    }
    return group;
  }

  // ---------------------------------------------------------------- athletes
  function buildRacket(): ThreeTypes.Group {
    const group = new THREE.Group();
    if (sport === 'table-tennis') {
      const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.1, 0.024)), standard('#c89b63', 0.6));
      handle.position.y = 0.05;
      const blade = new THREE.Mesh(track(new THREE.CylinderGeometry(0.078, 0.078, 0.012, 24)), [standard('#c89b63', 0.6), standard('#d4262f', 0.55), standard('#1c1c1e', 0.55)]);
      blade.rotation.x = Math.PI / 2;
      blade.scale.set(1, 1, 1.08);
      blade.position.y = 0.17;
      group.add(handle, blade);
      return group;
    }
    const badminton = sport === 'badminton';
    const frameMaterial = standard(badminton ? '#f0f0f0' : '#1b1e24', 0.35, 0.4);
    const accentMaterial = standard(options.accent, 0.4, 0.2);
    const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.018, badminton ? 0.2 : 0.2, 8)), standard('#f2f2f2', 0.8));
    handle.position.y = 0.1;
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(badminton ? 0.004 : 0.012, badminton ? 0.005 : 0.014, badminton ? 0.26 : 0.1, 6)), frameMaterial);
    shaft.position.y = badminton ? 0.33 : 0.25;
    const headLength = badminton ? 0.125 : 0.16;
    const headWidth = badminton ? 0.1 : 0.13;
    const headY = badminton ? 0.46 + headLength : 0.3 + headLength;
    const frame = new THREE.Mesh(track(new THREE.TorusGeometry(1, badminton ? 0.03 : 0.07, 6, 28)), accentMaterial);
    frame.scale.set(headWidth, headLength, headWidth);
    frame.position.y = headY;
    const strings = new THREE.Mesh(
      track(new THREE.CircleGeometry(1, 24)),
      track(new THREE.MeshStandardMaterial({
        map: canvasTexture(64, 64, (context) => {
          context.clearRect(0, 0, 64, 64);
          context.strokeStyle = 'rgba(240,240,240,0.9)';
          context.lineWidth = 2;
          for (let index = 0; index <= 64; index += 8) {
            context.beginPath(); context.moveTo(index, 0); context.lineTo(index, 64); context.stroke();
            context.beginPath(); context.moveTo(0, index); context.lineTo(64, index); context.stroke();
          }
        }, [3, 3]),
        transparent: true,
        alphaTest: 0.2,
        side: THREE.DoubleSide,
      })),
    );
    strings.scale.set(headWidth, headLength, 1);
    strings.position.y = headY;
    group.add(handle, shaft, frame, strings);
    return group;
  }

  function buildAthlete(shirt: string, index: number): AthleteRig {
    const skins = ['#e0ac7e', '#8d5a3c'];
    const hairs = ['#2b1d14', '#121212'];
    const skin = standard(skins[index], 0.65);
    const cloth = standard(shirt, 0.75);
    const shorts = standard(index === 0 ? '#1b2333' : '#f2f2f2', 0.8);
    const sock = standard('#f4f4f4', 0.8);
    const shoe = standard(index === 0 ? '#f5f5f5' : '#20242c', 0.5);
    const hair = standard(hairs[index], 0.9);
    const band = standard(options.accent, 0.6);
    const mesh = (geometry: ThreeTypes.BufferGeometry, material: ThreeTypes.Material, parent: ThreeTypes.Object3D, y = 0, x = 0, z = 0) => {
      const result = new THREE.Mesh(track(geometry), material);
      result.position.set(x, y, z);
      result.castShadow = true;
      parent.add(result);
      return result;
    };
    const root = new THREE.Group();
    const pelvis = new THREE.Group();
    pelvis.position.y = 0.95;
    root.add(pelvis);
    mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.24, 14), shorts, pelvis, -0.04);
    const spine = new THREE.Group();
    spine.position.y = 0.06;
    pelvis.add(spine);
    const torso = mesh(new THREE.CapsuleGeometry(0.15, 0.3, 4, 12), cloth, spine, 0.27);
    torso.scale.set(1.12, 1, 0.78);
    mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 8), skin, spine, 0.55);
    const head = new THREE.Group();
    head.position.y = 0.68;
    spine.add(head);
    mesh(new THREE.SphereGeometry(0.105, 18, 14), skin, head);
    const hairCap = mesh(new THREE.SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, head, 0.01, 0, -0.008);
    hairCap.scale.set(1, 1, 1.05);
    const headband = mesh(new THREE.TorusGeometry(0.106, 0.014, 6, 20), band, head, 0.045);
    headband.rotation.x = Math.PI / 2;
    const arm = (sign: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(-sign * 0.2, 0.46, 0);
      spine.add(shoulder);
      mesh(new THREE.SphereGeometry(0.06, 10, 8), cloth, shoulder);
      mesh(new THREE.CapsuleGeometry(0.045, 0.2, 3, 8), skin, shoulder, -0.15);
      const elbow = new THREE.Group();
      elbow.position.y = -0.29;
      shoulder.add(elbow);
      mesh(new THREE.CapsuleGeometry(0.04, 0.18, 3, 8), skin, elbow, -0.13);
      mesh(new THREE.SphereGeometry(0.045, 8, 6), skin, elbow, -0.27);
      return { shoulder, elbow };
    };
    const right = arm(1);
    const left = arm(-1);
    const racket = buildRacket();
    racket.position.y = -0.28;
    racket.rotation.x = Math.PI - 0.5;
    right.elbow.add(racket);
    racket.traverse((child) => { child.castShadow = true; });
    const leg = (sign: number) => {
      const hip = new THREE.Group();
      hip.position.set(-sign * 0.085, -0.06, 0);
      pelvis.add(hip);
      mesh(new THREE.CapsuleGeometry(0.068, 0.28, 3, 8), skin, hip, -0.2);
      const knee = new THREE.Group();
      knee.position.y = -0.43;
      hip.add(knee);
      mesh(new THREE.CapsuleGeometry(0.055, 0.26, 3, 8), skin, knee, -0.18);
      mesh(new THREE.CylinderGeometry(0.05, 0.048, 0.12, 8), sock, knee, -0.33);
      mesh(new THREE.BoxGeometry(0.1, 0.08, 0.26), shoe, knee, -0.42, 0, 0.05);
      return { hip, knee };
    };
    const rightLeg = leg(1);
    const leftLeg = leg(-1);
    const blob = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), track(new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false })));
    blob.rotation.x = -Math.PI / 2;
    blob.scale.set(0.9, 0.9, 1);
    blob.renderOrder = 2;
    scene.add(blob);
    scene.add(root);
    return {
      root, pelvis, spine,
      rShoulder: right.shoulder, rElbow: right.elbow, lShoulder: left.shoulder, lElbow: left.elbow,
      rHip: rightLeg.hip, rKnee: rightLeg.knee, lHip: leftLeg.hip, lKnee: leftLeg.knee,
      racket, blob,
      shown: { x: 0, z: 0, initialised: false }, phase: index * Math.PI, speed: 0,
    };
  }

  function animateAthlete(rig: AthleteRig, target: SceneAthlete, dt: number, time: number) {
    const shown = rig.shown;
    if (!shown.initialised) {
      shown.x = target.x;
      shown.z = target.z;
      shown.initialised = true;
    }
    const dx = target.x - shown.x;
    const dz = target.z - shown.z;
    const distance = Math.hypot(dx, dz);
    const maxStep = (sport === 'table-tennis' ? 4 : 9) * dt;
    const follow = Math.min(1, 1 - Math.exp(-14 * dt));
    let step = distance * follow;
    if (step > maxStep) step = maxStep;
    if (distance > 6) step = distance;
    if (distance > 1e-5) {
      shown.x += (dx / distance) * step;
      shown.z += (dz / distance) * step;
    }
    const instant = dt > 0 ? step / dt : 0;
    rig.speed += (instant - rig.speed) * Math.min(1, dt * 10);
    rig.root.position.set(shown.x, 0, shown.z);
    rig.root.rotation.y = target.side === 1 ? Math.PI : 0;
    rig.blob.position.set(shown.x, 0.006, shown.z);

    const amplitude = sport === 'table-tennis' ? 0.72 : 1;
    const pose = swingPose(target.swing, target.swingProgress, amplitude);
    const stride = sport === 'table-tennis' ? 0.9 : 1.5;
    rig.phase += (rig.speed / stride) * Math.PI * 2 * dt;
    const run = Math.min(1, rig.speed / 3.2);
    const bounce = Math.sin(time * 9 + rig.phase * 0.1) * 0.012 * (1 - run);
    const crouch = pose.crouch * (1 - run * 0.4);
    rig.pelvis.position.y = 0.95 - crouch * 0.13 + bounce + Math.abs(Math.sin(rig.phase)) * 0.04 * run;
    rig.spine.rotation.set(pose.lean + run * 0.12, pose.yaw, 0);
    rig.rShoulder.rotation.set(pose.rx + Math.sin(rig.phase) * 0.35 * run * (target.swing ? 0 : 1), 0, pose.rz);
    rig.rElbow.rotation.set(pose.re, 0, 0);
    rig.lShoulder.rotation.set(pose.lx - Math.sin(rig.phase) * 0.45 * run, 0, pose.lz);
    rig.lElbow.rotation.set(pose.le, 0, 0);
    rig.racket.rotation.x = Math.PI - pose.wrist;
    const swingA = Math.sin(rig.phase) * 0.75 * run;
    const swingB = -swingA;
    rig.rHip.rotation.x = -crouch * 0.55 + swingA;
    rig.lHip.rotation.x = -crouch * 0.55 + swingB;
    rig.rKnee.rotation.x = crouch * 0.95 + Math.max(0, -Math.sin(rig.phase)) * 1.1 * run;
    rig.lKnee.rotation.x = crouch * 0.95 + Math.max(0, Math.sin(rig.phase)) * 1.1 * run;
    rig.rHip.rotation.z = 0.08;
    rig.lHip.rotation.z = -0.08;
  }

  // ---------------------------------------------------------------- ball & markers
  function buildBall() {
    const group = new THREE.Group();
    const scale = BALL_SCALE[sport];
    if (sport === 'badminton') {
      const cork = new THREE.Mesh(track(new THREE.SphereGeometry(0.013, 12, 10)), standard('#f7f3ea', 0.6));
      cork.position.z = 0.012;
      const skirt = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.033, 0.013, 0.06, 16, 1, true)),
        track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })),
      );
      skirt.rotation.x = Math.PI / 2;
      skirt.position.z = -0.028;
      const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.0135, 0.003, 4, 14)), standard(options.accent, 0.5));
      group.add(cork, skirt, band);
    } else {
      const color = sport === 'tennis' ? '#d7f24a' : '#ff8a3d';
      const material = track(new THREE.MeshStandardMaterial({ color, roughness: sport === 'tennis' ? 0.9 : 0.35, emissive: new THREE.Color(color), emissiveIntensity: 0.18 }));
      group.add(new THREE.Mesh(track(new THREE.SphereGeometry(court.ballRadius, 16, 12)), material));
    }
    group.scale.setScalar(scale);
    group.traverse((child) => { child.castShadow = false; });
    const glow = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: radial, color: sport === 'table-tennis' ? '#ffb27a' : '#f4ffb0', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })));
    glow.scale.setScalar(court.ballRadius * scale * 6);
    const shadow = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), track(new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false })));
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 3;
    scene.add(group, glow, shadow);
    return { group, glow, shadow, scale };
  }

  function buildTrail() {
    const count = 20;
    const geometry = track(new THREE.BufferGeometry());
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = track(new THREE.PointsMaterial({
      size: court.ballRadius * BALL_SCALE[sport] * 2.4,
      map: radial,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }));
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    scene.add(points);
    const base = new THREE.Color(sport === 'tennis' ? '#e8ff7a' : sport === 'badminton' ? '#ffffff' : '#ffb07a');
    return { points, positions, colors, count, history: [] as Vec3[], base };
  }

  function buildReticle(color: string, opacity: number) {
    const group = new THREE.Group();
    const material = track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    const ring = new THREE.Mesh(track(new THREE.RingGeometry(0.34, 0.42, 40)), material);
    const dot = new THREE.Mesh(track(new THREE.CircleGeometry(0.08, 20)), material);
    const cross = new THREE.Mesh(track(new THREE.RingGeometry(0.55, 0.58, 40)), material);
    group.add(ring, dot, cross);
    group.rotation.x = -Math.PI / 2;
    group.scale.setScalar(RETICLE_SCALE[sport]);
    group.renderOrder = 10;
    group.traverse((child) => { child.renderOrder = 10; });
    group.visible = false;
    scene.add(group);
    return { group, material, ring };
  }

  function buildTimingRing() {
    const outerMaterial = track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
    const innerMaterial = track(new THREE.MeshBasicMaterial({ color: options.accent, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false }));
    const radius = court.ballRadius * BALL_SCALE[sport] * 2.2;
    const shrinking = new THREE.Mesh(track(new THREE.RingGeometry(radius * 0.9, radius, 40)), outerMaterial);
    const target = new THREE.Mesh(track(new THREE.RingGeometry(radius * 0.85, radius, 40)), innerMaterial);
    shrinking.renderOrder = 11;
    target.renderOrder = 11;
    const group = new THREE.Group();
    group.add(target, shrinking);
    group.visible = false;
    scene.add(group);
    return { group, shrinking, outerMaterial, innerMaterial };
  }

  function buildEffects() {
    const rings = Array.from({ length: 6 }, () => {
      const material = track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      const mesh = new THREE.Mesh(track(new THREE.RingGeometry(0.6, 1, 32)), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, material, start: -1, size: 0.3 };
    });
    const flashes = Array.from({ length: 4 }, () => {
      const material = track(new THREE.SpriteMaterial({ map: radial, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      scene.add(sprite);
      return { sprite, material, start: -1, size: 0.5 };
    });
    return { rings, flashes, ringIndex: 0, flashIndex: 0 };
  }

  // ---------------------------------------------------------------- per-frame
  function updateCamera(frame: SceneFrame, dt: number) {
    const config = CAMERA[sport];
    const me = frame.players.find((player) => player.side === mySide) ?? frame.players[0];
    const portrait = cameraState.aspect < 1;
    const stretch = portrait ? 1 + (1 - cameraState.aspect) * 0.55 : 1;
    const targetX = me.x * 0.45 + frame.focusX * 0.12;
    const damping = 1 - Math.exp(-3.2 * dt);
    cameraState.x += (targetX - cameraState.x) * damping;
    cameraState.lookX += (frame.focusX * 0.25 - cameraState.lookX) * damping;
    const baseZ = mySide * (court.halfLength + config.back * stretch);
    const height = court.surfaceY + config.height * (portrait ? 1 + (1 - cameraState.aspect) * 0.7 : 1);
    const offset = stepShake(shake, dt);
    const reach = options.reducedMotion ? 0 : sport === 'table-tennis' ? 0.008 : 0.03;
    cameraState.kick = Math.max(0, cameraState.kick - dt * 6);
    camera.position.set(cameraState.x + offset.x * reach, height + offset.y * reach * 0.7, baseZ);
    camera.lookAt(cameraState.lookX, court.surfaceY + config.lookY, -mySide * config.lookZ);
    if (reach > 0 && offset.roll !== 0) camera.rotateZ(offset.roll * (sport === 'table-tennis' ? 0.004 : 0.012));
    const hfov = (config.hfov * Math.PI) / 180;
    const vfov = (2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.3, cameraState.aspect)) * 180) / Math.PI;
    camera.fov = Math.min(78, Math.max(config.minFov, vfov)) - (options.reducedMotion ? 0 : cameraState.kick * 2.5);
    camera.updateProjectionMatrix();
  }

  function updateBall(frame: SceneFrame) {
    const { position, velocity, visible } = frame.ball;
    ball.group.visible = visible;
    ball.glow.visible = visible;
    ball.shadow.visible = visible;
    if (!visible) {
      trail.history.length = 0;
      return;
    }
    ball.group.position.set(position[0], position[1], position[2]);
    ball.glow.position.copy(ball.group.position);
    const speed = Math.hypot(velocity[0], velocity[1], velocity[2]);
    if (sport === 'badminton' && speed > 0.2) {
      ball.group.lookAt(position[0] + velocity[0], position[1] + velocity[1], position[2] + velocity[2]);
    } else if (speed > 0.2) {
      ball.group.rotation.x += speed * 0.02;
      ball.group.rotation.y += speed * 0.013;
    }
    const floor = surfaceUnder(sport, position[0], position[2]);
    const height = Math.max(0, position[1] - floor);
    const size = court.ballRadius * ball.scale * (3 + height * 0.6);
    ball.shadow.position.set(position[0], floor + 0.007, position[2]);
    ball.shadow.scale.set(size, size, 1);
    (ball.shadow.material as ThreeTypes.MeshBasicMaterial).opacity = Math.max(0.15, 0.9 - height * (sport === 'table-tennis' ? 1.4 : 0.22));

    if (speed > 2.5 && !frame.ball.held) trail.history.unshift([position[0], position[1], position[2]]);
    else if (trail.history.length) trail.history.pop();
    if (trail.history.length > trail.count) trail.history.length = trail.count;
    for (let index = 0; index < trail.count; index += 1) {
      const point = trail.history[index];
      const fade = point ? (1 - index / trail.count) ** 1.6 * 0.8 : 0;
      trail.positions.set(point ?? [0, -50, 0], index * 3);
      trail.colors.set([trail.base.r * fade, trail.base.g * fade, trail.base.b * fade], index * 3);
    }
    (trail.points.geometry.attributes.position as ThreeTypes.BufferAttribute).needsUpdate = true;
    (trail.points.geometry.attributes.color as ThreeTypes.BufferAttribute).needsUpdate = true;
  }

  function updateMarkers(frame: SceneFrame, time: number) {
    const pulse = 1 + Math.sin(time * 6) * 0.06;
    reticle.group.visible = frame.aim.visible;
    if (frame.aim.visible) {
      reticle.group.position.set(frame.aim.x, surfaceUnder(sport, frame.aim.x, frame.aim.z) + 0.012, frame.aim.z);
      reticle.group.scale.setScalar(RETICLE_SCALE[sport] * pulse);
    }
    landing.group.visible = frame.landing.visible;
    if (frame.landing.visible) {
      landing.group.position.set(frame.landing.x, surfaceUnder(sport, frame.landing.x, frame.landing.z) + 0.011, frame.landing.z);
      landing.group.scale.setScalar(RETICLE_SCALE[sport] * 0.75 * (2 - pulse));
    }
    const timing = frame.timing;
    timingRing.group.visible = timing.visible;
    if (timing.visible) {
      timingRing.group.position.set(timing.position[0], timing.position[1], timing.position[2]);
      timingRing.group.quaternion.copy(camera.quaternion);
      const scale = 1 + Math.max(0, 1 - timing.progress) * 2.6;
      timingRing.shrinking.scale.setScalar(scale);
      timingRing.outerMaterial.color.set(timing.perfect ? '#7dff8a' : '#ffffff');
      timingRing.outerMaterial.opacity = 0.4 + 0.5 * Math.min(1, timing.progress);
    }
  }

  function updateEffects(time: number) {
    for (const ring of effects.rings) {
      if (ring.start < 0) continue;
      const age = (time - ring.start) / 0.45;
      if (age >= 1) {
        ring.mesh.visible = false;
        ring.start = -1;
        continue;
      }
      ring.mesh.visible = true;
      ring.mesh.scale.setScalar(ring.size * (0.3 + age * 1.4));
      ring.material.opacity = (1 - age) * 0.7;
    }
    for (const flash of effects.flashes) {
      if (flash.start < 0) continue;
      const age = (time - flash.start) / 0.2;
      if (age >= 1) {
        flash.sprite.visible = false;
        flash.start = -1;
        continue;
      }
      flash.sprite.visible = true;
      flash.sprite.scale.setScalar(flash.size * (0.5 + age));
      flash.material.opacity = 1 - age;
    }
  }

  function updateCrowd(time: number) {
    if (time > celebrateUntil + 0.3 || options.reducedMotion) return;
    const matrix = new THREE.Matrix4();
    const active = time < celebrateUntil;
    crowd.seats.forEach((seat, index) => {
      const hop = active ? Math.max(0, Math.sin(time * 11 + crowd.phases[index])) * 0.16 : 0;
      matrix.makeTranslation(seat[0], seat[1] + hop, seat[2]);
      crowd.mesh.setMatrixAt(index, matrix);
    });
    crowd.mesh.instanceMatrix.needsUpdate = true;
  }

  function adaptQuality(dt: number, time: number) {
    if (dt <= 0 || dt > 0.25) return;
    quality.ema += (dt * 1000 - quality.ema) * 0.05;
    if (time < quality.checkAt) return;
    quality.checkAt = time + 1.5;
    if (quality.ema > 24) {
      if (dpr > 0.75) {
        dpr = Math.max(0.75, dpr - 0.25);
        renderer.setPixelRatio(dpr);
      } else if (quality.shadows) {
        quality.shadows = false;
        sun.castShadow = false;
        renderer.shadowMap.enabled = false;
      }
    } else if (quality.ema < 14 && dpr < maxDpr) {
      dpr = Math.min(maxDpr, dpr + 0.25);
      renderer.setPixelRatio(dpr);
    }
  }

  return {
    render(frame, dt, time) {
      clock = time;
      animateAthlete(athletes[0], frame.players[0], dt, time);
      animateAthlete(athletes[1], frame.players[1], dt, time);
      updateBall(frame);
      updateCamera(frame, dt);
      updateMarkers(frame, time);
      updateEffects(time);
      updateCrowd(time);
      if (!shadersReady && performance.now() < warmupDeadline) return;
      shadersReady = true;
      renderer.render(scene, camera);
      adaptQuality(dt, time);
    },
    resize(width, height) {
      if (width <= 0 || height <= 0) return;
      cameraState.aspect = width / height;
      camera.aspect = cameraState.aspect;
      renderer.setSize(width, height, false);
      camera.updateProjectionMatrix();
    },
    pick(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.ray.intersectPlane(plane, hitPoint);
      return hit ? { x: hit.x, z: hit.z } : null;
    },
    effect(kind, at) {
      if (kind === 'bounce' || kind === 'net') {
        const ring = effects.rings[effects.ringIndex++ % effects.rings.length];
        ring.start = clock;
        ring.size = sport === 'table-tennis' ? 0.07 : sport === 'badminton' ? 0.22 : 0.35;
        ring.mesh.position.set(at[0], surfaceUnder(sport, at[0], at[2]) + 0.01, at[2]);
        ring.material.color.set(kind === 'net' ? '#ff6b6b' : '#ffffff');
        return;
      }
      if (kind === 'hit' || kind === 'perfect') {
        const flash = effects.flashes[effects.flashIndex++ % effects.flashes.length];
        flash.start = clock;
        flash.size = (sport === 'table-tennis' ? 0.12 : 0.45) * (kind === 'perfect' ? 1.8 : 1);
        flash.material.color.set(kind === 'perfect' ? '#ffe27a' : '#ffffff');
        flash.sprite.position.set(at[0], at[1], at[2]);
        addTrauma(shake, kind === 'perfect' ? SHAKE_TRAUMA.perfect : SHAKE_TRAUMA.hit);
        if (kind === 'perfect') cameraState.kick = 1;
        return;
      }
      celebrateUntil = clock + (kind === 'point-won' ? 1.6 : 1.0);
    },
    dispose() {
      scene.traverse((object) => {
        const mesh = object as ThreeTypes.Mesh;
        if (mesh.isMesh || (object as ThreeTypes.Points).isPoints || (object as ThreeTypes.Sprite).isSprite) {
          mesh.geometry?.dispose();
          const material = mesh.material;
          if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
          else material?.dispose();
        }
      });
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
    },
  };
}
