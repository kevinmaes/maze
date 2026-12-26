// Round 1: the layered view on its own. One file on purpose: it is a sketch.
//
// Order of the file: state, algorithm moves, sheet outlines, projection, drawing, sound, loop, controls.
// Cells are plain indices into the maze: column + row * n + level * n * n. Level 0 is the back layer.
// A Tween holds one animated number, and tweenValue() reads it at a given time.

import {
  advance,
  backtrack,
  findNeighbors,
  isBackAtStart,
  isDeadEnd,
  type RecursiveBacktrackerState,
  recursiveBacktracker,
} from '../maze/algorithms/recursiveBacktracker';
import { createMaze } from '../maze/grid';
import {
  clamp,
  css,
  easeInOut,
  easeOut,
  hex,
  lerp,
  MATERIALS,
  type Material,
  mix,
  type RGB,
  rngFrom,
} from '../shared';

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

// ---------- state ----------
type Status = 'ready' | 'playing' | 'paused' | 'done';
type View = 'tilt' | 'straight' | 'diamond';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
const state = {
  n: 4,
  speed: 5,
  status: 'ready' as Status,
  view: 'diamond' as View,
  mat: 'paper',
  sound: false,
  depthSound: 'octave' as 'octave' | 'timbre',
  seed: 11,
  peek: null as number | null,
  spread: false,
};
let generation: RecursiveBacktrackerState;
let algorithmEnv: { rng: () => number; now: number };
let route: number[] = [];
let visited = 0;
let touched = 0;
let phase = '';
interface Move {
  from: number;
  to: number;
  t0: number;
  dur: number;
  kind: 'cut' | 'back';
}
let move: Move | null = null;
interface Tween {
  from: number;
  to: number;
  t0: number;
  dur: number;
}
const tween = (v: number): Tween => ({ from: v, to: v, t0: 0, dur: 1 });
const tweenValue = (t: Tween, now: number, e = easeOut) =>
  now >= t.t0 + t.dur
    ? t.to
    : now <= t.t0
      ? t.from
      : lerp(t.from, t.to, e((now - t.t0) / t.dur));
const tweenTo = (t: Tween, to: number, now: number, dur: number, delay = 0) => {
  if (t.to === to) {
    return;
  }
  t.from = tweenValue(t, now);
  t.to = to;
  t.t0 = now + delay;
  t.dur = Math.max(1, dur);
};
let lifts: Tween[] = [];
let spreadTween = tween(0);
let focusTween = tween(0);
let landedAt = -1e9;
const VIEWS: Record<
  View,
  { yaw: number; pitch: number; roll: number; persp: number; follow: number }
> = {
  straight: { yaw: 0, pitch: 0, roll: 0, persp: 0.07, follow: 1 },
  tilt: { yaw: -0.36, pitch: 0.5, roll: 0, persp: 0, follow: 0 },
  // No yaw, so a cell keeps its screen column on every layer: column = note, up = octave.
  diamond: { yaw: 0, pitch: 0.62, roll: -Math.PI / 4, persp: 0, follow: 0 },
};
const viewTweens = {
  yaw: tween(0),
  pitch: tween(0),
  roll: tween(0),
  persp: tween(0),
  follow: tween(0),
};

const level = (i: number) => Math.floor(i / (state.n * state.n));
const row = (i: number) => Math.floor(i / state.n) % state.n;
const col = (i: number) => i % state.n;
const head = () => generation.stack.at(-1) ?? generation.maze.startIndex;
const viewLevel = () =>
  state.peek ?? (state.status === 'done' ? state.n - 1 : level(head()));

// ---------- engine: the app's own algorithm functions, one move per tick ----------
function reset(seed?: number) {
  state.seed = seed ?? Math.floor(Math.random() * 1e6);
  algorithmEnv = { rng: rngFrom(state.seed), now: 0 };
  generation = recursiveBacktracker.init(
    createMaze({ columns: state.n, rows: state.n, levels: state.n }),
    algorithmEnv
  );
  route = [];
  visited = 1;
  touched = 1;
  move = null;
  phase = 'Ready';
  state.peek = null;
  state.status = 'ready';
  lifts = Array.from({ length: state.n }, (_, k) => tween(k === 0 ? 0 : 1));
  setSpread(false, 0);
  focusTween = tween(0);
  paths.clear();
  sync();
  wake();
}
function tick(now: number, animate = true) {
  const from = head();
  const next = findNeighbors(generation);
  const cutting = !isDeadEnd(next);
  generation = cutting ? advance(next, algorithmEnv) : backtrack(next);
  if (cutting) {
    visited++;
    touched = Math.max(touched, level(head()) + 1);
    if (head() === generation.maze.endIndex) {
      route = [...generation.stack];
    }
  }
  if (isBackAtStart(generation)) {
    move = null;
    finish(now, animate);
    return;
  }
  const to = head();
  const dz = level(to) - level(from);
  phase =
    dz > 0
      ? 'Toward you'
      : dz < 0
        ? 'Away from you'
        : cutting
          ? 'Cutting'
          : 'Backing up';
  const dur = interval(cutting, dz !== 0);
  move =
    animate && !reduced.matches
      ? {
          from,
          to,
          t0: now,
          dur: Math.min(dur, 420),
          kind: cutting ? 'cut' : 'back',
        }
      : null;
  if (animate) {
    settleLifts(now, dz);
    play(to, dz);
  }
}
// Depth moves never go faster than 5.5 per second, so whole sheets don't flicker.
const interval = (cutting: boolean, depth: boolean) =>
  Math.max(1000 / state.speed / (cutting ? 1 : 2), depth ? 180 : 0);
