// 形を割る・抜く・足す・戻す。構内の三角形をその場でボロノイの塊に切り分け、飛ぶ塊（Piece）と、動かない継ぎはぎの形に分ける
//   const cut = new Cut(map);  const { pieces } = cut.breach({ c, n, r: 2, depth: 1 });  pieces.forEach(p => phys.add(p, { v }));  …  cut.reset()
// 計算の芯は cutwork.js。ここは、地図の形から三角形を集めて渡すことと、できた形を絵と当たり判定に入れることを受け持つ
import * as T from '../../lib/three.module.min.js';
import { U, uber, pieceDepth } from '../uber.js';
import { fracture, taken, rng, noise, KINDS, DENS } from './cutwork.js';

const V3 = p => Array.isArray(p) ? p : [p.x, p.y, p.z], now = () => performance.now();
export const ROWS = 1536;      // U.uPc の行の数 = 同時に置いておける塊の数（落ち着いた塊も含む）
// 割れた面などの材質（材質の表の 1 行 = 色 3・粗さ | 金属・模様の種類・模様の大きさ m・強さ | 目地の間隔 2・幅・ずらし | 目地の色・むら・水の吸い方・描き方）
const J0 = [0, 0, 0, 0], E0 = [.8, .03, 1, 0], FX = {
  fx_conc: [.455, .440, .408, .95, 0, 4, .85, 1.15, ...J0, ...E0], fx_brick: [.33, .125, .07, .93, 0, 4, .5, .8, ...J0, ...E0],
  fx_plaster: [.60, .585, .54, .93, 0, 4, 1.3, .45, ...J0, ...E0], fx_tile: [.50, .47, .42, .8, 0, 4, .6, .5, ...J0, ...E0],
  fx_wood: [.42, .28, .15, .82, 0, 1, .5, .8, ...J0, ...E0], fx_steel: [.20, .19, .18, .5, .55, 0, 1, .15, ...J0, .8, .03, .15, 0],
  fx_rebar: [.185, .112, .074, .80, .15, 2, .3, .7, ...J0, .8, .03, .6, 0], fx_soil: [.073, .052, .033, .97, 0, 7, 1.1, .95, ...J0, ...E0],
  fx_asph: [.060, .057, .053, .94, 0, 3, .5, 1, ...J0, ...E0], fx_gravel: [.145, .132, .112, .95, 0, 3, .7, 1.1, ...J0, ...E0],
  fx_floor: [.24, .235, .22, .5, 0, 1, 2.7, .5, .45, .45, .004, 0, .6, .06, 1, 0], fx_ceil: [.62, .62, .60, .92, 0, 4, 1.2, .3, .6, .3, .005, 0, .6, .02, 1, 0],
  fx_wall: [.63, .62, .585, .85, 0, 1, 2.7, .25, ...J0, ...E0], fx_carpet: [.085, .095, .115, .98, 0, 4, .35, .9, .5, .5, .003, 0, .85, .08, 1, 0],
  fx_char: [.012, .011, .010, .95, 0, 4, .6, .9, ...J0, ...E0], fx_glass: [.20, .26, .24, .08, 0, 0, 1, 0, ...J0, .8, .03, .15, 0]
};
// 材質の名前と役目から、割れ口の種類と、裏の無い面に付ける厚み（m）を決める
const KIND = (m, r) => /wood|plank|deck_w/.test(m) ? 'wood' : /brick/.test(m) ? 'brick'
  : /steel|alu|galv|iron|rail|inox|metal|rod/.test(m) || /^(rail|louver|frame|pipe|equip|tank|steel|fence)$/.test(r) ? 'steel'
  : /asph|gutter/.test(m) ? 'asph' : /soil|lawn|grass|bark|moss|mulch|leaf|sand|gravel|dirt/.test(m) ? 'soil' : /plaster|ceil|board/.test(m) || r === 'interior' ? 'plaster' : 'conc';
const THICK = { wall: .2, roof: .22, slab: .2, floor: .18, ground: .14, stair: .16, interior: .08, panel: .04, soffit: .06, frame: .03, rail: .02, louver: .02, equip: .03, tank: .03, trim: .08, sign: .02 };

// 形を足していける置き場。頂点と番号の場所は先に大きく取っておき、足した分だけを GPU へ送る
const AT = [['P', 'position', Float32Array, 3], ['N', 'normal', Int8Array, 4, true], ['M', 'aMat', Uint16Array, 2], ['V', 'aU', Float32Array, 2], ['L', 'aL', Uint16Array, 2, true], ['A', 'aP', Float32Array, 1]];
export class Store {
  constructor(mat, nv, ni, { piece = false, name = 'fx' } = {}) {
    this.at = piece ? AT : AT.slice(0, 5); this.nv = this.ni = 0; this.gp = []; const o = this.o = new T.Mesh(new T.BufferGeometry(), mat); o.name = name; o.matrixAutoUpdate = false;
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (piece) o.customDepthMaterial = pieceDepth(); this.make(nv, ni);
  }
  make(nv, ni) {
    const g = new T.BufferGeometry(), old = this.P ? { ...this } : null; this.cv = nv; this.ci = ni; for (const [k, name, A, s, nm] of this.at) { this[k] = new A(nv * s);
      if (old) this[k].set(old[k].subarray(0, this.nv * s)); const b = new T.BufferAttribute(this[k], s, !!nm); b.setUsage(T.DynamicDrawUsage); g.setAttribute(name, b); }
    this.I = new Uint32Array(ni); if (old) this.I.set(old.I.subarray(0, this.ni)); g.setIndex(new T.BufferAttribute(this.I, 1)); g.index.setUsage(T.DynamicDrawUsage); g.setDrawRange(0, this.ni);
      g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6); this.o.geometry.dispose(); this.o.geometry = this.g = g; this.uv = this.ui = 0; this.lo = 1e9; this.hi = 0;
  }
  room(v, i) { if (this.nv + v > this.cv || this.ni + i > this.ci) this.make(Math.max(this.cv * 2, this.nv + v), Math.max(this.ci * 2, this.ni + i)); }
  // cutwork の Out の一部を写す。row = 塊の番号（U.uPc の行）
  put(V, v0, nv, i0, ni, row = 0) {
    this.room(nv, ni); const a = this.nv, b = this.ni; for (const [k, , , s] of this.at) if (k === 'A') this.A.fill(row, a, a + nv); else this[k].set(V[k].subarray(v0 * s, (v0 + nv) * s), a * s);
      const I = this.I, S = V.I, d = a - v0; for (let i = 0; i < ni; i++) I[b + i] = S[i0 + i] + d; this.nv += nv; this.ni += ni; return b;
  }
  // 三角形 t のある、割れ口の面 1 枚分のまとまり { a, b: 番号の範囲, F: 剛体の計算に渡す粗い面, up: 割れ口なら上向きの度合い }。一部が消えたまとまりは使わない
  group(t) { const L = this.gp, i = t * 3; let a = 0, b = L.length - 1; if (b < 0) return null; while (a < b) { const m = (a + b + 1) >> 1; if (L[m].a <= i) a = m; else b = m - 1; } const g = L[a];
    return i >= g.a && i < g.b && !g.no ? g : null; }
  // 三角形を消す（番号を 1 点につぶす）
  drop(t) { const i = t * 3, I = this.I, g = this.group(t); if (g) g.no = true; I[i + 1] = I[i + 2] = I[i]; if (i < this.lo) this.lo = i; if (i + 3 > this.hi) this.hi = i + 3; }
  flush() {
    const g = this.g, a = this.uv, n = this.nv - a, b = this.ui, m = this.ni - b, x = g.index, add = (q, s, c) => { q.addUpdateRange(s, c); q.needsUpdate = true; };
      if (n > 0) for (const [, name, , s] of this.at) add(g.attributes[name], a * s, n * s); if (m > 0) add(x, b, m); if (this.hi > this.lo) add(x, this.lo, this.hi - this.lo); this.lo = 1e9; this.hi = 0;
      this.uv = this.nv; this.ui = this.ni; g.setDrawRange(0, this.ni);
  }
  clear() { this.gp = []; this.nv = this.ni = this.uv = this.ui = this.hi = 0; this.lo = 1e9; this.g.setDrawRange(0, 0); }
}
const W0 = { e: [1, 1, 1, 0, 0, 0], uo: [0, 0], us: 1 };      // 世界の座標のまま持つ置き場
// 塊の材質。動き出すまでは、もとの棟の焼いた光の地図で塗り、離れるにつれて真上からの地図へ移す（割れた瞬間に明るさが変わらない）
// すす（uber の burnt）は、割れる前から外に出ていた面に薄く付け、割れて出た面（材質の番号が n0 から後ろ）にはほとんど付けない
const LM0 = '#ifndef PIECE\n  if(uLMon>.5) { lm=texture2D(uLM,vL); lm.rgb*=lm.rgb; } else\n#endif\n', LM1 = /\n[^\n]*vec2 t=topUV\(vWP\.xy\+N0\.xy\*\.35\)[^\n]*/, BN = 'vec2 k=burnt(wp);';
const LM2 = '\n  { vec4 l0=texture2D(uLM,vL); l0.rgb*=l0.rgb; lm=mix(l0,lm,max(1.-smoothstep(.02,.10,l0.a),max(smoothstep(.04,.7,distance(vWP,vRP)),smoothstep(.03,.3,1.-dot(normalize(vWN),normalize(vRN)))))); }';
  // 壁の中に埋まっていて焼いた光が 0 の面は、割れて見えた時から真上の地図で
