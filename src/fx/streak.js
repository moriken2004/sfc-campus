// 光る筋（光線・弾・落ちてくる隕石）と、壁や地面に残る跡（赤く溶けた筋・枝分かれするひび）
//   const S = new Streaks(post, scene);   毎コマ S.update(演出の dt)
//   const r = S.ray({ a, b, r, kind:'beam'|'shell'|'meteor', k });  r.set(a, b)  r.k = 明るさ  r.stop()
//   const m = S.melt({ w });  m.to(p, n)  面に沿って伸ばす。離れた面へ移るときは m.cut()。置いてからの秒数で、白熱 → 赤 → 焦げた黒に変わる
//   S.crack({ p, n, ray, size, seed, t })  平らな面を伝って伸びるひび。ray = map.col.ray（面が続いているかを確かめながら伸ばす）
//   S.erase(p, r)  その範囲の跡を消す（壁が抜けたとき）。S.clear()
//   const H = new Halo(post, map);  毎コマ H.update(cam, smoke)  夜の外灯のにじみのうち、煙に隠れた分を描き直す。H.clear()
import * as T from '../../lib/three.module.min.js';
import { U, HAZE } from '../uber.js';
import { D, DEPTH, PREMUL } from './post.js';
import { rng } from './sound.js';

const RV = /* glsl */`uniform vec3 uA, uB; uniform float uR, uTa; varying vec3 vQ; varying float vZ;
#if KIND==2
varying vec3 vW, vS;
#endif
void main(){ vec3 d=uB-uA; float L=length(d); d/=max(L,1e-3); vec3 p=mix(uA,uB,position.x), s=normalize(cross(d,p-cameraPosition)); float w=uR*mix(uTa,1.,position.x), e=position.x*2.-1.;
#if KIND==2
 // 隕石はこちらへ向かって落ちてくるので、画面の上で幅のそろった帯にして、頭の光が端で切れないようにする
 float W=uR*5.*max(1.,length(p-cameraPosition)/length(uB-cameraPosition)); p+=s*position.y*W+normalize(cross(normalize(p-cameraPosition),s))*e*W*position.z; vW=p; vS=s;
#else
 p+=s*position.y*w*5.+d*e*w*2.5*position.z;
#endif
 vQ=vec3(position.x*L+e*w*2.5*position.z,position.y*5.,L); vec4 mv=viewMatrix*vec4(p,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }`;