function settleLifts(now: number, dz = 0) {
  const v = viewLevel();
  const dur = reduced.matches ? 140 : clamp(1100 / state.speed, 170, 440);
  lifts.forEach((l, k) => {
    const to = state.spread || k <= v ? 0 : 1;
    tweenTo(l, to, now, dur, Math.abs(k - v) * (dz ? 0 : 35));
  });
  tweenTo(focusTween, v, now, dur);
  if (dz > 0 && !reduced.matches) {
    landedAt = now + dur * 0.8;
  }
}
function finish(now: number, animate = true) {
  state.status = 'done';
  phase = 'Finished';
  state.peek = null;
  settleLifts(now);
  if (animate) {
    setSpread(true, 380);
    chord();
  } else {
    setSpread(true, 0);
  }
  sync();
}
function setSpread(on: boolean, delay = 0) {
  state.spread = on;
  const now = performance.now();
  if (reduced.matches || (delay === 0 && !generation)) {
    spreadTween = tween(on ? 1 : 0);
  } else {
    tweenTo(spreadTween, on ? 1 : 0, now, 900, delay);
  }
  if (lifts.length) {
    settleLifts(now);
  }
  wake();
}

// ---------- shapes: trace the carved area of one layer into rounded outlines ----------
const WALL_WIDTH = 0.2;
const LAYER_GAP = 0.5;
const CUT_DEPTH = 0.34;
const RIM = 0.16;
const HOLE_RADIUS = 0.19;
const paths = new Map<
  number,
  { key: string; pits: Path2D; board: Path2D; holes: Path2D; floor: Path2D }
>();
function layerPaths(k: number) {
  const { n } = state;
  const cells = generation.maze.cells;
  const off = k * n * n;
  let key = '';
  for (let i = 0; i < n * n; i++) {
    const c = cells[off + i];
    key += c.visited
      ? (c.walls.Right ? 0 : 1) +
        (c.walls.Bottom ? 0 : 2) +
        (c.walls.Down ? 0 : 4)
      : '.';
  }
  const hit = paths.get(k);
  if (hit?.key === key) {
    return hit;
  }
  // Lattice of wall and cell tiles: odd tiles are cells, even tiles are walls.
  const m = 2 * n + 1;
  const open = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= m || y >= m) {
      return false;
    }
    const cx = x & 1;
    const cy = y & 1;
    if (!cx && !cy) {
      return false;
    }
    const c =
      cells[off + ((y - (cy ? 1 : 2)) / 2) * n + (x - (cx ? 1 : 2)) / 2];
    if (cx && cy) {
      return c.visited;
    }
    if (cx) {
      return y > 0 && y < m - 1 && !c.walls.Bottom;
    }
    return x > 0 && x < m - 1 && !c.walls.Right;
  };
  const at = (i: number) =>
    (i >> 1) + (i & 1 ? WALL_WIDTH / 2 : -WALL_WIDTH / 2) - n / 2;
  const next = new Map<string, [number, number]>();
  for (let y = 0; y < m; y++) {
    for (let x = 0; x < m; x++) {
      if (open(x, y)) {
        if (!open(x, y - 1)) {
          next.set(`${x},${y}`, [x + 1, y]);
        }
        if (!open(x + 1, y)) {
          next.set(`${x + 1},${y}`, [x + 1, y + 1]);
        }
        if (!open(x, y + 1)) {
          next.set(`${x + 1},${y + 1}`, [x, y + 1]);
        }
        if (!open(x - 1, y)) {
          next.set(`${x},${y + 1}`, [x, y]);
        }
      }
    }
  }
  const pits = new Path2D();
  while (next.size) {
    const start = next.keys().next().value as string;
    let cur = start;
    const pts: [number, number][] = [];
    do {
      const p = next.get(cur)!;
      next.delete(cur);
      pts.push(p);
      cur = `${p[0]},${p[1]}`;
    } while (cur !== start && next.has(cur));
    const cs = pts
      .filter((p, i) => {
        const a = pts[(i + pts.length - 1) % pts.length];
        const b = pts[(i + 1) % pts.length];
        return !(
          (a[0] === p[0] && p[0] === b[0]) ||
          (a[1] === p[1] && p[1] === b[1])
        );
      })
      .map(([x, y]) => [at(x), at(y)]);
    const l = cs.length;
    const r = 0.085;
    pits.moveTo((cs[l - 1][0] + cs[0][0]) / 2, (cs[l - 1][1] + cs[0][1]) / 2);
    for (let i = 0; i < l; i++) {
      const p = cs[i];
      const q = cs[(i + 1) % l];
      pits.arcTo(p[0], p[1], q[0], q[1], r);
    }
    pits.closePath();
  }
  const e = n / 2 + RIM;
  const outer = () => {
    const p = new Path2D();
    p.roundRect(-e, -e, 2 * e, 2 * e, 0.05);
    return p;
  };
  const board = outer();
  board.addPath(pits);
  const holes = new Path2D();
  for (let i = 0; i < n * n; i++) {
    if (cells[off + i].visited && !cells[off + i].walls.Down) {
      const x = col(i) + 0.5 - n / 2;
      const y = row(i) + 0.5 - n / 2;
      holes.moveTo(x + HOLE_RADIUS, y);
      holes.arc(x, y, HOLE_RADIUS, 0, 7);
    }
  }
  const floor = new Path2D();
  floor.roundRect(-e + 0.04, -e + 0.04, 2 * e - 0.08, 2 * e - 0.08, 0.05);
  floor.addPath(holes);
  const made = { key, pits, board, holes, floor };
  paths.set(k, made);
  return made;
}

