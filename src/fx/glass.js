// 窓ガラス。棟のガラスの三角形から窓 1 枚ごとの形を取り出し、爆風が届いた順（音速 340 m/s）に割る。破片は式で動かして GPU で描く（剛体にしない）
//   const glass = new Glass(map, cut, phys);  glass.blast({ p, r, power, seed });  glass.hit({ p, n, r });  毎コマ glass.update(dt);  glass.reset()
// ふつうのガラス = 当たった点からの放射状と同心円の割れ目で、大きくとがった破片。強化ガラス（扉と、床から立つ低い窓）= 細かい粒。遠い窓は、ひびだけか、一部が割れ残る
import * as T from '../../lib/three.module.min.js';
import { U, uber, SHADOW } from '../uber.js';
import { rng } from './cutwork.js';

const V3 = p => Array.isArray(p) ? p : [p.x, p.y, p.z], { min, max, abs, floor, round, hypot, PI, sin, cos, exp } = Math, clamp = (x, a, b) => min(b, max(a, x)), FR = 12288, FW = 128, CR = 7168, REST = 1e9, SND = 340;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ── 割れ目。w × h の窓の、(cx, cy) に当たったときの多角形の並び（左回り）。lod = 1 は遠い窓（荒く分ける）
export function crack(w, h, cx, cy, q, lod = 0) {
  const nr = round((lod ? 7 : 12) + q() * 5), R = [0, (lod ? .15 : .05) * (.8 + .5 * q())], A = Array.from({ length: nr }, (_, i) => (i + (q() - .5) * .7) / nr * 2 * PI),
    far = hypot(max(cx, w - cx), max(cy, h - cy)) * 1.25 + .1, out = []; while (R[R.length - 1] < far) R.push(R[R.length - 1] * ((lod ? 2.1 : 1.55) + q() * .6)); const K = R.length - 1;
  const G = A.map((a, i) => { let d = 0;
    return R.map((r, k) => { d += (q() - .5) * .10; const e = a + (k > 1 ? d : 0), s = k ? r * (.82 + .36 * q()) : 0; return [cx + cos(e) * s, cy + sin(e) * s]; }); }), P = (i, k) => G[i % nr][k],
    put = L => { const c = clip(L, w, h); if (c.length >= 6 && area(c) > 2e-5) out.push(c); };
  for (let i = 0; i < nr; i++) for (let k = 0; k < K;) { let e = k + 1; if (k >= 2) while (e < K && q() < .40) e++; const a = [], b = [];
    for (let j = k; j <= e; j++) { a.push(...P(i, j)); if (j) b.unshift(...P(i + 1, j)); }
    if (k >= 3 && q() < .6) { const m = j => [(P(i, j)[0] + P(i + 1, j)[0]) / 2, (P(i, j)[1] + P(i + 1, j)[1]) / 2]; const c = m(k), d = m(e); put([...a, ...d, ...c]); put([...c, ...d, ...b]);
    } else put([...a, ...b]); k = e; }
  return out;
}
const area = P => { let s = 0; for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n; s += P[i] * P[j + 1] - P[j] * P[i + 1]; } return s / 2; };
function clip(P, w, h) { for (const [k, s, l] of [[0, 1, 0], [0, -1, -w], [1, 1, 0], [1, -1, -h]]) {
  const o = [], n = P.length; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, a = P[i + k] * s - l, b = P[j + k] * s - l; if (a >= 0) o.push(P[i], P[i + 1]);
  if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); o.push(P[i] + (P[j] - P[i]) * t, P[i + 1] + (P[j + 1] - P[i + 1]) * t); } } P = o; if (P.length < 6) return []; } return P; }

// ── 描き方。空と地面の色を映し、日が当たるときらっと光る。縁は青緑に光る
const COMMON = /* glsl */`uniform vec3 uSunD, uSunC, uAmbU, uAmbD; uniform vec4 uHaze; varying vec3 vP, vN; varying float vK, vS, vC; ${SHADOW}
vec3 envG(vec3 r){ vec3 sky=mix(uHaze.rgb,uAmbU*.36,clamp(r.z*1.7,0.,1.)); return mix(uAmbD*.30,sky,smoothstep(-.10,.06,r.z)); }
void out_(vec4 c){ float d=length(cameraPosition-vP); c.rgb=mix(uHaze.rgb*c.a,c.rgb,exp(-d*uHaze.w)); gl_FragColor=c;
#include <tonemapping_fragment>
#include <colorspace_fragment>
}
`, ROT = /* glsl */`mat3 rot(vec3 a, float t){
  float c=cos(t), s=sin(t), k=1.-c; return mat3(a.x*a.x*k+c,a.x*a.y*k+a.z*s,a.x*a.z*k-a.y*s, a.x*a.y*k-a.z*s,a.y*a.y*k+c,a.y*a.z*k+a.x*s, a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,a.z*a.z*k+c); }`;
const uni = o => { for (const k of ['uSh', 'uShM', 'uFsh', 'uFshM', 'uSmS', 'uSmM', 'uSmOn', 'uSunD', 'uSunC', 'uAmbU', 'uAmbD', 'uHaze']) o[k] = U[k]; return o; };
const GLINT = /* glsl */`vec3 V=normalize(cameraPosition-vP), N=normalize(vN); if(dot(N,V)<0.) N=-N; float c=max(dot(N,V),0.), sh=sunS(vP), F=.075+.925*pow(1.-c,5.); vec3 R=reflect(-V,N);
  float g=max(dot(R,uSunD),0.); vec3 sp=uSunC*sh*(pow(g,520.)*34.+pow(g,60.)*.55+pow(max(dot(-V,uSunD),0.),90.)*.25);`;

