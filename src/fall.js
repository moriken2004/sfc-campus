// 降る雨と雪: カメラのまわりの箱の中で、粒を使い回して落とす。屋根や木の下（真上から見た高さより低い所）では消える
import * as T from '../lib/three.module.min.js';
import { U } from './uber.js';
export class Fall {
  constructor(scene, quality) {
    const N = this.N = quality === 'low' ? 5000 : 13000, g = new T.InstancedBufferGeometry(), a = new Float32Array(N * 4); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < a.length; i++) a[i] = rnd();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aR', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    this.m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uTop: U.uTop, uTopBox: U.uTopBox, uTime: U.uTime, uHaze: U.uHaze, uLamp: U.uLamp, uSnowy: { value: 0 }, uBlk: { value: 0 }, uCol: { value: new T.Vector4() }, uBox: { value: new T.Vector3(26, 26, 14) }, uVel: { value: new T.Vector3(1.1, .5, -8.6) }, uPx: { value: .001 } },
      vertexShader: `attribute vec4 aR; uniform float uTime, uSnowy, uPx; uniform vec4 uCol; varying float vR; uniform vec3 uBox, uVel; uniform sampler2D uTop; uniform vec4 uTopBox; varying vec2 vQ; varying float vA;
void main(){ vR=aR.w; vec3 v=uVel*(.82+.36*aR.w), p=aR.xyz*uBox+v*uTime, o=cameraPosition-uBox*.5; if(uSnowy>.5) p.xy+=vec2(sin(uTime*(.7+aR.w)+aR.x*40.),cos(uTime*(.6+aR.y)+aR.z*40.))*.22; p=o+mod(p-o,uBox); vec2 t=(p.xy-uTopBox.xy)/uTopBox.zw; vec3 e=p-cameraPosition; float d=length(e), h=t.x<0.||t.y<0.||t.x>1.||t.y>1.?-99.:texture2D(uTop,t).r;
 if(h>p.z+.25||d<.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
 vec3 a=uSnowy>.5?normalize(cross(e,vec3(1.,.3,.2))):normalize(v), s=normalize(cross(a,e)); float w0=uCol.a>0.?uCol.a*(.8+.4*aR.w)*(.35+.65*abs(sin(uTime*(2.+3.*aR.x)+aR.y*40.))):uSnowy>.5?.007+.008*aR.w:.0011, w=max(w0,d*uPx*.62), L=uSnowy>.5?2.*w:.30+.30*aR.w; vQ=position.xy; vec3 q=p+a*(position.y-(uSnowy>.5?.5:0.))*L+s*position.x*w; vA=min(1.,w0/w*(uSnowy>.5?1.5:1.))*smoothstep(.5,1.6,d)*smoothstep(uBox.x*.5,uBox.x*.36,d); gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: `uniform vec4 uHaze; uniform float uSnowy, uLamp, uBlk; uniform vec4 uCol; varying float vR; varying vec2 vQ; varying float vA; void main(){ float x=abs(vQ.x), a=uCol.a>0.?smoothstep(1.,.8,length(vec2(vQ.x*(1.25+.9*vQ.y),vQ.y*2.-1.)))*(1.-.25*smoothstep(.10,.0,x)):uSnowy>.5?smoothstep(1.,.35,length(vec2(vQ.x,vQ.y*2.-1.))):(1.-x*x)*smoothstep(0.,.25,vQ.y)*smoothstep(1.,.6,vQ.y); a*=vA*(uSnowy>.5?.95:.42); if(a<.004) discard; if(uBlk>0.){ gl_FragColor=vec4(uHaze.rgb*.035,min(a*2.1,.9)); return; } if(uCol.a>0.){ a=vA*step(length(vec2(vQ.x,vQ.y*2.-1.)),.9); if(a<.05) discard; } gl_FragColor=vec4((uCol.a>0.?uCol.rgb*mix(vec3(1.),vec3(1.15,1.5,1.2),vR*step(uCol.b,.3))*(uHaze.rgb*(uCol.b<.3?.75:1.2)+.01):uHaze.rgb*(uSnowy>.5?1.5:1.35))+vec3(1.,.90,.74)*uLamp*.035,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    this.o = new T.Mesh(g, this.m); this.o.name = 'fall'; this.o.frustumCulled = false; this.o.renderOrder = 8; this.o.visible = false; scene.add(this.o);
  }
  // 黒い雨。k = 強さ 0〜1（0 で、もとの天気に戻す）
  black(k) { const u = this.m.uniforms; if (k <= 0) { if (u.uBlk.value) { u.uBlk.value = 0; this.set(...this.last); } return; } if (!u.uBlk.value) { u.uBlk.value = 1; this.near = 0; u.uCol.value.set(0, 0, 0, 0); u.uSnowy.value = 0; u.uBox.value.set(26, 26, 14); u.uVel.value.set(.8, .4, -8.2); this.o.visible = true; } this.o.geometry.instanceCount = Math.max(1, Math.round(this.N * Math.min(1, k))); }
  set(weather, season, veg) { this.last = [weather, season, veg]; this.m.uniforms.uBlk.value = 0;      // 花びら（春）と落ち葉（秋）は、雨・雪でない日に、桜や落葉樹の近くでだけ散る
    const c = weather === 'snow' || weather === 'rain' ? 0 : { spring: [.95, .78, .83, .011], autumn: [.42, .17, .035, .034] }[season] || 0; this.near = 0; this.m.uniforms.uCol.value.set(...(c || [0, 0, 0, 0]));
    if (c) { const u = this.m.uniforms, k = season === 'spring' ? ['sakura'] : ['keyaki', 'nankinhaze', 'momiji', 'sakura', 'yamaboshi', 'shinanoki', 'konara'], ok = veg.names.map(n => k.includes(n.replace(/_z$/, ''))), I = veg.I; this.near = []; for (let i = 0; i < I.length; i += 8) if (ok[I[i + 6] >> 1]) this.near.push(I[i], I[i + 1]); this.full = season === 'spring' ? 900 : 160; u.uSnowy.value = 1; u.uBox.value.set(22, 22, 10); u.uVel.value.set(...(season === 'spring' ? [.55, .25, -.75] : [.6, .3, -1.1])); this.o.visible = false; return; }
    this.o.geometry.instanceCount = this.N; const s = weather === 'snow', u = this.m.uniforms; this.o.visible = s || weather === 'rain'; u.uSnowy.value = s ? 1 : 0; if (s) { u.uBox.value.set(22, 22, 12); u.uVel.value.set(.7, .3, -1.05); } else { u.uBox.value.set(26, 26, 14); u.uVel.value.set(1.1, .5, -8.6); } }
  update(cam, h) { if (this.near) { const p = cam.position, a = this.near; let d = 1e9; for (let i = 0; i < a.length; i += 2) d = Math.min(d, (a[i] - p.x) ** 2 + (a[i + 1] - p.y) ** 2); const n = Math.round(this.full * Math.max(0, Math.min(1, (26 - Math.sqrt(d)) / 14))); this.o.visible = n > 0; this.o.geometry.instanceCount = n; } this.m.uniforms.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / h; }      // 1 m 先での 1 画素の幅
}