const RF = /* glsl */`precision highp float; ${DEPTH} uniform sampler2D uGrime; uniform float uR, uTa, uK, uTime, uSeed; varying vec3 vQ; varying float vZ;
#if KIND==2
uniform vec3 uA, uB; varying vec3 vW, vS;
#endif
void main(){ float x=vQ.x, L=vQ.z, y=vQ.y, w=uR*mix(uTa,1.,clamp(x/L,0.,1.)), e=x>L?(x-L)/w:x<0.?-x/w:0., r=length(vec2(y,e)), u=clamp(x/L,0.,1.); vec3 c;
#if KIND==2
 // 目からの視線と、筋（球を連ねた形）との距離。面の上の距離で計ると、こちらへ向かってくるときに丸い光がつぶれる
 vec3 rd=normalize(vW-cameraPosition), d=(uB-uA)/L, wa=uA-cameraPosition, hq=uB-cameraPosition; float dr=dot(d,rd); x=clamp((dr*dot(rd,wa)-dot(d,wa))/max(1.-dr*dr,1e-4),0.,L); u=x/L; w=uR*mix(uTa,1.,u);
 vec3 q3=wa+d*x; q3-=rd*dot(rd,q3); hq-=rd*dot(rd,hq); y=dot(q3,vS)/w; r=length(q3)/w; float hd=length(hq)/uR; if(min(r,hd)>5.) discard;
#else
 if(r>5.) discard;
#endif
#if KIND==0
 float a=texture2D(uGrime,vec2(x*.017-uTime*2.3,y*.055+uSeed)).r, b=texture2D(uGrime,vec2(x*.051-uTime*5.1,y*.13+.4)).g, q=a*.65+b*.45, r1=r*(1.24-.52*q), st=.5+.5*sin(x*.62-uTime*74.); c=vec3(1.,.93,.78)*13.*exp(-r1*r1*2.6)+vec3(1.,.60,.16)*(3.4+3.2*q+1.2*st)*exp(-r1*r1*.62)+vec3(1.,.27,.035)*(.55+.9*q)*exp(-r1*1.05); c*=smoothstep(5.,3.6,r)*(.90+.10*sin(uTime*211.)+.10*sin(uTime*97.));
#elif KIND==3
 // 放射熱線: 白く太い芯、そのまわりの青い光、流れる筋と、はがれて散る光の布
 float a=texture2D(uGrime,vec2(x*.0061-uTime*1.9,y*.05+uSeed)).r, b=texture2D(uGrime,vec2(x*.019-uTime*4.3,y*.12+.4)).g, d3=texture2D(uGrime,vec2(x*.0033-uTime*.9,y*.031+uSeed+.2)).b, q=a*.6+b*.5, r1=r*(1.30-.62*q), st=.5+.5*sin(x*.21-uTime*61.);
 c=vec3(1.,.93,.90)*17.*exp(-pow(r1*.92,4.))+vec3(.50,.80,1.)*(4.2+3.*q+1.4*st)*exp(-r1*r1*.55)+vec3(.05,.34,1.)*(.9+2.6*d3*d3)*exp(-r1*.80); c*=smoothstep(5.,3.2,r)*(.91+.09*sin(uTime*187.)+.08*sin(uTime*83.));
#elif KIND==1
 float t=pow(u,2.2); c=(vec3(1.,.90,.70)*16.*exp(-r*r*3.2)+vec3(1.,.42,.09)*2.6*exp(-r*1.5))*t*smoothstep(5.,3.5,r);
#else
 float a=texture2D(uGrime,vec2(x*.012+uTime*1.15,y*.10+uSeed)).r, b=texture2D(uGrime,vec2(x*.037+uTime*2.1,y*.23+uSeed*1.7)).g, q=clamp((a*.62+b*.55-.30)*1.9,0.,1.05), r1=r*(1.55-.70*q), h=pow(u,3.);
 c=mix(vec3(1.,.16,.02)*.5,mix(vec3(1.,.42,.07)*2.4,vec3(1.,.72,.34)*5.,h),smoothstep(.15,.85,u))*exp(-r1*r1*1.7)*q*smoothstep(1.7,.5,r)*smoothstep(0.,.35,u)*(.4+.6*u)+vec3(1.,.87,.66)*15.*exp(-hd*hd*5.5)+vec3(1.,.50,.15)*1.1*exp(-hd*2.1);
 c*=smoothstep(5.,3.4,min(r,hd));
#endif
 float s=soft(vZ,max(.25,uR*.8))*smoothstep(.25,1.2,vZ); gl_FragColor=vec4(c*uK*s*pow(max(uExp/1.14,1.),.25)/uExp,0.); }`;