// uber.js の文の中に、上の 3 つの目印があるか。無い物の名前を返す（検査でも使う）
export const hooks = c => [c.includes(LM0) && LM1.test(c) ? '' : '光の地図', c.includes(BN) ? '' : 'すす'].filter(Boolean).join('・');
export function pieceMat(lm, n0) {
  const m = uber({ uv: new T.Vector3(0, 0, 1), piece: true, lm }), f = m.onBeforeCompile, k = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => {
    f(s, r); let c = s.fragmentShader; if (hooks(c)) console.warn('cut.js: uber.js の書き方が変わり、塊の' + hooks(c) + 'を差し込めない'); if (lm) c = c.replace(LM0, '').replace(LM1, q => q + LM2);
      c = c.replace(BN, BN + ` k.x*=vMat>${n0 - .5}?.10:.42;`); s.fragmentShader = c;
  }; m.customProgramCacheKey = () => k() + (lm ? '+lm' : '+0'); return m;
}

export class Cut {
  constructor(map) {
    this.map = map; const J = map.J, n = this.n0 = J.mats.length, K = Object.keys(FX), t0 = U.uTab.value.image.data, A = new Float32Array((n + K.length) * 16); A.set(t0.subarray(0, n * 16));
      K.forEach((k, i) => A.set(FX[k], (n + i) * 16));      // 材質の表の後ろに行を足す
    const tab = new T.DataTexture(A, 4, n + K.length, T.RGBAFormat, T.FloatType); tab.needsUpdate = true; U.uTab.value = tab; J.mats.push(...K); this.mi = new Map(J.mats.map((k, i) => [k, i]).reverse()); this.kd = new Map();
      this.fx = KINDS.map(k => this.mat('fx_' + k)); this.fxb = this.fx.slice(); this.fxb[KINDS.indexOf('soil')] = this.mat('fx_soil');
    const R = this.R = new Float32Array(ROWS * 16); for (let i = 0; i < ROWS; i++) R[i * 16] = R[i * 16 + 5] = R[i * 16 + 10] = R[i * 16 + 15] = 1; this.pc = new T.DataTexture(R, 4, ROWS, T.RGBAFormat, T.FloatType);
      this.pc.needsUpdate = true; U.uPc.value = this.pc;
    this.gr = J.roles.indexOf('ground'); this.pieces = []; this.free = []; this.top = 0; this.st = new Map(); this.idx = new Map(); this.blk = []; this.extra = new Set(); this.hid = new Map(); this.onChange = [];
      this.vw = new Map(); this.bars = []; this.ps = new Map(); this.job = 0; this.gen = 0; this.up = []; this.bq = []; this.bw = new Map(); this.store(null);
    this.warm(); const lm = [...new Set(Object.values(map.mesh).flat().map(o => o.material?.userData?.o?.lm).filter(Boolean))]; if (lm.length === 1) this.store(lm[0]);
  }
  // 初めの 1 回が遅くならないように、あちこちの壁と地面を、手のあいたときに、計算だけ割っておく（絵も当たり判定も変えない）
  warm(k = 0) {
    const C = this.map.col, F = C.F, q = rng(77 + k); if (!C.n1) return; for (let g = 0; g < 300; g++) {
      const i = (q() * C.n1) | 0, o = i * 9; if (F[o] > 9e6) continue; const s = this.src(i); if (!s || s.k !== undefined) continue;
        const x1 = F[o + 3] - F[o], y1 = F[o + 4] - F[o + 1], z1 = F[o + 5] - F[o + 2], x2 = F[o + 6] - F[o], y2 = F[o + 7] - F[o + 1], z2 = F[o + 8] - F[o + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2,
        z = x1 * y2 - y1 * x2, l = Math.hypot(x, y, z); if (l < 2) continue;
      const c = [0, 1, 2].map(e => (F[o + e] + F[o + 3 + e] + F[o + 6 + e]) / 3), r = 1.8 + q(), R = r * 1.3 + .6, box = [c[0] - R, c[1] - R, c[2] - R, c[0] + R, c[1] + R, c[2] + R], j = this.pack(this.grab(box).L);
        if (j.n < 12 || j.n > 2500) continue;
      Object.assign(j, { box, c, nrm: [x / l, y / l, z / l], r, depth: 1.2, size: r * .16, seed: k, Rg: R, mode: 'breach', zg: -1e9 }); const { os, ...w } = j; if (typeof document !== 'undefined') this.helper()?.postMessage({ id: 0, job: w }); if (k < 10) fracture(j); break;
    } if (k < 24 && !(this.hot > 3) && typeof document !== 'undefined') (globalThis.requestIdleCallback || setTimeout)(() => this.warm(k + 1), { timeout: 400 });
  }
  mat(name) { return this.mi.get(name) ?? this.mi.get('fx_conc'); }
  // 飛ぶ塊の置き場。光の地図ごとに 1 つ（描画命令も 1 つずつ）
  store(lm) { let s = this.ps.get(lm); if (!s) { s = new Store(pieceMat(lm, this.n0), 120000, 360000, { piece: true, name: 'fx_piece' }); Object.assign(s, W0); this.map.root.parent.add(s.o); this.ps.set(lm, s);
    } return s; }
  lmOf(o) { return (this.st.get(o)?.of || o).material?.userData?.o?.lm || null; }
  row(i, m) { this.R.set(m.elements || m, i * 16); this.pc.needsUpdate = true; }
  get sun() { return this.map.sky.sun.shadow; }
  changed(b, wake = true) { for (const f of this.onChange) f(b, wake); }

  // ── 三角形の元をたどる
  // 三角形 i の元: { o, t, tag, k? } もとの区画 / { o, st, t, tag } 継ぎはぎ・足した形 / { piece } 落ち着いた塊
  src(i) { const s = this.map.col.from(i); if (s) return s; const B = this.blk; let a = 0, b = B.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (B[m].a <= i) a = m; else b = m - 1; } const k = B[a];
    return k && i >= k.a && i < k.b ? { o: k.o, st: k.st, t: k.t0 + i - k.a, tag: k.tag, piece: k.piece } : null; }
  // 頂点の値の読み方（区画は 16 ビットの整数、継ぎはぎは小数。どちらも Mesh の行列で m になる）
  view(s) {
    if (s.st) { const t = s.st; return { P: t.P, w: 3, N: t.N, M: t.M, V: t.V, L: t.L, I: t.I, e: t.e, uo: t.uo, us: t.us }; } let v = this.vw.get(s.o);
      if (!v) { const a = s.o.geometry.attributes, c = s.o.userData.c, e = s.o.matrixWorld.elements; this.vw.set(s.o, v = { P: a.position.array, w: a.position.itemSize, N: a.normal.array, M: a.aMat.array,
      V: a.aU.array, L: a.aL.array, I: null, e: [e[0], e[5], e[10], e[12], e[13], e[14]], uo: c.uo, us: c.us }); } v.I = s.o.geometry.index.array; return v;
  }
  kind(m, r) { const k = m * 256 + r; let v = this.kd.get(k); if (!v) { const J = this.map.J, a = J.mats[m], b = J.roles[r]; const K = KIND(a, b);
    this.kd.set(k, v = [KINDS.indexOf(K), b === 'ground' && K === 'soil' ? .3 : THICK[b] || .1]); } return v; }
  // 三角形の一覧 L = [[当たり判定の番号, 元], …] を、割る計算の入れ物に写す
  pack(L) {
    const n = L.length, j = { n, P: new Float64Array(n * 9), N: new Float32Array(n * 9), UV: new Float32Array(n * 6), LM: new Float32Array(n * 6), mt: new Uint16Array(n), ro: new Uint8Array(n),
      kd: new Uint8Array(n), th: new Float64Array(n), own: new Int32Array(n), nb: new Uint8Array(n), ow: [], fx: this.fx, fxb: this.fxb, bar: this.mat('fx_rebar') }, os = j.os = [], ix = new Map(),
      gr = this.map.J.roles.indexOf('ground');
    for (let k = 0; k < n; k++) {
      const s = L[k][1], v = this.view(s), e = v.e; let q = ix.get(s.o); if (q === undefined) { ix.set(s.o, q = os.length); os.push(s.o);
        j.ow.push({ s: [1 / e[0], 1 / e[1], 1 / e[2]], o: [e[3], e[4], e[5]], uo: v.uo, us: v.us }); } j.own[k] = q; let a = 0; for (let c = 0; c < 3; c++) {
        a = v.I[s.t * 3 + c]; const p = a * v.w, d = k * 9 + c * 3, u = k * 6 + c * 2; for (let x = 0; x < 3; x++) { j.P[d + x] = v.P[p + x] * e[x] + e[3 + x]; j.N[d + x] = v.N[a * 4 + x] / 127;
          } j.UV[u] = v.V[a * 2] * v.us + v.uo[0]; j.UV[u + 1] = v.V[a * 2 + 1] * v.us + v.uo[1]; j.LM[u] = v.L[a * 2] / 65535; j.LM[u + 1] = v.L[a * 2 + 1] / 65535;
      } const m = j.mt[k] = v.M[a * 2], r = j.ro[k] = v.M[a * 2 + 1], [kd, th] = this.kind(m, r); j.kd[k] = kd; j.th[k] = th; if (r === gr) j.nb[k] = 1;
    } return j;
  }
  // 箱の中の三角形。割る形・ガラス・置いた物・落ち着いた塊に分ける
  grab(b, only) {
    const C = this.map.col, F = C.F, L = [], glass = [], furn = new Map(), loose = new Set(); C.near(b[0], b[1], b[3], b[4], i => {
      const o = i * 9; if (F[o] > 9e6 || (F[o + 2] > b[5] && F[o + 5] > b[5] && F[o + 8] > b[5]) || (F[o + 2] < b[2] && F[o + 5] < b[2] && F[o + 8] < b[2]) || (F[o] > b[3] && F[o + 3] > b[3] && F[o + 6] > b[3]) ||
        (F[o] < b[0] && F[o + 3] < b[0] && F[o + 6] < b[0]) || (F[o + 1] > b[4] && F[o + 4] > b[4] && F[o + 7] > b[4]) || (F[o + 1] < b[1] && F[o + 4] < b[1] && F[o + 7] < b[1])) return;
      const s = this.src(i); if (!s || s.tag === 'fx_crater') return; if (s.piece) loose.add(s.piece); else if (s.k !== undefined) { const q = s.o.uuid + s.k; if (!furn.has(q)) furn.set(q, s);
        } else { const h = s.o.userData.c?.how; if (only && !only(s, h)) return; if (h === 'glass' || h === 'clear') glass.push({ i, ...s }); else if (h !== 'net' && h !== 'water') L.push([i, s]); }
    }); return { L, glass, furn: [...furn.values()], loose: [...loose] };
  }

