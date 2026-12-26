// 火花・火の粉・灰・砂つぶ・水滴。放つときの位置と速さだけを渡し、あとは GPU が、重さと空気の抵抗（速さの 2 乗）を入れた式で「いまの位置」を出す
//   const sparks = new Sparks(post, { quality });   毎コマ  sparks.update(dt, cam, map)
//   sparks.burst({ p, n, v, spread, dir, life, size, kind, heat, delay, … })
//     kind  'spark' 火花（速さの向きにのびる光の線。地面と壁で跳ねる）/ 'ember' 火の粉（風と熱気に乗って舞い、冷めて消える）/ 'ash' 灰（ひらひら落ちる）
//           'grit' 砂つぶ・かけら（跳ねて止まる）/ 'drop' 水滴
//     p     中心 [x,y,z]。r を付けると、その半径の玉の中から出る        n  個数
//     v     速さ m/s（数か [遅い, 速い]）   dir  向き（既定は上）      spread  向きのひらき（0 = まっすぐ、1 = 半球、2 = 全方向。既定 2）
//     life  秒（数か [短い, 長い]）         size 直径 m（数か [小, 大]） delay 出るまでの秒（数か [早い, 遅い]）
//     heat  熱さ。1 = その種類のふつう（火花 2300 K、火の粉 1620 K）。100 より大きい値は K とみなす
//     clump 0〜1。かたまって飛ぶ粒の割合（既定 .5。爆発の、筋に分かれた飛び散り）   fork 0〜1。先ではじけて枝分かれする火花の割合（鉄を削る火花。既定 .08）
//     color 灰・砂つぶの色（線形の反射率 [r,g,b]）  rise 熱気で昇る速さ m/s  floor 床の高さ（省くと、上から見た高さの地図か、屋根の下なら col.floor）
//     wall  false にすると壁を調べない   seed 乱数の種（同じ種なら同じ飛び散り方）
//   const j = sparks.jet({ …burst と同じ, rate })  出続ける（rate 個/秒）。 j.move(p, dir)  j.rate = …  j.stop()
//   sparks.clear()
import * as T from '../../lib/three.module.min.js';
import { U, SHADOW, FIRE } from '../uber.js';
import { D, DEPTH, PREMUL } from './post.js';

// 種類ごとの既定。c = 抵抗の係数 × 直径（空気と粒の重さの比から: .75·Cd·1.2/ρ）、e = 跳ね返り、T = 温度 K、rise = 熱気で昇る速さ
const KIND = {
  spark: { id: 0, size: [.003, .009], v: [6, 32], life: [.5, 2.2], T: 2300, c: 5.8e-4, e: .42, rise: 0, col: [.5, .5, .5], fork: .08 },
  ember: { id: 1, size: [.006, .020], v: [2, 9], life: [2, 6.5], T: 1620, c: 2.2e-2, e: 0, rise: 2.2, col: [.045, .038, .032] },
  ash: { id: 2, size: [.010, .036], v: [2, 8], life: [5, 12], T: 0, c: 9e-2, e: 0, rise: .9, col: [.21, .20, .19] },
  grit: { id: 3, size: [.007, .045], v: [3, 13], life: [3.5, 7], T: 0, c: 2.6e-4, e: .30, rise: 0, col: [.34, .32, .29] },
  drop: { id: 4, size: [.003, .008], v: [3, 9], life: [1.2, 2.5], T: 0, c: 4.5e-4, e: 0, rise: 0, col: [.6, .7, .75] }
};

