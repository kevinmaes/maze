// First-person renderer: plain WebGL 2, one shader, one mesh rebuilt per move.
import type { Maze } from '../maze/types';
import type { RGB } from '../shared';
import { add, cross, type Pose, type V3 } from './rig';
export interface Portal {
  from: number;
  to: number;
  dir: V3;
}
export interface InsideScene {
  maze: Maze;
  band: readonly number[];
  now: Portal | null;
  next: Portal | null;
  board: (t: number) => RGB;
  key: string;
}
export interface InsideFrame {
  eye: V3;
  pose: Pose;
  openNow: number;
  openNext: number;
  liftFrom: number;
  lift: number;
  trim: { p: V3; d: V3; c: V3 } | null;
  ids?: boolean;
}
export const HALF = 0.4,
  HOLE_R = 0.29,
  BACK = 0.22;
const VS = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec2 uv;layout(location=3) in vec3 c;layout(location=4) in vec4 i;layout(location=5) in float l;
uniform mat4 M;uniform vec2 lift;out vec3 w;out vec3 vn;out vec2 q;flat out vec3 col;flat out vec4 inf;
void main(){vec3 a=p;if(l>=lift.x-.5)a.z+=lift.y;w=a;vn=n;q=uv;col=c;inf=i;gl_Position=M*vec4(a,1.);}`;
const FS = `#version 300 es
precision highp float;in vec3 w;in vec3 vn;in vec2 q;flat in vec3 col;flat in vec4 inf;out vec4 o;
uniform vec3 eye,tp,td,tc;uniform vec2 op;uniform float trim,ids;uniform vec2 yaw;uniform sampler2D tx;
const vec3 PAPER=vec3(.953,.953,.933),INK=vec3(.078,.094,.102),BAND=vec3(1.,.788,.235);
float bit(float v,float b){return mod(floor(v/b+.001),2.);}
float line(float d,float r){float a=fwidth(d);return 1.-smoothstep(r-a,r+a,d);}
float seg(vec2 p,vec2 b){return length(p-b*clamp(dot(p,b)/dot(b,b),0.,1.));}
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
void main(){
 int k=int(inf.x+.5);float g=inf.w<1.5?1.:inf.w<2.5?op.x:op.y;bool hole=inf.w>.5&&g>.015;
 vec3 b;float id=0.;vec3 v=eye-w;float dist=length(v),face=abs(dot(normalize(v),vn));
 // Soft shade where two pieces of paper meet.
 float ao=1.;vec4 e=vec4(HX-q.x,HX+q.x,HY-q.y,HY+q.y);
 for(int j=0;j<4;j++)if(bit(inf.z,exp2(float(j)))>.5)ao*=mix(.62,1.,smoothstep(0.,.17,e[j]));
 if(k==0||k==5){ // cut wall of dyed card: fine plies, pale backing sheet at its foot
  b=col*(abs(vn.x)>.5?1.:.84);float s=abs(fract(q.y*12.5)-.5)*2.;float a=fwidth(q.y*12.5)*2.;b*=1.-.16*(smoothstep(.8-a,.8+a,s))*(1.-smoothstep(.3,.9,a));
  b*=mix(.86,1.16,face);id=1.;
  if(k==5){float d=min(inf.y,1.),z=line(abs(q.x),.02)*smoothstep(0.,.1,d)*(1.-smoothstep(.75,1.,d));b=mix(b,PAPER,z);if(z>.1)id=4.;}
  else if(q.y<-HY+.022){b=PAPER*.93;id=2.;}
 }else if(k==1||k==2||k==6){ // backing sheets
  b=k==2?PAPER*vec3(.93,.94,.95):PAPER;id=2.;float r=length(q);
  if(k==1&&inf.y>.5){float d=9.;bool any=false;for(int j=0;j<4;j++)if(bit(inf.y,exp2(float(j)))>.5){vec2 t=j==0?vec2(.6,0):j==1?vec2(-.6,0):j==2?vec2(0,.6):vec2(0,-.6);d=min(d,seg(q,t));any=true;}
   if(bit(inf.y,64.)>.5)d=min(d,r);if(bit(inf.y,128.)>.5)d=abs(q.y);if(bit(inf.y,256.)>.5)d=abs(q.x);
   float keep=trim>.5&&length(w.xy-tc.xy)<.75&&dot(w-tp,td)<0.?0.:1.;b=mix(b,BAND,line(d,.19)*keep);b=mix(b,INK,line(d,.042)*keep);
   if(bit(inf.y,16.)+bit(inf.y,32.)>.5&&r<.21){vec2 z=vec2(q.x*yaw.y-q.y*yaw.x,q.x*yaw.x+q.y*yaw.y);vec4 t=texture(tx,vec2((z.x/.42+.5)*.5+(bit(inf.y,32.)>.5?.5:0.),.5-z.y/.42));b=mix(b,INK,line(r,.2));b=mix(b,vec3(1.),t.a);}}
  if(hole){if(r<HR-.004)discard;if(k==1){b=mix(b,INK,line(r,HR+.05));id=mix(id,3.,step(r,HR+.05));}else{float m=max(abs(q.x),abs(q.y));float f=line(m,.39)*(1.-line(m,.31));b=mix(b,INK,f);b=mix(b,vec3(1.),line(abs(m-.35),.014));if(f>.5)id=3.;}}
 }else if(k==3){ // the thickness between two layers
  if(g<=.015)discard;float s=smoothstep(.004,.012,abs(q.y));b=mix(INK,PAPER*.9,s);id=2.;
 }else{if(g<.3)discard;b=PAPER;id=4.;}
 if(k!=4)b*=(k==1||k==2||id==2.)?mix(1.,ao,.38):ao;b*=1.+(hash(floor(w.xy*160.)+floor(w.z*160.))-.5)*.035*(1.-smoothstep(.6,1.6,dist));
 b=mix(b,b*vec3(.60,.64,.68),1.-exp(-.16*max(0.,dist-.5)));
 o=ids>.5?vec4(id/8.,0.,0.,1.):vec4(b,1.);}`
  .replace(/HX/g, '.4')
  .replace(/HY/g, '.4')
  .replace(/HR/g, String(HOLE_R));
const STRIDE = 16;

export function createInside(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'low-power',
  });
  if (!gl) {
    return null;
  }
  const sh = (t: number, s: string) => {
    const x = gl.createShader(t)!;
    gl.shaderSource(x, s);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(x) ?? 'shader');
    }
    return x;
  };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  gl.useProgram(pr);
  const U = Object.fromEntries(
    ['M', 'lift', 'eye', 'tp', 'td', 'tc', 'op', 'trim', 'ids', 'yaw'].map(
      (u) => [u, gl.getUniformLocation(pr, u)]
    )
  );
  const make = () => {
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let o = 0;
    [3, 3, 2, 3, 4, 1].forEach((s, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, s, gl.FLOAT, false, STRIDE * 4, o * 4);
      o += s;
    });
    return { vao, buf, count: 0 };
  };
  const world = make();
  const flaps = make();
  const letters = document.createElement('canvas');
  letters.width = 256;
  letters.height = 128;
  const l2 = letters.getContext('2d')!;
  l2.fillStyle = '#fff';
  l2.font = '750 88px "Schibsted Grotesk",sans-serif';
  l2.textAlign = 'center';
  l2.textBaseline = 'middle';
  l2.fillText('S', 64, 68);
  l2.fillText('F', 192, 68);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, letters);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.enable(gl.DEPTH_TEST);

  let out: number[] = [];
  const vert = (
    p: V3,
    n: V3,
    u: number,
    v: number,
    c: RGB,
    i: number[],
    l: number
  ) => out.push(...p, ...n, u, v, c[0] / 255, c[1] / 255, c[2] / 255, ...i, l);
  // A rectangle: centre c, half-extents along a and b, uv offset so that shading knows its place in the cell.
  const rect = (
    c: V3,
    a: V3,
    b: V3,
    n: V3,
    col: RGB,
    i: number[],
    l: number,
    uv = [0, 0],
    su = 1,
    sv = 1
  ) => {
    const la = Math.hypot(...a) * su;
    const lb = Math.hypot(...b) * sv;
    const P = (s: number, t: number) =>
      vert(
        add(add(c, a, s), b, t),
        n,
        uv[0] + la * s,
        uv[1] + lb * t,
        col,
        i,
        l
      );
    P(-1, -1);
    P(1, -1);
    P(1, 1);
    P(-1, -1);
    P(1, 1);
    P(-1, 1);
  };
  const SIDES: [V3, 'Right' | 'Left' | 'Top' | 'Bottom', V3][] = [
    [[1, 0, 0], 'Right', [0, 1, 0]],
    [[-1, 0, 0], 'Left', [0, 1, 0]],
    [[0, 1, 0], 'Top', [1, 0, 0]],
    [[0, -1, 0], 'Bottom', [1, 0, 0]],
  ];
  let built = '';
  let scene: InsideScene;
  const same = (p: Portal | null, a: number, b: number) =>
    !!p && ((p.from === a && p.to === b) || (p.from === b && p.to === a));
  function centre(i: number): V3 {
    const { columns: n, rows } = scene.maze;
    return [
      (i % n) + 0.5 - n / 2,
      -((Math.floor(i / n) % rows) + 0.5 - rows / 2),
      Math.floor(i / (n * rows)),
    ];
  }
  function build(s: InsideScene) {
    scene = s;
    if (s.key === built) {
      return;
    }
    built = s.key;
    out = [];
    const { maze } = s;
    const n = maze.columns;
    const step: Record<string, number> = {
      Right: 1,
      Left: -1,
      Top: -n,
      Bottom: n,
      Up: n * n,
      Down: -n * n,
    };
    const h = HALF;
    const Z: V3 = [0, 0, 1];
    const links = new Map<number, number>();
    const mark = (i: number, b: number) =>
      links.set(i, (links.get(i) ?? 64) | b);
    s.band.forEach((c, i) => {
      const d = s.band[i + 1];
      mark(c, 0);
      if (d === undefined) {
        return;
      }
      const x = d - c;
      const a =
        x === 1
          ? [1, 2]
          : x === -1
            ? [2, 1]
            : x === -n
              ? [4, 8]
              : x === n
                ? [8, 4]
                : [0, 0];
      mark(c, a[0]);
      mark(d, a[1]);
    });
    for (const cell of maze.cells) {
      if (!cell.visited) {
        continue;
      }
      const c = centre(cell.index);
      const lv = cell.level;
      const col = s.board(maze.levels === 1 ? 0 : lv / (maze.levels - 1));
      const code = (d: string) => {
        if (cell.walls[d as 'Up']) {
          return 0;
        }
        const j = cell.index + step[d];
        return same(s.now, cell.index, j)
          ? 2
          : same(s.next, cell.index, j)
            ? 3
            : 1;
      };
      const open = SIDES.map(([, d]) => code(d));
      const ao = open.reduce<number>((a, o, i) => a + (o ? 0 : 1 << i), 0);
      const link = links.get(cell.index) ?? 0;
      rect(
        add(c, Z, -h),
        [h, 0, 0],
        [0, h, 0],
        Z,
        col,
        [
          1,
          link + (cell.isStart ? 16 : 0) + (cell.isEnd ? 32 : 0),
          ao,
          code('Down'),
        ],
        lv
      );
      rect(
        add(c, Z, h),
        [h, 0, 0],
        [0, h, 0],
        [0, 0, -1],
        col,
        [2, 0, ao, code('Up')],
        lv
      );
      SIDES.forEach(([d, , a], i) => {
        const inward: V3 = [-d[0], -d[1], 0];
        if (!open[i]) {
          const lo = i < 2 ? open[3] : open[1];
          const hi = i < 2 ? open[2] : open[0];
          rect(
            add(c, d, h),
            [a[0] * h, a[1] * h, 0],
            [0, 0, h],
            inward,
            col,
            [0, 0, (hi ? 0 : 1) + (lo ? 0 : 2) + 12, 0],
            lv
          );
          return;
        }
        const m = add(c, d, 0.5); // half of this belongs to each cell; draw it once, from the right and bottom sides
        if (i === 0 || i === 3) {
          const half: V3 = [Math.abs(d[0]) * 0.1, Math.abs(d[1]) * 0.1, 0];
          const wide: V3 = [a[0] * h, a[1] * h, 0];
          const band = link & (i === 0 ? 1 : 8) ? (i === 0 ? 128 : 256) : 0;
          const x: V3 = i === 0 ? half : wide;
          const y: V3 = i === 0 ? wide : half;
          const bits = i === 0 ? 12 : 3;
          rect(add(m, Z, -h), x, y, Z, col, [1, band, bits, 0], lv);
          rect(add(m, Z, h), x, y, [0, 0, -1], col, [2, 0, bits, 0], lv);
          for (const t of [1, -1]) {
            rect(
              add(m, a, h * t),
              half,
              [0, 0, h],
              [-a[0] * t, -a[1] * t, 0],
              col,
              [0, 0, 12, 0],
              lv
            );
          }
        }
      });
      // Pale core of the card, visible where two openings meet in an outer corner.
      for (const [ix, sx] of [
        [0, 1],
        [1, -1],
      ]) {
        for (const [iy, sy] of [
          [2, 1],
          [3, -1],
        ]) {
          if (open[ix] && open[iy]) {
            const g = Math.max(open[ix], open[iy]);
            const w = 0.016;
            rect(
              [c[0] + sx * (h + w), c[1] + sy * (h - 0.003), c[2]],
              [w, 0, 0],
              [0, 0, h],
              [0, -sy, 0],
              col,
              [4, 0, 0, g],
              lv
            );
            rect(
              [c[0] + sx * (h - 0.003), c[1] + sy * (h + w), c[2]],
              [0, w, 0],
              [0, 0, h],
              [-sx, 0, 0],
              col,
              [4, 0, 0, g],
              lv
            );
          }
        }
      }
      const up = code('Up');
      if (up) {
        for (let j = 0; j < 32; j++) {
          const a = (j / 32) * 2 * Math.PI;
          const b = ((j + 1) / 32) * 2 * Math.PI;
          const m = (a + b) / 2;
          const hw = HOLE_R * Math.sin((b - a) / 2) * 1.02;
          rect(
            [
              c[0] + Math.cos(m) * HOLE_R,
              c[1] + Math.sin(m) * HOLE_R,
              c[2] + 0.5,
            ],
            [-Math.sin(m) * hw, Math.cos(m) * hw, 0],
            [0, 0, 0.1],
            [-Math.cos(m), -Math.sin(m), 0],
            col,
            [3, 0, 0, up],
            lv + 1
          );
        }
      }
    }
    upload(world);
  }
  function upload(t: typeof world) {
    gl!.bindVertexArray(t.vao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, t.buf);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(out), gl!.DYNAMIC_DRAW);
    t.count = out.length / STRIDE;
  }
  // The wall ahead is cut crosswise and its four flaps fold away from the eye.
  function flap(p: Portal | null, o: number) {
    if (!p || o >= 1) {
      return;
    }
    const c = centre(p.from);
    const d = p.dir;
    const vertical = Math.abs(d[2]) > 0.5;
    if (vertical && o < 0.015) {
      return;
    }
    const lv = Math.floor(p.from / scene.maze.columns ** 2);
    const n1 = scene.maze.levels - 1;
    const col = scene.board(n1 ? lv / n1 : 0);
    const r = vertical ? HOLE_R : HALF;
    const a: V3 = Math.abs(d[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0];
    const b: V3 = vertical ? [0, 1, 0] : [0, 0, 1];
    const m = add(c, d, HALF);
    const e = o * o * (3 - 2 * o);
    const th = (e * Math.PI) / 2;
    const kind = vertical ? 6 : 5;
    for (const [s, t] of [
      [a, b],
      [a, [-b[0], -b[1], -b[2]] as V3],
      [b, a],
      [b, [-a[0], -a[1], -a[2]] as V3],
    ] as [V3, V3][]) {
      const hinge = add(m, t, r - 0.004);
      const at = (along: number, inn: number): V3 =>
        add(
          add(add(hinge, s, along), t, -inn * Math.cos(th)),
          d,
          inn * Math.sin(th) + 0.001
        );
      const nn = cross(
        s,
        add(
          [-t[0] * Math.cos(th), -t[1] * Math.cos(th), -t[2] * Math.cos(th)],
          d,
          Math.sin(th)
        )
      );
      const tri = vertical
        ? Array.from({ length: 6 }, (_, j) => {
            const A = (j / 6 - 0.5) * (Math.PI / 2);
            const B = ((j + 1) / 6 - 0.5) * (Math.PI / 2);
            return [
              [0, r],
              [Math.sin(A) * r, r - Math.cos(A) * r],
              [Math.sin(B) * r, r - Math.cos(B) * r],
            ];
          })
        : [
            [
              [0, r],
              [-r, 0],
              [0, 0],
            ],
            [
              [0, r],
              [0, 0],
              [r, 0],
            ],
          ];
      for (const T of tri) {
        for (const [x, y] of T) {
          const pt = at(x, y);
          vert(
            pt,
            nn,
            r - y - Math.abs(x),
            vertical ? 0.2 : pt[2] - c[2],
            col,
            [kind, e, 0, 0],
            lv
          );
        }
      }
    }
  }
  function draw(f: InsideFrame) {
    out = [];
    flap(scene.now, f.openNow);
    flap(scene.next, f.openNext);
    upload(flaps);
    const W = canvas.width;
    const H = canvas.height;
    const asp = W / H;
    const k = 1 / Math.tan((76 / 2) * (Math.PI / 180));
    const ky = asp >= 1 ? k : k * asp;
    const kx = ky / asp;
    const { f: F, u } = f.pose;
    const r = cross(F, u);
    const E = f.eye;
    const N = 0.02;
    const A = 30;
    const zz = (A + N) / (N - A);
    const zw = (2 * A * N) / (N - A);
    const d = (v: V3) => -(v[0] * E[0] + v[1] * E[1] + v[2] * E[2]);
    gl!.viewport(0, 0, W, H);
    gl!.clearColor(0.86, 0.9, 0.91, 1);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.uniformMatrix4fv(U.M, false, [
      r[0] * kx,
      u[0] * ky,
      -F[0] * zz,
      F[0],
      r[1] * kx,
      u[1] * ky,
      -F[1] * zz,
      F[1],
      r[2] * kx,
      u[2] * ky,
      -F[2] * zz,
      F[2],
      d(r) * kx,
      d(u) * ky,
      -d(F) * zz + zw,
      d(F),
    ]);
    gl!.uniform3fv(U.eye, E);
    gl!.uniform2f(U.op, f.openNow, f.openNext);
    gl!.uniform2f(U.lift, f.liftFrom, f.lift);
    gl!.uniform2f(U.yaw, Math.cos(f.pose.yaw), Math.sin(f.pose.yaw));
    gl!.uniform1f(U.ids, f.ids ? 1 : 0);
    gl!.uniform1f(U.trim, f.trim ? 1 : 0);
    if (f.trim) {
      gl!.uniform3fv(U.tp, f.trim.p);
      gl!.uniform3fv(U.td, f.trim.d);
      gl!.uniform3fv(U.tc, f.trim.c);
    }
    for (const t of [world, flaps]) {
      gl!.bindVertexArray(t.vao);
      gl!.drawArrays(gl!.TRIANGLES, 0, t.count);
    }
  }
  return {
    build,
    draw,
    gl,
    get triangles() {
      return (world.count + flaps.count) / 3;
    },
  };
}