  // ── 絵と当たり判定への出し入れ
  put(F, info) { const C = this.map.col, must = !info.piece; let h = C.patch(F, must);
    if (!h && must) { // 地面・床・壁が入らないと、そこから落ちてしまう。消えた形の場所を返し、それでも足りなければ、古い塊から当たり判定を外す（絵は残る）
      for (const k of [...this.blk]) { let d = true; for (let i = k.a; i < k.b && d; i++) d = C.F[i * 9] > 9e6; if (d) this.pull(k); } h = C.patch(F, true);
      for (const k of h ? [] : this.blk.filter(k => k.piece)) { k.piece.blk = null; this.pull(k); if (h = C.patch(F, true)) break; } }
    if (!h) return null; const k = { a: h[0], b: h[1], h, ...info }, B = this.blk; let i = B.length; while (i && B[i - 1].a > k.a) i--; B.splice(i, 0, k); return k; }
  pull(k) { if (!k || k.off) return; k.off = true; const C = this.map.col, j = this.blk.indexOf(k); for (let i = k.a; i < k.b; i++) C.revive(i); C.unpatch(k.h); if (j >= 0) this.blk.splice(j, 1); }
  // もとの三角形を消す（番号の並びは、初めて変える前に写しを取っておく）
  hide(o, t) { const x = o.geometry.index, a = x.array; if (!this.idx.has(o)) this.idx.set(o, a.slice()); a[t * 3 + 1] = a[t * 3 + 2] = a[t * 3]; x.needsUpdate = true; }
  // 当たり判定の番号の三角形を、絵からも当たり判定からも消す（breach の glass をそのまま渡せる）
  drop(L) { const S = new Set(); for (const g of L) { const i = g.i ?? g, s = g.o ? g : this.src(i); if (!s || s.piece) continue; if (s.st) { s.st.drop(s.t); S.add(s.st); } else this.hide(s.o, s.t);
    this.map.col.kill(i); } for (const s of S) s.flush(); }
  // 区画ごとの継ぎはぎの置き場（材質も行列も元の区画と同じ物を使うので、目地・焼いた光・ぬれ・雪まで続く）
  patch(o) {
    let s = this.st.get(o); if (s) return s; s = new Store(o.material, 9000, 27000, { name: 'fx_patch' }); s.of = o; s.o.matrix.copy(o.matrixWorld); s.o.matrixWorld.copy(o.matrixWorld);
      s.o.castShadow = o.castShadow; s.o.userData.c = o.userData.c; const v = this.view({ o }); s.e = v.e; s.uo = v.uo; s.us = v.us; this.map.root.add(s.o); this.st.set(o, s); this.st.set(s.o, s); return s;
  }
  // (x, y) の床のうち、落ち着いた塊（がれき）でない初めの物。z から下へ dn まで → { z, n, i, s: 元 }
  base(x, y, z, dn) { const e = z - dn; for (let k = 0; k < 12; k++) { const f = this.map.col.floor(x, y, z, z - e); if (!f) return null; const s = this.src(f.i); if (!s?.piece) return { ...f, s }; z = f.z - .02;
    } return null; }
  // 塊の行を 1 つ取る
  take() { return this.free.length ? this.free.pop() : this.top < ROWS ? this.top++ : -1; }
  get left() { return ROWS - this.top + this.free.length; }