const COM = /* glsl */`precision highp float; uniform vec3 uSunD, uSunC, uAmbU, uAmbD, uEye; uniform float uTime, uWet, uSnow; uniform vec4 uHaze; uniform sampler2D uGrime;`;
const MV = /* glsl */`attribute vec4 aP, aQ; varying vec4 vP, vQ; varying vec3 vW, vViewPosition; void main(){ vP=aP; vQ=aQ; vW=position; vec4 mv=viewMatrix*vec4(position,1.); vViewPosition=-mv.xyz; mv.xyz*=1.-min(.012,.06/max(length(mv.xyz),.1)); gl_Position=projectionMatrix*mv; }`;
// 溶けた筋（遠くや浅い角度から見ると、縁の細かな乱れが横に尖って見えるので、fq で弱める）: aP = (筋に沿った長さ, 横 -1〜1, 生まれた時刻, 幅 m)、aQ = (端の丸め, 土や芝なら 1 = 溶けてたまらず、まだらに焼けて早く黒くなる, 0, 0)
const MF = /* glsl */`${COM} uniform float uNow, uGain, uExpo; varying vec4 vP, vQ; varying vec3 vW, vViewPosition;
void main(){ float age=uNow-vP.z; if(age<0.) discard; vec2 p=vec2(vP.x,vP.y*vP.w); float a=texture2D(uGrime,p*.31).r, b=texture2D(uGrime,p*1.25+.3).b, c=texture2D(uGrime,p*4.1+.6).g, fq=1.-.8*smoothstep(.03,.18,fwidth(vP.y)), n=(a-.5)*.9+((b-.5)*.7+(c-.5)*.35)*fq, y=abs(vP.y), e=y+n*.62+vQ.x*vQ.x; float char_=smoothstep(1.02,.55,e)*smoothstep(0.,.12,age+.05), so=vQ.y, hot=smoothstep(.66,.18,e+.05*age)*mix(1.,smoothstep(.34,.66,b*.55+c*.55),so); float t=hot*(1.18*exp(-age/mix(.55,.30,so))+mix(.62,.40,so)*exp(-age/mix(3.4,1.3,so))+mix(.17,.11,so)*exp(-age/mix(11.,4.5,so)))*(.62+.75*b); t*=1.+.25*sin(uTime*9.+vP.x*7.)*exp(-age);
 vec3 g=vec3(1.,.24,.028)*pow(t,1.6)*5.+vec3(1.,.55,.16)*pow(t,4.)*9.+vec3(1.,.9,.7)*pow(t,9.)*12.; float al=max(char_*(.80+.18*c),smoothstep(.02,.22,t)); if(al<.02) discard; gl_FragColor=vec4(vec3(.013,.012,.011)*(uAmbU+uSunC*.25)/3.14159*(1.-uSnow*.5)+g*uGain/uExpo,al); ${HAZE}
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
// ひび: aP = (もとからの長さ, 横 -1〜1, 伸び始める時刻, 半分の幅 m)、aQ = (伸びる速さ m/s, 全体の長さ, 0, 0)
const KF = /* glsl */`${COM} uniform float uNow; varying vec4 vP, vQ; varying vec3 vW, vViewPosition;
void main(){ float r=(uNow-vP.z)*vQ.x-vP.x; if(r<0.) discard; float wide=smoothstep(.09,.17,vP.w), am=min(.55,.036/vP.w), n=(texture2D(uGrime,vec2(vP.x*1.7,vP.y*.04+vQ.y)).b-.5)*am+(texture2D(uGrime,vec2(vP.x*.29,vQ.y*.7)).r-.5)*.5*wide, m=texture2D(uGrime,vec2(vP.x*7.,vP.y*.1+vQ.y)).g-.5, o=smoothstep(0.,.6,r);
 float v=vP.y+n, y=abs(v), w=.34*o*(1.+m*mix(1.3,.35,wide))*mix(1.,.35+1.35*texture2D(uGrime,vec2(vP.x*.21,vQ.y*1.3)).g,wide), px=fwidth(vP.y)*.8; float k=1.-smoothstep(w-px,w+px,y), lip=(1.-smoothstep(.55,.95,y+m*.5))*o*mix(.42,.30,wide), a=max(k*.94,lip*.6); if(a<.02) discard;
 vec3 in_=mix(vec3(.012),vec3(.115,.105,.092)*(.6+.8*m),wide*smoothstep(-w*.1,w*.9,v)), c=mix(vec3(.34,.32,.29),in_,k)*(uAmbU*.5+uSunC*.12)/3.14159; gl_FragColor=vec4(c,a); ${HAZE}
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

class Strip {                                                                       // 頂点を足していく帯
  constructor(scene, mat, n, name) { const g = this.g = new T.BufferGeometry(), at = (k, w) => { const b = new T.BufferAttribute(new Float32Array(n * w), w); b.setUsage(T.DynamicDrawUsage);
    g.setAttribute(k, b); return b; }; this.n = n; this.p = at('position', 3); this.a = at('aP', 4); this.q = at('aQ', 4); const I = new T.BufferAttribute(new Uint32Array(n * 3), 1);
    I.setUsage(T.DynamicDrawUsage); g.setIndex(I); this.i = I; this.nv = this.ni = 0; const o = this.o = new T.Mesh(g, mat); o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false;
    o.visible = false; o.renderOrder = 3; scene.add(o); }
  v(p, a, q) { const k = this.nv++; this.p.array.set(p, k * 3); this.a.array.set(a, k * 4); this.q.array.set(q, k * 4); return k; }
  quad(a, b, c, d) { this.i.array.set([a, b, c, b, d, c], this.ni); this.ni += 6; }
  get full() { return this.nv + 8 > this.n || this.ni + 12 > this.n * 3; }
  flush() { this.p.needsUpdate = this.a.needsUpdate = this.q.needsUpdate = this.i.needsUpdate = true; this.g.setDrawRange(0, this.ni); this.o.visible = this.ni > 0; }
  erase(p, r) { const P = this.p.array, A = this.i.array, q = r * r; let c = 0; for (let k = 0; k < this.ni; k += 3) { const o = A[k] * 3, x = P[o] - p[0], y = P[o + 1] - p[1], z = P[o + 2] - p[2];
    if (x * x + y * y + z * z < q && A[k] !== A[k + 1]) { A[k + 1] = A[k + 2] = A[k]; c++; } } if (c) this.i.needsUpdate = true; }
  clear() { this.nv = this.ni = 0; this.g.setDrawRange(0, 0); this.o.visible = false; }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l);
  }, mad = (a, b, k) => a.map((v, i) => v + b[i] * k), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const V = v => ({ value: v });

