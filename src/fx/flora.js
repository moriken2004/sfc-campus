// 草木と、置いてある物（外灯・ベンチ・自転車・車・看板など）の反応。もとの置き場（veg.js・green.js・map.js の並べた物）から 1 つずつ引き取って動かし、reset() で返す
//   const flora = new Flora(map, phys, { sparks, quality });   毎コマ flora.update(dt, cam)
//   flora.blast({ p, r, power })   爆風。木はしなって揺れ、近い木は折れるか倒れ、葉が吹き飛ぶ。軽い物は飛ぶ（power 1 = 半径 7 m の火の玉）
//   flora.burn({ p, r, power, soft })   火がつく。葉が燃え落ち、幹が焦げ、隣の木へ移る。soft = 光線がかすめただけ（たまに燃える）
//   flora.toss([{ o, k }], { p, power })   並べた物 o の k 番を飛ばす    flora.shake({ a, t1, t, p, r })   地震
//   flora.on = (種類, 値) => …   'crack' 折れた / 'fall' 倒れて着いた / 'fire' ここに炎を置いてほしい
import * as T from '../../lib/three.module.min.js';
import { rng } from './sound.js';

const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), V3 = T.Vector3, UP = new V3(0, 0, 1);
// 置いた物: [名前の頭, 重さ kg, 動き方]。fly 飛んで転がる / post 根元から折れて倒れる / weed 草（焦げて消える）。ここに無い物は動かない
const KIND = [[/^car/, 1150, 'fly'], [/^bus$/, 10500, 'fly'], [/^liner/, 16000, 'fly'], [/^bike_unit/, 45, 'fly'], [/^bike/, 16, 'fly'], [/^bench/, 60, 'fly'], [/^chair/, 6, 'fly'], [/^table_cafe/, 14, 'fly'],
  [/^(table|set_deck)/, 48, 'fly'], [/^(wall_lamp|lamp_box|lamp_slab)/, 9, 'fly'], [/^lamp/, 95, 'post'], [/^pole_elec/, 900, 'post'], [/^(sign|board50|mirror)/, 32, 'post'], [/^mapb/, 90, 'post'],
  [/^bus_(pole|stop)/, 40, 'post'], [/^wboard/, 20, 'fly'], [/^aframe/, 8, 'fly'], [/^trash/, 14, 'fly'], [/^cone/, 2.5, 'fly'], [/^drum/, 10, 'fly'], [/^vending/, 330, 'fly'], [/^planter/, 95, 'fly'],
  [/^hyd/, 70, 'post'], [/^bollard(?!_c)/, 32, 'post'], [/^stake/, 2, 'fly'], [/^ac_out/, 45, 'fly'], [/^slide/, 130, 'fly'], [/^pergola/, 120, 'fly'], [/^(nobi|yabu|kaya|kusa|reed|fall|sap|fanbank)/, 1, 'weed']];

const VX = 'attribute vec4 aX, aB; varying vec4 vX, vB; varying float vLz;\n',
  BEND = 'vec4 w=im*vec4(position*uPS,1.); vX=aX; vB=aB; vLz=position.z*uPS*sz; { float u=vLz/max(aB.z,.5); vec2 b=aB.xy*u; w.xyz+=vec3(b*vLz,-dot(b,b)*vLz*.55); }';
const patch = (s, ...R) => { for (const [a, b] of R) { if (!s.includes(a)) console.warn('草木の材質の置きかえ先が無い: ' + a.slice(0, 50)); s = s.replace(a, () => b); } return s; };
// 形は veg.js と同じ材質を使い、しなり・葉の間引き・焦げ・折れ口だけを足す。aX = (葉の失われた割合, 焦げ, 折れた高さ m, 上を残す 1 / 下を残す -1 / 折れていない 0)、aB = (しなり x, y, 高さ, 赤熱)
const woodV = s => patch(s, ['void main(){', VX + 'void main(){'], ['vec4 w=im*vec4(position*uPS,1.);', BEND]);
const cardV = s => patch(woodV(s),
  ['gl_Position=projectionMatrix*mv; }', 'gl_Position=projectionMatrix*mv; if(aC.w/255.<aX.x||(aX.w!=0.&&(vLz-aX.z)*aX.w<0.)) gl_Position=vec4(2.,2.,2.,1.); vB.w=aB.w*smoothstep(.10,.0,aC.w/255.-aX.x); }']);
const JAG = 'if(vX.w!=0.&&(vLz-vX.z-(texture2D(uGrime,vec2(vU.x*2.3,vX.z*.7)).r-.5)*1.3-(texture2D(uGrime,vec2(vU.x*9.,.4)).b-.5)*.5)*vX.w<0.) discard;';
const woodF = s => patch(s, ['void main(){ vec3 N=normalize(vN);', 'uniform float uHot; varying vec4 vX, vB; varying float vLz;\nvoid main(){ ' + JAG + ' vec3 N=normalize(vN);'],
  ['al*=1.-.35*uWet;', 'al*=1.-.35*uWet; al=mix(al,vec3(.014,.013,.012),vX.y*.96); if(!gl_FrontFacing) al=mix(vec3(.52,.36,.19)*(.55+.55*cr),vec3(.02,.017,.014),vX.y*.9);'],
  ['gl_FragColor=vec4(col,1.);', 'if(vB.w>0.){ float q=texture2D(uGrime,vec2(vU.x*1.3,vU.y*.8-uTime*.02)).b, z=texture2D(uGrime,vec2(vU.x*4.,vU.y*3.+uTime*.05)).r; col+=(vec3(1.,.20,.02)*smoothstep(.45,.75,q)+vec3(1.,.50,.12)*smoothstep(.62,.85,q*z*1.6))*vB.w*uHot; } gl_FragColor=vec4(col,1.);']);
