// 壊れていない窓の奥にも、作り込んだ室内（inside.js）を見せる。近づくと区画を置き、その棟のガラスだけを透ける塗りに替える。離れたら片づける
import * as T from '../../lib/three.module.min.js';
import { uber, U } from '../uber.js';
const { abs, hypot, max, min } = Math, NZ = 12;
const V = { uVwN: { value: 0 }, uVwA: { value: Array.from({ length: NZ }, () => new T.Vector4()) }, uVwB: { value: Array.from({ length: NZ }, () => new T.Vector4()) } };      // A = まん中 xy・向き cos sin、B = 半分の大きさ xy（円なら y が負）・下と上の高さ

// 窓の塗り: 奥が置いてある区画なら、計算の部屋を描かず、映り込みとうすい色だけを重ねる
const view = m0 => {
  const m = uber({ ...(m0.userData.o || { glass: true }) }), f = m.onBeforeCompile, k = m.customProgramCacheKey; m.transparent = true; m.depthWrite = true; m.blending = T.CustomBlending; m.blendSrc = T.OneFactor; m.blendDst = T.OneMinusSrcAlphaFactor;
  const put = (s, a, b) => { if (!s.includes(a)) console.error('窓の塗り: 差し替える所が無い', a); return s.replace(a, b); };
  m.onBeforeCompile = s => { f(s); Object.assign(s.uniforms, V); let q = s.fragmentShader;
    q = put(q, 'float gV0;', `float gV0; uniform float uVwN; uniform vec4 uVwA[${NZ}], uVwB[${NZ}]; float gVw=0., gVt=0., gVf=0.;
float viewIn(vec3 p){ for(int i=0;i<${NZ};i++){ if(float(i)>=uVwN) break; vec4 A=uVwA[i], B=uVwB[i]; if(p.z<B.z||p.z>B.w) continue; vec2 d=p.xy-A.xy; vec2 q=vec2(d.x*A.z+d.y*A.w,-d.x*A.w+d.y*A.z); if(B.y<0.?length(q)<B.x:(abs(q.x)<B.x&&abs(q.y)<B.y)) return 1.; } return 0.; }`);
    q = put(q, 'gE+=inn*.88*(1.-b.w);', 'gVw=viewIn(wp-n*.6); gVt=b.w; gE+=inn*.88*(1.-b.w)*(1.-gVw);');
    q = put(q, 'F_=.11+.89*c_;', 'F_=(.11+.89*c_)*mix(1.,mix(.4,1.,smoothstep(2.,12.,length(vViewPosition))),gVw);');      // 近づくほど空の映り込みを弱める（窓の前に立つと、自分の影で中がよく見えるのと同じ）
    q = put(q, 'totalEmissiveRadiance*=1.-F_;', 'totalEmissiveRadiance*=1.-F_; gVf=F_;');
    q = put(q, '#include <opaque_fragment>', 'diffuseColor.a=1.-gVw*(1.-gVf)*.86*(1.-gVt);\n#include <opaque_fragment>'); s.fragmentShader = q; };
  m.customProgramCacheKey = () => k() + 'view'; return m;
};

