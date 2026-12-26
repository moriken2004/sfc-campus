// 爆発の衝撃波と、炎の上の熱のゆらぎ
//   const shock = new Shock(post);   毎コマ  shock.update(dt, cam)
//   shock.wave({ p, v: 340, r: 90, power: 1, humid: .5 })   p から球の形に広がる。r = 消えるまでの半径 m、power = 強さ（1 で、壁を破る爆発くらい）、humid = 湿り気（0〜1。白い膜の濃さ）
//        1) 球の縁で背景がゆがむ（空気の密度の段で光が曲がる）  2) 縁のすぐ内側に、湿った空気が一瞬だけ白くけむる  3) 地面や壁の上を、砂ぼこりの線が走る
//   const h = shock.haze({ p, r: 1.2, h: 4, k: 1 })         p = 炎の根元、r = 太さ、h = 高さ、k = 強さ。 h.move(p, r, h)  h.k = …  h.stop()
import * as T from '../../lib/three.module.min.js';
import { U, FIRE } from '../uber.js';
import { D, DEPTH, PREMUL, ADD } from './post.js';

const VS = 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z=min(gl_Position.z,gl_Position.w*.99999); }';
// 視線と球の交わり: b = 中心からいちばん近い所までの距離、tc = そこまでの長さ、dS = 写っている面までの長さ
const RAY = /* glsl */`${DEPTH} varying vec3 vW; uniform vec3 uC; uniform float uR, uA, uW;
vec3 rd, pc; float tc, b, dS;
void ray(){ rd=normalize(vW-cameraPosition); vec3 oc=uC-cameraPosition; tc=dot(oc,rd); pc=rd*tc-oc; b=length(pc); dS=eyeZ(gl_FragCoord.xy)/max(-(viewMatrix*vec4(rd,0.)).z,.05); }
`;
const F_WAVE = /* glsl */`${RAY}
// 密度の段をくぐるときの曲がり。球の縁（b が半径に近い所）ほど、斜めにくぐるので大きく曲がる。前の面と後ろの面の差し引きなので、球の内側はほとんど曲がらない
float bend(float R,float w){ return smoothstep(R+w*.7,R-w*.9,b)*b/sqrt(max(R*R-b*b,0.)+R*w*2.); }
void main(){ ray(); float s=sqrt(max(uR*uR-b*b,0.)), n=tc-s, f=tc+s, m=max(uW*1.5,.4), R2=uR-uW*2.4;
 float vis=(n>0.?smoothstep(-m,m,dS-n):0.)+(f>0.?smoothstep(-m,m,dS-f):0.), a=(bend(uR,uW)-(R2>0.?.92*bend(R2,uW*1.8):0.))*vis*uA; if(abs(a)<1e-5) discard;
 gl_FragColor=vec4(-(viewMatrix*vec4(pc/max(b,1e-3),0.)).xy*a,abs(a)/max(tc,.5),abs(a)); }`;
