// 棟の中の本物の室内（大教室の座席、食堂の厨房、書架、売店、体育館の床の線など）。映画用の棟から取り出した形（data/fx/inside.*、作るのは tools/web_inside.py）を、壁を壊す直前に置く
//   動かない物（壁・天井・段の床・黒板）は cut.add で足すので、あとから割れる。動く物（いす・机・棚）は区画ごとに 1 回の描画にまとめ、1 つずつの置き方を行列の表（uPc と同じ形）で動かす
//   const I = await Inside.load(map, cut);  const z = I.find(x, y, z);  I.open(z) → { h 動かない形, items };  I.close(z);  棟が崩れるときは I.ride(名前, j) と I.step(dt, 山の高さ)
import * as T from '../../lib/three.module.min.js';
import { U, uber, pieceDepth } from '../uber.js';
const { cos, sin, PI, abs, min, max, hypot, floor } = Math, _m = new T.Matrix4(), _p = new T.Vector3(), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _s = new T.Vector3(), _1 = new T.Vector3(1, 1, 1), _v = new T.Vector3();

// 行列の表で動く、ひとまとまりの形。L = [{ P 位置, N, V, M, I（もとの置き場所の座標）, c まん中, h 半分の大きさ, rz }]
class Moving {
  constructor(map, name, L) {
    this.map = map; this.n = L.length; let nv = 0, ni = 0; for (const l of L) { nv += l.P.length / 3; ni += l.I.length; }
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), V = new Float32Array(nv * 2), M = new Uint16Array(nv * 2), A = new Float32Array(nv), I = new Uint32Array(ni); let v = 0, i = 0;
    L.forEach((l, k) => { const n = l.P.length / 3; P.set(l.P, v * 3); V.set(l.V, v * 2); for (let a = 0; a < n; a++) { M[(v + a) * 2] = l.M[a]; A[v + a] = k; for (let b = 0; b < 3; b++) N[(v + a) * 4 + b] = l.N[a * 3 + b]; }
      for (let a = 0; a < l.I.length; a++) I[i + a] = l.I[a] + v; v += n; i += l.I.length; });
    const g = new T.BufferGeometry(); for (const [k, a, n, w] of [['position', P, 3], ['normal', N, 4, true], ['aMat', M, 2], ['aU', V, 2], ['aL', new Uint16Array(nv * 2), 2, true], ['aP', A, 1]]) g.setAttribute(k, new T.BufferAttribute(a, n, !!w));
    g.setIndex(new T.BufferAttribute(I, 1)); g.boundingSphere = new T.Sphere(new T.Vector3(...L[0].c), 90); const R = this.R = new Float32Array(this.n * 16); for (let k = 0; k < this.n; k++) R[k * 16] = R[k * 16 + 5] = R[k * 16 + 10] = R[k * 16 + 15] = 1;
    const t = this.tex = new T.DataTexture(R, 4, this.n, T.RGBAFormat, T.FloatType); t.needsUpdate = true; const tab = { value: t }, m = uber({ uv: new T.Vector3(0, 0, 1), piece: true }), f = m.onBeforeCompile;
    m.onBeforeCompile = s => { f(s); s.uniforms.uPc = tab; }; const dm = pieceDepth(), d = dm.onBeforeCompile; dm.onBeforeCompile = s => { d(s); s.uniforms.uPc = tab; };
    const o = this.o = new T.Mesh(g, m); o.customDepthMaterial = dm; o.name = 'fx_inside_' + name; o.renderOrder = 1; o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; map.root.parent.add(o);
  }
  set(it) { _m.multiplyMatrices(it.m, it.inv); this.R.set(_m.elements, it.row * 16); this.tex.needsUpdate = true; }
  off() { const o = this.o; o.parent?.remove(o); o.geometry.dispose(); o.material.dispose(); o.customDepthMaterial.dispose(); this.tex.dispose(); }
}

