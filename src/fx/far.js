// 離れた所からも、窓の奥に室内を見せる。棟ごとに 1 つの軽い形（data/fx/far/*。作るのは tools/inside_far.py）で、色と明るさは頂点に焼いてある。影も、部屋ごとの灯りの計算も要らない
//   近づくと peek.js が細かい室内を置く。その区画は、ここの形を隠す（区画ごとの表 uZ）
import * as T from '../../lib/three.module.min.js';
import { U, HAZE } from '../uber.js';
const url = f => new URL('../../data/fx/' + f, import.meta.url), NZ = 40, { abs, hypot, max } = Math;
const VS = `attribute vec4 aP, aC; uniform vec3 uLo, uSc, uAmbU, uKd; uniform vec2 uZ[${NZ}]; uniform float uLamp; varying vec3 vC, vViewPosition;
void main(){ float k=floor(aP.w/64.), g=step(1022.5,k); vec2 z=uZ[int(aP.w-k*64.+.5)]; vec3 a=aC.rgb*aC.rgb, W=vec3(1.,.95,.86);
 vC=a*(uAmbU*.3183*uKd.x*aC.a*aC.a/(1.+4.*aC.a*aC.a)+W*(1.-g)*k/800.*mix(uKd.y,uKd.z*z.y,uLamp))+g*vec3(1.,.90,.74)*mix(3.46,4.06*z.y,uLamp);
 vec4 v=viewMatrix*vec4(aP.xyz*uSc+uLo,1.); vViewPosition=-v.xyz; gl_Position=z.x>.5?projectionMatrix*v:vec4(2.,2.,2.,1.); }`;
const FS = `varying vec3 vC, vViewPosition; uniform vec4 uHaze; void main(){ gl_FragColor=vec4(vC,1.); ${HAZE}
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
export class Far {
  static async load(peek) { try { const J = await fetch(url('far.json')).then(r => r.ok ? r.json() : null); return J && new Far(peek, J); } catch { return null; } }
  constructor(peek, J) { this.peek = peek; this.map = peek.map; this.J = J; this.B = {}; this.busy = false; this.k = 0; this.max = peek.show.low ? 110 : 260; const by = {}; for (const z of peek.I.Z) (by[z.b] ||= []).push(z);
    for (const b in J) { const j = J[b], hi = j.lo.map((v, i) => v + j.sc[i] * 65535); if (by[b]) this.B[b] = { b, j, Z: j.z.map(n => by[b].find(z => z.n === n)), all: by[b], c: j.lo.map((v, i) => (v + hi[i]) / 2), h: j.lo.map((v, i) => (hi[i] - v) / 2) }; } }
  // 棟の箱までの距離
  gap(q, e) { return hypot(max(0, abs(e.x - q.c[0]) - q.h[0]), max(0, abs(e.y - q.c[1]) - q.h[1]), max(0, abs(e.z - q.c[2]) - q.h[2])); }
  get(q) { return q.get ||= fetch(url(`far/${q.b}.bin.gz`)).then(r => r.ok ? r.arrayBuffer() : null); }
  async open(q) {
    this.busy = q.ing = true; try { const d = await this.get(q); q.get = null; if (!d) { q.bad = true; return; } const h = new Uint8Array(d, 0, 2), raw = h[0] === 31 && h[1] === 139 ? await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : d, { v, t, w } = q.j;
      const g = new T.BufferGeometry(); g.setAttribute('aP', new T.BufferAttribute(new Uint16Array(raw, 0, v * 4), 4)); g.setAttribute('aC', new T.BufferAttribute(new Uint8Array(raw, v * 8, v * 4), 4, true)); g.setIndex(new T.BufferAttribute(w ? new Uint32Array(raw, v * 12, t * 3) : new Uint16Array(raw, v * 12, t * 3), 1)); g.boundingSphere = new T.Sphere(new T.Vector3(...q.c), hypot(...q.h));
      q.z = Array.from({ length: NZ }, (_, i) => new T.Vector2(1, (i * 37 + q.b.length * 11 + q.b.charCodeAt(0)) % 100 < 45 ? 1 : .12));      // 夜に灯りのついている部屋は、半分ほど
      const u = { uLo: { value: new T.Vector3(...q.j.lo) }, uSc: { value: new T.Vector3(...q.j.sc) }, uZ: { value: q.z }, uKd: Far.KD }; for (const k of ['uHaze', 'uLamp']) u[k] = U[k]; u.uAmbU = U.uAmbI;
      const o = q.o = new T.Mesh(g, this.m ? Object.assign(this.m.clone(), { uniforms: u }) : this.m = new T.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide })); o.name = 'fx_far_' + q.b; o.matrixAutoUpdate = false; this.mask(q); await this.peek.show.both(o); await this.peek.show.touch([o]); this.map.root.parent.add(o); await this.peek.glass(q.b); q.on = true; this.peek.sync();
    } finally { this.busy = q.ing = false; } }
  mask(q) { const G = this.peek.R.gone; q.Z.forEach((z, i) => { q.z[i].x = !z || z.on || z.dead || G?.some(g => z.c[0] > g[0] && z.c[0] < g[2] && z.c[1] > g[1] && z.c[1] < g[3]) ? 0 : 1; }); }
  has(b) { const q = this.B[b]; return !!q?.on && q.o.visible; }
  step(e) {
    let n = null, nd = this.max; for (const k in this.B) { const q = this.B[k]; if (q.bad || q.ing) continue; const d = q.d = this.gap(q, e); if (q.on) { this.mask(q); const v = d < this.max; if (v !== q.o.visible) { q.o.visible = v; this.peek.sync(); } } else if (d < nd) { nd = d; n = q; } }
    if (this.busy && n && !n.get) this.get(n).catch(() => { });      /* 1 棟を組んでいる間に、次の棟を読んでおく */
    if (n && !this.busy && ++this.k % 2 === 0) this.open(n).catch(x => { n.bad = true; this.peek.show.oops('遠くの室内', x); }); }
}
Far.KD = { value: new T.Vector3(3, .2, .0143) };      // 空の光・昼の灯り・夜の灯りの強さ（近づいたときの室内と、明るさがそろうように決めた。窓ぎわの明るい所は、上がりすぎないように頭打ちにする）