export class Streaks {
  constructor(post, scene) {
    this.post = post; this.L = []; this.t = V(0); this.gain = V(1); const g = this.quad = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array([0, -1, 1, 0, 1, 1, 0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0, 1, -1, 1, 1, 1, 1]), 3));
      g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 4, 6, 5, 5, 6, 7]);
    const mk = (f, u) => new T.ShaderMaterial({ vertexShader: MV, fragmentShader: f, uniforms: Object.assign({}, U, { uNow: this.t, uGain: this.gain, uExpo: D.uExp }, u), transparent: true, depthWrite: false,
      side: T.DoubleSide, blending: T.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.M = new Strip(scene, mk(MF), 6000, 'fx_melt'); this.K = new Strip(scene, mk(KF), 16000, 'fx_crack');
  }
  // 光の筋。1 度作った材質は取っておいて使い回す（作り直すと、撃つたびに画面が一瞬止まる）
  ray({ a, b, r = .3, kind = 'beam', k = 1, taper = 1, seed = 0 }) {
    const P = (this.pool ||= {})[kind] ||= []; let m = P.pop();
      if (!m) { m = new T.Mesh(this.quad, new T.ShaderMaterial({ vertexShader: RV, fragmentShader: RF, uniforms: { ...D, uA: V(new T.Vector3()), uB: V(new T.Vector3()), uR: V(0), uTa: V(1), uK: V(1),
      uTime: this.t, uGrime: U.uGrime, uSeed: V(0) }, defines: { KIND: { beam: 0, shell: 1, meteor: 2, breath: 3 }[kind] }, side: T.DoubleSide, ...PREMUL, depthTest: false })); m.frustumCulled = false; m.name = 'fx_ray';
      } const u = m.material.uniforms; u.uA.value.set(...a); u.uB.value.set(...b); u.uR.value = r; u.uTa.value = taper; u.uK.value = k; u.uSeed.value = seed % 7 * .137; m.visible = true;
      (this.post.fine || this.post.fx).add(m);
    const o = { m, set(a, b) { u.uA.value.set(...a); u.uB.value.set(...b); }, get k() { return u.uK.value; }, set k(v) { u.uK.value = v; m.visible = v > .002; }, get r() { return u.uR.value;
      }, set r(v) { u.uR.value = v; }, stop: () => { if (!m.parent) return; m.parent.remove(m); P.push(m); this.L = this.L.filter(q => q !== o); } }; this.L.push(o); return o;
  }
  melt({ w = .34 } = {}) {
    const S = this.M, me = this; let last = null, len = 0, n = 0; return {
      cut() { last = null; }, to(p, nn, wd = w, soil = 0) {
        if (S.full) return; p = mad(p, nn, .012); if (last) { const d = sub(p, last.p), l = Math.hypot(...d); if (l < .10) return;
          if (l > 2.2 || dot(nn, last.n) < .8 || Math.abs(dot(d, nn)) > .12 + l * .12) last = null; else { const s = unit(cross(nn, d)); len += l;
          if (!last.v) { const q = [last.p, len - l]; last.v = [-1, 1].map(e => S.v(mad(mad(last.p, s, e * wd * 1.25), unit(d), -wd * .6), [len - l - wd * .6, e * 1.25, me.t.value, wd], [.9, soil, 0, 0]));
          const w2 = [-1, 1].map(e => S.v(mad(q[0], s, e * wd * 1.25), [q[1], e * 1.25, me.t.value, wd], [0, soil, 0, 0])); S.quad(last.v[0], last.v[1], w2[0], w2[1]); last.v = w2; }
          const v = [-1, 1].map(e => S.v(mad(p, s, e * wd * 1.25), [len, e * 1.25, me.t.value, wd], [0, soil, 0, 0])); S.quad(last.v[0], last.v[1], v[0], v[1]); last = { p, n: nn, v }; S.flush(); return;
          } } last = { p, n: nn, v: null }; n++;
      }
    };
  }
  // 枝分かれしながら面を伝うひび。上へ行くほど斜めにそれ、枝ほど細く短い
  // keep = はじめの向きへ戻る強さ（地面の裂け目は大きく、うろうろさせない）、fork = 枝の出やすさ、lift = 越えられる段差 m（縁石など）
  crack({ p, n, ray, size = 3, seed = 1, t = 0, w = .018, up = null, speed = 6 + size * 2, keep = .05, fork = .20, lift = .12 }) {
    const S = this.K, r = rng(seed), st = this.t.value + t, a = Math.abs(n[2]) > .9 ? [1, 0, 0] : unit(cross([0, 0, 1], n)), b = cross(n, a), J = [[p, up ?? r() * 6.283, size, w, 0, 0]]; let made = 0;
    while (J.length && made < 14 && !S.full) {
      let [q, an, L, wd, s0, dp] = J.shift(), s = 0, pv = null, turn = 0; const ph = r() * 9, a0 = an; made++;
      while (s < L && !S.full) {
        const h = .10 + r() * .16; turn += (r() - .5) * 1.1 - turn * .25; an += turn * .55 + (r() < .12 ? (r() - .5) * 1.7 : 0) + (a0 - an) * keep;
          const d = [0, 1, 2].map(i => a[i] * Math.cos(an) + b[i] * Math.sin(an)), q1 = mad(q, d, h), o = mad(q1, n, lift), hit = ray({ x: o[0], y: o[1], z: o[2] }, { x: -n[0], y: -n[1], z: -n[2] }, lift * 2),
          dz = hit ? lift - hit.t : 0; if (!hit || hit.tree || dot(hit.n, n) < (lift > .2 ? .9 : .97) || lift < .2 && Math.abs(dz) > .03) break; const q2 = lift > .2 ? mad(q1, n, dz) : q1;
          if (Math.abs(dz) > .05) pv = null;
        const e = unit(cross(n, d)), k = Math.max(.12, 1 - s / L) * (dp ? 1 : Math.min(1, .15 + s / 1.6)), ww = wd * (.35 + .65 * k) * 3,
          at = q => [-1, 1].map(z => S.v(mad(mad(q[0], n, .010), e, z * ww), [s0 + q[1], z, st, ww], [speed, ph, 0, 0])); if (!pv) pv = at([q, s]); s += h; const v = at([q2, s]);
          S.quad(pv[0], pv[1], v[0], v[1]); pv = v; q = q2;
          if (dp < 3 && r() < fork && L - s > .4) J.push([q, an + (r() < .5 ? -1 : 1) * (.5 + r() * .8), (L - s) * (.35 + r() * .45), wd * .62, s0 + s, dp + 1]);
      }
    } S.flush();
  }
  erase(p, r) { this.M.erase(p, r); this.K.erase(p, r); }
  update(dt) { this.t.value += dt; }
  clear() { for (const o of [...this.L]) o.stop(); this.M.clear(); this.K.clear(); }
}