// 1 粒の値: aP 出た所と時刻 / aV 速さと寿命 / aK 直径・種類＋乱数・温度（千 K）・抵抗 / aF 床の高さ・（火花と砂つぶ: 天井の高さ・壁までの距離・壁の向き ｜ 火の粉と灰: 昇る速さ・−1・天井の高さ）/ aC 色と跳ね返り
const VS = /* glsl */`${DEPTH}
attribute vec4 aP, aV, aK, aF, aC; uniform highp float uT, uShut, uWind; uniform vec2 uRes; uniform sampler2D uTop, uHt; uniform vec4 uTopBox;
flat varying vec4 vA, vB, vC, vQt; varying vec2 vP; varying float vZ;
const float G=9.8, TAU=1.6;
float h1(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float top(vec2 t){ return texelFetch(uTop,ivec2(clamp(t,0.,.9999)*vec2(textureSize(uTop,0))),0).r; }
// 抵抗を入れた飛び方。初めの向きへ ln(1+c·v·t)/c 進み、下へは終わりの速さ sqrt(g/c) に近づきながら落ちる。w = そのときの速さ
vec3 fly(vec3 p,vec3 v,float c,float t,out vec3 w){ float s=length(v), k=1.+c*s*t, vt=sqrt(G/c), a=G*t/vt, e=exp(-2.*a);
 w=v/k-vec3(0.,0.,vt*(1.-e)/(1.+e)); return p+v/max(s,1e-4)*log(k)/c-vec3(0.,0.,vt*vt/G*(a+log((1.+e)*.5))); }
// その場所で降り立つ面の高さ。上から見た高さの地図は棟の屋根も含むので、もともと屋根より上から来た粒だけが屋根に乗る
float land(vec2 p,float z0,float z){ if(aF.x>-900.) return aF.x; vec2 t=(p-uTopBox.xy)/uTopBox.zw; if(min(t.x,t.y)<0.||max(t.x,t.y)>1.) return z0-2.;
 float g=textureLod(uHt,t,0.).r, h=top(t); return h-g<.35||(z0>h-.1&&z>h-.4)?h:g; }
bool roof(vec2 p,float z){ return top((p-uTopBox.xy)/uTopBox.zw)>z-.2; }
// 高さ h に落ちるまでの秒（抵抗の無い式の答えから、4 回で合わせる）
float hit(vec3 p,vec3 v,float c,float h){ float b=v.z/G, t=b+sqrt(max(0.,b*b+2.*(p.z-h)/G))+.004;
 for(int i=0;i<4;i++){ vec3 w; float z=fly(p,v,c,t,w).z-h; t=max(t-z/min(w.z,-.4),.0005); } return t; }
void main(){
 gl_Position=vec4(2.,2.,2.,1.); float t=uT-aP.w; if(t<0.||t>=aV.w) return;
 float kd=floor(aK.y), sd=fract(aK.y), r1=h1(sd*517.3+1.7), r2=h1(sd*911.7+4.1), r3=h1(sd*331.9+7.3), c=aK.w, k=t/aV.w, roll=t;
 vec3 air=vec3(1.1,.5,0.)*.55*uWind, p0=aP.xyz, v0=aV.xyz, q, w;
 if(kd==1.||kd==2.){      // 火の粉と灰: 風と昇る熱気に乗り、近くの粒どうしは同じ渦に巻かれる
  vec3 up=vec3(0.,0.,aF.y); q=fly(p0,v0-air-up,c,t,w)+air*t+up*TAU*(1.-exp(-t/TAU)); w+=air+up*exp(-t/TAU); float A=(kd==1.?.62:.40)*(1.-exp(-t*.9));
  vec3 s=q*.85-vec3(0.,0.,t*.7), a=vec3(s.y*1.3+s.z*.9+t*1.1,s.z*1.2+s.x*1.1+t*1.3+2.,s.x*1.4+s.y*.8+t*.9+4.);
  vec3 b=vec3(s.z*2.9+t*2.3+r1*5.,s.x*2.7+t*2.9+r2*5.,s.y*3.1+t*2.1+r3*5.);
  q+=(sin(a)+.45*sin(b))*vec3(1.,1.,.6)*A; w+=(cos(a)*1.2+cos(b)*1.1)*A; float H=land(q.xy,p0.z,q.z)+.006; if(q.z<H){ q.z=H; w=vec3(0.); roll=0.; }
  if(q.z>aF.w-.03&&roof(q.xy,aF.w)){ q.z=aF.w-.03; w.z=0.; }
 } else {
  vec3 p=p0, v=v0-air*.3; float s0=0., h=land(p.xy,p.z,p.z), th=1e3; if(p.z<h+.01) p.z=h+.01;
  for(int i=0;i<3;i++){ th=hit(p,v,c,h); vec3 g=fly(p,v,c,th,w); h=land(g.xy,p0.z,max(g.z,h)); } th=hit(p,v,c,h);
  float tw=1e3; vec3 n=vec3(cos(aF.w),sin(aF.w),0.);
  if(aF.z>0.){ float s=max(length(v),1e-3), ce=max(length(v.xy)/s,1e-3); tw=(exp(min(c*aF.z/ce,8.))-1.)/(c*s); }      // 壁に着くまでの時間は、進んだ距離の式を逆に解いて出す
  if(aF.y<900.&&v.z>0.){ float b=v.z/G, d=b*b-2.*(aF.y-p.z)/G; if(d>0.){ float tc=b-sqrt(d);      // 天井
   for(int i=0;i<3;i++){ float z=fly(p,v,c,tc,w).z-aF.y; tc-=z/max(w.z,.4); } if(tc>0.&&tc<tw&&w.z>0.){ tw=tc; n=vec3(0.,0.,-1.); } } }
  if(tw<min(th,t)){ vec3 g=fly(p,v,c,tw,w); if(n.z<-.5?roof(g.xy,aF.y):g.z<top((g.xy-n.xy*.6-uTopBox.xy)/uTopBox.zw)+.05){      // 壁の上を越えるとき、天井の外へ出たときは当たらない
    p=g+n*.01; v=(w-n*dot(w,n)*1.35)*mix(.35,.6,r1)+vec3(r2-.5,r3-.5,r1-.3)*length(w)*.22; s0=tw; h=land(p.xy,p0.z,p.z); th=hit(p,v,c,h); } }
  float e=aC.a, tt=t-s0; if(tt<th) q=fly(p,v,c,tt,w); else if(e<=0.) return;
  else {      // 着いたあと: 4 回まで跳ねて、止まる
   q=fly(p,v,c,th,w); q.z=h; float a=tt-th, vz=min(-w.z,16.)*e*mix(.55,1.25,r2); bool go=true;
   vec2 vh=w.xy*mix(.35,.7,r3)+vec2(r1-.5,r2-.5)*min(length(w),12.)*.34;
   for(int i=0;i<4;i++){ vec2 n=q.xy+vh*(2.*vz/G); float hn=land(n,p0.z,h+.6), d=max((vz+sqrt(max(0.,vz*vz+2.*G*(h-hn))))/G,1e-3);
    if(a<d){ q=vec3(q.xy+vh*a,h+vz*a-.5*G*a*a); w=vec3(vh,vz-G*a); go=false; break; } a-=d; q=vec3(q.xy+vh*d,hn); h=hn; vz*=e*.95; vh*=.52; }
   if(go){ w=vec3(0.); roll=t-a; q.z=h; } } }
 // 画面の上での形: 開いている間に動いた分だけのびた線。細いときは 1 画素強の幅で描き、その分だけ薄くする
 float sz=aK.x, sh=uShut*(kd==0.?1.:.55); vec3 m1=(viewMatrix*vec4(q,1.)).xyz, m0=(viewMatrix*vec4(q-w*sh,1.)).xyz; if(m1.z>-.16) return; m0.z=min(m0.z,-.12);
 float s=sz/(uPix*-m1.z), W=max(s,kd==0.?1.25:1.4); if(s>90.) return;
 vec2 F=vec2(projectionMatrix[0][0],projectionMatrix[1][1])*uRes*.5, a=m1.xy/-m1.z*F, b=m0.xy/-m0.z*F, d=a-b; float L=min(length(d),900.); d=L>.01?normalize(d):vec2(1.,0.);
 vP=position.xy*vec2(L*.5+W*.5+1.,W*.5+1.); vec4 cp=projectionMatrix*vec4(m1,1.);
 gl_Position=vec4(((a+b)*.5+d*vP.x+vec2(-d.y,d.x)*vP.y)/(uRes*.5)*cp.w,cp.zw); vZ=-m1.z; vA=vec4(L*.5,W*.5,s,kd); vB=vec4(q,k);
 // 温度: 火花は飛ぶうちに冷め（小さいほど早い）、火の粉はちらちらしながら消えていく
 float cool=kd==0.?mix(1.,mix(.44,.68,r3*min(1.,sz/.007)),pow(k,.7)):kd==1.?mix(1.,.72,k*k)*(1.+.055*sin(t*(7.+9.*r1)+r2*40.)+.03*sin(t*23.+r3*30.)):1.;
 vC=vec4(aC.rgb,300.+(aK.z*1000.-300.)*cool);
 float g=r1*6.28+roll*(kd==3.?mix(6.,26.,r2):mix(1.5,6.,r2)), dz=vZ+(viewMatrix*vec4(p0,1.)).z;      // 回り方。火花と水滴では、煙の後ろにいる度合いを入れる
 vQt=kd==0.||kd==4.?vec4(0.,0.,0.,smoothstep(-.6,.8,dz/(.5+.25*length(q-p0)))):vec4(normalize(vec3(r1,r2,r3)-.5+1e-3)*sin(g*.5),cos(g*.5)); }`;