const cardF = s => patch(s, ['void main(){ vec4 s=texture2D(uLeaf,vUv);', 'uniform float uHot; varying vec4 vX, vB; varying float vLz;\nvoid main(){ vec4 s=texture2D(uLeaf,vUv);'],
  ['vec3 jt=(vec4(n,0.)*viewMatrix).xyz;',
  '{ float c1=smoothstep(0.,.45,vX.y*(.85+.3*fract(vI.y*.618))), c2=smoothstep(.25,1.,vX.y); al=mix(al,al*vec3(1.0,.46,.17)+vec3(.014,.007,.002),c1); al=mix(al,vec3(.017,.014,.011),c2); tr*=1.-.88*c1; } vec3 jt=(vec4(n,0.)*viewMatrix).xyz;'], ['gl_FragColor=vec4(col,1.);', 'if(vB.w>.002){ float rr=fract(vI.y*.618), q=texture2D(uGrime,vUv*2.+rr).b; col+=mix(vec3(1.,.13,.01),vec3(1.,.40,.07),q)*vB.w*uHot*(.7+.3*sin(uTime*(6.+9.*rr)+rr*40.))*(.15+.85*smoothstep(.40,.72,q))*.7; } gl_FragColor=vec4(col,1.);']);

export class Flora {
  constructor(map, phys, { sparks, quality } = {}) {
    Object.assign(this, { map, phys, sparks, low: quality === 'low' }); this.v = map.veg; this.M = new Map(); this.S = []; this.uHot = { value: 1 }; this.n = 0; this.on = () => { }; this.B = new Map();
      this.H = new Map(); this.q = []; this.t = 0; this.fr = 0; this.cap = this.low ? 60 : 150; this.lit = 0;
    // 並べた物を、名前ごとにまとめる（同じ番号の、本体・ガラス・網・絵を一緒に動かす）
    this.G = new Map(); this.of = new Map();
      for (const o of map.root.children) { const m = o.isInstancedMesh && /^f_(.+?)_(solid|glass|net|pic|clear|leaf|decal)/.exec(o.name) || o.isInstancedMesh && /^f_(.+)$/.exec(o.name); if (!m) continue;
      const k = KIND.find(q => q[0].test(m[1])); if (!k) continue; let g = this.G.get(m[1]);
      if (!g) this.G.set(m[1], g = { name: m[1], mass: k[1], how: k[2], L: [], n: 0, moved: new Map(), win: /^(car|bus$|liner)/.test(m[1]) && new Set(), rad: 0 }); g.L.push(o); g.n = Math.max(g.n, o.count);
      this.of.set(o, g); if (g.mass > 800 && m[2] === 'solid') { const b = o.geometry.boundingBox, M = o.instanceMatrix.array;
      g.rad = Math.max(0, Math.max((b.max.x - b.min.x) * Math.hypot(M[0], M[1], M[2]), (b.max.y - b.min.y) * Math.hypot(M[4], M[5], M[6])) / 2 - 1) * .8; } }
    this.src = new Map(); for (const s of map.col.src) if (s.k !== undefined && this.of.has(s.o)) { const g = this.of.get(s.o), q = g.name + '|' + s.k; if (!this.src.has(q)) this.src.set(q, []);
      this.src.get(q).push(s); }
  }