// 大きな破片: 形はもとの位置の頂点、動きは破片ごとの表（1 つ 4 点）
class Shards {
  constructor(map) {
    this.map = map; this.n = 0; this.nv = this.ni = 0; this.F = new Float32Array(FR * 16); this.tx = new T.DataTexture(this.F, FW * 4, FR / FW, T.RGBAFormat, T.FloatType);
      this.u = uni({ uT: { value: 0 }, uFr: { value: this.tx } });
    const m = new T.ShaderMaterial({ uniforms: this.u, side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, vertexShader: /* glsl */`
attribute vec4 aN, aD, aK; attribute float aF; uniform highp sampler2D uFr; uniform float uT; varying vec3 vP, vN; varying float vK, vS, vC; ${ROT}
void main(){ int k=int(aF+.5); ivec2 o=ivec2((k%${FW})*4,k/${FW}); vec4 A=texelFetch(uFr,o,0), B=texelFetch(uFr,o+ivec2(1,0),0), C=texelFetch(uFr,o+ivec2(2,0),0), D=texelFetch(uFr,o+ivec2(3,0),0);
 float a=uT-A.w, t=clamp(a,0.,B.w); vec3 c=A.xyz+vec3(B.xy*1.6*(1.-exp(-t/1.6)),B.z*t-4.905*t*t), p0=position-A.xyz; float ds=length(cameraPosition-c), th=aK.x<.5?0.:aK.x<1.5?clamp(ds*.0007,.006,
   .022):clamp(ds*.0005,.0022,.02); p0+=aD.xyz*th; vC=aK.x<.5?1.:aK.x<1.5?.006/th:pow(.0022/th,.6);
 mat3 M=rot(C.xyz,C.w*t); if(A.w<1e8){ vec3 n1=M*D.xyz; float s=n1.z<0.?-1.:1., e=smoothstep(.10,0.,B.w-t); vec3 x=cross(n1,vec3(0.,0.,s)); float l=length(x);
   if(e>0.&&l>1e-4) M=rot(x/l,asin(min(l,1.))*e)*M; } // 着地したら平らに寝る
 if(D.w>.5&&a>B.w) p0*=0.; // 落ちて砕ける破片は、そこで消えて細かい破片に入れかわる
 vP=c+M*p0; vN=M*aN.xyz; vK=aK.x; vS=fract(float(k)*.6180); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`, fragmentShader: COMMON + /* glsl */`void main(){ ${GLINT}
 if(vK>1.5){ out_(vec4((uAmbU*.42+uSunC*sh*.30)*.3183*vec3(.86,1.,.96),1.)*.72*vC); return; }
   if(vK>.5){ out_(vec4(((uAmbU*.42+uAmbD*.25)*vec3(.40,.90,.76)+uSunC*sh*vec3(.30,.56,.47)*(.25+vS))*.3183,1.)*.86*vC); return; }
 float a=F*.9+.055; out_(vec4(envG(R)*F*(.72+.62*vS)+sp+vec3(.55,.75,.70)*(uAmbU*.10)*.3183*.5,a)); }` });
    this.o = new T.Mesh(new T.BufferGeometry(), m); this.o.name = 'fx_shard'; this.o.frustumCulled = false; this.o.renderOrder = 6; this.o.visible = false; this.make(48000, 90000); map.root.parent.add(this.o);
  }
  make(nv, ni) { const old = this.P ? { ...this } : null, g = new T.BufferGeometry(); this.cv = nv; this.ci = ni; this.P = new Float32Array(nv * 3); this.N = new Int8Array(nv * 4);
    this.D = new Int8Array(nv * 4); this.K = new Uint8Array(nv * 4); this.A = new Float32Array(nv); this.I = new Uint32Array(ni);
    if (old) for (const k of ['P', 'N', 'D', 'K', 'A', 'I']) this[k].set(old[k]);
    for (const [k, a, s, n] of [['position', this.P, 3], ['aN', this.N, 4, true], ['aD', this.D, 4, true], ['aK', this.K, 4], ['aF', this.A, 1]]) {
    const b = new T.BufferAttribute(a, s, !!n); b.setUsage(T.DynamicDrawUsage); g.setAttribute(k, b); } g.setIndex(new T.BufferAttribute(this.I, 1));
    g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6); this.g?.dispose(); this.g = this.o.geometry = g; this.uv = this.ui = 0; }
  // 破片 1 つの動き。c = 重心, t0 = 始まり, v = 速さ, tl = 落ちるまで, a = 回る軸, om = 角速度, n = 窓の向き, end = 落ちて消える
  frag(c, t0, v, tl, a, om, n, end) { if (this.n >= FR) return -1; const i = this.n++; this.F.set([...c, t0, ...v, tl, ...a, om, ...n, end ? 1 : 0], i * 16); this.dt = true; return i; }
  // 消す。止まっている破片は、重心を動かしても形がその場に残るので、「落ち終わって消えた」ことにする
  hide(f) { if (f < 0) return; this.F.set([0, 0, -999, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1], f * 16); this.dt = true; }
  vert(p, n, d, k, f) { const i = this.nv++; this.P.set(p, i * 3); for (let j = 0; j < 3; j++) { this.N[i * 4 + j] = n[j] * 127; this.D[i * 4 + j] = d[j] * 127; } this.K[i * 4] = k; this.A[i] = f; return i; }
  // 多角形 L（窓の中の座標）を足す。X = 窓の座標 → 世界、kind 0 = 破片（面と縁）、2 = ひび（面と、面の上の細い線）
  poly(L, X, n, f, kind, nj = n) {
    if (f < 0) return; const m = L.length / 2;      // 破片の置き場（FR 個）がいっぱいなら、形も足さない
    if (this.nv + m * 5 > this.cv || this.ni + m * 9 > this.ci) { if (this.cv > 4e5) return; this.make(this.cv * 2, this.ci * 2); } const Q = [];
      for (let i = 0; i < m; i++) Q.push(X(L[i * 2], L[i * 2 + 1])); const b = this.nv, z = [0, 0, 0]; for (const p of Q) this.vert(p, nj, z, 0, f);
      for (let i = 1; i + 1 < m; i++) { this.I[this.ni++] = b; this.I[this.ni++] = b + i; this.I[this.ni++] = b + i + 1; }
    for (let i = 0; i < m; i++) { const j = (i + 1) % m, p = Q[i], r = Q[j]; let d = n;
      if (kind === 2) { if (L[i * 2] > L[j * 2] + 1e-6) continue; const e = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], l = hypot(...e) || 1; d = cross(n, e).map(v => v / l); } const e = d.map(v => -v),
      k = kind === 2 ? 2 : 1, a = this.vert(p, n, e, k, f); this.vert(r, n, e, k, f); this.vert(r, n, d, k, f); this.vert(p, n, d, k, f); this.I.set([a, a + 1, a + 2, a, a + 2, a + 3], this.ni); this.ni += 6; }
  }
  flush() { if (this.dt) { this.tx.needsUpdate = true; this.dt = false; } const g = this.g, a = this.uv, n = this.nv - a, b = this.ui, m = this.ni - b;
    if (n > 0) for (const k in g.attributes) { const q = g.attributes[k]; q.addUpdateRange(a * q.itemSize, n * q.itemSize); q.needsUpdate = true; }
    if (m > 0) { g.index.addUpdateRange(b, m); g.index.needsUpdate = true; } this.uv = this.nv; this.ui = this.ni; g.setDrawRange(0, this.ni); this.o.visible = this.ni > 0; }
  reset() { this.n = this.nv = this.ni = this.uv = this.ui = 0; this.g.setDrawRange(0, 0); this.o.visible = false; this.u.uT.value = 0; }
}

