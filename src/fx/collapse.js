// 棟の崩壊。本物の形を、階・柱の間・外壁の面に沿った板に切り分け、中の床・梁・柱・間仕切りを作り足す。板は骨組みの崩れ方の式で動き、支えを失った順に剛体になって落ち、当たって割れ、がれきの山で止まる
//   const fall = new Collapse(map, cut, phys, rooms);  fall.plan('kappa');  fall.start({ name: 'kappa', mode: 'implode', dir: [1, 0, 0], seed: 1 });  毎コマ fall.update(dt);  fall.reset()
//   mode  'implode' 発破解体（下の階の柱が 1 列ずつ破裂し、まん中から沈む） / 'topple' dir の向きへ倒れる / 'quake' 地震（1 つの階がつぶれ、上がずれる）
//   fall.on('puff', f) ほこり（smoke.puff に渡す値） / on('sound', f) { kind, p, … } / on('shake', f) { p, power, t } / on('phase', f) { k: 'charge' | 'fall' | 'land' | 'rest', name, p }
import * as T from '../../lib/three.module.min.js';
import * as R from '../../lib/rapier/rapier.es.js';
import { U, uber, pieceDepth } from '../uber.js';
import { Out, rng, noise } from './cutwork.js'; import { top as dTop, ceil as dCeil } from './deck.js';

const { min, max, abs, floor, ceil, round, hypot, PI, sin, cos, exp, sqrt } = Math, clamp = (x, a, b) => min(b, max(a, x)), H0 = 1 / 60, G = 9.81, W_ = .8, LIM = 250, LIVE = 260,
  sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
let H = H0;      // 今の時間の刻み（秒）
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const kindOf = (m, r) => /wood|plank|deck_w/.test(m) ? 'wood' : /brick/.test(m) ? 'brick' : /steel|alu|galv|iron|rail|inox|metal|rod/.test(m) ||
  /^(rail|louver|frame|pipe|equip|tank|steel|fence)$/.test(r) ? 'steel' : /plaster|ceil|board/.test(m) || r === 'interior' ? 'plaster' : 'conc';
const THICK = { wall: .2, roof: .22, slab: .2, floor: .18, ground: .14, stair: .16, interior: .08, panel: .04, soffit: .06, frame: .03, rail: .02, louver: .02, equip: .03, tank: .03, trim: .08, sign: .02 };

// ── 多角形を平面 a x + b y + c z ≤ h で切る。V = 点ごとに 5 数（位置 3、重心座標 2）、E = 辺の札（−1 もとの辺、0 以上 = 切った平面の番号）
const DD = new Float64Array(256);
function clip(q, P, id) {
  const V = q.V, E = q.E, k = E.length, a = P[0], b = P[1], c = P[2], h = P[3]; let i_ = 0, o_ = 0;
    for (let i = 0, j = 0; i < k; i++, j += 5) { const d = a * V[j] + b * V[j + 1] + c * V[j + 2] - h; DD[i] = d > -1e-4 && d < 1e-4 ? 0 : d; if (DD[i] < 0) i_++; else if (DD[i] > 0) o_++; }
    if (!o_) return i_ ? q : null; if (!i_) return null;
  const v = [], e = []; for (let i = 0; i < k; i++) { const j = i + 1 === k ? 0 : i + 1, da = DD[i], db = DD[j], p = i * 5, r = j * 5;
    if (da <= 0) { v.push(V[p], V[p + 1], V[p + 2], V[p + 3], V[p + 4]); if (db <= 0) e.push(E[i]);
    else if (da < 0) { const t = da / (da - db); e.push(E[i], id); for (let u = 0; u < 5; u++) v.push(V[p + u] + (V[r + u] - V[p + u]) * t); } else e.push(id); } else if (db < 0) {
    const t = da / (da - db); for (let u = 0; u < 5; u++) v.push(V[p + u] + (V[r + u] - V[p + u]) * t); e.push(E[i]); } } return e.length > 2 ? { V: v, E: e } : null;
}
const flat = (L, z = 0) => { const V = []; for (let i = 0; i < L.length; i += 2) V.push(L[i], L[i + 1], z, 0, 0); return { V, E: new Array(L.length / 2).fill(-1) }; };

// ── 飛ぶ小さながれき。置いた物と同じ描き方で、位置だけを式で決める
const chunk = (seed, o) => { const q = rng(seed), P = [], N = [], I = [];
  const add = (B, m) => { const S = 6, R_ = []; for (let i = 0; i < S; i++) { const t = (i + (q() - .5) * .7) / S * 2 * PI, r = .62 + .38 * q(); R_.push([cos(t) * r * B[0], sin(t) * r * B[1]]); }
  const z0 = -B[2] * (.8 + .2 * q()), z1 = B[2] * (.7 + .3 * q()), up = R_.map(([x, y]) => [x * (.7 + .3 * q()) + m[0], y * (.7 + .3 * q()) + m[1], z1 * (.75 + .5 * q()) + m[2]]),
  dn = R_.map(([x, y]) => [x + m[0], y + m[1], z0 * (.8 + .4 * q()) + m[2]]), tri = (a, b, c) => { const e = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]),
  l = hypot(...e) || 1, k = P.length / 3; for (const p of [a, b, c]) { P.push(...p); N.push(e[0] / l, e[1] / l, e[2] / l); } I.push(k, k + 1, k + 2); };
  for (let i = 1; i + 1 < S; i++) { tri(up[0], up[i], up[i + 1]); tri(dn[0], dn[i + 1], dn[i]); }
  for (let i = 0; i < S; i++) { const j = (i + 1) % S; tri(dn[i], dn[j], up[j]); tri(dn[i], up[j], up[i]); } }; for (const [B, m] of o) add(B, m); return { P, N, I }; };
const CHIP = { // 形 [半分の寸法, 中心] の並び（大きさ 1 のとき）、材質、割合、動かすときの大きさの幅
  a: { s: [[[.5, .42, .30], [0, 0, 0]]], m: 'fx_conc', w: 5, z: [.10, .55] }, b: { s: [[[.62, .40, .16], [0, 0, 0]]], m: 'fx_conc', w: 4, z: [.18, .9] },
    c: { s: [[[.55, .5, .10], [0, 0, 0]]], m: 'fx_wall', w: 2, z: [.15, .7] }, d: { s: [[[.8, .22, .03], [0, 0, 0]], [[.7, .20, .03], [.2, .1, .1]]], m: 'fx_wood', w: 1, z: [.3, .9] },
  e: { s: [[[1, .02, .02], [0, 0, 0]], [[.8, .018, .018], [.1, .12, .06]], [[.9, .018, .018], [-.1, -.14, .03]]], m: 'fx_rebar', w: 1, z: [.5, 1.4] },
    f: { s: [[[.8, .05, .05], [0, 0, 0]]], m: 'fx_steel', w: 1, z: [.5, 1.6] }
};
class Chips {
  constructor(map, cut, cap = 1500) {
    this.map = map; this.K = Object.values(CHIP).map(k => ({ ...k })); const sum = this.K.reduce((s, k) => s + k.w, 0), am = cut.am || uber({ uv: new T.Vector3(0, 0, 1) });
      this.K.forEach((k, i) => { const { P, N, I } = chunk(i * 7 + 3, k.s), n = P.length / 3, g = new T.BufferGeometry(), mt = new Uint16Array(n * 2), uv = new Float32Array(n * 2), id = cut.mat(k.m);
      for (let v = 0; v < n; v++) { mt[v * 2] = id; const x = abs(N[v * 3]), y = abs(N[v * 3 + 1]); uv[v * 2] = (x > y ? P[v * 3 + 1] : P[v * 3]) * .5; uv[v * 2 + 1] = P[v * 3 + 2] * .5; }
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(N), 3));
      g.setAttribute('aMat', new T.BufferAttribute(mt, 2)); g.setAttribute('aU', new T.BufferAttribute(uv, 2)); g.setAttribute('aL', new T.BufferAttribute(new Uint16Array(n * 2), 2, true));
      g.setIndex(I); k.cap = ceil(cap * k.w / sum); k.o = new T.InstancedMesh(g, am, k.cap); k.o.name = 'fx_chip'; k.o.count = 0; k.o.frustumCulled = false; k.o.castShadow = k.o.receiveShadow = true;
      k.o.instanceMatrix.setUsage(T.DynamicDrawUsage); k.o.visible = false; map.root.parent.add(k.o); });
    this.reset();
  }
  // p から v で飛ばす。zf(x, y) = 落ちる所の高さ
  add(p, v, q, zf, k = 1, dl = 0) { let r = q() * 14, i = 0; while (i < this.K.length - 1 && (r -= this.K[i].w) > 0) i++; const K = this.K[i]; if (K.o.count >= K.cap) return;
    const s = (K.z[0] + (K.z[1] - K.z[0]) * q() ** 2.2) * k, n = K.o.count++, x = p[0], y = p[1]; let h = zf(x, y), t = 0;
    for (let u = 0; u < 2; u++) { const d = max(0, p[2] - h); t = (v[2] + sqrt(max(0, v[2] * v[2] + 2 * G * d))) / G; h = zf(x + v[0] * t * .94, y + v[1] * t * .94); } K.o.visible = true;
    this.L.push({ K, n, p, v, s, h: h + s * .12, t: -dl, tl: t, ax: new T.Vector3(q() - .5, q() - .5, q() - .5).normalize(), w: (2 + 7 * q()) / max(.35, s),
    q0: new T.Quaternion().setFromAxisAngle(new T.Vector3(q() - .5, q() - .5, q()).normalize(), q() * 6.28), b: 0 }); }
  step(dt) {
    if (!this.L.length) return; const M = new T.Matrix4(), Q = new T.Quaternion(), p = new T.Vector3(), S = new T.Vector3(), D = new Set(), L = []; for (const c of this.L) {
      c.t += dt; const t = clamp(c.t, 0, c.tl); p.set(c.p[0] + c.v[0] * t * .94, c.p[1] + c.v[1] * t * .94, c.p[2] + c.v[2] * t - G / 2 * t * t); Q.setFromAxisAngle(c.ax, c.w * t).multiply(c.q0);
        S.setScalar(c.t < 0 ? 1e-4 : c.s);
      if (c.t >= c.tl) { if (!c.b && c.tl > .35) { const u = min(3.2, G * c.tl * .28); c.b = 1; c.p = [p.x, p.y, max(c.h, p.z)]; c.v = [c.v[0] * .35, c.v[1] * .35, u]; c.t -= c.tl; c.tl = 2 * u / G;
        c.q0.copy(Q); c.w *= .6; } else { p.z = c.h; const e = new T.Euler().setFromQuaternion(Q, 'ZXY'); Q.setFromEuler(new T.Euler((c.s * 997 % 1 - .5) * .7, (c.s * 577 % 1 - .5) * .7, e.z, 'ZXY')); c.off = true; } }
      M.compose(p, Q, S); c.K.o.instanceMatrix.array.set(M.elements, c.n * 16); D.add(c.K); if (!c.off) L.push(c);
    } this.L = L; for (const K of D) K.o.instanceMatrix.needsUpdate = true;
  }
  reset() { this.L = []; for (const k of this.K) { k.o.count = 0; k.o.visible = false; } }
  off() { for (const k of this.K) { k.o.parent?.remove(k.o); k.o.geometry.dispose(); k.o.dispose(); } }
}

// 板の材質。もとの場所では焼いた光の地図、動いたあとは、まわりの山の高さからの深さで空からの光を決め（すき間の奥は暗い）、上を向いた面にはコンクリートのほこりが積もる
function skin(o, tab, pile, hm, hb) {
  const m = uber({ ...o, uv: new T.Vector3(0, 0, 1), piece: true }), f = m.onBeforeCompile, k = m.customProgramCacheKey;
    m.onBeforeCompile = s => { f(s); s.uniforms.uPc = tab; s.uniforms.uPile = pile; s.uniforms.uPH = hm; s.uniforms.uPB = hb;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', 'uniform vec4 uPile, uPB; uniform sampler2D uPH;\n#include <common>').replace('gVis=uLMon>.5?',
    '{ float mv=smoothstep(.15,3.5,distance(vWP,vRP)); vec4 l0=vec4(0.,0.,0.,.13); if(uLMon>.5){ l0=texture2D(uLM,vL); l0.rgb*=l0.rgb; } vec2 hp=(vWP.xy+N0.xy*.8-uPB.xy)*uPB.zw; ' +
    'float dp=max(0.,max(texture2D(uPH,hp).r,uPile.x)-vWP.z-max(N0.z,0.)*.3), r0=uLMon>.5?min(1.,l0.a/(.5+.5*Np.z+.18*(.5-.5*Np.z))*1.12+.04):1., op=gV0*r0*(.12+.76*exp(-dp*.60)); ' +
    'lm=mix(l0,vec4(l0.rgb*(1.-mv),op),mv); ' +
    'float gr=texture2D(uGrime,vRP.xy*.17+vRP.z*.11).r*.6+texture2D(uGrime,vRP.xy*.71-vRP.z*.37).g*.4, du=clamp(mv*(.26+.62*smoothstep(.15,.9,N0.z))*(.45+1.1*gr),0.,.86); ' +
    'gB=mix(gB,uPile.w>.5?vec3(.31,.225,.17):vec3(.325,.305,.265),du); gR=mix(gR,.97,du); gM*=1.-du; }\n gVis=uLMon>.5?');
    }; m.customProgramCacheKey = () => k() + 'fall'; return m;
}

export class Collapse {
  constructor(map, cut, phys, rooms) { this.map = map; this.cut = cut; this.phys = phys; this.rooms = rooms; this.f = {}; this.J = new Map();
    // GPU の計算プログラムを先に作っておくための、見えない小さな形（show の下ごしらえが、scene ごと compileAsync に渡し、visible にして 1 コマ描く）。頂点の並びの型も、本物とそろえる。これが無いと、崩れ始めで画面が止まる
    const t = new T.DataTexture(new Float32Array(16), 4, 1, T.RGBAFormat, T.FloatType), g = new T.BufferGeometry(); t.needsUpdate = true;
      for (const [k, a, n, w] of [['position', new Float32Array(9), 3], ['normal', new Int8Array(12), 4, true], ['aMat', new Uint16Array(6), 2], ['aU', new Float32Array(6), 2],
      ['aL', new Uint16Array(6), 2, true], ['aP', new Float32Array(3), 1]]) g.setAttribute(k, new T.BufferAttribute(a, n, !!w)); g.setIndex(new T.BufferAttribute(new Uint32Array(3), 1));
    const hm = new T.DataTexture(new Uint16Array(1), 1, 1, T.RedFormat, T.HalfFloatType),
      o = this.seed = new T.Mesh(g, skin({}, { value: t }, { value: new T.Vector4(0, 2.6, 0, 0) }, { value: hm }, { value: new T.Vector4(0, 0, 1, 1) })), dm = pieceDepth(), f = dm.onBeforeCompile;
      hm.needsUpdate = true; dm.onBeforeCompile = e => { f(e); e.uniforms.uPc = { value: t }; }; o.customDepthMaterial = dm; o.name = 'fx_fall0'; o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false; o.visible = false; map.root.parent?.add(o); }
  on(k, f) { (this.f[k] ||= []).push(f); } emit(k, e) { for (const f of this.f[k] || []) f(e); }
  get busy() { for (const j of this.J.values()) if (j.go && j.st !== 'rest') return true; return false; }

  // 割る用意を始める（1 コマに 10 ms ずつ、少しずつ進む）。→ { name, parts, levels, top, base } | null（表に無い棟）
  plan(name) { let j = this.J.get(name); if (j) return j.info; const tb = this.rooms?.building?.(name) || null; if (!tb?.length) { console.info('棟の表に無い: ' + name); return null; }
    j = { name, pre: name.split('#')[0] + '_', lone: name.includes('#'), tb, st: 'plan', t: 0, go: null, PL: [], row: 0, P: [], shp: new Map(), F: null }; this.J.set(name, j); this.lay(j); j.gen = this.build(j);
    const m = [...j.parts].sort((a, b) => b.h[0] * b.h[1] * (b.top - b.lv[0].z) - a.h[0] * a.h[1] * (a.top - a.lv[0].z))[0], neg = v => v.map(x => -x);      // ways = 横に倒れられる向き（いちばん大きい部分の 2 つの軸の両側。円筒なら 12 方向）
    j.info = { name, ways: m.R ? Array.from({ length: 12 }, (_, i) => [cos(i * PI / 6), sin(i * PI / 6), 0]) : [m.t, neg(m.t), m.b, neg(m.b)].map(v => [...v, 0]), parts: j.parts.length,
      levels: j.parts.map(p => p.lv.length - 1), top: max(...j.parts.map(p => p.top)), base: min(...j.parts.map(p => p.lv[0].z)), c: j.c, r: j.r }; return j.info; }
  start({ name, mode = 'implode', dir = [1, 0, 0], seed = 1, delay = 0 }) { if (!this.plan(name)) return false; const j = this.J.get(name); if (j.go) return false;
    const d = hypot(dir[0], dir[1]) || 1; j.go = { mode, dir: [dir[0] / d, dir[1] / d, 0], seed, delay }; return true; }

