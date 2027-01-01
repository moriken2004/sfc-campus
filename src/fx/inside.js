// 棟の中の本物の室内（大教室の座席、食堂の厨房、書架、売店、体育館の床の線など）。映画用の棟から取り出した形（data/fx/inside.*、作るのは tools/web_inside.py）を、壁を壊す直前に置く
//   動かない物（壁・天井・段の床・黒板）は cut.add で足すので、あとから割れる。動く物（いす・机・棚）は区画ごとに 1 回の描画にまとめ、1 つずつの置き方を行列の表（uPc と同じ形）で動かす
//   const I = await Inside.load(map, cut);  const z = I.find(x, y, z);  I.open(z) → { h 動かない形, items };  I.close(z);  棟が崩れるときは I.ride(名前, j) と I.step(dt, 山の高さ)
import * as T from '../../lib/three.module.min.js';
import { U, uber, pieceDepth } from '../uber.js';
const url = f => new URL('../../data/fx/' + f, import.meta.url);
const { cos, sin, PI, abs, min, max, hypot, floor } = Math, _m = new T.Matrix4(), _p = new T.Vector3(), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _s = new T.Vector3(), _1 = new T.Vector3(1, 1, 1), _v = new T.Vector3();

// 行列の表で動く、ひとまとまりの形。L = [{ P 位置, N, V, M, I（もとの置き場所の座標）, c まん中, h 半分の大きさ, rz }]
let SHADE = null;
class Moving {
  constructor(map, name, L) {
    this.map = map; this.n = L.length; let nv = 0, ni = 0; for (const l of L) { nv += l.P.length / 3; ni += l.I.length; }
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), V = new Float32Array(nv * 2), M = new Uint16Array(nv * 2), A = new Float32Array(nv), I = new Uint32Array(ni); let v = 0, i = 0;
    L.forEach((l, k) => { const n = l.P.length / 3; P.set(l.P, v * 3); V.set(l.V, v * 2); for (let a = 0; a < n; a++) { M[(v + a) * 2] = l.M[a]; A[v + a] = k; for (let b = 0; b < 3; b++) N[(v + a) * 4 + b] = l.N[a * 3 + b]; }
      for (let a = 0; a < l.I.length; a++) I[i + a] = l.I[a] + v; v += n; i += l.I.length; });
    const g = new T.BufferGeometry(); for (const [k, a, n, w] of [['position', P, 3], ['normal', N, 4, true], ['aMat', M, 2], ['aU', V, 2], ['aL', new Uint16Array(nv * 2), 2, true], ['aP', A, 1]]) g.setAttribute(k, new T.BufferAttribute(a, n, !!w));
    g.setIndex(new T.BufferAttribute(I, 1)); g.boundingSphere = new T.Sphere(new T.Vector3(...L[0].c), 90); const R = this.R = new Float32Array(this.n * 16); for (let k = 0; k < this.n; k++) R[k * 16] = R[k * 16 + 5] = R[k * 16 + 10] = R[k * 16 + 15] = 1;
    const t = this.tex = new T.DataTexture(R, 4, this.n, T.RGBAFormat, T.FloatType); t.needsUpdate = true; const tab = { value: t }, m = uber({ uv: new T.Vector3(0, 0, 1), piece: true, goods: true }), f = m.onBeforeCompile;
    m.onBeforeCompile = s => { f(s); s.uniforms.uPc = tab; }; const dm = pieceDepth(), d = dm.onBeforeCompile; dm.onBeforeCompile = s => { d(s); s.uniforms.uPc = tab; };
    const o = this.o = new T.Mesh(g, m); o.customDepthMaterial = dm; o.name = 'fx_inside_' + name; o.renderOrder = 1; o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; map.root.parent.add(o);
  }
  // 床に置いた物の足もとの、やわらかい影（1 区画で 1 回の描画）。物が動いたら、その物の影だけ消す
  shade(L) { if (!L.length) return; const n = L.length, P = new Float32Array(n * 12), Q = new Float32Array(n * 8), H = new Float32Array(n * 8), I = new Uint32Array(n * 6); this.sr = new Map(); L.forEach(({ it, z }, k) => { const [x, y] = it.c, h = it.t.h, m = .17, c = it.m0.elements[0], s = it.m0.elements[1]; this.sr.set(it.row, k);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], j) => { const u = a * (h[0] + m), v = b * (h[1] + m), i = k * 4 + j; P.set([x + u * c - v * s, y + u * s + v * c, z + .008], i * 3); Q.set([u, v], i * 2); H.set([h[0], h[1]], i * 2); }); I.set([0, 1, 2, 0, 2, 3].map(q => q + k * 4), k * 6); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('aQ', new T.BufferAttribute(Q, 2)); g.setAttribute('aH', new T.BufferAttribute(H, 2)); g.setIndex(new T.BufferAttribute(I, 1)); g.boundingSphere = this.o.geometry.boundingSphere;
    const o = this.sh = new T.Mesh(g, SHADE ||= new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, blending: T.CustomBlending, blendSrc: T.ZeroFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      vertexShader: 'attribute vec2 aQ, aH; varying vec2 vQ, vH; void main(){ vQ=aQ; vH=aH; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vQ, vH; void main(){ vec2 d=abs(vQ)-vH+.05; float s=length(max(d,0.))+min(max(d.x,d.y),0.); gl_FragColor=vec4(0.,0.,0.,.46*smoothstep(.17,-.16,s)*clamp(min(vH.x,vH.y)*5.,.3,1.)); }' }));
    o.name = 'fx_shade'; o.renderOrder = 3; o.matrixAutoUpdate = false; this.o.add(o); }
  set(it) { const k = this.sr?.get(it.row); if (k !== undefined) { this.sr.delete(it.row); this.sh.geometry.attributes.position.array.fill(0, k * 12, k * 12 + 12); this.sh.geometry.attributes.position.needsUpdate = true; } _m.multiplyMatrices(it.m, it.inv); this.R.set(_m.elements, it.row * 16); this.tex.needsUpdate = true; }
  off() { const o = this.o; this.sh?.geometry.dispose(); o.parent?.remove(o); o.geometry.dispose(); o.material.dispose(); o.customDepthMaterial.dispose(); this.tex.dispose(); }
}

