// Camera rig: where the eye is and where it looks. It knows nothing about the algorithm:
// give it a leg (from, to, heading) and a progress value, and a person could drive it as well.
// World axes: x = column, y = up the sheet (minus row), z = layer, toward the viewer.
export type V3 = [number, number, number];
export interface Pose {
  yaw: number;
  pitch: number;
  roll: number;
  f: V3;
  u: V3;
}
export type RollMode = 'level' | 'free';
export const add = (a: V3, b: V3, s = 1): V3 => [
  a[0] + b[0] * s,
  a[1] + b[1] * s,
  a[2] + b[2] * s,
];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const about = (v: V3, k: V3, t: number): V3 => {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const x = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [
    v[0] * c + x[0] * s + k[0] * d,
    v[1] * c + x[1] * s + k[1] * d,
    v[2] * c + x[2] * s + k[2] * d,
  ];
};
export function pose(yaw: number, pitch: number, roll = 0): Pose {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const f: V3 = [cp * cy, cp * sy, sp];
  const u: V3 = [-sp * cy, -sp * sy, cp];
  return { yaw, pitch, roll, f, u: roll ? about(u, f, roll) : u };
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const axis = (a: Pose, to: V3): [V3, number] => {
  const c = dot(a.f, to);
  if (c > 0.9999) {
    return [a.u, 0];
  }
  if (c < -0.9999) {
    return [Math.abs(a.f[2]) > 0.9 ? unit(cross(a.f, a.u)) : a.u, Math.PI];
  }
  return [unit(cross(a.f, to)), Math.acos(c)];
};
/** The pose after turning from `a` to look along `heading`. `side` picks the way round for a U-turn. */
export function turnTo(a: Pose, heading: V3, mode: RollMode, side = 1): Pose {
  if (mode === 'free') {
    const [k, t] = axis(a, heading);
    const u = about(a.u, k, t);
    const vertical = Math.abs(heading[2]) > 0.5;
    const yaw = vertical ? a.yaw : Math.atan2(heading[1], heading[0]);
    const pitch = vertical ? (Math.sign(heading[2]) * Math.PI) / 2 : 0;
    const flat = pose(yaw, pitch);
    return {
      yaw,
      pitch,
      roll: Math.atan2(dot(cross(flat.u, u), heading), dot(flat.u, u)),
      f: heading,
      u,
    };
  }
  // Like a person's head: yaw and pitch only, so the horizon stays level and straight up is never a singular case.
  if (Math.abs(heading[2]) > 0.5) {
    return pose(a.yaw, (Math.sign(heading[2]) * Math.PI) / 2);
  }
  let d = wrap(Math.atan2(heading[1], heading[0]) - a.yaw);
  if (Math.abs(Math.abs(d) - Math.PI) < 0.01) {
    d = Math.PI * side;
  }
  return pose(a.yaw + d, 0);
}
export function between(a: Pose, b: Pose, s: number, mode: RollMode): Pose {
  if (s <= 0) {
    return a;
  }
  if (s >= 1) {
    return b;
  }
  if (mode === 'free') {
    const [k, t] = axis(a, b.f);
    return { ...a, f: about(a.f, k, t * s), u: about(a.u, k, t * s) };
  }
  return pose(
    a.yaw + (b.yaw - a.yaw) * s,
    a.pitch + (b.pitch - a.pitch) * s,
    a.roll * (1 - s)
  );
}
export const turnAngle = (a: Pose, b: Pose, mode: RollMode) =>
  mode === 'free'
    ? axis(a, b.f)[1]
    : Math.max(Math.abs(b.yaw - a.yaw), Math.abs(b.pitch - a.pitch));
/** Quarter arc through a cell, entering along `a` and leaving along `d`; t from 0 to 1. */
export const arc = (c: V3, a: V3, d: V3, t: number): V3 => {
  const p = (t * Math.PI) / 2;
  const m = add(add(c, a, -0.5), d, 0.5);
  return add(add(m, d, -0.5 * Math.cos(p)), a, 0.5 * Math.sin(p));
};
/** Progress along a leg with matched speed at both ends (cubic Hermite). */
export const glide = (t: number, v0: number, v1: number) => {
  const t2 = t * t;
  const t3 = t2 * t;
  return (t3 - 2 * t2 + t) * v0 + (3 * t2 - 2 * t3) + (t3 - t2) * v1;
};
