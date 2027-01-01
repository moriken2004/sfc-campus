// 壁の奥の部屋。棟の中は、外から見える所のほか空なので、壁を破る前に、その奥の床・天井・間仕切り・廊下・家具を作る
//   const rooms = new Rooms(map, cut, phys);  rooms.ensure({ p, n, r });  cut.breach(…);  rooms.blast({ p, n, r, power });  毎コマ rooms.update(dt);  rooms.reset()
// 部屋の割り付け（幅 5.4 m・奥行き 6.5 m・机の並び・壁の色・ブラインドの高さ・灯りの有無）は、窓の中の部屋の計算（uber.js の GLASS）と同じ式で決める
import * as T from '../../lib/three.module.min.js';
import { U, uber, SHADOW } from '../uber.js';
import { rng } from './cutwork.js'; import { Inside } from './inside.js'; import { Deck } from './deck.js';

export const V3 = p => Array.isArray(p) ? p : [p.x, p.y, p.z], W5 = 5.4, D6 = 6.5, Z = [0, 0, 1];
const fr = x => x - Math.floor(x), { min, max, abs, floor, round, hypot, PI, sin, cos } = Math, clamp = (x, a, b) => min(b, max(a, x));
// uber.js の h33 と同じ乱数（窓の中に見えていた部屋の、壁の色・灯り・ブラインドと合わせる）
const h33 = (x, y, z) => { let a = fr(x * .1031), b = fr(y * .1030), c = fr(z * .0973); const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33); a += d; b += d; c += d;
  return [fr((a + b) * c), fr((a + a) * b), fr((b + a) * a)]; };
// 光線が通り抜けてよい物（部屋の広さを測るとき）
const PASS = new Set(['column', 'furn', 'equip', 'rail', 'pipe', 'plant', 'sign', 'light', 'frame', 'louver', 'stair', 'panel', 'fence', 'other', 'steel']);

// ── 形を足していく置き場。長さは m。uv も m（目地と模様がそのまま合う）
export class Geo {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.mat = []; this.idx = []; }
  get size() { return this.idx.length; }
  // o から a の向きに la、b の向きに lb の四角（表は a×b の側）
  face(o, a, b, la, lb, m, s = 0, t = 0) { const P = this.pos, k = P.length / 3, x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
    for (const [i, j] of [[0, 0], [la, 0], [la, lb], [0, lb]]) { P.push(o[0] + a[0] * i + b[0] * j, o[1] + a[1] * i + b[1] * j, o[2] + a[2] * i + b[2] * j); this.nor.push(x, y, z);
    this.uv.push(s + i, t + j); this.mat.push(m); } this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  // 枠 F（u = 壁に沿う向き、v = 奥へ、z = 上）の箱。sk = 作らない面（L −u、R +u、F 手前、K 奥、T 上、B 下）、m = 材質、または面ごとの材質 { d, T, B, F, K, L, R }
  box(F, u0, v0, z0, u1, v1, z1, m, sk = '') {
    if (u1 - u0 < 1e-4 || v1 - v0 < 1e-4 || z1 - z0 < 1e-4) return; const a = F.t, b = F.b, na = [-a[0], -a[1], 0], nb = [-b[0], -b[1], 0], du = u1 - u0, dv = v1 - v0, dz = z1 - z0,
      M = k => typeof m === 'object' ? m[k] ?? m.d : m, X = (u, v, z) => [...F.X(u, v), z];
    if (!sk.includes('R')) this.face(X(u1, v0, z0), b, Z, dv, dz, M('R'), v0, z0); if (!sk.includes('L')) this.face(X(u0, v1, z0), nb, Z, dv, dz, M('L'), -v1, z0);
      if (!sk.includes('K')) this.face(X(u1, v1, z0), na, Z, du, dz, M('K'), -u1, z0); if (!sk.includes('F')) this.face(X(u0, v0, z0), a, Z, du, dz, M('F'), u0, z0);
    if (!sk.includes('T')) this.face(X(u0, v0, z1), a, b, du, dv, M('T'), u0, v0); if (!sk.includes('B')) this.face(X(u0, v1, z0), a, nb, du, dv, M('B'), u0, -v1);
  }
  // 行列 M の置き方で、大きさ x × y × z の箱（中心が原点）
  obox(M, x, y, z, m, open = 0) {      // open: 1 = 底の面なし、2 = 左右の面もなし
    const e = M.elements, A = [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]], c = [e[12], e[13], e[14]], H = [x / 2, y / 2, z / 2], neg = v => [-v[0], -v[1], -v[2]];
    for (let k = 0; k < 3; k++) for (const s of [1, -1]) { if (open && (k === 2 && s < 0 || open > 1 && k === 0)) continue; const i = (k + 1) % 3, j = (k + 2) % 3, n = A[k], a = s > 0 ? A[i] : neg(A[i]),
    o = c.map((v, q) => v + n[q] * s * H[k] - a[q] * H[i] - A[j][q] * H[j]); this.face(o, a, A[j], H[i] * 2, H[j] * 2, m); } }
  // p から q への丸い管（k 角）
  pipe(p, q, r, m, k = 8, cap = false) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = hypot(...d) || 1, w = d.map(v => v / l), a = abs(w[2]) < .9 ? [w[1], -w[0], 0] : [1, 0, 0], la = hypot(...a), e = a.map(v => v / la),
      f = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]], k0 = this.pos.length / 3;
    for (let i = 0; i <= k; i++) { const t = i / k * 2 * PI, c = cos(t), s = sin(t), n = [0, 1, 2].map(j => e[j] * c + f[j] * s);
      for (const [o, v] of [[p, 0], [q, l]]) { this.pos.push(o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r); this.nor.push(...n); this.uv.push(t * r, v); this.mat.push(m); } }
      for (let i = 0; i < k; i++) { const b = k0 + i * 2; this.idx.push(b, b + 2, b + 3, b, b + 3, b + 1); }
    if (cap) for (const [o, s] of [[p, -1], [q, 1]]) {
      const b = this.pos.length / 3; for (let i = 0; i < k; i++) { const t = i / k * 2 * PI * s, c = cos(t), g = sin(t); this.pos.push(...[0, 1, 2].map(j => o[j] + (e[j] * c + f[j] * g) * r));
      this.nor.push(...w.map(v => v * s)); this.uv.push(c * r, g * r); this.mat.push(m); } for (let i = 1; i + 1 < k; i++) this.idx.push(b, b + i, b + i + 1); }
  }
  // 描くための形（材質の番号は aMat。uber.js の頂点の決まりに合わせる）
  mesh() { const n = this.pos.length / 3, g = new T.BufferGeometry(), M = new Uint16Array(n * 2); for (let i = 0; i < n; i++) M[i * 2] = this.mat[i];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('aMat', new T.BufferAttribute(M, 2)); g.setAttribute('aU', new T.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aL', new T.BufferAttribute(new Uint16Array(n * 2), 2, true)); g.setIndex(this.idx); return g; }
}
const mx = (x, y, z, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'ZYX')), new T.Vector3(1, 1, 1));

