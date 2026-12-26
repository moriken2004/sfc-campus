// 降る雨と雪: カメラのまわりの箱の中で、粒を使い回して落とす。屋根や木の下（真上から見た高さより低い所）では消える
import * as T from '../lib/three.module.min.js';
import { U } from './uber.js';
export class Fall {
  constructor(scene, quality) {
    const N = this.N = quality === 'low' ? 5000 : 13000, g = new T.InstancedBufferGeometry(), a = new Float32Array(N * 4); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < a.length; i++) a[i] = rnd();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aR', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    this.m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uTop: U.uTop, uTopBox: U.uTopBox, uTime: U.uTime, uHaze: U.uHaze, uLamp: U.uLamp, uSnowy: { value: 0 }, uBox: { value: new T.Vector3(26, 26, 14) }, uVel: { value: new T.Vector3(1.1, .5, -8.6) }, uPx: { value: .001 } },
      vertexShader: `attribute vec4 aR; uniform float uTime, uSnowy, uPx; uniform vec3 uBox, uVel; uniform sampler2D uTop; uniform vec4 uTopBox; varying vec2 vQ; varying float vA;
void main(){ vec3 v=uVel*(.82+.36*aR.w), p=aR.xyz*uBox+v*uTime, o=cameraPosition-uBox*.5; if(uSnowy>.5) p.xy+=vec2(sin(uTime*(.7+aR.w)+aR.x*40.),cos(uTime*(.6+aR.y)+aR.z*40.))*.22; p=o+mod(p-o,uBox); vec2 t=(p.xy-uTopBox.xy)/uTopBox.zw; vec3 e=p-cameraPosition; float d=length(e), h=t.x<0.||t.y<0.||t.x>1.||t.y>1.?-99.:texture2D(uTop,t).r;
 if(h>p.z+.25||d<.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
 vec3 a=uSnowy>.5?normalize(cross(e,vec3(1.,.3,.2))):normalize(v), s=normalize(cross(a,e)); float w0=uSnowy>.5?.007+.008*aR.w:.0011, w=max(w0,d*uPx*.62), L=uSnowy>.5?2.*w:.30+.30*aR.w; vQ=position.xy; vec3 q=p+a*(position.y-(uSnowy>.5?.5:0.))*L+s*position.x*w; vA=min(1.,w0/w*(uSnowy>.5?1.5:1.))*smoothstep(.5,1.6,d)*smoothstep(uBox.x*.5,uBox.x*.36,d); gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: `uniform vec4 uHaze; uniform float uSnowy, uLamp; varying vec2 vQ; varying float vA; void main(){ float x=abs(vQ.x), a=uSnowy>.5?smoothstep(1.,.35,length(vec2(vQ.x,vQ.y*2.-1.))):(1.-x*x)*smoothstep(0.,.25,vQ.y)*smoothstep(1.,.6,vQ.y); a*=vA*(uSnowy>.5?.95:.42); if(a<.004) discard; gl_FragColor=vec4(uHaze.rgb*(uSnowy>.5?1.5:1.35)+vec3(1.,.90,.74)*uLamp*.035,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    this.o = new T.Mesh(g, this.m); this.o.name = 'fall'; this.o.frustumCulled = false; this.o.renderOrder = 8; this.o.visible = false; scene.add(this.o);
  }
  set(weather) { const s = weather === 'snow', u = this.m.uniforms; this.o.visible = s || weather === 'rain'; u.uSnowy.value = s ? 1 : 0; if (s) { u.uBox.value.set(22, 22, 12); u.uVel.value.set(.7, .3, -1.05); } else { u.uBox.value.set(26, 26, 14); u.uVel.value.set(1.1, .5, -8.6); } }
  update(cam, h) { this.m.uniforms.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / h; }      // 1 m 先での 1 画素の幅
}