const FS = /* glsl */`${DEPTH} ${SHADOW} uniform sampler2D uGrime, uTop, uHt, uGnd, uFx; ${FIRE}
uniform vec3 uSunD, uSunC, uAmbU, uAmbD; uniform vec4 uTopBox, uHaze; uniform float uLamp; uniform vec2 uGlow;
flat varying vec4 vA, vB, vC, vQt; varying vec2 vP; varying float vZ;
float h1(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
vec3 rot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 wld(vec3 v){ return normalize((vec4(v,0.)*viewMatrix).xyz); }
// 熱い物の色と明るさ（プランクの式を 610・550・465 nm で）。1800 K の赤が 1。現像で白く飛びやすいので、色だけ 1 割低い温度で出す
vec3 hot(float t){ float q=t*.9; return vec3(1.,1.678*exp(-2573./q),3.885*exp(-7355./q))*exp(-23587.*(1./t-1./1800.)); }
// 光を出さない粒の色: 日ざし（影の地図つき）・空と地面の照り返し・街灯・炎。thin = 裏まで光が通る割合、dot_ = 形が見えないほど小さい粒（玉を平均した明るさにする）
vec3 lit(vec3 al,vec3 N,vec3 p,float thin,bool dot_){ vec2 t=clamp((p.xy-uTopBox.xy)/uTopBox.zw,0.,1.); vec4 g=texture2D(uGnd,t); float nl=dot_?.36:dot(N,uSunD);
 float z=texture2D(uHt,t).r, in_=texture2D(uTop,t).r>p.z+.5?mix(g.a,1.,.15):1.; vec3 lamp=g.rgb*g.rgb*vec3(2.45,2.05,1.50)*uLamp*exp(-max(0.,p.z-z)*.42);
 return al/3.14159*(uSunC*sunS(p)*(max(nl,0.)+thin*max(-nl,0.))+mix(uAmbD,uAmbU,N.z*.5+.5)*in_+lamp+(uFlN>0?fireLit(p,N,.35):vec3(0.))); }
// かけら: 箱を 4 か所欠いた立体に、光線を当てて形を出す。返り値は厚み（負なら外）
float chip(vec2 u,out vec3 n){ float z=1e3, b=-1e3; n=vec3(0.,0.,1.); vec3 s=vC.rgb*vec3(91.,77.,53.);
 for(int i=0;i<10;i++){ float g=float(i), sg=mod(g,2.)*2.-1.; vec3 m=g<2.?vec3(sg,0.,0.):g<4.?vec3(0.,sg,0.):g<6.?vec3(0.,0.,sg):normalize(vec3(h1(g*3.1+s.x),h1(g*5.7+s.y),h1(g*7.3+s.z))-.5);
  float r=g<6.?mix(.42,.80,h1(g*11.3+s.x*1.3)):mix(.50,.74,h1(g*2.9+s.y)), h; m=rot(vQt,m); h=(r-dot(m.xy,u))/m.z; if(m.z>1e-3){ if(h<z){ z=h; n=m; } } else if(m.z<-1e-3) b=max(b,h); }
 return z-b; }
void main(){ float kd=vA.w, L=vA.x, W=vA.y, s=vA.z, cov=clamp(W+.5-length(vec2(max(abs(vP.x)-L,0.),vP.y)),0.,1.);
 cov*=clamp((eyeZ(gl_FragCoord.xy)-vZ)/max(uPix*vZ*max(s,1.),.01)+.8,0.,1.); if(cov<.004) discard;
 // thin = 1 画素より細い分だけ薄く、mv = 動いた分だけ薄く、fade = 終わりぎわに消える
 float thin=min(1.,s/(W*2.)), mv=L>.25?min(1.,(s+.6)/(2.*L+s+.6)):1., fade=smoothstep(1.,kd==3.?.94:.80,vB.w), a=0.; vec3 c=vec3(0.);
 if(kd<1.5&&vC.a>700.){ vec3 e=hot(vC.a)*(kd==0.?uGlow.x:uGlow.y)*cov*thin; c=kd==0.?e*pow(mv,.55)*(.55+.45*smoothstep(-1.,.8,vP.x/max(L+W,1.)))*fade:e*mv; }
 if(kd>.5){ vec3 N=vec3(0.,0.,1.), al=vC.rgb; float k=cov*thin*mv*fade; vec2 u=vP/(W+.5); bool big=false;
  if(kd==3.){ if(s>2.6&&L<s*.8){ big=true; float w=chip(u,N); if(w<0.) discard; k=min(k,fade)*smoothstep(0.,2.2/s,w); al*=.75+.5*h1(dot(N,vec3(7.,13.,5.))); N=wld(N); } }
  else if(kd<2.5){ vec3 m=rot(vQt,vec3(0.,0.,1.)); N=wld(m);      // 灰と火の粉: 縁のぎざぎざな、薄い 1 枚
   if(s>2.2&&L<s){ big=true; vec3 l=rot(vec4(-vQt.xyz,vQt.w),vec3(u,-dot(m.xy,u)/(abs(m.z)<.12?.12:m.z))); float g=atan(l.y,l.x), r=.66+.20*sin(g*3.+vC.r*300.)+.12*sin(g*7.+vC.g*500.);
    k=min(k,fade)*smoothstep(0.,-2.5/s,length(l)-r); if(kd==1.) c*=smoothstep(0.,-.5,length(l)-r); } }
  if(kd==4.){ float q=h1(vC.r*917.+floor(vB.w*24.)); c+=(uHaze.rgb*1.2+uSunC*sunS(vB.xyz)*(.10+1.6*q*q*q*q*q*q))*k*.62; a=k*.5; }      // 水滴: 空の色と、日なたでのきらめき
  else { c+=lit(al,N,vB.xyz,kd==2.?.45:0.,!big)*k; a=k; } }
 // 霞と、煙の後ろにいる分の隠れ方
 float sm=1.-clamp(texture2D(uFx,gl_FragCoord.xy*uPxF).a,0.,1.)*(kd==0.||kd==4.?vQt.w:.5)*.96; c=mix(uHaze.rgb*a,c,exp(-vZ*uHaze.w)); gl_FragColor=vec4(c,a)*sm; }`;