// ── 家具。床に置いたときの形（原点 = 床の上の中心、y の − 側が正面）。重さは kg
const KIT = {
  desk(g, m) { const w = 1.5, d = .56; g.obox(mx(0, 0, .725), w, d, .03, m('top'));
    for (const x of [-w / 2 + .05, w / 2 - .05]) { g.obox(mx(x, 0, .03), .045, d - .04, .03, m('leg')); g.obox(mx(x, .05, .37), .045, .07, .68, m('leg'));
    g.obox(mx(x, 0, .695), .045, d - .06, .03, m('leg')); } g.obox(mx(0, .2, .5), w - .16, .015, .3, m('panel')); return 24; },
  long(g, m) { const w = 1.6, d = .45; g.obox(mx(0, 0, .715), w, d, .028, m('wood')); g.obox(mx(0, .02, .58), w - .12, d - .12, .012, m('leg'));
    for (const x of [-w / 2 + .08, w / 2 - .08]) { for (const y of [-.17, .17]) g.pipe([x, y, 0], [x, y, .7], .014, m('chrome'), 6); g.obox(mx(x, 0, .1), .02, .34, .02, m('chrome')); }
    g.obox(mx(0, .19, .5), w - .16, .012, .26, m('panel')); return 16; },
  task(g, m) { g.obox(mx(0, 0, .46), .47, .46, .06, m('cloth')); g.obox(mx(0, -.02, .425), .4, .38, .03, m('dark')); g.obox(mx(0, .235, .78, -.14), .43, .05, .46, m('cloth'));
    g.obox(mx(0, .25, .55, -.14), .07, .03, .2, m('dark')); g.pipe([0, 0, .1], [0, 0, .42], .028, m('chrome'), 8);
    for (let i = 0; i < 5; i++) { const a = i / 5 * 2 * PI; g.obox(mx(cos(a) * .15, sin(a) * .15, .085, 0, .14, a), .3, .045, .03, m('dark'));
    g.pipe([cos(a) * .29 - sin(a) * .02, sin(a) * .29 + cos(a) * .02, .03], [cos(a) * .29 + sin(a) * .02, sin(a) * .29 - cos(a) * .02, .03], .03, m('dark'), 8, true); }
    for (const x of [-.26, .26]) { g.obox(mx(x, .02, .66), .045, .24, .025, m('dark')); g.obox(mx(x, .05, .55), .03, .04, .2, m('dark')); } return 11; },
  school(g, m) { for (const x of [-.19, .19]) { g.pipe([x, -.17, 0], [x, -.15, .43], .011, m('chrome'), 6); g.pipe([x, .21, 0], [x, .17, .43], .011, m('chrome'), 6);
    g.pipe([x, .17, .43], [x, .235, .8], .011, m('chrome'), 6); g.pipe([x, -.15, .43], [x, .17, .43], .011, m('chrome'), 6); } g.obox(mx(0, 0, .445), .4, .39, .014, m('ply'));
    g.obox(mx(0, .215, .71, -.16), .4, .014, .2, m('ply')); return 4.5; },
  monitor(g, m) { g.obox(mx(0, 0, .33), .56, .022, .335, m('dark')); g.obox(mx(0, -.0125, .335), .535, .003, .3, m('screen')); g.obox(mx(0, .03, .24), .06, .02, .2, m('dark'));
    g.obox(mx(0, .02, .007), .22, .17, .014, m('dark')); return 4.2; },
  keys(g, m) { g.obox(mx(0, 0, .011, .05), .44, .13, .016, m('gray')); for (let i = 0; i < 4; i++) g.obox(mx(0, -.045 + i * .028, .021, .05), .415, .021, .006, m('white'));
    g.obox(mx(.29, 0, .014), .058, .1, .028, m('dark')); return .7; },
  tower(g, m) { g.obox(mx(0, 0, .2), .18, .42, .4, m('dark')); g.obox(mx(0, -.212, .2), .165, .006, .37, m('gray')); g.obox(mx(0, -.216, .33), .14, .004, .04, m('dark')); return 8; },
  shelf(g, m) { const w = .9, d = .3, h = 1.86; for (const x of [-w / 2 + .012, w / 2 - .012]) g.obox(mx(x, 0, h / 2), .024, d, h, m('gray'));
    for (let i = 0; i < 6; i++) g.obox(mx(0, 0, .05 + i * .36), w - .05, d - .01, .022, m('gray')); g.obox(mx(0, d / 2 - .004, h / 2), w - .04, .006, h - .04, m('gray')); return 32; },
  books(g, m, q) { let x = -.42; const C = ['b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6'];
    while (x < .38) { const w = .016 + q() * .034, h = .2 + q() * .1, d = .15 + q() * .07; if (q() < .08) { x += .05 + q() * .08; continue; } const le = q() < .06 ? .22 : 0;
    g.obox(mx(x + w / 2, .13 - d / 2, h / 2, 0, le), w - .002, d, h, m(C[q() * 7 | 0]), 1 + !!g.far); // 表紙の箱に隠れて見えない中身と、棚板に載る底の面は作らない（図書館では棚だけで 50 万枚を超え、1 コマの半分を占めた）
    x += w + (le ? .06 : 0); } return 12; },
  stack(g, m, q) { let z = 0; for (let i = 0; i < 5; i++) {
    const h = .015 + q() * .03; g.obox(mx(q() * .03, q() * .03, z + h / 2, 0, 0, q() * .5), .15 + q() * .06, .21 + q() * .06, h, m(['b0', 'b2', 'b3', 'paper', 'b5'][i])); z += h; } return 2.5; },
  cabinet(g, m) { g.obox(mx(0, 0, .54), .9, .42, 1.08, m('gray'));
    for (const x of [-.225, .225]) { g.obox(mx(x, -.213, .55), .436, .008, 1.02, m('white')); g.obox(mx(x * .16, -.222, .6), .012, .012, .12, m('chrome')); } return 38; },
  locker(g, m) { g.obox(mx(0, 0, .9), .9, .5, 1.8, m('gray'));
    for (const x of [-.3, 0, .3]) { g.obox(mx(x, -.253, .92), .286, .008, 1.7, m('white')); for (let i = 0; i < 4; i++) g.obox(mx(x, -.259, 1.52 + i * .03), .16, .003, .009, m('dark'));
    g.obox(mx(x + .11, -.262, .95), .02, .015, .1, m('chrome')); } return 46; },
  board(g, m) { g.obox(mx(0, 0, 1.32), 1.8, .03, 1.2, m('chrome')); g.obox(mx(0, -.016, 1.32), 1.75, .004, 1.15, m('gloss')); g.obox(mx(0, -.05, .71), 1.6, .08, .015, m('chrome'));
    for (const x of [-.8, .8]) { g.obox(mx(x, 0, .38), .035, .035, .75, m('chrome')); g.obox(mx(x, 0, .06), .04, .56, .035, m('chrome'));
    for (const y of [-.26, .26]) g.pipe([x - .015, y, .03], [x + .015, y, .03], .03, m('dark'), 8, true); } return 22; },
  lectern(g, m) { g.obox(mx(0, 0, .5), .8, .5, 1, m('wood')); g.obox(mx(0, -.02, 1.02, .12), .86, .56, .03, m('wood')); g.obox(mx(0, .12, 1.14, -.2), .3, .02, .2, m('dark')); return 34; },
  stand(g, m) { for (const s of [-1, 1]) for (let i = 0; i < 6; i++) g.obox(mx(0, s * .13, .08 + i * .36), .9, .25, .022, m('gray')); g.obox(mx(0, 0, 1.03), .9, .02, 2.06, m('gray'));
    for (const x of [-.45, .45]) g.obox(mx(x, 0, 1.05), .025, .54, 2.1, m('ply')); g.obox(mx(0, 0, 2.11), .93, .56, .025, m('ply')); return 60; },
  table(g, m) { g.obox(mx(0, 0, .71), 1.8, .9, .035, m('wood')); for (const x of [-.8, .8]) for (const y of [-.36, .36]) g.obox(mx(x, y, .35), .05, .05, .7, m('leg')); return 30; },
  // 大教室の作り付けの机（1.6 m）と、はね上げのいす（3 人ぶん）
  hdesk(g, m) { g.obox(mx(0, 0, .72), 1.6, .38, .03, m('ply')); g.obox(mx(0, -.17, .40), 1.6, .02, .62, m('wood')); for (const x of [-.78, .78]) g.obox(mx(x, 0, .36), .03, .34, .70, m('gray'));
    g.obox(mx(0, 0, .60), 1.5, .28, .012, m('gray')); return 22; },
  hseat(g, m) { for (const x of [-.53, 0, .53]) { g.obox(mx(x, .20, .66, -.14), .46, .035, .50, m('ply')); g.obox(mx(x, .178, .68, -.14), .40, .02, .40, m('cloth'));
    g.obox(mx(x, .10, .47, 1.15), .44, .40, .05, m('cloth')); } g.obox(mx(0, .18, .40), 1.55, .05, .05, m('dark')); for (const x of [-.72, .72]) g.obox(mx(x, .18, .2), .05, .08, .4, m('dark')); return 21; },
  round(g, m) { g.pipe([0, 0, .7], [0, 0, .73], .42, m('white'), 20, true); g.pipe([0, 0, .02], [0, 0, .7], .035, m('chrome'), 8); g.pipe([0, 0, 0], [0, 0, .025], .24, m('chrome'), 16, true); return 14; },
  wood(g, m) { for (const x of [-.19, .19]) { g.obox(mx(x, -.18, .22), .03, .03, .44, m('wood')); g.obox(mx(x, .2, .41, -.06), .03, .03, .82, m('wood')); }
    g.obox(mx(0, 0, .445), .42, .41, .03, m('cloth')); g.obox(mx(0, .215, .72, -.06), .4, .02, .15, m('wood')); return 5; },
  bed(g, m) { g.obox(mx(0, 0, .2), 1, 2, .3, m('wood')); g.obox(mx(0, 0, .43), .97, 1.95, .18, m('white')); g.obox(mx(0, -.25, .54), 1.02, 1.42, .07, m('cloth'));
    g.obox(mx(0, .78, .56), .6, .36, .11, m('white')); g.obox(mx(0, .98, .5), 1, .04, .85, m('wood')); return 45; },
  sofa(g, m) { g.obox(mx(0, 0, .25), 1.7, .75, .3, m('cloth')); g.obox(mx(0, .32, .56, -.12), 1.7, .16, .5, m('cloth')); for (const x of [-.86, .86]) g.obox(mx(x, 0, .36), .14, .78, .5, m('cloth')); return 38; },
  box(g, m) { g.obox(mx(0, 0, .15), .42, .32, .3, m('card')); g.obox(mx(0, 0, .3005), .06, .325, .002, m('paper')); return 5; },
  bin(g, m) { g.pipe([0, 0, 0], [0, 0, .34], .13, m('gray'), 12, true); return 1.2; },
  plant(g, m, q) { g.pipe([0, 0, 0], [0, 0, .3], .15, m('white'), 12, true); g.pipe([0, 0, .3], [.02, 0, .95], .014, m('bark'), 5);
    for (let i = 0; i < 34; i++) { const a = q() * 6.28, h = .55 + q() * .75, r = .1 + q() * .24; g.obox(mx(cos(a) * r, sin(a) * r, h, q() * 1.6 - .8, q() * 1.6 - .8, a), .19, .08, .003, m('leaf')); } return 9; },
  lamp(g, m) { g.obox(mx(0, 0, .035), 1.27, .2, .05, m('white')); for (const y of [-.06, .06]) g.pipe([-.6, y, -.004], [.6, y, -.004], .0135, m('tube'), 8);
    for (const x of [-.61, .61]) g.obox(mx(x, 0, .003), .03, .19, .035, m('white')); return 4; },
  cass(g, m) { g.obox(mx(0, 0, .14), .84, .84, .28, m('galv')); g.obox(mx(0, 0, -.01), .95, .95, .025, m('white')); g.obox(mx(0, 0, -.024), .5, .5, .004, m('gray'));
    for (let k = 0; k < 4; k++) g.obox(mx(sin(k * PI / 2) * .36, cos(k * PI / 2) * .36, -.024, 0, 0, k * PI / 2), .56, .05, .004, m('dark')); return 24; },
  proj(g, m) { g.obox(mx(0, 0, .07), .42, .32, .13, m('white')); g.pipe([.1, -.165, .07], [.1, -.15, .07], .035, m('dark'), 12, true); g.pipe([0, 0, .13], [0, 0, .7], .02, m('white'), 8); return 5; },
  slat(g, m) { for (let i = 0; i < 10; i++) g.obox(mx(0, 0, -.05 - i * .1, .95), 1.3, .034, .003, m('blind')); for (const x of [-.5, .5]) g.obox(mx(x, 0, -.5), .004, .004, 1, m('white')); return .8; },
  cable(g, m, q) { let p = [0, 0, 0], a = q() * 6.28; for (let i = 0; i < 6; i++) { const w = .035 * i, n = [p[0] + cos(a) * w * .6, p[1] + sin(a) * w * .6, p[2] - .166];
    g.pipe(p, n, .0075, m('black'), 5); p = n; a += (q() - .5) * 1.4; } return .3; },
  strip(g, m) { g.obox(mx(.6, 0, -.012), 1.2, .024, .024, m('white')); return .2; }
};
// 家具の色（構内の材質の表から選ぶ）
const TONE = { top: 'fi_top_w', leg: 'of_steel', panel: 'fi_grayl', wood: 'fi_maple', ply: 'fi_honey', chrome: 'alu_l', cloth: 'fi_navyp', dark: 'fi_dark', gray: 'of_steel', white: 'fi_white',
  screen: 'black', paper: 'fi_paper', gloss: 'white', galv: 'galv', tube: 'fi_white', black: 'black', blind: 'blind', b0: 'fi_navyp', b1: 'fi_orange', b2: 'of_paper', b3: 'fi_woodd', b4: 'of_blue',
  b5: 'fi_sheet', b6: 'fi_dark', card: 'b1_ply', bark: 'fi_woodd', leaf: 'plant' };

// 同じ形の家具を 1 回の描画にまとめる
class Kit {
  constructor(map, cut) { this.map = map; this.cut = cut; this.T = new Map(); this.mat = uber({ uv: new T.Vector3(0, 0, 1), room: true }); this.dirty = new Set(); }
  type(k) {
    let t = this.T.get(k); if (t) return t; const [b, v = 1] = k.split('#'), g = new Geo(), mass = KIT[b](g, s => this.cut.mat(TONE[s] || s), rng(v * 71 + b.length)), geo = g.mesh();
      geo.computeBoundingBox(); const B = geo.boundingBox, c = B.getCenter(new T.Vector3()), h = B.getSize(new T.Vector3()).multiplyScalar(.5); geo.translate(-c.x, -c.y, -c.z);
    t = { k, geo, c, h: [max(.02, h.x), max(.02, h.y), max(.02, h.z)], mass, L: [], cap: 0, o: null }; this.grow(t, 48); this.T.set(k, t); return t;
  }
  grow(t, n) { const o = new T.InstancedMesh(t.geo, this.mat, n), old = t.o; o.name = 'fx_room_' + t.k; o.frustumCulled = false; o.renderOrder = 1; o.castShadow = !/keys|cable|strip|slat|lamp|books/.test(t.k);
    o.receiveShadow = true; o.count = 0; o.instanceMatrix.setUsage(T.DynamicDrawUsage); if (old) { o.instanceMatrix.array.set(old.instanceMatrix.array); o.count = old.count; this.map.root.remove(old);
    old.dispose(); } t.o = o; t.cap = n; this.map.root.add(o); if (/^books/.test(t.k)) this.split(t, n); }
  // 本は数が多い（図書館で 1,000 段を超える）ので、t.o は置き場だけにして、カメラに写る分を毎コマ選んで描く。遠い段は、左右の面のない軽い形
  split(t, n) {
    t.o.visible = false; if (!t.far) { const [b, v] = t.k.split('#'), g = new Geo(); g.far = true; KIT[b](g, s => this.cut.mat(TONE[s] || s), rng(v * 71 + b.length)); t.far = g.mesh(); t.far.translate(-t.c.x, -t.c.y, -t.c.z); }
    t.see = [t.geo, t.far].map((g, i) => { const o = new T.InstancedMesh(g, this.mat, n), old = t.see?.[i]; o.name = 'fx_room_' + t.k; o.frustumCulled = false; o.renderOrder = 1; o.receiveShadow = true; o.count = 0; o.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if (old) { this.map.root.remove(old); old.dispose(); } this.map.root.add(o); return o; }); this.moved = true;
  }
  look(cam) {
    if (!cam) return; const M = this.vm ||= new T.Matrix4(), N = this.vn ||= new T.Matrix4(), F = this.fr ||= new T.Frustum(), S = this.sp ||= new T.Sphere(new T.Vector3(), 1.2); let any = false; for (const t of this.T.values()) if (t.see && t.L.length) any = true; if (!any) return;
    cam.updateMatrixWorld(); N.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (!this.moved && N.equals(M)) return; M.copy(N); this.moved = false; F.setFromProjectionMatrix(N); const e = cam.position, c = S.center;
    for (const t of this.T.values()) { if (!t.see) continue; const A = t.o.instanceMatrix.array, V = t.see, n = [0, 0]; for (const it of t.L) { if (!it.live) continue; const k = it.i * 16; c.set(A[k + 12], A[k + 13], A[k + 14]); if (!F.intersectsSphere(S)) continue;
      const f = c.distanceToSquared(e) > 200 ? 1 : 0, B = V[f].instanceMatrix.array, j = n[f]++ * 16; for (let i = 0; i < 16; i++) B[j + i] = A[k + i]; }
      for (const f of [0, 1]) { V[f].count = n[f]; V[f].visible = n[f] > 0; if (n[f]) { V[f].instanceMatrix.clearUpdateRanges(); V[f].instanceMatrix.addUpdateRange(0, n[f] * 16); V[f].instanceMatrix.needsUpdate = true; } } }
  }
  // 床の上の点 (x, y, z) に、向き a で置く。M を渡せば、その行列（形の中心の置き方）のまま
  put(k, x, y, z, a = 0, tag = null, M = null) { const t = this.type(k); if (t.L.length >= t.cap) this.grow(t, t.cap * 2);
    const i = t.L.length, m = M || mx(x, y, z, 0, 0, a).multiply(new T.Matrix4().makeTranslation(t.c.x, t.c.y, t.c.z)), it = { t, i, m, live: true, tag }; t.L.push(it); t.o.count = i + 1; this.set(it); return it; }
  set(it) { if (it.own) { it.own.set(it); return; } it.t.o.instanceMatrix.array.set(it.m.elements, it.i * 16); this.dirty.add(it.t); if (it.t.see) this.moved = true; }
  hide(it) { it.live = false; it.m.makeScale(0, 0, 0); this.set(it); }
  flush() { for (const t of this.dirty) t.o.instanceMatrix.needsUpdate = true; this.dirty.clear(); }
  clear() { for (const t of this.T.values()) { t.L.length = 0; t.o.count = 0; if (t.see) for (const o of t.see) { o.count = 0; o.visible = false; } } }
}

