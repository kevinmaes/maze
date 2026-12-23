// Used by both rounds: small math helpers, OKLCH colors and the two materials.
export const clamp = (v: number, a: number, b: number) =>
  Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
export const rngFrom = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export type RGB = [number, number, number];
const oklch = (L: number, C: number, h: number): RGB => {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((x) =>
    Math.round(
      255 *
        clamp(x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055, 0, 1)
    )
  ) as RGB;
};
export const hex = (s: string): RGB =>
  [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB;
export const mix = (a: RGB, b: RGB, t: number): RGB =>
  a.map((v, i) => Math.round(lerp(v, b[i], t))) as RGB;
export const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ---------- materials ----------
export interface Material {
  board: (t: number) => RGB;
  side: number;
  boardA: number;
  floor: RGB;
  floorA: number;
  shade: RGB;
  fade: number;
  band: RGB;
  ink: RGB;
  ring: RGB;
  edge: number;
  shadow: number;
  hole: RGB;
}
export const MATERIALS: Record<string, Material> = {
  // Dyed card with a thin translucent backing. Cool at the back, warm at the front.
  paper: {
    board: (t) => {
      const stops = [235, 195, 150, 75, 40, 18];
      const p = t * (stops.length - 1);
      const i = Math.min(stops.length - 2, Math.floor(p));
      return oklch(
        lerp(0.36, 0.4, t),
        lerp(0.07, 0.115, t),
        lerp(stops[i], stops[i + 1], p - i)
      );
    },
    side: 0.42,
    boardA: 1,
    floor: hex('#f3f3ee'),
    floorA: 0.86,
    shade: hex('#141c22'),
    fade: 0.74,
    band: hex('#ffc93c'),
    ink: hex('#14181a'),
    ring: hex('#ffffff'),
    edge: 0,
    shadow: 0.5,
    hole: hex('#2b3338'),
  },
  // Float glass: body lightly tinted, cut edges dark green like the edge of a real pane.
  glass: {
    board: () => hex('#0c4a40'),
    side: 0.1,
    boardA: 0.5,
    floor: hex('#f2f8f5'),
    floorA: 0.82,
    shade: hex('#dcebe5'),
    fade: 0.52,
    band: hex('#ff9d7a'),
    ink: hex('#0b2420'),
    ring: hex('#ffffff'),
    edge: 0.055,
    shadow: 0.2,
    hole: hex('#8fb5aa'),
  },
};