const P3 = p => p.isVector3 ? [p.x, p.y, p.z] : Array.isArray(p) ? p : [p.x || 0, p.y || 0, p.z || 0], R2 = (a, d) => a === undefined ? d : Array.isArray(a) ? a : [a, a], S16 = Math.PI / 8;

export class Sparks {
  constructor(post, { quality = 'high', max } = {}) {
    const N = this.N = max || (quality === 'low' ? 6000 : 20000); this.post = post; this.t = 0; this.end = -1; this.head = this.used = 0; this.jets = []; this.sd = 1; this.glow = 1;
    const g = this.g = new T.InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0;
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.A = ['aP', 'aV', 'aK', 'aF', 'aC'].map(n => { const u8 = n === 'aC', b = new T.InstancedBufferAttribute(new (u8 ? Uint8Array : Float32Array)(N * 4), 4, u8);
      b.setUsage(T.DynamicDrawUsage); g.setAttribute(n, b); return b; });
    this.B = this.A.map(a => a.array); this.u = { uT: { value: 0 }, uShut: { value: 1 / 60 }, uRes: { value: new T.Vector2(1, 1) }, uGlow: { value: new T.Vector2(1, 1) } };
    this.m = new T.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: Object.assign({}, U, D, this.u), ...PREMUL });
    const o = this.o = new T.Mesh(g, this.m); o.name = 'sparks'; o.frustumCulled = o.visible = false; o.renderOrder = 5; post?.fine.add(o);
  }
  rnd() { let t = this.sd = this.sd + 0x6D2B79F5 | 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  // 屋根の下なら、足元の床と、頭の上の天井の高さ。空の下なら null（GPU が高さの地図を引く）
  under([x, y, z]) {
    const t = U.uTop.value?.image, b = U.uTopBox.value, c = this.map?.col; if (!t?.data || !c) return null;
    const i = Math.floor((x - b.x) / b.z * t.width), j = Math.floor((y - b.y) / b.w * t.height); if (i < 0 || j < 0 || i >= t.width || j >= t.height) return null;
    if (T.DataUtils.fromHalfFloat(t.data[j * t.width + i]) < z + .6) return null;
    const f = c.floor(x, y, z + .3, 40), h = c.ray?.({ x, y, z: z + .05 }, { x: 0, y: 0, z: 1 }, 40); return { f: f?.z, c: h ? z + .05 + h.t : 1e3 };
  }
  // まわりの壁: 横へ 16 方向に光線を出し、当たった所と、こちら向きの法線を覚えておく
  walls([x, y, z], far) {
    const c = this.map?.col; if (!c?.ray || !c.cells) return null; const W = [];
    for (let i = 0; i < 16; i++) {
      const a = (i + .5) * S16, dx = Math.cos(a), dy = Math.sin(a), h = c.ray({ x, y, z: z + .12 }, { x: dx, y: dy, z: 1e-4 }, far), k = h && h.n[0] * dx + h.n[1] * dy > 0 ? -1 : 1;
      W.push(h && !h.tree && Math.abs(h.n[2]) < .5 ? [x + dx * h.t, y + dy * h.t, h.n[0] * k, h.n[1] * k] : null);
    } return W.some(Boolean) ? W : null;
  }
  burst(o = {}) {
    const K = KIND[o.kind] || KIND.spark, id = K.id, n = Math.min(this.N, Math.round(o.n ?? 200)); if (!this.post || n <= 0) return; if (o.seed !== undefined) this.sd = o.seed * 7919 | 0;
    const p = P3(o.p || [0, 0, 0]), dir = P3(o.dir || [0, 0, 1]), l = Math.hypot(...dir) || 1, [dx, dy, dz] = dir.map(v => v / l);
    const v = R2(o.v, K.v), life = R2(o.life, K.life), size = R2(o.size, K.size), dl = R2(o.delay, [0, 0]), sp = o.spread ?? 2, r = o.r || 0;
    const heat = o.heat ?? 1, Tk = (heat > 100 ? heat : K.T * heat ** .35) / 1000, col = o.color || K.col, up = o.rise ?? K.rise, fork = id === 0 ? o.fork ?? K.fork : 0, R = () => this.rnd();
    const un = o.un !== undefined ? o.un : this.under(p), soft = id === 1 || id === 2, fl = o.floor ?? un?.f ?? -1e3, ce = un?.c ?? 1e3;
    const W = o.wall === false || o.jet || (id !== 0 && id !== 3) || n < 12 ? null : this.walls(p, Math.min(30, v[1] * life[1]));
    // 向きは、dir を軸にした円すいの中から。clump の割合だけ、いくつかの筋（向きと勢いが近い粒の集まり）に寄せる
    const a = Math.abs(dz) < .9 ? [-dy, dx, 0] : [0, -dz, dy], al = Math.hypot(...a), [ax, ay, az] = a.map(q => q / al), bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
    const u = [0, 0, 1], cone = u => {
      const c = 1 - sp * R(), s = Math.sqrt(Math.max(0, 1 - c * c)), g = R() * 6.2831853, x = Math.cos(g) * s, y = Math.sin(g) * s;
      u[0] = ax * x + bx * y + dx * c; u[1] = ay * x + by * y + dy * c; u[2] = az * x + bz * y + dz * c; return u;
    };
    const cl = o.clump ?? (sp >= .4 && n >= 40 && id !== 4 && !o.jet ? .5 : 0);
    const lobe = cl ? Array.from({ length: 6 + Math.floor(R() * 6) }, () => ({ d: cone([0, 0, 0]), k: .55 + R() * 1.05, w: (.10 + R() * .26) * 1.6 })) : null;
    const v0 = v[0], v1 = v[1] - v0, l0 = life[0], l1 = life[1] - l0, d0 = size[0], ds = Math.log(size[1] / d0), q = [0, 0, 0], vv = [0, 0, 0], back = o.back || 0;
    for (let i = 0; i < n; i++) {
      let k = 1; if (lobe && R() < cl) {
        const L = lobe[Math.floor(R() * R() * lobe.length)], w = L.w; for (let j = 0; j < 3; j++) u[j] = L.d[j] + (R() + R() + R() - 1.5) * w;
        const m = 1 / Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]); u[0] *= m; u[1] *= m; u[2] *= m; k = L.k;
      } else cone(u);
      const e = R(), s = (v0 + v1 * e * Math.sqrt(e)) * k, h = R(), d = d0 * Math.exp(ds * h * Math.sqrt(h)), lf = l0 + l1 * R(), c = K.c / d;
      const t0 = this.t + dl[0] + (dl[1] - dl[0]) * R() - back * R(), rr = r && r * Math.cbrt(R()); let wd = -1, wa = 0;
      for (let j = 0; j < 3; j++) { q[j] = p[j] + u[j] * rr; vv[j] = u[j] * s; }
      const w = W && W[(Math.floor(Math.atan2(u[1], u[0]) / S16) + 16) % 16]; if (w) {
        const nd = (u[0] * w[2] + u[1] * w[3]) / Math.sqrt(u[0] * u[0] + u[1] * u[1] + 1e-9); if (nd < -.05) { wd = Math.max(.02, ((w[0] - q[0]) * w[2] + (w[1] - q[1]) * w[3]) / nd); wa = Math.atan2(w[3], w[2]); }
      }
      this.put(q, t0, vv, lf, d, id, Tk * (.93 + .14 * R()), c, fl, soft ? up * (.55 + .9 * R()) : ce, wd, soft ? ce : wa, col, .7 + .6 * R(), K.e);
      if (fork && R() < fork) this.fork(q, u, s, d, c, t0, lf, Tk, fl, col, K);
    }
    this.flush();
  }
  // 先ではじける火花: 寿命の途中の位置と速さを GPU と同じ式で求め、そこから短い枝を 3〜6 本出す
  fork(p, u, s, d, c, t0, lf, Tk, fl, col, K) {
    const R = () => this.rnd(), t = lf * (.25 + .35 * R()), h = 1 + c * s * t, vt = Math.sqrt(9.8 / c), g = 9.8 * t / vt, f = Math.log(h) / c, w = s / h * .5;
    const e = [p[0] + u[0] * f, p[1] + u[1] * f, p[2] + u[2] * f - vt * vt / 9.8 * (g + Math.log((1 + Math.exp(-2 * g)) * .5))];
    for (let m = 3 + Math.floor(R() * 4); m > 0; m--) {
      const z = R() * 2 - 1, b = R() * 6.28, y = Math.sqrt(1 - z * z), k = 1.5 + R() * 4;
      this.put(e, t0 + t, [u[0] * w + Math.cos(b) * y * k, u[1] * w + Math.sin(b) * y * k, u[2] * w + z * k], .08 + R() * .22, d * .6, 0, Tk * 1.03, c * 1.6, fl, 1e3, -1, 0, col, 1, K.e);
    }
  }
  put(p, t0, v, life, size, id, Tk, c, floor, up, wd, wa, col, f, e) {
    const q = this.head * 4, B = this.B, P = B[0], V = B[1], K = B[2], F = B[3], C = B[4]; P[q] = p[0]; P[q + 1] = p[1]; P[q + 2] = p[2]; P[q + 3] = t0; V[q] = v[0]; V[q + 1] = v[1]; V[q + 2] = v[2]; V[q + 3] = life;
    K[q] = size; K[q + 1] = id + this.rnd() * .998; K[q + 2] = Tk; K[q + 3] = c; F[q] = floor; F[q + 1] = up; F[q + 2] = wd; F[q + 3] = wa;
    C[q] = Math.min(255, col[0] * f * 255); C[q + 1] = Math.min(255, col[1] * f * 255); C[q + 2] = Math.min(255, col[2] * f * 255); C[q + 3] = e * 255;
    if (this.from === undefined) { this.from = this.head; this.cnt = 0; } this.cnt++; this.head = (this.head + 1) % this.N; this.used = Math.max(this.used, this.head || this.N); this.end = Math.max(this.end, t0 + life);
  }
  flush() {      // 書いた所だけを GPU へ送る
    if (this.from === undefined) return; const a = this.from, n = Math.min(this.cnt, this.N), m = Math.min(n, this.N - a); this.from = undefined;
    for (const b of this.A) { b.addUpdateRange(a * 4, m * 4); if (m < n) b.addUpdateRange(0, (n - m) * 4); b.needsUpdate = true; } this.g.instanceCount = this.used; this.o.visible = true;
  }
  jet(o = {}) {
    const j = { ...o, p: P3(o.p || [0, 0, 0]), rate: o.rate ?? 200, acc: 0, on: true, move: (p, dir) => { if (p) j.p = P3(p); if (dir) j.dir = P3(dir); }, stop: () => { j.on = false; } };
    j.q = j.p; this.jets.push(j); return j;
  }
  update(dt, cam, map) {
    if (map) this.map = map; if (!this.post) return; this.t += dt; this.jets = this.jets.filter(j => j.on);
    for (const j of this.jets) {      // 1 コマのあいだに動いた分は、4 つに分けて置いていく（生まれた時刻もばらす）
      j.acc += j.rate * dt; const n = Math.floor(j.acc); j.acc -= n; if (n > 0) j.un = this.under(j.p);
      for (let i = 0, m = Math.min(4, n); i < m; i++) {
        const f = (i + .5) / m; this.burst({ ...j, jet: true, seed: undefined, n: Math.floor(n / m) + (i < n % m ? 1 : 0), p: j.p.map((v, k) => j.q[k] + (v - j.q[k]) * f), back: dt });
      } j.q = j.p;
    }
    const u = this.u, live = this.o.visible = this.t < this.end, X = this.post.r.toneMappingExposure;
    if (!live) { if (this.used && !this.jets.length) this.clear(); return; }
    u.uT.value = this.t; if (dt > 0) u.uShut.value = Math.min(1 / 24, Math.max(1 / 120, dt)); this.post.r.getDrawingBufferSize(u.uRes.value);
    // 1800 K の明るさ（実物は、日なたの白い壁の約 5 倍）。夜は露出が 100 倍になるので、見た目は火花で約 4 倍、火の粉で約 2 倍までにおさえる
    const g = Math.max(.6, X / 1.1); u.uGlow.value.set(g ** .32, g ** .14).multiplyScalar(this.glow * 8 / X);
  }
  clear() { this.jets.length = 0; this.head = this.used = 0; this.t = 0; this.end = -1; this.g.instanceCount = 0; this.o.visible = false; }
  dispose() { this.clear(); this.o.removeFromParent(); this.g.dispose(); this.m.dispose(); }
}
