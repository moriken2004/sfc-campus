// 外灯のまわりのにじみ。灯りの付いた部品の、光る面のまん中に、カメラを向く淡い光の板を置く。雨と霧では大きくなる
import * as T from '../lib/three.module.min.js';
export class Glow {
  constructor(scene, J, root) {
    const P = [], v = new T.Vector3(), M = new T.Matrix4(), on = i => Math.floor(J.table[i * 16 + 15]) === 3;
    for (const o of root.children) if (o.isInstancedMesh && /^f_(lamp|wall_lamp)/.test(o.name)) {
      const { position: p, aMat: a } = o.geometry.attributes, ix = o.geometry.index, c = [0, 0, 0, 0]; for (let k = 0; k < ix.count; k++) { const i = ix.getX(k); if (on(a.getX(i))) { c[0] += p.getX(i); c[1] += p.getY(i); c[2] += p.getZ(i); c[3]++; } }
      if (c[3]) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); v.set(c[0] / c[3], c[1] / c[3], c[2] / c[3]).applyMatrix4(M); P.push(v.x, v.y, v.z); }
    }
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new T.InstancedBufferAttribute(new Float32Array(P), 3)); g.instanceCount = this.n = P.length / 3;
    this.m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uS: { value: 1 }, uK: { value: 0 } },
      vertexShader: `attribute vec3 aP; uniform float uS; varying vec2 vQ; varying float vF; void main(){ vQ=position.xy; vec4 e=viewMatrix*vec4(aP,1.); float d=length(e.xyz); vF=smoothstep(160.,50.,d); e.xyz*=1.-min(.35,d*.2)/max(d,.4); e.xy+=vQ*uS*(1.+d*.012); gl_Position=projectionMatrix*e; }`,
      fragmentShader: `uniform float uK; varying vec2 vQ; varying float vF; void main(){ float r=length(vQ); if(r>1.) discard; float a=(.050/(r*r*9.+.075)-.0055)*smoothstep(1.,.35,r)+.16*exp(-r*r*7.); gl_FragColor=vec4(vec3(1.,.83,.60)*a*uK*vF,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    this.o = new T.Mesh(g, this.m); this.o.name = 'glow'; this.o.frustumCulled = false; this.o.renderOrder = 7; this.o.visible = false; scene.add(this.o);
  }
  set(on, weather, exposure, night) { this.o.visible = on && this.n > 0; this.m.uniforms.uS.value = { rain: 1.7, snow: 1.6, fog: 2.6 }[weather] || 1.1; this.m.uniforms.uK.value = this.k = (night ? 1 : 1.5) / exposure; }
  fit(k) { this.m.uniforms.uK.value = this.k / k; }      // 目が慣れて画面を明るくしても、にじみは同じ明るさに見せる
}