// 夜の外灯のにじみ（../glow.js）は場面の側で描くので、あとから重ねる煙は、外灯の後ろにあるものまでにじみを隠してしまう。隠れた分を、外灯より手前の煙の濃さだけ弱めて、
// 煙の上に描き直す。煙やほこりの中では、散った光が広くにじむ
const HV = /* glsl */`attribute vec3 aP; attribute float aT; uniform float uS; varying vec2 vQ; varying float vF, vZ; void main(){ vQ=position.xy*2.4; vec4 e=viewMatrix*vec4(aP,1.); float d=length(e.xyz);
 vF=smoothstep(160.,50.,d)*aT; e.xyz*=1.-min(.35,d*.2)/max(d,.4); e.xy+=vQ*uS*(1.+d*.012); vZ=-e.z; gl_Position=projectionMatrix*e; }`;
const HF = /* glsl */`precision highp float; ${DEPTH} uniform float uK; uniform sampler2D uFx; varying vec2 vQ; varying float vF, vZ; void main(){ float r=length(vQ), z=soft(vZ,.3); if(r>2.4||z<=0.) discard;
 float a=(max(.050/(r*r*9.+.075)-.0055,0.)*smoothstep(1.,.35,r)+.16*exp(-r*r*7.))+.055*exp(-r*r*1.1)*smoothstep(2.4,1.2,r);
 gl_FragColor=vec4(vec3(1.,.83,.60)*a*uK*vF*z*clamp(texture2D(uFx,gl_FragCoord.xy*uPxF).a,0.,1.),0.); }`;
