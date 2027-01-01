// 外灯のまわりのにじみ。灯りの付いた部品の、光る面のまん中に、カメラを向く淡い光の板を置く。雨と霧では大きくなる
import * as T from '../lib/three.module.min.js';
// 病院の屋上の青い切り文字（南と東の面に 6 字ずつ）。まん中の位置を、壁から .25 m 手前に置く
const BLUE = [[145.57, 340.16, 11.8], [147.34, 339.76, 11.8], [149.1, 339.36, 11.8], [150.85, 338.96, 11.8], [152.61, 338.56, 11.8], [154.41, 338.14, 11.8], [200.34, 331.24, 11.8], [200.7, 333.02, 11.8], [201.11, 334.79, 11.8], [201.51, 336.56, 11.8], [201.92, 338.35, 11.8], [202.33, 340.15, 11.8]];
export class Glow {
  constructor(scene, J, root) {
    const P = [], v = new T.Vector3(), M = new T.Matrix4(), on = i => Math.floor(J.table[i * 16 + 15]) === 3;
    for (const o of root.children) if (o.isInstancedMesh && /^f_(lamp|wall_lamp)/.test(o.name)) {
      const { position: p, aMat: a } = o.geometry.attributes, ix = o.geometry.index, c = [0, 0, 0, 0]; for (let k = 0; k < ix.count; k++) { const i = ix.getX(k); if (on(a.getX(i))) { c[0] += p.getX(i); c[1] += p.getY(i); c[2] += p.getZ(i); c[3]++; } }
      if (c[3]) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); v.set(c[0] / c[3], c[1] / c[3], c[2] / c[3]).applyMatrix4(M); P.push(v.x, v.y, v.z); }
    }
    const C = new Float32Array((P.length / 3 + BLUE.length) * 4); for (let i = 0; i < C.length; i += 4) C.set(i < P.length / 3 * 4 ? [1, .83, .60, 1] : [.001, .025, .11, 1.4], i); for (const q of BLUE) P.push(...q);
    const g = new T.InstancedBufferGeometry(); g.setAttribute('aC', new T.InstancedBufferAttribute(C, 4)); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new T.InstancedBufferAttribute(new Float32Array(P), 3)); g.instanceCount = this.n = P.length / 3;
    this.m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uS: { value: 1 }, uK: { value: 0 } },
      vertexShader: `attribute vec3 aP; attribute vec4 aC; uniform float uS; varying vec2 vQ; varying float vF; varying vec3 vK; void main(){ vQ=position.xy; vK=aC.rgb; vec4 e=viewMatrix*vec4(aP,1.); float d=length(e.xyz); vF=smoothstep(160.*aC.w,50.,d); e.xyz*=1.-min(.35,d*.2)/max(d,.4); e.xy+=vQ*uS*aC.w*(1.+d*.012); gl_Position=projectionMatrix*e; }`,
      fragmentShader: `uniform float uK; varying vec2 vQ; varying float vF; varying vec3 vK; void main(){ float r=length(vQ); if(r>1.) discard; float a=(.050/(r*r*9.+.075)-.0055)*smoothstep(1.,.35,r)+.16*exp(-r*r*7.); gl_FragColor=vec4(vK*a*uK*vF,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    this.o = new T.Mesh(g, this.m); this.o.name = 'glow'; this.o.frustumCulled = false; this.o.renderOrder = 7; this.o.visible = false; scene.add(this.o);
  }
  set(on, weather, exposure, night) { this.o.visible = on && this.n > 0; this.m.uniforms.uS.value = { rain: 1.7, snow: 1.6, fog: 2.6 }[weather] || 1.1; this.m.uniforms.uK.value = this.k = (night ? 1 : 1.5) / exposure; }
  fit(k) { this.m.uniforms.uK.value = this.k / k; }      // 目が慣れて画面を明るくしても、にじみは同じ明るさに見せる
}