export class Inside {
  static async load(map, cut) {
    const u = f => new URL('../../data/fx/' + f, import.meta.url), [J, b] = await Promise.all([fetch(u('inside.json')).then(r => r.ok ? r.json() : null), fetch(u('inside.bin.gz')).then(r => r.ok ? r.arrayBuffer() : null)]); if (!J || !b) return null;
    const h = new Uint8Array(b, 0, 2), raw = h[0] === 31 && h[1] === 139 ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; return new Inside(map, cut, J, raw);
  }
  constructor(map, cut, J, raw) {
    this.map = map; this.cut = cut; this.J = J; this.raw = raw; this.rides = []; this.Z = J.zones; for (const z of J.zones) { const a = (z.a || 0) * PI / 180; z.cs = [cos(a), sin(a)]; z.id = z.b + '.' + z.n; }
    // 材質の表に、室内だけで使う材質の行を足す
    const K = Object.keys(J.tab).filter(k => !cut.mi.has(k)), t0 = U.uTab.value.image.data, n = map.J.mats.length, A = new Float32Array((n + K.length) * 16); A.set(t0.subarray(0, n * 16)); K.forEach((k, i) => { A.set(J.tab[k], (n + i) * 16); cut.mi.set(k, n + i); });
    if (K.length) { map.J.mats.push(...K); const t = new T.DataTexture(A, 4, n + K.length, T.RGBAFormat, T.FloatType); t.needsUpdate = true; U.uTab.value = t; } this.mats = J.mats.map(k => cut.mat(k));
  }
  // 点をふくむ区画。m = ふちの余裕
  find(x, y, z, m = 0) { for (const q of this.Z) { if (z < q.z[0] || z > q.z[1]) continue; const dx = x - q.c[0], dy = y - q.c[1], u = dx * q.cs[0] + dy * q.cs[1], v = -dx * q.cs[1] + dy * q.cs[0];
    if (q.R ? hypot(u, v) < q.R + m : abs(u) < q.h[0] + m && abs(v) < q.h[1] + m) return q; } return null; }
  mesh(i) { const m = this.J.mesh[i]; if (m.P) return m; let o = m.o; const al = n => { const p = o; o += n; o += -o & 3; return p; }, B = this.raw, p = new Uint16Array(B, al(m.v * 6), m.v * 3), u = new Int16Array(B, al(m.v * 4), m.v * 2), k = new Uint16Array(B, al(m.v * 2), m.v);
    m.I = m.w ? new Uint32Array(B, al(m.t * 12), m.t * 3) : new Uint16Array(B, al(m.t * 6), m.t * 3); m.N = new Int8Array(B, al(m.v * 3), m.v * 3); m.P = new Float32Array(m.v * 3); m.V = new Float32Array(m.v * 2); m.M = new Uint16Array(m.v); m.h = [0, 0, 0];
    for (let i = 0; i < m.v; i++) { for (let j = 0; j < 3; j++) { const v = m.P[i * 3 + j] = p[i * 3 + j] * m.sc[j] + m.lo[j]; m.h[j] = max(m.h[j], abs(v)); } m.V[i * 2] = u[i * 2] / 500; m.V[i * 2 + 1] = u[i * 2 + 1] / 500; m.M[i] = this.mats[k[i]]; } return m; }
  // 置き方を当てた形（もとの場所の座標）
  placed([i, x, y, z, a]) { const m = this.mesh(i), c = cos(a), s = sin(a), P = new Float32Array(m.P.length), N = new Int8Array(m.N.length); for (let k = 0; k < P.length; k += 3) { const p = m.P[k], q = m.P[k + 1], e = m.N[k], f = m.N[k + 1]; P[k] = x + p * c - q * s; P[k + 1] = y + p * s + q * c; P[k + 2] = z + m.P[k + 2];
    N[k] = e * c - f * s; N[k + 1] = e * s + f * c; N[k + 2] = m.N[k + 2]; } return { P, N, V: m.V, M: m.M, I: m.I, c: [x, y, z], h: m.h, a }; }
  item(l, row, own, kind) { const h = l.h.map(v => max(.03, v)), M = new T.Matrix4().makeRotationZ(l.a || 0).setPosition(...l.c), V = 8 * h[0] * h[1] * h[2]; return { t: { k: kind, h, mass: min(70, max(3, V * 55)) }, m: M, m0: M.clone(), inv: M.clone().invert(), row, own, live: true, cell: null, c: l.c }; }
  // 動く物の形を、見えないまま先に組んでおく（壊した瞬間に止まらないように、近くに来たときに 1 区画ずつ）
  prep(z, now = false) { if (z.pre || z.on || !z.items.length) return z.pre; const L = z.items.map(i => this.placed(i)), w = new Moving(this.map, z.id, L); w.o.visible = false; if (!now) this.onPrep?.(w.o); return z.pre = { w, items: L.map((l, i) => this.item(l, i, w, 'inside')) }; }
  // 計算プログラムの下ごしらえ用の、1 つだけの形（show.js が試し描きして、すぐ捨てる）
  probe() { const z = this.Z.find(z => z.items.length); if (!z) return null; const w = new Moving(this.map, 'probe', [this.placed(z.items[0])]); w.o.visible = false; return w; }
  near(e, R = 45) { let b = null, bd = R; for (const z of this.Z) { if (z.pre || z.on || !z.items.length || z.dead) continue; const d = hypot(z.c[0] - e.x, z.c[1] - e.y) - (z.R || max(...z.h)); if (d < bd) { bd = d; b = z; } } return b; }
  open(z) {
    if (z.on) return z.on; const p = this.prep(z, true), on = z.on = { h: null, items: [], own: null }, C = this.map.col;
    if (z.st >= 0) { const m = this.mesh(z.st), n = new Float32Array(m.N.length); for (let i = 0; i < n.length; i++) n[i] = m.N[i] / 126; on.h = this.cut.add({ pos: m.P, nor: n, uv: m.V, mat: m.M, idx: m.I }, { tag: 'room' }); }
    if (p) { z.pre = null; on.own = p.w; p.w.o.visible = true; on.items = p.items; for (const it of on.items) { const b = it.c[2] - it.t.h[2]; if (C.floor(it.c[0], it.c[1], b + .3, .7)) it.z0 = b; } }
    this.map.sky.sun.shadow.needsUpdate = true; return on;
  }
  close(z, keep = false) { const on = z.on; if (!on) return; if (!keep) on.own?.off(); if (on.h) this.cut.remove(on.h); z.on = null; return on; }
  reset() { for (const r of this.rides) for (const w of r.W) w.off(); this.rides = []; for (const z of this.Z) { this.close(z); z.dead = false; } }