  // ── 木を 1 本、引き取る
  take(i) {
    let t = this.M.get(i); if (t) return t; if (this.M.size >= this.cap) return null; const I = this.v.I, o = i * 8, id = I[o + 6], v = this.v.V[id]; if (!v || I[o + 4] <= 0) return null;
      const H = v.real[0] * I[o + 5], D = v.dbh * I[o + 4];
    t = { i, id, v, p: new V3(I[o], I[o + 1], I[o + 2]), a: I[o + 3], sx: I[o + 4], sz: I[o + 5], rn: I[o + 7], H, D, R: v.real[1] * I[o + 4], bx: 0, by: 0, vx: 0, vy: 0, w: 6.283 / (.45 + .105 * H), loss: 0,
      char: 0, hot: 0, cut: 0, th: 0, om: 0, ax: null, down: 0, fire: 0, r: rng(i * 13 + 5), top: null }; I[o + 4] = I[o + 5] = 0; this.M.set(i, t); this.fresh = true; return t;
  }
  // 近い木を、近い順に
  around(p, r, n = 60) { const I = this.v.I, L = []; for (let i = 0; i < this.v.M; i++) { const o = i * 8, t = this.M.get(i), dx = I[o] - p[0], dy = I[o + 1] - p[1]; if (dx * dx + dy * dy > r * r) continue;
    const s = t ? t.sz : I[o + 5]; if (s <= 0) continue; const h = this.v.V[I[o + 6]].real[0] * s, z = cl(p[2], I[o + 2], I[o + 2] + h), d = Math.hypot(dx, dy, z - p[2]); if (d < r) L.push([d, i, dx, dy, h]); }
    return L.sort((a, b) => a[0] - b[0]).slice(0, n); }
  // 吹き戻し: 木は中心の側へしなり、置いた物は中心へ引かれる
  pull({ p, r = 60, f = 1 }) {
    for (const [d, i, dx, dy] of this.around(p, r, this.low ? 24 : 60)) { const l = Math.hypot(dx, dy) || 1, t = this.take(i); if (!t) break; this.q.push([this.t + d / 160, () => this.gust(t, -dx / l, -dy / l, f * (1 - d / r))]); }
    for (const g of this.G.values()) for (const [k, c] of this.at(g)) { const x = c[0] - p[0], y = c[1] - p[1], d = Math.hypot(x, y); if (d > r || d < 4) continue; this.kick(g, k, c, [c[0] + x, c[1] + y, c[2] - 1], 2.6 * f * (1 - d / r), Math.max(.6, d - g.rad)); }
  }
  blast({ p, r = 34, power = 1 }) {
    const q = Math.cbrt(power), col = this.map.col; let n = 0; for (const [d, i, dx, dy, h] of this.around(p, r, this.low ? 40 : 90)) {
      const l = Math.hypot(dx, dy) || 1, I = this.v.I, o = i * 8, c = [I[o], I[o + 1], I[o + 2] + Math.min(h * .5, 4)], e = [c[0] - p[0], c[1] - p[1], c[2] - p[2]], L = Math.hypot(...e) || 1,
        k = L > 2.5 && col.ray({ x: p[0], y: p[1], z: p[2] + .5 }, { x: e[0] / L, y: e[1] / L, z: e[2] / L }, L - 1), f = 9 * q / (d + 1.5) * (k && !k.tree ? .4 : 1); if (f < .10) continue;
        const t = this.take(i); if (!t) break; n++; this.q.push([this.t + d / 340, () => this.gust(t, dx / l, dy / l, f)]);
    }
    this.leavesOff(p, 2.6 * q, 4.4 * q);
      for (const g of this.G.values()) for (const [k, c] of this.at(g)) { const x = c[0] - p[0], y = c[1] - p[1], z = c[2] - p[2], d = Math.max(.6, Math.hypot(x, y, z) - g.rad); if (d > r) continue;
      this.kick(g, k, c, p, 9 * q / (d + 1.5), d); } return n;
  }
  // 木が爆風を受ける。f = 強さ（1 = 火の玉のふちの外くらい）
  gust(t, x, y, f) {
    if (t.down) return; const A = Math.min(.62, f * .42) * (1 + .25 * (t.r() - .5)) * Math.min(1, 9 / t.H + .35); t.vx += x * A * t.w; t.vy += y * A * t.w;
      const loss = t.v.u.uBare.value > .5 ? 0 : cl((f - .30) * .85 * (.8 + .4 * t.r())), n = Math.round(cl(loss - t.loss, 0, 1) * (this.low ? 120 : 420) * Math.min(1.6, t.R / 3));
      t.loss = Math.max(t.loss, loss * .92); if (n > 6) this.leaves(t, n, x, y, f);
    if (f > .5) this.on('leaves', { p: [t.p.x, t.p.y, t.p.z + t.H * .6], size: cl(f, .4, 1.5) }); if (f > (.72 + 1.15 * t.D) * (.85 + .3 * t.r())) this.fell(t, x, y, f);
  }
  // 折る・倒す
  fell(t, x, y, f) {
    if (t.down) return; t.down = 1; const a = (t.r() - .5) * .5, c = Math.cos(a), s = Math.sin(a); t.dx = x * c - y * s; t.dy = x * s + y * c; t.ax = new V3(-t.dy, t.dx, 0); this.map.col.cut(t.i);
      const g = [t.p.x, t.p.y, t.p.z + .8]; this.on('crack', { p: g, size: cl(t.D * 3.2, .35, 1.6) });
      this.sparks?.burst({ p: g, n: 60, kind: 'grit', dir: [t.dx, t.dy, .6], v: [2, 9], spread: .8, size: [.012, .06], life: [2, 4], color: [.42, .30, .17] });
    if (f > 1.35 && t.D < .30 && t.H < 13 && this.phys?.body) {                       // 途中で折れて飛ぶ
      t.cut = cl(.35 + t.r() * 1.2, .3, t.H * .4); const h = t.H - t.cut, q = new T.Quaternion(), v = 3.4 * f * (1 - t.D), M = new T.Matrix4(), O = new T.Matrix4().makeTranslation(0, 0, -(t.cut + h / 2));
        t.top = new T.Matrix4().makeTranslation(t.p.x, t.p.y, t.p.z);
      const b = this.phys.body({ p: [t.p.x, t.p.y, t.p.z + t.cut + h / 2 + .1], q, half: [Math.max(.12, t.R * .30), Math.max(.12, t.R * .30), h / 2], mass: cl(550 * t.D * t.D * t.H, 12, 420),
        v: [t.dx * v, t.dy * v, 1.5 + f * 1.3], w: [-t.dy * f * .9 + (t.r() - .5), t.dx * f * .9 + (t.r() - .5), (t.r() - .5) * 2], draw: (m, end) => { t.top.multiplyMatrices(m, O);
        if (end && !t.rest) { t.rest = true; } } }); t.body = b; t.air = true;
    } else { t.cut = t.H > 5 ? .25 + t.r() * .7 : .15; t.om = .16 + .22 * f / (1 + t.H * .05); t.th = .03; }
  }
  // 倒れていく木: 根元の折れ口を軸に、重さで加速する。枝先が地面か屋根に着くと、枝がばねになって少し跳ねる
  topple(t, dt) {
    const L = t.H - t.cut, s = Math.sin(t.th), c = Math.cos(t.th); let a = 1.5 * 9.81 / L * s - .28 * t.om * Math.abs(t.om), hit = 0;
      for (const u of [.45, .72, .95]) { const x = t.p.x + t.dx * L * u * s, y = t.p.y + t.dy * L * u * s, z = t.p.z + t.cut + L * u * c, w = t.R * (u > .9 ? .16 : .42) * (1 - t.loss * .4) * Math.min(1,
      t.th * 1.4), f = this.map.col.floor(x, y, z + 1.2, 40), d = f ? f.z + w - z : -1; if (d > 0) { a -= (70 * d / L + 5.5 * t.om) * (1.2 - u * .5); hit = Math.max(hit, d);
      if (!t.hit) { t.hit = 1; this.on('fall', { p: [x, y, f.z + .2], size: cl(t.H / 9, .4, 2), m: cl(600 * t.D * t.D * t.H, 20, 1500) });
      this.leaves(t, this.low ? 40 : 130, t.dx * .3, t.dy * .3, .25, [x, y, f.z + 1]); this.sparks?.burst({ p: [x, y, f.z + .1], r: 1.5, n: 90, kind: 'grit', v: [1, 5], life: [2, 3], color: [.30, .24, .17] });
      } } }
    // 着いたあと、根元も折れ口からすべり落ちる
    t.om += a * dt; if (t.hit && t.om < 0 && t.om > -.03 && hit < .02) t.om *= .9; t.th += t.om * dt; if (t.th > 2.2) { t.th = 2.2; t.om = 0; } if (t.hit) { t.sl = Math.min(1, (t.sl || 0) + dt * 1.6);
      t.still = Math.abs(t.om) < .025 ? (t.still || 0) + dt : 0; if (t.still > .7) t.rest = true; }
  }
  leaves(t, n, x, y, f, at) { if (!this.sparks || n < 1) return; const P = this.palette(t.id), c = at || [t.p.x + x * t.R * .2, t.p.y + y * t.R * .2, t.p.z + t.v.cb * t.sz + (t.H - t.v.cb * t.sz) * .5];
    for (let k = 0; k < 2; k++) this.sparks.burst({ p: c, r: Math.max(1, t.R * .85), n: n >> 1, kind: 'ash', dir: [x, y, .35], v: [1 + f * 2, 4 + f * 13], spread: .9, size: [.035, .085], life: [3, 8.5],
    color: k ? P[1] : P[0], rise: .15 }); }
  palette(id) { const a = this.map.U.uPal.value.image.data, o = id * 16; return [[a[o] * 1.4, a[o + 1] * 1.4, a[o + 2] * 1.4], [a[o + 4], a[o + 5], a[o + 6]]]; }

