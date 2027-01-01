// 壊れていない窓の奥にも、作り込んだ室内（inside.js）を見せる。近づくと区画を置き、その棟のガラスだけを透ける塗りに替える。離れたら片づける
import * as T from '../../lib/three.module.min.js';
import { uber, U } from '../uber.js';
import { Far } from './far.js';
const { abs, hypot, max, min } = Math, NZ = 40;
const table = () => ({ uPon: { value: 0 }, uVwN: { value: 0 }, uVwA: { value: Array.from({ length: NZ }, () => new T.Vector4()) }, uVwB: { value: Array.from({ length: NZ }, () => new T.Vector4()) } });      // A = まん中 xy・向き cos sin、B = 半分の大きさ xy（円なら y が負）・下と上の高さ

// 遠くの窓に貼る室内の画像（data/fx/win_*。作るのは tools/inside_far.py）: 色 uPa, 空の光・灯り・奥行き uPb, 面ごとの置き場所 uPf。奥行きに合わせてずらすので、見る角度で中が動いて見える
const W = { uPics: { value: null }, uPs: { value: new T.Vector4(1, 1, 16, 16.67) }, uKd: Far.KD };      // 画像は 1 枚（上に色、下に半分の大きさで明るさと奥行き）。塗りで使える画像は 16 枚までなので、ガラスでは使わない掲示物の枠 uPics に入れる
const PIC = `uniform vec4 uPs; uniform vec3 uKd, uAmbI; uniform float uPon; varying vec2 vPw; flat varying vec4 vPr;
vec3 picB(vec2 q, vec2 gx, vec2 gy){ return textureGrad(uPics,vec2(q.x*.5/uPs.x,(uPs.y+clamp(q.y*.5,1.,uPs.y*.5-1.))/(uPs.y*1.5)),gx*.5,gy*.5).rgb; }
vec3 picRoom(vec3 r, float lamp, out float thru){ vec2 S=1./vec2(uPs.x,uPs.y*1.5), lo=vPr.xy+.5, hi=vPr.xy+vPr.zw-.5, k=clamp(r.xy/r.z,-3.,3.)*uPs.w, p=vPw, q=p, gx=dFdx(p)*S, gy=dFdy(p)*S; float d=0., e=0.;
 for(int i=1;i<=NMARCH;i++){ float f=float(i)/float(NMARCH); e=uPs.z*f*sqrt(f); q=clamp(p+k*e,lo,hi); if(picB(q,gx,gy).b*uPs.z<=e) break; d=e; } for(int i=0;i<4;i++){ float m=(d+e)*.5; q=clamp(p+k*m,lo,hi); if(picB(q,gx,gy).b*uPs.z<=m) e=m; else d=m; } q=clamp(p+k*e,lo,hi); vec3 a=textureGrad(uPics,q*S,gx,gy).rgb, b=picB(q,gx,gy); a*=a; float day=b.r*b.r*(b.b<.012?2.5/(1.+.5*e):1.), /* 床・天井・横の壁の色は 3 m 奥で測ってある。奥ほど暗く */ g=smoothstep(.985,1.,b.g); thru=smoothstep(.983,.996,b.b); /* 奥行きの上限 = 棟の向こうまで抜ける窓 */ day*=uKd.x/(1.+4.*day); float n=fract(sin(dot(floor(q/60.),vec2(12.9,78.2)))*43758.5)<.45?1.:.12;
 return a*(uAmbI*.3183*day+vec3(1.,.95,.86)*(1.-g)*b.g*b.g*mix(uKd.y,uKd.z*n,lamp))+g*vec3(1.,.90,.74)*mix(3.46,4.06*n,lamp); }`;