export class Halo {
  constructor(post, map) {
    const g = this.src = map.glow, G = new T.InstancedBufferGeometry(); this.i = 0; if (!g?.n || !post?.fine) return; const s = g.o.geometry, u = g.m.uniforms; G.setIndex(s.index);
    for (const k of ['position', 'aP']) G.setAttribute(k, s.attributes[k]); this.T = new T.InstancedBufferAttribute(new Float32Array(g.n), 1); this.T.setUsage(T.DynamicDrawUsage); G.setAttribute('aT', this.T);
    G.instanceCount = g.n; const o = this.o = new T.Mesh(G, new T.ShaderMaterial({ uniforms: { ...D, uS: u.uS, uK: u.uK }, vertexShader: HV, fragmentShader: HF, ...PREMUL }));
    o.frustumCulled = false; o.visible = false; o.name = 'fx_halo'; post.fine.add(o);
  }
  // 目から外灯までの線をさえぎる煙の濃さを掛け合わせる（1 コマに外灯の 1/8 ずつ）
  update(cam, smoke, all) {
    const o = this.o; if (!o || !smoke?.buf || !smoke.W) return; const m = smoke.g.instanceCount || 0; if (!(o.visible = all || this.src.o.visible && m > 0)) return;
    const P = this.src.o.geometry.attributes.aP.array, A = this.T.array, B = smoke.buf.array, W = smoke.W, e = cam.position; this.i = (this.i + 1) % 8;
    for (let i = 0; i < A.length; i++) {
      if (i % 8 !== this.i) continue; const x = P[i * 3] - e.x, y = P[i * 3 + 1] - e.y, z = P[i * 3 + 2] - e.z, L = Math.hypot(x, y, z); let t = 1; if (L > 160) { A[i] = 0; continue; }
      for (let k = 0; k < m && t > .02; k++) {
        const b = k * 16, l = B[b + 5]; if (l < 0) continue; const w = (l + Math.floor(B[b + 4])) * 4, s = B[b + 3], X = B[b] - e.x, Y = B[b + 1] - e.y, Z = B[b + 2] + W[w + 1] * s - e.z,
          c = (X * x + Y * y + Z * z) / L; if (c < .3 || c > L) continue; const q = (X * X + Y * Y + Z * Z - c * c) / (W[w + 2] * W[w + 3] * s * s); if (q < 1) t *= 1 - .9 * B[b + 11] * (1 - q);
      } A[i] = A[i] > 0 ? A[i] + (t - A[i]) * .35 : t;
    } this.T.needsUpdate = true;
  }
  clear() { if (this.o) { this.o.visible = false; this.T.array.fill(0); } }
}