// ---------- projection ----------
type Matrix = [number, number, number, number, number, number];
const stageCanvas = $<HTMLCanvasElement>('#c');
const stageContext = stageCanvas.getContext('2d')!;
const fadeCanvas = document.createElement('canvas');
const fadeContext = fadeCanvas.getContext('2d')!;
let stageWidth = 0;
let stageHeight = 0;
let dpr = 1;
interface Cam {
  cosR: number;
  sinR: number;
  cosY: number;
  sinY: number;
  cosP: number;
  sinP: number;
  persp: number;
  follow: number;
  scale: number;
  ox: number;
  oy: number;
  cz: number;
}
let projection: Cam;
function camera(now: number) {
  const v = {
    yaw: tweenValue(viewTweens.yaw, now),
    pitch: tweenValue(viewTweens.pitch, now),
    roll: tweenValue(viewTweens.roll, now),
    persp: tweenValue(viewTweens.persp, now),
    follow: tweenValue(viewTweens.follow, now),
  };
  projection = {
    cosR: Math.cos(v.roll),
    sinR: Math.sin(v.roll),
    cosY: Math.cos(v.yaw),
    sinY: Math.sin(v.yaw),
    cosP: Math.cos(v.pitch),
    sinP: Math.sin(v.pitch),
    persp: v.persp,
    follow: v.follow,
    scale: 1,
    ox: 0,
    oy: 0,
    cz: 0,
  };
  projection.cz = lerp(
    (state.n * LAYER_GAP) / 2,
    (tweenValue(focusTween, now) + 1) * LAYER_GAP,
    v.follow
  );
  const e = state.n / 2 + RIM;
  let x0 = 1e9;
  let x1 = -1e9;
  let y0 = 1e9;
  let y1 = -1e9;
  const top = state.n * LAYER_GAP;
  for (const z of v.follow > 0.5 ? [projection.cz] : [0, top]) {
    for (const x of [-e, e]) {
      for (const y of [-e, e]) {
        const m = plane(z, 1);
        const px = m[0] * x + m[2] * y + m[4];
        const py = m[1] * x + m[3] * y + m[5];
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py);
        y1 = Math.max(y1, py);
      }
    }
  }
  const notes = notesOn() ? 34 : 0;
  const pad = Math.min(stageWidth, stageHeight) < 330 ? 10 : 26;
  const s = Math.min(
    (stageWidth - pad * 2) / (x1 - x0),
    (stageHeight - pad * 2 - notes) / (y1 - y0)
  );
  projection.scale = s;
  projection.ox = stageWidth / 2 - ((x0 + x1) / 2) * s;
  projection.oy = (stageHeight - notes) / 2 - ((y0 + y1) / 2) * s;
}
function plane(z: number, extra = 1): Matrix {
  const { cosR, sinR, cosY, sinY, cosP, sinP } = projection;
  const d = z - projection.cz;
  const s =
    (projection.scale * extra) /
    (1 + projection.persp * Math.max(-20, -d / LAYER_GAP) * projection.follow);
  return [
    cosR * cosY * s,
    (sinR * cosP + cosR * sinY * sinP) * s,
    -sinR * cosY * s,
    (cosR * cosP - sinR * sinY * sinP) * s,
    d * sinY * projection.scale + projection.ox,
    -d * cosY * sinP * projection.scale + projection.oy,
  ];
}
function slot(k: number): Matrix {
  // place in the spread-out grid
  const { n } = state;
  const label = 30;
  const gap = 16;
  let best = 0;
  let bc = 1;
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c);
    const s = Math.min(
      (stageWidth - gap * (c + 1)) / c,
      (stageHeight - (gap + label) * r - gap) / r
    );
    if (s > best) {
      best = s;
      bc = c;
    }
  }
  const r = Math.ceil(n / bc);
  const x = k % bc;
  const y = Math.floor(k / bc);
  const last = y === r - 1 ? n - bc * (r - 1) : bc;
  const s = best / (n + 2 * RIM);
  return [
    s,
    0,
    0,
    s,
    stageWidth / 2 + (x - (last - 1) / 2) * (best + gap),
    stageHeight / 2 + (y - (r - 1) / 2) * (best + gap + label) - label / 2 + 2,
  ];
}
const blend = (a: Matrix, b: Matrix, t: number) =>
  a.map((v, i) => lerp(v, b[i], t)) as Matrix;
const notesOn = () =>
  state.view === 'diamond' &&
  state.n <= 5 &&
  stageHeight > 330 &&
  !state.spread;