  // ── 球に近い範囲を抜く。壁では、外の地面より下（基礎）は割らない。地面では、土のすり鉢を掘り、まわりの舗装をめくり上げる（out.heaved）
  breach(o) { const q = this.gather(o); return this.finish(q, fracture(q.j)); }
  // 同じことを、割る計算だけ Worker に任せて行う。終わったら done(結果) を呼ぶ。頼んだ順に 1 つずつ（前の穴が入ってから、次を集める）。show.update が毎コマ turn() を呼ぶ
  later(o, done) { this.bq.push({ o, done, gen: this.gen }); }
  turn() {
    const k = this.bq[0]; if (!k) return false; if (k.gen !== this.gen) { this.bq.shift(); return false; }
    if (!k.q) {      // 集める（1 コマめ）
      const w = this.helper(); if (!w) { this.bq.shift(); k.done(this.breach(k.o)); return true; }
      k.q = this.gather(k.o); k.n = 0; k.t = now(); const { os, check, ...j } = k.q.j; k.id = ++this.job; this.bw.set(k.id, R => { k.R = R || 0; }); w.postMessage({ id: k.id, job: j }); return true; }
    if (k.R === undefined) { k.n++; if (k.n < 5 || (k.n < 24 && now() - k.t > k.n * 8)) return false; this.bw.delete(k.id); k.R = 0; }      // コマだけが先に進む撮影の道具や、Worker が止まったときは、その場で割る
    this.bq.shift(); const F = this.map.col.F, L = k.q.L, same = L.every(([i]) => F[i * 9] < 9e6); if (!same) k.q = this.gather(k.o);      // 待つ間に、同じ所の形が変わっていたら、集め直す
    k.done(this.finish(k.q, same && k.R || fracture(k.q.j))); return true;
  }
  // breach のための Worker（棟を割る長い計算と別にして、待たされないようにする）
  helper() {
    if (this.wb !== undefined) return this.wb; this.wb = null; if (typeof Worker === 'undefined' || !Worker.prototype.terminate) return null; const all = () => { for (const f of this.bw.values()) f(null); this.bw.clear(); };
    try { const w = new Worker(new URL('./cutwork.js', import.meta.url), { type: 'module', name: 'cutwork' }); w.onmessage = e => { const f = this.bw.get(e.data.id); this.bw.delete(e.data.id); f?.(e.data.R || null); };
      w.onerror = e => { console.warn('割る計算の Worker: ' + e.message); this.wb = null; all(); }; this.wb = w; } catch { this.wb = null; } return this.wb;
  }
  gather({ c, n = [0, 0, 1], r = 2, depth = 1.2, size = 0, seed = 1, only = null }) {      // only(面の持ち主) = その面だけを割る
    const t0 = now(), C = this.map.col; this.hot = (this.hot || 0) + 1; c = V3(c); n = V3(n); size ||= Math.max(.15, Math.min(.75, r * .16));
      let gs = n[2] > .6 && this.base(c[0], c[1], c[2] + .4, 1.6)?.s; if (!gs && n[2] > .6) { const f = this.base(c[0], c[1], c[2] + .4, 6), h = f && this.g0?.get(Math.round(c[0]) * 8192 + Math.round(c[1])); if (f?.s?.tag === 'fx_crater' && c[2] < (h ?? 1e9) + 1.5) gs = f.s; } const dig = !!gs && (gs.tag === 'fx_crater' || /^site_/.test(gs.tag));
    const Rg = r * (dig ? 1.55 : 1.3) + size * 1.8, box = [c[0] - Rg, c[1] - Rg, c[2] - Rg, c[0] + Rg, c[1] + Rg, c[2] + Rg], g = this.grab(box, only),
      out = { pieces: [], edge: [], cracks: [], glass: g.glass, furn: g.furn.map(s => this.furn(s)), heaved: [], area: 0, ms: 0 };
    for (const p of g.loose) if (Math.hypot(...V3(p.at || p.c).map((v, k) => v - c[k])) < r + p.r) { this.lift(p); out.pieces.push(p);
      } const j = this.pack(g.L), t1 = now(), f = Math.abs(n[2]) < .6 && this.base(c[0] + n[0] * .7, c[1] + n[1] * .7, c[2] + .5, r + 6), seal = this.seal(c, Rg + 1.2), bowl = dig && this.bowl(c, r, Math.min(depth, r * .6), seed, Rg / r);
    Object.assign(j, { box, c, nrm: n, r, depth, size, seed, Rg: Rg * 1.02, mode: 'breach', zg: f ? f.z + .06 : -1e9, heave: dig, check: this.check, hl: this.glow(c, n) }); return { j, L: g.L, out, box, bowl, c, r, t0, t1, seal }; }
  finish({ j, L, out, box, bowl, c, r, t0, t1, seal }, R) {
    const t2 = now(); this.apply(j, R, L, out); if (bowl) bowl(); if (R.taken ||= R.near && taken(R.near)) this.strip(box, R.taken); const ts = now(); seal(); this.sealMs = now() - ts;
    for (const k of this.bars) k.n = 0; this.changed([box[0], box[1], box[3], box[4], box[2], box[5]]); out.ms = now() - t0; out.tm = ['集める ' + (t1 - t0).toFixed(1), ...R.tm, '入れる ' + (now() - t2).toFixed(1)];
      out.R = { was: R.was, rest: R.rest, gone: R.gone, out: R.out }; this.last = { c, r: r * 1.2, cracks: out.cracks, t: 0 }; return out;
  }
  // 点 c（外向き n）の外の面が、焼いた光の地図のどこか。割れ口の明るさに使う
  glow(c, n) {
    const h = this.map.col.ray({ x: c[0] + n[0] * .3, y: c[1] + n[1] * .3, z: c[2] + n[2] * .3 }, { x: -n[0], y: -n[1], z: -n[2] }, .7), s = h && !h.tree && this.src(h.i); if (!s?.o || !this.lmOf(s.o)) return null;
      const v = this.view(s), i = [0, 1, 2].map(k => v.I[s.t * 3 + k]), F = this.map.col.F, o = h.i * 9;
    const p = [0, 1, 2].map(k => c[k] + n[k] * (.3 - h.t)), d = (a, b) => [0, 1, 2].map(k => a[k] - b[k]), A = [F[o], F[o + 1], F[o + 2]], e = d([F[o + 3], F[o + 4], F[o + 5]], A),
      f = d([F[o + 6], F[o + 7], F[o + 8]], A), g = d(p, A), t = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], q = t(e, e) * t(f, f) - t(e, f) ** 2 || 1, u = (t(f, f) * t(g, e) - t(e, f) * t(g, f)) / q,
      w = (t(e, e) * t(g, f) - t(e, f) * t(g, e)) / q;
    return [0, 1].map(k => (v.L[i[0] * 2 + k] * (1 - u - w) + v.L[i[1] * 2 + k] * u + v.L[i[2] * 2 + k] * w) / 65535);
  }
  // 土のすり鉢。消す前に地面の高さを読み、舗装の厚みの下から掘る。返す関数を呼ぶと、絵と当たり判定に入る
  bowl(c, r, dep, seed, um = 1.8) {
    const C = this.map.col, q = rng(seed * 13 + 5), nr = 11, na = Math.max(26, Math.min(54, Math.round(r * 13))), P = [], I = [], G = [], old = [];
    const h0 = (x, y) => { let z = c[2] + 2.5; for (let k = 0; k < 4; k++) { const f = C.floor(x, y, z, 9); if (!f) break; const s = this.src(f.i), t = s?.tag || '';
      if (t === 'fx_crater') { G.push(0); return f.z; } if (!s?.piece && /^site_/.test(t)) { const v = this.view(s); G.push(this.kind(v.M[v.I[s.t * 3] * 2], this.gr)[0] === 6 ? 0 : 1); return f.z; } z = f.z - .03;
      } G.push(0); return c[2]; };
    const put = (x, y, u) => { const g = h0(x, y), s = u < 1 ? Math.pow(1 - u * u, 1.25) : 0, e = Math.min(1, Math.max(0, 1.12 - u) * 3),
      w = ((noise(x * 1.7, y * 1.7, 3) - .5) * .5 + (noise(x * 4.3, y * 4.3, 8) - .5) * .3) * Math.min(.5, .1 + dep * .22) * e; P.push(x, y, Math.max(Math.min(g - .16, g - .17 - dep * s + w), this.deep(x, y, g) - (seed % 7) * .02)); }; put(c[0], c[1], 0);
    for (let i = 1; i <= nr; i++) for (let a = 0; a < na; a++) { const u = Math.pow(i / nr, .9) * um, t = (a + (i & 1) * .5 + (q() - .5) * .5) / na * 6.2832, d = r * u * (1 + (q() - .5) * .07);
      put(c[0] + Math.cos(t) * d, c[1] + Math.sin(t) * d, u); }
    for (let a = 0; a < na; a++) I.push(0, 1 + a, 1 + (a + 1) % na); for (let i = 1; i < nr; i++) for (let a = 0; a < na; a++) { const b = (a + 1) % na, o = 1 + (i - 1) * na, p = o + na;
      if (i & 1) I.push(o + a, p + a, p + b, o + a, p + b, o + b); else I.push(o + a, p + a, o + b, p + a, p + b, o + b); }
    C.near(c[0] - r, c[1] - r, c[0] + r, c[1] + r, i => { if (i < C.n1 || C.F[i * 9] > 9e6) return; const s = this.src(i), F = C.F, o = i * 9;
      if (s?.tag === 'fx_crater' && Math.hypot((F[o] + F[o + 3] + F[o + 6]) / 3 - c[0], (F[o + 1] + F[o + 4] + F[o + 7]) / 3 - c[1]) < r * .97) old.push(i); });
    return () => { if (old.length) this.drop(old); const S = this.mat('fx_soil'), K = this.mat('fx_gravel'); this.earth(P, I, (k, x, y) => G[k] && Math.hypot(x - c[0], y - c[1]) / r > .5 + noise(x * 1.3, y * 1.3, 5) * .6 ? K : S); };
  }
  // くぼみの深さの下限: 同じ所に何発落としても、もとの地面から 3.6 m より深くは掘らない（出られなくなり、下の面も突き抜ける）
  deep(x, y, g) { const h = this.g0?.get(Math.round(x) * 8192 + Math.round(y)); return (h === undefined ? g : h) - 3.6 + (noise(x * .9, y * .9, 6) - .5) * .5; }
  // 土の面を 1 枚、絵と当たり判定に足す。P = 点、I = 三角形、mt(番号, x, y) = 材質
  earth(P, I, mt) {
      let st = this.pit; if (!st) { st = this.pit = Object.assign(new Store(this.am ||= uber({ uv: new T.Vector3(0, 0, 1) }), 6000, 24000, { name: 'fx_crater' }), W0);
        st.o.castShadow = false; this.map.root.add(st.o); this.st.set(st.o, st); } const n = P.length / 3, N = new Float32Array(n * 3), v0 = st.nv, i0 = st.ni;
      for (let k = 0; k < I.length; k += 3) { const [a, b, d] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3], x1 = P[b] - P[a], y1 = P[b + 1] - P[a + 1], z1 = P[b + 2] - P[a + 2], x2 = P[d] - P[a],
        y2 = P[d + 1] - P[a + 1], z2 = P[d + 2] - P[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; for (const e of [a, b, d]) { N[e] += x; N[e + 1] += y; N[e + 2] += z; } }
      st.room(n, I.length); for (let k = 0; k < n; k++) { const v = v0 + k, x = P[k * 3], y = P[k * 3 + 1], l = Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) || 1;
        st.P.set([x, y, P[k * 3 + 2]], v * 3); for (let e = 0; e < 3; e++) st.N[v * 4 + e] = N[k * 3 + e] / l * 127; st.V[v * 2] = x; st.V[v * 2 + 1] = y;
        st.M[v * 2] = mt(k, x, y); st.M[v * 2 + 1] = this.gr; }
      for (let k = 0; k < I.length; k++) st.I[i0 + k] = v0 + I[k]; st.nv += n; st.ni += I.length; st.flush(); this.solid(st, i0, I.length, 'fx_crater');
  }
  // 底の無い穴を残さない: 割る前の床の高さを格子で控えておき、割ったあとに下 12 m まで何も無くなった升目へ、土の面を張る。返す関数を、割ったあとに呼ぶ
  // （地面も 1 階の床も厚みの無い面なので、抜けると下は何も無い。割れ方の計算がどう転んでも、ここで必ずふさぐ）
  seal(c, R) {
    const g = Math.max(.3, Math.min(.6, R / 14)), n = Math.ceil(R / g) + 2, w = 2 * n + 1, H = new Float32Array(w * w).fill(NaN), J = new Int32Array(w * w).fill(-1), O = [], Q = [], X = i => c[0] + (i - n) * g, Y = j => c[1] + (j - n) * g;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { if (Math.hypot(i - n, j - n) * g > R + g * 1.5) continue; let f = this.base(X(i), Y(j), c[2] + 2.5, 14) || this.base(X(i), Y(j), c[2] + R + 2.5, R); for (let q = 0, e; f && q < 5 && (e = this.base(X(i), Y(j), f.z - .06, 12)); q++) f = e; /* いちばん下の床 */ if (f) { if (!/^(site_|fx_crater|chukou_out)/.test(f.s?.tag || '')) O.push(j * w + i); else if (i % 3 === 0 && j % 3 === 0) Q.push([i, j, f.z]); H[j * w + i] = f.z; J[j * w + i] = f.i; const k = Math.round(X(i)) * 8192 + Math.round(Y(j)); this.g0 ||= new Map(); if (!this.g0.has(k)) this.g0.set(k, f.z); } }
    for (const k of O) { let d = 1e9, z = NaN; for (const q of Q) { const e = (q[0] - k % w) ** 2 + (q[1] - (k / w | 0)) ** 2; if (e < d) { d = e; z = q[2]; } } if (!(Math.abs(H[k] - z) < .9)) H[k] = NaN; }      // 建物の床は、まわりの地面とほぼ同じ高さのものだけ（屋根や上の階に土は張らない）
    return () => {
      const D = new Uint8Array(w * w), B = new Uint8Array(w * w), Z = new Float32Array(w * w); let m = 0; for (let k = 0; k < w * w; k++) if (H[k] === H[k]) { const f = this.base(X(k % w), Y(k / w | 0), H[k] + .3, 12.3); if (!f) { D[k] = 1; m++; } else { B[k] = f.s?.tag === 'fx_crater' ? 2 : 1; Z[k] = f.i === J[k] ? 0 : 1; } }
      const gap = new Uint8Array(w * w); for (let j = 0; j + 1 < w; j++) for (let i = 0; i + 1 < w; i++) { const k = j * w + i; if (D[k] || D[k + 1] || D[k + w] || D[k + w + 1]) continue; if ((B[k] | B[k + 1] | B[k + w] | B[k + w + 1]) === 3) { gap[k] = 1; m++; continue; } /* くぼみのふちの境目 */ if (!(Z[k] | Z[k + 1] | Z[k + w] | Z[k + w + 1])) continue; let h = 1e9; for (const q of [k, k + 1, k + w, k + w + 1]) h = Math.min(h, H[q]); if (h === h && h < 1e8) for (const [a, b] of [[.5, .5], [.5, 0], [0, .5]]) if (!gap[k] && !this.base(X(i + a), Y(j + b), h + .4, 12.4)) { gap[k] = 1; m++; } }      // 格子点の間の細いすき間
      if (!m) return 0;
      const at = (i, j) => i < 0 || j < 0 || i >= w || j >= w ? 0 : D[j * w + i]; for (let q = 1; q < 7; q++) { const L = []; for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (at(i, j) === q && at(i - 1, j) >= q && at(i + 1, j) >= q && at(i, j - 1) >= q && at(i, j + 1) >= q) L.push(j * w + i); if (!L.length) break; for (const k of L) D[k] = q + 1; }      // ふちから離れるほど深く
      const id = new Int32Array(w * w).fill(-1), P = [], I = [], v = (i, j) => { const k = j * w + i; if (id[k] >= 0) return id[k]; const x = X(i), y = Y(j); let z = H[k]; if (z !== z) { let s = 0, e = 0; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) { const h = i + a < 0 || j + b < 0 || i + a >= w || j + b >= w ? NaN : H[(j + b) * w + i + a]; if (h === h) { s += h; e++; } } z = e ? s / e : c[2]; }
        const f = D[k] ? null : this.base(x, y, z + .3, 12.3); if (f) z = Math.min(z, f.z); P.push(x, y, z - (D[k] ? .22 + Math.min(1.1, D[k] * g * .42) + (noise(x * 1.7, y * 1.7, 3) - .5) * .16 : .2)); return id[k] = P.length / 3 - 1; };
      for (let j = 0; j + 1 < w; j++) for (let i = 0; i + 1 < w; i++) { let q = 0; for (let b = -1; b < 3; b++) for (let a = -1; a < 3; a++) q |= at(i + a, j + b) | (a < 2 && b < 2 && i + a >= 0 && j + b >= 0 ? gap[(j + b) * w + i + a] : 0); if (!q) continue; const A = v(i, j), B = v(i + 1, j), E = v(i + 1, j + 1), F = v(i, j + 1); I.push(A, B, E, A, E, F); }      // 升目の間のすき間も残らないように、1 升ひろげて張る
      const S = this.mat('fx_soil'); this.earth(P, I, () => S); return m; };
  }
  // 当たり判定に入っていない物（壁の札の絵など）と、前に割ったときの鉄筋のうち、抜けた所にある分を消す。at(x, y, z) = 抜けた所か
  strip(b, at) {
    for (const L of Object.values(this.map.mesh)) for (const o of L) {
      if (o.userData.c?.how !== 'pic' || o.isInstancedMesh) continue; const v = this.view({ o }), I = v.I, e = v.e; for (let t = 0; t < I.length; t += 3) { if (I[t] === I[t + 1]) continue; let x = 0, y = 0, z = 0;
        for (let k = 0; k < 3; k++) { const p = I[t + k] * v.w; x += v.P[p] / 3; y += v.P[p + 1] / 3; z += v.P[p + 2] / 3; } x = x * e[0] + e[3]; y = y * e[1] + e[4]; z = z * e[2] + e[5];
        if (x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5] && at(x, y, z)) this.hide(o, t / 3); }
    } const S = new Set(); this.bars = this.bars.filter(k => { if (k.n || !at(...k.p)) return true; for (let t = k.i0 / 3; t < (k.i0 + k.ni) / 3; t++) k.st.drop(t); S.add(k.st); return false; });
      for (const s of S) s.flush();
  }
  // できた形を、絵と当たり判定に入れる
  apply(j, R, L, out, tag) {
    const C = this.map.col, S = new Set(); for (let t = 0; t < j.n; t++) if (R.hit[t]) { const [i, s] = L[t]; if (s.st) { s.st.drop(s.t); S.add(s.st); } else this.hide(s.o, s.t); C.kill(i); } const at = new Map();
      for (const { own, V, ns, grp } of R.st) { const o = j.os[own], st = this.patch(o), i0 = st.put(V, 0, V.nv, 0, V.ni); S.add(st);
      for (const g of grp.sort((a, b) => a.a - b.a)) st.gp.push({ a: g.a + i0, b: g.b + i0, F: g.F, up: g.up }); at.set(own, [st, i0]); this.solid(st, i0, ns, o.name);
      } for (const b of R.bars) { const [st, i0] = at.get(b.own); this.bars.push({ st, i0: i0 + b.i0, ni: b.ni, p: b.p, n: 1 }); }
    const id = R.pieces.map(p => p.no ? -1 : this.take()), ls = new Set(), up = []; R.pieces.forEach((p, k) => { if (id[k] < 0) return; const o = j.os[p.own], st = this.store(this.lmOf(o)); ls.add(st);
      const q = this.piece(R, p, id, id[k], st, tag || o.name); if (p.ring) up.push(q); else out.pieces.push(q); });
    for (const s of S) s.flush(); for (const s of ls) s.flush(); out.edge.push(...R.edge); out.cracks?.push(...R.inner); out.area += R.area; this.sun.needsUpdate = true;
    // めくれた舗装: くぼみの側が持ち上がるように傾ける。phys があれば 0.3 秒ほどで持ち上がり、そのあと動かない形になる
    const q = rng(j.seed * 7 + 3); for (const p of up) {
      const x = p.c[0] - j.c[0], y = p.c[1] - j.c[1], l = Math.hypot(x, y) || 1, a = (.10 + .30 * q()) * Math.max(.15, 1.45 - l / j.r) * Math.min(1, .9 / p.r + .2);
      const Q = new T.Quaternion().setFromAxisAngle(new T.Vector3(-y / l, x / l, 0), a).multiply(new T.Quaternion().setFromEuler(new T.Euler((q() - .5) * .12, (q() - .5) * .12, (q() - .5) * .14))),
        u = { p, Q, d: [x / l * .04, y / l * .04, Math.sin(a) * p.r * .7 + .01], t: -Math.max(0, l - j.r * .8) * .05 };
      out.heaved?.push(p); if (this.slow) this.up.push(u); else { this.rise(u, 1); this.settle(p); }
    }
  }
  rise({ p, Q, d }, s) { const q = new T.Quaternion().slerp(Q, s), v = new T.Vector3(...p.c); p.m.makeRotationFromQuaternion(q); v.applyMatrix4(p.m);
    p.m.setPosition(p.c[0] - v.x + d[0] * s, p.c[1] - v.y + d[1] * s, p.c[2] - v.z + d[2] * s); this.row(p.id, p.m); }
  // めくれる動き（phys.step から毎コマ呼ばれる）。行き過ぎてから、少し戻って止まる
  tick(dt) {
    if (!this.up.length) return; const L = []; for (const u of this.up) { u.t += dt; if (this.pieces[u.p.id] !== u.p) continue;
      const t = Math.max(0, u.t) / .17, s = t < 1 ? 1.22 * (1 - (1 - t) ** 2) : Math.max(1, 1.22 - .3 * (t - 1) ** 2); this.rise(u, s); if (t < 1.9) L.push(u);
      else { this.rise(u, 1); this.settle(u.p); (this.ub ||= []).push(u.p); } }
    this.up = L; this.sun.needsUpdate = true; if (!L.length && this.ub) { const b = [1e9, 1e9, -1e9, -1e9, 1e9, -1e9]; for (const p of this.ub) { const c = p.at, r = p.r; b[0] = Math.min(b[0], c[0] - r);
      b[1] = Math.min(b[1], c[1] - r); b[2] = Math.max(b[2], c[0] + r); b[3] = Math.max(b[3], c[1] + r); b[4] = Math.min(b[4], c[2] - r); b[5] = Math.max(b[5], c[2] + r); } this.ub = null; this.changed(b, false); }
  }
  // 継ぎはぎの三角形を当たり判定に入れる
  solid(st, i0, ni, tag) { const n = ni / 3, F = new Float32Array(ni * 3), e = st.e, I = st.I, P = st.P; for (let k = 0; k < ni; k++) { const v = I[i0 + k] * 3; F[k * 3] = P[v] * e[0] + e[3];
    F[k * 3 + 1] = P[v + 1] * e[1] + e[4]; F[k * 3 + 2] = P[v + 2] * e[2] + e[5]; } if (n) return this.put(F, { o: st.o, st, t0: i0 / 3, tag }); }

  // ── 塊
  // 落ち着いた塊を当たり判定に入れる（絵はそのまま。形は最後の行列で止まる）
  settle(pc) {
    if (pc.blk) return; const { I, P } = pc.st, n = pc.ni, F = new Float32Array(n * 3), e = pc.m.elements; for (let k = 0; k < n; k++) { const v = I[pc.i0 + k] * 3, x = P[v], y = P[v + 1], z = P[v + 2];
      F[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; F[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; F[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
    const c = pc.c; pc.at = [e[0] * c[0] + e[4] * c[1] + e[8] * c[2] + e[12], e[1] * c[0] + e[5] * c[1] + e[9] * c[2] + e[13], e[2] * c[0] + e[6] * c[1] + e[10] * c[2] + e[14]];
      pc.blk = this.put(F, { piece: pc, tag: pc.tag }); this.sun.needsUpdate = true;
  }
  lift(pc) { if (pc.blk) { this.pull(pc.blk); pc.blk = null; } }

  // 塊をさらに割る。p = 当たった所（世界の座標）、n = 分ける数のめやす。→ 新しい塊（もとの塊は消える）
  crack(pc, { p, n = 4, seed = 1 } = {}) {
    const st = pc.st, N = pc.ni / 3, L = []; for (let k = 0; k < N; k++) L.push([-1, { o: st.o, st, t: pc.i0 / 3 + k }]); if (!N) return []; const j = this.pack(L), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let k = 0; k < j.P.length; k++) { const a = k % 3, v = j.P[k]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    let c = pc.c; if (p) { const v = new T.Vector3(...V3(p)).applyMatrix4(new T.Matrix4().copy(pc.m).invert()); c = [v.x, v.y, v.z]; } j.kd.fill(KINDS.indexOf(pc.mat));
      Object.assign(j, { box: [...lo.map(v => v - .05), ...hi.map(v => v + .05)], c, r: pc.r, size: pc.r * 1.15 / Math.cbrt(n), seed, max: n, mode: 'all', hE: .12, hC: .18,
      shut: Math.min(.4, Math.max(.03, 2 * pc.vol / (pc.area + 1e-6))) }); const R = fracture(j); if (R.pieces.filter(q => !q.no).length < 2) return [];
    const out = [], id = R.pieces.map(q => q.no ? -1 : this.take()); R.pieces.forEach((q, k) => { if (id[k] >= 0) out.push(this.piece(R, q, id, id[k], st, pc.tag, pc.m)); }); const own = pc.rods || [];
      for (const [v0, nv, i1, n1] of own) { const x = st.P[v0 * 3], y = st.P[v0 * 3 + 1], z = st.P[v0 * 3 + 2]; let b = null, bd = 1e9;
      for (const q of out) { const d = Math.hypot(q.c[0] - x, q.c[1] - y, q.c[2] - z) - q.r; if (d < bd) { bd = d; b = q; } } st.A.fill(b.id, v0, v0 + nv); st.g.attributes.aP.addUpdateRange(v0, nv);
      st.g.attributes.aP.needsUpdate = true; b.rods.push([v0, nv, i1, n1]); }
    pc.rods = []; this.erase(pc); st.flush(); this.sun.needsUpdate = true; return out;
  }
  // 塊を消す
  erase(pc) { if (this.pieces[pc.id] !== pc) return; this.lift(pc); const st = pc.st; for (let t = pc.i0 / 3; t < (pc.i0 + pc.ni) / 3; t++) st.drop(t);
    for (const [, , a, n] of pc.rods || []) for (let t = a / 3; t < (a + n) / 3; t++) st.drop(t); st.flush(); this.pieces[pc.id] = null; this.free.push(pc.id); }
  // 計算の結果 R の塊 p を、置き場 st に入れて Piece にする
  piece(R, p, id, i, st, tag, m) {
    const v0 = st.nv, i0 = st.put(R.V, p.v0, p.nv, p.i0, p.ni, i), q = { id: i, c: p.c, vol: p.vol, mass: Math.max(.05, p.vol * DENS[p.kind]), r: p.r, pts: p.pts, hulls: p.hulls, out: p.out, mat: KINDS[p.kind], tag,
      links: p.links.filter(l => id[l.id] >= 0).map(l => ({ id: id[l.id], area: l.area })), m: new T.Matrix4(), area: p.area, st, v0, nv: p.nv, i0, ni: p.ns, nb: p.ni - p.ns,
      rods: p.rods.map(([a, b, c, d]) => [a - p.v0 + v0, b, c - p.i0 + i0, d]), blk: null }; if (m) q.m.copy(m); this.pieces[i] = q; this.row(i, q.m); return q;
  }

  // ── 置いた物（並べて描いている物）。割らずに、隠す・戻す・動かす
  furn(s) {
    const o = s.o, k = s.k, m = new T.Matrix4(); o.getMatrixAt(k, m); const g = o.geometry; g.boundingSphere || g.computeBoundingSphere();
      const b = g.boundingSphere.clone().applyMatrix4(m), name = o.name.replace(/_(solid|glass|net|clear|pic)$/, ''), all = Object.entries(this.map.mesh).filter(([n]) => n.replace(/_(solid|glass|net|clear|pic)$/,
      '') === name).flatMap(e => e[1]).filter(q => q.isInstancedMesh && k < q.count);
    return { o, k, name, p: b.center.toArray(), r: b.radius, m, all, hide: () => this.furnSet(all, k, null), show: () => this.furnSet(all, k, 0), move: M => this.furnSet(all, k, M) };
  }
  // M = null 隠す / 0 もとへ戻す / 行列 = もとの位置からの動き（世界の座標）を掛ける
  furnSet(all, k, M) {
    const C = this.map.col, A = new T.Matrix4(); for (const o of all) { let h = this.hid.get(o); if (!h) this.hid.set(o, h = new Map());
      if (!h.has(k)) { const e = new T.Matrix4(); o.getMatrixAt(k, e); h.set(k, e); } const e = h.get(k); o.setMatrixAt(k, M === null ? A.makeScale(0, 0, 0) : M ? A.multiplyMatrices(M, e) : e);
      o.instanceMatrix.needsUpdate = true; if (M === 0) h.delete(k); for (const s of this.rng(o, k)) for (let i = s.n0; i < s.n0 + s.n; i++) if (M === 0) C.revive(i); else C.kill(i); } this.sun.needsUpdate = true;
  }
  rng(o, k) { if (!this.fr) { this.fr = new Map(); for (const s of this.map.col.src) if (s.k !== undefined) { let a = this.fr.get(s.o); if (!a) this.fr.set(s.o, a = []); a[s.k] = s;
    } } const s = this.fr.get(o)?.[k]; return s ? [s] : []; }

  // ── 動かない形を足す（部屋の床や壁）。g = { pos, nor, uv(m), mat, idx }（世界の位置）
  add(g, { tag = 'fx', collide = true } = {}) {
    const n = g.pos.length / 3, ni = g.idx.length, st = new Store(this.am ||= uber({ uv: new T.Vector3(0, 0, 1) }), n, ni, { name: tag }), c = V => Math.max(-127, Math.min(127, Math.round(V * 127)));
      Object.assign(st, W0); st.P.set(g.pos); if (g.uv) st.V.set(g.uv); st.I.set(g.idx); for (let i = 0; i < n; i++) { st.N[i * 4] = c(g.nor[i * 3]); st.N[i * 4 + 1] = c(g.nor[i * 3 + 1]);
      st.N[i * 4 + 2] = c(g.nor[i * 3 + 2]); st.M[i * 2] = typeof g.mat === 'number' ? g.mat : g.mat[i]; st.M[i * 2 + 1] = g.role || 0; } st.nv = n; st.ni = ni; st.flush();
    this.map.root.add(st.o); this.st.set(st.o, st); const h = { st, k: collide ? this.solid(st, 0, ni, tag) : null, box: null }; let a = 1e9, b = 1e9, z = 1e9, d = -1e9, e = -1e9, f = -1e9;
      for (let i = 0; i < n * 3; i += 3) { a = Math.min(a, g.pos[i]); d = Math.max(d, g.pos[i]); b = Math.min(b, g.pos[i + 1]); e = Math.max(e, g.pos[i + 1]); z = Math.min(z, g.pos[i + 2]);
      f = Math.max(f, g.pos[i + 2]); } h.box = [a, b, d, e, z, f]; this.extra.add(h); if (collide) this.changed(h.box, false); this.sun.needsUpdate = true; return h;
  }
  remove(h) { if (!this.extra.delete(h)) return; const s = h.st, p = this.st.get(s.o)?.o === s.o ? [s] : []; for (const q of p) for (const k of this.blk.filter(k => k.st === q)) this.pull(k); this.st.delete(s.o);
    this.map.root.remove(s.o); s.g.dispose(); this.changed(h.box, false); this.sun.needsUpdate = true; }

  // ── 棟まるごと（names = 棟の名前）や箱の範囲（box）を、大きな塊に分ける。計算は Worker で行い、入れるのも 1 回 30 ms までに分ける
  // 塊は、もとの場所に置いたまま返す（phys.add で動き出す）。返す配列には glass・furn・edge も付く。cells = 外から渡す凸の区切り
  async shatter({ names = null, box = null, size = 4, seed = 1, cells = null, max = 420 } = {}) {
    const g = this.gen, C = this.map.col, F = C.F, base = o => o.name.replace(/_(solid|glass|net|clear|water|pic)(_.*)?$/, ''), own = names && new Set([].concat(names)),
      mine = s => !own || own.has(base(this.st.get(s.o)?.of || s.o)), nap = () => new Promise(r => setTimeout(r, 0)); let L = [], glass = [], furn = [], t = now();
    if (box) { const q = this.grab(box, s => mine(s)); L = q.L; glass = q.glass; furn = q.furn.filter(s => !own); for (const p of q.loose) if (!own) this.lift(p); }
    else for (const s of [...C.src.filter(s => s.k === undefined && mine(s)).map(s => ({ o: s.o, tag: s.tag, a: s.n0, b: s.n0 + s.n, t0: 0 })), ...this.blk.filter(k => k.st?.of && mine(k))]) {
      const h = s.o.userData.c?.how, M = h === 'glass' || h === 'clear' ? glass : h === 'net' || h === 'water' ? null : L;
        if (M) for (let i = s.a; i < s.b; i++) if (F[i * 9] < 9e6) { const q = { o: s.o, t: s.t0 + i - s.a, tag: s.tag }; if (s.st) q.st = s.st; if (M === L) L.push([i, q]); else glass.push({ i, ...q }); }
    }
    const out = { pieces: [], edge: [], area: 0 }; if (!L.length) return out.pieces; const j = this.pack(L), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let k = 0; k < j.P.length; k++) { const a = k % 3, v = j.P[k]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; } const bb = box || [...lo.map(v => v - .05), ...hi.map(v => v + .05)];
    Object.assign(j, { box: bb, c: [0, 1, 2].map(k => (bb[k] + bb[k + 3]) / 2), size, seed, max, mode: 'all', merge: 1, cells, vmin: 2e-3, hE: .3, hC: .45 }); const os = j.os; delete j.os;
      const R = await this.far(j); if (this.gen !== g || !R) return []; j.os = os; t = now(); const slow = async () => { if (now() - t > 30) { await nap(); t = now(); } return this.gen === g; };
    const id = R.pieces.map(p => p.no ? -1 : this.take()), ls = new Set(); for (let k = 0; k < id.length; k++) if (id[k] >= 0) { const p = R.pieces[k], o = os[p.own], st = this.store(this.lmOf(o)); ls.add(st);
      out.pieces.push(this.piece(R, p, id, id[k], st, o.name)); if (!await slow()) return []; }
    const S = new Set(), put = []; for (let k = 0; k < L.length; k++) if (R.hit[k]) { const s = L[k][1]; if (s.st) { s.st.drop(s.t); S.add(s.st); } else this.hide(s.o, s.t); }
    for (const { own, V, ns, grp } of R.st) { const o = os[own], st = this.patch(o), i0 = st.put(V, 0, V.nv, 0, V.ni); S.add(st);
      for (const g of grp.sort((a, b) => a.a - b.a)) st.gp.push({ ...g, a: g.a + i0, b: g.b + i0 }); put.push([st, i0, ns, o.name]); } for (const s of [...S, ...ls]) s.flush(); this.sun.needsUpdate = true;
    for (let k = 0; k < L.length; k++) { if (R.hit[k]) C.kill(L[k][0]); if (k % 500 === 499 && !await slow()) return []; } for (const q of put) this.solid(...q);
      this.changed([bb[0], bb[1], bb[3], bb[4], bb[2], bb[5]], false); return Object.assign(out.pieces, { glass, furn: furn.map(s => this.furn(s)), edge: R.edge, cracks: R.inner, tm: R.tm });
  }
  // Worker で割る。使えない所（Node など）では、その場で計算する
  far(j) {
    if (this.wk === undefined) try {
      this.wk = new Worker(new URL('./cutwork.js', import.meta.url), { type: 'module', name: 'cutwork' }); this.wq = new Map(); const end = (id, R) => { const f = this.wq.get(id); this.wq.delete(id); f?.(R); };
      this.wk.onmessage = e => { if (e.data.err) console.warn('割る計算: ' + e.data.err); end(e.data.id, e.data.R || null); };
        this.wk.onerror = e => { console.warn('割る計算の Worker: ' + e.message); this.wk = null; for (const id of [...this.wq.keys()]) end(id, null); };
    } catch { this.wk = null; }
    if (!this.wk) return Promise.resolve(fracture(j)); const id = ++this.job; return new Promise(f => { this.wq.set(id, f);
      this.wk.postMessage({ id, job: j }, [...new Set(Object.values(j).filter(v => ArrayBuffer.isView(v)).map(v => v.buffer))]); });
  }

  // ── もとに戻す
  reset() {
    this.gen++; this.g0 = null; this.bq = []; this.bw.clear(); this.up = []; this.ub = null; const C = this.map.col; for (const h of [...this.extra]) this.remove(h); for (const k of [...this.blk]) this.pull(k); for (const i of [...C.dead.keys()]) C.revive(i);
      C.reset(); for (const [o, a] of this.idx) { o.geometry.index.array.set(a); o.geometry.index.needsUpdate = true; } this.idx.clear();
    for (const [o, h] of this.hid) { for (const [k, e] of h) o.setMatrixAt(k, e); o.instanceMatrix.needsUpdate = true; } this.hid.clear(); for (const s of this.st.values()) s.clear();
      for (const s of this.ps.values()) s.clear(); this.pieces = []; this.free = []; this.top = 0; this.bars = []; this.last = null; this.sun.needsUpdate = true; this.changed(null);
  }
}
export { rng, noise };