// 窓の塗り: 奥が置いてある区画なら、計算の部屋を描かず、映り込みとうすい色だけを重ねる
let LOW = false;
export const view = (m0, V, low = LOW) => {
  const m = uber({ ...(m0.userData.o || { glass: true }) }), f = m.onBeforeCompile, k = m.customProgramCacheKey; m.transparent = true; m.depthWrite = true; m.blending = T.CustomBlending; m.blendSrc = T.OneFactor; m.blendDst = T.OneMinusSrcAlphaFactor;
  const put = (s, a, b) => { if (!s.includes(a)) console.error('窓の塗り: 差し替える所が無い', a); return s.replace(a, b); };
  m.onBeforeCompile = s => { f(s); Object.assign(s.uniforms, V, W); s.uniforms.uAmbU = U.uAmbU; s.uniforms.uAmbI = U.uAmbI; let q = s.fragmentShader; s.vertexShader = put(put(s.vertexShader, '#include <common>', '#include <common>\nattribute vec2 aPw; attribute vec4 aPr; varying vec2 vPw; flat varying vec4 vPr;'), '#include <begin_vertex>', '#include <begin_vertex>\n vPw=aPw; vPr=aPr;');
    q = put(q, 'float gV0;', `float gV0; uniform float uVwN; uniform vec4 uVwA[${NZ}], uVwB[${NZ}]; float gVw=0., gVt=0., gVf=0.;
float viewIn(vec3 p){ for(int i=0;i<${NZ};i++){ if(float(i)>=uVwN) break; vec4 A=uVwA[i], B=uVwB[i]; if(p.z<B.z||p.z>B.w) continue; vec2 d=p.xy-A.xy; vec2 q=vec2(d.x*A.z+d.y*A.w,-d.x*A.w+d.y*A.z); if(B.y<0.?length(q)<B.x:(abs(q.x)<B.x&&abs(q.y)<B.y)) return 1.; } return 0.; }`);
    q = put(q, 'void main() {', PIC.replaceAll('NMARCH', low ? '8' : '14') + '\nvoid main() {');
    q = put(q, 'gE+=inn*.88*(1.-b.w);', 'gVw=viewIn(wp-n*.6); gVt=b.w*mix(1.,.3,uLamp); if(uPon>.5&&vPr.z>.5&&gVw<.5) { float th_; inn=picRoom(r,uLamp,th_); gVw=th_; } gE+=inn*.88*(1.-gVt)*(1.-gVw);');
    q = put(q, 'F_=.11+.89*c_;', 'F_=(.11+.89*c_)*mix(1.,mix(.4,1.,smoothstep(2.,12.,length(vViewPosition))),gVw);');      // 近づくほど空の映り込みを弱める（窓の前に立つと、自分の影で中がよく見えるのと同じ）
    q = put(q, 'totalEmissiveRadiance*=1.-F_;', 'totalEmissiveRadiance*=1.-F_; gVf=F_;');
    q = put(q, '#include <opaque_fragment>', 'diffuseColor.a=1.-gVw*(1.-gVf)*.86*(1.-gVt);\n#include <opaque_fragment>'); s.fragmentShader = q; };
  m.customProgramCacheKey = () => k() + 'view'; return m;
};