// ---------- drawing ----------
const debug = {
  noMarks: false,
  floorA: null as number | null,
  noWalls: false,
  topOnly: false,
  noTop: false,
};
function drawLayer(
  g: CanvasRenderingContext2D,
  k: number,
  now: number,
  lift: number,
  f: number,
  active: number
) {
  const mat = MATERIALS[state.mat];
  const { n } = state;
  const P = layerPaths(k);
  const t = n === 1 ? 0 : k / (n - 1);
  const depth = Math.max(0, active - k) * (1 - f);
  const sh = 1 - mat.fade ** depth;
  const tint = (c: RGB) => mix(c, mat.shade, sh);
  const board = tint(mat.board(t));
  const side = tint(mix(mat.board(t), hex('#05080a'), mat.side));
  const floorC = tint(mat.floor);
  const ink = tint(mat.ink);
  const band = tint(mat.band);
  const dip =
    now > landedAt && now < landedAt + 160
      ? -0.07 * Math.sin(((now - landedAt) / 160) * Math.PI) * (1 - f)
      : 0;
  const up = reduced.matches ? 0 : lift;
  const zTop = (k + 1) * LAYER_GAP + up * 1.9 + dip;
  const grow = 1 + up * 0.1;
  const flat = slot(k);
  const px = projection.scale;
  const mTop = blend(plane(zTop, grow), flat, f);
  const mFloor = blend(plane(zTop - CUT_DEPTH, grow), flat, f);
  const mMark = blend(plane(zTop - CUT_DEPTH + 0.05, grow), flat, f);
  const set = (m: Matrix) =>
    g.setTransform(
      m[0] * dpr,
      m[1] * dpr,
      m[2] * dpr,
      m[3] * dpr,
      m[4] * dpr,
      m[5] * dpr
    );
  const shadow = (a: number, blur: number, dx: number, dy: number) => {
    g.shadowColor = `rgba(8,16,20,${a})`;
    g.shadowBlur = blur * dpr;
    g.shadowOffsetX = dx * dpr;
    g.shadowOffsetY = dy * dpr;
  };
  const none = () => {
    g.shadowColor = 'transparent';
  };
  const e = n / 2 + RIM;

  // Backing sheet with real holes: whatever is behind shows through them.
  set(mFloor);
  if (f > 0.02) {
    g.fillStyle = css(mat.hole, f);
    g.fill(P.holes);
  }
  shadow(
    mat.shadow * (0.75 - up * 0.35),
    px * (0.1 + up * 0.55),
    px * (0.05 + up * 0.2),
    px * (0.09 + up * 0.45)
  );
  g.fillStyle = css(floorC, lerp(debug.floorA ?? mat.floorA, 1, f));
  g.fill(P.floor, 'evenodd');
  none();

  // Outer edge of the sheet.
  const pt = (m: Matrix, x: number, y: number): [number, number] => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ];
  const corners: [number, number][] = [
    [-e, -e],
    [e, -e],
    [e, e],
    [-e, e],
  ];
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const mBot = blend(plane(zTop - LAYER_GAP * 0.86, grow), flat, f);
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    const A = pt(mTop, ...a);
    const B = pt(mTop, ...b);
    const D = pt(mBot, ...a);
    const E2 = pt(mBot, ...b);
    if (
      (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]) >=
      -0.01
    ) {
      return;
    }
    g.fillStyle = css(
      mix(side, board, i % 2 ? 0.1 : 0.55),
      state.mat === 'glass' ? 0.62 : 1
    );
    g.beginPath();
    g.moveTo(...A);
    g.lineTo(...B);
    g.lineTo(...E2);
    g.lineTo(...D);
    g.fill();
  });

  // Path on the floor of this layer.
  set(mFloor);
  const bare = debug.topOnly && k === viewLevel();
  if (!debug.noMarks && !bare) {
    g.save();
    g.clip(P.floor, 'evenodd');
    const runs = runsOn(k, now);
    g.lineCap = g.lineJoin = 'round';
    for (const [w, c] of [
      [0.5, band],
      [0.11, ink],
    ] as const) {
      g.strokeStyle = css(c);
      g.lineWidth = w;
      g.beginPath();
      for (const r of runs) {
        g.moveTo(r[0][0], r[0][1]);
        if (r.length === 1) {
          g.lineTo(r[0][0] + 0.001, r[0][1]);
        }
        for (const p of r.slice(1)) {
          g.lineTo(p[0], p[1]);
        }
      }
      g.stroke();
    }
    g.restore();
    g.strokeStyle = css(ink);
    g.lineWidth = 0.06;
    g.stroke(P.holes);
  }
  if (debug.noWalls) {
    return;
  }

  // Walls: inside each cut-out, the part of the board still standing at floor level is a wall face.
  if (bare && debug.noTop) {
    return;
  }
  g.save();
  set(mTop);
  g.clip(P.pits);
  set(mFloor);
  if (mat.boardA === 1) {
    shadow(0.26 * (1 - sh), px * 0.09, px * 0.035, px * 0.07);
  }
  g.fillStyle = css(side, mat.boardA === 1 ? 1 : 0.55);
  g.fill(P.board, 'evenodd');
  none();
  g.restore();
  if (bare) {
    return;
  }
  set(mTop);
  g.fillStyle = css(board, mat.boardA);
  g.fill(P.board, 'evenodd');
  // The cell being cut opens along with the head.
  if (move?.kind === 'cut' && level(move.to) === k && level(move.from) === k) {
    const p = easeInOut(clamp((now - move.t0) / move.dur, 0, 1));
    const dx = col(move.to) - col(move.from);
    const dy = row(move.to) - row(move.from);
    const x = col(move.from) + 0.5 - n / 2;
    const y = row(move.from) + 0.5 - n / 2;
    const a = 0.5 - WALL_WIDTH / 2 + p * 1.0;
    const b = 1.5 - WALL_WIDTH / 2 + 0.01;
    const h = 0.5 - WALL_WIDTH / 2 + 0.01;
    if (p < 1) {
      g.fillStyle = css(mat.boardA === 1 ? board : mix(board, floorC, 0.6));
      g.beginPath();
      if (dx) {
        g.rect(x + (dx > 0 ? a : -b), y - h, b - a, 2 * h);
      } else {
        g.rect(x - h, y + (dy > 0 ? a : -b), 2 * h, b - a);
      }
      g.fill();
    }
  }
  if (mat.edge) {
    g.strokeStyle = css(board);
    g.lineWidth = mat.edge;
    g.stroke(P.pits);
    const o = new Path2D();
    o.roundRect(-e, -e, 2 * e, 2 * e, 0.05);
    g.stroke(o);
  }

  // Raised frame: this cell also opens toward the viewer.
  set(mMark);
  if (!debug.noMarks) {
    for (let i = 0; i < n * n; i++) {
      const c = generation.maze.cells[k * n * n + i];
      if (c.walls.Up || !c.visited) {
        continue;
      }
      const x = col(i) + 0.5 - n / 2;
      const y = row(i) + 0.5 - n / 2;
      g.beginPath();
      g.roundRect(x - 0.345, y - 0.345, 0.69, 0.69, 0.09);
      g.roundRect(x - 0.235, y - 0.235, 0.47, 0.47, 0.05);
      shadow(0.45, px * 0.08, px * 0.03, px * 0.06);
      g.fillStyle = css(ink);
      g.fill('evenodd');
      none();
      g.beginPath();
      g.roundRect(x - 0.31, y - 0.31, 0.62, 0.62, 0.07);
      g.roundRect(x - 0.27, y - 0.27, 0.54, 0.54, 0.05);
      g.fillStyle = css(tint(mat.ring));
      g.fill('evenodd');
    }
  }

  // Start and finish keep their letters.
  for (const [i, s] of [
    [0, 'S'],
    [generation.maze.endIndex, 'F'],
  ] as const) {
    if (
      level(i) === k &&
      generation.maze.cells[i].visited &&
      !debug.noMarks &&
      (state.status === 'done' || i !== head())
    ) {
      label(g, mMark, i, s, mat);
    }
  }
  if (f > 0.9 && n <= 4) {
    crossings(g, k, mat, mMark);
  }
  if (state.status !== 'done' && !debug.noMarks) {
    drawHead(g, k, now, mat, set, mMark, px, shadow, none);
  }
}
function label(
  g: CanvasRenderingContext2D,
  m: Matrix,
  i: number,
  s: string,
  mat: Material,
  r = 0.24
) {
  const x = col(i) + 0.5 - state.n / 2;
  const y = row(i) + 0.5 - state.n / 2;
  const X = m[0] * x + m[2] * y + m[4];
  const Y = m[1] * x + m[3] * y + m[5];
  const R = Math.hypot(m[0], m[1]) * r;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = css(mat.ink);
  g.beginPath();
  g.arc(X, Y, R, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `700 ${R * 1.25}px "Schibsted Grotesk",sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(s, X, Y + R * 0.07);
}
// Spread out, the route leaves one sheet and enters another at the same number.
function crossings(
  g: CanvasRenderingContext2D,
  k: number,
  mat: Material,
  m: Matrix
) {
  if (Math.hypot(m[0], m[1]) < 26) {
    return;
  }
  let num = 0;
  route.forEach((c, i) => {
    const nx = route[i + 1];
    if (nx === undefined || level(nx) === level(c)) {
      return;
    }
    if (i === 0 || level(route[i - 1]) === level(c)) {
      num++;
    }
    for (const j of [c, nx]) {
      if (level(j) === k && j !== 0 && j !== generation.maze.endIndex) {
        label(g, m, j, String(num), mat, 0.2);
      }
    }
  });
}
function runsOn(k: number, now: number) {
  const n = state.n;
  const list = state.status === 'done' ? route : generation.stack;
  const xy = (i: number): [number, number] => [
    col(i) + 0.5 - n / 2,
    row(i) + 0.5 - n / 2,
  ];
  const runs: [number, number][][] = [];
  let run: [number, number][] | null = null;
  list.forEach((c) => {
    if (level(c) !== k) {
      run = null;
      return;
    }
    if (!run) {
      runs.push((run = []));
    }
    run.push(xy(c));
  });
  if (move && state.status !== 'done' && now < move.t0 + move.dur) {
    const p = headAt(now);
    const same = level(move.from) === level(move.to);
    if (same && level(move.to) === k && runs.length) {
      const last = runs.at(-1)!;
      if (move.kind === 'cut') {
        last[last.length - 1] = p;
      } else {
        last.push(p);
      }
    }
  }
  return runs;
}
function headAt(now: number): [number, number] {
  const n = state.n;
  const h = head();
  if (!move) {
    return [col(h) + 0.5 - n / 2, row(h) + 0.5 - n / 2];
  }
  const p = easeInOut(clamp((now - move.t0) / move.dur, 0, 1));
  return [
    lerp(col(move.from), col(move.to), p) + 0.5 - n / 2,
    lerp(row(move.from), row(move.to), p) + 0.5 - n / 2,
  ];
}
function drawHead(
  g: CanvasRenderingContext2D,
  k: number,
  now: number,
  mat: Material,
  set: (m: Matrix) => void,
  m: Matrix,
  px: number,
  shadow: (a: number, b: number, x: number, y: number) => void,
  none: () => void
) {
  if (level(head()) !== k) {
    return;
  }
  const [x, y] = headAt(now);
  let r = 0.215;
  if (move && level(move.from) !== level(move.to)) {
    r *= 1 + 0.35 * Math.sin(Math.PI * clamp((now - move.t0) / move.dur, 0, 1));
  }
  set(m);
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  shadow(0.5, px * 0.12, px * 0.03, px * 0.08);
  g.fillStyle = css(mat.ink);
  g.fill();
  none();
  g.lineWidth = 0.065;
  g.strokeStyle = css(mat.ring);
  g.beginPath();
  g.arc(x, y, r - 0.075, 0, 7);
  g.stroke();
}
let frameMs: number[] = [];
function draw(now: number) {
  const s0 = performance.now();
  camera(now);
  stageContext.setTransform(1, 0, 0, 1, 0, 0);
  stageContext.clearRect(0, 0, stageCanvas.width, stageCanvas.height);
  const f = tweenValue(spreadTween, now, easeInOut);
  const act = lerp(tweenValue(focusTween, now), tweenValue(focusTween, now), f);
  for (let k = 0; k < state.n; k++) {
    const lift = tweenValue(
      lifts[k],
      now,
      lifts[k].to === 0 ? easeOut : (t) => t * t
    );
    if (lift >= 1) {
      continue;
    }
    const q = clamp((lift - 0.2) / 0.8, 0, 1);
    const a = 1 - q * q * (3 - 2 * q);
    if (a > 0.995) {
      drawLayer(stageContext, k, now, lift, f, act);
    } else {
      fadeContext.setTransform(1, 0, 0, 1, 0, 0);
      fadeContext.clearRect(0, 0, fadeCanvas.width, fadeCanvas.height);
      drawLayer(fadeContext, k, now, lift, f, act);
      stageContext.setTransform(1, 0, 0, 1, 0, 0);
      stageContext.globalAlpha = a;
      stageContext.drawImage(fadeCanvas, 0, 0);
      stageContext.globalAlpha = 1;
    }
  }
  stageContext.setTransform(dpr, 0, 0, dpr, 0, 0);
  const text = getComputedStyle(document.documentElement).getPropertyValue(
    '--text'
  );
  if (f > 0.6) {
    stageContext.globalAlpha = (f - 0.6) / 0.4;
    stageContext.fillStyle = text;
    stageContext.textAlign = 'center';
    stageContext.textBaseline = 'top';
    stageContext.font = '650 17px "Schibsted Grotesk",sans-serif';
    for (let k = 0; k < state.n; k++) {
      const m = slot(k);
      stageContext.fillText(
        k === 0
          ? '1, back'
          : k === state.n - 1
            ? `${state.n}, front`
            : String(k + 1),
        m[4],
        m[5] + m[3] * (state.n / 2 + RIM) + 7
      );
    }
    stageContext.globalAlpha = 1;
  } else if (notesOn()) {
    drawNotes(text);
  }
  frameMs.push(performance.now() - s0);
  if (frameMs.length > 240) {
    frameMs.shift();
  }
}
const NOTE_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
function drawNotes(text: string) {
  const { n } = state;
  const m = plane(0);
  const e = n / 2 + RIM;
  const bottom = Math.max(m[1] * -e + m[3] * e, 0) + m[5];
  const h = head();
  stageContext.textAlign = 'center';
  stageContext.textBaseline = 'middle';
  for (let i = 0; i < 2 * n - 1; i++) {
    const c = Math.min(i, n - 1);
    const r = i - c;
    const x = m[0] * (c + 0.5 - n / 2) + m[2] * (r + 0.5 - n / 2) + m[4];
    const y = Math.min(stageHeight - 20, bottom + 26);
    const on = state.status !== 'done' && col(h) + row(h) === i;
    if (on) {
      stageContext.fillStyle = text;
      stageContext.beginPath();
      stageContext.roundRect(x - 15, y - 15, 30, 30, 4);
      stageContext.fill();
    }
    stageContext.fillStyle = on
      ? getComputedStyle(document.documentElement).getPropertyValue('--bg')
      : text;
    stageContext.font = `${on ? 750 : 550} 17px "Schibsted Grotesk",sans-serif`;
    stageContext.fillText(NOTE_NAMES[i % 7], x, y + 1);
  }
}

// ---------- sound ----------
let audio: AudioContext | null = null;
let output: GainNode;
const SCALE_STEPS = [0, 2, 4, 5, 7, 9, 11];
const frequency = (d: number, base: number) =>
  base * 2 ** (Math.floor(d / 7) + SCALE_STEPS[((d % 7) + 7) % 7] / 12);
// Scale steps per layer: a full octave (7) while the cube fits in five octaves, fewer above that.
const stepPerLayer = () =>
  Math.min(7, Math.floor((36 - 2 * (state.n - 1)) / (state.n - 1)));
function note(cell: number, when = 0, gain = 0.26) {
  if (!audio) {
    return;
  }
  const t = audio.currentTime + when;
  const idx = col(cell) + row(cell);
  const l = level(cell);
  const near = l / (state.n - 1);
  const oct = state.depthSound === 'octave';
  const f = oct
    ? frequency(idx + l * stepPerLayer(), 65.41)
    : frequency(idx, 196);
  const lp = audio.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = oct ? 5200 : 420 * 18 ** near;
  lp.connect(output);
  const parts: [number, number, number][] = oct
    ? [
        [1, 1, 0.55],
        [3.93, 0.28, 0.1],
        [9.2, 0.08, 0.04],
      ]
    : [
        [1, 1, 0.7 - near * 0.3],
        [2, 0.5 * near, 0.35],
        [3, 0.55 * near, 0.25],
        [5, 0.4 * near, 0.16],
      ];
  for (const [mul, g0, d] of parts) {
    if (g0 < 0.01) {
      continue;
    }
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = f * mul;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(
      gain * g0 * (f < 130 ? 1.5 : f > 900 ? 0.6 : 1),
      t + 0.004
    );
    g.gain.exponentialRampToValueAtTime(0.0005, t + d);
    o.connect(g).connect(lp);
    o.start(t);
    o.stop(t + d + 0.02);
  }
}
function sheet(land: boolean) {
  // a sheet put down is a low knock, one lifted off is a short rising brush
  if (!audio) {
    return;
  }
  const t = audio.currentTime;
  const len = land ? 0.09 : 0.14;
  const b = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) {
    d[i] =
      (Math.random() * 2 - 1) *
      (land ? (1 - i / d.length) ** 3 : Math.sin((Math.PI * i) / d.length));
  }
  const s = audio.createBufferSource();
  const fl = audio.createBiquadFilter();
  const g = audio.createGain();
  s.buffer = b;
  fl.type = land ? 'lowpass' : 'bandpass';
  fl.frequency.setValueAtTime(land ? 700 : 900, t);
  if (!land) {
    fl.frequency.linearRampToValueAtTime(3800, t + len);
  }
  g.gain.value = land ? 0.55 : 0.2;
  s.connect(fl).connect(g).connect(output);
  s.start(t);
  if (land) {
    const o = audio.createOscillator();
    const og = audio.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(62, t + 0.09);
    og.gain.setValueAtTime(0.4, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    o.connect(og).connect(output);
    o.start(t);
    o.stop(t + 0.14);
  }
}
function play(cell: number, dz: number) {
  if (!state.sound || !audio) {
    return;
  }
  if (dz) {
    sheet(dz > 0);
  }
  note(
    cell,
    dz > 0 ? 0.05 : 0,
    move?.kind === 'back' || phase === 'Backing up' ? 0.12 : 0.26
  );
}
function chord() {
  if (state.sound && audio) {
    for (let k = 0; k < state.n; k++) {
      note(k * state.n * state.n + (k % 3) * 2, 0.4 + k * 0.09, 0.18);
    }
  }
}
function setSound(on: boolean) {
  state.sound = on;
  if (on) {
    if (!audio) {
      audio = new AudioContext();
      output = audio.createGain();
      output.gain.value = 0.7;
      const comp = audio.createDynamicsCompressor();
      output.connect(comp).connect(audio.destination);
    }
    audio.resume();
    note(head());
  }
  sync();
}

// ---------- loop ----------
let raf = 0;
let due = 0;
let visible = true;
function busy(now: number) {
  const live = (t: Tween) => now < t.t0 + t.dur;
  return (
    state.status === 'playing' ||
    (move && now < move.t0 + move.dur) ||
    lifts.some(live) ||
    [spreadTween, focusTween, ...Object.values(viewTweens)].some(live) ||
    now < landedAt + 200
  );
}
function frame() {
  raf = 0;
  const now = performance.now();
  if (state.status === 'playing' && visible) {
    let guard = 0;
    while (state.status === 'playing' && now >= due && guard++ < 4) {
      const h = head();
      tick(now);
      const cut = move?.kind !== 'back' && phase !== 'Backing up';
      due = Math.max(due, now - 40) + interval(cut, level(h) !== level(head()));
    }
    readout();
  }
  draw(now);
  if (busy(now)) {
    raf = requestAnimationFrame(frame);
  }
}
function wake() {
  raf ||= requestAnimationFrame(frame);
}
function start() {
  if (state.status === 'done') {
    reset();
  }
  state.peek = null;
  state.status = 'playing';
  due = performance.now();
  settleLifts(due);
  sync();
  wake();
}
function pause() {
  if (state.status === 'playing') {
    state.status = 'paused';
    sync();
  }
}
const toggle = () => (state.status === 'playing' ? pause() : start());
function step() {
  if (state.status === 'done') {
    return;
  }
  state.status = 'paused';
  if (state.peek !== null) {
    state.peek = null;
    settleLifts(performance.now());
  }
  tick(performance.now());
  sync();
  wake();
}
function skip() {
  if (state.status === 'done') {
    return;
  }
  const now = performance.now();
  while ((state.status as Status) !== 'done') {
    tick(now, false);
  }
  setSpread(false);
  spreadTween = tween(0);
  lifts.forEach((l) => tweenTo(l, 0, now, 260));
  setSpread(true, 300);
  sync();
  wake();
}
function peek(k: number) {
  if (state.status === 'playing') {
    pause();
  }
  if (state.status === 'ready') {
    return;
  }
  k = clamp(k, 0, touched - 1);
  const was = viewLevel();
  state.peek = k;
  if (state.spread) {
    setSpread(false);
  }
  if (state.sound && k !== was) {
    sheet(k > was);
  }
  settleLifts(performance.now());
  sync();
  wake();
}
function setView(v: View, instant = false) {
  state.view = v;
  const now = performance.now();
  for (const key of ['yaw', 'pitch', 'roll', 'persp', 'follow'] as const) {
    if (instant || reduced.matches) {
      viewTweens[key] = tween(VIEWS[v][key]);
    } else {
      viewTweens[key].from = tweenValue(viewTweens[key], now);
      viewTweens[key].to = VIEWS[v][key];
      viewTweens[key].t0 = now;
      viewTweens[key].dur = 520;
    }
  }
  sync();
  wake();
}

// ---------- interface ----------
const sideEl = $('#side');
function readout() {
  const v = viewLevel();
  const done = state.status === 'done';
  $('#layer').textContent =
    done && state.spread
      ? `All ${state.n} layers`
      : `Layer ${v + 1} of ${state.n}`;
  $('#phase').textContent =
    state.status === 'ready'
      ? 'Ready. Press play.'
      : done
        ? `Finished. Route: ${route.length} cells`
        : state.peek !== null
          ? 'Looking around. Play returns to the head.'
          : state.status === 'paused'
            ? `Paused. ${phase}`
            : phase;
  const live = $('#live');
  const say =
    state.status === 'paused' || done
      ? `${$('#layer').textContent}. ${$('#phase').textContent}`
      : '';
  if (live.textContent !== say) {
    live.textContent = say;
  }
  $('#count').textContent = `${visited} of ${state.n ** 3} cells open`;
  const h = head();
  [...sideEl.children].forEach((el, i) => {
    const k = state.n - 1 - i;
    const b = el as HTMLButtonElement;
    const st = k >= touched ? 'solid' : k > v && !state.spread ? 'off' : 'on';
    b.dataset.st = st;
    b.setAttribute('aria-current', String(k === v && !state.spread));
    b.disabled = k >= touched;
    b.setAttribute(
      'aria-label',
      `Layer ${k + 1}, ${st === 'solid' ? 'not cut yet' : st === 'off' ? 'lifted off' : 'in the stack'}${!done && level(h) === k ? ', head is here' : ''}`
    );
    const dot = b.querySelector('i') as HTMLElement;
    dot.hidden = done || level(h) !== k;
    dot.style.insetInlineStart = `calc(48px + (100% - 66px) * ${col(h) / (state.n - 1)})`;
    (b.querySelector('span') as HTMLElement).textContent =
      st === 'off' ? `${k + 1} lifted off` : String(k + 1);
  });
}
function sync() {
  if (sideEl.children.length !== state.n) {
    sideEl.replaceChildren(
      ...Array.from({ length: state.n }, (_, i) => {
        const k = state.n - 1 - i;
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = '<span></span><i></i>';
        b.onclick = () => peek(k);
        return b;
      })
    );
  }
  const mat = MATERIALS[state.mat];
  [...sideEl.children].forEach((el, i) =>
    (el as HTMLElement).style.setProperty(
      '--b',
      css(mat.board((state.n - 1 - i) / (state.n - 1)))
    )
  );
  document.documentElement.dataset.mat = state.mat;
  const playing = state.status === 'playing';
  const done = state.status === 'done';
  $('#play').innerHTML =
    `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2.5 17 10 5 17.5z'}"/></svg><span>${playing ? 'Pause' : done ? 'Play again' : 'Play'}</span>`;
  ($('#step') as HTMLButtonElement).disabled = done;
  const sk = $('#skip');
  sk.textContent = done
    ? state.spread
      ? 'Stack layers'
      : 'Spread layers'
    : 'Skip to end';
  ($('#speed') as HTMLInputElement).value = String(state.speed);
  $('#speedv').textContent = `${state.speed} a second`;
  ($('#size') as HTMLInputElement).value = String(state.n);
  $('#sizev').textContent = `${state.n} × ${state.n} × ${state.n}`;
  document
    .querySelectorAll<HTMLInputElement>('input[type=radio]')
    .forEach((r) => {
      r.checked = (state as any)[r.name] === r.value;
    });
  const s = $('#sound');
  s.setAttribute('aria-pressed', String(state.sound));
  s.textContent = state.sound ? 'Sound on' : 'Sound off';
  ($('#dsound') as HTMLFieldSetElement).disabled = !state.sound;
  $('#dnote').textContent =
    state.depthSound === 'timbre'
      ? 'Dull at the back, bright at the front.'
      : stepPerLayer() === 7
        ? 'One layer toward you is one octave up.'
        : `One layer toward you is ${stepPerLayer()} scale steps up. Octaves don't fit at this size.`;
  stageCanvas.setAttribute(
    'aria-label',
    `Maze cube, ${state.n} cells per side. ${done ? 'Finished.' : `Showing layer ${viewLevel() + 1}.`}`
  );
  readout();
}
$('#play').onclick = toggle;
$('#step').onclick = step;
$('#restart').onclick = () => {
  const p = state.status === 'playing';
  reset();
  if (p) {
    start();
  }
};
$('#skip').onclick = () => {
  if (state.status !== 'done') {
    skip();
  } else {
    state.peek = null;
    setSpread(!state.spread);
    sync();
  }
};
$('#sound').onclick = () => setSound(!state.sound);
($('#speed') as HTMLInputElement).oninput = (e) => {
  state.speed = +(e.target as HTMLInputElement).value;
  sync();
};
($('#size') as HTMLInputElement).oninput = (e) => {
  state.n = +(e.target as HTMLInputElement).value;
  const p = state.status === 'playing';
  reset();
  if (p) {
    start();
  }
};
document.querySelectorAll<HTMLInputElement>('input[type=radio]').forEach(
  (r) =>
    (r.onchange = () => {
      if (r.name === 'view') {
        setView(r.value as View);
      } else {
        (state as any)[r.name] = r.value;
        if (r.name === 'depthSound') {
          const n2 = state.n * state.n;
          for (let k = 0; k < touched; k++) {
            note(k * n2 + col(head()), k * 0.22);
          }
        }
        sync();
        wake();
      }
    })
);
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) {
    return;
  }
  const el = e.target as HTMLElement;
  const onInput = el.tagName === 'INPUT';
  const k = e.key;
  if ((k === ' ' || k === 'Enter') && el.tagName !== 'BUTTON' && !onInput) {
    e.preventDefault();
    toggle();
  } else if (onInput && k.startsWith('Arrow')) {
    return;
  } else if (k === 'ArrowRight') {
    e.preventDefault();
    step();
  } else if (k === 'ArrowUp') {
    e.preventDefault();
    peek(viewLevel() + 1);
  } else if (k === 'ArrowDown') {
    e.preventDefault();
    peek(viewLevel() - 1);
  } else if (k === 'r') {
    $('#restart').click();
  } else if (k === 's') {
    setSound(!state.sound);
  } else if (k === 'e') {
    $('#skip').click();
  }
});
// Drag to tilt. A tap plays or pauses, or opens a sheet when they are spread out.
let drag: {
  x: number;
  y: number;
  yaw: number;
  pitch: number;
  moved: boolean;
} | null = null;
stageCanvas.onpointerdown = (e) => {
  const now = performance.now();
  drag = {
    x: e.clientX,
    y: e.clientY,
    yaw: tweenValue(viewTweens.yaw, now),
    pitch: tweenValue(viewTweens.pitch, now),
    moved: false,
  };
  stageCanvas.setPointerCapture(e.pointerId);
};
stageCanvas.onpointermove = (e) => {
  if (!drag || state.spread) {
    return;
  }
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) {
    drag.moved = true;
  }
  if (drag.moved) {
    viewTweens.yaw = tween(clamp(drag.yaw + dx * 0.005, -0.75, 0.75));
    viewTweens.pitch = tween(clamp(drag.pitch + dy * 0.005, -0.1, 0.95));
    viewTweens.follow = tween(0);
    wake();
  }
};
stageCanvas.onpointercancel = () => {
  drag = null;
};
stageCanvas.onpointerup = (e) => {
  const d = drag;
  drag = null;
  if (!d || d.moved) {
    return;
  }
  if (state.spread) {
    const b = stageCanvas.getBoundingClientRect();
    const x = e.clientX - b.left;
    const y = e.clientY - b.top;
    for (let k = 0; k < state.n; k++) {
      const m = slot(k);
      const r = m[0] * (state.n / 2 + RIM);
      if (Math.abs(x - m[4]) < r && Math.abs(y - m[5]) < r) {
        peek(k);
        return;
      }
    }
  } else if (state.status !== 'done') {
    toggle();
  }
};
const resize = () => {
  const b = $('#stage').getBoundingClientRect();
  stageWidth = b.width;
  stageHeight = b.height;
  dpr = Math.min(2, devicePixelRatio || 1);
  stageCanvas.width = fadeCanvas.width = Math.round(stageWidth * dpr);
  stageCanvas.height = fadeCanvas.height = Math.round(stageHeight * dpr);
  wake();
};
new ResizeObserver(resize).observe($('#stage'));
document.fonts?.ready.then(wake);
document.addEventListener('visibilitychange', () => {
  visible = !document.hidden;
  due = performance.now();
  if (visible) {
    wake();
  }
});