export class Inside {
  // 棚に並ぶ品物の絵（tools/goods_tex.py）。軽い画質では半分の大きさにする
  static async goods() { try { const r = await fetch(new URL('../../data/goods.webp', import.meta.url)); if (!r.ok) return; const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(U.uHard.value ? { resizeWidth: 512, resizeHeight: 1024, resizeQuality: 'high' } : {}) }), t = new T.Texture(b); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.needsUpdate = true; t.onUpdate = () => b.close?.(); U.uGoods.value = t; U.uGdOn.value = b.width / 1024; } catch (e) { console.warn('品物の絵を読めない: ' + e.message); } }
  static async load(map, cut) { Inside.goods(); const J = await fetch(url('inside.json')).then(r => r.ok ? r.json() : null); if (!J) return null; const I = new Inside(map, cut, J); if (I.Z.some(z => z.b === 'lounge')) await I.fetch('lounge'); return I; }
  constructor(map, cut, J) {
    this.map = map; this.cut = cut; this.J = J; this.B = {}; this.rides = []; this.gen = 0; this.low = false; this.Z = J.zones; this.names = new Set(J.zones.map(z => z.b)); this.vo = J.zones.flatMap(z => z.void || []).map(v => [v[0], v[1], v[2], v[3], cos((v[4] || 0) * PI / 180), sin((v[4] || 0) * PI / 180), v[5], v[6]]); for (const z of J.zones) { const a = (z.a || 0) * PI / 180; z.cs = [cos(a), sin(a)]; z.id = z.b + '.' + z.n; z.st = -1; z.items = []; }
    // 材質の表に、室内だけで使う材質の行を足す
    const K = Object.keys(J.tab).filter(k => !cut.mi.has(k)), t0 = U.uTab.value.image.data, n = map.J.mats.length, A = new Float32Array((n + K.length) * 16); A.set(t0.subarray(0, n * 16)); K.forEach((k, i) => { A.set(J.tab[k], (n + i) * 16); cut.mi.set(k, n + i); });
    if (K.length) { map.J.mats.push(...K); const t = new T.DataTexture(A, 4, n + K.length, T.RGBAFormat, T.FloatType); t.needsUpdate = true; U.uTab.value = t; }
    // 吹き抜けの窓: 遠くの窓に描く計算の部屋を、天井の高い 1 つの空間にする
    this.VO = J.zones.flatMap(z => z.void || []); this.voids({ x: 0, y: 0 });
  }
  // 1 棟ぶんの形を読む（近づいたとき・壊すときに 1 度だけ）→ 読めたら true
  fetch(b) { const r = this.B[b] ||= {}; return r.p ||= (async () => { try { const [J, d] = await Promise.all([fetch(url(`in/${b}.json`)).then(r => r.ok ? r.json() : null), fetch(url(`in/${b}.bin.gz`)).then(r => r.ok ? r.arrayBuffer() : null)]); if (!J || !d) return false;
      const h = new Uint8Array(d, 0, 2); r.raw = h[0] === 31 && h[1] === 139 ? await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : d; r.mesh = J.mesh; r.mats = J.mats.map(k => this.cut.mat(k));
      for (const q of J.zones) { const z = this.Z.find(z => z.b === b && z.n === q.n); if (z) { z.st = q.st; z.items = q.items; } } r.ok = true; return true; } catch (e) { console.warn('室内を読めない: ' + b + ' ' + e.message); return false; } })(); }
  ok(z) { return !!this.B[z.b]?.ok; }
  gap(z, e) { const dx = e.x - z.c[0], dy = e.y - z.c[1], u = abs(dx * z.cs[0] + dy * z.cs[1]), v = abs(-dx * z.cs[1] + dy * z.cs[0]); return z.R ? max(0, hypot(u, v) - z.R) : hypot(max(0, u - z.h[0]), max(0, v - z.h[1])); }
  // 点をふくむ区画。m = ふちの余裕
  // 遠くの窓の絵に渡す吹き抜けは 16 個まで。目に近い順に選び、8 m 動くごとに選び直す
  voids(e) { if (this.vat && hypot(e.x - this.vat[0], e.y - this.vat[1]) < 8) return; this.vat = [e.x, e.y]; const d = v => max(0, hypot(v[0] - e.x, v[1] - e.y) - hypot(v[2], v[3])), V = [...this.VO].sort((a, b) => d(a) - d(b)).slice(0, U.uVoA.value.length); V.forEach((v, i) => { const a = (v[4] || 0) * PI / 180; U.uVoA.value[i].set(v[0], v[1], cos(a), sin(a)); U.uVoB.value[i].set(v[2], v[3], v[5], v[6]); }); U.uVoN.value = V.length; }
  // 吹き抜けの中か（下から .6 m、上から .5 m は、床と天井の分）
  hole(x, y, z) { return this.vo.some(v => { const a = x - v[0], b = y - v[1]; return z > v[6] + .6 && z < v[7] - .5 && abs(a * v[4] + b * v[5]) < v[2] && abs(-a * v[5] + b * v[4]) < v[3]; }); }
  find(x, y, z, m = 0) { for (const q of this.Z) { if (z < q.z[0] || z > q.z[1]) continue; const dx = x - q.c[0], dy = y - q.c[1], u = dx * q.cs[0] + dy * q.cs[1], v = -dx * q.cs[1] + dy * q.cs[0];
    if (q.R ? hypot(u, v) < q.R + m : abs(u) < q.h[0] + m && abs(v) < q.h[1] + m) return q; } return null; }
  mesh(b, i) { const B_ = this.B[b], m = B_.mesh[i]; if (m.P) return m; let o = m.o; const al = n => { const p = o; o += n; o += -o & 3; return p; }, B = B_.raw, p = new Uint16Array(B, al(m.v * 6), m.v * 3), u = new Int16Array(B, al(m.v * 4), m.v * 2), k = new Uint16Array(B, al(m.v * 2), m.v);
    m.I = m.w ? new Uint32Array(B, al(m.t * 12), m.t * 3) : new Uint16Array(B, al(m.t * 6), m.t * 3); m.N = new Int8Array(B, al(m.v * 3), m.v * 3); m.P = new Float32Array(m.v * 3); m.V = new Float32Array(m.v * 2); m.M = new Uint16Array(m.v); m.h = [0, 0, 0];
    for (let i = 0; i < m.v; i++) { for (let j = 0; j < 3; j++) { const v = m.P[i * 3 + j] = p[i * 3 + j] * m.sc[j] + m.lo[j]; m.h[j] = max(m.h[j], abs(v)); } m.V[i * 2] = u[i * 2] / 500; m.V[i * 2 + 1] = u[i * 2 + 1] / 500; m.M[i] = B_.mats[k[i]]; } return m; }
  // 置き方を当てた形（もとの場所の座標）
  placed(b, [i, x, y, z, a]) { const m = this.mesh(b, i), c = cos(a), s = sin(a), P = new Float32Array(m.P.length), N = new Int8Array(m.N.length); for (let k = 0; k < P.length; k += 3) { const p = m.P[k], q = m.P[k + 1], e = m.N[k], f = m.N[k + 1]; P[k] = x + p * c - q * s; P[k + 1] = y + p * s + q * c; P[k + 2] = z + m.P[k + 2];
    N[k] = e * c - f * s; N[k + 1] = e * s + f * c; N[k + 2] = m.N[k + 2]; } return { P, N, V: m.V, M: m.M, I: m.I, c: [x, y, z], h: m.h, a }; }
  item(l, row, own, kind) { const h = l.h.map(v => max(.03, v)), M = new T.Matrix4().makeRotationZ(l.a || 0).setPosition(...l.c), V = 8 * h[0] * h[1] * h[2]; return { t: { k: kind, h, mass: min(70, max(3, V * 55)) }, m: M, m0: M.clone(), inv: M.clone().invert(), row, own, live: true, cell: null, c: l.c }; }
  // 動く物の形を、見えないまま先に組んでおく（壊した瞬間に止まらないように、近くに来たときに 1 区画ずつ）
  prep(z, now = false) { if (z.pre || z.on || !z.items.length) return z.pre; const L = z.items.map(i => this.placed(z.b, i)), w = new Moving(this.map, z.id, L); w.o.visible = false; if (!now) this.onPrep?.(w.o); return z.pre = { w, items: L.map((l, i) => this.item(l, i, w, 'inside')) }; }
  // 計算プログラムの下ごしらえ用の、1 つだけの形（show.js が試し描きして、すぐ捨てる）
  probe() { const z = this.Z.find(z => z.items.length); if (!z) return null; const w = new Moving(this.map, 'probe', [this.placed(z.b, z.items[0])]); w.o.visible = false; return w; }
  // 近くの棟を読み、近くの区画を先に組む。組んだまま使わない物は、遠い順に片づける
  near(e) { if (this.still) return null; this.voids(e);
    let b = null, bd = this.low ? 100 : 160; for (const z of this.Z) { if (this.B[z.b]?.p) continue; const d = this.gap(z, e); if (d < bd) { bd = d; b = z.b; } } if (b) { this.fetch(b); return null; }
    const L = [], R = this.low ? 36 : 50, M = this.low ? 2 : 5; let q = null; for (const z of this.Z) { if (z.on || z.dead || !this.ok(z) || !z.items.length) continue; const d = this.gap(z, e) + max(0, z.z[0] - e.z, e.z - z.z[1]) * 1.5; if (z.pre) L.push([d, z]); else if (d < R && (!q || d < q[0])) q = [d, z]; }
    L.sort((a, b) => b[0] - a[0]); if (L.length && (L[0][0] > R + 25 || L.length >= M && q && L[0][0] > q[0] + 6)) { const z = L[0][1]; z.pre.w.off(); z.pre = null; L.shift(); } return q && L.length < M ? q[1] : null; }
  open(z, lite = false) {      // lite = 崩れる棟の家具だけがほしいとき（動かない形と、足もとの影は作らない）
    if (z.on) return z.on; const p = this.prep(z, true), on = z.on = { h: null, items: [], own: null }, C = this.map.col;
    if (z.st >= 0 && !lite) { const m = this.mesh(z.b, z.st), n = new Float32Array(m.N.length); for (let i = 0; i < n.length; i++) n[i] = m.N[i] / 126; on.h = this.cut.add({ pos: m.P, nor: n, uv: m.V, mat: m.M, idx: m.I }, { tag: 'room' }); }
    if (p) { z.pre = null; on.own = p.w; p.w.o.visible = true; on.items = p.items; if (lite) return on; const S = []; for (const it of on.items) { const b = it.c[2] - it.t.h[2], f = C.floor(it.c[0], it.c[1], b + .3, .7); if (f) { it.z0 = b; if (abs(f.z - b) < .07 && it.t.h[2] > .1) S.push({ it, z: f.z }); } } p.w.shade(S); }
    this.map.sky.sun.shadow.needsUpdate = true; return on;
  }
  close(z, keep = false) { const on = z.on; if (!on) return; if (!keep) on.own?.off(); if (on.h) this.cut.remove(on.h); z.on = null; return on; }
  reset() { this.gen++; for (const r of this.rides) for (const w of r.W) w.off(); this.rides = []; for (const z of this.Z) { this.close(z); z.dead = false; } }

  // ── 棟が崩れるとき: 室内の物を、すぐ下の床の板にのせる。床が落ちきるか砕けたら、板から離れて転がり、がれきの山の上で止まる
  ride(name, j, fall) {
    const E = U.uEye.value, A_ = this.Z.filter(z => z.b === name); const D = this.low ? 4 : 3, est = z => z.items.length + (z.R ? 3.1 * z.R * z.R : 4 * z.h[0] * z.h[1]) / D / D * 2.4; let bud = (this.low ? 800 : 3200) / (1 + this.rides.filter(r => r.j.w).length); const Z = A_.filter(z => this.ok(z)).sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0) || abs(a.z[0] - E.z) - abs(b.z[0] - E.z)).filter(z => z.on || (bud -= est(z)) > 0); /* 高い棟では、カメラに近い階から順に、室内の物の数の上限まで */ for (const z of A_) if (!Z.includes(z)) { z.dead = true; z.pre?.w.off(); z.pre = null; } if (!Z.length) return; const S = j.P.filter(P => P.kind === 'slab' && P.S.length).sort((a, b) => b.C[2] - a.C[2]), r = { j, fall, W: [], L: [], gen: null }; r.gen = this.load(r, Z, S); this.rides.push(r); return r;
  }
  // 1 区画ずつ、数コマに分けてのせる（崩れ始めの 1 コマに全部やると、画面が止まる。板が動き出すのは .9 秒より後なので、間に合う）
  *load(r, Z, S) {
    for (const z of Z) { if (z.dead) continue; const on = this.open(z, true), own = on.own; const G = [];
      // 動かない物は 3 m（軽い画質は 4 m）のます目に切り分け、1 つずつの塊として扱う
      if (z.st >= 0) { const m = yield* tiles(this.mesh(z.b, z.st), z.cs, this.low ? 4 : 3), K = m.K; let nk = 0;
        for (const T_ of K.values()) { if (++nk % 24 === 0) yield; const ix = new Map(), I = []; for (const t of T_) for (let e = 0; e < 3; e++) { const i = m.I[t + e]; if (!ix.has(i)) ix.set(i, ix.size); I.push(ix.get(i)); } const n = ix.size, P = new Float32Array(n * 3), N = new Int8Array(n * 3), V = new Float32Array(n * 2), M = new Uint16Array(n), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
          for (const [i, k] of ix) { for (let e = 0; e < 3; e++) { const p = P[k * 3 + e] = m.P[i * 3 + e]; N[k * 3 + e] = m.N[i * 3 + e]; lo[e] = min(lo[e], p); hi[e] = max(hi[e], p); } V[k * 2] = m.V[i * 2]; V[k * 2 + 1] = m.V[i * 2 + 1]; M[k] = m.M[i]; }
          const c = lo.map((v, e) => (v + hi[e]) / 2), h = lo.map((v, e) => (hi[e] - v) / 2); if (hypot(...h) < .05) continue; G.push({ P, N, V, M, I, c, h, a: 0 }); } }
      const items = on.items.filter(i => i.live && !i.body); if (G.length) { const w = new Moving(this.map, z.id + '_s', G); r.W.push(w); G.forEach((g, i) => items.push(this.item(g, i, w, 'wall'))); } if (own) r.W.push(own); this.close(z, true);
      for (const it of items) { let b = null, bd = 1e9, A = null, ad = 1e9; const [x, y, zz] = it.m.elements.slice(12, 15), lo = zz - it.t.h[2], hi = zz + it.t.h[2], out = P => { const dx = x - P.C[0], dy = y - P.C[1]; return max(0, abs(dx * P.e1[0] + dy * P.e1[1]) - P.H[0]) + max(0, abs(dx * P.e2[0] + dy * P.e2[1]) - P.H[1]); }; for (const P of S) { const dz = P.C[2] - hi; if (dz < -.5) break; const d = dz + 3 * out(P); if (d < ad) { ad = d; A = P; } }      // A = すぐ上の床の板。S は高い順 for (const P of S) { const dz = lo - P.C[2]; if (dz < -.75) continue; if (dz >= bd) break; const dx = x - P.C[0], dy = y - P.C[1], u = max(0, abs(dx * P.e1[0] + dy * P.e1[1]) - P.H[0]), v = max(0, abs(dx * P.e2[0] + dy * P.e2[1]) - P.H[1]), d = dz + 3 * (u + v); if (d < bd) { bd = d; b = P; } }
        const fix = it.t.k === 'wall', up_ = fix && A && ad < 1.3 && ad < bd; if (up_) b = A; /* 天井の板は、上の床といっしょに動く（下の床に付けると、宙に浮いたまま下がる） */ const q = fr(it.row * .618 + x * .37), s = b && b.S[floor(q * b.S.length)]; r.L.push({ it, P: b, s, m0: it.m.clone(), q, st: b ? 0 : fix && hi < r.j.parts[0].lv[0].z + .25 ? 2 : 0, /* 1 階の床の仕上げは動かさない */ A: b ? null : A, v: [0, 0, 0], w: [(q - .5) * 3, (fr(q * 7) - .5) * 3, (fr(q * 13) - .5) * 2], p: new T.Vector3(x, y, zz), wait: q * .5, up: fr(q * 17.3) < (it.t.k === 'inside' ? .6 : .12), nx: q * .4 }); } z.dead = true; yield; }
  }
  step(dt) {
    // 何棟も崩れて物が多いときは、2 コマか 3 コマに分けて順番に動かす（1 回に進む時間は、その分だけ長い）
    if (dt <= 0) return; let all = 0; for (const r of this.rides) { if (r.gen) { const t0 = performance.now(); do { if (r.gen.next().done) { r.gen = null; break; } } while (performance.now() - t0 < 5); } if (r.j.w) all += r.L.length; } const K = all > 2400 ? 3 : all > 900 ? 2 : 1, o0 = this.turn = ((this.turn || 0) + 1) % K; dt *= K;
    for (const r of this.rides) { const { j, fall } = r, R = j.R; if (!R || !j.go) continue; for (let n_ = o0; n_ < r.L.length; n_ += K) { const e = r.L[n_], it = e.it;
      // 止まったあとも、下のがれきが動けば、いっしょに下がる
      if (e.st === 2) { if (e.up && j.w && (e.nx -= dt) < 0) { e.nx = .35; const g = fall.surf(j, e.p.x, e.p.y, e.p.z + 6) + e.hh * .8; if (g < e.p.z - .15 || g > e.p.z + .3 && (e.rs = (e.rs || 0) + 1) < 14) { /* 上に板がかぶさったら、土ぼこりのあるうちは出直す */ e.st = 1; e.g = undefined; e.v = [0, 0, 0]; e.w = [0, 0, 0]; e.n = 2; } } continue; }
      if (e.st === 0 && !e.P) { const A = e.A; if (A ? A.st === 1 && !A.mv && !A.b : j.t < 1.2) continue; if ((e.wait -= dt) > 0) continue; e.st = 1; it.m.decompose(_p, _q, _s); e.p.copy(_p); e.r = _q.clone(); continue; }      // 下に板が無い（いちばん下の階の）物は、上の階が動き出すまで立っている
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
// 壁・床・天井の大きな三角形を、ます目の線で切る（切らないと、長さ 30 m の床や天井が 1 枚の板のまま回って、屋根を突き抜けて立つ）→ { P, N, V, M, I, K: ますごとの三角形 }
//   線は棟の向きにそろえ、間隔を少しずつずらす。大きな水平の面は、家具や壁とは別の塊にする
function* tiles(m, cs, D) {
  const P = [], N = [], V = [], M = [], I = [], K = new Map(), n0 = m.P.length / 3, [c, s] = cs, at = k => (k + (fr(Math.sin(k * 12.99) * 43758.5) - .5) * .36) * D, add = (k, t) => { let q = K.get(k); if (!q) K.set(k, q = []); q.push(t); }, n3 = m.I.length; let w = 0;
  const key = (x, y, z, f) => floor((x * c + y * s) / D) + ',' + floor((-x * s + y * c) / D) + ',' + (f ? 'f' + Math.round(z * 2) : floor(z / 2)), cut = (G, e, h, side) => { const o = [], n = G.length; for (let i = 0; i < n; i++) { const a = G[i], b = G[(i + 1) % n], p = (a[e] - h) * side, q = (b[e] - h) * side; if (p <= 0) o.push(a); if (p < 0 && q > 0 || p > 0 && q < 0) { const t = p / (p - q); o.push(a.map((v, j) => v + (b[j] - v) * t)); } } return o.length > 2 ? o : null; };
  for (let t = 0; t < n3; t += 3) { const q = [0, 1, 2].map(i => m.I[t + i] * 3), L = q.map(a => [m.P[a] * c + m.P[a + 1] * s, -m.P[a] * s + m.P[a + 1] * c, m.P[a + 2]]), lo = [0, 1, 2].map(i => min(L[0][i], L[1][i], L[2][i])), hi = [0, 1, 2].map(i => max(L[0][i], L[1][i], L[2][i])), f = hi[2] - lo[2] < .05, x = [0, 1, 2].map(i => (L[0][i] + L[1][i] + L[2][i]) / 3);
    if (hi[0] - lo[0] < D * 1.3 && hi[1] - lo[1] < D * 1.3 && hi[2] - lo[2] < 5) { add(key(x[0] * c - x[1] * s, x[0] * s + x[1] * c, x[2], false), t); continue; }
    let G = [L.map((p, i) => [...p, i === 0 ? 1 : 0, i === 1 ? 1 : 0])]; for (const e of [0, 1, 2]) { const a = e < 2 ? at : k => k * 3; for (let k = floor(lo[e] / (e < 2 ? D : 3)) - 1; ; k++) { const h = a(k); if (h <= lo[e] + .02) continue; if (h >= hi[e] - .02 || e > 1 && hi[2] - lo[2] < 5) break; const O = []; for (const g of G) { const u = cut(g, e, h, 1), v = cut(g, e, h, -1); u && O.push(u); v && O.push(v); } G = O; } }
    for (const g of G) { const b = n0 + P.length / 3; let x = 0, y = 0, z = 0; for (const p of g) { const k = [p[3], p[4], 1 - p[3] - p[4]], X = p[0] * c - p[1] * s, Y = p[0] * s + p[1] * c; P.push(X, Y, p[2]); x += X / g.length; y += Y / g.length; z += p[2] / g.length; for (let j = 0; j < 3; j++) N.push(Math.round(k[0] * m.N[q[0] + j] + k[1] * m.N[q[1] + j] + k[2] * m.N[q[2] + j])); for (let j = 0; j < 2; j++) V.push(k[0] * m.V[q[0] / 3 * 2 + j] + k[1] * m.V[q[1] / 3 * 2 + j] + k[2] * m.V[q[2] / 3 * 2 + j]); M.push(m.M[q[0] / 3]); }
      const k = key(x, y, z, f); for (let i = 1; i + 1 < g.length; i++) { add(k, n3 + I.length); I.push(b, b + i, b + i + 1); } } if (++w % 150 === 0) yield; }
  const join = (A, B) => { const o = new A.constructor(A.length + B.length); o.set(A); o.set(B, A.length); return o; }; return { P: join(m.P, P), N: join(m.N, N), V: join(m.V, V), M: join(m.M, M), I: (() => { const o = new Uint32Array(n3 + I.length); o.set(m.I); o.set(I, n3); return o; })(), K };
}