// 細かい破片と、強化ガラスの粒。1 つが 3 かけらの小さなまとまり
class Crumbs {
  constructor(map, u) {
    this.n = 0; const g = this.g = new T.InstancedBufferGeometry(), P = [], N = [], q = rng(5);
      for (let k = 0; k < 3; k++) { const o = [(q() - .5) * 2.4 * (k ? 1 : 0), (q() - .5) * 2.4 * (k ? 1 : 0), (q() - .5) * .6 * (k ? 1 : 0)], s = k ? .45 + q() * .4 : 1,
      V = [0, 1, 2].map(i => { const a = i * 2.094 + q() * 1.2; return [cos(a) * s * .6, sin(a) * s * .6]; }), h = .13, v = (i, z) => [o[0] + V[i][0], o[1] + V[i][1], o[2] + z * h],
      T_ = (a, b, c) => { const e = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), l = hypot(...e) || 1;
      for (const p of [a, b, c]) { P.push(...p); N.push(e[0] / l, e[1] / l, e[2] / l); } }; T_(v(0, 1), v(1, 1), v(2, 1)); T_(v(2, -1), v(1, -1), v(0, -1));
      for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; T_(v(i, -1), v(j, -1), v(j, 1)); T_(v(i, -1), v(j, 1), v(i, 1)); } }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(N), 3));
      for (const k of ['iA', 'iB', 'iC']) { const a = new T.InstancedBufferAttribute(new Float32Array(CR * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); this[k] = a; }
      g.instanceCount = 0; g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6);
    const m = new T.ShaderMaterial({ uniforms: uni({ uT: u.uT }), transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, side: T.DoubleSide, vertexShader: /* glsl */`
attribute vec4 iA, iB, iC; uniform float uT; varying vec3 vP, vN; varying float vK, vS, vC; ${ROT}
void main(){ float a=uT-iA.w, t=clamp(a,0.,iB.w); vec3 c=iA.xyz+vec3(iB.xy*.9*(1.-exp(-t/.9)),iB.z*t-4.905*t*t), ax=normalize(vec3(sin(iC.y*91.),cos(iC.y*57.),sin(iC.y*33.+1.)));
  float an=(14.+20.*fract(iC.y*7.))*t, b=a-iB.w;
 if(b>0.&&iC.w>0.){ float t1=2.*iC.w/9.81, s=min(b,t1); vec2 d=iB.xy*.35*exp(-iB.w/.9)+vec2(sin(iC.y*77.),cos(iC.y*41.))*iC.w*.5; c.xy+=d*s; c.z+=iC.w*s-4.905*s*s; an+=9.*s; a=b>t1?1e3:0.; }
   else a=b>0.?1e3:0.; // 1 回だけ小さくはねる
 mat3 M=a>1.?rot(vec3(0.,0.,1.),iC.y*50.):rot(ax,an); float ds=length(cameraPosition-c), s=max(iC.x,ds*.00055)*(uT<iA.w?0.:1.); vP=c+M*(position*s)+vec3(0.,0.,a>1.?s*.16:0.); vN=M*normal; vK=iC.z;
   vC=min(1.,pow(iC.x/s,1.4)); vS=fract(iC.y*13.7); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
   }`, fragmentShader: COMMON + /* glsl */`void main(){ ${GLINT} vec3 e=((uAmbU*.55+uAmbD*.3)*vec3(.74,.96,.90)+uSunC*sh*(.16+.5*pow(vS,6.)))*.3183; out_(vec4((e*.50+envG(R)*F)*vC+sp*.7*vC,(.46+F*.4)*vC)); }` });
    this.o = new T.Mesh(g, m); this.o.name = 'fx_crumb'; this.o.frustumCulled = false; this.o.renderOrder = 7; this.o.visible = false; map.root.parent.add(this.o);
  }
  // p から v で飛び、高さ zf に落ちる。s = 大きさ、kind 1 = 強化ガラスの粒
  add(p, v, t0, s, zf, q, kind = 0) { const i = this.n % CR; this.n++; const d = max(0, p[2] - zf), tl = (v[2] + Math.sqrt(max(0, v[2] * v[2] + 19.62 * d))) / 9.81;
    this.iA.array.set([p[0], p[1], p[2], t0], i * 4); this.iB.array.set([v[0], v[1], v[2], tl], i * 4); this.iC.array.set([s, q(), kind, tl > .15 ? .4 + q() * 1.1 : 0], i * 4); this.dt = true; return tl; }
  flush() { if (this.dt) { for (const a of [this.iA, this.iB, this.iC]) a.needsUpdate = true; this.dt = false; } this.g.instanceCount = min(this.n, CR); this.o.visible = this.n > 0; }
  reset() { this.n = 0; this.g.instanceCount = 0; this.o.visible = false; }
}

// 四角い面を足していく置き場（割れ残った隣の窓・割れたあとに見える部屋の中）。描き方は、もとの窓の材質を受けつぐ
class Quads {
  constructor(map, mat, name) { this.map = map; this.n = 0; this.o = new T.Mesh(new T.BufferGeometry(), mat); this.o.name = name; this.o.frustumCulled = false; this.make(64); map.root.add(this.o); }
  make(c) { const g = new T.BufferGeometry(), o = this.g; this.cap = c;
    for (const [k, A, s, n] of [['position', Float32Array, 3], ['normal', Int8Array, 4, true], ['aMat', Uint16Array, 2], ['aU', Float32Array, 2], ['aL', Uint16Array, 2, true]]) {
    const a = new A(c * 4 * s); if (o) a.set(o.attributes[k].array); g.setAttribute(k, new T.BufferAttribute(a, s, !!n)); } const I = new Uint32Array(c * 6); if (o) I.set(o.index.array);
    g.setIndex(new T.BufferAttribute(I, 1)); g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6); g.setDrawRange(0, this.n * 6); o?.dispose(); this.g = this.o.geometry = g; }
  add(C, n, mt, ro, L) { if (this.n >= this.cap) this.make(this.cap * 2); const i = this.n++, a = this.g.attributes;
    for (let k = 0; k < 4; k++) { const v = i * 4 + k; a.position.array.set(C[k], v * 3); for (let j = 0; j < 3; j++) a.normal.array[v * 4 + j] = round(n[j] * 127); a.aMat.array.set([mt, ro], v * 2);
    if (L) a.aL.array.set(L[k], v * 2); } const v = i * 4; this.g.index.array.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6); this.dirty = true; return i; }
  del(i) { this.g.index.array.fill(i * 4, i * 6, i * 6 + 6); this.dirty = true; }
  flush() { if (!this.dirty) return; this.dirty = false; for (const k in this.g.attributes) this.g.attributes[k].needsUpdate = true; this.g.index.needsUpdate = true; this.g.setDrawRange(0, this.n * 6); }
  off() { this.map.root.remove(this.o); this.g.dispose(); }
}

export class Glass {
  constructor(map, cut, phys) { this.map = map; this.cut = cut; this.phys = phys; cut.glass = this; this.t = 0; this.Q = []; this.f = {}; this.sheets = null; this.W = []; this.keep = new Map();
    this.hole = new Map(); this.zn = 0; this.near_ = 0; }
  on(k, f) { (this.f[k] ||= []).push(f); } emit(k, e) { for (const f of this.f[k] || []) f(e); } get rooms() { return this._r || this.cut.rooms; } set rooms(r) { this._r = r; }
  get moving() { return this.Q.length > 0 || this.t < (this.end || 0); }
  start() { if (this.shards) return; this.shards = new Shards(this.map); this.crumbs = new Crumbs(this.map, this.shards.u); }