export class Peek {
  constructor(show) { this.show = show; LOW = !!show.low; this.R = show.rooms; this.I = show.rooms.inside; this.map = show.map; this.on = []; this.k = 0; this.max = show.low ? 3 : 5; this.R0 = show.low ? 32 : 45; /* この距離まで来た区画から、細かい室内を置く（m） */ this.I.low = !!show.low; this.done = new Map(); this.V = {}; this.busy = false; this.win = undefined; fetch(new URL('../../data/fx/win.json', import.meta.url)).then(r => r.ok ? r.json() : null).catch(() => null).then(j => { this.win = j; }); Far.load(this).then(f => { this.far = f; }).then(() => this.pics()).catch(x => show.oops('窓の画像', x)); this.names = this.I.names;
    this.map.inRoom = p => this.I.Z.find(z => !z.dead && !z.blind && this.dist(z, p) <= 0); }      // その点をふくむ室内の区画（ground.js と game.js が、床の置かれる前に使う）
  dist(z, e) { const dx = e.x - z.c[0], dy = e.y - z.c[1], u = abs(dx * z.cs[0] + dy * z.cs[1]), v = abs(-dx * z.cs[1] + dy * z.cs[0]), dz = max(0, z.z[0] - e.z, e.z - z.z[1]); return hypot(z.R ? max(0, hypot(u, v) - z.R) : hypot(max(0, u - z.h[0]), max(0, v - z.h[1])), dz * 1.5); }
  // 窓のある向き（区画ごとの窓の表 win.json。表が無ければ、まん中から外へガラスに当たるまで見る）
  faces(z) {
    if (z.gl) return z.gl; const W = this.win?.[z.b]?.[z.n]; if (W) return z.gl = W.map(w => { const h = hypot(w[3], w[4]) || 1; return { p: [w[0], w[1], w[2]], n: [w[3] / h, w[4] / h, 0], a: w[5] }; })      /* 長さを 1 に戻す: 表の丸めで 1 からずれると、斜めに建つ棟では窓の面が 1 m 以上ずれる */; if (z.st < 0 && !z.items.length && this.win === undefined) return []; const L = [], n = z.R ? 8 : 4, h = z.R ? [z.R, z.R] : z.h; for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a), d = [z.cs[0] * c - z.cs[1] * s, z.cs[1] * c + z.cs[0] * s], t = [-d[1], d[0]], D = abs(c) * h[0] + abs(s) * h[1], W = abs(s) * h[0] + abs(c) * h[1]; let g = null;
      for (const f of z.R ? [0] : [0, .45, -.45, .8, -.8]) for (const q of [1.5, 2.6, .8]) { if (g) break; const o = [z.c[0] + t[0] * W * f, z.c[1] + t[1] * W * f, z.z[0] + .5 + q], r = this.R.far(o, [d[0], d[1], 0], D + 3); if (r.glass) g = [o[0] + d[0] * r.t, o[1] + d[1] * r.t, o[2]]; } if (g) L.push({ p: g, n: [d[0], d[1], 0] }); }
    return z.gl = L; }
  // 目のほうを向いた窓の広さ（裏側の部屋や、小さな窓だけの部屋より、見えている大きな窓の部屋を先に開くため）→ 距離に足す分。窓を探すのは 1 回に 3 区画まで、残りは次の回に
  front(z, e) { if (!z.gl) { if (this.look <= 0) return 0; this.look--; } let a = 0; for (const f of this.faces(z)) if (!f.dark && (e.x - f.p[0]) * f.n[0] + (e.y - f.p[1]) * f.n[1] > 0) a += f.a ?? 9; return a <= 0 ? 14 : a < 4 ? 6 : 0; }
  // 遠くの窓の画像を読み、どの窓がどの画像かを、ガラスの頂点に書く
  async pics() {
    const u = f => new URL('../../data/fx/' + f, import.meta.url), J = await fetch(u('win_f.json')).then(r => r.ok ? r.json() : null).catch(() => null); if (!J) return; const low = this.show.low, bm = async f => createImageBitmap(await fetch(u(f)).then(r => r.blob()), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), k = low ? .5 : 1, cv = document.createElement('canvas'), x = (cv.width = J.w * k, cv.height = J.h * 1.5 * k, cv.getContext('2d', { alpha: false }));
    { const [A, B] = await Promise.all([bm('win.webp'), bm('win_d.webp')]); x.imageSmoothingQuality = 'medium'; x.drawImage(A, 0, 0, J.w * k, J.h * k); x.drawImage(B, 0, J.h * k, J.w * k / 2, J.h * k / 2); A.close(); B.close(); }
    const t = new T.Texture(cv); t.flipY = false; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = low ? 1 : 4; t.needsUpdate = true; t.onUpdate = () => { cv.width = cv.height = 1; t.onUpdate = null; }; W.uPics.value = t; W.uPs.value.set(J.w, J.h, J.dm, 1 / .06);  const p = new T.Vector3(), n = new T.Vector3();
    const e_ = this.show.eye(), dB = b => min(...this.I.Z.filter(z => z.b === b).map(z => hypot(z.c[0] - e_[0], z.c[1] - e_[1])));      /* 近い棟から */
    for (const b of Object.keys(J.f).sort((a, b) => dB(a) - dB(b))) { const F = J.f[b]; for (const o of (this.map.mesh[b + '_glass'] || [])) { if (o.userData.c?.how !== 'glass') continue; o.updateMatrixWorld(); const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, a = new Float32Array(P.count * 2), c = new Float32Array(P.count * 4), M = new T.Matrix3().getNormalMatrix(o.matrixWorld);
          for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(N, i).applyMatrix3(M).normalize(); if (abs(n.z) > .6) continue; for (let k = 0; k < F.length; k++) { const f = F[k]; if (n.x * f[0] + n.y * f[1] < .99 || abs(p.x * f[0] + p.y * f[1] - f[2]) > .2) continue; const u = -p.x * f[1] + p.y * f[0]; if (u < f[3] - .05 || u > f[5] + .05 || p.z < f[4] - .05 || p.z > f[6] + .05) continue; a[i * 2] = f[7] + (u - f[3]) / (f[5] - f[3]) * f[9]; a[i * 2 + 1] = f[8] + (p.z - f[4]) / (f[6] - f[4]) * f[10]; c.set(f.slice(7), i * 4); break; } }
          // 絵の範囲の端をまたぐガラスには貼らない: 三角形の頂点で行き先が違うと、間の絵が崩れて黒い三角になる
          const X = g.index, nt = (X ? X.count : P.count) / 3, vi = k => X ? X.getX(k) : k, z4 = i => { c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = c[i * 4 + 3] = 0; a[i * 2] = a[i * 2 + 1] = 0; };
          for (let r = 0, hit = 1; r < 4 && hit; r++) { hit = 0; for (let t = 0; t < nt; t++) { const q = [vi(t * 3), vi(t * 3 + 1), vi(t * 3 + 2)], same = i => c[i * 4 + 2] === c[q[0] * 4 + 2] && c[i * 4] === c[q[0] * 4] && c[i * 4 + 1] === c[q[0] * 4 + 1]; if (same(q[1]) && same(q[2])) continue; q.forEach(z4); hit = 1; } }
          g.setAttribute('aPw', new T.BufferAttribute(a, 2)); g.setAttribute('aPr', new T.BufferAttribute(c, 4)); } (this.V[b] ||= table()).uPon.value = 1; await this.glass(b); }
    this.pic = true; }
  // その棟のガラスを、透ける塗りに替える（計算プログラムは、替える前に裏で作っておく）
  async glass(name) {
    const L = (this.map.mesh[name + '_glass'] || []).filter(o => o.userData.c?.how === 'glass'); for (const o of L) { const m0 = o.material; if (m0.userData.view) continue; const k = m0.uuid + name; let m = this.done.get(k); if (!m) { this.done.set(k, m = view(m0, this.V[name] ||= table())); m.userData.view = 1; const t = new T.Mesh(o.geometry, m); t.matrixAutoUpdate = false; t.matrix.copy(o.matrix); t.matrixWorld.copy(o.matrixWorld); t.receiveShadow = true; await this.show.both(t); await this.show.touch([t]); } o.material = m; } }
  async open(z) {
    this.busy = true; try { if (!this.I.ok(z) && !await this.I.fetch(z.b)) { z.blind = true; return; } const F = this.faces(z); if (!F.length) F.push(this.dark(z));      /* 窓の無い部屋は、天井の灯りだけ */  this.I.prep(z); await this.glass(z.b); if (z.dead || z.on) return; this.put(z, F); } finally { this.busy = false; } }
  put(z, F) { const e = this.show.eye(), near = [...F].sort((a, b) => hypot(a.p[0] - e[0], a.p[1] - e[1]) - hypot(b.p[0] - e[0], b.p[1] - e[1])).slice(0, 2);
      for (const { p, n, dark } of near) { const b = [-n[0], -n[1], 0], t = [-n[1], n[0], 0], w = p[0] * n[0] + p[1] * n[1], fr = { t, b, w, n: [n[0], n[1]], X: (u, v) => [t[0] * u + b[0] * (v - w), t[1] * u + b[1] * (v - w)] }; this.R.real(z, fr, p[0] * t[0] + p[1] * t[1], p, 3, !dark); }
      this.on.push(z); this.R.light(); this.sync(); }
  // 演出の下ごしらえで 1 度片づけられた区画を、次に描く前に置き直す
  back(L) { this.on = []; for (const z of L) if (!z.on && !z.dead) { const F = this.faces(z); this.put(z, F.length ? F : [this.dark(z)]); } }
  dark(z) { return { p: [z.c[0], z.c[1], z.z[0] + 1.8], n: [z.cs[0], z.cs[1], 0], dark: 1 }; }
  close(z) { const R = this.R; R.done.delete('inside:' + z.id); R.zone = R.zone.filter(q => q.real !== z); R.soft = R.soft.filter(q => q.real !== z); this.I.close(z); this.on = this.on.filter(q => q !== z); R.light(); this.sync(); }
  // 棟ごとに、窓の奥に見せる区画の箱の表。軽い室内（far.js）を置いた棟は、近くなくても全部の区画
  sync() { for (const b in this.V) { const V = this.V[b], all = this.far?.has(b); if (this.pic) V.uPon.value = this.I.Z.some(z => z.b === b && z.dead) ? 0 : 1; const L = this.I.Z.filter(z => z.b === b && !z.dead && (z.on || all)).slice(0, NZ); V.uVwN.value = L.length; L.forEach((z, i) => { V.uVwA.value[i].set(z.c[0], z.c[1], z.cs[0], z.cs[1]); V.uVwB.value[i].set((z.R || z.h[0]) + .4, z.R ? -1 : z.h[1] + .4, z.z[0] - .1, z.z[1] + .1); }); } }
  // 作り込んだ区画の無い棟（中高・病院・店など）の中へ入ったとき: 目のまわりの外壁の内側に、計算の部屋を作る。離れたら片づける（壊したあとは、もとに戻すまで残す）
  plain(e) {
    const R = this.R, s = this.show; if (this.made && !s.any && hypot(this.made[0] - e.x, this.made[1] - e.y) > 45) { this.made = null; this.seen = null; R.vacate([-1e5, -1e5, 1e5, 1e5]); R.gone = null; this.on = []; for (const z of this.I.Z) z.dead = false; return true; }
    const pr = R.part(e.x, e.y, e.z); if (!pr?.fl || this.names.has(pr.name) || !R.roofed(e.x, e.y, e.z, 40)) return false; let k = 0; while (k + 1 < pr.fl.length && pr.fl[k + 1] <= e.z - .2) k++; const S = this.seen ||= new Set(), z = pr.fl[k] + 1.5;
    for (const q of [2.5, 7]) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + (pr.a || 0) * Math.PI / 180, d = [Math.cos(a), Math.sin(a), 0], o = q < 3 ? [e.x, e.y] : [e.x + d[1] * q, e.y - d[0] * q], id = pr.name + k + '|' + Math.round(o[0] / 5) + '|' + Math.round(o[1] / 5) + '|' + i; if (S.has(id)) continue; S.add(id); const h = R.far([o[0], o[1], z], d, 26); if (!h.hit || h.room) continue;
      R.ensure({ p: [o[0] + d[0] * h.t, o[1] + d[1] * h.t, z], n: d, r: 6 }); this.made = [e.x, e.y]; return true; }
    return false; }
  step() {
    this.far?.step(U.uEye.value); const now = performance.now(); if (this.busy || ++this.k % 8 && now - (this.at || 0) < 130) return; this.at = now; /* コマの少ない端末でも、0.13 秒に 1 回は見る */ const e = U.uEye.value, s = this.show; this.on = this.on.filter(z => z.on); this.sync(); if (this.R.zone.length + this.R.soft.length > 12 && !(this.le && this.le.distanceTo(e) < 2.5)) { this.le = e.clone(); this.R.light(); }      /* 灯りは 12 の範囲まで: 歩いたら選び直す */ try { if (!this.early && this.plain(e)) return; } catch (x) { s.oops('室内', x); this.plain = () => false; }
    // 目が棟の中にあるとき（飛行モードや、壊れた棟の中）は、その棟の区画を、いる所から順に多めに開く
    const at = this.I.Z.find(z => !z.dead && this.dist(z, e) <= 0)?.b || null; s.map.room = !!at; const M = this.max + (at ? (s.low ? 2 : 4) : 0) + (s.any ? 3 : 0), D = z => { const d = this.dist(z, e); return d + (at && z.b !== at ? 14 : 0) + (!at && d < this.R0 ? this.front(z, e) : 0); }; this.look = 3;
    if (!s.any) for (const z of this.on) if (this.dist(z, e) > this.R0 + 14) { this.close(z); return; }      // 何か壊したあとは、もとに戻すまで片づけない
    const n = this.next(D, this.on.length < M ? this.R0 : 16); if (!n) return; if (this.on.length < M) { this.open(n).catch(x => s.oops('室内', x)); return; } if (s.any) return;
    const f = this.on.map(z => [D(z), z]).sort((a, b) => b[0] - a[0])[0]; if (D(n) < f[0] - (D(n) <= 0 ? .5 : 6)) { this.close(f[1]); this.open(n).catch(x => s.oops('室内', x)); } }
  next(D, R) { let b = null, bd = R; for (const z of this.I.Z) { if (z.on || z.dead || z.blind || this.R.gone?.some(q => z.c[0] > q[0] && z.c[0] < q[2] && z.c[1] > q[1] && z.c[1] < q[3])) continue; const d = D(z); if (d < bd) { bd = d; b = z; } } return b; }
}