const F_VEIL = /* glsl */`${RAY} uniform sampler2D uGrime; ${FIRE}
uniform vec3 uSunC, uSunD, uAmbU, uAmbD, uDust; uniform vec4 uHaze; uniform float uHum, uLine, uSd;
// (r² - ρ²) を視線に沿って足し合わせた値。これを 3 つ組み合わせると、内と外へなめらかに消える殻になる（縁に筋が出ない）
float len(float r){ float a=r*r-b*b; if(a<=0.||r<=0.) return 0.; float q=sqrt(a), t0=max(0.,tc-q)-tc, t1=min(dS,tc+q)-tc; return t1>t0?a*(t1-t0)-(t1*t1*t1-t0*t0*t0)/3.:0.; }
// 立体のむら（格子の値をなめらかにつなぐ。3 段）
float hs(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p), f=p-i; f*=f*(3.-2.*f); vec2 e=vec2(0.,1.);
 vec4 a=mix(vec4(hs(i),hs(i+e.xyx),hs(i+e.xxy),hs(i+e.xyy)),vec4(hs(i+e.yxx),hs(i+e.yyx),hs(i+e.yxy),hs(i+e.yyy)),f.x); a.xy=mix(a.xz,a.yw,f.y); return mix(a.x,a.y,f.z); }
float nz(vec3 p){ return vn(p)*.54+vn(p*2.13+7.)*.29+vn(p*4.4+3.)*.17; }
void main(){ ray(); vec3 c=vec3(0.); float a=0.;
 if(uHum>.002){      // 湿った空気の膜: 縁の内側の、圧力が下がった層。視線が通る長さで濃くなるので、縁に近いほど白い
  float A=uR-uW*.4, B=uR*.92-uW, C=max(uR*.70-uW*2.,.1), k=(A*A-B*B)/max(B*B-C*C,1e-3), path=max(0.,len(A)-(1.+k)*len(B)+k*len(C))/max(A*A-B*B,1e-3);
  if(path>0.&&B>C){ vec3 P=cameraPosition+rd*max(tc-sqrt(max(uR*uR-b*b,0.)),0.)-uC, u=normalize(P+1e-4);
   a=1.-exp(-path/uR*uHum*mix(.42,1.,clamp(uAmbU.y*uExp*4.,0.,1.))*mix(.30,1.30,smoothstep(.30,.72,nz(u*vec3(3.4,3.4,7.)+uSd))));      // 夜は目立ちすぎるので、うすく
   vec3 f=uFlN>0?fireLit(uC+P,-u,1.):vec3(0.); f=mix(vec3(dot(f,vec3(.3,.6,.1))),f,.55)*.09;      // 火の玉の光は、薄い膜をほとんど通り抜ける
   c=a*.80/3.14159*(uSunC*(.42+.38*max(0.,dot(u,uSunD)))+mix(uAmbD,uAmbU,.62+.3*u.z)+f); } }
 if(uLine>.002&&dS<2e3){      // 面の上を走る線: 衝撃波が通った所で、砂ぼこりが浮く
  vec3 P=cameraPosition+rd*dS; float e=length(P-uC)-uR, i=max(-e,0.);
  if(e<uW*1.5){ float o=(exp(-i/(1.1+uR*.045))*.80+exp(-i/(4.+uR*.12))*.18)*uLine*smoothstep(uW*1.2,-uW*.4,e)*smoothstep(.45,1.05,nz(P*.9+uSd)*.9+nz(P*3.1)*.6);
   c=c*(1.-o)+o*uDust/3.14159*(uSunC*(.35+.4*max(uSunD.z,0.))+mix(uAmbD,uAmbU,.8)+(uFlN>0?fireLit(P,vec3(0.,0.,1.),1.):vec3(0.))); a+=o-a*o; } }
 if(a<.003) discard; gl_FragColor=vec4(c*exp(-min(dS,max(tc,0.))*uHaze.w),a); }`;
const V_HAZE = `uniform vec4 uH; varying vec2 vQ; varying float vZ;
void main(){ vec3 o=(modelMatrix*vec4(0.,0.,0.,1.)).xyz, e=cameraPosition-o; vec2 s=normalize(vec2(-e.y,e.x)+1e-5); vQ=vec2(position.x,position.y*.5+.5);
 vec4 m=viewMatrix*vec4(o+vec3(s*vQ.x*uH.x*1.9,vQ.y*uH.y),1.); vZ=-m.z; gl_Position=projectionMatrix*m; }`;
const F_HAZE = /* glsl */`${DEPTH} uniform sampler2D uGrime; uniform vec4 uH; uniform float uTm; varying vec2 vQ; varying float vZ;
// 熱い空気のむら（上へ流れる）。光は、むらの濃さの傾きの向きへ曲がる
float M(vec2 p){ return texture2D(uGrime,vec2(p.x*.31,p.y*.16-uTm*.34)).b*.50+texture2D(uGrime,vec2(p.x*.74+.3,p.y*.41-uTm*.83)).r*.32+texture2D(uGrime,vec2(p.x*1.7+.7,p.y*.95-uTm*1.7)).g*.18; }
void main(){ float x=vQ.x*1.9, y=vQ.y, k=exp(-x*x*.95)*smoothstep(1.,.72,abs(vQ.x))*smoothstep(0.,.10,y)*smoothstep(1.,.40,y)*uH.w*soft(vZ,.5)*smoothstep(.6,2.,vZ); if(k<.004) discard;
 vec2 p=vec2(x*uH.x*1.6+uH.z,y*uH.y), e=vec2(.10,0.), g=vec2(M(p+e)-M(p-e),M(p+e.yx)-M(p-e.yx)); gl_FragColor=vec4(clamp(g*k*.030,-.012,.012)*min(1.,9./vZ+.25),k/vZ,k); }`;