// Start partway in, so the first view already shows a stack.
if (params.get('n')) {
  state.n = +params.get('n')!;
}
if (params.get('mat')) {
  state.mat = params.get('mat')!;
}
if (params.get('view')) {
  state.view = params.get('view') as View;
}
reset(+(params.get('seed') ?? 11));
setView(state.view, true);
const startAt = +(params.get('ff') ?? 30);
for (let i = 0; i < startAt && state.status !== 'done'; i++) {
  tick(0, false);
}
lifts = lifts.map((_, k) => tween(k <= viewLevel() ? 0 : 1));
focusTween = tween(viewLevel());
resize();
if (state.status !== 'done') {
  state.status = startAt ? 'paused' : 'ready';
}
sync();
if (!reduced.matches && !params.has('still') && state.status !== 'done') {
  start();
}
(window as any).maze = {
  S: state,
  tick,
  step,
  skip,
  reset,
  peek,
  setView,
  sync,
  wake,
  draw,
  debug,
  frameMs: () => frameMs,
  MATERIALS,
  get gen() {
    return generation;
  },
  get touched() {
    return touched;
  },
  viewLevel,
  note,
  layerPaths,
  plane,
  get C() {
    return projection;
  },
  setLifts: () => {
    lifts = lifts.map((_, k) => tween(k <= viewLevel() ? 0 : 1));
    focusTween = tween(viewLevel());
    move = null;
  },
};