// ── 舞う紙と本。式で飛ばし、床で止める（剛体にしない）
const FLY = 640, BASE = /^(desk|table|shelf|stand|cabinet|round|hdesk|lectern|school)/, ONTOP = /^(monitor|keys|stack|books|tower)/;
class Fly {
  constructor(map) {
    this.map = map; this.n = 0; const g = new T.InstancedBufferGeometry(), b = new T.BoxGeometry(1, 1, 1, 3, 1, 1); for (const k of ['position', 'normal']) g.setAttribute(k, b.attributes[k]);
      g.setIndex(b.index); for (const k of ['aP', 'aV', 'aR', 'aC', 'aS']) { const a = new T.InstancedBufferAttribute(new Float32Array(FLY * 4), 4); a.setUsage(T.DynamicDrawUsage);
      g.setAttribute(k, a); this[k] = a; } g.instanceCount = 0; g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6); this.g = g;
    const u = this.u = { uT: { value: 0 } }; for (const k of ['uSh', 'uShM', 'uFsh', 'uFshM', 'uSmS', 'uSmM', 'uSmOn', 'uSunD', 'uSunC', 'uAmbU', 'uAmbD', 'uHaze']) u[k] = U[k];
    const m = new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, vertexShader: /* glsl */`
attribute vec4 aP, aV, aR, aC, aS; uniform float uT; varying vec3 vP, vN, vC; varying float vD;
mat3 rot(vec3 a, float t){ float c=cos(t), s=sin(t), k=1.-c; return mat3(a.x*a.x*k+c,a.x*a.y*k+a.z*s,a.x*a.z*k-a.y*s, a.x*a.y*k-a.z*s,a.y*a.y*k+c,a.y*a.z*k+a.x*s, a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,a.z*a.z*k+c); }
void main(){ float t0=uT-aP.w, t=clamp(t0,0.,aC.w), th=aR.w, tz=aV.w, e=1.-exp(-t/th), ez=1.-exp(-t/tz); vec3 c=aP.xyz+vec3(aV.xy*th*e,(aV.z+9.81*tz)*tz*ez-9.81*tz*t);
 float left=aC.w-t, fl=smoothstep(0.,.35,left), pa=step(tz,.5); c.xy+=pa*.30*min(1.,t)*vec2(sin(t*(2.1+2.*aR.x)+aR.y*40.),cos(t*(1.7+2.*aR.z)+aR.x*40.))*mix(.6,1.,fl); // 紙はゆらゆら落ちる
 vec3 ax=normalize(aR.xyz-.5+1e-3); mat3 M=rot(vec3(0.,0.,1.),aR.x*6.28)*rot(ax,mix(sin(t*(3.+3.*aR.y)+aR.z*30.)*1.1+t*(1.+aR.x*2.),t*(5.+9.*aR.y),1.-pa)*fl); vec3 q=position*aS.xyz;
   q.z+=pa*(.02+.035*aR.z)*(1.-pow(abs(position.x)*2.,2.))*(.4+fl); if(t0<=0.&&aP.w>0.) q*=0.;
 vP=c+M*q; vN=M*normal; vC=aC.rgb; vec4 v=viewMatrix*vec4(vP,1.); vD=length(v.xyz); gl_Position=projectionMatrix*v; }`, fragmentShader: /* glsl */`
varying vec3 vP, vN, vC; varying float vD; uniform vec3 uSunD, uSunC, uAmbU, uAmbD; uniform vec4 uHaze; ${SHADOW}
void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float s=dot(n,uSunD); vec3 L=mix(uAmbD,uAmbU,n.z*.5+.5)*.62+uSunC*(max(s,0.)+.25*max(-s,0.))*sunS(vP+n*.02);
  gl_FragColor=vec4(vC*L*.3183,1.); gl_FragColor.rgb=mix(uHaze.rgb,gl_FragColor.rgb,exp(-vD*uHaze.w));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }); const o = this.o = new T.Mesh(g, m); o.frustumCulled = false; o.name = 'fx_paper'; o.visible = false; map.root.parent.add(o);
  }
  // 紙 1 枚・本 1 冊。k = 'paper' | 'book'
  add(p, v, q, k, z) {
    const i = this.n; if (i >= FLY) return; this.n++; const book = k === 'book', tz = book ? 3 : .10 + q() * .06, th = book ? 2.4 : .28 + q() * .32, t0 = this.u.uT.value; let t = .05;
      const h = t => p[2] + (v[2] + 9.81 * tz) * tz * (1 - Math.exp(-t / tz)) - 9.81 * tz * t; const ex = p[0] + v[0] * th * .95, ey = p[1] + v[1] * th * .95,
      f = z ?? this.map.col.floor(ex, ey, p[2] + max(0, v[2]) * .3 + .3, 60)?.z ?? p[2] - 1.5; while (h(t) > f + .012 && t < 30) t += t < 2 ? .02 : .08;
    this.aP.array.set([...p, max(1e-4, t0)], i * 4); this.aV.array.set([...v, tz], i * 4); this.aR.array.set([q(), q(), q(), th], i * 4);
      const c = book ? [[.06, .09, .2], [.45, .12, .07], [.6, .57, .5], [.09, .17, .1], [.2, .2, .21]][q() * 5 | 0] : q() < .85 ? [.78, .77, .73] : [.72, .62, .35];
      this.aC.array.set([...c, t], i * 4); this.aS.array.set(book ? [.15 + q() * .05, .21 + q() * .05, .015 + q() * .025, 0] : [.297, .21, .0012, 0], i * 4); this.end = max(this.end || 0, t0 + t);
      for (const a of [this.aP, this.aV, this.aR, this.aC, this.aS]) a.needsUpdate = true; this.g.instanceCount = this.n; this.o.visible = true;
  }
  reset() { this.n = 0; this.end = 0; this.g.instanceCount = 0; this.o.visible = false; }
}

// ── 部屋の種類ごとの作り。d = 部屋の奥行き、co = 廊下の幅、fl = 床、open = 間仕切りなし（奥まで 1 つの部屋）
const USE = {
  lab: { d: D6, co: 2.3, fl: 'mu_carpet1' }, office: { d: D6, co: 2.3, fl: 'mu_carpet1' }, class: { d: D6, co: 2.6, fl: 'floor_l' }, dorm: { d: D6, co: 1.8, fl: 'fi_honey' },
    lib: { open: 13.5, fl: 'mu_carpet' }, cafe: { open: 13.5, fl: 'floor_l' }, lobby: { open: 13.5, fl: 'floor_t' }, pass: { open: 6, fl: 'floor_l' }, gym: { open: 14, fl: 'wood', bare: 1 },
    hall: { open: 14, fl: 'mu_carpet1' }, plain: { d: D6, co: 2.3, fl: 'floor_l' }
};

export class Rooms {
  constructor(map, cut, phys = null) {
    this.map = map; this.cut = cut; this.phys = phys; cut.rooms = this; this.kit = new Kit(map, cut); this.fly = null; this.H = []; this.done = new Map(); this.lamps = []; this.swing = [];
      this.zone = []; this.soft = []; /* 光だけに使う範囲（計算の部屋も足す所） */ this.f = {}; this.t = 0; this.bldg = {};
      this.deck = null; this.ready = Promise.all([fetch(new URL('../../data/fx/bldg.json', import.meta.url)).then(r => r.json()), Deck.load()]).then(([j, d]) => { this.bldg = j; this.deck = d; }).catch(e => console.warn('棟の階の高さの表が読めない: ' + e.message));
    const tb = new T.BoxGeometry(1.19, .026, .02), g = new T.BufferGeometry(), tp = tb.attributes.position.array, tn = tp.length / 3, tq = new Float32Array(tn * 6), ti = [];
      for (let k = 0; k < 2; k++) { for (let i = 0; i < tn; i++) tq.set([tp[i * 3], tp[i * 3 + 1] + (k ? .06 : -.06), tp[i * 3 + 2]], (k * tn + i) * 3);
      for (const i of tb.index.array) ti.push(i + k * tn); } g.setAttribute('position', new T.BufferAttribute(tq, 3)); g.setIndex(ti);
      const o = this.glow = new T.InstancedMesh(g, new T.MeshBasicMaterial({ color: 0xffffff }), 256); o.name = 'fx_glow'; o.frustumCulled = false; o.count = 0; o.setColorAt(0, new T.Color(1, 1, 1));
      o.visible = false; map.root.add(o); this.warm = {};
  }
  on(k, f) { (this.f[k] ||= []).push(f); } emit(k, e) { for (const f of this.f[k] || []) f(e); }
  // 本物の室内（inside.js）を読む。演出を初めて選んだときに呼ぶ（show.js）。無くても、計算の部屋だけで動く
  async load() { try { this.inside = await Inside.load(this.map, this.cut); } catch (e) { console.warn('本物の室内を読めない: ' + e.message); } return this; }
  // 明るさと色が近い材質を、表から探す
  tint(r, g, b, ro = .7) { const k = [r, g, b].map(v => v.toFixed(2)).join(); if (this.warm[k]) return this.warm[k]; const A = this.map.J.table; let best = 0, bd = 9;
    for (let i = 0; i < A.length / 16; i++) { const o = i * 16; if (A[o + 4] > .1 || A[o + 8] > 0 || A[o + 5] > 1.5 || A[o + 15] >= 1) continue;
    const d = abs(A[o] - r) + abs(A[o + 1] - g) + abs(A[o + 2] - b) + abs(A[o + 3] - ro) * .12; if (d < bd) { bd = d; best = i; } } return this.warm[k] = best; }

  // ── どの棟の、どの部分か
  part(x, y, z, each = false) {
    let best = null, ba = 1e9; for (const [k, L] of Object.entries(this.bldg)) {
      if (k === '_') continue; for (const p of L) { if (p.each && !each) break; const dx = x - p.c[0], dy = y - p.c[1], a = (p.a || 0) * PI / 180, u = dx * cos(a) + dy * sin(a), v = -dx * sin(a) + dy * cos(a),
      in_ = p.R ? hypot(dx, dy) < p.R + .5 : abs(u) < p.h[0] + .7 && abs(v) < p.h[1] + .7; if (!in_ || z < p.fl[0] - 1.2 || z > p.rf + .6) continue;
      if (p.court && x > p.court[0] && x < p.court[2] && y > p.court[1] && y < p.court[3]) continue; const A = p.R ? 3 * p.R * p.R : 4 * p.h[0] * p.h[1];
      if (A < ba) { ba = A; best = { ...p, name: k }; } } } return best;
  }
  // 点が、もう作った部屋（廊下もふくむ）の中か。m = ふちの余裕
  within(x, y, z, m = 0, F = null) { for (const q of this.zone) { if (q.F === F || z < q.z0 || z > q.z1) continue; const u = x * q.F.t[0] + y * q.F.t[1], v = x * q.F.b[0] + y * q.F.b[1] + q.F.w;
    if (u > q.a - m && u < q.b + m && v > q.f - m && v < q.d + m) return q; } return null; }
  // 窓 p（面の向き n）の奥に、もう部屋があるか。同じ向きの面なら幅で、わきや裏の面なら、部屋の広さで見る
  covers(p, n = null) { if (n && this.inside) { const I = this.inside, q = I.find(p[0] - n[0] * .6, p[1] - n[1] * .6, p[2]) || I.find(p[0] + n[0] * .6, p[1] + n[1] * .6, p[2]);      /* 本物の室内が置いてある所と、室内を作り込んだ棟の区画の外（外廊下など）は、奥がそのまま見える */
      if (q ? q.on : I.Z.some(z => z.on && I.gap(z, { x: p[0], y: p[1] }) < 6 && p[2] > z.z[0] - 1 && p[2] < z.z[1] + 1)) return true; }
    return this.zone.some(z => { const u = p[0] * z.F.t[0] + p[1] * z.F.t[1], v = p[0] * z.F.b[0] + p[1] * z.F.b[1] + z.F.w, k = n && abs(n[0] * z.F.n[0] + n[1] * z.F.n[1]) < .7,
    m = k ? .8 : -.1; return p[2] > z.z0 && p[2] < z.z1 && u > z.a - m && u < z.b + m && (k ? v > z.f - .3 && v < z.d + .8 : v > -1.3 && v < 2.4 || abs(v - z.d) < 1); }); }
  // 窓の外はどちら側か: 屋根の下が長く続く側を、中とみなす。→ 外向きの面の向き | null（どちらも外）
  side(c, n) { const q = s => [.8, 2, 3.5, 5].reduce((k, d) => k + this.roofed(c[0] - n[0] * s * d, c[1] - n[1] * s * d, c[2] + .1, 40), 0), a = q(1), b = q(-1);
    return max(a, b) < 2 ? null : a >= b ? n : n.map(v => -v); }
  role(s) { if (!s || s.piece || s.k !== undefined) return 'furn'; const st = s.st, I = st ? st.I : s.o.geometry.index.array, M = st ? st.M : s.o.geometry.attributes.aMat.array;
    if (s.tag === 'room') return 'wall'; return this.map.J.roles[M[I[s.t * 3] * 2 + 1]]; }
  // 柱や家具を通り抜けて、壁かガラスに当たるまでの長さ
  far(o, d, L) { const c = this.map.col; let t = 0; for (let k = 0; k < 14 && t < L; k++) { const h = c.ray({ x: o[0] + d[0] * t, y: o[1] + d[1] * t, z: o[2] }, { x: d[0], y: d[1], z: 1e-7 }, L - t);
    if (!h) return { t: L, hit: false }; t += h.t; const s = h.tree ? null : this.cut.src(h.i), r = h.tree ? 'plant' : this.role(s); if (PASS.has(r)) { t += .015; continue; }
    return { t, hit: true, glass: r === 'glass', room: s?.tag === 'room' }; } return { t: min(t, L), hit: false }; }
  // 上下の面。sg = −1 で床、+1 で天井
  vert(x, y, z, sg, L) { return this.map.col.ray({ x, y, z }, { x: 1e-7, y: 1e-7, z: sg }, L); }
  roofed(x, y, z, L) { return !!this.vert(x, y, z, 1, L); }

  // 棟の中か: 奥と左右の 3 m 先が、壁でさえぎられているか、屋根の下か。ひさしや袖壁の間（上にだけ屋根がある、外の場所）を部屋にしない
  shut(Q, z, D) { return this.roofed(Q[0], Q[1], z, 40) && D.every(d => this.far([Q[0], Q[1], z], d, 3).hit || this.roofed(Q[0] + d[0] * 3, Q[1] + d[1] * 3, z, 40)); }

  // 壁の点 p（外向きの面の向き n）の奥に部屋を作る。もう作ってある所は飛ばす
  ensure({ p, n, r = 2.5 }) {
    const t0 = performance.now(); p = V3(p); n = V3(n); if (this.gone?.some(b => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3])) return null; /* 崩れた棟 */ const c = this.map.col,
      flat = hypot(n[0], n[1]) > .45; let nh; if (flat) { const l = hypot(n[0], n[1]); nh = [n[0] / l, n[1] / l]; }
    const pr = flat ? this.part(p[0] - nh[0] * 1.2, p[1] - nh[1] * 1.2, p[2]) : this.part(p[0], p[1], p[2] - .8);
      if (!flat) { if (!pr || n[2] < 0) return null; const a = (pr.a || 0) * PI / 180, k = (pr.h?.[0] || 1) < (pr.h?.[1] || 1); nh = k ? [cos(a), sin(a)] : [-sin(a), cos(a)]; }
    const b = [-nh[0], -nh[1], 0], t = [-nh[1], nh[0], 0], w = p[0] * nh[0] + p[1] * nh[1] + (flat ? 0 : 4),
      F = { t, b, w, n: nh, X: (u, v) => [t[0] * u + b[0] * (v - w), t[1] * u + b[1] * (v - w)] }, up = p[0] * t[0] + p[1] * t[1];
    // 本物の室内がある所では、それを置く。区画が mix（家具の足りない食堂・図書館）なら、計算の部屋も続けて作り、空いている所だけを補う
    let mix = null; if (this.inside) { const I = this.inside, S = new Set(), Lz = flat ? [p[2], p[2] - r * .7, p[2] + r * .7] : [p[2] - .8, p[2] - 2, p[2] - 3.5, p[2] - 5];
      for (const d of flat ? [.7, 1.3, 2.2, 3.4] : [0]) for (const z of Lz) { const q = I.find(p[0] - nh[0] * d, p[1] - nh[1] * d, z); if (q) S.add(q); }
      if (S.size) { let made = 0, real = false; for (const q of S) { made += this.real(q, F, up, p, r, flat); if (q.mix) mix = q; else real = true; } if (real) { this.light(); return { made, levels: [...S].map(q => q.z[0]), ms: performance.now() - t0, real: true }; } }
      const near = { x: p[0] - nh[0] * 1.2, y: p[1] - nh[1] * 1.2 }; const at = pr || this.part(near.x, near.y, flat ? p[2] : p[2] - .8, true) || this.part(p[0], p[1], p[2], true) || this.part(p[0] + nh[0], p[1] + nh[1], p[2], true); if (!mix && (!at || I.names.has(at.name))) return null; } this.mix = mix;      // 室内を作り込んだ棟では、区画の無い所（中庭・外廊下・屋根裏）に部屋を作らない
    // 壁の厚み: 中が 1 m より広く空く所まで進む
    const D3 = [b, t, [-t[0], -t[1], 0]], thru = (v, z) => { let q = v; for (let k = 0; k < 6; k++) { const x = F.X(up, q), h = this.far([x[0], x[1], z], b, 1.1); if (!h.hit) break; q += h.t + .012; }
      return q; }, vq = flat ? thru(.012, p[2]) + .438 : 4, Q = F.X(up, vq); if (flat && !this.shut(Q, p[2] + .1, D3)) return null;
    // ほかの階では、外の面の位置が違う（引っこんでいる・袖壁の間）。外の面を背にした所まで進む。見つからなければ、その階は作らない
    const deep = z => { let v = thru(.012, z) + .438;
      for (let k = 0; k < 3; k++) { const x = F.X(up, v);
      if (this.shut(x, z, D3) && [0, -1.1, 1.1].some(d => { const y = F.X(up + d, v); return this.far([y[0], y[1], z], [nh[0], nh[1], 0], v + 1.2).hit; })) return v;
      const h = this.far([x[0], x[1], z], b, 6); if (!h.hit) return null; v = thru(v + h.t + .012, z) + .438; } return null; };
    // もうある部屋の割り付けに合わせる: 同じ向きで面の位置が近い部屋か、その点をふくむ部屋（重ねて作らない）
    const same = s => { let c = null, d = 2.4;
      for (const q of this.zone) if (abs(q.s.z0 - s.z0) < .3 && q.F.n[0] * nh[0] + q.F.n[1] * nh[1] > .99 && up + r + W5 > q.a && up - r - W5 < q.b && abs(q.F.w - w) < d) {
      d = abs(q.F.w - w); c = q; } return c || this.within(Q[0], Q[1], s.z0 + 1.2); };
    // 階を選ぶ
    const S = []; if (pr && pr.fl) { const f = [...pr.fl, pr.rf];
      for (let k = 0; k + 1 < f.length; k++) { const R = min(r, 3.6) * .85, o = (z, d) => min(f[k + 1], z + d) - max(f[k], z - d), own = p[2] >= f[k] - .3 && p[2] < f[k + 1] - .3,
      full = own || o(p[2], R) > .6; if (full || o(p[2], r * 1.12) > .1) S.push({ k, own, z0: f[k], z1: f[k + 1], top: k + 2 === f.length, ch: pr.ch || 2.7, lite: !full }); }
      S.sort((a, b) => abs(a.z0 + 1.5 - p[2]) - abs(b.z0 + 1.5 - p[2])); S.length = min(S.length, 4); }
    if (!S.length) { const d = this.vert(Q[0], Q[1], p[2] + .3, -1, 12), e = this.vert(Q[0], Q[1], p[2] + .3, 1, 30); if (!d || !e) return null;
      S.push({ k: 0, z0: p[2] + .3 - d.t, z1: p[2] + .3 + e.t + .2, top: true, ch: min(2.7, e.t + d.t - .5), auto: true }); }
    const use = USE[pr?.use || 'plain'], g = new Geo(), out = { made: 0, levels: S.map(s => s.z0) };
      for (const s of S) { const q = same(s), G = q ? q.F : F; let v = vq; if (q && s.auto) { s.z0 = q.s.z0; s.z1 = q.s.z1; }
      if (flat && !s.own && !s.auto && !q) { v = deep(s.z0 + 1.3); if (v === null) continue; }
      out.made += this.level(g, G, s, q ? Q[0] * G.t[0] + Q[1] * G.t[1] : up, q ? clamp(Q[0] * G.b[0] + Q[1] * G.b[1] + G.w, .3, (use.d || 9) - 1) : v, r, use, pr, flat || !!q, w); }
    if (g.size) { const h = this.cut.add({ pos: g.pos, nor: g.nor, uv: g.uv, mat: g.mat, idx: g.idx }, { tag: 'room' }); this.H.push(h); } this.kit.flush(); this.light(); out.ms = performance.now() - t0; return out;
  }

  // 穴の奥（屋根なら下）が本物の室内か。その区画を返す
  realAt(p, n) { const I = this.inside; if (!I || this.gone?.some(b => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3])) return null; const f = abs(n[2]) < .6; if (!f && n[2] < 0) return null;
    for (const d of f ? [.3, .7, 1.3, 2.2, 3.4] : [.8, 2, 3.5, 5]) { const z = f ? I.find(p[0] - n[0] * d, p[1] - n[1] * d, p[2]) : I.find(p[0], p[1], p[2] - d); if (z && !z.dead) return z; } return null; }
  // 光の入る範囲は、部屋の四角の向きにそろえて取る（斜めの窓の向きで取ると、細長い部屋では、外の地面まで明るくなる）
  along(z, F, C) { if (z.R) return F; const [a, b] = z.cs; let n = null, m = -1; for (const q of [[a, b], [-a, -b], [-b, a], [b, -a]]) { const d = q[0] * F.n[0] + q[1] * F.n[1]; if (d > m) { m = d; n = q; } } if (m > .9999 || m < .5) return F;
    const t = [-n[1], n[0], 0], k = [-n[0], -n[1], 0], w = C[0] * n[0] + C[1] * n[1]; return { t, b: k, n, w, X: (u, v) => [t[0] * u + k[0] * (v - w), t[1] * u + k[1] * (v - w)] }; }
  // 本物の室内の 1 区画を置き、家具を爆風の相手（cell）にする。穴ごとに、光の入る範囲も足す
  real(z, F, up, p, r, flat = true) {
    if (!this.inside.ok(z)) { const g = this.inside.gen; this.inside.fetch(z.b).then(k => { if (k && !z.dead && g === this.inside.gen && !this.gone?.some(b => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3])) { this.real(z, F, up, p, r, flat); this.light(); } }); return 0; }      // まだ読んでいない棟は、読めしだい置く
    const nw = !z.on, on = this.inside.open(z), key = 'inside:' + z.id, C = F.X(up, 0), Q = this.along(z, F, C), uq = C[0] * Q.t[0] + C[1] * Q.t[1], dx = z.c[0] - C[0], dy = z.c[1] - C[1], cu = dx * Q.t[0] + dy * Q.t[1], cv = dx * Q.b[0] + dy * Q.b[1],
      e = d => z.R || abs(z.h[0] * (z.cs[0] * d[0] + z.cs[1] * d[1])) + abs(z.h[1] * (-z.cs[1] * d[0] + z.cs[0] * d[1])), hu = e(Q.t), hv = e(Q.b), z0 = z.z[0], ch = z.ch, s = { k: 0, z0, z1: z.z[1] };
    let c = this.done.get(key); if (!c) { c = { k: 0, a: up - 5, e: up + 5, m: up, rn: [0, .55, 0], z0, zc: z0 + ch + .3, zu: z.z[1], F, s, key, items: on.items, lamps: [], lit: true, back: () => 99, lite: false, paper: 16, real: z }; for (const it of on.items) it.cell = c; this.done.set(key, c); }
    else if (hypot(c.F.X(c.m, 0)[0] - C[0], c.F.X(c.m, 0)[1] - C[1]) > 7) Object.assign(c, { F, a: up - 5, e: up + 5, m: up, paper: 12 });
    const V0 = flat ? 0 : cv - hv - .3, C1 = Q.X(uq, V0); /* 屋根の穴: 区画の端から端までを照らす */ const ZL = z.mix ? this.soft : this.zone; if (!ZL.some(q => q.real === z && q.F.n[0] * Q.n[0] + q.F.n[1] * Q.n[1] > .7 && hypot(q.c[0] - C1[0], q.c[1] - C1[1]) < 9)) ZL.push({ F: Q, z0: z.z[0], z1: z.z[1], a: uq + cu - hu - .3, b: uq + cu + hu + .3, f: V0, d: cv + hv + .2 - V0, w: flat ? .42 : .30, top: !flat, c: [C1[0], C1[1], clamp(p[2], z0 + .8, z.z[1] - .8)], R: 0, s, ch, open: true, real: z, y: 1 });
    return nw ? 1 : 0; }
  // 棟が崩れ始めるとき: 本物の家具と内装を、床の板にのせる（collapse.js が呼ぶ）
  ride(j, fall) { if (!this.inside) return; const name = j.pre.slice(0, -1); for (const [k, c] of this.done) if (c.real?.b === name) { for (const it of c.items) if (it.body) { this.phys?.free(it.body); it.body = null; } this.done.delete(k); } this.inside.ride(name, j, fall); this.zone = this.zone.filter(z => z.real?.b !== name); this.soft = this.soft.filter(z => z.real.b !== name); }

  // 1 階ぶん: 光線で空きの形を測り、足りない床・天井・壁を足して、部屋ごとに家具を置く
  level(g, F, s, up, vq, r, use, pr, flat, w = F.w) {
    const M = k => this.cut.mat(k), { z0, z1 } = s, zu = z1 - .22, zc = min(z0 + s.ch, zu - .32), zs = z0 + 1.3, k0 = floor((up - r - .5) / W5), k1 = floor((up + r + .5) / W5),
      at = (u, v) => [...F.X(u, v), zs], nt = [-F.t[0], -F.t[1], 0], no = [F.n[0], F.n[1], 0], dm = use.open || use.d + use.co + .15;
    const o = at(up, vq), wl = this.far(o, nt, up - k0 * W5), wr = this.far(o, F.t, (k1 + 1) * W5 - up), uL = up - wl.t, uR = up + wr.t; if (uR - uL < .8) return 0;
    // 奥行きの向きの光線（.45 m おき）
    const N = max(2, round((uR - uL) / .45)), du = (uR - uL) / N, L = []; let gl = 0;
      for (let i = 0; i < N; i++) { const u = uL + (i + .5) * du, q = at(u, vq), a = this.far(q, no, flat ? vq + 1.2 : 5), e = this.far(q, F.b, dm - vq); let vb = vq + e.t;
      if (!e.hit) { let lo = vq, hi = vb; const ok = v => { const x = F.X(u, v); return this.roofed(x[0], x[1], zs, 40); };
      if (!ok(hi - .1)) { for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } vb = lo; } }
      for (let v = vq + .5; v < vb; v += .5) { const x = F.X(u, v); if (this.within(x[0], x[1], zs, -.05, F)) { vb = max(vq + .1, v - .3); break; } } /* 別の向きの部屋があれば、その手前まで */ if (a.glass) gl++;
      L.push({ a: u - du / 2, b: u + du / 2, f: a.hit ? vq - a.t : flat ? min(vq, .25) : vq - a.t, e: vb, fw: a.hit, ew: e.hit, gl: a.glass }); }
    const G = []; for (const l of L) { const q = G[G.length - 1]; if (q && abs(q.f - l.f) < .04 && abs(q.e - l.e) < .04 && q.gl === l.gl) q.b = l.b; else G.push({ ...l }); }
      const back = u => (L[clamp(floor((u - uL) / du), 0, N - 1)]).e, front = u => (L[clamp(floor((u - uL) / du), 0, N - 1)]).f;
    // 床と、上の階の床（天井の裏）。いまある面はそのまま使う
    const seen = (u, v, z) => { const x = F.X(u, v), h = this.vert(x[0], x[1], z + 1.1, -1, 1.6); return h && h.n[2] !== 0 && abs(z + 1.1 - h.t - z) < .42 ? (this.cut.src(h.i)?.tag === 'room' ? 2 : 1) : 0; };
    const slab = (z, m, top) => { for (const q of G) { const nu = max(1, round((q.b - q.a) / 1.8)), nv = max(1, round((q.e - q.f) / 1.6)), hu = (q.b - q.a) / nu, hv = (q.e - q.f) / nv, col = [];
      for (let i = 0; i < nu; i++) { const run = []; for (let j = 0; j < nv; j++) { const e = seen(q.a + (i + .5) * hu, q.f + (j + .5) * hv, z); if (e) continue; const l = run[run.length - 1];
      if (l && l[1] === j) l[1] = j + 1; else run.push([j, j + 1]); } col.push(run); }
      for (let i = 0; i < nu;) { let e = i + 1; while (e < nu && JSON.stringify(col[e]) === JSON.stringify(col[i])) e++;
      for (const [a, b] of col[i]) { const v0 = q.f + a * hv - (a === 0 && !q.gl ? .06 : 0), v1 = q.f + b * hv + (b === nv && q.ew ? .06 : 0), u0 = q.a + i * hu - (i === 0 && q === G[0] ? .05 : 0),
      u1 = q.a + e * hu + (e === nu && q === G[G.length - 1] ? .05 : 0); g.box(F, u0, v0, z - .2, u1, v1, z, { d: M('conc_in'), T: m, B: M('conc_in') }, top ? 'T' : ''); } i = e; } } };
    slab(z0, M(use.fl), false); if (!s.top) slab(z1, M(use.fl), false); else this.lid(g, F, G, s, M);
    if (use.bare) return 1;
    // 天井の板、天井の裏の管・ダクト・電線の棚
    const mid = F.X(up, min(vq + 1, back(up) - .3)), ce = this.vert(mid[0], mid[1], zs, 1, zu - zs - .25), hasC = ce && this.cut.src(ce.i)?.tag !== 'room'; const zc1 = hasC ? zs + ce.t : zc;
      if (!hasC) for (const q of G) if (!(ce && this.cut.src(ce.i)?.tag === 'room')) g.box(F, q.a, q.f + (q.gl ? .02 : -.02), zc1, q.b, min(q.e + .02, use.open ? 99 : use.d + use.co + .15),
      zc1 + .018, { d: M('ceil'), T: M('fx_plaster') });
    if (!(ce && this.cut.src(ce.i)?.tag === 'room')) this.above(g, F, uL, uR, zc1 + .02, zu, front, back, use, M);
    // 間仕切りと廊下
    let made = 0; const di = floor(w * .3 + 1e-6), Zn = [], Dr = use.d || 0, deep = u => back(u) > Dr + 1.3; const wallM = q => q < .5 ? this.tint(.60, .59, .55, .8) : this.tint(.42, .38, .33, .75);
    for (let k = k0; k <= k1; k++) {
      const a = max(uL, k * W5), e = min(uR, (k + 1) * W5), m = (a + e) / 2; if (e - a < 1.2) continue; const key = [round(F.w * 2), round(F.n[0] * 9), round(F.n[1] * 9), k, round(z0 * 4)].join();
        const was = this.done.get(key); if (was) { if (was.lite && !s.lite && was.dr) { was.lite = false; was.dr(g); made++; } continue; }
      if (back(m) - front(m) < 1.5) continue; /* 別の向きの部屋が、もうある */ const rn = h33(k, s.k, di),
        c = { k, a, e, m, rn, z0, zc: zc1, zu, F, s, key, items: [], lamps: [], back, lit: rn[0] < .30 + .33 * (U.uLamp.value > .5 ? U.uRoom.value : 0), lite: s.lite }; this.done.set(key, c); made++;
        Zn.push(c); const q = rng(((k * 7919) ^ (s.k * 104729) ^ (di * 31)) | 0), wm = wallM(rn[1]);
      if (use.open) { c.dr = g => this.dressOpen(g, c, front, back, use, pr, q, M); if (!s.lite) c.dr(g); continue; }
      const f = front(m), bk = min(back(m), Dr);
      for (const [u, end] of [[k * W5, k === k0], [(k + 1) * W5, true]]) if (u > uL + .3 && u < uR + .02 && (u > k * W5 + .1 || end || true)) {
        if (u === k * W5 && k > k0) continue; g.box(F, u - .06, front(u - .1) - (front(u) < .2 ? 0 : .02), z0, u + .06, min(back(u), Dr + .06), zu, wm, 'TB');
        g.box(F, u - .064, front(u) + .02, z0, u + .064, min(back(u), Dr), z0 + .07, M('fi_dark'), 'B'); }
      if (deep(m)) this.backWall(g, F, a, e, m, Dr, z0, zc1, zu, wm, q, M, rn);
        if (deep(m)) { const v1 = Dr + .12 + use.co, op = back(m) > v1 + .2;
        if (op) this.backWall(g, F, a, e, m + (q() < .5 ? 1.2 : -1.2), v1, z0, zc1, zu, this.tint(.60, .59, .55, .8), q, M, rn, true);
        for (const u of [k === k0 ? k * W5 : null, k === k1 ? (k + 1) * W5 : null]) if (u !== null && u > uL + .3 && u < uR + .3) {
        const x = clamp(u, uL, uR); g.box(F, x - .05, Dr + .1, z0, x + .05, min(back(x), v1), zu, M('kk_door'), 'TB');
        g.box(F, x - .056, Dr + .12 + use.co / 2 - .006, z0, x + .056, Dr + .12 + use.co / 2 + .006, zc1, M('fi_dark'), 'TB'); } for (let u = a + 1.3; u < e; u += 2.7) this.lamp(c, u, Dr + .12 + use.co / 2, zc1, 0); }
      c.dr = g => this.dress(g, c, f, bk, use, pr, q, M); if (!s.lite) c.dr(g);
    }
    // 光の計算に渡す範囲。灯りの点いた部屋と、消えた部屋を分ける
    const wn = .05 + .6 * gl / L.length, df = L.reduce((q, l) => max(q, l.e), 0) + .2, ff = L.reduce((q, l) => min(q, l.f), 9);
      for (let i = 0; i < Zn.length;) { let e = i + 1; while (e < Zn.length && Zn[e].lit === Zn[i].lit && Zn[e].k === Zn[e - 1].k + 1) e++; const a = Zn[i].a - .1, b = Zn[e - 1].e + .1;
      this.zone.push({ F, z0: z0 - .25, z1: z1 - .02, a, b, f: ff, d: df, w: wn, c: [...F.X(clamp(up, a, b), 0), zs], R: 0, s, ch: zc1 - z0, open: !!use.open }); i = e; } return made;
  }
  // いちばん上の階の、屋根の裏（裏の面が無い屋根だけ）
  lid(g, F, G, s, M) { for (const q of G) { const u = (q.a + q.b) / 2, v = (q.f + q.e) / 2, x = F.X(u, v), h = this.vert(x[0], x[1], s.z0 + 1.3, 1, 30);
    if (h && h.n[2] > .3) g.box(F, q.a - .05, q.f - .05, s.z0 + 1.3 + h.t - .24, q.b + .05, q.e + .05, s.z0 + 1.3 + h.t - .02, M('conc_in'), 'TLRFK'); } }
  // 天井の裏: 梁・ダクト・管・電線の棚・吊り棒
  above(g, F, uL, uR, z, zu, front, back, use, M) {
    const h = zu - z, m = (uL + uR) / 2, D = min(use.open || use.d, back(m)), f = front(m), P = (u, v, z) => [...F.X(u, v), z]; if (h < .3 || D - f < 1.5) return; const beam = min(.55, h - .05);
      for (let k = floor(uL / W5); k <= floor(uR / W5) + 1; k++) { const u = k * W5; if (u > uL + .2 && u < uR - .2) g.box(F, u - .18, front(u), zu - beam, u + .18, back(u), zu, M('conc_in'), 'T'); }
      g.box(F, uL, f, zu - beam, uR, f + .3, zu, M('conc_in'), 'T'); const vk = min(use.open ? 7 : use.d + .06, back(m)); g.box(F, uL, vk - .15, zu - beam, uR, vk + .15, zu, M('conc_in'), 'T');
    const lo = z + .05, dv = f + (D - f) * .42, dh = min(.3, h - .12);
      if (dh > .1) { g.box(F, uL, dv, lo + .03, uR, dv + .5, lo + .03 + dh, M('galv'));
      for (let u = uL + .7; u < uR; u += 1.35) g.box(F, u - .02, dv - .03, lo, u + .02, dv + .53, lo + .06 + dh, M('galv'));
      for (let u = uL + 1.6; u < uR - .4; u += 2.7) { g.pipe(P(u, dv - .02, lo + .15), P(u, f + 1.1, lo + .15), .1, M('galv'), 10); g.pipe(P(u, dv + .52, lo + .15), P(u, D - 1.1, lo + .15), .1, M('galv'), 10); } }
    for (const [v, r, k, y] of [[.9, .055, 'fi_white', .30], [1.12, .055, 'fi_white', .30], [D - .9, .03, 'paint:#b5362c:.5', .34], [D - 1.25, .07, 'fi_grayl', .22]]) if (v > f + .4 &&
      v < D) g.pipe(P(uL, v, lo + min(y, h - .1)), P(uR, v, lo + min(y, h - .1)), r, M(k) === M('fx_conc') ? this.tint(.45, .06, .04, .5) : M(k), 8);
    const cv = D - .5; if (cv > f + 1) { for (const e of [0, .3]) g.box(F, uL, cv - .3 + e, lo + .1, uR, cv - .27 + e, lo + .17, M('galv'));
      for (let u = uL + .15; u < uR; u += .3) g.box(F, u, cv - .28, lo + .1, u + .02, cv, lo + .12, M('galv'));
      for (let i = 0; i < 6; i++) g.pipe(P(uL, cv - .24 + i * .045, lo + .14 + (i % 2) * .02), P(uR, cv - .24 + i * .045, lo + .14 + (i % 2) * .02), .013, M(['black', 'fi_dark', 'fi_grayl'][i % 3]), 5); }
    for (let u = uL + .6; u < uR; u += 1.8) for (const v of [f + .9, dv, dv + .5, D - .5]) g.pipe(P(u, v, z), P(u, v, zu), .006, M('galv'), 4);
  }
  // 部屋の奥の壁: まん中に両開きの扉（廊下の向かいは片開き）、両わきに掲示板
  backWall(g, F, a, e, m, v, z0, zc, zu, wm, q, M, rn, far = false) {
    const w = far ? .46 : .9, h = 2.1, x0 = max(a, m - w), x1 = min(e, m + w), t = .12, s = far ? 'F' : ''; m = (x0 + x1) / 2; g.box(F, a, v, z0, x0, v + t, zu, wm, 'TBLR');
      g.box(F, x1, v, z0, e, v + t, zu, wm, 'TBLR'); g.box(F, x0, v, z0 + h, x1, v + t, zu, wm, 'TLR');
    const fr_ = M('steel_g'), n = far ? 1 : 2, dw = (x1 - x0 - .08) / n; for (const x of [x0, x1 - .04]) g.box(F, x, v - .015, z0, x + .04, v + t + .015, z0 + h, fr_, 'B');
      g.box(F, x0, v - .015, z0 + h - .04, x1, v + t + .015, z0 + h, fr_, ''); for (let i = 0; i < n; i++) { const u = x0 + .04 + i * dw, dm = M(rn[2] > .5 ? 'of_oak' : 'kk_door');
      g.box(F, u + .003, v + .04, z0 + .01, u + dw - .003, v + .08, z0 + h - .045, dm); const hx = n > 1 ? (i ? u + .08 : u + dw - .08) : u + dw - .08;
      for (const y of [v + .0, v + .115]) g.box(F, hx - .01, y - .01, z0 + .9, hx + .01, y + .01, z0 + 1.2, M('inox'));
      g.box(F, u + dw / 2 - .05, v + .036, z0 + 1.05, u + dw / 2 + .05, v + .084, z0 + 1.75, M('black')); }
    g.box(F, a, v - .012, z0, x0, v, z0 + .07, M('fi_dark'), 'K'); g.box(F, x1, v - .012, z0, e, v, z0 + .07, M('fi_dark'), 'K');
      if (!far && rn[2] > .5) for (const [p0, p1] of [[a + .25, x0 - .3], [x1 + .3, e - .25]]) if (p1 - p0 > .6) { g.box(F, p0, v - .025, z0 + 1, p1, v, z0 + 2.1, M('alu_l'), 'K');
      g.box(F, p0 + .03, v - .028, z0 + 1.03, p1 - .03, v - .02, z0 + 2.07, this.tint(.24, .2, .15, .9), 'K'); this.papers(g, F, p0 + .06, p1 - .06, v - .03, z0 + 1.08, z0 + 2.02, q, M, 7); }
    // 出口の灯り
    if (!far) g.box(F, m - .2, v - .04, z0 + h + .07, m + .2, v, z0 + h + .22, { d: M('fi_white'), F: this.tint(.05, .32, .13, .4) }, 'K');
  }
  // 壁に貼った紙（v の手前側の面に）
  papers(g, F, u0, u1, v, z0, z1, q, M, n) {
    for (let i = 0; i < n; i++) { const w = q() < .6 ? .21 : .297, h = w === .21 ? .297 : .42, u = u0 + q() * max(0, u1 - u0 - w), z = z0 + q() * max(0, z1 - z0 - h);
    g.box(F, u, v - .003 - i * .0006, z, u + w, v - i * .0006, z + h, M(['fi_paper', 'of_paper', 'fi_sheet', 'fi_white', 'fi_paper'][q() * 5 | 0]), 'K');
    if (q() < .6) g.box(F, u + .02, v - .0042 - i * .0006, z + h * .55, u + w - .02, v - .003 - i * .0006, z + h - .03, M(['of_blue', 'fi_orange', 'fi_navyp', 'fi_grayl'][q() * 4 | 0]), 'K'); } }
  put(c, k, u, v, z, a = 0, tag) { if (v > c.back(u) - .1) return null; /* 奥の壁より向こう */ const x = c.F.X(u, v); if (this.mix && z < c.z0 + 1.5 && this.taken(x[0], x[1], c.z0, k === 'stand' || k === 'table' ? 1 : .5)) return null; /* 本物の家具や壁がある所 */ const y = Math.atan2(c.F.t[1], c.F.t[0]); const it = this.kit.put(k, x[0], x[1], z, y + a, tag);
    it.cell = c; c.items.push(it); return it; }
  // 本物の家具が置いてある所か（まわり m メートル）
  taken(x, y, z0, m) { const on = this.mix.on; if (!on) return false; for (const i of on.items) if (i.live && i.c[2] - i.t.h[2] < z0 + 1.6 && i.c[2] + i.t.h[2] > z0 && hypot(max(0, abs(i.c[0] - x) - i.t.h[0]), max(0, abs(i.c[1] - y) - i.t.h[1])) < m) return true;
    const f = this.map.col.floor(x, y, z0 + 1.9, 1.7); return !!f; }
  // 灯具 1 つ（天井付け）。点いている部屋では光る板を重ねる
  lamp(c, u, v, z, a = 0) { const it = this.put(c, 'lamp', u, v, z - .045, a, 'lamp'); if (!it) return null;
    const l = { it, c, on: c.lit, k: c.lit ? 1 : 0, t: 0, dead: false, p: [...c.F.X(u, v), z], id: this.lamps.length, bad: 0 }; if (l.id < 256) { this.lamps.push(l); it.lamp = l; c.lamps.push(l); } return l; }

  // 研究室・教室・事務室・寮の 1 部屋。机の並びは窓の中の部屋の計算と同じ（幅の向きに 2.1 m、奥行きの向きに 1.7 m おき）
  dress(g, c, f, bk, use, pr, q, M) {
    const { a, e, z0, zc, F, rn } = c, k = pr?.use || 'plain', x0 = c.k * W5, U_ = u => u > a + .75 && u < e - .75, top = .74, far = bk - .2;
    if (rn[2] > .62) { const zb = z0 + (c.s.z1 - z0) * (.25 + .6 * rn[1]);
      for (let u = a + .7; u < e - .3; u += 1.34) {
      const L = zc - .02 - zb; if (L > .3) { const it = this.put(c, 'slat', u, f + .07, zc - .02 - .5, 0, 'slat');
      if (it) it.m.multiply(new T.Matrix4().makeTranslation(0, 0, .5 - L / 2)).scale(new T.Vector3(1, 1, L)), this.kit.set(it); } } }
    for (let u = x0 + .9; u < e; u += 1.8) for (let v = f + 1.2; v < far; v += 2.4) if (u > a + .7) this.lamp(c, u, v, zc, PI / 2);
      for (const v of [f + 2.4, f + 4.8]) if (v < far - .5) this.put(c, 'cass', c.m, v, zc, 0, 'fix');
    if (k === 'dorm') { for (const [u, s] of [[a + .62, 1], [e - .62, -1]]) { this.put(c, 'bed', u, f + 2.6, z0, 0); this.put(c, 'desk', u + s * .25, f + 5.2, z0, PI);
      this.put(c, 'task', u + s * .25, f + 4.6, z0, PI + q() - .5); this.put(c, 'monitor', u + s * .25, f + 5.25, z0 + top, PI);
      this.put(c, 'stack#' + (1 + (q() * 3 | 0)), u + s * .7, f + 5.2, z0 + top, q() * 6); } this.shelf(c, c.m - .5, far - .2, z0, 0, q); this.put(c, 'locker', c.m + .5, far - .3, z0, 0); return; }
    const pc = k !== 'class', seat = pc ? 'task' : 'school';
      for (let r = 0; r < 4; r++) { const v = f + 1 + r * 1.7; if (v > far - (r ? 1.1 : .4)) break;
      for (let i = 0; i < 3; i++) { const u = x0 + [.85, 2.75, 4.62][i]; if (!U_(u)) continue; if (q() < .05) continue; const w = q() * .06 - .03; this.put(c, pc ? 'desk' : 'long', u, v, z0, w);
      if (pc) { if (q() < .85) { this.put(c, 'monitor', u - .12 + q() * .2, v + .08, z0 + top, w + (q() - .5) * .3); this.put(c, 'keys', u - .08 + q() * .1, v - .13, z0 + top, w); }
      if (q() < .5) this.put(c, 'tower', u + .5, v + .02, z0, w); if (q() < .5) this.put(c, 'stack#' + (1 + (q() * 3 | 0)), u + .48, v, z0 + top, q() * 6); c.paper = (c.paper || 0) + 3;
      } else c.paper = (c.paper || 0) + 2; for (const d of pc ? [0] : [-.38, .38]) this.put(c, seat, u + d + (q() - .5) * .14, v - .5 - q() * .16, z0, PI + (q() - .5) * (pc ? 1.6 : .3)); } }
    if (pc) { for (const u of [a + .58, a + 1.5, e - 1.5, e - .58]) if (abs(u - c.m) > 1.2 && rn[2] <= .5) this.shelf(c, u, far - .02, z0, 0, q);
      if (q() < .6) this.put(c, 'cabinet', a + .35, f + 5.4, z0, PI / 2); else this.put(c, 'board', e - .35, f + 4.6, z0, -PI / 2 - .1);
      if (q() < .5) this.put(c, 'plant', e - .4, f + .5, z0, q() * 6); for (let i = 0; i < 2; i++) if (q() < .6) this.put(c, 'box', a + .4 + q() * .3, f + 3 + i * .5 + q(), z0, q());
      this.put(c, 'bin', c.m + 1.2, far - .25, z0, 0); }
    else { this.put(c, 'lectern', c.m + 1.5, far - .55, z0, 0); this.put(c, 'proj', c.m, f + 2.6, zc - .72, 0, 'fix'); }
    // わきの壁の白い板と、貼り紙
    const v0 = f + 1.4, v1 = f + 3.8; if (far > v1) { const u = e - .066; g.box(F, u - .022, v0, z0 + .85, u, v1, z0 + 2, { d: M('alu_l'), L: M('white') }, 'R');
      g.box(F, u - .08, v0 + .1, z0 + .83, u, v1 - .1, z0 + .85, M('alu_l'), 'R'); }
  }
  shelf(c, u, v, z, a, q) { this.put(c, 'shelf', u, v, z, a); for (let i = 0; i < 5; i++) if (q() < .86) this.put(c, 'books#' + (1 + (q() * 5 | 0)), u, v, z + .063 + i * .36, a, 'books'); }
  // 間仕切りの無い部屋: 図書館の書架、食堂の卓、広間、通路
  dressOpen(g, c, front, back, use, pr, q, M) {
    const { a, e, m, z0, zc } = c, f = front(m), bk = back(m), k = pr?.use;
      for (let u = c.k * W5 + .9; u < e; u += k === 'pass' ? 2.7 : 1.8) for (let v = f + 1.2; v < bk - .3; v += k === 'lib' ? 2 : 2.4) if (u > a + .7) this.lamp(c, u, v, zc, PI / 2);
    for (const v of [6.8, 13]) if (v < bk - .5 && k !== 'pass') g.box(c.F, c.k * W5 - .3, v - .3, z0, c.k * W5 + .3, v + .3, c.zu, M('conc_in'), 'TB'); if (k === 'pass') return;
    if (k === 'lib') { for (const u of [c.k * W5 + .02, c.k * W5 + 1.85, c.k * W5 + 3.65]) if (u > a + .3 && u < e - .3) for (let v = f + 2.6; v < bk - .6; v += .92) {
      this.put(c, 'stand', u, v, z0, PI / 2); for (let i = 0; i < 5; i++) for (const s of [0, 1]) if (q() < .9) this.put(c, 'books#' + (1 + (q() * 5 | 0)), u + (s ? .13 : -.13), v,
      z0 + .093 + i * .36, s ? PI / 2 : -PI / 2, 'books'); } this.put(c, 'table', m, f + 1.1, z0, 0);
      for (const d of [-.45, .45]) for (const s of [-1, 1]) this.put(c, 'wood', m + d, f + 1.1 + s * .62, z0, s < 0 ? PI : 0); return; }
    if (k === 'cafe') { for (let v = f + 1.3; v < bk - 1; v += 2.2) for (const u of [c.k * W5 + 1.4, c.k * W5 + 4]) if (u > a + .8 && u < e - .8) {
      const t = q() < .5; this.put(c, t ? 'round' : 'table', u, v, z0, 0);
      for (let i = 0; i < 4; i++) { const w = i * PI / 2 + (t ? PI / 4 : 0); if (t) this.put(c, 'wood', u + sin(w) * .72, v - cos(w) * .72, z0, w + PI);
      else this.put(c, 'wood', u + (i % 2 ? .45 : -.45), v + (i < 2 ? -.68 : .68), z0, i < 2 ? PI : 0); } } return; }
    if (k === 'hall') { this.hall(g, c, f, bk, pr, M); return; }
    if (k === 'lobby') { this.put(c, 'sofa', m, f + 2.2, z0, 0); this.put(c, 'sofa', m, f + 5, z0, PI); this.put(c, 'plant', a + .8, f + 1, z0, 0); return; }
  }

  // 大教室: うしろほど高い段の床と、作り付けの机。円筒の講堂では、机が弧に並ぶ。t = { d 高くなる向き } か { o 弧の中心, r 列の半径 }
  hall(g, c, f, bk, pr, M) {
    const t = pr.tier, F = c.F, { a, e, z0 } = c, st = .93, fl = M('mu_carpet1'), wood = M('fi_maple'), ba = Math.atan2(F.t[1], F.t[0]), H = t && (t.rise[c.s.k] ?? t.rise.at(-1));
      if (!t || !H) return; const inR = (u, v) => u > a + .1 && u < e - .1 && v > f + .15 && v < bk - .1, wd = (u, v) => F.X(u, v);
    if (t.o) { // 弧の列
      const R = t.r; for (let j = 0; j < R.length; j++) { const r = R[j], h = H * j / (R.length - 1), n = Math.ceil(r * 2.4 / 1.68), w = 2 * (r + st / 2) * Math.tan(1.2 / n) + .02;
        for (let i = 0; i < n; i++) { const an = (t.a ?? PI) + (i + .5 - n / 2) / n * 2.4, x = t.o[0] + cos(an) * r, y = t.o[1] + sin(an) * r, u = x * F.t[0] + y * F.t[1],
        v = x * F.b[0] + y * F.b[1] + F.w; if (!inR(u, v)) continue; if (h > .02) g.obox(mx(x, y, z0 + h / 2, 0, 0, an + PI / 2), w, st + .02, h, fl); if (i % 7 === 3) continue;
        const dx = cos(an), dy = sin(an), A = an - PI / 2; for (const [k, d] of [['hdesk', -.22], ['hseat', .20]]) { const it = this.kit.put(k, x + dx * d, y + dy * d, z0 + h, A, k); it.cell = c;
        c.items.push(it); } } } c.paper = 14; return;
    }
    const cx = pr.c[0], cy = pr.c[1], L = abs(t.d[0]) > .5 ? pr.h[0] : pr.h[1], s0 = -L + max(1.6, 2 * L - t.n * st - .6),
      S = (u, v) => { const x = wd(u, v); return (x[0] - cx) * t.d[0] + (x[1] - cy) * t.d[1]; }, o = S(0, 0), du = S(1, 0) - o, dv = S(0, 1) - o, along = abs(dv) > abs(du),
      sg = along ? Math.sign(dv) : Math.sign(du), wa = Math.atan2(t.d[1], t.d[0]) - PI / 2;
    for (let j = 0; j < t.n; j++) { const h = H * j / (t.n - 1), p0 = (s0 + j * st - o) * sg, p1 = (s0 + (j + 1 === t.n ? j + 3 : j + 1) * st - o) * sg, l0 = min(p0, p1), l1 = max(p0, p1);
      const u0 = along ? a : max(a, l0), u1 = along ? e : min(e, l1), v0 = along ? max(f - .02, l0) : f - .02, v1 = along ? min(bk, l1) : bk; if (u1 - u0 < .1 || v1 - v0 < .1) continue;
      if (h > .02) { g.box(F, u0, v0, z0, u1, v1, z0 + h, { d: fl, T: fl }, 'B'); const y = p0; if (along) g.box(F, u0, y - .012, z0 + h - .03, u1, y + .012, z0 + h + .004, wood);
      else g.box(F, y - .012, v0, z0 + h - .03, y + .012, v1, z0 + h + .004, wood); } const pm = p0 + sg * st * .32, ps = p0 + sg * st * .76, A = along ? [u0, u1] : [v0, v1];
      for (let x = A[0] + .95, k = 0; x < A[1] - .75; x += 1.62, k++) {
      for (const [ty, m] of [['hdesk', pm], ['hseat', ps]]) { const [u, v] = along ? [x, m] : [m, x]; if (inR(u, v)) this.put(c, ty, u, v, z0 + h, wa - ba, ty); } } } c.paper = 14;
  }

  // ── 光: 部屋に入る空の光と、点いている灯りを、面の材質（uber.js の uRm…）へ渡す
  light() {
    // 使える範囲は 12 まで。目のいる部屋と、その隣を先に選ぶ（窓が遠い部屋でも、中にいれば外さない）
    if (!U.uRmN) return; const Zs = this.soft.length ? [...this.zone, ...this.soft] : this.zone, eye = U.uEye.value, n = min(12, Zs.length),
      far = z => { const d = hypot(z.c[0] - eye.x, z.c[1] - eye.y, z.c[2] - eye.z), r = z.real; return r ? max(0, hypot(r.c[0] - eye.x, r.c[1] - eye.y) - (r.R || hypot(r.h[0], r.h[1]))) + 3 * max(0, z.z0 - eye.z, eye.z - z.z1) + d * .2 : d; }, L = Zs.length > 12 ? [...Zs].sort((p, q) => far(p) - far(q)).slice(0, 12) : Zs; U.uRmN.value = n;
    const lo = [1e6, 1e6, 1e6], hi = [-1e6, -1e6, -1e6]; for (let i = 0; i < n; i++) { const z = L[i], u0 = z.c[0] * z.F.t[0] + z.c[1] * z.F.t[1]; U.uRmC.value[i].set(z.c[0], z.c[1], z.c[2], z.R); U.uRmA.value[i].set(z.F.b[0], z.F.b[1], z.z0, z.z1);
      U.uRmB.value[i].set(z.a - u0, z.b - u0, z.d, z.real && !z.real.mix ? -z.w : z.w); let k = 0, m = 0; for (let e = 0; e < 3; e++) { const t = e < 2 ? z.F.t[e] : 0, b = e < 2 ? z.F.b[e] : 0, c = z.c[e]; /* 部屋を囲む箱（外の壁の手前 2.5 m まで）*/ for (const u of [z.a - u0, z.b - u0]) for (const v of [-2.6, z.d]) { const x = e < 2 ? c + t * u + b * v : 0; lo[e] = min(lo[e], e < 2 ? x : z.z0 - 2.6); hi[e] = max(hi[e], e < 2 ? x : z.z1); } }
      for (const c of this.done.values()) if (c.s.z0 === z.s.z0 && c.F === z.F && c.m > z.a && c.m < z.b) for (const l of c.lamps) { k += l.k * (.55 + .9 * c.rn[1]); m++; }
      const y = z.real ? z.y * (U.uLamp.value > .5 ? 1.1 : 4.0) : m ? k / m : 0, d = U.uLamp.value > .5 ? .013 : .05; /* 部屋ごとの明るさの違い（.55〜1.45）は、窓の中の部屋の計算と同じ */ U.uRmL.value[i].set(d * y, d * .95 * y, d * .86 * y, z.open ? -z.ch : z.ch); }
    U.uRmLo?.value.set(...lo); U.uRmHi?.value.set(...hi);
  }
  // 爆発: 家具を飛ばし、紙を舞わせ、灯りを壊す。p = 壁の点、n = 外向き。out = 外へ吹き出す割合
  blast({ p, n = [0, 0, 1], r = 4, power = 1, seed = 1, out = .45 }) {
    p = V3(p); n = V3(n); const q = rng(seed * 131 + 7), ph = this.phys, B = [], R = r * 1.9 + 1.2, c = [p[0] - n[0] * .4, p[1] - n[1] * .4, p[2] - n[2] * .4]; this.fly ||= new Fly(this.map);
      for (const z of [...this.zone, ...this.soft]) { const d = hypot(z.c[0] - p[0], z.c[1] - p[1]); if (z.real && d < 14) z.bad = max(z.bad || 0, min(U.uLamp.value > .5 ? .75 : .45, r * .16)); /* 昼は、壊れた灯りの分を、割れた窓から入る空の光が補う */ if (d < 9 && !z.top && p[2] > z.z0 - r && p[2] < z.z1 + r) { z.R = max(z.R, r * .9); z.c = [p[0], p[1], clamp(p[2], z.z0 + .8, z.z1 - .8)]; } }
    for (const cell of this.done.values()) {
      for (const it of cell.items) { if (!it.live || it.body) continue; const x = it.m.elements, d = hypot(x[12] - c[0], x[13] - c[1], x[14] - c[2]); if (d < R) B.push([d, it]); } }
    B.sort((a, b) => a[0] - b[0]); let nb = 0, np = 0;
      const gone = [], toss = (it, v, w) => { const e = it.m.elements, t = it.t; nb++;
      it.body = ph.body({ p: [e[12], e[13], e[14]], q: new T.Quaternion().setFromRotationMatrix(it.m), half: t.h.map(h => h * .92), mass: t.mass, v, w,
      draw: m => { it.m.copy(m); this.kit.set(it); } }); if (BASE.test(t.k)) gone.push([it, v]); },
      loose = (it, n_) => { for (let i = 0; i < n_; i++) if (this.fly.n < FLY * .6) fly(it.m.elements, 'book', .55); this.kit.hide(it); };
      const fly = (e, k, s) => { const o = q() < out, d = [e[12] - c[0], e[13] - c[1], e[14] - c[2]], l = hypot(...d) || 1, v = (4 + 11 * q()) * power * s;
      const w = o ? [n[0] * v + (q() - .5) * v * .8, n[1] * v + (q() - .5) * v * .8, 1.5 + 4 * q()] : d.map(t => t / l * v * .6 + (q() - .5) * 2);
      this.fly.add([e[12] + (q() - .5) * .5, e[13] + (q() - .5) * .5, e[14] + q() * .2], w, q, k); np++; };
    for (const [d, it] of B) {
      const e = it.m.elements, t = it.t, k = 1 - d / R, ty = t.k.split('#')[0]; if (it.lamp) { const l = it.lamp; l.t = 0; l.bad = d < r * 1.25 ? 2 : 1; l.seed = q() * 99; l.life = 1.2 + q() * 4.5;
        if (l.bad === 2 && q() < .75) this.drop(it, q); continue; } if (ty === 'cass' || ty === 'proj') { if (d < r) this.drop(it, q); continue; }
      if (ty === 'slat') { if (d < r * 1.3) this.kit.hide(it); continue; } if (ty === 'books' || ty === 'stack') { if (d < r * 1.5) loose(it, ty === 'books' ? 5 : 3); continue; }
      if (!ph || nb >= 46) continue; const far = d > r * 1.5; if (far && q() < .6) continue; const o = q() < out * (d < r * 1.1 ? 1 : .45), dir = [e[12] - c[0], e[13] - c[1], e[14] - c[2] + .25],
        l = hypot(...dir) || 1, v = power * (far ? 1.6 : 3.2 + 6.5 * k) * Math.pow(18 / (t.mass + 10), .35) * (.7 + .6 * q()),
        vv = o ? [n[0] * v + (q() - .5) * v * .5, n[1] * v + (q() - .5) * v * .5, 1.2 + 2.6 * q()] : dir.map((a, i) => a / l * v + (i === 2 ? 1 + 2 * q() : 0));
      toss(it, vv, [(q() - .5) * 9 * k, (q() - .5) * 9 * k, (q() - .5) * 6 * k]);
    }
    // 床が抜けた所の家具は落ち、台（机・棚）が飛んだら、上の小物もいっしょに飛ぶ（宙に残さない）
    if (ph) for (const cell of this.done.values()) if (hypot(cell.F.X(cell.m, 2)[0] - p[0], cell.F.X(cell.m, 2)[1] - p[1]) < R + 7) for (const it of cell.items) {
      const e = it.m.elements, z = e[14] - it.t.h[2]; if (!it.live || it.body || it.lamp || (it.own ? it.z0 === undefined || abs(z - it.z0) > .06 : abs(z - cell.z0) > .06) || hypot(e[12] - p[0], e[13] - p[1]) > R + 2) continue;
      if (!this.map.col.floor(e[12], e[13], z + .3, .7)) toss(it, [n[0] * q(), n[1] * q(), 0], [q() - .5, q() - .5, 0]); }
    for (const [s, v] of gone) { const a = s.m.elements; for (const it of s.cell.items) { if (!it.live || it.body || !ONTOP.test(it.t.k)) continue; const e = it.m.elements, x = e[12] - a[12],
      y = e[13] - a[13]; if (abs(x * a[0] + y * a[1]) > s.t.h[0] + .12 || abs(x * a[4] + y * a[5]) > s.t.h[1] + .2 || e[14] < a[14] - s.t.h[2]) continue;
      if (/^(books|stack)/.test(it.t.k)) loose(it, 3); else if (nb < 60) toss(it, v.map((c, i) => c * (.7 + .4 * q()) + (i === 2 ? .6 : 0)), [(q() - .5) * 5, (q() - .5) * 5, q() - .5]); else this.kit.hide(it); } }
    for (const cell of this.done.values()) if (cell.paper) { const m = cell.F.X(cell.m, 2.4), d = hypot(m[0] - p[0], m[1] - p[1], cell.z0 + 1 - p[2]);
      if (d < R + 3) { const k = min(cell.paper * 3, 70); for (let i = 0; i < k; i++) { const x = cell.F.X(cell.a + .4 + q() * (cell.e - cell.a - .8), .6 + q() * 5);
      fly([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, x[0], x[1], cell.z0 + .75 + q() * .2], 'paper', 1); } cell.paper = 0; } }
    this.dangle(p, n, r, q); this.kit.flush(); this.light(); return { bodies: nb, papers: np };
  }
  // 天井から片方の端で垂れ下がる灯具など。ゆれながら止まる
  drop(it, q) { const e = it.m.elements, h = it.t.h[0], s = q() < .5 ? -1 : 1, o = new T.Vector3(e[0] * h * s + e[12], e[1] * h * s + e[13], e[2] * h * s + e[14] + .05);
    this.swing.push({ it, o, x: new T.Vector3(e[0] * -s, e[1] * -s, 0), h, a: 0, w: 0, to: .5 + q() * .75, t: 0, z: Math.atan2(e[1], e[0]) + (s > 0 ? PI : 0), s }); }
  // 穴の上のふちから垂れる電線と、曲がった天井の桟
  dangle(p, n, r, q) {
    for (const cell of this.done.values()) { const zc = cell.zc; if (zc < p[2] - r * 1.3 || zc > p[2] + r * 1.6) continue; const F = cell.F, u = p[0] * F.t[0] + p[1] * F.t[1],
      rr = Math.sqrt(max(.2, (r * 1.15) ** 2 - (zc - p[2]) ** 2)), N = round(3 + rr * 2.2);
      for (let i = 0; i < N; i++) { const a = q() * PI, x = u + cos(a) * rr * (.8 + .5 * q()), v = .35 + sin(a) * rr * (.7 + .5 * q()); if (x < cell.a + .1 || x > cell.e - .1) continue;
      const L = .35 + q() * q() * 1.9, st = q() < .4, it = this.kit.put(st ? 'strip' : 'cable#' + (1 + (q() * 4 | 0)), 0, 0, 0, 0, 'cable', mx(0, 0, 0)); it.cell = cell;
      const y = F.X(x, v), c = it.t.c; this.swing.push({ it, cable: !st, o: new T.Vector3(y[0], y[1], zc + (st ? .02 : .12)), L, c, z: q() * 6.28, a: q() * .5, w: (q() - .5) * 4,
      a0: st ? .5 + q() * .8 : 0, t: 0, s: 1 }); } }
  }
  update(dt, cam) {
    this.kit.look(cam); this.t += dt; if (this.fly?.n) this.fly.u.uT.value += dt; const day = U.uLamp.value > .5 ? 1.5 : 1.25; let ch = false;
    for (const s of this.swing) { if (s.done) continue; s.t += dt; const k = Math.sqrt(9.81 / (s.cable ? s.L * .66 : .8));
      if (s.cable || s.c) { s.w += (-k * k * (s.a - (s.a0 || 0)) * (s.cable ? 1 : .6) - 1.1 * s.w) * dt; s.a += s.w * dt;
      const M = mx(s.o.x, s.o.y, s.o.z, 0, 0, s.z).multiply(mx(0, 0, 0, s.cable ? s.a : 0, s.cable ? 0 : s.a, 0)); if (s.cable) M.scale(new T.Vector3(1, 1, s.L));
      s.it.m.copy(M).multiply(new T.Matrix4().makeTranslation(s.c.x, s.c.y, s.c.z)); } else { s.w += (k * k * (s.to - s.a) - 1.6 * s.w) * dt; s.a += s.w * dt; const h = s.h;
      s.it.m.copy(mx(s.o.x, s.o.y, s.o.z, 0, 0, s.z).multiply(mx(0, 0, 0, 0, s.a, 0)).multiply(new T.Matrix4().makeTranslation(h, 0, -.05))); } this.kit.set(s.it); ch = true;
      if (s.t > 9 && abs(s.w) < .02) s.done = true; }
    if (this.inside) { this.inside.step(dt); if ((this.tk = (this.tk || 0) + 1) % 15 === 0) { const z = this.inside.near(U.uEye.value); if (z) this.inside.prep(z); } } for (const z of [...this.zone, ...this.soft]) if (z.bad && z.t !== 9) { z.t = min(9, (z.t || 0) + dt); const e = 1 - z.bad; z.y = z.t > 2.4 ? (z.t = 9, e) : fr(sin(floor(z.t * 13) * 12.9 + z.a) * 4375.5) > .45 ? 1 : e * .3; } // 灯りがちらついて、一部が消える
    // 灯りが多いときは 3 コマに 1 回だけ送り直す（ちらつきは 1 秒に 13 回なので、見た目は同じ）
    this.ld = (this.ld || 0) + dt; if (this.lamps.length < 200 || (this.lq = (this.lq || 0) + 1) % 3 === 0) { const G = this.glow, dt = this.ld, GM = G.instanceMatrix.array; this.ld = 0; let n = 0; if (!G.instanceColor) G.setColorAt(0, new T.Color(1, 1, 1)); const GC = G.instanceColor.array; for (const l of this.lamps) {
      let k = l.on ? 1 : 0; if (l.bad) { l.t += dt; const x = l.t * 13 + l.seed;
      k = l.t > l.life ? (l.bad === 2 ? 0 : l.on ? 1 : 0) : (fr(sin(floor(x) * 12.9 + l.seed) * 4375.5) > .52 ? 1 : .04) * (l.on || U.uLamp.value > .5 ? 1 : .8);
      if (l.bad === 2 && l.t < l.life && k > .5 && l.k < .5 && fr(x * 7.3) < .55) { const e = l.it.m.elements; this.emit('spark', { p: [e[12], e[13], e[14]], n: [0, 0, -1], k: .6 }); } } l.k = k;
      if (k > .02 && l.it.live) { const e = l.it.m.elements, o = n * 16; GM.set(e, o); for (let i = 0; i < 3; i++) GM[o + 12 + i] -= e[8 + i] * .036;
      GC[n * 3] = k * day; GC[n * 3 + 1] = k * day * .96; GC[n * 3 + 2] = k * day * .88; n++; } } G.count = n; G.visible = n > 0; if (n) { G.instanceMatrix.needsUpdate = true; G.instanceColor.needsUpdate = true; } }
      if (this.zone.length || this.soft.length) this.light(); if (ch) this.kit.flush();
  }
  // 棟まるごとの床（崩壊の前に呼ぶ）。いまは階ごとの床の表だけを返し、塊は collapse.js が作る
  // 棟が崩れる前に、その範囲の部屋を片づける（床や壁は、崩壊の板に入れかわる）
  vacate([x0, y0, x1, y1]) { (this.gone ||= []).push([x0, y0, x1, y1]); const in_ = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
    this.H = this.H.filter(h => { const P = h.st?.P; if (!P || !in_(P[0], P[1])) return true; this.cut.remove(h); return false; });
    for (const [k, c] of this.done) { const p = c.F.X(c.m, 1); if (!in_(p[0], p[1])) continue; for (const it of c.items) { if (it.body) { this.phys?.free(it.body); it.body = null; } this.kit.hide(it);
    if (it.lamp) { it.lamp.on = false; it.lamp.bad = 0; } } this.done.delete(k); if (c.real) this.inside.close(c.real); } this.swing = this.swing.filter(s => { if (!in_(s.o.x, s.o.y)) return true; this.kit.hide(s.it); return false; });
    this.zone = this.zone.filter(z => !in_(z.c[0], z.c[1])); this.kit.flush(); this.light(); }
  // 壊した棟の中を歩く人の足元: 部屋を作っていない所は床も天井も無い空洞なので、下に何も無い所にだけ、その階の床と天井を継ぎ足す（まわり 22 m。吹き抜けや階段の穴は、下に床があるので埋まらない。壊した床の穴もふさがない）
  under(P, now = false) { if (!P || P.fly) return 0; if (P.on) this.lz = P.p.z; const n = this.under_(P, now), { x, y, z } = P.p, C = this.map.col; if (P.on || !this.cut || C.floor(x, y, z + .5, 80)) return n;
    // 最後の守り: 棟の表から漏れた所でも、下に何も無い所へ落ち始めたら、直前に立っていた高さに足場を足す
    const g = new Geo(), F = { t: [1, 0, 0], b: [0, 1, 0], X: (u, v) => [x + u, y + v] }, k = min(this.lz ?? z, z + .4) - .02; g.box(F, -.7, -.7, k - .2, .7, .7, k, this.cut.mat('conc_in'), 'LRFK'); this.H.push(this.cut.add({ pos: g.pos, nor: g.nor, uv: g.uv, mat: g.mat, idx: g.idx }, { tag: 'room' })); return n + 1; }
  under_(P, now) {
    if ((P.on && !now && (this.uk = (this.uk || 0) + 1) % 10)) return 0; const { x: px, y: py, z: pz } = P.p, pr = this.part(px, py, pz + .5, true), C = this.map.col; if (!pr?.fl || this.gone?.some(b => px > b[0] && px < b[2] && py > b[1] && py < b[3])) return 0;
    let k = 0; while (k + 1 < pr.fl.length && pr.fl[k + 1] <= pz + .5) k++; const z0 = pr.fl[k], z1 = pr.fl[k + 1] ?? pr.rf, a = (pr.a || 0) * PI / 180, ca = cos(a), sa = sin(a), h = pr.R ? [pr.R, pr.R] : pr.h, S = 1.2,
      F = { t: [ca, sa, 0], b: [-sa, ca, 0], n: [sa, -ca, 0], w: 0, X: (u, v) => [pr.c[0] + ca * u - sa * v, pr.c[1] + sa * u + ca * v] }, dx = px - pr.c[0], dy = py - pr.c[1], u0 = dx * ca + dy * sa, v0 = -dx * sa + dy * ca,
      T_ = this.tile ||= new Set(), id = (i, j, q = k) => `${pr.name}|${pr.c}|${q}|${i}|${j}`, i0 = floor(u0 / S), j0 = floor(v0 / S), Q = [[i0, j0]], see = new Set([i0 + ',' + j0]), g = new Geo(), M = this.cut.mat('conc_in'), dn = z0 - pr.fl[0] + 6, dk = this.deck?.of(pr), real = (f, x, y) => !dk || !!(dk.xy(f, x, y) & 31); let D = null, n = 0;      // real = その階の床が、もとからある所か（吹き抜けや屋外の上に、無かった床や天井を足さない）
    // 1 度調べた升目と通り道は覚えておき、1 回に使う時間を 5 ms までにして、続きは次に回す。壁や床がまた壊れたら調べ直す
    const ds = C.dead.size + '|' + C.own.length, t0 = performance.now(), ck = id(i0, j0); if (this.tc?.ds !== ds) this.tc = { ds, seen: new Set(), way: new Map(), at: '' }; const tc = this.tc; if (tc.at === ck) return 0; let cut = false;
    // 壊された床か（もとの三角形が、ここにあった）
    const was = (x, y) => { if (!D) { D = []; for (const f of C.dead.values()) { if (abs(f[2] - z0) > .7 || abs(f[0] - px) > 60 || abs(f[1] - py) > 60) continue; const A = (f[3] - f[0]) * (f[7] - f[1]) - (f[6] - f[0]) * (f[4] - f[1]); if (abs(A) > 1e-4 && abs(f[5] - f[2]) + abs(f[8] - f[2]) < .5) D.push([f, A]); } }
      return D.some(([f, A]) => { const b = ((x - f[0]) * (f[7] - f[1]) - (f[6] - f[0]) * (y - f[1])) / A, c = ((f[3] - f[0]) * (y - f[1]) - (x - f[0]) * (f[4] - f[1])) / A; return b >= 0 && c >= 0 && b + c <= 1; }); };
    while (Q.length) { if (performance.now() - t0 > 5) { cut = true; break; } const [i, j] = Q.shift(), u = (i + .5) * S, v = (j + .5) * S, ua = max(i * S, -h[0]), ub = min((i + 1) * S, h[0]), va = max(j * S, -h[1]), vb = min((j + 1) * S, h[1]), [x, y] = F.X((ua + ub) / 2, (va + vb) / 2);
      if (ub - ua < .1 || vb - va < .1 || (pr.R && hypot(u, v) > pr.R - .2) || (pr.court && x > pr.court[0] && x < pr.court[2] && y > pr.court[1] && y < pr.court[3])) continue;
      if (!T_.has(id(i, j)) && !tc.seen.has(id(i, j)) && (tc.seen.add(id(i, j)), this.roofed(x, y, z0 + 1.2, 40))) { const e = [[.5, .5], [.06, .06], [.94, .06], [.06, .94], [.94, .94]].map(([p, q]) => F.X(ua + (ub - ua) * p, va + (vb - va) * q)).filter(q => !C.floor(q[0], q[1], z0 + .9, dn));      // 途中まで床のある升目も埋める（いまある床の 1 cm 下に重なる）
        if (e.length && (!k || e.some(q => real(k, q[0], q[1])))) { const d = e.some(q => was(q[0], q[1])); if (!d || k === 0) { const z = z0 - (d ? .9 : .01); g.box(F, ua, va, z - .2, ub, vb, z, M, 'LRFK'); T_.add(id(i, j)); n++; } } }
      if (!T_.has(id(i, j) + '^') && T_.has(id(i, j))) { T_.add(id(i, j) + '^'); if (real(k + 1, x, y) && !this.vert(x, y, z0 + 1.2, 1, z1 - z0 - .9)) { g.box(F, ua, va, z1 - .21, ub, vb, z1 - .01, M, 'LRFK'); T_.add(id(i, j, k + 1)); } }
      for (const [a_, b_] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const e = i + a_, f = j + b_, q = e + ',' + f; if (see.has(q) || hypot((e + .5) * S - u0, (f + .5) * S - v0) > 22) continue; const wk = id(i, j) + '>' + a_ + b_; let ok = tc.way.get(wk); if (ok === undefined) { const w = this.far([x, y, z0 + 1.3], [F.t[0] * a_ + F.b[0] * b_, F.t[1] * a_ + F.b[1] * b_, 0], S); tc.way.set(wk, ok = !w.hit || !!w.room); } if (!ok) continue; see.add(q); Q.push([e, f]); } }
    if (!cut) tc.at = ck; if (!g.size) return 0; this.H.push(this.cut.add({ pos: g.pos, nor: g.nor, uv: g.uv, mat: g.mat, idx: g.idx }, { tag: 'room' })); tc.ds = C.dead.size + '|' + C.own.length;      // 自分で足した分では、調べ直さない
    // その階の明るさ（空の光が届かない室内として塗る）
    const zk = pr.name + pr.c + k; if (!this.soft.some(z => z.vk === zk)) { const c = F.X(0, -h[1]), uc = c[0] * ca + c[1] * sa; this.soft.push({ vk: zk, F, z0: z0 - .3, z1, a: uc - h[0], b: uc + h[0], f: 0, d: 2 * h[1], w: .30, top: false, c: [c[0], c[1], z0 + 1.5], R: 0, s: { k, z0, z1 }, ch: pr.ch || 2.7, open: true, real: { b: pr.name, mix: true }, y: .5 }); this.light(); }
    return n; }
  building(name) { const [k, i] = name.split('#'), L = this.bldg[k] || []; return (i === undefined ? L.filter(p => !p.only && !p.each) : L.slice(+i, +i + 1)).map(p => ({ ...p })); }
  reset() { for (const h of this.H) this.cut.remove(h); this.H = []; for (const c of this.done.values()) for (const it of c.items) if (it.body) this.phys?.free(it.body); this.kit.clear();
    this.done.clear(); this.lamps = []; this.swing = []; this.zone = []; this.soft = []; this.gone = null; this.tile = this.tc = null; this.lz = undefined; this.inside?.reset(); this.mix = null; this.glow.count = 0; this.glow.visible = false; this.fly?.reset(); if (U.uRmN) U.uRmN.value = 0; }
}