  // ── 棟が崩れるとき: 室内の物を、すぐ下の床の板にのせる。床が落ちきるか砕けたら、板から離れて転がり、がれきの山の上で止まる
  ride(name, j, fall) {
    const Z = this.Z.filter(z => z.b === name); if (!Z.length) return; const S = j.P.filter(P => P.kind === 'slab' && P.S.length), r = { j, fall, W: [], L: [] };
    for (const z of Z) { const on = this.open(z), own = on.own; const G = [];
      // 動かない物は 2.4 m のます目に切り分け、1 つずつの塊として扱う
      if (z.st >= 0) { const m = this.mesh(z.st), K = new Map(); for (let t = 0; t < m.I.length; t += 3) { const a = m.I[t] * 3, b = m.I[t + 1] * 3, c = m.I[t + 2] * 3, k = [0, 1, 2].map(i => floor((m.P[a + i] + m.P[b + i] + m.P[c + i]) / (i > 1 ? 6 : 7.2))).join(); let q = K.get(k); if (!q) K.set(k, q = []); q.push(t); }
        for (const T_ of K.values()) { const ix = new Map(), I = []; for (const t of T_) for (let e = 0; e < 3; e++) { const i = m.I[t + e]; if (!ix.has(i)) ix.set(i, ix.size); I.push(ix.get(i)); } const n = ix.size, P = new Float32Array(n * 3), N = new Int8Array(n * 3), V = new Float32Array(n * 2), M = new Uint16Array(n), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
          for (const [i, k] of ix) { for (let e = 0; e < 3; e++) { const p = P[k * 3 + e] = m.P[i * 3 + e]; N[k * 3 + e] = m.N[i * 3 + e]; lo[e] = min(lo[e], p); hi[e] = max(hi[e], p); } V[k * 2] = m.V[i * 2]; V[k * 2 + 1] = m.V[i * 2 + 1]; M[k] = m.M[i]; }
          const c = lo.map((v, e) => (v + hi[e]) / 2), h = lo.map((v, e) => (hi[e] - v) / 2); if (hypot(...h) < .05) continue; G.push({ P, N, V, M, I, c, h, a: 0 }); } }
      const items = on.items.filter(i => i.live && !i.body); if (G.length) { const w = new Moving(this.map, z.id + '_s', G); r.W.push(w); G.forEach((g, i) => items.push(this.item(g, i, w, 'wall'))); } if (own) r.W.push(own); this.close(z, true);
      for (const it of items) { let b = null, bd = 1e9; const [x, y, zz] = it.m.elements.slice(12, 15), lo = zz - it.t.h[2]; for (const P of S) { const dz = lo - P.C[2]; if (dz < -.75) continue; const dx = x - P.C[0], dy = y - P.C[1], u = max(0, abs(dx * P.e1[0] + dy * P.e1[1]) - P.H[0]), v = max(0, abs(dx * P.e2[0] + dy * P.e2[1]) - P.H[1]), d = dz + 3 * (u + v); if (d < bd) { bd = d; b = P; } }
        const q = fr(it.row * .618 + x * .37), s = b && b.S[floor(q * b.S.length)]; r.L.push({ it, P: b, s, m0: it.m.clone(), q, st: b ? 0 : 1, v: [0, 0, 0], w: [(q - .5) * 3, (fr(q * 7) - .5) * 3, (fr(q * 13) - .5) * 2], p: new T.Vector3(x, y, zz), wait: q * .5, up: fr(q * 17.3) < (it.t.k === 'inside' ? .6 : .12), nx: q * .4 }); } }
    for (const z of Z) z.dead = true; this.rides.push(r); return r;
  }
  step(dt) {
    if (dt <= 0) return; for (const r of this.rides) { const { j, fall } = r, R = j.R; if (!R || !j.go) continue; for (const e of r.L) { const it = e.it;
      // 止まったあとも、下のがれきが動けば、いっしょに下がる
      if (e.st === 2) { if (e.up && j.w && (e.nx -= dt) < 0) { e.nx = .35; const g = fall.surf(j, e.p.x, e.p.y, e.p.z + 6) + e.hh * .8; if (g < e.p.z - .15 || g > e.p.z + .3 && (e.rs = (e.rs || 0) + 1) < 14) { /* 上に板がかぶさったら、土ぼこりのあるうちは出直す */ e.st = 1; e.g = undefined; e.v = [0, 0, 0]; e.w = [0, 0, 0]; e.n = 2; } } continue; }
      if (e.st === 0) { const P = e.P, o = e.s.row * 16; const dead = R[o] === 0 && R[o + 1] === 0 && R[o + 2] === 0; if (P.st === 1 && !P.mv && !P.b && !dead) continue;
        if (dead || P.tl !== undefined && (e.wait -= dt) < 0) { e.st = 1; const k = j.go.mode === 'quake' ? .3 : 1; e.v = [e.v[0] * .5 + (e.q - .5) * 4 * k, e.v[1] * .5 + (fr(e.q * 11) - .5) * 4 * k, max(-4, e.v[2] * .3) + 2 * k * fr(e.q * 5)]; it.m.decompose(_p, _q, _s); e.p.copy(_p); e.r = _q.clone(); continue; }
        _m.fromArray(R, o); it.m.multiplyMatrices(_m, e.m0); const a = it.m.elements; for (let i = 0; i < 3; i++) { const v = (a[12 + i] - e.p.getComponent(i)) / dt; e.v[i] = min(12, max(-14, v)); } e.p.set(a[12], a[13], a[14]); it.own.set(it); if (P.st >= 3) { if ((e.fix = (e.fix || 0) + 1) > 3) { e.st = e.up && j.w ? 1 : 2; if (e.st === 1) e.v = [0, 0, 0]; } } continue; }
      // 板から離れたあと
      if (!e.r) { it.m.decompose(_p, _q, _s); e.r = _q.clone(); e.p.copy(_p); } e.v[2] -= 9.81 * dt; e.p.x += e.v[0] * dt; e.p.y += e.v[1] * dt; e.p.z += e.v[2] * dt; const w = hypot(...e.w); if (w > .01) { _q2.setFromAxisAngle(_v.set(e.w[0] / w, e.w[1] / w, e.w[2] / w), w * dt); e.r.premultiply(_q2); }
      it.m.compose(e.p, e.r, _1); const a = it.m.elements, h = abs(a[2]) * it.t.h[0] + abs(a[6]) * it.t.h[1] + abs(a[10]) * it.t.h[2], far = e.up && j.w; if (e.g === undefined || (e.gt = (e.gt || 0) + 1) % 4 === 0) e.g = far ? fall.surf(j, e.p.x, e.p.y, max(e.p.z, fall.heap(j, e.p.x, e.p.y)) + 9) : fall.heap(j, e.p.x, e.p.y); e.hh = h; const g = e.g + h * .8;
      // 一部の家具は、土ぼこりの中を板のすき間から押し出されて、がれきの上に出る（全部を山の中に埋めると、何の棟だったかがわからない）
      if (far && e.p.z < g - .3) { e.p.z += 9 * dt; e.v = [e.v[0] * .9, e.v[1] * .9, 0]; it.m.setPosition(e.p); it.own.set(it); continue; } if (e.p.z < g) { if (e.n > 1 || e.v[2] > -1.5) { e.p.z = max(g, e.p.z - .05); e.st = 2; } else { e.n = (e.n || 0) + 1; e.p.z = g; e.v = [e.v[0] * .5, e.v[1] * .5, -e.v[2] * .22]; e.w = e.w.map(v => v * .6); } it.m.setPosition(e.p); } it.own.set(it); } }
  }
}
const fr = x => x - floor(x);