  // ── 窓を取り出す
  entries() { return this.sheets ||= this.map.col.src.filter(s => /glass|clear/.test(s.o?.userData.c?.how || '') && s.k === undefined).map(s => { const F = this.map.col.F, b = [1e9, 1e9, -1e9, -1e9];
    for (let i = s.n0 * 9; i < (s.n0 + s.n) * 9; i += 3) { if (F[i] > 9e6) continue; b[0] = min(b[0], F[i]); b[1] = min(b[1], F[i + 1]); b[2] = max(b[2], F[i]); b[3] = max(b[3], F[i + 1]); }
    return { s, b, L: null }; }); }
  // 辺でつながり、同じ向きの三角形 = 1 枚の板
  parse(e) {
    const { s } = e, C = this.map.col, n = s.n, up = Int32Array.from({ length: n }, (_, i) => i), E = new Map(), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; },
      tri = t => { const i = s.n0 + t; return C.dead.get(i) || C.F.subarray(i * 9, i * 9 + 9); }, N = t => { const i = (s.n0 + t) * 3; return [C.N[i], C.N[i + 1], C.N[i + 2]]; };
    for (let t = 0; t < n; t++) { const p = tri(t), k = [0, 3, 6].map(i => `${round(p[i] * 100)},${round(p[i + 1] * 100)},${round(p[i + 2] * 100)}`), a = N(t);
      for (let i = 0; i < 3; i++) { const x = k[i], y = k[(i + 1) % 3], q = x < y ? x + '|' + y : y + '|' + x, o = E.get(q); if (o === undefined) E.set(q, t); else if (dot(N(o), a) > .995) up[find(t)] = find(o); } }
    const J = this.map.J, I = s.o.geometry.index.array, M = s.o.geometry.attributes.aMat.array, gl = new Set(J.mats.map((m, i) => /glass|clear|_poly/.test(m) ? i : -1)), thin = [];
      const G = new Map(); for (let t = 0; t < n; t++) { if (!gl.has(M[I[t * 3] * 2])) continue; const r = find(t); if (!G.has(r)) G.set(r, []); G.get(r).push(t); } e.L = [];
    // 曲がったガラスの壁は、つながっていても、平らな面ごとに分ける（いちばん大きい三角形の面から 4 cm までを 1 枚とする）
    const fl_ = []; for (let r of G.values()) while (r.length) {
      let s0 = r[0], m = 0; if (r.length > 2) for (const k of r) { const p = tri(k), A = hypot(...cross([p[3] - p[0], p[4] - p[1], p[5] - p[2]], [p[6] - p[0], p[7] - p[1], p[8] - p[2]]));
      if (A > m) { m = A; s0 = k; } } const a = N(s0), p0 = tri(s0), d = dot(a, p0), on = [s0], no = [];
      for (const k of r) { if (k === s0) continue; const p = tri(k);
      (abs(p[0] * a[0] + p[1] * a[1] + p[2] * a[2] - d) < .04 && abs(p[3] * a[0] + p[4] * a[1] + p[5] * a[2] - d) < .04 && abs(p[6] * a[0] + p[7] * a[1] + p[8] * a[2] - d) < .04 ? on : no).push(k); }
      fl_.push(on); r = no; }
    for (const ts of fl_) { const nn = N(ts[0]), l = hypot(nn[0], nn[1]), fl = l < .35, yz = hypot(nn[1], nn[2]), t = fl ? [yz, -nn[0] * nn[1] / yz, -nn[0] * nn[2] / yz] : [-nn[1] / l, nn[0] / l, 0],
      v = cross(nn, t); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9, A = 0;
      for (const k of ts) { const p = tri(k), q = []; for (let i = 0; i < 9; i += 3) { const a = p[i] * t[0] + p[i + 1] * t[1] + p[i + 2] * t[2], b = p[i] * v[0] + p[i + 1] * v[1] + p[i + 2] * v[2];
      q.push(a, b); u0 = min(u0, a); u1 = max(u1, a); v0 = min(v0, b); v1 = max(v1, b); } A += abs(area(q)); } const w = u1 - u0, h = v1 - v0; if (min(w, h) < .15) { thin.push(...ts); continue; }
      const p = tri(ts[0]), d = dot(nn, p), sh = { e, ts, n: nn, t, v, u0, v0, w, h, d, A, solid: A / (w * h) > .93, how: s.o.userData.c.how, tri }; sh.P = [this.pane(sh, 0, 0, w, h)];
      if (w > 2.6 || h > 3.3) sh.big = true; e.L.push(sh); sh.ex = []; }
    // 同じ所の、表と裏の 2 面は 1 枚と数える。薄い縁の面は、いちばん近い窓に付ける
    const L = e.L.sort((a, b) => b.A - a.A), K = [];
      for (const a of L) { const c = a.P[0].c,
      o = K.find(b => abs(dot(a.n, b.n)) > .98 && hypot(c[0] - b.P[0].c[0], c[1] - b.P[0].c[1], c[2] - b.P[0].c[2]) < .14 && abs(a.w - b.w) + abs(a.h - b.h) < .3); if (o) o.ex.push(...a.ts); else K.push(a); } e.L = K;
    for (const t of thin) { const p = tri(t), c = [0, 1, 2].map(k => (p[k] + p[k + 3] + p[k + 6]) / 3); let b = null, bd = .4;
      for (const a of K) { const m = a.P[0].c, f = [c[0] - m[0], c[1] - m[1], c[2] - m[2]], d = hypot(max(0, abs(dot(f, a.t)) - a.w / 2), max(0, abs(dot(f, a.v)) - a.h / 2), dot(f, a.n));
      if (d < bd) { bd = d; b = a; } } b?.ex.push(t); }
  }
  pane(sh, u, v, w, h) { const X = (a, b) => [0, 1, 2].map(i => sh.t[i] * (sh.u0 + u + a) + sh.v[i] * (sh.v0 + v + b) + sh.n[i] * sh.d); return { sh, w, h, X, c: X(w / 2, h / 2), st: 0, n: sh.n }; }
  // 大きな板は、手前と奥のすぐそばに沿わせた光線で、縦と横の枠を探して分ける
  divide(sh) {
    sh.big = false; const C = this.map.col, cuts = (w, h, D, O, len) => {
      const L = []; for (const s of [.37, .66]) for (const o of [.022, -.03]) {
      const p = O(s, o); let t = .06; for (let k = 0; k < 60 && t < len; k++) {
      const a = C.ray({ x: p[0] + D[0] * t, y: p[1] + D[1] * t, z: p[2] + D[2] * t }, { x: D[0] + 1e-9, y: D[1] + 1e-9, z: D[2] + 1e-9 }, len - t); if (!a) break; t += a.t + .004;
      const b = C.ray({ x: p[0] + D[0] * t, y: p[1] + D[1] * t, z: p[2] + D[2] * t }, { x: D[0] + 1e-9, y: D[1] + 1e-9, z: D[2] + 1e-9 }, .3); if (b) { L.push(t + b.t / 2); t += b.t + .02; } } }
      L.sort((a, b) => a - b); const R = [0]; for (const x of L) if (x - R[R.length - 1] > .22 && x < len - .15) R.push(x); R.push(len); const Q = [0];
      for (let i = 1; i < R.length; i++) { const d = R[i] - R[i - 1], n = max(1, Math.ceil(d / 3.1)); for (let k = 1; k <= n; k++) Q.push(R[i - 1] + d * k / n); } return Q; };
    const at = (u, v, o) => [0, 1, 2].map(i => sh.t[i] * (sh.u0 + u) + sh.v[i] * (sh.v0 + v) + sh.n[i] * (sh.d + o)), Us = cuts(0, 0, sh.t, (s, o) => at(0, s * sh.h, o), sh.w),
      Vs = cuts(0, 0, sh.v, (s, o) => at(s * sh.w, 0, o), sh.h), P = [],
      T2 = sh.solid ? null : sh.ts.map(t => { const p = sh.tri(t), q = [];
      for (let i = 0; i < 9; i += 3) q.push(dot([p[i], p[i + 1], p[i + 2]], sh.t) - sh.u0, dot([p[i], p[i + 1], p[i + 2]], sh.v) - sh.v0); return q; }),
      ins = (x, y) => !T2 || T2.some(q => { let s = 0; for (let i = 0; i < 6; i += 2) { const j = (i + 2) % 6; s += Math.sign((q[j] - q[i]) * (y - q[i + 1]) - (q[j + 1] - q[i + 1]) * (x - q[i])); }
      return abs(s) === 3; });
    for (let i = 1; i < Us.length; i++) for (let j = 1; j < Vs.length; j++) { const w = Us[i] - Us[i - 1], h = Vs[j] - Vs[j - 1];
      if (min(w, h) > .1 && ins(Us[i - 1] + w / 2, Vs[j - 1] + h / 2)) P.push(this.pane(sh, Us[i - 1], Vs[j - 1], w, h)); } if (P.length > 1) { sh.P = P; sh.multi = true; }
  }
  near(p, R) { const L = []; for (const e of this.entries()) { const b = e.b, dx = max(b[0] - p[0], 0, p[0] - b[2]), dy = max(b[1] - p[1], 0, p[1] - b[3]); if (hypot(dx, dy) > R) continue;
    if (!e.L) this.parse(e); for (const sh of e.L) { const c = sh.P[0].c, r = hypot(sh.w, sh.h) / 2; if (!sh.multi && hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) - r > R) continue;
    if (sh.big) this.divide(sh); for (const w of sh.P) { const d = hypot(w.c[0] - p[0], w.c[1] - p[1], w.c[2] - p[2]); if (d < R + min(w.w, w.h) / 2) L.push([d, w]); } } } return L; }

  // ── 割る
  // r = ふつうの窓が割れる距離の目安。それより近いほど細かく、遠いほど、割れ残り → ひびだけ → 無事
  blast({ p, r = 24, power = 1, seed = 1 }) {
    this.start(); this.fl = null; p = V3(p); const q = rng(seed * 977 + 13), L = this.near(p, r * 2.1); let k0 = 0, k1 = 0, k2 = 0, k3 = 0; for (const [d, w] of L) {
      if (w.st > 1) continue; const f = [p[0] - w.c[0], p[1] - w.c[1], p[2] - w.c[2]], dl = max(.4, d), face = dot(f, w.n) / dl,
        s = Math.pow(power, .7) * Math.pow(r / dl, 1.7) * (face > .15 ? 1 : face > -.35 ? .75 : .3) * (.62 + .8 * q());
        let k = s > 2 ? 3 : s > 1 ? 2 : s > .42 ? (q() < .7 ? 1 : 2) : s > .2 && q() < .22 ? 1 : 0; if (!k || (k === 1 && w.st)) { k3++; continue; } if (k === 1 && w.sh.how === 'clear' && w.sh.multi) k = 2;
      const dir = f.map(v => -v / dl), sp = clamp(1.4 + 9 * Math.pow(clamp(s / 3, 0, 1.6), .8), 1.4, 13) * (.8 + .4 * q());
        this.Q.push({ t: this.t + d / SND + (k < 3 ? q() * .05 : 0), w, k, dir, sp, seed: (seed * 7919 + this.Q.length * 104729) | 0, imp: [.5 + (q() - .5) * .5, .5 + (q() - .5) * .55],
        near: d < r * .5 }); if (k === 1) k0++; else if (k === 2) k1++; else k2++; }
    this.Q.sort((a, b) => a.t - b.t); return { ひび: k0, 割れ残り: k1, 粉々: k2, 無事: k3 };
  }
  // 物が当たった窓だけを割る
  hit({ p, n, r = .6, v = 6, seed = 1 }) {
    this.start(); p = V3(p); let m = 0; for (const [, w] of this.near(p, r + .3)) { if (w.st > 1) continue; const O = w.X(0, 0), f = [p[0] - O[0], p[1] - O[1], p[2] - O[2]], a = dot(f, w.sh.t) / w.w,
    b = dot(f, w.sh.v) / w.h, da = max(0, -a, a - 1) * w.w, db = max(0, -b, b - 1) * w.h; if (hypot(da, db) > r || abs(dot(f, w.n)) > r + .4) continue;
    const dir = n ? V3(n).map(x => -x) : w.n.map(x => -x);
    this.Q.push({ t: this.t + m * .02, w, k: hypot(da, db) < .02 ? 3 : 2, dir, sp: v, seed: (seed * 31 + m * 977 + round(p[0] * 9)) | 0, imp: [clamp(a, .04, .96), clamp(b, .04, .96)], near: true });
    m++; } this.Q.sort((a, b) => a.t - b.t); return m; }
  // 棟の窓をぜんぶ割る（崩壊が呼ぶ）。at(窓の中心) = 割れるまでの秒。枠に破片を残さず、奥の部屋の絵も出さない（崩壊が、本物の床と壁を作っている）
  burst(name, at, seed = 1, some = false) { this.start(); if (!some) (this.bare ||= new Set()).add(name); const q = rng(seed * 71 + 5); for (const e of this.entries()) if (e.s.o.name.startsWith(name + '_')) {
    if (!e.L) this.parse(e); for (const sh of e.L) {
    if (sh.big) this.divide(sh); for (const w of sh.P) { if (some && at(w.c) === null) continue; if (w.hq !== undefined) { w.H.del(w.hq); w.hq = undefined; w.H.flush(); }
      if (w.st > 1) { if (w.rm) this.Q.push({ t: this.t + at(w.c), w, k: 0, seed: (seed * 41 + this.Q.length * 7907) | 0 }); continue; }
    this.Q.push({ t: this.t + at(w.c), w, k: 3, all: true, dir: [w.n[0] * .5 + (q() - .5) * .8, w.n[1] * .5 + (q() - .5) * .8, -.2], sp: 2 + 2.5 * q(), seed: (seed * 53 + this.Q.length * 7907) | 0,
    imp: [q() * .8 + .1, q() * .8 + .1], near: false }); } } } this.Q.sort((a, b) => a.t - b.t); }
  // 枠に残っていた破片が、枠ごと揺すられて抜け落ちる
  drop(w, q) {
    const S = this.shards, F = S.F, n = w.n, zg = this.floors(w.c[0] + n[0] * 4, w.c[1] + n[1] * 4, w.c[2] + 1), z0 = zg.length ? zg[zg.length - 1] : w.c[2] - 5;
    for (const f of w.rm || []) { if (f < 0) continue; const i = f * 16, c = [F[i], F[i + 1], F[i + 2]], a = .2 + 1.4 * q(), v = [n[0] * a + (q() - .5) * .8, n[1] * a + (q() - .5) * .8, -.8 * q()], tl = this.fall(c, v, 1.6, false, z0)[1],
      th = q() * 6.28, z = q() * 2 - 1, r = Math.sqrt(1 - z * z), t0 = this.t + q() * q() * .4; F.set([...c, t0, ...v, tl, cos(th) * r, sin(th) * r, z, 2 + q() * 6, ...n, 1], i);
        this.end = max(this.end || 0, t0 + tl); }
    if (w.rm) S.dt = true; w.rm = null;
  }
  // その場所の床の高さの並び（上から）。0.7 m のます目ごとに覚えておく
  floors(x, y, z, zg = -1e9) { if (!this.fl || this.t - this.flt > (this.Q.length > 300 ? 1.6 : .4)) { this.fl = new Map(); this.flt = this.t; }
    const k = ((round(x / .7) + 4096) * 8192 + round(y / .7) + 4096) * 64 + (round(z / 3) & 63); let L = this.fl.get(k); if (L) return L; L = [];
    for (let i = 0, a = z; i < 5; i++) { const f = this.map.col.floor(x, y, a, 90); if (!f) break; L.push(f.z); if (f.z < zg + .6) break; a = f.z - .15; } this.fl.set(k, L); return L; }
  // p から v で飛んだ物が、道すじの途中で初めて当たる床（ベランダ・ひさし・地面）。D = 横の速さが弱まる時間（秒）、ex = 着く所をもう 1 度確かめる。→ [高さ, 秒]
  fall(p, v, D, ex, z0) {
    const zm = p[2] + (v[2] > 0 ? v[2] * v[2] / 19.62 : 0), tt = z => (v[2] + Math.sqrt(max(0, v[2] * v[2] + 19.62 * (p[2] - z)))) / 9.81, T_ = tt(z0) + .02, top = zm + .1; let a = zm; for (let k = 1; k <= 7; k++) {
      const t = T_ * (k + 1) / 8, e = D * (1 - exp(-t / D)), z = p[2] + v[2] * t - 4.905 * t * t, L = this.floors(p[0] + v[0] * e, p[1] + v[1] * e, top, z0);
        for (const f of L) { if (f > a + .03) continue; if (f < z && k < 7) break; const u = tt(f);
        if (ex) { const g = D * (1 - exp(-u / D)), h = this.map.col.floor(p[0] + v[0] * g, p[1] + v[1] * g, f + .3, .8); if (!h) continue; return [h.z, tt(h.z)]; } return [f, u]; } a = min(a, z);
    } return [z0, tt(z0)];
  }
  // 強化ガラスか（扉や、床のすぐ上から立つ低い窓）
  temper(w) { if (w.tp !== undefined) return w.tp; const b = w.X(w.w / 2, 0), z = b[2], f = this.map.col.floor(b[0] + w.n[0] * .5, b[1] + w.n[1] * .5, z + .4, 1.2); return w.tp = !!f && z - f.z < .42 && w.h > 1.7; }
  // もとの板を消す。大きな板の一部なら、残りの窓を置き直す
  take(w) {
    const sh = w.sh, C = this.map.col, o = sh.e.s.o; if (!sh.gone) {
      sh.gone = true; let L = null, mt = 0, ro = 0; { const g = o.geometry, I = g.index.array, t = sh.ts[0], i = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], M = g.attributes.aMat.array,
        l = g.attributes.aL.array, p = sh.tri(t); mt = M[i[0] * 2]; ro = M[i[0] * 2 + 1]; sh.mt = mt; sh.ro = ro;
        if (sh.multi) { const uv = [0, 3, 6].map(k => [dot([p[k], p[k + 1], p[k + 2]], sh.t), dot([p[k], p[k + 1], p[k + 2]], sh.v)]),
        D = (uv[1][0] - uv[0][0]) * (uv[2][1] - uv[0][1]) - (uv[2][0] - uv[0][0]) * (uv[1][1] - uv[0][1]);
        L = (a, b) => { const x = a - uv[0][0], y = b - uv[0][1], s = (x * (uv[2][1] - uv[0][1]) - (uv[2][0] - uv[0][0]) * y) / D, t = ((uv[1][0] - uv[0][0]) * y - x * (uv[1][1] - uv[0][1])) / D;
        return [0, 1].map(k => clamp(l[i[0] * 2 + k] * (1 - s - t) + l[i[1] * 2 + k] * s + l[i[2] * 2 + k] * t, 0, 65535)); }; } }
      for (const L_ of [sh.ts, sh.ex]) for (const t of L_) { this.cut.hide(o, t); C.kill(sh.e.s.n0 + t); }
      if (sh.multi) { let K = this.keep.get(o); if (!K) this.keep.set(o, K = new Quads(this.map, o.material, 'fx_pane'));
        for (const x of sh.P) { const c = [x.X(0, 0), x.X(x.w, 0), x.X(x.w, x.h), x.X(0, x.h)]; x.q = K.add(c, sh.n, mt, ro, c.map(p => L(dot(p, sh.t), dot(p, sh.v))));
        x.h_ = C.patch(new Float32Array([...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]])); x.K = K; } }
    }
    if (w.q !== undefined) { w.K.del(w.q); if (w.h_) C.unpatch(w.h_); w.q = undefined; }
    if (sh.how === 'glass' && !this.bare?.has(o.name.replace(/_[a-z0-9]*$/, '')) && !this.rooms?.covers?.(w.c, w.n)) {
      let H = this.hole.get(o.material); if (!H) this.hole.set(o.material, H = new Quads(this.map, this.dark(o.material), 'fx_hole')); w.H = H;
      w.hq = H.add([w.X(0, 0), w.X(w.w, 0), w.X(w.w, w.h), w.X(0, w.h)].map(p => p.map((v, i) => v - w.n[i] * .012)), w.n, sh.mt, sh.ro); }
    if (!this.W.includes(w)) this.W.push(w);
  }
  // 割れた窓の奥: 窓の中の部屋の計算だけを残し、映り込みを消した材質
  dark(m0) { const m = uber({ ...(m0.userData.o || { glass: true }), lm: null }), f = m.onBeforeCompile, k = m.customProgramCacheKey;
    m.onBeforeCompile = s => { f(s); s.fragmentShader = s.fragmentShader.replace('reflectedLight.indirectSpecular*=F_/(.04+.96*c_); totalEmissiveRadiance*=1.-F_;',
    'reflectedLight.indirectSpecular*=0.; reflectedLight.directSpecular*=0.;'); }; m.customProgramCacheKey = () => k() + 'hole'; return m; }

  smash(j) {
    const { w, k, dir, sp } = j, q = rng(j.seed), S = this.shards, B = this.crumbs, n = w.n, now = this.t, X = w.X, cx = w.w * j.imp[0], cy = w.h * j.imp[1], cam = U.uEye.value,
      dc = hypot(w.c[0] - cam.x, w.c[1] - cam.y, w.c[2] - cam.z), lod = dc > 45 || j.all && dc > 22 || j.k < 2 && dc > 28 ? 1 : 0, tp = k > 1 && this.temper(w);
    if (k === 1) { w.st = 1; const Y = (a, b) => X(a, b).map((v, i) => v + n[i] * .004), f = S.frag(w.c, REST, [0, 0, 0], 0, [1, 0, 0], 0, n, false); w.fr = [f];
      for (const L of crack(w.w, w.h, cx, cy, q, lod)) { const t = sh_(w), nj = n.map((v, i) => v + (t[0][i] * (q() - .5) + t[1][i] * (q() - .5)) * .035); S.poly(L, Y, n, f, 2, nj); }
      if (!this.W.includes(w)) this.W.push(w); return; }
    w.st = k; if (w.fr) { for (const f of w.fr) S.hide(f); w.fr = null; } this.take(w); const C = this.map.col, zb = X(0, 0)[2],
      zg = this.floors(w.c[0] + n[0] * 4, w.c[1] + n[1] * 4, w.c[2] + 1), z0 = zg.length ? zg[zg.length - 1] : zb - 4, pi = [w.c[0] - n[0] * .9, w.c[1] - n[1] * .9],
      in_ = C.floor(pi[0], pi[1], w.c[2], 5), pr = in_ ? null : this.rooms?.part?.(pi[0], pi[1], w.c[2]); let zi = in_ ? in_.z : zb - .8; if (pr) for (const f of pr.fl) if (f < w.c[2]) zi = f;
    const back = j.near ? .30 : clamp(.75 - sp * .05, .35, .8), inn = dot(dir, n) < 0, hl = hypot(dir[0], dir[1]) || 1,
      hw = inn && C.ray({ x: w.c[0] - n[0] * .2, y: w.c[1] - n[1] * .2, z: w.c[2] }, { x: dir[0] / hl + 1e-9, y: dir[1] / hl + 1e-9, z: 1e-9 }, 8), Lw = max(.3, (hw ? hw.t : 7) - 1.3);
    // 部屋の中へ飛ぶ破片の着く所。向かいの壁を突き抜けないように、横の速さをおさえる
    const inside = (p, v, D) => { const t = (v[2] + Math.sqrt(max(0, v[2] * v[2] + 19.62 * max(0, p[2] - zi)))) / 9.81, d = hypot(v[0], v[1]) * D * (1 - exp(-t / D));
      if (d > Lw) { v[0] *= Lw / d; v[1] *= Lw / d; } return [zi, t]; };
    const spd = (d, m) => { const o = !inn || q() < back, s = o ? (inn ? .35 + .5 * q() : .9) : 1, e = o && inn ? [n[0], n[1], .15] : dir, a = sp * m * s * (.45 + .8 * q()), z = inn && !o;
      return { o: !z, v: [e[0] * a + d[0] * (.4 + sp * .10) + (q() - .5) * .8, e[1] * a + d[1] * (.4 + sp * .10) + (q() - .5) * .8, e[2] * a * .6 + d[2] * (.4 + sp * .10) + q() * .8] }; };
    if (tp) { // 強化ガラス: 全体がいっせいに細かい粒になり、枠からなだれ落ちる
      const N = round(clamp(w.w * w.h * (lod ? 70 : 190), 60, 460));
        for (let i = 0; i < N; i++) { const a = q() * w.w, b = q() * w.h, p = X(a, b),
        d = [w.sh.t[0] * (a - cx) + w.sh.v[0] * (b - cy), w.sh.t[1] * (a - cx) + w.sh.v[1] * (b - cy), w.sh.t[2] * (a - cx) + w.sh.v[2] * (b - cy)], s = spd(d, .7),
        dl = now + hypot(a - cx, b - cy) / 1500 + q() * q() * .18;
        this.end = max(this.end || 0, dl + B.add(p, s.v, dl, .012 + q() * .016, (s.o ? this.fall(p, s.v, .9, false, z0) : inside(p, s.v, .9))[0], q, 1)); } return this.say(w, 1.2, k); }
    const keepR = k === 2 ? min(w.w, w.h) * (.28 + .3 * q()) : 9, polys = crack(w.w, w.h, cx, cy, q, lod);
    for (const L of polys) {
      const m = L.length / 2; let a = 0, b = 0, ed = false, ins = 1e9; for (let i = 0; i < m; i++) { const x = L[i * 2], y = L[i * 2 + 1]; a += x; b += y; const e = min(x, y, w.w - x, w.h - y);
        if (e < .002) ed = true; } a /= m; b /= m; ins = min(a, b, w.w - a, w.h - b); const r = hypot(a - cx, b - cy), p = X(a, b), ar = area(L),
        stay = j.all ? false : ed && ins < (k === 2 ? .42 : .14) && q() < (k === 2 ? .82 : .5) || r > keepR && q() < .8;
      if (stay) { const f = S.frag(p, REST, [0, 0, 0], 0, [1, 0, 0], 0, n, false); S.poly(L, X, n, f, 0); (w.rm ||= []).push(f); continue; }
      const d = [w.sh.t[0] * (a - cx) + w.sh.v[0] * (b - cy), w.sh.t[1] * (a - cx) + w.sh.v[1] * (b - cy), w.sh.t[2] * (a - cx) + w.sh.v[2] * (b - cy)],
        s = spd(d.map(v => v / (r + .15)), clamp(1.25 - ar * 1.5, .5, 1.25)), late = k === 2 ? q() * q() * .5 : r * .012 + q() * .02,
        [zf, tl] = s.o ? this.fall(p, s.v, 1.6, dc < (this.Q.length > 300 ? 35 : 80), z0) : inside(p, s.v, 1.6), th = q() * 6.28, z = q() * 2 - 1, c = Math.sqrt(1 - z * z), big = ar > .004 && s.o && dc < 70;
      const f = S.frag(p, now + late, s.v, tl, [cos(th) * c, sin(th) * c, z], (2 + q() * 9) * (q() < .5 ? -1 : 1) * (1.2 - min(.9, ar * 3)), n, big); if (f < 0) break; S.poly(L, X, n, f, 0);
        this.end = max(this.end || 0, now + late + tl);
      if (big) { const e = 1.6 * (1 - exp(-tl / 1.6)), g = [p[0] + s.v[0] * e, p[1] + s.v[1] * e, zf + .01], N = round(clamp(ar * 90, 2, lod ? 4 : 9));
        for (let i = 0; i < N; i++) { const t = q() * 6.28, u = .5 + q() * 2.6;
        B.add([g[0] + cos(t) * .05, g[1] + sin(t) * .05, g[2]], [cos(t) * u + s.v[0] * .25, sin(t) * u + s.v[1] * .25, .5 + q() * 2.4], now + late + tl, .012 + q() * .035 * Math.sqrt(ar * 40), zf, q); } }
    }
    for (let i = 0; i < (lod ? 4 : 14); i++) { const t = q() * 6.28, r = q() * .3, s = spd([w.sh.t[0] * cos(t) + w.sh.v[0] * sin(t), w.sh.t[1] * cos(t) + w.sh.v[1] * sin(t), sin(t)], 1.3);
      B.add(X(clamp(cx + cos(t) * r, 0, w.w), clamp(cy + sin(t) * r, 0, w.h)), s.v, now, .008 + q() * .016, (s.o ? this.fall(w.c, s.v, .9, false, z0) : inside(w.c, s.v, .9))[0], q); } this.say(w, 1, k);
  }
  // 音の知らせ。近い窓をまとめて、1/20 秒ごとに 1 回
  say(w, g, k) { const s = this.sy ||= { n: 0, p: null, t: this.t }; if (!s.p) { s.p = w.c; s.t = this.t; } s.n += g * (k === 3 ? 1 : .6); }
  // 落ち着いた破片の足もとの床や、枠に残った破片を支えていた壁が、あとから無くなったら、落とし直す。毎コマ少しずつ順に見る
  sag() {
    const S = this.shards, B = this.crumbs, C = this.map.col, T_ = this.t, F = S.F, low = (x, y, z) => { const g = C.floor(x, y, z + .3, 90); return g ? g.z > z - .4 ? null : g.z : z - 80; };
    // 止まった所から、落ちてきた続きとして動かす（始まりの時刻をずらし、落ち終わりを延ばす）
    const again = (z0, vz, tl, zf) => (vz + Math.sqrt(max(0, vz * vz + 19.62 * (z0 - zf)))) / 9.81;
    // ひと回りして何も落ちなければ、見る数を減らす
    const M = (this.idle = (this.idle || 0) + 1) > 90 ? 24 : this.Q.length > 300 || S.n > 3000 ? 48 : 160; for (let k = min(S.n, M); k--;) { const i = (this.si = ((this.si || 0) + 1) % S.n) * 16, tl = F[i + 7]; if (F[i + 15] > .5 || F[i + 3] >= REST || T_ < F[i + 3] + tl + .05) continue;
      const e = 1.6 * (1 - exp(-tl / 1.6)), zf = low(F[i] + F[i + 4] * e, F[i + 1] + F[i + 5] * e, F[i + 2] + F[i + 6] * tl - 4.905 * tl * tl); if (zf === null) continue; this.idle = 0; const tn = again(F[i + 2], F[i + 6], tl, zf); F[i + 3] = T_ - tl; F[i + 7] = tn; this.end = max(this.end || 0, T_ - tl + tn); S.dt = true; }
    const a = B.iA.array, b = B.iB.array, n = min(B.n, CR); for (let k = min(n, M); k--;) { const i = (this.ci = ((this.ci || 0) + 1) % n) * 4, tl = b[i + 3]; if (T_ < a[i + 3] + tl + .6) continue;
      const e = .9 * (1 - exp(-tl / .9)), zf = low(a[i] + b[i] * e, a[i + 1] + b[i + 1] * e, a[i + 2] + b[i + 2] * tl - 4.905 * tl * tl); if (zf === null) continue; this.idle = 0; const tn = again(a[i + 2], b[i + 2], tl, zf); a[i + 3] = T_ - tl; b[i + 3] = tn; this.end = max(this.end || 0, T_ - tl + tn); B.dt = true; }
    for (let k = min(this.W.length, 5); k--;) { const w = this.W[this.wi = ((this.wi || 0) + 1) % this.W.length]; if (w.st === 1 ? !w.fr : !w.rm?.length) continue; let ok = 0;
      for (const [u, v] of [[0, 0], [.5, 0], [1, 0], [0, .5], [1, .5], [0, 1], [.5, 1], [1, 1]]) { const p = w.X(w.w * u, w.h * v); if (C.push({ x: p[0], y: p[1], z: p[2] }, .25, p[2] - .4, p[2] + .4)) { ok = 1; break; } }
      if (ok) continue; this.idle = 0; if (w.st === 1) this.smash({ w, k: 3, dir: w.n, sp: 1, seed: k + round(w.c[0] * 9), imp: [.5, .5], all: true }); else this.drop(w, rng(k + round(w.c[0] * 9))); }
    if (S.dt) S.flush(); if (B.dt) B.flush();
  }
  update(dt) {
    if (!this.shards) return; this.t += dt; const D_ = this.map.col.dead?.size + this.shards.n + this.crumbs.n; if (D_ !== this.nd) { this.nd = D_; this.idle = 0; } if (dt > 0 && (this.shards.n || this.crumbs.n)) this.sag(); const S = this.shards, t0 = performance.now(); S.u.uT.value = this.t; let k = 0;
      while (this.Q.length && this.Q[0].t <= this.t) { const j = this.Q.shift(); if (!j.k) this.drop(j.w, rng(j.seed)); else if (j.w.st > 1 || j.k === 1 && j.w.st) continue; else this.smash(j);
        if (++k && performance.now() - t0 > 4) break; }
      if (k) { S.flush(); this.crumbs.flush(); for (const M of [this.keep, this.hole]) for (const q of M.values()) q.flush(); }
    if (this.sy?.p && this.t - this.sy.t > .05) { this.emit('break', { p: this.sy.p, n: Math.max(1, round(this.sy.n)), power: 1 }); this.sy = null; }
    const R = this.rooms; if (R?.zone && R.zone.length !== this.zn) { this.zn = R.zone.length; for (const w of this.W) if (w.hq !== undefined && R.covers(w.c, w.n)) { w.H.del(w.hq); w.hq = undefined; w.H.flush(); } }
    // 近くまで来た割れ窓の奥は、本物の部屋を作る（1 度に 1 つ）
    if (R?.ensure && (this.near_ += dt) > .25) { this.near_ = 0; const e = U.uEye.value; let b = null, bd = 13; for (const w of this.W) if (w.hq !== undefined && !w.no) {
      const d = hypot(w.c[0] - e.x, w.c[1] - e.y, w.c[2] - e.z); if (d < bd) { bd = d; b = w; } }
      if (b) { const n = R.side(b.c, b.n); /* 窓の面は、どちらを向いているか決まっていない */ if (!n || !R.ensure({ p: b.c, n, r: 1.2 }) || !R.covers(b.c, n)) b.no = true; } }
  }
  reset() { this.Q.length = 0; this.t = 0; this.end = 0; this.sy = null; this.zn = 0; this.bare = null; this.fl = null;
    for (const M of [this.keep, this.hole]) { for (const q of M.values()) q.off(); M.clear(); } this.shards?.reset(); this.crumbs?.reset(); const S = new Set(this.W.map(w => w.sh));
    for (const sh of S) { if (sh.gone) for (const L of [sh.ts, sh.ex]) for (const t of L) this.map.col.revive(sh.e.s.n0 + t); sh.gone = false;
    for (const w of sh.P) { if (w.h_) this.map.col.unpatch(w.h_); w.st = 0; w.rm = null; w.q = w.hq = w.h_ = w.fr = w.no = undefined; } } this.W = []; }
}
const sh_ = w => [w.sh.t, w.sh.v];