  // ── 燃える
  burn({ p, r = 4, power = 1, soft = false }) {
    if (!soft || this.fr % 5 === 0) for (const [d, i, , , h] of this.around(p, r + 3, 8)) { const I = this.v.I, o = i * 8, t0 = this.M.get(i), R = t0 ? t0.R : this.v.V[I[o + 6]].real[1] * I[o + 4];
      if (d > r + R * .55 || (t0 && t0.fire) || this.lit > (this.low ? 2 : 5)) continue; if (soft && (i * .6180339 + this.fr * .0371) % 1 > .35) continue; const t = this.take(i);
      if (t) this.ignite(t, soft ? .3 : .1 + d * .15); }
    if (!soft) this.leavesOff(p, r * .35, r * .75); else if (this.fr % 3 === 0) this.leavesOff(p, .5, 1.1);
  }
  ignite(t, w = 0) { if (t.fire) return; t.fire = 1e-6; t.fw = w; this.lit++; }
  blaze(t, dt) {
    if ((t.fw -= dt) > 0) return; const a = t.fire += dt, big = cl(t.R / 3.2, .4, 1.5), T_ = 11 + 5 * big; t.hot = cl(a / 2.5) * (1 - cl((a - T_) / 9)); t.char = Math.max(t.char, cl((a - .6) / 6.5));
      t.loss = Math.max(t.loss, cl((a - 1.2) / (T_ * .75)) * .97); const n = t.fn || 0, z0 = t.v.cb * t.sz, N = t.down ? 2 : t.H > 9 ? 5 : t.H > 5 ? 4 : 3;
      if (n < N && a > n * .85 && (!t.down || (t.top ? t.rest : t.hit))) { t.fn = n + 1;
      const u = N > 1 ? n / (N - 1) : 0, c = this.eye || t.p, w = Math.atan2(c.y - t.p.y, c.x - t.p.x) + (n ? (n % 2 ? 1 : -1) * (.35 + .75 * t.r()) : 0), l = t.down && t.th > 1 ? t.H * (.38 + .34 * n) : 0,
      R = t.down ? t.R * .5 : t.R * (.82 - .45 * u), g = cl(t.R / 2.3, .6, 1.7), q = t.top && new V3(0, 0, z0 + (t.H - z0) * (.25 + .5 * u)).applyMatrix4(t.top);
      this.on('fire', { p: q ? [q.x, q.y, Math.max(t.p.z - 3, q.z - t.R * .6)] : [t.p.x + (t.dx || 0) * l + Math.cos(w) * R, t.p.y + (t.dy || 0) * l + Math.sin(w) * R,
      t.p.z + (t.down ? .15 : z0 + (t.H - z0) * (.02 + u * .72))], size: (1.25 - u * .45) * g, t: T_ + 2 - n * .7, smoke: n === 0 || n === N - 1 }); }
    if (a > 4 + t.r() * 40 * dt && !t.spread) { t.spread = 1; for (const [d, i] of this.around([t.p.x, t.p.y, t.p.z + 2], t.R + 2.6, 6)) if (i !== t.i && this.lit < (this.low ? 3 : 6) && t.r() < .55) {
      const q = this.take(i); if (q && !q.fire) this.ignite(q, 1 + t.r() * 4); } } if (a > T_ + 9) { t.fire = 0; t.done = true; t.hot = 0; this.lit--; }
  }