const P3 = p => p.isVector3 ? p.clone() : Array.isArray(p) ? new T.Vector3(...p) : new T.Vector3(p.x, p.y, p.z), V = v => ({ value: v });
export class Shock {
  constructor(post) {
    this.post = post; this.n = 0; const ball = new T.IcosahedronGeometry(1.06, 4), quad = new T.BufferGeometry();
    quad.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    const mesh = (name, s, g, f, u, o) => {
      const m = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: { ...U, ...D, ...u }, side: T.BackSide, ...o }));
      m.name = name; m.frustumCulled = m.visible = false; s?.add(m); return m;
    };
    this.W = Array.from({ length: 5 }, (_, i) => {      // 衝撃波は同時に 5 つまで、ゆらぎは 8 つまで。作っておいて使い回す
      const u = { uC: V(new T.Vector3()), uR: V(0), uA: V(0), uW: V(.5), uHum: V(0), uLine: V(0), uSd: V(i * 17.3), uDust: V(new T.Vector3()) };
      const a = mesh('wave', post?.warp, ball, F_WAVE, u, ADD), b = mesh('veil', post?.fx, ball, F_VEIL, u, PREMUL); b.renderOrder = -3; return { u, a, b, on: false };
    });
    this.H = Array.from({ length: 8 }, (_, i) => {
      const u = { uH: V(new T.Vector4(1, 4, i * 3.7, 0)), uTm: V(0) }; return { u, a: mesh('haze', post?.warp, quad, F_HAZE, u, { ...ADD, vertexShader: V_HAZE, side: T.DoubleSide }), on: false, k: 0, want: 0 };
    });
  }
  wave({ p, v = 340, r = 90, power = 1, humid = .5, dust = [.42, .38, .32] }) {
    const w = this.W.find(w => !w.on) || this.W.reduce((a, b) => a.t > b.t ? a : b); Object.assign(w, { on: true, t: 0, v, r, power, humid }); w.u.uC.value.copy(P3(p)); w.u.uDust.value.set(...dust); return w;
  }
  haze({ p, r = 1.2, h = 4, k = 1 }) {
    const s = this.H.find(s => !s.on) || this.H[0], id = s.id = ++this.n, H = s.u.uH.value, me = f => (...a) => { if (s.id === id) f(...a); };
    Object.assign(s, { on: true, k: 0, want: k }); H.x = r; H.y = h; s.a.position.copy(P3(p));
    return { move: me((p, r, h) => { if (p) s.a.position.copy(P3(p)); if (r) H.x = r; if (h) H.y = h; }), set k(v) { if (s.id === id) s.want = v; }, stop: me(() => { s.want = 0; }) };
  }
  update(dt, cam) {
    if (!this.post) return; const px = 2 * Math.tan(cam.fov * Math.PI / 360);
    for (const w of this.W) if (w.on) {
      w.t += dt; const u = w.u, P = w.power, R = .5 + w.v * w.t, f = Math.max(0, 1 - R / w.r), z = w.r * .46; if (f <= 0) { w.on = w.a.visible = w.b.visible = false; continue; }
      const th = .28 + .16 * Math.cbrt(P) + R * .011 + Math.min(1.4, w.v * dt * .18); u.uR.value = R; u.uW.value = Math.min(th, R * .3);      // 縁の厚み。1 コマに進む分だけ、ぶれて太くなる
      u.uA.value = .013 * P ** .6 * (9 / (R + 7)) * Math.sqrt(f * Math.min(1, u.uW.value / 1.6)) / px * Math.min(1, R / 2);      // 弱まり方: 半径に反比例
      // 白い膜は、火の玉の外まで進んでから出る（圧力が下がって初めて、湿り気が水の粒になる）。離れて見たときだけ（膜が目の前まで来て、画面全体が曇るのを防ぐ）
      const far = T.MathUtils.smoothstep(cam.position.distanceTo(u.uC.value) / R, 1.05, 1.75); u.uHum.value = w.humid * P ** .2 * 1.2 * far * Math.min(1, Math.max(0, (R - 9) / 12)) * Math.max(0, 1 - (R / z) ** 2);
      u.uLine.value = Math.min(1, .75 * P ** .5 * 14 / (R + 8)) * f;
      for (const o of [w.a, w.b]) { o.position.copy(u.uC.value); o.scale.setScalar(R + th * 2); o.visible = true; } w.b.visible = u.uHum.value > .002 || u.uLine.value > .002;
    }
    for (const s of this.H) if (s.on) { s.k += (s.want - s.k) * (1 - Math.exp(-dt * 2.5)); s.u.uTm.value += dt; s.u.uH.value.w = s.k; s.on = s.want > 0 || s.k >= .01; s.a.visible = s.on && s.k > .01; }
  }
  clear() { for (const w of this.W) w.on = w.a.visible = w.b.visible = false; for (const s of this.H) { s.on = s.a.visible = false; s.k = 0; } }
}