export class Peek {
  constructor(show) { this.show = show; this.R = show.rooms; this.I = show.rooms.inside; this.map = show.map; this.on = []; this.k = 0; this.max = show.low ? 3 : 5; this.I.low = !!show.low; this.done = new Map(); this.busy = false; this.names = this.I.names;
    this.map.inRoom = p => this.I.Z.find(z => !z.dead && !z.blind && this.dist(z, p) <= 0); }      // その点をふくむ室内の区画（ground.js と game.js が、床の置かれる前に使う）
  dist(z, e) { const dx = e.x - z.c[0], dy = e.y - z.c[1], u = abs(dx * z.cs[0] + dy * z.cs[1]), v = abs(-dx * z.cs[1] + dy * z.cs[0]), dz = max(0, z.z[0] - e.z, e.z - z.z[1]); return hypot(z.R ? max(0, hypot(u, v) - z.R) : hypot(max(0, u - z.h[0]), max(0, v - z.h[1])), dz * 1.5); }
  // 窓のある向き（まん中から外へ、ガラスに当たるまで見る）
  faces(z) {
    if (z.gl) return z.gl; const L = [], n = z.R ? 8 : 4, h = z.R ? [z.R, z.R] : z.h; for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a), d = [z.cs[0] * c - z.cs[1] * s, z.cs[1] * c + z.cs[0] * s], t = [-d[1], d[0]], D = abs(c) * h[0] + abs(s) * h[1], W = abs(s) * h[0] + abs(c) * h[1]; let g = null;
      for (const f of z.R ? [0] : [0, .45, -.45, .8, -.8]) for (const q of [1.5, 2.6, .8]) { if (g) break; const o = [z.c[0] + t[0] * W * f, z.c[1] + t[1] * W * f, z.z[0] + .5 + q], r = this.R.far(o, [d[0], d[1], 0], D + 3); if (r.glass) g = [o[0] + d[0] * r.t, o[1] + d[1] * r.t, o[2]]; } if (g) L.push({ p: g, n: [d[0], d[1], 0] }); }
    return z.gl = L; }
  // その棟のガラスを、透ける塗りに替える（計算プログラムは、替える前に裏で作っておく）
  async glass(name) {
    const L = (this.map.mesh[name + '_glass'] || []).filter(o => o.userData.c?.how === 'glass'); for (const o of L) { const m0 = o.material; let m = this.done.get(m0); if (!m) { this.done.set(m0, m = view(m0)); const t = new T.Mesh(o.geometry, m); t.matrixAutoUpdate = false; t.matrix.copy(o.matrix); t.matrixWorld.copy(o.matrixWorld); t.receiveShadow = true; await this.show.prep(t); await this.show.touch([t]); } o.material = m; } }
  async open(z) {
    this.busy = true; try { if (!this.I.ok(z) && !await this.I.fetch(z.b)) { z.blind = true; return; } const F = this.faces(z); if (!F.length) F.push({ p: [z.c[0], z.c[1], z.z[0] + 1.8], n: [z.cs[0], z.cs[1], 0], dark: 1 });      /* 窓の無い部屋は、天井の灯りだけ */  this.I.prep(z); await this.glass(z.b); if (z.dead || z.on) return; const e = this.show.eye(), near = [...F].sort((a, b) => hypot(a.p[0] - e[0], a.p[1] - e[1]) - hypot(b.p[0] - e[0], b.p[1] - e[1])).slice(0, 2);
      for (const { p, n, dark } of near) { const b = [-n[0], -n[1], 0], t = [-n[1], n[0], 0], w = p[0] * n[0] + p[1] * n[1], fr = { t, b, w, n: [n[0], n[1]], X: (u, v) => [t[0] * u + b[0] * (v - w), t[1] * u + b[1] * (v - w)] }; this.R.real(z, fr, p[0] * t[0] + p[1] * t[1], p, 3, !dark); }
      this.on.push(z); this.R.light(); this.sync(); } finally { this.busy = false; } }
  close(z) { const R = this.R; R.done.delete('inside:' + z.id); R.zone = R.zone.filter(q => q.real !== z); R.soft = R.soft.filter(q => q.real !== z); this.I.close(z); this.on = this.on.filter(q => q !== z); R.light(); this.sync(); }
  sync() { const L = this.I.Z.filter(z => z.on && !z.dead).slice(0, NZ); V.uVwN.value = L.length; L.forEach((z, i) => { V.uVwA.value[i].set(z.c[0], z.c[1], z.cs[0], z.cs[1]); V.uVwB.value[i].set((z.R || z.h[0]) + .4, z.R ? -1 : z.h[1] + .4, z.z[0] - .1, z.z[1] + .1); }); }
  // 作り込んだ区画の無い棟（中高・病院・店など）の中へ入ったとき: 目のまわりの外壁の内側に、計算の部屋を作る。離れたら片づける（壊したあとは、もとに戻すまで残す）
  plain(e) {
    const R = this.R, s = this.show; if (this.made && !s.any && hypot(this.made[0] - e.x, this.made[1] - e.y) > 45) { this.made = null; this.seen = null; R.vacate([-1e5, -1e5, 1e5, 1e5]); R.gone = null; this.on = []; for (const z of this.I.Z) z.dead = false; return true; }
    const pr = R.part(e.x, e.y, e.z); if (!pr?.fl || this.names.has(pr.name) || !R.roofed(e.x, e.y, e.z, 40)) return false; let k = 0; while (k + 1 < pr.fl.length && pr.fl[k + 1] <= e.z - .2) k++; const S = this.seen ||= new Set(), z = pr.fl[k] + 1.5;
    for (const q of [2.5, 7]) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + (pr.a || 0) * Math.PI / 180, d = [Math.cos(a), Math.sin(a), 0], o = q < 3 ? [e.x, e.y] : [e.x + d[1] * q, e.y - d[0] * q], id = pr.name + k + '|' + Math.round(o[0] / 5) + '|' + Math.round(o[1] / 5) + '|' + i; if (S.has(id)) continue; S.add(id); const h = R.far([o[0], o[1], z], d, 26); if (!h.hit || h.room) continue;
      R.ensure({ p: [o[0] + d[0] * h.t, o[1] + d[1] * h.t, z], n: d, r: 6 }); this.made = [e.x, e.y]; return true; }
    return false; }
  step() {
    if (++this.k % 8 || this.busy) return; const e = U.uEye.value, s = this.show; this.on = this.on.filter(z => z.on); this.sync(); try { if (this.plain(e)) return; } catch (x) { s.oops('室内', x); this.plain = () => false; }
    // 目が棟の中にあるとき（飛行モードや、壊れた棟の中）は、その棟の区画を、いる所から順に多めに開く
    const at = this.I.Z.find(z => !z.dead && this.dist(z, e) <= 0)?.b || null; s.map.room = !!at; const M = this.max + (at ? (s.low ? 2 : 4) : 0) + (s.any ? 3 : 0), D = z => this.dist(z, e) + (at && z.b !== at ? 14 : 0);
    if (!s.any) for (const z of this.on) if (this.dist(z, e) > 34) { this.close(z); return; }      // 何か壊したあとは、もとに戻すまで片づけない
    const n = this.next(D, this.on.length < M ? 22 : 9); if (!n) return; if (this.on.length < M) { this.open(n).catch(x => s.oops('室内', x)); return; } if (s.any) return;
    const f = this.on.map(z => [D(z), z]).sort((a, b) => b[0] - a[0])[0]; if (D(n) < f[0] - (D(n) <= 0 ? .5 : 6)) { this.close(f[1]); this.open(n).catch(x => s.oops('室内', x)); } }
  next(D, R) { let b = null, bd = R; for (const z of this.I.Z) { if (z.on || z.dead || z.blind || this.R.gone?.some(q => z.c[0] > q[0] && z.c[0] < q[2] && z.c[1] > q[1] && z.c[1] < q[3])) continue; const d = D(z); if (d < bd) { bd = d; b = z; } } return b; }
}