  // ── 1. 区切り: 部分（箱か円筒）ごとに、外壁の区画と、中の柱の間を決める
  lay(j) {
    const P_ = (a, b, c, h) => j.PL.push([a, b, c, h]) - 1; j.parts = j.tb.map((p, i) => {
      const a = (p.a || 0) * PI / 180, t = [cos(a), sin(a)], b = [-sin(a), cos(a)], lv = [];
        p.fl.forEach((z, k) => { const z1 = p.fl[k + 1] ?? p.rf, d = z1 - z, m = d > 6.2 ? round(d / 4.3) : 1;
        for (let u = 0; u < m; u++) lv.push({ z: z + d * u / m, fl: !u, H: d / m, st: k, rho: u + 1 < m ? .05 : .155 }); }); lv.push({ z: p.rf, fl: true, roof: true, H: 0, rho: 0, st: p.fl.length });
        const h = p.R ? [p.R, p.R] : p.h, n = p.R ? [round(2 * PI * p.R / 6.3), 0] : h.map((v, k) => max(1, round(2 * v / p.bay[k])));
      return { i, p, a, t, b, c: p.c, h, n, lv, R: p.R, use: p.use, W: min(W_, min(...h) * .42), top: p.rf, z: [], ch: p.ch || 3 };
    });
    const est = p => (p.R ? p.n[0] * 2 + 1 : p.n[0] * p.n[1] + 2 * (p.n[0] + p.n[1])) * (p.lv.length - 1); for (let k = 0; k < 90 && j.parts.reduce((s, p) => s + est(p), 0) > LIM; k++) {
      let b = null, bs = 1e9; for (const p of j.parts) if (!p.R) for (const u of [0, 1]) if (p.n[u] > 2 && 2 * p.h[u] / p.n[u] < bs) { bs = 2 * p.h[u] / p.n[u]; b = [p, u]; } if (!b) break; b[0].n[b[1]]--; }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of j.parts) {
      const { c, t, b, h, n, W } = p, pu = (v, s, e) => P_(s * e[0], s * e[1], 0, s * (v + c[0] * e[0] + c[1] * e[1])), X = (u, v) => [c[0] + t[0] * u + b[0] * v, c[1] + t[1] * u + b[1] * v];
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = X(u * h[0], v * h[1]); x0 = min(x0, q[0]); y0 = min(y0, q[1]); x1 = max(x1, q[0]); y1 = max(y1, q[1]); } p.X = X;
      // 部分の範囲。上に別の部分がのっているときは、屋根の高さで分ける
      p.rg = []; const e = .45; if (p.R) for (let i = 0; i < n[0]; i++) { const f = i / n[0] * 2 * PI, d = [cos(f), sin(f)]; p.rg.push([pu(p.R + e, 1, d), pu(p.R + e, -1, d)]);
        } else for (const [d, l] of [[t, h[0]], [b, h[1]]]) { p.rg.push([pu(l + e, 1, d), pu(l + e, -1, d)]); p.rg.push([pu(-l - e, -1, d), pu(-l - e, 1, d)]); }
      for (const q of j.parts) if (q !== p && hypot(q.c[0] - c[0], q.c[1] - c[1]) < max(...h) + max(...q.h) * .2) {
        if (q.lv[0].z > p.top - .8) p.rg.push([P_(0, 0, 1, p.top + .1), P_(0, 0, -1, -p.top - .1)]); else if (p.lv[0].z > q.top - .8) { p.rg.push([P_(0, 0, -1, -q.top - .1), P_(0, 0, 1, q.top + .1)]); p.on = q; } }
      // となりに背の高い部分があれば、屋根より上の物（となりのひさし・外壁の上のほう）は、そちらの物とみなす
      if (j.parts.some(q => q !== p && !(p.on === q) && q.top > p.top + 2 && q.lv[0].z < p.top - .8 && hypot(q.c[0] - c[0], q.c[1] - c[1]) < max(...h) + max(...q.h) + 4)) {
        p.cap = p.top + 1.6; p.rg.push([P_(0, 0, 1, p.cap), P_(0, 0, -1, -p.cap)]); }
      const add = z => { z.i = p.z.length; z.p = p; p.z.push(z); }, seg = (l, m) => Array.from({ length: m + 1 }, (_, i) => i === 0 ? -l : i === m ? l : -l + 2 * l * i / m);
      if (p.R) {
        const m = n[0], r1 = p.R * cos(PI / m) - W, r2 = p.R * .45, D = i => [cos((i + .5) / m * 2 * PI), sin((i + .5) / m * 2 * PI)],
          ray = i => { const f = i / m * 2 * PI; return [sin(f), -cos(f)]; }, at = (r, f) => [c[0] + r * cos(f), c[1] + r * sin(f)], cen = [];
        for (let i = 0; i < m; i++) { const d = D(i), a0 = i / m * 2 * PI, a1 = (i + 1) / m * 2 * PI, k0 = pu(0, 1, ray(i)), k1 = pu(0, -1, ray(i + 1)), hw = p.R * sin(PI / m), k = cos(PI / m);
          add({ wall: true, pl: [k0, k1, pu(r1, -1, d)], n: d, e: [-d[1], d[0]], c: at(p.R * k - W / 2 + .1, (a0 + a1) / 2), hw, du: 1, dv: 0 });
          add({ pl: [k0, k1, pu(r1, 1, d), pu(r2 * k, -1, d)], n: d, e: [-d[1], d[0]], c: at((r1 + r2) / 2, (a0 + a1) / 2), poly: [...at(r2, a0), ...at(r1 / k, a0), ...at(r1 / k, a1), ...at(r2, a1)],
          du: .6, dv: 0 }); cen.push([d, a0, r2 * k]); }
        add({ pl: cen.map(([d, , r]) => pu(r, 1, d)), n: t, e: b, c: [...c], poly: cen.flatMap(([, a0]) => at(r2, a0)), du: 0, dv: 0 }); p.col = [[0, 0]];
          for (let i = 0; i < m; i++) p.col.push([r2 * cos(i / m * 2 * PI), r2 * sin(i / m * 2 * PI)]);
      } else {
        const A = seg(h[0], n[0]), B = seg(h[1], n[1]), iu = h[0] - W, iv = h[1] - W;
        for (const s of [-1, 1]) for (let k = 0; k < n[1]; k++) { const v0 = B[k], v1 = B[k + 1], pl = [pu(s * iu, -s, t)]; if (k) pl.push(pu(v0, -1, b)); if (k + 1 < n[1]) pl.push(pu(v1, 1, b));
          add({ wall: true, pl, n: [t[0] * s, t[1] * s], e: b, c: X(s * (h[0] - W / 2), (v0 + v1) / 2), hw: (v1 - v0) / 2, du: n[0] / 2, dv: abs((v0 + v1) / 2) / (2 * h[1]) * n[1] }); }
        for (const s of [-1, 1]) for (let k = 0; k < n[0]; k++) { const u0 = max(A[k], -iu), u1 = min(A[k + 1], iu);
          add({ wall: true, pl: [pu(s * iv, -s, b), pu(u0, -1, t), pu(u1, 1, t)], n: [b[0] * s, b[1] * s], e: t, c: X((u0 + u1) / 2, s * (h[1] - W / 2)), hw: (u1 - u0) / 2,
          du: abs((u0 + u1) / 2) / (2 * h[0]) * n[0], dv: n[1] / 2 }); }
        for (let i = 0; i < n[0]; i++) for (let k = 0; k < n[1]; k++) { const u0 = max(A[i], -iu), u1 = min(A[i + 1], iu), v0 = max(B[k], -iv), v1 = min(B[k + 1], iv);
          add({ pl: [pu(u0, -1, t), pu(u1, 1, t), pu(v0, -1, b), pu(v1, 1, b)], n: t, e: b, c: X((u0 + u1) / 2, (v0 + v1) / 2), poly: [...X(u0, v0), ...X(u1, v0), ...X(u1, v1), ...X(u0, v1)],
          du: abs((u0 + u1) / 2) / (2 * h[0]) * n[0], dv: abs((v0 + v1) / 2) / (2 * h[1]) * n[1], ij: [i, k] }); }
        p.col = []; for (let i = 0; i <= n[0]; i++) for (let k = 0; k <= n[1]; k++) p.col.push([clamp(A[i], -iu + .4, iu - .4), clamp(B[k], -iv + .4, iv - .4), i === 0 || k === 0 || i === n[0] || k === n[1]]);
      }
      // 高さの区切り: 外壁は床のすぐ下、中は天井の裏まで床に付ける
      p.zb = p.lv.map((l, k) => k ? l.z - .28 : l.z - .28); p.cw = p.zb.map(z => [P_(0, 0, -1, -z), P_(0, 0, 1, z)]);
        p.ci = p.lv.map((l, k) => { const z = k ? l.z - .62 : l.z - .28; return [P_(0, 0, -1, -z), P_(0, 0, 1, z)]; }); p.fk = p.lv.map((l, k) => l.fl ? k : -1).filter(k => k >= 0);
    } j.box = [x0, y0, x1, y1]; j.c = [(x0 + x1) / 2, (y0 + y1) / 2, j.parts[0].lv[0].z]; j.r = hypot(x1 - x0, y1 - y0) / 2;
  }
  // 板を 1 枚用意する。面の中を、でたらめな割れ目で 1〜4 つに分けておく（当たったときに、ここで割れる）
  plate(j, z, k, kind, { e1, e2, e3, c, w, h, th, n = 1 }) {
    const q = j.q, P = { j, z, p: z.p, k, kind, e1, e2, e3, c, S: [], st: 0, h: [w, h, th], id: j.P.length }, sd = []; n = clamp(n, 1, 5); const wide = w > h, m = n < 3 ? 1 : 2;
      for (let i = 0; i < n; i++) { const a = m === 1 ? (i + .5) / n : (floor(i / 2) + .5) / ceil(n / 2), b = m === 1 ? .5 : (i % 2 + .5) / 2,
      s = ((wide ? a : b) + (q() - .5) * .30 / (wide ? ceil(n / m) : m)) * 2 - 1, t = ((wide ? b : a) + (q() - .5) * (m === 1 ? .7 : .22)) * 2 - 1; sd.push([s * w, t * h]); }
    const pt = (s, t) => [0, 1, 2].map(i => c[i] + e1[i] * s + e2[i] * t);
      for (let i = 0; i < n; i++) { const pl = [];
      for (let u = 0; u < n; u++) if (u !== i) { const a = sd[u][0] - sd[i][0], b = sd[u][1] - sd[i][1], l = hypot(a, b) || 1, N = [0, 1, 2].map(x => (e1[x] * a + e2[x] * b) / l),
      M = pt((sd[u][0] + sd[i][0]) / 2, (sd[u][1] + sd[i][1]) / 2); pl.push(j.PL.push([...N, dot3(N, M)]) - 1); } P.S.push({ row: j.row++, pl, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], P }); } j.P.push(P); return P;
  }

  // ── 2. 形を切り分ける（少しずつ進む）
  *build(j) {
    const { map, cut } = this, C = map.col, J = map.J, q = j.q = rng(j.name.split('').reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7)), PL = j.PL, up = [0, 0, 1]; j.tab = { value: null };
      j.pile = { value: new T.Vector4(j.parts[0].lv[0].z, 2.6, 0, 0) }; this.relief(j); j.stay = j.row++; j.src = [];
    const shape = (lm, o) => { const k = lm || 'x'; let s = j.shp.get(k); if (!s) j.shp.set(k, s = { out: new Out(60000, 180000), o: o || {} }); return s.out; },
      id = Object.fromEntries(['conc', 'brick', 'plaster', 'wood', 'steel', 'floor', 'carpet', 'ceil', 'wall'].map(k => [k, cut.mat('fx_' + k)])), wp = new Map(), sp = new Map();
    const wall = (z, k) => { const key = z.p.i * 4096 + z.i * 24 + k; let P = wp.get(key);
      if (!P) { const p = z.p, z0 = p.zb[k], z1 = k + 2 === p.zb.length ? p.top + .5 : p.zb[k + 1], w = z.hw, h = (z1 - z0) / 2;
      wp.set(key, P = this.plate(j, z, k, 'wall', { e1: [...z.e, 0], e2: up, e3: [...z.n, 0], c: [z.c[0], z.c[1], (z0 + z1) / 2], w, h, th: p.W / 2, n: round(w * h * 4 / 9.5) })); } return P; };
    const slab = (z, k) => { const key = z.p.i * 4096 + z.i * 24 + k; let P = sp.get(key);
      if (!P) { const a = [], L = z.poly; for (let i = 0; i < L.length;
      i += 2) a.push([(L[i] - z.c[0]) * z.n[0] + (L[i + 1] - z.c[1]) * z.n[1], (L[i] - z.c[0]) * z.e[0] + (L[i + 1] - z.c[1]) * z.e[1]]); const w = max(...a.map(v => abs(v[0]))),
      h = max(...a.map(v => abs(v[1]))); sp.set(key,
      P = this.plate(j, z, k, 'slab', { e1: [...z.n, 0], e2: [...z.e, 0], e3: up, c: [z.c[0], z.c[1], z.p.lv[k].z - .13], w, h, th: .13, n: round(w * h * 4 / 14) })); } return P; };
    // 1 階や広間の床に立っている物（内側の壁・受付・階段など）。柱が抜けたときに、くだけて見えなくなる
    const ip = new Map(), inn = (z, k) => { const key = z.p.i * 4096 + z.i * 24 + k; let P = ip.get(key);
      if (!P) { const a = z.p.lv[k].z, b = z.p.lv[k + 1].z, L = z.poly; let w = 1; for (let i = 0; i < L.length; i += 2) w = max(w, hypot(L[i] - z.c[0], L[i + 1] - z.c[1]));
      ip.set(key, P = this.plate(j, z, k, 'in', { e1: [...z.n, 0], e2: [...z.e, 0], e3: up, c: [z.c[0], z.c[1], (a + b) / 2], w, h: w, th: (b - a) / 2, n: 1 })); } return P; };
    // 板の範囲を広げる
    const grow = (s, x, y, z) => { const P = s.P; for (let k = 0; k < 3; k++) { const e = k === 0 ? P.e1 : k === 1 ? P.e2 : P.e3, v = (x - P.c[0]) * e[0] + (y - P.c[1]) * e[1] + (z - P.c[2]) * e[2];
      if (v < s.lo[k]) s.lo[k] = v; if (v > s.hi[k]) s.hi[k] = v; } };
    // 鉄筋: 割れ口から突き出す、少し曲がった細い棒。割れるまでは、隣の塊の厚みの中に隠れている。同じ所に 2 本は出さない
    const bars = new Set(), rb = cut.mat('fx_rebar'); j.nb = 0; const rod = (O, x, y, z, d, up, row, L, lx, ly) => {
      const key = `${round(x * 3)},${round(y * 3)},${round(z * 4)}`; if (j.nb >= 2600 || bars.has(key)) return; bars.add(key); j.nb++; O.room(9, 36); const r = .011 + .005 * q(), a = (q() - .5) * .20,
        b = (q() - .5) * .16, S = cross(d, up), n0 = O.nv;
        for (let k = 0; k < 3; k++) { const t = k / 2, e = L * t - .05, s = t * t; const c = [0, 1, 2].map(i => (i ? i === 1 ? y : z : x) + d[i] * e + S[i] * a * s * L * 1.6 + up[i] * b * s * L);
        for (let i = 0; i < 3; i++) { const w = i / 3 * 2 * PI, n = [0, 1, 2].map(m => up[m] * cos(w) + S[m] * sin(w));
        O.vert(c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r, n[0], n[1], n[2], rb, 0, e, i * .02, lx, ly, row); } }
      for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) { const u = n0 + k * 3 + i, v = n0 + k * 3 + (i + 1) % 3; O.tri(u, v, v + 3); O.tri(u, v + 3, u + 3); }
    }; j.rod = rod;
    // 切り分けた多角形を書く。割れ目の辺は、がたがたにして、厚みの分の割れ口を付ける
    let A = null, tN = null, TH = -1, SH = false, cx = 0, cy = 0, cz = 0;
      const at = (b1, b2) => { const { I, N, V, L, uo, us } = A, a = I[A.t * 3], b = I[A.t * 3 + 1], c = I[A.t * 3 + 2], b0 = 1 - b1 - b2,
      f = (Q, w, k) => Q[a * w + k] * b0 + Q[b * w + k] * b1 + Q[c * w + k] * b2;
      return [f(V, 2, 0) * us + uo[0], f(V, 2, 1) * us + uo[1], f(L, 2, 0) / 65535, f(L, 2, 1) / 65535, f(N, 4, 0) / 127, f(N, 4, 1) / 127, f(N, 4, 2) / 127]; };
    const thick = () => { const h = C.ray({ x: cx - tN[0] * .004, y: cy - tN[1] * .004, z: cz - tN[2] * .004 }, { x: -tN[0] || 1e-9, y: -tN[1] || 1e-9, z: -tN[2] || 1e-9 }, 1.2);
      if (h && !h.tree && h.n[0] * tN[0] + h.n[1] * tN[1] + h.n[2] * tN[2] < -.4) { TH = h.t + .004; SH = false; } else if (C.twin(cx, cy, cz, tN) || tN[2] < -.3 && !C.ray({ x: cx, y: cy, z: cz + .02 }, { x: 1e-9, y: 1e-9, z: 1 }, 60)) { SH = false; TH = .05; }      // 表と裏が同じ位置にある薄い板。裏の面に厚みを付けると、屋根の上や壁の外に、もとは無いコンクリートの面が出る
      else { SH = true; TH = THICK[A.rn] || .1; let g = h, t = .004;          // 室内を読みこんでいると、屋根の裏のすぐ上に天井の板がある。同じ向きの板は通り越して、向かいの面までの厚みを見る（突き抜けると、屋根の上にコンクリートの面が出る）
        for (let i = 0; i < 4 && g && !g.tree; i++) { const d = g.n[0] * tN[0] + g.n[1] * tN[1] + g.n[2] * tN[2]; t += g.t; if (d < -.4) { if (t < TH + .02) { SH = false; TH = t; } break; } if (d < .4 || t > TH) break;
          t += .004; g = C.ray({ x: cx - tN[0] * t, y: cy - tN[1] * t, z: cz - tN[2] * t }, { x: -tN[0] || 1e-9, y: -tN[1] || 1e-9, z: -tN[2] || 1e-9 }, TH + .05); } } };
    const put = (g, s, stay) => {
      if (!stay && g.E.length > 2 && small(g)) return bit(g, s);
      const O = shape(A.lm, A.o), V = g.V, E = g.E, k = E.length, B = O.nv, jag = E.some(e => e >= 0), Q = [], row = stay ? j.stay : s.row; if (jag && TH < 0) thick(); O.room(k * 40 + 40, k * 120 + 60);
      for (let i = 0; i < k; i++) { const a = i * 5, b = (i + 1) % k * 5, dx = V[b] - V[a], dy = V[b + 1] - V[a + 1], dz = V[b + 2] - V[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz), e = E[i],
        m = e >= 0 && !stay ? min(8, ceil(l / .6)) : 1; Q.push([V[a], V[a + 1], V[a + 2], V[a + 3], V[a + 4], e]); if (m < 2) continue; const F = PL[e], w = F[0] * tN[0] + F[1] * tN[1] + F[2] * tN[2];
        let nx = F[0] - w * tN[0], ny = F[1] - w * tN[1], nz = F[2] - w * tN[2]; const f = (nx + ny * 1.37 + nz * 2.11 < 0 ? -1 : 1) / (hypot(nx, ny, nz) || 1); nx *= f; ny *= f; nz *= f;
        const am = min(.17, l * .09); for (let u = 1; u < m; u++) { const t = u / m, x = V[a] + dx * t, y = V[a + 1] + dy * t, z = V[a + 2] + dz * t,
        d = ((noise(x * 1.9 + 5, y * 1.9, z * 1.9) - .5) * 2.6 + (noise(x * 6.1, y * 6.1 + 3, z * 6.1) - .5) * 1.4) * am * min(1, t * (1 - t) * 6);
        Q.push([x + nx * d, y + ny * d, z + nz * d, V[a + 3] + (V[b + 3] - V[a + 3]) * t, V[a + 4] + (V[b + 4] - V[a + 4]) * t, e]); } }
      const n = Q.length, R_ = []; for (const p of Q) { const w = at(p[3], p[4]); R_.push(w); O.vert(p[0], p[1], p[2], w[4], w[5], w[6], A.mt, A.ro, w[0], w[1], w[2], w[3], row); if (s) grow(s, p[0], p[1], p[2]); }
      const fan = (b0, fl) => { if (n === 3) fl ? O.tri(b0, b0 + 2, b0 + 1) : O.tri(b0, b0 + 1, b0 + 2);
        else if (n === k) for (let i = 1; i + 1 < n; i++) fl ? O.tri(b0, b0 + i + 1, b0 + i) : O.tri(b0, b0 + i, b0 + i + 1);
        else for (let i = 0; i < n; i++) fl ? O.tri(b0 + n, b0 + (i + 1) % n, b0 + i) : O.tri(b0 + n, b0 + i, b0 + (i + 1) % n); },
        mid = off => { let x = 0, y = 0, z = 0; const w = [0, 0, 0, 0, 0, 0, 0];
        for (let i = 0; i < n; i++) { x += Q[i][0]; y += Q[i][1]; z += Q[i][2]; for (let u = 0; u < 7; u++) w[u] += R_[i][u] / n; }
        O.vert(x / n - tN[0] * off, y / n - tN[1] * off, z / n - tN[2] * off, off ? -w[4] : w[4], off ? -w[5] : w[5], off ? -w[6] : w[6], off ? id[A.kd] : A.mt, A.ro, w[0], w[1], w[2], w[3], row); };
      if (n !== k) mid(0); fan(B, false); if (!jag || stay) return; if (A.kd === 'conc' && !SH && TH > .11 && j.nb < 1500) for (let i = 0; i < k; i++) {
        const e = E[i]; if (e < 0 || q() < .4) continue; const a = i * 5, b = (i + 1) % k * 5, l = hypot(V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]); if (l < .7) continue;
        const F = PL[e], w = F[0] * tN[0] + F[1] * tN[1] + F[2] * tN[2], d = [F[0] - w * tN[0], F[1] - w * tN[1], F[2] - w * tN[2]], dl = hypot(...d); if (dl < .5) continue;
        for (let u = 0; u < 3; u++) d[u] /= dl; for (let t = .25 + q() * .3; t < l - .15; t += .34 + q() * .5) {
        const f = t / l; rod(O, V[a] + (V[b] - V[a]) * f - tN[0] * TH * .5, V[a + 1] + (V[b + 1] - V[a + 1]) * f - tN[1] * TH * .5, V[a + 2] + (V[b + 2] - V[a + 2]) * f - tN[2] * TH * .5, d, tN, row,
        .28 + .62 * q() * q(), R_[0][2], R_[0][3]); } } const fm = id[A.kd], T_ = SH ? TH : TH * .5;
        if (SH && A.kd !== 'steel') { const b0 = O.nv;
        for (let i = 0; i < n; i++) { const p = Q[i], w = R_[i]; O.vert(p[0] - tN[0] * TH, p[1] - tN[1] * TH, p[2] - tN[2] * TH, -tN[0], -tN[1], -tN[2], fm, A.ro, w[0], w[1], w[2], w[3], row); }
        if (n !== k) mid(TH); fan(b0, true); }
      for (let i = 0; i < n; i++) { const e = Q[i][5]; if (e < 0) continue; const p = Q[i], r = Q[(i + 1) % n], F = PL[e], w = -(tN[0] * F[0] + tN[1] * F[1] + tN[2] * F[2]);
        let dx = -tN[0] - w * F[0], dy = -tN[1] - w * F[1], dz = -tN[2] - w * F[2]; const u = T_ / max(.3, -(dx * tN[0] + dy * tN[1] + dz * tN[2])); dx *= u; dy *= u; dz *= u;
        const ex = r[0] - p[0], ey = r[1] - p[1], ez = r[2] - p[2]; let nx = dy * ez - dz * ey, ny = dz * ex - dx * ez, nz = dx * ey - dy * ex; const l = hypot(nx, ny, nz),
        o = nx * F[0] + ny * F[1] + nz * F[2] < 0 ? -1 : 1; if (l < 1e-7) continue; nx *= o / l; ny *= o / l; nz *= o / l; const a = R_[i], b = R_[(i + 1) % n], c0 = O.nv,
        s0 = p[0] * .7 + p[1] * .9 + p[2]; const s1 = s0 + hypot(ex, ey, ez); O.vert(p[0], p[1], p[2], nx, ny, nz, fm, A.ro, s0, 0, a[2], a[3], row);
        O.vert(p[0] + dx, p[1] + dy, p[2] + dz, nx, ny, nz, fm, A.ro, s0, T_, a[2], a[3], row); O.vert(r[0] + dx, r[1] + dy, r[2] + dz, nx, ny, nz, fm, A.ro, s1, T_, b[2], b[3], row);
        O.vert(r[0], r[1], r[2], nx, ny, nz, fm, A.ro, s1, 0, b[2], b[3], row); if (o > 0) { O.tri(c0, c0 + 1, c0 + 2); O.tri(c0, c0 + 2, c0 + 3); } else { O.tri(c0, c0 + 2, c0 + 1); O.tri(c0, c0 + 3, c0 + 2); } }
    };
    // 窓の枠などの小さい面は、頂点をまとめて、そのまま書く
    const small = g => { const V = g.V; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
      for (let i = 0; i < V.length; i += 5) { x0 = min(x0, V[i]); x1 = max(x1, V[i]); y0 = min(y0, V[i + 1]); y1 = max(y1, V[i + 1]); z0 = min(z0, V[i + 2]); z1 = max(z1, V[i + 2]); }
      const a = x1 - x0, b = y1 - y0, c = z1 - z0; return min(max(a, b), c) < .16 && (tN[2] > .9 || tN[2] < -.9 ? min(a, b) < .16 : true) || A.kd === 'steel'; },
      bit = (g, s) => { const O = shape(A.lm, A.o), V = g.V, k = g.E.length, b = O.nv; O.room(k, k * 3);
      for (let i = 0; i < k; i++) { const p = i * 5, w = at(V[p + 3], V[p + 4]); O.vert(V[p], V[p + 1], V[p + 2], w[4], w[5], w[6], A.mt, A.ro, w[0], w[1], w[2], w[3], s.row);
      grow(s, V[p], V[p + 1], V[p + 2]); } for (let i = 1; i + 1 < k; i++) O.tri(b, b + i, b + i + 1); };
    const subs = (g, P) => { for (const s of P.S) { let r = g; for (const e of s.pl) if (!(r = clip(r, PL[e], e))) break; if (r) put(r, s); } },
      off = (g, pl) => { const V = g.V; for (const e of pl) { const F = PL[e]; let o = true; for (let i = 0; i < V.length; i += 5) if (F[0] * V[i] + F[1] * V[i + 1] + F[2] * V[i + 2] < F[3] + 1e-5) {
      o = false; break; } if (o) return true; } return false; };
    const inPart = (g, p) => {
      const lo = clip(g, PL[p.cw[0][1]], p.cw[0][1]); if (lo) p.on ? inPart(lo, p.on) : put(lo, null, true); g = clip(g, PL[p.cw[0][0]], p.cw[0][0]); if (!g) return; let z0 = 1e9, z1 = -1e9;
        for (let i = 2; i < g.V.length; i += 5) { z0 = min(z0, g.V[i]); z1 = max(z1, g.V[i]); }
      for (const z of p.z) { if (off(g, z.pl)) continue; let r = g; for (const e of z.pl) if (!(r = clip(r, PL[e], e))) break; if (!r) continue; const n = p.lv.length - 1, L = z.wall ? null : p.fk,
        m = z.wall ? n : L.length - 1; for (let u = 0; u < m; u++) { const last = u + 1 === m, a = z.wall ? p.cw[u] : p.ci[L[u + 1]], b = z.wall ? p.cw[u + 1] : last ? null : p.ci[L[u + 2]],
        za = z.wall ? p.zb[u] : -PL[a[0]][3], zb = z.wall ? (last ? 1e9 : p.zb[u + 1]) : last ? 1e9 : PL[b[1]][3]; if (u && z1 < za) break; if (z0 > zb) continue; let s = r, w = a;
        if (!z.wall && !u) { const n = L[1] > 1 ? L[1] - 1 : 1; if (L[1] > 1) w = p.cw[n]; /* 広間の屋根を支える梁と灯りは、屋根といっしょに落ちる */ let g = clip(s, PL[w[1]], w[1]);
        for (let k = 0; g && k < n; k++) { const c = p.cw[k + 1], o = k + 1 < n ? clip(g, PL[c[1]], c[1]) : g; if (o) subs(o, inn(z, k)); if (k + 1 < n) g = clip(g, PL[c[0]], c[0]); } }
        if (!(s = z.wall && !u ? s : clip(s, PL[w[0]], w[0]))) continue; if (!last && !(s = clip(s, PL[b[1]], b[1]))) continue; subs(s, z.wall ? wall(z, u) : slab(z, L[u + 1])); } }
    };
    // もとの三角形を順に切る
    const near = (x, y, z) => { let b = null, bd = 1e9; for (const p of j.parts) { const u = (x - p.c[0]) * p.t[0] + (y - p.c[1]) * p.t[1], v = (x - p.c[0]) * p.b[0] + (y - p.c[1]) * p.b[1],
      d = (p.R ? max(0, hypot(u, v) - p.R) : hypot(max(0, abs(u) - p.h[0]), max(0, abs(v) - p.h[1]))) + max(0, z - p.top - 1, p.on ? p.on.top - z : 0) * .6 + (p.cap && z > p.cap ? 3 : 0);
      if (d < bd) { bd = d; b = p; } } return [b, bd]; };
    let cnt = 0; const one = i => {
      const o = i * 9, F = C.F; if (F[o] > 9e6) return; const N = C.N; tN = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]; TH = -1; cx = (F[o] + F[o + 3] + F[o + 6]) / 3;
        cy = (F[o + 1] + F[o + 4] + F[o + 7]) / 3; cz = (F[o + 2] + F[o + 5] + F[o + 8]) / 3; const [p0, d0] = near(cx, cy, cz), zt = max(F[o + 2], F[o + 5], F[o + 8]), v = A.I[A.t * 3 + 2];
        if (j.lone && d0 > 1.3) return; A.mt = A.M[v * 2]; A.ro = A.M[v * 2 + 1]; A.rn = J.roles[A.ro]; // 1 階の床の面と土台、まわりのテラスと、その手すりは、動かさない
        if (zt < p0.zb[0] + .02 || !p0.on && zt < p0.lv[0].z + .35 || d0 > .9 && zt < max(p0.lv[0].z, p0.gz) + 1.3 || A.rn === 'ground' && zt < p0.gz + .05) return;
        A.kd = kindOf(J.mats[A.mt] || '', A.rn); j.src.push(i); cnt++;
      let rest = [{ V: [F[o], F[o + 1], F[o + 2], 0, 0, F[o + 3], F[o + 4], F[o + 5], 1, 0, F[o + 6], F[o + 7], F[o + 8], 0, 1], E: [-1, -1, -1] }];
        for (const p of j.parts) { const nx = [];
        for (const r of rest) { let g = r; if (off(g, p.rg.map(e => e[0]))) { nx.push(r); continue; }
        for (const [a, b] of p.rg) { const w = clip(g, PL[b], b); if (w) nx.push(w); if (!(g = clip(g, PL[a], a))) break; } if (g) inPart(g, p); } rest = nx; if (!rest.length) break; }
      for (const g of rest) { let x = 0, y = 0, z = 0; const n = g.E.length; for (let u = 0; u < n * 5; u += 5) { x += g.V[u] / n; y += g.V[u + 1] / n; z += g.V[u + 2] / n; } inPart(g, near(x, y, z)[0]); }
    };
    const own = C.src.filter(s => s.k === undefined && s.o.name.startsWith(j.pre) && !/clear|net/.test(s.o.userData.c.how));
    for (const p of j.parts) p.gz = -1e9; for (const s of own) { const I = s.o.geometry.index.array, M = s.o.geometry.attributes.aMat.array, F = C.F; // gz = まわりのテラスの高さ
      for (let t = 0; t < s.n; t++) { if (J.roles[M[I[t * 3 + 2] * 2 + 1]] !== 'ground' || C.N[(s.n0 + t) * 3 + 2] < .7) continue; const o = (s.n0 + t) * 9, z = max(F[o + 2], F[o + 5], F[o + 8]),
        [p, d] = near((F[o] + F[o + 3] + F[o + 6]) / 3, (F[o + 1] + F[o + 4] + F[o + 7]) / 3, z); if (z < p.lv[0].z + 4 && !(j.lone && d > 3)) p.gz = max(p.gz, z); } yield; }
    for (const s of own) { const g = s.o.geometry, a = g.attributes,
      c = s.o.userData.c, m0 = s.o.material, gl = /glass/.test(c.how);
      A = { I: this.cut.idx?.get(s.o) || g.index.array, N: a.normal.array, M: a.aMat.array, V: a.aU.array, L: a.aL.array, uo: c.uo, us: c.us, lm: 'm' + c.lm, o: { ...m0.userData.o, glass: false },
      t: 0 }; for (let t = 0; t < s.n; t++) { if (gl && /glass|clear|_poly/.test(J.mats[A.M[A.I[t * 3] * 2]])) continue; A.t = t; one(s.n0 + t); if (t % 60 === 59) yield; } }
    // 前に壊した所の継ぎはぎ
    for (const b of cut.blk || []) { const st = b.st; if (!st?.of?.name?.startsWith(j.pre)) continue; const c = st.of.userData.c;
      A = { I: st.I, N: st.N, M: st.M, V: st.V, L: st.L, uo: st.uo || c.uo, us: st.us || c.us, lm: 'm' + c.lm, o: st.of.material.userData.o, t: 0 };
      for (let i = b.a; i < b.b; i++) { A.t = b.t0 + i - b.a; one(i); if (i % 60 === 59) yield; } }
    j.cnt = cnt; yield* this.inner(j, shape('x'), id, slab, grow); yield* this.ground(j);
    // 描く物にまとめる
    j.tab.value = new T.DataTexture(j.R = new Float32Array(j.row * 16), 4, j.row, T.RGBAFormat, T.FloatType);
      for (let i = 0; i < j.row; i++) j.R[i * 16] = j.R[i * 16 + 5] = j.R[i * 16 + 10] = j.R[i * 16 + 15] = 1; j.tab.value.needsUpdate = true; j.O = []; let nv = 0, nt = 0;
    for (const s of j.shp.values()) { const o = s.out, g = new T.BufferGeometry(); nv += o.nv; nt += o.ni / 3;
      for (const [k, a, n, w] of [['position', o.P, 3], ['normal', o.N, 4, true], ['aMat', o.M, 2], ['aU', o.V, 2], ['aL', o.L, 2, true], ['aP', o.A, 1]]) g.setAttribute(k,
      new T.BufferAttribute(a.subarray(0, o.nv * n), n, !!w)); g.setIndex(new T.BufferAttribute(o.I.subarray(0, o.ni), 1));
      g.boundingSphere = new T.Sphere(new T.Vector3(j.c[0], j.c[1], j.c[2] + 8), j.r + 60); const m = new T.Mesh(g, skin(s.o, j.tab, j.pile, j.hm, j.hb)), dm = pieceDepth(), f = dm.onBeforeCompile;
      dm.onBeforeCompile = e => { f(e); e.uniforms.uPc = j.tab; }; m.customDepthMaterial = dm; m.name = 'fx_fall'; m.castShadow = m.receiveShadow = true; m.visible = false; m.matrixAutoUpdate = false;
      map.root.parent.add(m); j.O.push(m); yield; }
    j.size = { 板: j.P.length, 行: j.row, 頂点: nv, 三角形: nt, もとの三角形: cnt, 鉄筋: j.nb }; this.solid(j); yield; this.net(j); j.st = 'ready';
  }

  // 山の高さの表（すき間の暗さに使う）。塊の代表の点の高さの最大を、1.25 m のます目に取り、少しぼかす
  relief(j) { const m = 14, c = 1.25, x = j.box[0] - m, y = j.box[1] - m, w = ceil((j.box[2] - j.box[0] + 2 * m) / c), h = ceil((j.box[3] - j.box[1] + 2 * m) / c);
    j.hs = { x, y, w, h, c, A: new Float32Array(w * h) }; const t = new T.DataTexture(new Uint16Array(w * h), w, h, T.RedFormat, T.HalfFloatType); t.magFilter = t.minFilter = T.LinearFilter;
    t.needsUpdate = true; j.hm = { value: t }; j.hb = { value: new T.Vector4(x, y, 1 / (w * c), 1 / (h * c)) }; }
  relieve(j) {
    const { x, y, w, h, c, A } = j.hs, R_ = j.R, put = (a, b, z) => { const i = floor((a - x) / c), k = floor((b - y) / c); if (i >= 0 && k >= 0 && i < w && k < h && z > A[k * w + i]) A[k * w + i] = z; }; A.fill(-999);
    for (const P of j.P) { if (P.st === 4) continue;
      for (const s of P.S) { const r = s.row * 16, L = s.pts, C = s.C;
      for (let i = -3; i < L.length; i += 3) { const a = C[0] + (i < 0 ? 0 : L[i]), b = C[1] + (i < 0 ? 0 : L[i + 1]), d = C[2] + (i < 0 ? 0 : L[i + 2]);
      put(R_[r] * a + R_[r + 4] * b + R_[r + 8] * d + R_[r + 12], R_[r + 1] * a + R_[r + 5] * b + R_[r + 9] * d + R_[r + 13], R_[r + 2] * a + R_[r + 6] * b + R_[r + 10] * d + R_[r + 14]); } } }
    const D = j.hm.value.image.data, z0 = j.pile.value.x; for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      let s = 0, n = 0; for (let b = max(0, k - 1); b <= min(h - 1, k + 1); b++) for (let a = max(0, i - 1); a <= min(w - 1, i + 1); a++) {
      const g = a === i && b === k ? 2 : 1; s += g * max(z0, A[b * w + a]); n += g; } D[k * w + i] = T.DataUtils.toHalfFloat(s / n); } j.hm.value.needsUpdate = true;
  }

  // ── 3. 中の床・梁・柱・間仕切り
  *inner(j, O, id, slab, grow) {
    const { q, PL } = j, h1 = (a, b, c) => { const s = sin(a * 12.99 + b * 78.23 + c * 37.7) * 43758.5; return s - floor(s); };
    // 凸な多角形の板。m = [上, 下, 側面] の材質
    const prism = (L, z0, z1, m, s, only = 0, E = null) => {
      this.log?.push({ L, z0, z1, only, kind: this.lk, p: this.lp });
      const n = L.length / 2, Q = []; for (let i = 0; i < n; i++) { const a = [L[i * 2], L[i * 2 + 1]], b = [L[(i + 1) % n * 2], L[(i + 1) % n * 2 + 1]], dx = b[0] - a[0], dy = b[1] - a[1],
        l = hypot(dx, dy), k = l > 1.2 && !only && (!E || E[i] >= 0) ? min(7, ceil(l / .8)) : 1; let nx = dy / (l || 1), ny = -dx / (l || 1); if (nx + ny * 1.37 < 0) { nx = -nx; ny = -ny; } Q.push(a);
        for (let u = 1; u < k; u++) { const t = u / k, x = a[0] + dx * t, y = a[1] + dy * t,
        d = ((noise(x * 1.7 + 5, y * 1.7, z0 * .7) - .5) * 2.4 + (noise(x * 5.3, y * 5.3 + 3, z0) - .5) * 1.2) * min(.20, l * .05) * min(1, t * (1 - t) * 6); Q.push([x + nx * d, y + ny * d]); } }
      const k = Q.length, x = Q.reduce((s, p) => s + p[0], 0) / k, y = Q.reduce((s, p) => s + p[1], 0) / k; O.room(k * 8 + 4, k * 18);
        for (const [z, u, mt] of only ? [[z0, -1, m[1]]] : [[z1, 1, m[0]], [z0, -1, m[1]]]) {
        const b = O.nv; for (const p of Q) { O.vert(p[0], p[1], z, 0, 0, u, mt, 0, p[0], p[1], 0, 0, s.row); grow(s, p[0], p[1], z); } O.vert(x, y, z, 0, 0, u, mt, 0, x, y, 0, 0, s.row);
        for (let i = 0; i < k; i++) u > 0 ? O.tri(b + k, b + i, b + (i + 1) % k) : O.tri(b + k, b + (i + 1) % k, b + i); }
      if (!only) for (let i = 0; i < k; i++) { const p = Q[i], r = Q[(i + 1) % k], ex = r[0] - p[0], ey = r[1] - p[1], l = hypot(ex, ey) || 1, b = O.nv, s0 = p[0] * .8 + p[1];
        for (const [a, z, u] of [[p, z0, 0], [r, z0, l], [r, z1, l], [p, z1, 0]]) O.vert(a[0], a[1], z, ey / l, -ex / l, 0, m[2], 0, s0 + u, z, 0, 0, s.row); O.tri(b, b + 1, b + 2); O.tri(b, b + 2, b + 3); }
    }, ccw = L => { let s = 0; for (let i = 0; i < L.length; i += 2) { const k = (i + 2) % L.length; s += L[i] * L[k + 1] - L[k] * L[i + 1]; }
      return s > 0 ? L : L.reduce((o, _, i) => i % 2 ? o : [L[i], L[i + 1], ...o], []); }, cutP = (L, s, z) => { let g = flat(L); if (z) for (const e of z.pl) if (!(g = clip(g, PL[e], e))) return null; for (const e of s.pl) if (!(g = clip(g, PL[e], e))) return null;
      const o = []; for (let i = 0; i < g.V.length; i += 5) o.push(g.V[i], g.V[i + 1]); o.E = g.E; return o; };
    const rect = (a, b, w) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy) || 1, x = -dy / l * w, y = dx / l * w;
      return ccw([a[0] + x, a[1] + y, a[0] - x, a[1] - y, b[0] - x, b[1] - y, b[0] + x, b[1] + y]); }, box = (L, z0, z1, m, s) => prism(L, z0, z1, m, s);
    const I = this.rooms?.inside, air = (z, h) => !!I?.hole?.(z.c[0], z.c[1], h);      // 吹き抜けの中には、床も間仕切りも足さない
    for (const p of j.parts) { this.lp = p;
      const fl = p.fk, dk = this.rooms?.deck?.of(p), lab = /lab|office|lib|lobby/.test(p.use), top = p.use === 'gym' ? id.wood : lab ? id.carpet : id.floor; let used = 0;
      for (const z of p.z) if (!z.wall) {
        const L = ccw(z.poly), e = L.length / 2;
        // この柱の間で、床と天井が本当にある所（deck.js の表）。全部がそうなら、もとの多角形のまま 1 枚にする。R = [{ L 多角形, t 表の値, all }]
        const S_ = L.reduce((b, _, i) => { if (i % 2) return b; const x = L[i] - p.c[0], y = L[i + 1] - p.c[1], u = x * p.t[0] + y * p.t[1], v = x * p.b[0] + y * p.b[1]; return [min(b[0], u), min(b[1], v), max(b[2], u), max(b[3], v)]; }, [1e9, 1e9, -1e9, -1e9]),
          real = f => !dk ? [{ L, all: true }] : dk.rects(f, ...S_).map(([a, b, c, d, t, all]) => ({ t, all, L: all ? L : ccw([...p.X(a, b), ...p.X(c, b), ...p.X(c, d), ...p.X(a, d)]) }));
        if (!p.on) { const s = { row: j.stay, lo: [0, 0, 0], hi: [0, 0, 0], P: { c: [0, 0, 0], e1: [1, 0, 0], e2: [0, 1, 0], e3: [0, 0, 1] } };
          this.lk = 'base'; for (const q of real(0)) { const a = q.all ? L : cutP(q.L, { pl: [] }, z), zt = p.lv[0].z + (q.t ? min(0, dTop(q.t)) : 0) - .01; if (a) prism(a, zt - .39, zt, [top, id.conc, id.conc], s, 0, q.all ? null : a.E); } }
        for (let u = 1; u < fl.length; u++) { const k = fl[u], l = p.lv[k]; if (!dk && !l.roof && air(z, l.z)) continue; const RR = real(u); if (!RR.length) continue; const P = slab(z, k), H_ = l.z - p.lv[fl[u - 1]].z, light = p.use === 'gym' && l.roof;
          for (const q_ of RR) { const zt = q_.t ? l.z + dTop(q_.t) - .012 : l.z - (l.roof ? .06 : .005), tk = light || q_.t & 128 ? .1 : .24; for (const s of P.S) { const a = cutP(q_.L, s, q_.all ? null : z); if (!a) continue; const t = !l.roof && lab && h1(z.i, k, 3) < .6 ? id.carpet : l.roof ? id.conc : top;
          this.lk = 'slab'; prism(a, zt - tk, zt, [t, light ? id.steel : id.conc, id.conc], s, 0, q_.all ? null : a.E); if (!light) for (let i = 0; i < a.length; i += 2) {
          if (!q_.all && a.E[i / 2] < 0) continue; const k = (i + 2) % a.length, ex = a[k] - a[i], ey = a[k + 1] - a[i + 1], l = hypot(ex, ey); if (l < .8) continue;
          for (let t_ = .3 + q() * .4; t_ < l - .2; t_ += .42 + q() * .7) if (q() < .55) j.rod(O, a[i] + ex * t_ / l, a[i + 1] + ey * t_ / l, zt - .13, [ey / l, -ex / l, 0], [0, 0, 1], s.row,
          .3 + .7 * q() * q(), 0, 0); } const cb = q_.t ? dCeil(q_.t) : 255, cz = cb === 255 ? p.lv[fl[u - 1]].z + min(p.ch, H_ - .5) : zt - cb * .05 + .03;
          this.lk = 'ceil'; if (cb && (cb < 255 || H_ < 5.5 && H_ > 2.6) && cz < zt - tk - .05) prism(a, cz - .02, cz, [id.plaster, id.ceil, id.plaster], s, 1); } }
          // 梁: 柱の間の境目のうち、両わきに床があり、天井の裏に隠れるか、もとから何も見えない所だけ
          for (let i = 0; i < e; i += e > 6 ? 3 : 1) { const m0 = [L[i * 2], L[i * 2 + 1]], m1 = [L[(i + 1) % e * 2], L[(i + 1) % e * 2 + 1]], l_ = hypot(m1[0] - m0[0], m1[1] - m0[1]), at = h => [m0[0] + (m1[0] - m0[0]) * h, m0[1] + (m1[1] - m0[1]) * h], runs = [];
          if (!dk) runs.push([0, 1, l.z - (l.roof ? .06 : .005)]); else { const n = max(1, round(l_ / .5)), nx = -(m1[1] - m0[1]) / l_ * .3, ny = (m1[0] - m0[0]) / l_ * .3; for (let h = 0; h < n; h++) { const c = at((h + .5) / n), w1 = dk.xy(u, c[0] + nx, c[1] + ny), w2 = dk.xy(u, c[0] - nx, c[1] - ny), t = (w1 & 32) && (w2 & 32) ? l.z + min(dTop(w1), dTop(w2)) - .012 : null, r = runs[runs.length - 1];
            if (t === null) continue; if (r && r[1] === h / n && abs(r[2] - t) < .01) r[1] = (h + 1) / n; else runs.push([h / n, (h + 1) / n, t]); } }
          this.lk = 'beam'; for (const [h0, h1_, zt] of runs) if ((h1_ - h0) * l_ > .9) for (const s of P.S) { const b = cutP(rect(at(h0), at(h1_), light ? .10 : .17), s);
          if (b) box(b, zt - (light ? .5 : .62), zt - (light ? .1 : .24), light ? [id.steel, id.steel, id.steel] : [id.conc, id.conc, id.conc], s); } } used++; if (used % 6 === 5) yield; }
      }
      // 柱
      const gym = p.use === 'gym'; for (let k = 0; k + 1 < p.lv.length; k++) for (const [u, v, edge] of p.col) { if (edge && (gym || k > 0) || !edge && (gym || p.R && hypot(u, v) < 1)) continue;
        if (dk && !(dk.uv(p.lv[k].st, u, v) & 64)) continue; /* 部屋の中に、もとは無い柱を出さない */ const c = p.X(u, v), z = p.z.filter(z => !z.wall).sort((a, b) => hypot(a.c[0] - c[0], a.c[1] - c[1]) - hypot(b.c[0] - c[0], b.c[1] - c[1]))[0], w = .31, z0 = p.lv[k].z,
        z1 = p.lv[k + 1].z - (p.lv[k + 1].fl ? .3 : 0), _ = this.lk = 'col',
        P = this.plate(j, z, k, 'col', { e1: [0, 0, 1], e2: [...p.t, 0], e3: [...p.b, 0], c: [c[0], c[1], (z0 + z1) / 2], w: (z1 - z0) / 2, h: w, th: w, n: k < 2 ? 2 : 1 }), a = p.X(u - w, v),
        b = p.X(u + w, v); P.edge = !!edge; P.S.forEach((s, i) => { const n = P.S.length, zz = i => z0 + (z1 - z0) * i / n; s.pl = [];
        prism(rect(a, b, w), zz(i), zz(i + 1), [id.conc, id.conc, id.conc], s); }); } yield;
      // 間仕切り。廊下に沿った壁は多く、部屋どうしの壁は少し
      if (!gym && !p.R) for (let k = 0; k + 1 < p.lv.length; k++) for (const z of p.z) {
        if (z.wall || !z.ij || !p.lv[k].fl || !dk && air(z, p.lv[k].z + 1.2)) continue; const L = z.poly, H_ = (p.lv.find((l, i) => i > k && l.fl)?.z ?? p.top) - p.lv[k].z;
        for (const [a, b, pr, last] of [[4, 6, .62, z.ij[1] + 1 === p.n[1]], [2, 4, .42, z.ij[0] + 1 === p.n[0]]]) {
        if (last || h1(z.i, k, a) > pr * (p.use === 'hall' || p.use === 'cafe' ? .4 : 1)) continue; const A = [L[a], L[a + 1]], B = [L[b], L[b + 1]], l = hypot(B[0] - A[0], B[1] - A[1]),
        e = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], z0 = p.lv[k].z, z1 = z0 + min(p.ch + .3, H_ - .3); if (dk && ![.1, .3, .5, .7, .9].every(h => dk.xy(p.lv[k].st, A[0] + e[0] * l * h, A[1] + e[1] * l * h) & 64)) continue; const
        P = this.plate(j, z, k, 'part', { e1: [...e, 0], e2: [0, 0, 1], e3: [e[1], -e[0], 0], c: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (z0 + z1) / 2], w: l / 2, h: (z1 - z0) / 2, th: .06, n: 2 });
        this.lk = 'part'; P.S.forEach((s, i) => { s.pl = []; const f = h => [A[0] + e[0] * l * h, A[1] + e[1] * l * h], h0 = i ? .52 : 0, h2 = i ? 1 : .52;
        prism(rect(f(h0), f(h2), .06), z0, z1, [id.plaster, id.plaster, id.wall], s); if (!i) prism(rect(f(.18), f(.18 + .9 / l), .075), z0, z0 + 2.1, [id.wood, id.wood, id.wood], s); }); } } yield;
    }
  }
  // 地面と、まわりの棟の壁を、剛体の世界に入れる
  *ground(j) {
    const C = this.map.col, F = C.F, m = 20, st = 1.6, x0 = j.box[0] - m, y0 = j.box[1] - m, nx = ceil((j.box[2] - j.box[0] + 2 * m) / st) + 1, ny = ceil((j.box[3] - j.box[1] + 2 * m) / st) + 1,
      Z = new Float32Array(nx * ny), Zc = new Uint8Array(nx * ny), own = new Set(j.src),
      base = (x, y) => { let b = null, bd = 1e9;
      for (const p of j.parts) { if (p.on) continue; const u = (x - p.c[0]) * p.t[0] + (y - p.c[1]) * p.t[1], v = (x - p.c[0]) * p.b[0] + (y - p.c[1]) * p.b[1],
      d = p.R ? hypot(u, v) - p.R : max(abs(u) - p.h[0], abs(v) - p.h[1]); if (d < bd) { bd = d; b = p; } } return bd < .3 ? b.lv[0].z : null; };
    const flo = (x, y, z0) => { for (let k = 0, z = z0; k < 14; k++) { const f = C.floor(x, y, z, 90); if (!f) return null; if (!own.has(f.i)) return f.z; z = f.z - .02; } return null; };
      let last = j.parts[0].lv[0].z; for (let a = 0; a < ny; a++) {
      for (let b = 0; b < nx; b++) { const x = x0 + b * st, y = y0 + a * st, g = base(x, y), f = g === null ? flo(x, y, j.parts[0].lv[0].z + 7) : g; last = Z[a * nx + b] = f ?? last;
      if (g !== null) Zc[a * nx + b] = 1; } if (a % 2) yield; }
    j.gz = { Z, x0, y0, nx, ny, st }; j.zf = (x, y) => { const u = clamp((x - x0) / st, 0, nx - 1.001), v = clamp((y - y0) / st, 0, ny - 1.001), a = floor(u), b = floor(v), s = u - a, t = v - b,
      i = b * nx + a; return (Z[i] * (1 - s) + Z[i + 1] * s) * (1 - t) + (Z[i + nx] * (1 - s) + Z[i + nx + 1] * s) * t; };
      j.zs = (x, y) => { const a = floor(clamp((x - x0) / st, 0, nx - 1.001)), i = floor(clamp((y - y0) / st, 0, ny - 1.001)) * nx + a, m = min(Z[i], Z[i + 1], Z[i + nx], Z[i + nx + 1]);
      return max(Z[i], Z[i + 1], Z[i + nx], Z[i + nx + 1]) - m > .7 ? m : j.zf(x, y); };
    const V = new Float32Array(nx * ny * 3), I = []; for (let a = 0; a < ny; a++) for (let b = 0; b < nx; b++) { const i = a * nx + b; V.set([x0 + b * st, y0 + a * st, Z[i]], i * 3);
      if (a + 1 < ny && b + 1 < nx && !(Zc[i] && Zc[i + 1] && Zc[i + nx] && Zc[i + nx + 1])) I.push(i, i + 1, i + nx + 1, i, i + nx + 1, i + nx); }
    const w = j.w = new R.World({ x: 0, y: 0, z: -G }); w.timestep = H; w.integrationParameters.erp = .18; w.integrationParameters.numSolverIterations = 3;
      w.createCollider(R.ColliderDesc.trimesh(V, new Uint32Array(I)).setFriction(.85).setRestitution(.02));
      for (const p of j.parts) if (!p.on) w.createCollider((p.R ? R.ColliderDesc.cylinder(1,
      p.R + .8).setRotation(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), PI / 2)) : R.ColliderDesc.cuboid(p.h[0] + .8, p.h[1] + .8,
      1).setRotation(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), p.a))).setTranslation(p.c[0], p.c[1], p.lv[0].z - 1).setFriction(.85));
    const Q = []; C.near(x0, y0, x0 + nx * st, y0 + ny * st, i => { if (own.has(i) || Q.length > 60000) return; const o = i * 9; if (F[o] > 9e6 || abs(C.N[i * 3 + 2]) > .6) return;
      const s = C.src && i < C.src.at(-1).n0 + C.src.at(-1).n ? C.from(i) : null; if (!s || s.k !== undefined || s.tag.startsWith(j.pre)) return;
      const a = hypot(F[o + 3] - F[o], F[o + 4] - F[o + 1], F[o + 5] - F[o + 2]) * hypot(F[o + 6] - F[o], F[o + 7] - F[o + 1], F[o + 8] - F[o + 2]); if (a < 1.2) return;
      for (let k = 0; k < 9; k++) Q.push(F[o + k]); }); if (Q.length) w.createCollider(R.ColliderDesc.trimesh(new Float32Array(Q), new Uint32Array(Q.length / 3).map((_, i) => i)).setFriction(.6)); yield;
  }
  // 板の寸法と重さ、割れたあとの形を決める
  solid(j) {
    const D = { wall: 900, slab: 1500, col: 2300, part: 700, in: 200 }; for (const P of j.P) {
      P.lo = [1e9, 1e9, 1e9]; P.hi = [-1e9, -1e9, -1e9]; const [w, h, t] = P.h, lim = P.kind === 'wall' ? [w + .4, h + .25, t + .15] : P.kind === 'slab' ? [w + .1, h + .1, .42] : [w, h, t];
      P.S = P.S.filter(s => s.hi[0] > -1e8); if (!P.S.length) { P.st = 9; continue; }
        for (const s of P.S) { for (let k = 0; k < 3; k++) { s.lo[k] = clamp(s.lo[k], -lim[k], lim[k]); s.hi[k] = clamp(s.hi[k], -lim[k], lim[k]);
        if (s.hi[k] - s.lo[k] < .08) { const m = (s.hi[k] + s.lo[k]) / 2; s.lo[k] = m - .04; s.hi[k] = m + .04; } P.lo[k] = min(P.lo[k], s.lo[k]); P.hi[k] = max(P.hi[k], s.hi[k]); } }
      const c0 = P.c, W = (a, b, d) => [0, 1, 2].map(i => c0[i] + P.e1[i] * a + P.e2[i] * b + P.e3[i] * d); P.C = W(...[0, 1, 2].map(k => (P.lo[k] + P.hi[k]) / 2));
        P.H = [0, 1, 2].map(k => max(.04, (P.hi[k] - P.lo[k]) / 2)); P.r = hypot(...P.H); P.m = 8 * P.H[0] * P.H[1] * P.H[2] * D[P.kind];
        const M = new T.Matrix4().makeBasis(new T.Vector3(...P.e1), new T.Vector3(...P.e2), new T.Vector3(...P.e3)); P.qb = new T.Quaternion().setFromRotationMatrix(M);
      for (const s of P.S) { let g = flat([s.lo[0], s.lo[1], s.hi[0], s.lo[1], s.hi[0], s.hi[1], s.lo[0], s.hi[1]]);
        for (const e of s.pl) { const F = j.PL[e], a = dot3(F, P.e1), b = dot3(F, P.e2), h_ = F[3] - dot3(F, c0); g = clip(g, [a, b, 0, h_], e) || g; } const L = [];
        for (let i = 0; i < g.V.length; i += 5) L.push([g.V[i], g.V[i + 1]]); const mx = L.reduce((q, v) => q + v[0], 0) / L.length, my = L.reduce((q, v) => q + v[1], 0) / L.length,
        mz = (s.lo[2] + s.hi[2]) / 2, hz = (s.hi[2] - s.lo[2]) / 2; s.C = W(mx, my, mz); s.pts = []; let A = 0;
        L.forEach((v, i) => { const u = L[(i + 1) % L.length]; A += (v[0] - mx) * (u[1] - my) - (u[0] - mx) * (v[1] - my);
        for (const z of [-1, 1]) { const o = W(mx + (v[0] - mx) * .95, my + (v[1] - my) * .95, mz + z * hz * .92); s.pts.push(o[0] - s.C[0], o[1] - s.C[1], o[2] - s.C[2]); } });
        const X0 = min(...L.map(v => v[0])), X1 = max(...L.map(v => v[0])), Y0 = min(...L.map(v => v[1])), Y1 = max(...L.map(v => v[1])), ox = (X0 + X1) / 2 - mx, oy = (Y0 + Y1) / 2 - my;
        s.o = [0, 1, 2].map(i => P.e1[i] * ox + P.e2[i] * oy); s.H = [max(.06, (X1 - X0) * .43), max(.06, (Y1 - Y0) * .43), max(.05, hz * .92)]; s.n = L.length; s.m = max(20, abs(A) * hz * D[P.kind]);
        s.r = hypot(max(...L.map(v => abs(v[0] - mx))), max(...L.map(v => abs(v[1] - my)))); }
    } j.P = j.P.filter(P => P.st !== 9); j.pile.value.x = min(...j.parts.map(p => p.lv[0].z));
  }

  // つながりの網: もとの場所で触れている板どうし。地面（か、つぶれた階の上の床）までたどれない板は、支えを失って落ちる
  net(j) { const L = j.P, m = .14; for (const P of L) P.ln = [];
    for (let a = 0; a < L.length; a++) { const P = L[a], A = [[...P.p.t, 0], [...P.p.b, 0], [0, 0, 1]],
    ex = Q => A.map(x => abs(dot3(x, Q.e1)) * Q.H[0] + abs(dot3(x, Q.e2)) * Q.H[1] + abs(dot3(x, Q.e3)) * Q.H[2]), h = ex(P); P.zl = P.C[2] - h[2]; if (P.kind === 'in') continue;
    for (let b = a + 1; b < L.length; b++) { const Q = L[b]; if (Q.kind === 'in') continue; const d = [Q.C[0] - P.C[0], Q.C[1] - P.C[1], Q.C[2] - P.C[2]];
    if (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > (P.r + Q.r + m) ** 2) continue; const g = ex(Q); if (A.every((x, i) => abs(dot3(x, d)) < h[i] + g[i] + m)) { P.ln.push(Q); Q.ln.push(P); } } } }
  hang(j, t) {
    // 下から支えられた板からの、横への張り出しの長さ。9 m（体育館の丸い屋根は 5 m）を超えたら支えきれない
    const S = [], see = new Map(), add = (P, c) => { if (P.st === 1 && c < (P.p.gy ? 5 : 9) && !(see.get(P) <= c + .01)) { see.set(P, c); S.push(P); } };
      for (const P of j.P) if (P.zl < P.p.lv[0].z + .7 || !P.p.gy && P.kind === 'slab' && P.k === P.p.kc + 1) add(P, 0);
      for (let i = 0; i < S.length; i++) { const P = S[i], c = see.get(P);
      for (const Q of P.ln) { const d = hypot(Q.C[0] - P.C[0], Q.C[1] - P.C[1]); add(Q, Q.C[2] > P.C[2] + .8 && d < (P.H[0] + Q.H[0]) * .75 ? c : c + d); } } let n = 0;
      for (const P of j.P) if (P.st === 1 && P.kind !== 'in' && !see.has(P)) { n++; const w = t - P.t0 + .05 + .45 * abs(P.tw[1]); if (!P.un) { P.un = true; P.dr = P.dr ? min(P.dr, w) : w; } } return n; }

  // ── 4. 動きの段取り
  // 上からつぶれていく高さ s(t)。階ごとに、初めは柱がこらえ（遅い）、折れると一気に落ち、下に詰まってまた少し遅くなる
  law(p, { from = 0, to = 99, soft = 1 } = {}) {
    const L = p.lv, n = L.length - 1; p.Sk = [0]; for (let k = 0; k < n; k++) p.Sk.push(p.Sk[k] + (k >= from && k < to ? (1 - L[k].rho) * L[k].H : 0)); const E = p.Sk[n], s_ = [0], v_ = [0];
      let s = 0, v = 0, k = from, t = 0; while (s < E - .005 && t < 14) { while (k < n - 1 && s >= p.Sk[k + 1]) { k++; if (k < to) v *= .80; } const h = max(.1, p.Sk[k + 1] - p.Sk[k]),
      x = (s - p.Sk[k]) / h, b = t < .55 * soft ? .93 : x < .10 ? .95 : x > .9 ? .75 : .26; v = max(.05, v + G * (1 - b) / 120); s = min(E, s + v / 120); t += 1 / 120; s_.push(s); v_.push(v); }
      s_.push(E); v_.push(0); p.s_ = s_; p.v_ = v_; p.T = s_.length / 120; return E;
  }
  S(p, t) { if (t <= 0) return 0; const i = t * 120, k = floor(i); return k >= p.s_.length - 1 ? p.s_[p.s_.length - 1] : p.s_[k] + (p.s_[k + 1] - p.s_[k]) * (i - k); }
  Vs(p, t) { return t <= 0 ? 0 : p.v_[min(p.v_.length - 1, floor(t * 120))]; }
  stage(j) {
    const g = j.go, q = j.q = rng(g.seed * 7331 + 11); j.t = -g.delay; j.B = new Set(); j.ev = []; j.age = 0; j.chips ||= new Chips(this.map, this.cut); const ev = (t, f) => j.ev.push([t, f]);
      j.acc = 0; j.un = j.P.length; j.dust = 0; j.big = 0;
    // 倒れる向きは、棟の 2 つの軸のどちらか（短いほうへ倒れやすい）。高さのわりに長い棟は、向きに沿っていくつかに分かれ、前から順に倒れていく。屋上の部分は、のっている所といっしょに動く
    if (g.mode === 'topple') for (const p of [...j.parts].sort((a, b) => !!a.on - !!b.on)) {
      if (p.on) { p.f = p.on.f; p.sg = p.on.sg; for (const z of p.z) z.tp = p.sg(z.c); continue; } const a = g.dir[0] * p.t[0] + g.dir[1] * p.t[1], b = g.dir[0] * p.b[0] + g.dir[1] * p.b[1],
        u = abs(a) * sqrt(p.h[1]) >= abs(b) * sqrt(p.h[0]), f = p.f = p.R ? g.dir : (u ? p.t : p.b).map(v => v * (Math.sign(u ? a : b) || 1)), d = p.R || p.h[u ? 0 : 1], H_ = p.top - p.lv[0].z,
        n = p.R ? 1 : max(1, round(2 * d / (1.25 * H_ + 3))), e = d / n;
      p.tps = Array.from({ length: n }, (_, i) => ({ f, d: e, H: H_, c: [p.c[0] + f[0] * (2 * i + 1 - n) * e, p.c[1] + f[1] * (2 * i + 1 - n) * e], z0: p.lv[0].z,
        dl: (n - 1 - i) * clamp(2.6 / n, .34, .62), lim: clamp(H_ / 13, .45, 1), th: 0, w: .015, be: 0, bw: 0, zb: p.lv[0].z + H_ * (.42 + .16 * q()), M: new T.Matrix4() }));
        p.sg = c => p.tps[clamp(floor(((c[0] - p.c[0]) * f[0] + (c[1] - p.c[1]) * f[1] + d) / (2 * e)), 0, n - 1)]; for (const z of p.z) z.tp = p.sg(z.c);
    }
    j.parts.forEach((p, i) => {
      p.nz = p.z.map(z => (z.te = -9, (q() - .5) * .10)); const wait = p.on;
      if (g.mode === 'quake') { const n = p.lv.length - 1; p.gy = p.use === 'gym'; p.kc = p.gy ? 99 : n > 3 && q() < .45 ? 1 : 0; this.law(p, { from: p.kc, to: p.kc + 1, soft: .4 });
        p.t0 = 2.7 + i * .45 + q() * .3; p.D = () => 0; const a = q() * 6.28; p.off = [g.dir[0] * (1.1 + q()) + cos(a) * .3, g.dir[1] * (1.1 + q()) + sin(a) * .3];
        const lean = p.gy ? 0 : (.045 + .06 * q()) * min(1, 9 / max(...p.h)), sd = q() < .75 ? 1 : -.6;
        p.tl = [-g.dir[1] * lean * sd + (q() - .5) * .03, g.dir[0] * lean * sd + (q() - .5) * .03, (q() - .5) * .10]; p.up = p.gy ? 0 : max(0, hypot(p.tl[0], p.tl[1]) * min(...p.h) * .9 - p.lv[p.kc].H * .10); }
      else if (g.mode === 'topple') { this.law(p, {}); p.t0 = .9 + (wait || p).i * .35; p.D = z => p.sg(z.c).dl; for (const o of p.tps || []) o.t0 = p.t0 + o.dl; }
      else { this.law(p, {}); const nn = p.R ? 1 : max(p.n[0], p.n[1]); p.t0 = 1.05 + (wait ? .1 : i * .55); const ku = nn > 7 ? .13 : .17, kv = .12;
        p.D = z => ku * (p.R ? z.du * 1.6 : p.n[0] >= p.n[1] ? z.du : z.dv) + kv * (p.R ? 0 : p.n[0] >= p.n[1] ? z.dv : z.du); }
    });
    j.lq = g.mode === 'topple' ? (j.parts.some(p => p.tps?.length > 3) ? .4 : .16) : .55; j.tq = min(...j.parts.map(p => p.on ? 99 : p.t0 + (p.gy ? 2.3 : p.T)));
    for (const P of j.P) { const p = P.p; P.st = 1; P.t0 = p.t0 + p.D(P.z) + p.nz[P.z.i]; P.tw = [(q() - .5) * 2, (q() - .5) * 2, (q() - .5) * 2, sin(P.z.i * 2.4 + j.go.seed)]; P.x = P.y = 0;
      P.pos = new T.Vector3(...P.C); P.qt = new T.Quaternion(); P.p0 = P.pos.clone(); P.q0 = P.qt.clone(); P.v = [0, 0, 0]; }
    // 発破: 列ごとに、窓から噴き出す火と土ぼこり
    if (g.mode !== 'quake') for (const p of j.parts) for (const z of p.z) {
      if (!z.wall) continue; const tc = p.t0 - .62 + p.D(z) + p.nz[z.i], back = g.mode === 'topple' && z.n[0] * p.f[0] + z.n[1] * p.f[1] < -.3; if (back) continue;
      for (const k of p.lv.length > 4 ? [0, 2] : [0]) { if (p.on) continue; const l = p.lv[k], n = [...z.n, 0], c = [z.c[0] + n[0] * .5, z.c[1] + n[1] * .5, l.z + l.H * .45], dt = k * .03 + q() * .03;
      ev(tc + dt, () => { if (q() < .3) this.emit('puff', { kind: 'air', p: [c[0] - n[0] * .9, c[1] - n[1] * .9, c[2]], r: .3 + .35 * q() * q(), t: .10 + .08 * q(), v: [n[0] * 6, n[1] * 6, 1], heat: 1.5 });
      // 1 本の噴き出しは、同じ向きへ速さを変えて出した煙のつながり（根元が細く、先が太い）。柱によって、出ない所・2 本出る所がある
      for (let u = 0, m = q() < .15 ? 0 : q() < .45 ? 2 : 1; u < m; u++) { const w = (k ? 8 : 12) + 12 * q(), o = (q() - .5) * z.hw * 1.5, a = (q() - .5) * .75, e = .32 * q() - .06,
        h = (q() - .5) * 2, g = (k ? .75 : 1.1) * (.65 + .8 * q()), T_ = (k ? 1.6 : 3) + 2.4 * q();
        for (let i = 1; i < 4; i++) { const f = i / 3;
        this.puff(j, { kind: 'puff', p: [c[0] + z.e[0] * o, c[1] + z.e[1] * o, c[2] + h], r: g * (.35 + .75 * f), n: i > 2 ? 2 : 1, spread: .25 + .5 * f,
        v: [(n[0] + z.e[0] * a) * w * f, (n[1] + z.e[1] * a) * w * f, w * f * e], out: .3 + .6 * q(), drag: 2.3, delay: (1 - f) * .10 + q() * .04, t: T_ * (.6 + .5 * f), grow: 1.9 + q(),
        dens: (.42 + .3 * q()) * (1.15 - .35 * f) }); } } if (k === 0) { this.emit('sound', { kind: 'boom', p: c, power: .22 + q() * .1 }); this.emit('shake', { p: c, power: .22, t: .35 }); }
        for (let u = 0; u < 5; u++) j.chips.add([c[0] + z.e[0] * (q() - .5) * z.hw * 1.6, c[1] + z.e[1] * (q() - .5) * z.hw * 1.6, c[2] + (q() - .5) * 1.5],
        [n[0] * (6 + 10 * q()), n[1] * (6 + 10 * q()), 1 + 5 * q()], q, j.zf, .55); }); } }
    // 窓が割れる
    this.cut.glass?.burst?.(j.pre.slice(0, -1), c => { if (j.lone && !j.parts.some(p => { const u = (c[0] - p.c[0]) * p.t[0] + (c[1] - p.c[1]) * p.t[1], v = (c[0] - p.c[0]) * p.b[0] + (c[1] - p.c[1]) * p.b[1]; return abs(u) < p.h[0] + 1.3 && abs(v) < p.h[1] + 1.3; })) return null;
      let b = null, bd = 1e9; for (const p of j.parts) for (const z of p.z) if (z.wall) { const d = hypot(z.c[0] - c[0], z.c[1] - c[1]) + (c[2] > p.top + 1 || c[2] < p.lv[0].z - 2 ? 40 : 0);
      if (d < bd) { bd = d; b = z; } } const p = b.p;
      return max(.02, g.delay + (g.mode === 'quake' ? 1.1 + 1.5 * q() + (c[2] - p.lv[0].z) * .02 : p.t0 + p.D(b) + p.nz[b.i] - (c[2] < p.lv[0].z + 4 ? .58 : .15) + q() * .35)); }, g.seed, j.lone);
      ev(.05, () => this.emit('phase', { k: 'charge', name: j.name, p: j.c })); const t1 = min(...j.parts.map(p => p.t0));
      ev(t1, () => { this.emit('phase', { k: 'fall', name: j.name, p: j.c }); this.emit('sound', { kind: 'groan', p: j.c, power: 1 }); }); j.st = 'run';
    // 屋根や屋上に置いた物（室外機・いすなど）は、下が抜けたときに落とす（on('loose') を受けた側が剛体にする）
    { const S = new Map(), F = this.map.col.F; for (const s of this.map.col.src) { if (s.k === undefined) continue; const o = s.n0 * 9, x = F[o], y = F[o + 1], z = F[o + 2];
      if (o < 0 || x > 9e6 || x < j.box[0] - 2 || x > j.box[2] + 2 || y < j.box[1] - 2 || y > j.box[3] + 2) continue;
      for (const p of j.parts) { const u = (x - p.c[0]) * p.t[0] + (y - p.c[1]) * p.t[1], v = (x - p.c[0]) * p.b[0] + (y - p.c[1]) * p.b[1];
      if (z < p.lv[0].z + 2 || abs(u) > p.h[0] + .5 || abs(v) > p.h[1] + .5) continue; const k = s.o.uuid + s.k;
      if (!S.has(k)) { S.set(k, 1); const f = p.f || g.dir;
      ev(p.t0 + (g.mode === 'topple' ? 1.7 + p.sg([x, y]).dl : .35) + q() * .3,
      () => this.emit('loose', { list: [{ o: s.o, k: s.k }], p: [x - f[0] * 3, y - f[1] * 3, z - 2], power: g.mode === 'topple' ? .5 : .12 })); } break; } } }
    this.rooms?.ride?.(j, this); this.rooms?.vacate?.([j.box[0] - .6, j.box[1] - .6, j.box[2] + .6, j.box[3] + .6]);
    // もとの棟を消して、板に入れかえる
    j.ev.sort((a, b) => a[0] - b[0]); const C = this.map.col, hid = new Set(); j.hid = [];
      for (const s of C.src) if (s.k === undefined && s.o.name.startsWith(j.pre) && !/clear/.test(s.o.userData.c.how) && !hid.has(s.o)) { hid.add(s.o); } j.kl = 0; j.low = this.lower(j, hid);
      for (const o of j.O) o.visible = true; this.map.sky.sun.shadow.needsUpdate = true;
  }
  // 地面に残る低い所（土台・外の段・植えます）は、もとの形のまま。落ちる分の三角形だけを消す
  lower(j, hid) { const S = new Set(j.src), C = this.map.col;
    for (const s of C.src) { if (!hid.has(s.o)) continue; if (/net/.test(s.o.userData.c.how)) { if (j.lone) continue; s.o.visible = false; j.hid.push([s.o, null]); continue; } const ix = s.o.geometry.index, a = ix.array,
    I0 = this.cut.idx; if (I0 && !I0.has(s.o)) I0.set(s.o, a.slice()); /* 割る側の「もとの並び」が、消したあとの並びにならないように、先に覚えさせる */ j.hid.push([s.o, a.slice()]);
    for (let t = 0; t < s.n; t++) if (S.has(s.n0 + t)) a[t * 3 + 1] = a[t * 3 + 2] = a[t * 3]; ix.needsUpdate = true; }
    for (const b of this.cut.blk || []) if (b.st?.of?.name?.startsWith(j.pre)) { const a = b.st.I; j.hid.push([b.st.o, a.slice(0, b.st.ni), b.st]);
    for (let i = b.a; i < b.b; i++) if (S.has(i)) { const t = b.t0 + i - b.a; a[t * 3 + 1] = a[t * 3 + 2] = a[t * 3]; } b.st.g.index.needsUpdate = true; } }

  // 板の、時刻 t の位置と向き。まだ動いていなければ false
  pose(P, t, pos, qt) {
    const { p, z, k, j } = P, g = j.go, tau = t - P.t0, C = P.C, n = p.lv.length - 1; if (g.mode === 'topple') { const o = z.tp, f = o.f; if (!o.on) return false; pos.set(...C); qt.identity();
      if (P.C[2] > o.zb) { _q.setFromAxisAngle(_a.set(-f[1], f[0], 0), -o.be); pos.sub(_v.set(o.c[0] - f[0] * o.d * .2, o.c[1] - f[1] * o.d * .2, o.zb)).applyQuaternion(_q).add(_v); qt.copy(_q); }
      pos.applyMatrix4(o.M); _q.setFromRotationMatrix(o.M); qt.premultiply(_q); return true; }
    if (g.mode === 'quake') {
      const e = sm(0, 1.6, t) * (tau < 0 ? 1 : exp(-tau * 2.2)), h = clamp((C[2] - p.lv[0].z) / 18, 0, 1.4), am = .19 * e * h ** 1.1, ph = p.i * 1.7;
        let x = am * (sin(t * 8.1 + ph) + .45 * sin(t * 13.7 + 1 + ph)), y = am * .7 * (sin(t * 6.9 + 2 + ph) + .4 * sin(t * 15.1)); const s = this.S(p, tau); pos.set(C[0] + x, C[1] + y, C[2]);
        qt.identity(); if (k > p.kc || (P.kind === 'slab' && k > p.kc)) { const u = sm(0, p.T * .9, tau), E = p.Sk[n], f = E > 0 ? s / E : 0; _e.set(p.tl[0] * f, p.tl[1] * f, p.tl[2] * u);
        _q.setFromEuler(_e); const zc = p.lv[p.kc + 1].z; pos.sub(_v.set(p.c[0], p.c[1], zc)).applyQuaternion(_q).add(_v); pos.x += p.off[0] * u; pos.y += p.off[1] * u; pos.z -= s - p.up * f;
        qt.copy(_q); if (P.cr) { const w = P.cr * sm(0, 2.5, tau); qt.multiply(_q.setFromEuler(_e.set(P.tw[0] * w, P.tw[1] * w, P.tw[2] * w))); } } return t > .02;
    }
    if (tau <= 0) return false; const kf = k, s = this.S(p, tau), d = min(s, p.Sk[kf]), vz = this.Vs(p, tau) * (s < p.Sk[n] - .01 ? 1 : .2), c = z.c,
      u = (c[0] - p.c[0]) * p.t[0] + (c[1] - p.c[1]) * p.t[1], v = (c[0] - p.c[0]) * p.b[0] + (c[1] - p.c[1]) * p.b[1];
    // まん中が先に下がるので、床はまん中へ傾き、外の壁は内側へ引かれて倒れこむ
    const L0 = p.R ? p.R : 1, su = p.R ? u / (hypot(u, v) ||
      1) * .17 * 1.6 / L0 : Math.sign(u) * (p.n[0] >= p.n[1] ? (max(...p.n) > 7 ? .13 : .17) : .12) / (2 * p.h[0] / p.n[0]) * (abs(u) < .5 ? 0 : 1),
      sv = p.R ? v / (hypot(u, v) || 1) * .17 * 1.6 / L0 : Math.sign(v) * (p.n[0] >= p.n[1] ? .12 : (max(...p.n) > 7 ? .13 : .17)) / (2 * p.h[1] / p.n[1]) * (abs(v) < .5 ? 0 : 1);
      if (P.tl === undefined) { P.fu = clamp(vz * su * 1.5, -.42, .42); P.fv = clamp(vz * sv * 1.5, -.42, .42); } const ld = P.tl === undefined ? 1 : .2 + .8 * exp(-(tau - P.tl) * 7), fu = P.fu * ld,
      fv = P.fv * ld, sc = this.S(p, t - p.t0 + .02), dl = max(0, sc - s), ab = max(0, C[2] - p.lv[0].z - d), far = p.R ? hypot(u, v) / p.R : max(abs(u) / p.h[0], abs(v) / p.h[1]),
      le = clamp(.055 * dl + .011 * d, 0, .40) * sm(.1, 1, far) * (1 + .25 * P.tw[3]), pull = min(ab * Math.tan(le) + .02 * d * far, 7), dc = hypot(u, v) || 1;
    // 床と屋根: 面の傾き。壁: 上が内へ
    const nx = p.t[0] * fu + p.b[0] * fv, ny = p.t[1] * fu + p.b[1] * fv; let ax, ay, an; if (P.kind === 'wall') { ax = z.n[1]; ay = -z.n[0]; an = le; } else {
      an = hypot(nx, ny); ax = an > 1e-5 ? ny / an : 1; ay = an > 1e-5 ? -nx / an : 0; } // z×n の向きに回すと、面の法線が外へ傾く（＝まん中へ下がる）
    qt.setFromAxisAngle(_a.set(ax, ay, 0), P.kind === 'wall' ? an : -an); const w = min(.09, d * .010); _q.setFromEuler(_e.set(P.tw[0] * w, P.tw[1] * w, P.tw[2] * w * .6)); qt.multiply(_q);
      if (P.kind === 'wall') pos.set(C[0] - z.n[0] * pull, C[1] - z.n[1] * pull, C[2] - d);
      else pos.set(C[0] - (p.t[0] * u + p.b[0] * v) / dc * pull, C[1] - (p.t[1] * u + p.b[1] * v) / dc * pull, C[2] - d); return true;
  }

  // ── 5. 1 コマ
  update(dt) {
    // 何棟も同時に崩れるときは、1 コマの計算の合計を約 11 ms に収める。まず時間の刻みを 1/30 秒に粗くし（間はなめらかにつなぐ）、それでも足りない分だけ、時間の進みをゆっくりにする
    const L = [...this.J.values()].filter(j => j.st === 'run'), many = L.length > 1, d = min(dt, .05), w0 = L.reduce((a, j) => a + (j.ms || 4), 0) * d / H0; this.co = many && w0 > (this.co ? 6 : 10); H = this.co ? 1 / 30 : H0; const sl = many ? max(.22, min(1, 11 / max(w0 * H0 / H, 1e-6))) : 1; this.fr = (this.fr || 0) + 1;
    for (const j of this.J.values()) {
      if (j.gen) { const t0 = performance.now(); do { if (j.gen.next().done) { j.gen = null; break; } } while (performance.now() - t0 < (j.go ? 16 : 8)); } if (j.st === 'ready' && j.go) this.stage(j);
        if (j.st !== 'run') continue; if (j.h !== H) { j.acc *= H / (j.h || H); j.h = H; j.w.timestep = H; } if (j.kl < j.src.length) { const C = this.map.col, e = min(j.src.length, j.kl + 3500); while (j.kl < e) C.kill(j.src[j.kl++]); } j.acc += d * sl; let n = 0;
        const t1 = performance.now(), m = many ? max(1, min(3, floor(11 / (L.length * max(j.ms || 4, .5))))) : (j.ms || 0) > 9 ? 1 : 2; while (j.st === 'run' && j.acc >= H - 1e-6 && n < m) { j.acc -= H; n++; this.sub(j); }
        if (n) j.ms = (j.ms || 0) * .8 + .2 * (performance.now() - t1) / n; if (n === m) j.acc = min(j.acc, H * .999); this.draw(j, j.acc / H); if ((j.fh = (j.fh || 0) + 1) % 5 === 1) this.relieve(j);
        j.chips.step(n * H); if (many ? this.fr % 4 === 0 : (j.fr = (j.fr || 0) + 1) & 1) this.map.sky.sun.shadow.needsUpdate = true;
    } H = H0;
  }
  sub(j) {
    j.t += H; const t = j.t, g = j.go, w = j.w, q = j.q; while (j.ev.length && j.ev[0][0] <= t) j.ev.shift()[1]();
      if (g.mode === 'topple') for (const p of j.parts) for (const o of p.tps || []) this.tip(o, t); if (g.mode === 'quake' && t > (j.nt || 0) && j.B.size) {
      j.nt = t + .2; if (this.hang(j, t)) j.last = t; } j.dust = max(0, j.dust - (j.big && t > j.big + 2 ? 9 : 36) * H);
    for (const P of j.P) {
      if (P.st !== 1) continue; P.p0.copy(P.pos); P.q0.copy(P.qt); if (!this.pose(P, t, P.pos, P.qt)) { P.pos.set(...P.C); P.qt.identity(); continue; } P.mv = true; const why = this.lose(j, P, t);
        if (why === 'set') { j.un--; this.fix(j, P); } else if (why) this.free(j, P, why);
    }
    // 剛体。強く当たった板は、割れ目で分かれる
    if (j.B.size) { w.step(); const br = []; for (const b of j.B) {
      const o = b.b; let c = o.translation(), r = o.rotation(), v = o.linvel(), a = o.angvel(), aw = hypot(a.x, a.y, a.z); if (!(hypot(c.x - b.p1.x, c.y - b.p1.y, c.z - b.p1.z) < 1.2)) {
        o.setTranslation(c = { x: b.p1.x, y: b.p1.y, z: b.p1.z }, true); o.setRotation(r = { x: b.q1.x, y: b.q1.y, z: b.q1.z, w: b.q1.w }, true); o.setLinvel(v = { x: 0, y: 0, z: 0 }, true);
        o.setAngvel(a = { x: 0, y: 0, z: 0 }, true); aw = 0; } /* 重なりが深くて計算がはじけたら、前の所へ戻す */ if (aw > 10) { const k = 10 / aw; a = { x: a.x * k, y: a.y * k, z: a.z * k }; o.setAngvel(a, true); aw = 10; }
      b.p0.copy(b.p1); b.q0.copy(b.q1); b.p1.set(c.x, c.y, c.z); b.q1.set(r.x, r.y, r.z, r.w); b.age += H; const dx = v.x - b.v.x, dy = v.y - b.v.y, dz = v.z - b.v.z + G * H, d = hypot(dx, dy, dz),
        sp = hypot(v.x, v.y, v.z); if (d > 2.2 && b.age > .05) { b.hit = max(b.hit, d); this.land(j, b, c, d); if (b.P && b.P.S.length > 1 && d > 3 && j.B.size + br.length * 2 < LIVE) br.push(b); }
        if (v.z > 2.5) { o.setLinvel({ x: v.x, y: v.y, z: 2.5 }, true); v.z = 2.5; } const tp = b.age < .6 ? min(24, b.cap) : min(24, max(2, hypot(b.v.x, b.v.y, b.v.z) + 1.2));
        /* 重なりをほどく力で、止まりかけた板が打ち出されないように、1 コマで増える速さを抑える */ if (sp > tp) { const k = tp / sp; o.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true); v.x *= k; v.y *= k; v.z *= k; }
        b.v.set(v.x, v.y, v.z); const dp = min(this.sunk(j, b), .8); if (dp > .2) { b.up++; c = { x: c.x, y: c.y, z: c.z + dp - .03 }; o.setTranslation(c, true); b.p1.z = c.z;
        v = { x: v.x * .4, y: v.y * .4, z: max(0, v.z) }; o.setLinvel(v, true); o.setAngvel({ x: a.x * .4, y: a.y * .4, z: a.z * .4 }, true); b.v.set(v.x, v.y, v.z);
        if (b.up > 3) { this.rest(j, b); continue; } } /* 薄い板が地面の面をすり抜けたら、面の上へ戻す。くり返し押しこまれる板は、そこで止める */ const lz = b.age > 2 ? 2.2 : 1;
        b.still = o.isSleeping() || (sp < .17 * lz && aw < .22 * lz) ? b.still + H * lz : 0; if (b.still > .12 && b.nd < 3 && b.age > .5) this.nudge(b, a, q); b.ln += b.p1.distanceTo(b.p0);
        if ((b.w += H) > .35) { const n = b.p1.distanceTo(b.a0); b.qu = n < .05 && abs(b.q1.dot(b.r0)) > .9995 || b.age > 1 && b.ln > .3 && n < b.ln * .35 ? b.qu + 1 : 0; b.w = b.ln = 0;
        b.a0.copy(b.p1); b.r0.copy(b.q1); } /* 同じ所でふるえているだけの板も止める */ if (b.still > .7 || b.qu > 1 || (j.done && t - j.done > (sp < 1 ? 7 : 11))) this.rest(j, b); }
        for (const b of br) if (j.B.has(b)) this.split(j, b); }
    // 大部分が地面に届いた: 発破は板の半分近く、倒れるときは 8 割あまり、地震は弱い階がつぶれきったとき
    if (!j.big && (j.done || (g.mode === 'quake' ? t > j.tq : j.un < j.P.length * j.lq))) { j.big = t; this.emit('phase', { k: 'land', name: j.name, p: j.c }); }
    // 終わり
    if (!j.done && !j.P.some(P => P.st === 1 && (g.mode !== 'quake' || t < P.t0 + P.p.T + (P.p.gy ? 3.6 : 2.6) || t < (j.last || 0) + 1))) {
      j.done = t; if (g.mode === 'quake') for (const P of j.P) if (P.st === 1) this.fix(j, P); } if (j.done && t > j.done + .4 && !j.B.size && !j.chips.L.length) {
      this.draw(j, 1); this.relieve(j); j.st = 'rest'; j.w.free(); j.w = null; this.emit('phase', { k: 'rest', name: j.name, p: j.c }); this.map.sky.sun.shadow.needsUpdate = true;
      this.cut.changed?.([j.box[0] - 20, j.box[1] - 20, j.box[2] + 20, j.box[3] + 20]); }
  }
  // 板の角が、地面よりどれだけ深いか（段差の所は、低いほうの面で見る）
  sunk(j, b) { const h = b.sub ? b.sub.H : b.P.H, P = b.S[0].P || b.P, X = _v.set(...P.e1).applyQuaternion(b.q1), ax = X.x * h[0], ay = X.y * h[0], az = X.z * h[0],
    Y = _v.set(...P.e2).applyQuaternion(b.q1), bx = Y.x * h[1], by = Y.y * h[1], bz = Y.z * h[1], Z = _v.set(...P.e3).applyQuaternion(b.q1), cz = abs(Z.z) * h[2], c = b.p1; let d = -9;
    for (const u of [-1, 1]) for (const w of [-1, 1]) { const g = j.zs(c.x + ax * u + bx * w, c.y + ay * u + by * w) - (c.z + az * u + bz * w - cz); if (g > d) d = g; } return d; }
  // 立ったまま止まりかけた板を、傾いている側へそっと倒す（支えのない板は立っていられない。何かに寄りかかった板は、そのまま残る）
  nudge(b, a, q) {
    const P = b.S[0].P, h = b.sub ? b.sub.H : P.H; if (min(h[0], h[1]) < 1.3 * h[2]) return; _v.set(...P.e3).applyQuaternion(b.q1); if (abs(_v.z) > .6) { b.nd = 9; return; }
      const l = hypot(_v.x, _v.y) || 1, sg = abs(_v.z) < .03 ? (q() < .5 ? -1 : 1) : -Math.sign(_v.z), dx = _v.x / l * sg, dy = _v.y / l * sg,
      u = h[0] * abs(_a.set(...P.e1).applyQuaternion(b.q1).z) + h[1] * abs(_a.set(...P.e2).applyQuaternion(b.q1).z), r = u * u + h[2] * h[2], w = 1.25 * sqrt(2 * G * (sqrt(r) - u) / (4 / 3 * r)) + .1;
      b.nd++; b.still = 0; b.b.setAngvel({ x: -dy * w, y: dx * w, z: a.z }, true);
  }
  // 倒れる棟の回転。初めは後ろの柱を軸に、前の足元がつぶれたら前の足元を軸に回る。途中の階で折れて、上は遅れる
  tip(o, t) {
    const f = o.f; if (t < o.t0) return; o.on = true; const L = o.H * .72; o.w += (G / L) * (.045 + sin(o.th) * .95) * H * (o.th < .16 ? .9 : 1.25); o.w = min(o.w, 1.5); const dth = o.w * H;
      o.th += dth; if (o.th > .13) { o.bw += (G / L) * .9 * (o.th - .10) * H; o.be = min(.55, o.be + o.bw * H * .55); }
    const s = sm(.06, .34, o.th), piv = -o.d * .72 * (1 - s) + o.d * .55 * s, P_ = [o.c[0] + f[0] * piv, o.c[1] + f[1] * piv, o.z0 + .3],
      cw = _v.set(o.c[0], o.c[1], o.z0 + o.H * .5).applyMatrix4(o.M), dx = (cw.x - P_[0]) * f[0] + (cw.y - P_[1]) * f[1],
      sink = max(.15, -o.w * dx + clamp(.13 * G * (t - o.t0 - 1.1), 0, 3.4) + (o.th > .55 ? 5 * (o.th - .55) / .3 : 0));
    _m.makeTranslation(-P_[0], -P_[1], -P_[2]); _q.setFromAxisAngle(_a.set(-f[1], f[0], 0), dth); _m2.makeRotationFromQuaternion(_q);
      o.M.premultiply(_m).premultiply(_m2).premultiply(_m.makeTranslation(P_[0], P_[1], P_[2] - sink * H));
  }
  // 支えを失ったか（剛体にするか）
  lose(j, P, t) {
    const { p, k, kind, z } = P, g = j.go, tau = t - P.t0;
      if (g.mode === 'implode') { const s = this.S(p, tau), H_ = p.lv[k].H;
      // 本物の室内の前の外壁は、一部が先に外れて、崩れる途中の座席や棚が見える
      if (kind === 'wall') { if (P.rl === undefined) { const n = z.n, I = this.rooms?.inside; P.rl = I && [1, 2.2].some(d => { const q = I.find(P.C[0] - n[0] * d, P.C[1] - n[1] * d, P.C[2]); return q && q.b === j.pre.slice(0, -1); }) && abs(P.tw[2]) > .42 ? .12 + .9 * abs(P.tw[1]) : 0; } if (P.rl && tau > P.rl) return 'slide'; }
      if (kind === 'slab') { if (s < p.Sk[k] - .03) return ''; const top = p.lv.length - 1; if (k === top || P.tw[0] > (k === top - 1 ? 0 : .6)) return 'land';
      if (P.tl === undefined) { P.tl = tau; this.shed(j, P, 'land', [0, 0, -4]); } return tau > P.tl + .8 ? 'set' : ''; } return s > p.Sk[k] + (kind === 'wall' ? .10 + .10 * abs(P.tw[0]) : .03) * H_ ? 'crush' : ''; }
    if (g.mode === 'quake' && p.gy) { if (P.dr === undefined) { const n = p.lv.length - 1, d = hypot(z.c[0] - p.c[0], z.c[1] - p.c[1]) / max(...p.h);
      P.dr = kind === 'slab' ? .1 + .9 * d + .7 * abs(P.tw[0]) : kind === 'wall' && k >= n - 2 && abs(P.tw[2]) > .45 ? 1 + 2.4 * abs(P.tw[1]) : 0; } return P.dr && tau > P.dr ? 'slide' : ''; }
    if (g.mode === 'quake') { if (k === p.kc && kind !== 'slab') return tau > .02 + .12 * abs(P.tw[0]) ? 'crush' : ''; const n = p.lv.length - 1;
      if (P.dr === undefined) { const side = (z.c[0] - p.c[0]) * g.dir[0] + (z.c[1] - p.c[1]) * g.dir[1],
      d = p.R || (abs(g.dir[0] * p.t[0] + g.dir[1] * p.t[1]) * p.h[0] + abs(g.dir[0] * p.b[0] + g.dir[1] * p.b[1]) * p.h[1]);
      P.dr = k > p.kc + (kind === 'slab' ? 1 : 0) && side > d * (.62 - .10 * (k / n)) && n > 1 ? p.T + .35 + (1 - k / n) * .5 + abs(P.tw[1]) * .5 : kind === 'wall' &&
      abs(P.tw[2]) > .88 ? p.T + abs(P.tw[1]) * 1.6 : 0; P.cr = abs(P.tw[0]) * .03; } return P.dr && tau > P.dr ? 'slide' : ''; }
    const e = this.lowest(P), f = j.zf(P.pos.x, P.pos.y); const o = z.tp; if (tau < .02) return '';
      if (k === 0 && !p.on && kind !== 'slab' && o.th > .02 && (o.th > .12 || (z.c[0] - o.c[0]) * o.f[0] + (z.c[1] - o.c[1]) * o.f[1] > 0)) return 'crush';
      return e < f + .12 && P.C[2] - P.pos.z > .3 ? 'land' : o.th > (.62 + .35 * abs(P.tw[0]) + (P.k < p.lv.length / 2 ? .1 : 0)) * o.lim ? 'slide' : '';
  }
  lowest(P) { let z = 0; for (const [e, h] of [[P.e1, P.H[0]], [P.e2, P.H[1]], [P.e3, P.H[2]]]) z += h * abs(_v.set(...e).applyQuaternion(P.qt).z); return P.pos.z - z; }
  // 板を剛体にする
  free(j, P, why) {
    const q = j.q, v = [0, 1, 2].map(i => (P.pos.getComponent(i) - P.p0.getComponent(i)) / H), dq = _q.copy(P.qt).multiply(_q2.copy(P.q0).invert()), s = dq.w < 0 ? -2 / H : 2 / H,
      w = [dq.x * s, dq.y * s, dq.z * s], n = P.z.n, p = P.p; P.st = 2; j.un--; if (P.kind === 'in' || why === 'crush' && (P.kind === 'part' || P.kind === 'col' && !P.edge) && q() < .7) {
      P.st = 4; for (const s of P.S) { j.R.fill(0, s.row * 16, s.row * 16 + 15); } j.dirty = true; this.shed(j, P, why, v); return; }
    if (why === 'crush') { const up = P.k / max(1, p.lv.length - 1), o = (P.kind === 'wall' ? q() < .78 - .5 * up : q() < .5) ? 1 : -1, a = (.5 + 2.2 * q()) * (1 - .4 * up);
      if (P.kind === 'wall') { v[0] = v[0] * .4 + n[0] * o * a; v[1] = v[1] * .4 + n[1] * o * a; v[2] *= .35; const r = o * (.3 + .9 * q()); w[0] = -n[1] * r + (q() - .5) * .4;
      w[1] = n[0] * r + (q() - .5) * .4; w[2] = (q() - .5) * .5; } else { const t = q() * 6.28; v[0] = cos(t) * a * .8; v[1] = sin(t) * a * .8; v[2] *= .3; w[0] = (q() - .5) * 2.4;
      w[1] = (q() - .5) * 2.4; w[2] = (q() - .5) * .8; } } else if (why === 'land') {
      v[2] *= .25; for (let i = 0; i < 3; i++) { v[i] *= .7; w[i] *= .5; } } else if (why === 'slide' && j.go.mode === 'quake') {
      const d = p.gy ? P.kind === 'wall' ? n.map(v => v * (q() < .7 ? -1 : 1)) : [q() - .5, q() - .5] : j.go.dir, a = P.un ? .5 * q() : 1 + 1.6 * q(); v[0] += d[0] * a; v[1] += d[1] * a;
      w[0] += -d[1] * (.25 + .4 * q()); w[1] += d[0] * (.25 + .4 * q()); }
    if (why === 'slide' && P.rl) { const a = 2.2 + 2.2 * q(), r = .5 + .7 * q(); v[0] += n[0] * a; v[1] += n[1] * a; w[0] += -n[1] * r; w[1] += n[0] * r; }
    { const h = hypot(v[0], v[1]), k = h > 11 ? 11 / h : 1; v[0] *= k; v[1] *= k; v[2] = min(v[2], .8); }
    this.body(j, { P, S: P.S, C: P.C, m: P.m, p: P.pos, q: P.qt, v, w, sh: R.ColliderDesc.cuboid(...P.H.map(h => max(.05, h * .95))).setRotation(P.qb), n: 1 });
    if (why === 'crush' && P.kind === 'wall' && P.S.length > 1 && q() < .6 && j.B.size < LIVE) this.split(j, P.b); this.shed(j, P, why, v);
  }
  // ほこりと、こぼれるかけら
  shed(j, P, why, v) {
    const q = j.q, n = P.z.n, p = P.p, c = P.pos, out = [n[0], n[1], 0], sp = min(1, abs(this.Vs(p, j.t - P.t0)) / 9 + .25);
      if (P.kind === 'wall') { const k = why === 'crush' ? 1 : .6;
      if (j.dust < 30 && j.t - P.z.te > .38) { P.z.te = j.t; j.dust += 1.6; const u = 7 + 9 * sp;
      this.puff(j, { kind: 'puff', p: [c.x + n[0] * .8, c.y + n[1] * .8, c.z - P.H[1] * .4], r: 1.9 + 1.3 * q(), n: 2, spread: P.z.hw * .6, v: [out[0] * u, out[1] * u, .8], out: 1.5, drag: 1.5,
      rise: .35, t: 8 + 5 * q(), grow: 2.6, dens: .7 * k });
      if (P.k < 2 || why === 'land') this.puff(j, { kind: 'crawl', p: [c.x + n[0] * 2.5, c.y + n[1] * 2.5, j.zf(c.x + n[0] * 2.5, c.y + n[1] * 2.5)], r: 3.2 + 2 * q(),
      v: [out[0] * (6 + 6 * sp), out[1] * (6 + 6 * sp), 0], drag: .9, t: 11 + 6 * q(), grow: 2.2, dens: .6 }); } } else if (P.kind === 'slab' && j.dust < 11 && q() < .5) {
      j.dust += 1; const a = why === 'slide'; /* 抜け落ちる屋根や床の後ろには、薄いほこりが引きこまれるだけ */ this.puff(j,
      { kind: 'puff', p: [c.x, c.y, c.z + (a ? -1 : 1)], r: (a ? 1.5 : 2.4) + 1.5 * q(), n: 2, spread: 3, v: [0, 0, a ? -3 - 2 * q() : 1.5 + 2 * q()], out: a ? 1 : 2, drag: 1.2, rise: a ? .1 : .7,
      t: (a ? 4 : 10) + 6 * q(), grow: 2.4, dens: a ? .3 : .6 }); }
    const N = P.kind === 'wall' ? 7 : P.kind === 'slab' ? 6 : 3;
      for (let i = 0; i < N; i++) { const a = (q() - .5) * 2, b = (q() - .5) * 2, o = P.kind === 'wall' ? [out[0] * (1 + 7 * q() * sp), out[1] * (1 + 7 * q() * sp)] : [(q() - .5) * 6, (q() - .5) * 6];
      _v.set(0, 0, 0).addScaledVector(_a.set(...P.e1), a * P.H[0]).addScaledVector(_a.set(...P.e2), b * P.H[1]).applyQuaternion(P.qt).add(c);
      j.chips.add([_v.x, _v.y, max(_v.z, j.zf(_v.x, _v.y) + .3)], [o[0] + v[0] * .3, o[1] + v[1] * .3, min(3, v[2] * .3) + 2.5 * q()], q, (x, y) => this.heap(j, x, y), 1, q() * .15); }
    if (why === 'crush' && P.kind === 'wall' && !(P.k === j.said && j.t - j.sayt < .12)) {
      j.said = P.k; j.sayt = j.t; this.emit('sound', { kind: 'rubble', p: [c.x, c.y, c.z], m: 9000, v: 6 + 5 * sp, mat: 'conc' }); this.emit('shake', { p: [c.x, c.y, c.z], power: .30 + .25 * sp, t: .7 }); }
  }
  // かけらが乗る高さ（つぶれた階の数だけ、山が高くなっている）
  // 真上（z0）から見た、いまのがれきの上の面の高さ。計算の世界が無くなったあとは、山の形の見積もり
  surf(j, x, y, z0) { if (!j.w) return this.heap(j, x, y); this.ray_ ||= new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }); this.ray_.origin = { x, y, z: z0 }; const k = j.w.castRay(this.ray_, 80, true); return k ? z0 - (k.timeOfImpact ?? k.toi) : this.heap(j, x, y); }
  heap(j, x, y) { const g = j.zf(x, y); let h = 0; for (const p of j.parts) { const u = (x - p.c[0]) * p.t[0] + (y - p.c[1]) * p.t[1], v = (x - p.c[0]) * p.b[0] + (y - p.c[1]) * p.b[1],
    d = p.R ? p.R - hypot(u, v) : min(p.h[0] - abs(u), p.h[1] - abs(v)); if (d < -1) continue; let n = 0;
    if (p.Sk && j.go.mode === 'implode') { const s = this.S(p, j.t - p.t0 - .3); for (let k = 0; k < p.lv.length - 1; k++) if (s > p.Sk[k + 1] - .2) n += p.lv[k].H * p.lv[k].rho; }
    h = max(h, n * sm(-1, 3.5, d) * .9); } return g + h; }
  body(j, { P, S, C, m, p, q, v, w, sh, s }) {
    const b = j.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v[0], v[1],
      v[2]).setAngvel({ x: w[0], y: w[1], z: w[2] }).setLinearDamping(.04).setAngularDamping(.35)); const bit = 2 << (s ? s.row % 2 : 2);
      j.w.createCollider(sh.setMass(m).setFriction(.78).setRestitution(.02).setCollisionGroups(((s ? bit : 1) << 16 | (s ? 1 | bit : 0xffff)) >>> 0), b);
      const o = { b, P: s ? null : P, S, C, m, k: P.kind, sub: s, n: P.z.n, p0: p.clone(), p1: p.clone(), q0: q.clone(), q1: q.clone(), v: new T.Vector3(...v), age: 0, still: 0, nd: 0, up: 0, w: 0,
      ln: 0, qu: 0, a0: p.clone(), r0: q.clone(), hit: 0, cap: hypot(...v) + 3.5 }; P.b = o; j.B.add(o); return o;
  }
  split(j, b) { const q = j.q, P = b.P, o = b.b, v = b.v, a = o.angvel(); this.drop(j, b);
    for (const s of P.S) { const d = _v.set(s.C[0] - P.C[0], s.C[1] - P.C[1], s.C[2] - P.C[2]).applyQuaternion(b.q1).clone(), p = d.clone().add(b.p1),
    vv = [v.x + a.y * d.z - a.z * d.y + (q() - .5) * .9, v.y + a.z * d.x - a.x * d.z + (q() - .5) * .9, v.z + a.x * d.y - a.y * d.x + q() * .5];
    const sh = R.ColliderDesc.cuboid(...s.H).setTranslation(...s.o).setRotation(P.qb);
    this.body(j, { P, S: [s], C: s.C, m: s.m, p, q: b.q1, v: vv, w: [a.x + (q() - .5) * .8, a.y + (q() - .5) * .8, a.z + (q() - .5) * .8], sh, s }); } const n = P.kind === 'part' ? 3 : 6;
    for (let i = 0; i < n; i++) { const d = _v.set(0, 0, 0).addScaledVector(_a.set(...P.e1), (q() - .5) * 2 * P.H[0]).addScaledVector(_a.set(...P.e2),
    (q() - .5) * 2 * P.H[1]).applyQuaternion(b.q1).add(b.p1); j.chips.add([d.x, d.y, d.z + .2], [v.x * .4 + (q() - .5) * 5, v.y * .4 + (q() - .5) * 5, 1 + 3 * q()], q, (x, y) => this.heap(j, x, y)); } }
  drop(j, b) { j.w.removeRigidBody(b.b); j.B.delete(b); }
  // 当たった知らせ（ほこり・音・揺れ）
  land(j, b, c, d) { const e = b.m * d * d; if (e < 4e4) return; const q = j.q; if (j.dust < (j.big && j.t > j.big + 2 ? 5 : 12) && (e > 2e5 || !j.big || j.t < j.big + 2)) {
    j.dust += .7; const r = clamp(Math.cbrt(e) * .022, .7, 2.6);
    this.puff(j, { kind: 'puff', p: [c.x, c.y, c.z], r, n: 2, spread: r * .8, out: 3 + d * .4, v: [b.v.x * .3, b.v.y * .3, .8], drag: 1.8, rise: .3, t: 5 + 4 * q(), grow: 2.2, dens: .55 }); }
    if (!(j.t - (j.hitT || -1) < .07)) { j.hitT = j.t; this.emit('sound', { kind: 'rubble', p: [c.x, c.y, c.z], m: b.m, v: d, mat: b.k === 'part' ? 'plaster' : 'conc' });
    if (e > 3e5) this.emit('shake', { p: [c.x, c.y, c.z], power: clamp(e / 4e6, .05, .4), t: .5 }); } }
  puff(j, o) { this.emit('puff', { col: j.parts[0].brick ? [.50, .38, .30] : [.56, .53, .48], ...o }); }
  // 止まった塊を、動かない形にする（当たり判定は、板の形のまま）
  rest(j, b) { this.stay_(j, b.S, b.p1, b.q1, b.sub); this.write(j, b, b.p1, b.q1); b.b.setBodyType(R.RigidBodyType.Fixed, false); j.B.delete(b); b.off = true; }
  fix(j, P) { P.st = 3; this.write(j, P, P.pos, P.qt); this.stay_(j, P.S, P.pos, P.qt, null, P); }
  stay_(j, S, p, q, sub, P = S[0].P) { const X = (x, y, z) => _v.set(x, y, z).applyQuaternion(q).add(p).toArray(), F = [], L = [];
    if (sub) for (let i = 0; i < sub.pts.length; i += 3) L.push(X(sub.pts[i], sub.pts[i + 1], sub.pts[i + 2]));
    else for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const c of [-1, 1]) L.push(X(...[0, 1, 2].map(i => P.e1[i] * a * P.H[0] + P.e2[i] * b * P.H[1] + P.e3[i] * c * P.H[2])));
    const n = L.length / 2; for (let i = 0; i < n; i++) { const k = (i + 1) % n, a = L[i * 2], b = L[k * 2], c = L[i * 2 + 1], d = L[k * 2 + 1]; F.push(...a, ...b, ...d, ...a, ...d, ...c);
    if (i > 0 && i + 1 < n) { F.push(...L[1], ...c, ...d); F.push(...L[0], ...b, ...a); } } const h = this.map.col.patch(new Float32Array(F)); if (h) (j.pat ||= []).push(h); }
  write(j, b, p, q) { _m.compose(p, q, _1).multiply(_m2.makeTranslation(-b.C[0], -b.C[1], -b.C[2])); for (const s of b.S) j.R.set(_m.elements, s.row * 16); j.dirty = true; }
  draw(j, a) { for (const P of j.P) if (P.st === 1 && P.mv) this.write(j, P, _p.lerpVectors(P.p0, P.pos, a), _q3.slerpQuaternions(P.q0, P.qt, a));
    for (const b of j.B) this.write(j, b, _p.lerpVectors(b.p0, b.p1, a), _q3.slerpQuaternions(b.q0, b.q1, a)); if (j.dirty) { j.tab.value.needsUpdate = true; j.dirty = false; } }

  reset() {
    const C = this.map.col; for (const j of this.J.values()) { for (const o of j.O || []) { o.parent?.remove(o); o.geometry.dispose(); o.material.dispose(); o.customDepthMaterial.dispose(); }
      j.tab?.value?.dispose(); j.hm?.value.dispose(); j.w?.free(); j.chips?.off(); for (const h of j.pat || []) C.unpatch(h); for (let i = 0; i < (j.kl || 0); i++) C.revive(j.src[i]);
      for (const [o, a, st] of j.hid || []) { if (!a) o.visible = true; else if (st) { st.I.set(a); st.g.index.needsUpdate = true; } else {
      o.geometry.index.array.set(a); o.geometry.index.needsUpdate = true; } } j.gen = null; } this.J.clear(); this.map.sky.sun.shadow.needsUpdate = true;
  }
}
const _v = new T.Vector3(), _a = new T.Vector3(), _p = new T.Vector3(), _1 = new T.Vector3(1, 1, 1), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _q3 = new T.Quaternion(), _e = new T.Euler(),
  _m = new T.Matrix4(), _m2 = new T.Matrix4();