  // ── 生け垣・下草・草の株: 範囲の中の葉の板を、地面の下へ送る
  leavesOff(p, r0, r1) {
    const C = this.v && this.map.green?.C; if (!C || r1 < .3) return; let n = 0;
      for (const k of ['hedge', 'bush', 'tuft']) for (const c of C[k]) { if (Math.abs(c.x - p[0]) > r1 + 40 || Math.abs(c.y - p[1]) > r1 + 40) continue;
      const g = c.m[0].geometry, at = g.attributes.aP, A = at.array, x = (p[0] - c.x) * 512, y = (p[1] - c.y) * 512, z = (p[2] - c.z) * 512, R = r1 * 512, R0 = r0 * 512; let m = 0;
      for (let i = 0; i < c.n; i++) { const o = i * 4, dx = A[o] - x, dy = A[o + 1] - y, dz = A[o + 2] - z; if (dx > R || dx < -R || dy > R || dy < -R || dz > R || dz < -R) continue;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > R0 + (R - R0) * ((i * 97 + 31) % 256) / 256) continue; if (!this.H.has(at)) this.H.set(at, A.slice()); A[o + 2] = -32768; m++; }
      if (m) { at.needsUpdate = true; n += m; } }
    if (n > 25) { this.sparks?.burst({ p, r: r1 * .7, n: Math.min(260, n), kind: 'ash', dir: [0, 0, 1], v: [2, 11], spread: 1.6, size: [.02, .055], life: [2.5, 7], color: [.07, .11, .03], rise: .2 });
      const col = this.map.col, F = col.F, L = []; col.near(p[0] - r1, p[1] - r1, p[0] + r1, p[1] + r1, i => { const o = i * 9; if (i >= col.n1 || F[o] > 9e6 || col.from(i)) return;
      const z0 = Math.min(F[o + 2], F[o + 5], F[o + 8]), z1 = Math.max(F[o + 2], F[o + 5], F[o + 8]); if (z1 > p[2] - r1 && z0 < p[2] + r1) L.push(i); }); for (const i of L) col.kill(i);
      if (L.length) this.phys?.stale?.([p[0] - r1 - 20, p[1] - r1 - 20, p[0] + r1 + 20, p[1] + r1 + 20]); }
  }

  // ── 置いた物。区画 g の k 番のまん中
  at(g) { if (g.C) return g.C; const M = new T.Matrix4(), o = g.L[0], b = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox), c = b.getCenter(new V3()), L = [];
    for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, M); const v = c.clone().applyMatrix4(M); L.push([k, [v.x, v.y, v.z]]); } return g.C = L; }
  kick(g, k, c, p, f, d) {
    if (g.win && f > .6 && !g.win.has(k)) { g.win.add(k); this.q.push([this.t + d / 340 + .02, () => this.panes(g, k, c, f)]); } if (g.moved.has(k)) return;
      if (g.how === 'weed') { if (f > 1.25) { g.moved.set(k, null); this.hide(g, k); } return; } const m = g.mass, need = g.how === 'post' ? .55 + m / 700 : m < 25 ? .30 : m < 120 ? .45 : .80 + m / 6000;
      if (f < need) return; const v = 10.5 * Math.pow(f, 1.25) * Math.pow(20 / (m + 20), .33); this.q.push([this.t + d / 340, () => this.send(g, k, c, p, v, f)]);
  }
  // 車とバスの窓が割れる: 窓の層だけを消し、破片と音を頼む
  panes(g, k, c, f) { const Z = new T.Matrix4().makeScale(0, 0, 0); for (const o of g.L) if (k < o.count && /_(glass|clear)$/.test(o.name)) { this.keep(o); o.setMatrixAt(k, Z);
    o.instanceMatrix.needsUpdate = true; } this.on('glass', { p: [c[0], c[1], c[2] + .3], r: g.rad + .9, n: 9, power: cl(f, .4, 1.4) }); }
  toss(L, { p, power = 1 }) { for (const { o, k } of L) { const g = this.of.get(o); if (!g || g.moved.has(k)) continue; const c = this.at(g).find(q => q[0] === k)?.[1]; if (!c) continue;
    if (g.how === 'weed') { g.moved.set(k, null); this.hide(g, k); continue; } const d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]), f = cl(4 / (d + 1), .4, 2) * power;
    this.send(g, k, c, p, 9 * f * Math.pow(20 / (g.mass + 20), .33), f); } }
  hide(g, k) { const Z = new T.Matrix4().makeScale(0, 0, 0); for (const o of g.L) if (k < o.count) { this.keep(o); o.getMatrixAt(k, this.m1 ||= new T.Matrix4()); Z.elements[12] = this.m1.elements[12];
    Z.elements[13] = this.m1.elements[13]; Z.elements[14] = this.m1.elements[14]; o.setMatrixAt(k, Z); o.instanceMatrix.needsUpdate = true; } this.dead(g, k); }
  keep(o) { if (!this.B.has(o)) this.B.set(o, { a: o.instanceMatrix.array.slice(), f: o.frustumCulled }); o.frustumCulled = false; }
  dead(g, k) { this.lay(g, k); const col = this.map.col; let b = null; for (const s of this.src.get(g.name + '|' + k) || []) for (let i = s.n0; i < s.n0 + s.n; i++) { const F = col.F, o = i * 9;
    if (F[o] < 9e6) { b ||= [1e9, 1e9, -1e9, -1e9]; b[0] = Math.min(b[0], F[o]); b[1] = Math.min(b[1], F[o + 1]); b[2] = Math.max(b[2], F[o]); b[3] = Math.max(b[3], F[o + 1]); } col.kill(i); }
    if (b) this.phys?.stale?.([b[0] - 1, b[1] - 1, b[2] + 1, b[3] + 1]); }
  send(g, k, c, p, v, f) {
    if (g.moved.has(k) || !this.phys?.body) return; const r = rng(k * 71 + g.name.length * 13 + 3), M0 = new T.Matrix4(), o = g.L[0], b = o.geometry.boundingBox; o.getMatrixAt(k, M0);
      const e = M0.elements, S = [0, 4, 8].map(i => Math.hypot(e[i], e[i + 1], e[i + 2])), sz = b.getSize(new V3()), half = [sz.x * S[0] / 2, sz.y * S[1] / 2, sz.z * S[2] / 2].map(x => Math.max(.03, x)),
      q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(M0)), post = g.how === 'post', C = new T.Matrix4().compose(new V3(...c), q, new V3(1, 1, 1)),
      off = C.clone().invert().multiply(M0), L = g.L.filter(x => k < x.count), off2 = L.map(x => { x.getMatrixAt(k, this.m1 ||= new T.Matrix4()); return C.clone().invert().multiply(this.m1); });
    if (post) { half[0] = Math.min(half[0], .22); half[1] = Math.min(half[1], .22); } let x = c[0] - p[0], y = c[1] - p[1], z = c[2] - p[2]; const l = Math.hypot(x, y) || 1; x /= l; y /= l; this.dead(g, k);
      for (const m of L) this.keep(m); if (/^(lamp|wall_lamp)/.test(g.name)) this.dim(c, half);
      const M = new T.Matrix4(), h = half[2] * 2, w = post ? v / Math.max(1.5, h) * 1.1 : cl(v * .55, .5, 7) * (g.mass > 5000 ? .55 : 1), R = () => r() - .5;
    const body = this.phys.body({ p: [c[0], c[1], c[2] + .03], q, half, mass: g.mass, mat: /^(car|bus|liner|bike|lamp|sign|pole|vending|trash|bollard|mirror|ac_|board)/.test(g.name) ? 'steel' : 'wood',
      v: post ? [x * v * .42, y * v * .42, .4] : [x * v + R() * v * .3, y * v + R() * v * .3, v * (.28 + .3 * r()) + .6], w: post ? [-y * w, x * w, R() * .8] : [-y * w + R() * w, x * w + R() * w,
      R() * w * 1.2], draw: (m, end) => { L.forEach((q, i) => { M.multiplyMatrices(m, off2[i]); q.setMatrixAt(k, M); q.instanceMatrix.needsUpdate = true; }); if (end) this.land(g, k, L, off2, m.clone()); } });
      g.moved.set(k, body); if (post) this.on('crack', { p: [c[0], c[1], c[2] - half[2]], size: .5, mat: 'steel' });
    if (g.win && f > 1.1) { const P = body;
      this.q.push([this.t + .8 + r() * 1.5, () => { const t = P.b && P.p1 ? [P.p1.x, P.p1.y, P.p1.z + .3] : c; this.on('fire', { p: t, size: g.mass > 5000 ? 2.4 : 1.5, t: 26 }); }]); }
  }
  // 止まった所で、当たり判定に戻す
  land(g, k, L, off, m) { const col = this.map.col, S = this.src.get(g.name + '|' + k) || [], M = new T.Matrix4(), v = new V3(); let n = 0; for (const s of S) n += s.n; if (!n || n > 9000) return;
    const F = new Float32Array(n * 9); let w = 0; const b = [1e9, 1e9, -1e9, -1e9], box = n > 60, inv = m.clone().invert(), lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9); for (const s of S) { const j = L.indexOf(s.o); if (j < 0) continue; M.multiplyMatrices(m, off[j]);
    const p = s.o.geometry.attributes.position, ix = s.o.geometry.index; for (let i = 0; i < s.n * 3; i++) { v.fromBufferAttribute(p, ix.getX(i)).applyMatrix4(M); F[w++] = v.x; F[w++] = v.y; F[w++] = v.z;
    if (box) { v.applyMatrix4(inv); lo.min(v); hi.max(v); v.set(F[w - 3], F[w - 2], F[w - 1]); }
    b[0] = Math.min(b[0], v.x); b[1] = Math.min(b[1], v.y); b[2] = Math.max(b[2], v.x); b[3] = Math.max(b[3], v.y); } } this.lay(g, k); let G = F.subarray(0, w);
    if (box && w) { // 自転車や車の細かい形のままだと、1 台 1,600 枚になる。箱の 12 枚で持つ
      const c = [0, 1, 2, 3, 4, 5, 6, 7].map(i => v.set(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z).applyMatrix4(m).toArray()); G = new Float32Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5].flatMap(i => c[i])); }
    (this.laid ||= new Map()).set(g.name + '|' + k, col.patch(G)); this.phys?.stale?.(b); }
  // 前に着地した所の当たり判定を外す（また飛んだとき・着地し直すとき）
  lay(g, k) { const q = g.name + '|' + k, h = this.laid?.get(q); if (h) this.map.col.unpatch(h); this.laid?.delete(q); }
  // 外灯が倒れたら、灯りのにじみも消す
  dim(c, half) { const a = this.map.glow?.o?.geometry.attributes.aP; if (!a) return; const A = a.array;
    for (let i = 0; i < A.length; i += 3) if (Math.hypot(A[i] - c[0], A[i + 1] - c[1]) < Math.max(half[0], half[1], .5) + 1.2 && Math.abs(A[i + 2] - c[2]) < half[2] + .6) {
    (this.gl ||= []).push([i + 2, A[i + 2]]); A[i + 2] = -999; a.needsUpdate = true; } }

  // ── 地震
  shake({ a = 1, t1 = 1.3, t = 11, p, r = 60 }) { this.sh = { a, t0: this.t, t1, t }; for (const [, i] of this.around(p, r, this.low ? 40 : 90)) this.take(i); const R = rng(17);
    for (const g of this.G.values()) { if (g.how === 'weed' || g.mass > 400) continue; for (const [k, c] of this.at(g)) { const d = Math.hypot(c[0] - p[0], c[1] - p[1]);
    if (d > r || R() > (g.how === 'post' ? .12 : g.mass < 70 ? .5 : .15)) continue; const w = t1 + .5 + R() * (t - t1 - 2), an = R() * 6.283;
    this.q.push([this.t + w, () => this.send(g, k, c, [c[0] - Math.cos(an) * 3, c[1] - Math.sin(an) * 3, c[2] - 1], g.how === 'post' ? 1.2 : 1.1 + R() * 1.3, .4)]); } } }

  // ── 描く
  slot(id) {
    let e = this.S[id]; if (e) return e;
      const s = this.v.set[id], n = 24, mk = (src, geo, vs, fs, dv, df, dd) => { const m = src.material, u = m.uniforms,
      M = (v, f, o) => new T.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: { ...u, uHot: this.uHot }, ...o }), g = new T.BufferGeometry();
      for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.setDrawRange(geo.drawRange.start, geo.drawRange.count);
      const X = new T.InstancedBufferAttribute(new Float32Array(this.cap * 2 * 4), 4), B = new T.InstancedBufferAttribute(new Float32Array(this.cap * 2 * 4), 4); X.setUsage(T.DynamicDrawUsage);
      B.setUsage(T.DynamicDrawUsage); g.setAttribute('aX', X); g.setAttribute('aB', B);
      const o = new T.InstancedMesh(g, M(vs(m.vertexShader), fs(m.fragmentShader), { side: T.DoubleSide, alphaToCoverage: m.alphaToCoverage, defines: { ...m.defines } }), this.cap * 2);
      o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.frustumCulled = false; o.matrixAutoUpdate = false; o.count = 0; o.castShadow = true; o.receiveShadow = false;
      o.customDepthMaterial = M(dv, df, { side: T.DoubleSide, defines: dd || {} }); this.v.root.add(o); return { o, X, B, n: 0 }; };
    const wv = woodV(s.w0.material.vertexShader), cv = cardV(s.c0.material.vertexShader), cf = cardF(s.c0.material.fragmentShader);
      return this.S[id] = { w: mk(s.w0, s.v.wood, woodV, woodF, wv, 'precision highp float; varying vec4 vX; varying float vLz; void main(){ if((vLz-vX.z)*vX.w<0.) discard; gl_FragColor=vec4(1.); }'),
      c0: mk(s.c0, s.v.card, cardV, cardF, cv, cf, { SHADOWPASS: 1 }), c1: mk(s.c1, s.c1.geometry, cardV, cardF, cv, cf, { SHADOWPASS: 1 }) };
  }
  row(q, m, t, x) { const j = q.n++; if (j >= this.cap * 2) return; q.o.instanceMatrix.array.set(m.elements, j * 16); q.X.array.set(x, j * 4); q.B.array.set([t.bx, t.by, t.H, t.hot], j * 4); }
  write(cam) {
    for (const e of this.S) if (e) e.w.n = e.c0.n = e.c1.n = 0; const m = this.m2 ||= new T.Matrix4(), Q = this.qa ||= new T.Quaternion(), Qz = this.qb ||= new T.Quaternion(), p = this.va ||= new V3(),
      s = this.vb ||= new V3(), c = cam.position; for (const t of this.M.values()) {
      const e = this.slot(t.id), near = Math.hypot(t.p.x - c.x, t.p.y - c.y) < (this.low ? 14 : 30), k = near ? e.c0 : e.c1, put = (x, crown) => { const a = m.elements; a[3] = 1; a[7] = t.rn; a[11] = t.id;
        this.row(e.w, m, t, x); if (crown) this.row(k, m, t, x); }; Qz.setFromAxisAngle(UP, t.a); s.set(t.sx, t.sx, t.sz);
      if (!t.down) { m.compose(t.p, Qz, s); put([t.loss, t.char, 0, 0], t.loss < .995); continue; } m.compose(t.p, Qz, s); const bx = t.bx, by = t.by, H = t.hot; t.bx = t.by = 0;
        put([t.loss, t.char, t.cut, -1], true); if (t.top) { m.copy(t.top).multiply(this.m3 ||= new T.Matrix4()).multiply(new T.Matrix4().compose(p.set(0, 0, 0), Qz, s)); put([t.loss, t.char, t.cut, 1], true);
        continue; }
      const u = t.sl || 0, L = u * u * t.cut; Q.setFromAxisAngle(t.ax, t.th).multiply(Qz); p.set(0, 0, -t.cut).applyAxisAngle(t.ax, t.th); p.x += t.p.x; p.y += t.p.y; p.z += t.p.z + t.cut - L + t.D * .4 * u;
        m.compose(p, Q, s); t.bx = -t.dx * cl(t.om, -1, 1) * .10; t.by = -t.dy * cl(t.om, -1, 1) * .10; put([t.loss, t.char, t.cut, 1], true); t.bx = bx; t.by = by;
    }
    for (const e of this.S) if (e) for (const q of [e.w, e.c0, e.c1]) { q.o.count = q.n; q.o.visible = q.n > 0; if (q.n) { q.o.instanceMatrix.needsUpdate = q.X.needsUpdate = q.B.needsUpdate = true; } }
  }
  update(dt, cam) {
    this.eye = cam?.position; this.fr++; this.t += dt; if (this.q.length) { const L = this.q.filter(q => q[0] <= this.t); if (L.length) { this.q = this.q.filter(q => q[0] > this.t);
      L.sort((a, b) => a[0] - b[0]); for (const q of L) q[1](); } } if (!this.M.size) return; const ex = this.map.exposure || 1; this.uHot.value = 3.2 * Math.pow(1.14 / Math.max(ex, .3), .75); let live = false;
    if (dt > 0) { const S = this.sh, u = S ? this.t - S.t0 : 0; if (S && u > S.t) this.sh = null; const N = Math.max(1, Math.ceil(dt / .017)), h = dt / N;
      for (const t of this.M.values()) { if (t.fire) { this.blaze(t, dt); live = true; } if (t.down) { if (t.top) { if (!t.rest) live = true; } else if (!t.rest) { live = true;
      for (let i = 0; i < N; i++) this.topple(t, h); } continue; } const q = S ? S.a * (u < S.t1 ? .15 : Math.min(1, (S.t - u) / 2)) * 2.6 : 0;
      if (!q && Math.abs(t.bx) + Math.abs(t.by) < .0015 && Math.abs(t.vx) + Math.abs(t.vy) < .004) { t.bx = t.by = t.vx = t.vy = 0; continue; } live = true;
      for (let i = 0; i < N; i++) { const w = t.w, k = .13 + .1 * Math.hypot(t.bx, t.by), fx = q * Math.sin(u * 8.6 + t.rn * 5 + t.p.x * .2), fy = q * Math.sin(u * 7.9 + t.rn * 9 + t.p.y * .2);
      t.vx += (-w * w * t.bx - 2 * k * w * t.vx + fx) * h; t.vy += (-w * w * t.by - 2 * k * w * t.vy + fy) * h; t.bx += t.vx * h; t.by += t.vy * h; } } }
    this.write(cam); const sh = this.map.sky.sun.shadow; if (this.fresh) { this.fresh = false; this.v.dirty = true; const f = this.map.focus; if (f) this.map.shadowBox(f[0], f[1], this.map.shadowR || 95);
      this.far = true; } if (live && this.fr % 2 === 0) sh.needsUpdate = true; if (!live && this.far) { this.far = false; sh.needsUpdate = true; this.map.far(); }
  }
  // もとに戻す
  reset() { this.laid = null;
    this.q.length = 0; this.sh = null; this.lit = 0; const I = this.v.I, n = this.M.size; for (const t of this.M.values()) { const o = t.i * 8; I[o + 4] = t.sx; I[o + 5] = t.sz; this.map.col.cut(t.i, false); }
      this.M.clear(); for (const e of this.S) if (e) for (const q of [e.w, e.c0, e.c1]) { q.o.count = 0; q.o.visible = false; } for (const [o, b] of this.B) { o.instanceMatrix.array.set(b.a);
      o.instanceMatrix.needsUpdate = true; o.frustumCulled = b.f; } this.B.clear(); for (const g of this.G.values()) { g.moved.clear(); g.win && g.win.clear(); }
    for (const [at, a] of this.H) { at.array.set(a); at.needsUpdate = true; } this.H.clear(); if (this.gl) { const a = this.map.glow.o.geometry.attributes.aP; for (const [i, z] of this.gl) a.array[i] = z;
      a.needsUpdate = true; this.gl = null; } this.fresh = this.far = false; if (n) { this.v.dirty = true; const f = this.map.focus; if (f) this.map.shadowBox(f[0], f[1], this.map.shadowR || 95);
      this.map.far(); }
  }
}
