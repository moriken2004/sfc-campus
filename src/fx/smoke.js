// 煙・火・ほこり。流体を解いた結果を、右・上・手前・左・下・奥の 6 方向から光を当てた明るさの連番の絵に焼いてあり（tools/fx_bake.py → data/fx/）、
// 太陽・空・炎の光の向きに合わせて混ぜる。カメラを向く板を、奥から順に 1 回の命令でまとめて描く
//   const smoke = new Smoke(renderer, { quality, base:'./data/' }); await smoke.load(); post.fx.add(smoke.mesh);      …毎コマ、場面を描く前に  smoke.update(dt, cam, map)
//   smoke.puff({ kind, p:[x,y,z], r, t, v:[x,y,z], rise, spin, n, spread, out, col:[r,g,b], dens, delay, heat, wind, drag, grow, ease, fade:[a,b], near, from, tone, vary })
//     kind  fire 地面の火の玉→黒い煙 / air 空中の火の玉 / rise もくもく上る煙 / dust 噴き上がる土 / crawl 地面を這うほこり / puff 小さな煙の塊（16 種）/ glow ただの光
//     p は fire・dust・crawl では地面の点、ほかは塊の中心。r 半径 m、t 寿命 秒、v 速さ m/s、rise 上る速さ、n 個数、spread 散らす半径、out 外へ向かう速さ、grow 寿命のあいだに大きくなる割合
//     col 光が当たって返る割合（黒い煙 .06、土 .2、コンクリートの粉 .4、白い湯気 .8）、dens 濃さ 0〜1、heat 炎の明るさ、wind 風の受けやすさ、drag 風と rise の速さになじむ早さ
//     ease 1 より小さいと、初めは速く後はゆっくり進む。fade 現れ終わる・消え始める時期（寿命の割合）。from 絵の途中から始める（0〜1）。near カメラの側へ重ねる順をずらす m（負なら奥）
//   const j = smoke.jet({ kind, p, rate:毎秒の個数, dir:[x,y,z] 向きと速さ, cone 散らばり, life 自分で止まるまでの秒, delay, … puff と同じ値 });      j.move([x,y,z]); j.power(0〜1); j.stop()
//     kind:'flame' は燃え続ける炎（止めるまで燃える）。r は足元の半径、power で背の高さ、dir で傾き。個数（rate）は要らない
//   smoke.light({ p, c:[r,g,b], i 明るさ（1 = 火の玉の面と同じ）, r 届く半径, b 玉の半径, t 秒, fade:0 で弱まらない })      壁・地面・煙を照らす火の光（強いものから 6 個）
//   smoke.boom({ p, r 火の玉の半径, soil 土の色, heat, smoke, dust 量（0〜1）, burn 残り火（0〜1） })      爆発ひとそろい（閃光・火の玉・黒い煙・土・這うほこり・光）
//   smoke.clear() 全部消す / smoke.count いまの枚数 / smoke.wind 風（m/s。U.uWind が掛かる）。GPU の記憶は high で約 370 MB、low（縦横半分の絵）で約 90 MB。
//   手前の煙に隠れて見えない所は自動で省く（見比べるときは smoke.noMask = true で止める）
import * as T from '../../lib/three.module.min.js';
import { U, SHADOW } from '../uber.js';
import { D, DEPTH, PREMUL } from './post.js';

const V = v => ({ value: v }), HOT = 1.25, STR = 16;
// 種類ごとの初めの値。R: 絵の中の大きさ（m）を r に合わせるための基準、up: 立てる強さ（1 = 地面に垂直、0 = カメラに正対）、base: p が足元、drag: 風に乗るまでの速さ、wind: 風の受けやすさ、fade: 現れ終わる・消え始める時期（寿命の割合）
const KIND = {
  fire: { R: 7, base: 1, up: .8, col: [.050, .047, .044], heat: 1, wind: .35, drag: .5, fade: [.004, .70], th: .55, turn: 0, vary: 0 },
  air: { R: 5.2, up: .3, col: [.052, .049, .046], heat: 1, wind: .4, drag: 1.6, fade: [.02, .62], from: .08, th: .6, turn: .5, vary: .15 },
  rise: { R: 2.6, up: .5, col: [.42, .41, .40], heat: 0, rise: 1.6, wind: 1, drag: .8, fade: [.10, .60], from: .10, th: .7, turn: .25, vary: .25 },
  dust: { R: 6, base: 1, up: .8, col: [.50, .42, .33], heat: 0, wind: .4, drag: 1, fade: [.02, .55], th: .5, turn: .06, vary: .2 },
  crawl: { R: 6, base: 1, up: .8, col: [.56, .49, .40], heat: 0, wind: .5, drag: 1.1, fade: [.05, .45], from: .04, th: .8, turn: 0, vary: .25 },
  puff: { R: 1, up: 0, col: [.55, .53, .50], heat: 0, wind: 1, drag: 1.2, fade: [.12, .35], th: .8, turn: 3.2, vary: .3 },
  flame: { R: 1, base: 1, up: .9, col: [.06, .055, .05], heat: 1, wind: .3, drag: 0, fade: [0, 1], th: .5, turn: 0, vary: 0 },
  glow: { R: 1, up: 0, col: [0, 0, 0], heat: 1, wind: 0, drag: 0, fade: [.02, .1], th: .6, turn: 0, vary: 0 }
};

const VS = /* glsl */`
precision highp sampler2DArray; ${SHADOW}
attribute vec4 i0, i1, i2, i3; uniform sampler2D uWn; uniform vec3 uSunD, uAxis; uniform vec4 uHaze; uniform float uPixV, uNB; uniform highp int uFlN; uniform highp vec4 uFlP[6], uFlC[6];
flat varying vec4 vL, vM, vH, vC, vE; varying vec4 vUV; varying vec3 vQ, vSp, vSn, vFp, vFn, vFc; varying vec3 vZ; varying float vHz, vG; varying vec4 vO;
#ifdef SH
varying float vD; uniform vec3 uMid; uniform float uHalf;
#endif
// ほかの煙が太陽の側にどれだけあるか
float smT(vec3 p,float r){ if(uSmOn<.5) return 1.; vec4 q=uSmM*vec4(p,1.); if(min(q.x,q.y)<.002||max(q.x,q.y)>.998) return 1.; vec4 m=textureLod(uSmS,q.xy,0.);
  float f=smoothstep(-1.4,1.4,(m.g-1.+2.*q.z-r*2.*length(vec3(uSmM[0][2],uSmM[1][2],uSmM[2][2])))/max(m.b,.02)); return exp(-m.a*f*.85); }
void main(){
 // 輪の終わりから初めへ
 float n=abs(i1.z), F=i1.z<0.?mod(i1.x,n):clamp(i1.x,0.,n-1.), f0=min(floor(F),n-1.), f1=i1.z<0.?mod(f0+1.,n):min(f0+1.,n-1.), fr=F-f0, g0=i1.y+f0, g1=i1.y+f1;
   vec4 w0=texelFetch(uWn,ivec2(int(g0),0),0), w1=texelFetch(uWn,ivec2(int(g1),0),0), t0=texelFetch(uWn,ivec2(int(g0),1),0), t1=texelFetch(uWn,ivec2(int(g1),1),0); if(f1<f0) t1.y=t0.y+t0.y/f0;
 float fl=i3.z, flip=fract(fl*.5)>.25?-1.:1., base=fract(floor(fl*.5)*.5)>.25?1.:0., up=fract(fl)*2.; float s=i0.w; bool glow=i1.y<0.; if(glow){ w0=w1=vec4(0.,0.,1.,1.); t0=t1=vec4(0.); }
 vec2 lo=min(w0.xy-w0.zw,w1.xy-w1.zw), hi=max(w0.xy+w0.zw,w1.xy+w1.zw), q=mix(lo,hi,position.xy*.5+.5), c=base>.5?vec2(0.):mix(w0.xy,w1.xy,fr); vQ=vec3((q-c)*t0.w,fract(i3.w));
#ifdef SH
 vec3 Fw=uSunD;
#else
 vec3 Fw=normalize(cameraPosition-i0.xyz-vec3(0.,0.,base*mix(w0.y,w1.y,fr)*s));
#endif
 vec3 Fc=Fw; Fw.z*=1.-up*(1.-smoothstep(.55,1.,abs(Fw.z))); Fw=normalize(Fw); vec3 R=normalize(cross(vec3(0.,0.,1.),Fw)+uAxis*.02), Up=cross(Fw,R); float a=i1.w, ca=cos(a), sa=sin(a);
   vec2 l=vec2((q.x-c.x)*flip,q.y-c.y); l=vec2(ca*l.x-sa*l.y,sa*l.x+ca*l.y)*s;
 vec3 P=i0.xyz+R*l.x+Up*l.y; vec4 u0=vec4((q-w0.xy)/w0.zw,(q-w1.xy)/w1.zw)*vec4(.5,-.5,.5,-.5)+.5; vUV=u0; vec4 wm=mix(w0,w1,fr); float th=(glow?.6:t0.z)*s*min(wm.z,wm.w);
 // 地面に置く塊は、下の縁を手前へ弓なりに出して、丸い塊が地面に載っている形にする（板のままだと、足元が横一直線に切れて見える）。vG: 縁ほど薄い
 vG=1.;
#ifndef SH
 if(base>.5&&!glow){ float x=clamp((q.x-wm.x)/wm.z,-1.,1.), y=clamp(q.y/(wm.y+wm.w),0.,1.), z=max(0.,1.-y*2.); vec2 e=cameraPosition.xy-P.xy; float d=length(e);
   P.xy+=e/max(d,.1)*min(max(th*1.2,s*wm.z*.5),d*.35)*(1.-x*x)*z*z; vG=y; }
#endif
 vec4 mv=viewMatrix*vec4(P,1.); vZ=vec3(-mv.z,th,1.);
 vL=vec4(g0,g1,fr,i1.y<uNB?1.:0.); if(glow) vL.w=2.; vM=vec4(t0.x,t1.x,(mix(t0.y,t1.y,fr)-t0.y),(t1.y-mix(t0.y,t1.y,fr))); vH=vec4(.5/w0.zw,.5/w1.zw); vC=i2;
#ifdef SH
 vE=vec4(i3.x,i1.z<0.?.4:1.,0.,0.); vD=clamp(dot(P-uMid,uSunD)/uHalf,-1.,1.); gl_Position=projectionMatrix*mv;
#else
 float d=length(mv.xyz); vHz=exp(-d*uHaze.w); vE=vec4(i3.x,log2(max(1e-3,-mv.z*uPixV/(2.*s*sqrt(w0.z*w0.w)))),t0.w,i3.y);
#ifndef OC
 // 光: 太陽と火の光を、板の右・上・手前／左・下・奥の 6 つの向きに分ける
 #define LOC(v) vec3(vec2(dot(v,R)*ca+dot(v,Up)*sa,dot(v,Up)*ca-dot(v,R)*sa)*vec2(flip,1.),dot(v,Fw))
 // vZ.z: 煙の奥ほど、空や地面の光も届かない（白い湯気は光が中で回り込むので、暗くなりにくい）
 vec3 L=LOC(uSunD), A=max(L,0.), B=max(-L,0.); float sm=smT(P,th*.7), sh=glow?0.:sunVis(P+uSunD*th*.5)*(sm=mix(sm,sqrt(sm),smoothstep(.5,.85,dot(i2.rgb,vec3(.3,.6,.1))))); vZ.z=mix(.30,1.,pow(sm,.36));
  vSp=A*A*sh; vSn=B*B*sh; vFp=vFn=vFc=vec3(0.); float W=1e-5;
 // 火の光は煙でさえぎられる分を計算していないので、真後ろからの透けを弱めておく
 if(!glow) for(int i=0;i<6;i++){ if(i>=uFlN) break; vec3 v=uFlP[i].xyz-P; float r2=dot(v,v), b=uFlC[i].w, k=clamp(1.-r2/(uFlP[i].w*uFlP[i].w),0.,1.); vec3 e=uFlC[i].rgb*k*k/(r2+b*b*.5+.3);
   float m=dot(e,vec3(.3,.6,.1)); v/=sqrt(r2+.01); v=LOC(v); float in_=1.-smoothstep(b*.4,b*1.4,sqrt(r2)); vec3 a1=max(v,0.), b1=max(-v,0.); vFp+=m*mix(a1*a1,vec3(.17),in_);
   vFn+=m*mix(b1*b1,vec3(.17),in_); vFc+=e; W+=m; } vFp/=W; vFn*=vec3(1.,1.,.5*vZ.z*vZ.z)/W;
#endif
 gl_Position=projectionMatrix*mv; vO=vec4(gl_Position.xyw,floor(i3.w)); vec4 z=projectionMatrix*vec4(mv.xy,min(mv.z+th,-.15),1.); if(-mv.z>th+.2) gl_Position.z=z.z/z.w*gl_Position.w;
 if(i2.w<=0.||-mv.z<.02&&s<.3) gl_Position=vec4(2.,2.,2.,1.);
#endif
}`;
const FS = /* glsl */`
precision highp sampler2DArray; ${DEPTH}
uniform sampler2DArray tA, tB, tC, tE, tM; uniform sampler2D tN, tO, tP; uniform vec3 uSunC, uAmbU, uAmbD; uniform vec4 uHaze; uniform float uFire, uTime, uNB, uLv, uOc;
flat varying vec4 vL, vM, vH, vC, vE; varying vec4 vUV; varying vec3 vQ, vSp, vSn, vFp, vFn, vFc; varying vec3 vZ; varying float vHz, vG; varying vec4 vO;
#ifdef SH
varying float vD;
#endif
vec3 ramp(float h){ return vec3(min(1.,.38+1.4*h),min(1.,.025+.73*pow(h,1.65)),min(.35,.045*pow(h,7.)))*h*h*h*h*sqrt(h); }      // 炎の色と明るさ: 暗い赤 → 橙 → 金色 → 白。強い赤は現像で桃色に寄るので、熱いほど黄色へ寄せ、青をほとんど入れない
vec2 edge(vec2 u){ return 1.-smoothstep(vec2(.485),vec2(.5),abs(u-.5)); }
// 薄くなるとき: 一様に透かすと切り抜いた紙に見えるので、光学的な厚さのほうを減らし、大きなむらに沿って先に穴をあける。地面に載る塊の下の縁も、むらに沿って薄くする
float thin(){ float k=pow(vC.a,1.6); if(vG<.3) k*=smoothstep(-.02,.15,vG-(textureLod(tN,vQ.xy*.9+vQ.z*vec2(1.3,4.7),2.).g-.5)*(.6-vG*2.));
  if(vC.a<.97) k*=mix(1.,clamp((texture2D(tN,vQ.xy*.34+vQ.z*vec2(3.1,1.7)).g-.5)*5.+1.,.04,2.6),min(1.,1.25-vC.a*1.25)); return k; }
// 物との境目と、目のすぐ前で消す
float fadeZ(vec2 f){ return smoothstep(-1.,1.,(eyeZ(f)-vZ.x)/vZ.y)*smoothstep(.15,1.2,vZ.x); }
#ifdef SH
// 太陽の側から見た濃さ。粗い絵で足りる。vE.y: 燃え続ける炎は光を通すので、影を薄く
void main(){ if(vL.w>1.5) discard; bool big=vL.w>.5; float k=big?0.:uNB; vec3 a=vec3(vUV.xy,vL.x-k), b=vec3(vUV.zw,vL.y-k); vec2 e=edge(vUV.xy), f=edge(vUV.zw);
  float x=mix((big?textureLod(tC,a,3.).a:textureLod(tA,a,2.).a)*e.x*e.y,(big?textureLod(tC,b,3.).a:textureLod(tA,b,2.).a)*f.x*f.y,vL.z), t=-log(1.-min(x,.97))*pow(vC.a,1.6)*vE.y;
  gl_FragColor=vec4(t,t*vD,t*vD*vD,0.); }
#elif defined(OC)
// 隠れた煙を省く下ごしらえ: 手前から 8 組に分けた煙の厚さを、組ごとに粗い絵（縦横 1/8）へ足し込む
layout(location=0) out highp vec4 oA; layout(location=1) out highp vec4 oB;
void main(){ if(vL.w>1.5) discard; bool big=vL.w>.5; float n=big?0.:uNB, lod=max(0.,vE.y+(big?uLv:0.)+3.); vec3 a=vec3(vUV.xy,vL.x-n), b=vec3(vUV.zw,vL.y-n); vec2 e=edge(vUV.xy), f=edge(vUV.zw);
  float x=min(.985,mix((big?textureLod(tC,a,lod).a:textureLod(tA,a,lod).a)*e.x*e.y,(big?textureLod(tC,b,lod).a:textureLod(tA,b,lod).a)*f.x*f.y,vL.z)); if(x<.02) discard;
  x=-log(1.-(1.-pow(1.-x,thin()))*fadeZ((vO.xy/vO.z*.5+.5)/uPxF)); ivec4 q=ivec4(0,1,2,3); int s=int(vO.w+.5); oA=x*vec4(equal(q,ivec4(s))); oB=x*vec4(equal(q,ivec4(s-4))); }
#else
void main(){
 // 手前の煙に隠れて見えない所は描かない
 float hd=1.; if(uOc>.5){ vec2 o=vO.xy/vO.z*.5+.5; hd=1.-smoothstep(0.,1.5,dot(texture2D(tO,o),step(vec4(.5,1.5,2.5,3.5),vec4(vO.w)))+dot(texture2D(tP,o),step(vec4(4.5,5.5,6.5,7.5),
   vec4(vO.w)))-(vE.x>0.?5.5:4.)); if(hd<.01) discard; }
 float k=fadeZ(gl_FragCoord.xy)*hd; if(k<.004) discard;
 if(vL.w>1.5){ vec2 r=vUV.xy*2.-1.; float q=dot(r,r), g=max(0.,1.-q); g*=g*(.0084/(q+.012)+.22*exp(-q*7.)); gl_FragColor=vec4(vC.rgb*vE.x*uFire*g*k*vHz*vC.a,0.); return; }      // ただの光: 芯が明るく、すそが長い
 bool big=vL.w>.5; float lod=vE.y+(big?uLv:0.), lo=lod, near=max(0.,vE.x>0.?(big?min(.7,1.05-lod*.22):min(.6,.85-lod*.5)):min(.8,.55-lod*.5)); lod=max(0.,lod);      // near: 足すむらの強さ。絵が画面で引き伸ばされているほど強い。火の玉は離れても残す
 vec3 m0=texture(tM,vec3(vUV.xy,vL.x)).rgb, m1=texture(tM,vec3(vUV.zw,vL.y)).rgb; if(max(m0.b,m1.b)<.03) discard;      // b: その近くに煙があるか（何もない所は、ここで打ち切る）
 vec2 v=mix((m0.rg*2.-1.004)*vM.x,(m1.rg*2.-1.004)*vM.y,vL.z)*vec2(1.,-1.); vec2 a=vUV.xy-v*vM.z*vH.xy, b=vUV.zw+v*vM.w*vH.zw;      // 動きの絵で、前のコマは進め、次のコマは戻して重ねる
 vec4 A0,A1,B0,B1; vec3 pa=vec3(a,big?vL.x:vL.x-uNB), pb=vec3(b,big?vL.y:vL.y-uNB); if(big){ A0=textureLod(tC,pa,lod); A1=textureLod(tC,pb,lod); } else { A0=textureLod(tA,pa,lod);
   A1=textureLod(tA,pb,lod); }
 vec2 e0=edge(a), e1=edge(b); float a0=A0.a*e0.x*e0.y, a1=A1.a*e1.x*e1.y, al=mix(a0,a1,vL.z); if(al<.006) discard;
 // 近くで見たときの細かい崩れ: むらを煙の流れに乗せて動かす。煙とほこりは、むらをぼかしてやわらかく
 vec3 N=vec3(0.); if(near>.02){ vec2 q=vQ.xy+vQ.z*vec2(7.1,3.3); float ph=uTime*2.2+vQ.z*5.; vec2 fl=v*vec2(1.,-1.)*(vE.z/2.2)*vE.w; float p0=fract(ph), p1=fract(ph+.5), w=abs(p0*2.-1.), bi=vE.x>0.?0.:1.2;
   N=(mix(texture2D(tN,q-fl*(p0-.5),bi).rgb,texture2D(tN,q-fl*(p1-.5)+.37,bi).rgb,w)-.5)*near/sqrt(w*w+(1.-w)*(1.-w));
   if(vE.x<=0.) N.r=mix(N.r,(texture2D(tN,q*1.9-fl*.2,.6).g-.5)*near*1.2,clamp(.35-lo*.5,.35,1.)); }      // 煙とほこりは、目の前に来るほど、しわのないやわらかなむらに替える
 float x=clamp(al+N.b*al*(1.-al)*2.4,0.,.985); x=(1.-pow(1.-x,thin()))*k; if(x<.004) discard;
 if(big){ B0=textureLod(tE,pa,lod); B1=textureLod(tE,pb,lod); } else { B0=textureLod(tB,pa,lod); B1=textureLod(tB,pb,lod); }
 vec3 P=mix(A0.rgb*A0.rgb,A1.rgb*A1.rgb,vL.z)*${HOT}, Q=mix(B0.rgb*B0.rgb,B1.rgb*B1.rgb,vL.z)*${HOT}; float h=mix(B0.a,B1.a,vL.z)*${HOT}, rg=1.+(vE.x>0.?N.r*.7:N.r*(.25+.4*al)+N.b*.3); P*=rg; Q*=rg;
 // 黒い煙は中で光が回り込まないので陰が濃く、白い湯気は薄い
 float lum=dot(vC.rgb,vec3(.3,.6,.1)), wt=.5*smoothstep(.5,.85,lum), dk=1.-smoothstep(.05,.45,lum); if(wt>0.){ P=mix(P,sqrt(P)*.9,wt); Q=mix(Q,sqrt(Q)*.9,wt); } vec3 S=vec3(dot(P,vSp)+dot(Q,vSn));
   S*=mix(1.,.45+S.x*1.1,dk*.7);
 float side=(P.x+Q.x+P.z*1.15+Q.z*mix(.2,.8,vZ.z))*.267; vec3 am=uAmbU*(.667*P.y+side)*vZ.z+uAmbD*(.667*Q.y+side)*mix(1.,vZ.z,.4), c=vC.rgb*(uSunC*S+am+vFc*(dot(P,vFp)+dot(Q,vFn)))*.3183;
 float h1=h*max(0.,1.+N.r*.85); c+=ramp(h1)*vE.x*uFire;
 gl_FragColor=vec4((mix(uHaze.rgb,c,vHz))*x,x); }
#endif
`;

const nap = (t = 0) => new Promise(r => setTimeout(r, t));
export class Smoke {
  constructor(renderer, { quality = 'high', base = './data/', max } = {}) {
    this.r = renderer; this.low = quality === 'low'; this.base = base; this.N = max || (this.low ? 1200 : 3000); this.n = 0; this.wind = new T.Vector3(1.1, .55, 0); this.fire = 6.5; this.s = 1;
      this.jets = new Set(); this.lights = []; this.K = {}; const N = this.N;
    this.d = new Float32Array((N + 96) * STR * 2); this.key = new Float32Array(N + 96); this.v = new T.Vector3();      // 1 個あたり 32 個の数: 位置 速さ 大きさ 歳 寿命 …
    const g = this.g = new T.InstancedBufferGeometry(), S = 4, P = [], I = []; for (let y = 0; y <= S; y++) for (let x = 0; x <= S; x++) P.push(x / S * 2 - 1, y / S * 2 - 1, 0);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = y * (S + 1) + x, b = a + 1, c = a + S + 1, d = c + 1; I.push(a, b, d, a, d, c); }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); this.buf = new T.InstancedInterleavedBuffer(new Float32Array((N + 96) * STR), STR, 1);
      this.buf.setUsage(T.DynamicDrawUsage); ['i0', 'i1', 'i2', 'i3'].forEach((k, i) => g.setAttribute(k, new T.InterleavedBufferAttribute(this.buf, 4, i * 4))); g.instanceCount = 0;
    const u = this.u = { uWn: V(null), tA: V(null), tB: V(null), tC: V(null), tE: V(null), tM: V(null), tN: V(null), uNB: V(0), uFire: V(6.5), uPixV: V(.001), uAxis: V(new T.Vector3(1, 0, 0)),
      uLv: V(0), tO: V(null), tP: V(null), uOc: V(0) }; for (const k of ['uSh', 'uFsh', 'uShM', 'uFshM', 'uSmM', 'uSmS', 'uSmOn', 'uSunD', 'uSunC', 'uAmbU', 'uAmbD', 'uHaze', 'uTime', 'uFlN', 'uFlP',
        'uFlC']) u[k] = U[k];
    this.m = new T.ShaderMaterial({ uniforms: { ...D, ...u }, vertexShader: VS, fragmentShader: FS, ...PREMUL, depthTest: true, side: T.DoubleSide });
    this.mesh = new T.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.name = 'smoke'; this.scene = this.mesh; this.mesh.visible = false;
    // 隠れた煙を省く下ごしらえ（mask）
    this.O = new T.WebGLRenderTarget(8, 8, { count: 2, type: T.HalfFloatType, depthBuffer: false }); this.mo = new T.ShaderMaterial({ defines: { OC: 1 }, glslVersion: T.GLSL3, uniforms: {
      ...D, ...u, tO: V(null), tP: V(null) }, vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor,
      blendDst: T.OneFactor, side: T.DoubleSide });
    this.os = new T.Scene(); const om = new T.Mesh(g, this.mo); om.frustumCulled = false; this.os.add(om); this.mesh.onBeforeRender = (R, s, cam) => this.mask(R, cam);
    // 煙の影: 太陽の側から見て、光学的な厚さと、その奥行きの平均・広がりを 512×512 に足し込む
    const rt = () => new T.WebGLRenderTarget(512, 512, { type: T.HalfFloatType, depthBuffer: false }); this.S0 = rt(); this.S1 = rt(); this.sc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      this.ms = new T.ShaderMaterial({ defines: { SH: 1 }, uniforms: { ...u, uSunD: V(new T.Vector3()), uMid: V(new T.Vector3()), uHalf: V(1), uSmOn: V(0), uSmS: V(null) }, vertexShader: VS,
      fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, side: T.DoubleSide });
      this.ss = new T.Scene(); const sm = new T.Mesh(g, this.ms); sm.frustumCulled = false; this.ss.add(sm);
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      this.mf = new T.ShaderMaterial({ depthTest: false, depthWrite: false, blending: T.NoBlending, uniforms: { t: V(this.S0.texture) },
      vertexShader: 'varying vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: /* glsl */`varying vec2 u; uniform sampler2D t; void main(){
      vec4 s=vec4(0.); float w=0.; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ float k=exp(-float(x*x+y*y)*.28); s+=texture2D(t,u+vec2(x,y)/512.*1.5)*k; w+=k; } s/=w; float a=max(s.r,1e-4),
      m=s.g/a; gl_FragColor=vec4(.94*(1.-exp(-s.r)),m,sqrt(max(s.b/a-m*m,1e-4)),s.r); }` }); this.fs = new T.Scene(); const fm = new T.Mesh(fg, this.mf); fm.frustumCulled = false; this.fs.add(fm);
  }
  get count() { return this.n; }
  rnd(a = 0, b = 1) { this.s = (this.s * 16807) % 2147483647; return a + (b - a) * (this.s - 1) / 2147483646; }

  async load() {
    let turn = 0; const hurry = () => !!globalThis.show0?.hurry, R = this.r, gl = R.getContext(), J = this.J = await (await fetch(this.base + 'fx/fx.json')).json(), names = Object.keys(J.kinds), low = this.low,
      file = k => fetch(`${this.base}fx/${k}.webp`).then(r => { if (!r.ok) throw new Error(r.url); return r.blob(); }), get = { noise: file('noise') };
      for (const k of names) for (const f of J.kinds[k].hot ? 'abohm' : 'abom') get[k + f] = file(`${k}_${f}`);
    // 通信は同時に、開くのは 1 種類ずつ（大きい絵は開くと 1 枚 64 MB）
    const bm = async (k, f) => { const q = J.kinds[k], w = q.px * q.cols, h = q.px * Math.ceil(q.win.length / q.cols); return createImageBitmap(await get[k + f], {
      premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(low && f !== 'm' ? { resizeWidth: w >> 1, resizeHeight: h >> 1, resizeQuality: 'medium' } : {}) }); };
    await Promise.all(Object.values(get));
    // 連番の絵を 1 コマずつの層に分けて、2 枚の絵（右・上・手前＋不透明度、左・下・奥＋熱さ）に詰める
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float; ' + s); gl.compileShader(o); return o; }, pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(p,0.,1.); }'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, /* glsl */`uniform sampler2D a,b,o,h; uniform vec4 r; uniform float m; layout(location=0) out vec4 A; layout(location=1) out vec4 B; void main(){
      vec2 z=vec2(textureSize(a,0)), u=(r.xy+gl_FragCoord.xy/r.z)/r.w*vec2(1.,z.x/z.y); if(m>.5){ A=B=texture(a,u); return; } A=vec4(texture(a,u).rgb,texture(o,u).g);
      B=vec4(texture(b,u).rgb,texture(h,u).g); }`)); gl.linkProgram(pr); { const K = gl.getExtension('KHR_parallel_shader_compile'); if (K) for (let i = 0; i < 400 && !gl.getProgramParameter(pr, K.COMPLETION_STATUS_KHR); i++) await nap(12); if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(pr)); } const loc = k => gl.getUniformLocation(pr, k), fb = gl.createFramebuffer(), vao = gl.createVertexArray();
    const arr = (px, n, mip) => { const t = gl.createTexture(), lv = mip ? Math.floor(Math.log2(px)) - 1 : 1; gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, gl.RGBA8,
      px, px, n); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAX_LEVEL, lv - 1]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); return t; };
    // 大きい絵は、帯に切り分けて少しずつ渡す（1 枚まるごとだと、渡すたびに画面が 0.5 秒ほど止まる）
    const one = async i => { const t = gl.createTexture(), H = i ? Math.max(64, Math.ceil((hurry() ? 4e6 : 1.2e6) / i.width)) : 0, pre = () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); };
      pre(); if (i && i.height > H * 1.5) { gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, i.width, i.height); R.resetState(); for (let y = 0; y < i.height; y += H) { const h = Math.min(H, i.height - y), c = await createImageBitmap(i, 0, y, i.width, h, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); pre(); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, gl.RGBA, gl.UNSIGNED_BYTE, c); c.close(); R.resetState(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t0 = performance.now(); gl.flush(); do await nap(hurry() ? 1 : 8); while (!hurry() && ++turn % 3 === 0 && f && performance.now() - t0 < 1500 && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()); gl.deleteSync(f); } pre(); }
      else if (i) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, i); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA,
      gl.UNSIGNED_BYTE, new Uint8Array(4)); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); i?.close?.(); return t; };
    const big = names.filter(k => J.kinds[k].px > J.px), sm = names.filter(k => !big.includes(k)), nb = big.reduce((s, k) => s + J.kinds[k].win.length, 0),
      nt = nb + sm.reduce((s, k) => s + J.kinds[k].win.length, 0), pb = big.length ? J.kinds[big[0]].px >> low : 4, ps = J.px >> low, pm = J.pm, TX = { tC: arr(pb, Math.max(1, nb), 1),
      tE: arr(pb, Math.max(1, nb), 1), tA: arr(ps, nt - nb, 1), tB: arr(ps, nt - nb, 1), tM: arr(pm, nt, 0) }, W = this.W = new Float32Array(nt * 8);
    const begin = () => { gl.useProgram(pr); gl.bindVertexArray(vao); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      ['a', 'b', 'o', 'h'].forEach((k, i) => gl.uniform1i(loc(k), i)); }; let g0 = 0; R.resetState();
    for (const k of [...big, ...sm]) {
      // 1 枚ずつ間をあけて GPU に渡す（遊んでいる画面を止めない）
      const q = J.kinds[k], B = big.includes(k), px = B ? pb : ps, c = q.cols, i = {}; for (const f of q.hot ? 'abohm' : 'abom') { const b = await bm(k, f); i[f] = await one(b); R.resetState(); }
      if (!i.h) i.h = await one(); begin(); const tx = [i.a, i.b, i.o, i.h], tm = i.m, put = (A, C, l, f, px) => {      // ここから resetState までは、ほかの描画を割り込ませない
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, A, 0, l); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, C, 0, l); gl.viewport(0, 0, px, px);
        gl.uniform4f(loc('r'), f % c, Math.floor(f / c), px, c); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      tx.forEach((t, j) => { gl.activeTexture(gl.TEXTURE0 + j); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.uniform1f(loc('m'), 0); for (let f = 0; f < q.win.length; f++) put(B ? TX.tC : TX.tA,
        B ? TX.tE : TX.tB, B ? g0 + f : g0 + f - nb, f, px);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tm); gl.uniform1f(loc('m'), 1); for (let f = 0; f < q.win.length; f++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, TX.tM, 0, g0 + f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, null, 0, 0); gl.viewport(0, 0, pm, pm);
        gl.uniform4f(loc('r'), f % c, Math.floor(f / c), pm, c); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      const wl = q.win[q.win.length - 1], nf = .0078 * q.px / 2 / Math.sqrt(wl[2] * wl[3]); q.win.forEach((w, f) => { W.set(w.slice(0, 4), (g0 + f) * 4);
        W.set([w[4], w[5], KIND[k].th, nf], (nt + g0 + f) * 4); }); for (const t of [...tx, tm]) gl.deleteTexture(t); this.K[k] = { ...KIND[k], g: g0, n: q.n || q.win.length, vars: q.vars || 1,
        T: q.T, pw: q.pw, loop: q.loop }; g0 += q.win.length; gl.bindFramebuffer(gl.FRAMEBUFFER, null); R.resetState(); gl.flush();
    }
    for (const k of ['tA', 'tB', 'tC', 'tE']) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, TX[k]); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); } gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb); gl.deleteVertexArray(vao); gl.deleteProgram(pr); R.resetState();
    for (const k in TX) this.u[k].value = this.m.uniforms[k].value = this.ms.uniforms[k].value = this.mo.uniforms[k].value = new T.ExternalTexture(TX[k]); const wn = new T.DataTexture(W, nt, 2, T.RGBAFormat,
      T.FloatType),
      tn = new T.Texture(await createImageBitmap(await get.noise)); tn.flipY = false; tn.wrapS = tn.wrapT = T.RepeatWrapping; tn.needsUpdate = true;      // 端のつながった細かいむら: r 丸いふくらみと細い谷、g なめらかなむら、b 渦で引き伸ばした筋
      wn.needsUpdate = true; const set = (k, v) => { this.m.uniforms[k].value = this.ms.uniforms[k].value = this.mo.uniforms[k].value = v; }; set('uWn', wn); set('uNB', nb); set('tN', tn); this.K.glow = {
      ...KIND.glow, g: -1, n: 1, vars: 1, T: .3, pw: 1 }; set('uLv', Math.log2(pb / ps)); this.ls = ps; this.ready = true; return this;
  }

  puff(o) {
    const K = this.K[o.kind || 'puff']; if (!K) return; const d = this.d, m = o.n ?? 1, sp = o.spread || 0, r0 = o.r ?? 1, v = o.v || [0, 0, 0], vy = o.vary ?? K.vary, T0 = K.T * Math.sqrt(r0 / K.R),
      col = o.col || K.col;
    for (let i = 0; i < m; i++) {
      if (this.n >= this.N) this.kill(this.oldest()); const j = this.n++ * STR * 2, a = this.rnd(0, 6.2832), e = K.base ? 0 : Math.asin(this.rnd(-1, 1)),
        q = sp * Math.sqrt(this.rnd(m > 3 ? 0 : .2, 1)), cx = Math.cos(a) * Math.cos(e), cy = Math.sin(a) * Math.cos(e), cz = Math.sin(e), r = r0 * (1 + this.rnd(-vy, vy)),
        ou = (o.out || 0) * this.rnd(.65, 1.2), t = (o.t ?? T0) * (1 + this.rnd(-.5, .5) * vy); let l = 0; const w = x => { d[j + l++] = x; };
      w(o.p[0] + cx * q); w(o.p[1] + cy * q); w(o.p[2] + cz * q); w(v[0] + cx * ou + this.rnd(-1, 1) * vy * .6); w(v[1] + cy * ou + this.rnd(-1, 1) * vy * .6); w(v[2] + cz * ou); w(r / K.R);
        w(-(o.delay || 0) * (m > 1 ? this.rnd(.6, 1.4) : 1)); w(t); w(o.turn ?? this.rnd(-K.turn, K.turn)); w(o.spin ?? (K.turn > 1 ? this.rnd(-.25, .25) : 0));
      w(K.g + (K.vars > 1 ? (o.var ?? Math.floor(this.rnd(0, K.vars))) % K.vars * K.n : 0)); w(K.n); w((o.ease || 1) / K.pw); w(o.flip ?? (this.rnd() < .5 ? 1 : 0)); w(K.base ? 1 : 0);
        w(o.up ?? K.up); w(this.rnd(0, 1)); const tv = o.tone ?? .12, tn = 1 + this.rnd(-tv, tv); w(col[0] * tn); w(col[1] * tn); w(col[2] * tn); w(o.dens ?? 1); w(o.heat ?? K.heat);
        w(o.rise ?? K.rise ?? 0); w(o.wind ?? K.wind); w(o.drag ?? K.drag); w(o.grow ?? 0); w(o.fade?.[0] ?? K.fade[0]); w(o.fade?.[1] ?? K.fade[1]); w(K.T / t); w(o.near || 0);
        w(-(o.from ?? K.from ?? 0));
    }
  }
  jet(o) { const J = { ...o, p: [...o.p], q: [...o.p], k: 1, a: 0, b: -(o.delay || 0), pw: 1, z: this.rnd(0, 9) }, S = this.jets; S.add(J); return { move: p => { J.p = [...p]; }, power: k => {
    J.pw = k; }, stop: () => S.delete(J) }; }
  light({ p, c = [1, .56, .22], i = 1, r = 30, b, t = 1, fade = 1, delay = 0 }) { const L = { p: [...p], c, i, r, b: b ?? r * .16, t, a: -delay, fade }; this.lights.push(L); return L; }
  kill(i) { const k = STR * 2, l = --this.n; if (i !== l) this.d.copyWithin(i * k, l * k, l * k + k); }
  oldest() { let b = 0, m = -1; for (let i = 0; i < this.n; i++) { const u = this.d[i * STR * 2 + 7] / this.d[i * STR * 2 + 8]; if (u > m) { m = u; b = i; } } return b; }
  clear() { this.n = 0; this.jets.clear(); this.lights.length = 0; this.g.instanceCount = 0; this.mesh.visible = false; U.uFlN.value = 0; U.uSmOn.value = 0; }

  // 爆発ひとそろい。r: 火の玉の半径（m）。閃光 → 火の玉 → 黒い煙が上って風に流れる。足元には土と、外へ這うほこり
  boom({ p, r = 7.5, soil = [.225, .202, .168], heat = 1, smoke = 1, dust = 1, burn = 0 }) {
    const [x, y, z] = p, q = Math.sqrt(r / 7.5), R = (a, b) => this.rnd(a, b), at = (a, d, h) => [x + Math.cos(a) * d, y + Math.sin(a) * d, z + h], TAU = 6.2832;
    this.puff({ kind: 'glow', p: [x, y, z + r * .5], r: r * 1.95, t: .13 * q, heat: 2, col: [1, .84, .60] });
    this.puff({ kind: 'fire', p, r, heat, t: 4.6 * q, ease: .80 }); this.light({ p: at(0, 0, r * .75), c: [1, .74, .42], i: 3, r: r * 9, b: r * .8, t: .30 * q });
      this.light({ p: at(0, 0, r * .9), c: [1, .50, .17], i: 1, r: r * 7, b: r * .85, t: 2.2 * q });
    // 火の玉の後ろから、輪郭を崩す
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + R(-.5, .5), v = R(3, 6) * q; this.puff({ kind: 'air', p: at(a, r * R(.2, .42), r * R(.3, .6)), r: r * R(.34, .50), delay: R(0, .03) * q,
      t: 3.4 * q, ease: .8, v: [Math.cos(a) * v, Math.sin(a) * v, R(1, 4) * q], heat, near: -r * .7, fade: [.10, .62] }); }
    for (let i = 0; i < 4 * dust; i++) { const a = i * 1.57 + R(-.6, .6); this.puff({ kind: 'dust', p: at(a, r * R(.35, .7), -.1), r: r * R(.34, .62), delay: R(.03, .12), t: R(3.4, 4.6) * q, ease: .9,
      col: soil, dens: .85 }); }
    for (let i = 0; i < 22 * dust; i++) { const a = i / 22 * TAU + R(-.2, .2), v = R(5, 11) * q; this.puff({ kind: 'crawl', p: at(a, r * R(.3, .75), -.08), r: r * R(.22, .42), t: R(7, 11) * q,
      ease: .85, v: [Math.cos(a) * v, Math.sin(a) * v, 0], delay: R(.03, .20), col: soil, dens: R(.6, .95), grow: .5 }); }
    // 3 つに 2 つは火の玉の後ろで育ち、火の玉が消えるときに引き継ぐ
    for (let i = 0; i < 16 * smoke; i++) { const a = R(0, TAU), k = i / 16, f = i % 3 === 0; this.puff({ kind: 'rise', p: at(a, R(.05, .42) * r, r * (.45 + .75 * k + R(-.12, .12))),
      r: r * R(.40, .72), t: R(7.5, 11) * q, ease: .85, delay: ((f ? 2.1 : 1) + 1.5 * k + R(0, .5)) * q, rise: R(1.4, 2.5), v: [0, 0, R(2.4, 3.6)], col: [.066, .063, .060], tone: .3,
      dens: R(.75, .97), grow: .7, near: f ? 0 : -r * .6 }); }
    for (let i = 0; i < 8 * smoke; i++) { const a = R(0, TAU); this.puff({ kind: 'rise', p: at(a, R(.1, .7) * r, r * R(.1, .4)), r: r * R(.30, .5), t: R(6, 9) * q, ease: .9, delay: R(1.6, 4.5) * q,
      rise: R(.8, 1.6), col: [.115, .108, .098], tone: .2, dens: .7, grow: 1 }); }
    // 残り火（burn を渡したとき）: 地面のあちこちで 5〜12 秒燃え、上の煙を下から赤く照らす
    if (burn > 0) { for (let i = 0; i < 7; i++) { const a = i * 2.4 + R(-.5, .5), l = R(5, 12) * q * burn; this.jet({ kind: 'flame', p: at(a, r * R(.1, .95), 0), r: r * (i ? R(.035, .075) : .13),
      delay: R(.5, 1.3) * q, life: l }); } this.light({ p: at(0, 0, r * .3), c: [1, .47, .15], i: 1.7, r: r * 5.5, b: r * .34, t: 19 * q * burn, delay: 1.2 * q }); }
  }

  update(dt, cam, map) {
    // 炎は暗い時刻ほど目が開いて明るく見える。露出に合わせて全部を白く飛ばさない
    if (!this.ready) return; const d = this.d, S2 = STR * 2, wx = this.wind.x * U.uWind.value, wy = this.wind.y * U.uWind.value, ex = map?.exposure || this.r.toneMappingExposure || 1;
      this.fire = 6.5 * Math.pow(1.14 / Math.max(ex, .3), .75); this.m.uniforms.uFire.value = this.fire * 1.25;
    for (const J of this.jets) { J.b += dt; if (J.life && J.b > J.life) { this.jets.delete(J); continue; } J.k = J.b < 0 ? 0 : J.pw * Math.min(1, J.b * 3 + .1) * (J.life ? Math.min(1,
      (J.life - J.b) / (J.life * .4)) : 1); if (this.K[J.kind]?.loop) continue; J.a += dt * (J.rate ?? 6) * J.k; const n = Math.floor(J.a); J.a -= n; for (let i = 0; i < n; i++) {
      const u = (i + this.rnd()) / n, g = J.dir || [0, 0, 2], c = J.cone ?? .15, l = Math.hypot(...g); this.puff({ ...J, n: 1, p: J.p.map((v, j) => J.q[j] + (v - J.q[j]) * u),
      v: g.map(v => v * this.rnd(.75, 1.2) + this.rnd(-c, c) * l), dens: (J.dens ?? 1) * Math.min(1, .4 + J.k * .6), delay: 0 }); } J.q = [...J.p]; }
    // 火の光: 強いものから 6 個
    const F = []; this.lights = this.lights.filter(L => { L.a += dt; if (L.a < 0) return true; const u = L.a / L.t; if (u >= 1) return false;
      const k = L.fade ? (1 - u) ** 1.6 * (1 + .10 * Math.sin(L.a * 31 + L.p[0]) + .07 * Math.sin(L.a * 57)) : 1; F.push([L.i * k * L.b * L.b, L]); return true; }); F.sort((a, b) => b[0] - a[0]);
      U.uFlN.value = Math.min(6, F.length); F.slice(0, 6).forEach(([k, L], i) => { U.uFlP.value[i].set(...L.p, L.r); const s = k * Math.PI * this.fire * .85;
      U.uFlC.value[i].set(L.c[0] * s, L.c[1] * s, L.c[2] * s, L.b); });
    // 進める
    const vis = []; const e = cam.position; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; cam.updateMatrixWorld(); const cf = this.v.set(0, 0, -1).transformDirection(cam.matrixWorld);
    for (let i = this.n - 1; i >= 0; i--) {
      const j = i * S2; d[j + 7] += dt; const a = d[j + 7], L = d[j + 8]; if (a >= L) { this.kill(i); continue; } if (a < 0) continue;
      const g = 1 - Math.exp(-d[j + 25] * dt), w = d[j + 24]; d[j + 3] += (wx * w - d[j + 3]) * g; d[j + 4] += (wy * w - d[j + 4]) * g; d[j + 5] += (d[j + 23] * (1 - .6 * a / L) - d[j + 5]) * g;
        d[j] += d[j + 3] * dt; d[j + 1] += d[j + 4] * dt; d[j + 2] += d[j + 5] * dt; d[j + 9] += d[j + 10] * dt;
    }
    let n0 = this.n; for (const J of this.jets) if (this.K[J.kind]?.loop && J.k > .02) n0 = this.burn(J, dt, n0, e, wx, wy);
    const key = this.key; let m = 0; for (let i = 0; i < n0; i++) { const j = i * S2; if (d[j + 7] < 0) continue; const s = d[j + 6], x = d[j] - e.x, y = d[j + 1] - e.y, z = d[j + 2] - e.z;
      key[i] = (x * cf.x + y * cf.y + z * cf.z) - d[j + 30]; vis.push(i); m++; const r = s * 9; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], d[j + c] - (c === 2 && d[j + 15] ? 0 : s * 3));
      hi[c] = Math.max(hi[c], d[j + c] + (d[j + 15] && c === 2 ? r * 2 : s * 4)); } }
    vis.sort((a, b) => key[b] - key[a]); const B = this.buf.array; let o = 0;
    for (const i of vis) {
      const j = i * S2, a = d[j + 7], L = d[j + 8], u = a / L, n = d[j + 12], lp = d[j + 31], f = lp > 0 ? lp - 1 : Math.min(n - 1, (n - 1) * (-lp + (1 + lp) * Math.pow(u, d[j + 13]))),
        fi = d[j + 27], fo = d[j + 28], q = u > fo ? (u - fo) / (1 - fo) : 0, al = Math.min(1, u / Math.max(fi, 1e-4)) * (1 - q * q * (3 - 2 * q)) * d[j + 21]; if (al < .012) { m--; continue; }
        const hot = d[j + 22] * (d[j + 11] < 0 ? Math.exp(-u * 5) : 1);
      B[o] = d[j]; B[o + 1] = d[j + 1]; B[o + 2] = d[j + 2]; B[o + 3] = d[j + 6] * (1 + d[j + 26] * u); B[o + 4] = f; B[o + 5] = d[j + 11]; B[o + 6] = lp > 0 ? -n : n; B[o + 7] = d[j + 9];
        B[o + 8] = d[j + 18]; B[o + 9] = d[j + 19]; B[o + 10] = d[j + 20]; B[o + 11] = Math.min(1, al); B[o + 12] = hot; B[o + 13] = d[j + 29]; B[o + 14] = d[j + 14] + d[j + 15] * 2 + Math.min(.49,
        d[j + 16] * .5); B[o + 15] = d[j + 17] * .998; o += STR;
    }
    // 手前から 8 組に、画面に占める広さで等分する（隠れた煙を省く mask で使う番号）。lay: 広さ × 濃さの和。大きいほど、隠れて見えない煙が多い
    if (this.W) { const A = this.ar ||= new Float32Array(this.N + 96), Q = this.W, E = cam.projectionMatrix.elements, pq = E[0] * E[5]; let s = 0, c = 0; this.lay = 0;
      for (let i = 0; i < m; i++) { const b = i * STR, l = (B[b + 5] + Math.floor(B[b + 4])) * 4, r2 = (B[b] - e.x) ** 2 + (B[b + 1] - e.y) ** 2 + (B[b + 2] - e.z) ** 2,
        w = l < 0 ? 0 : Math.min(1, Q[l + 2] * Q[l + 3] * B[b + 3] ** 2 * pq / Math.max(.1, r2)); s += A[i] = w + 1e-4; this.lay += w * B[b + 11] ** 1.6; }
      for (let i = m - 1; i >= 0; i--) { B[i * STR + 15] += Math.min(7, Math.floor((c + A[i] * .5) / s * 8)); c += A[i]; } }
    this.g.instanceCount = m; this.mesh.visible = m > 0; if (!m) { U.uSmOn.value = 0; return; } this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, m * STR); this.buf.needsUpdate = true;
    this.r.getDrawingBufferSize(this.sz ||= new T.Vector2()); this.m.uniforms.uPixV.value = this.ls * 2 * Math.tan(cam.fov * Math.PI / 360) / cam.zoom / (this.sz.y * .5);
      this.m.uniforms.uAxis.value.set(1, 0, 0).transformDirection(cam.matrixWorld); if (!this.low) this.shadow(lo, hi); else U.uSmOn.value = 0;
  }
  // 燃え続ける炎: 輪になった絵を 2 枚、ずらして重ねる。dir と風で傾く。power で背の高さが変わる
  burn(J, dt, i, e, wx, wy) {
    const K = this.K[J.kind], r = J.r ?? 1, d = this.d, k = J.k; J.a += dt / Math.sqrt(r); let fx = e.x - J.p[0], fy = e.y - J.p[1]; const l = Math.hypot(fx, fy) || 1; fx /= l; fy /= l;
      const g = J.dir || [0, 0, 1], q = Math.hypot(...g) || 1, b = .10 / Math.sqrt(r), sx = g[0] / q + wx * b, sy = g[1] / q + wy * b, ro = -Math.atan2(-fy * sx + fx * sy,
      Math.max(.35, g[2] / q + .35)), c = J.col || K.col;
    for (let z = 0; z < (this.low || r < .3 ? 1 : 2) && i < this.N + 96; z++, i++) { const j = i * STR * 2, s = r * (.30 + .70 * k) * (z ? .82 : 1) / K.R, o = z ? r * .28 * Math.sin(J.z * 7) : 0;
      d.set([J.p[0] - fy * o - fx * .04 * z, J.p[1] + fx * o - fy * .04 * z, J.p[2] - .04 * r, 0, 0, 0, s, .5, 1, ro, 0, K.g, K.n, 1, (J.z * 10 + z) % 2 | 0, 1, J.up ?? K.up, (J.z * .37 + z * .5) % 1,
      c[0], c[1], c[2], (J.dens ?? 1) * Math.min(1, k * 3), (J.heat ?? 1) * Math.min(1, .5 + k), 0, 0, 0, 0, 0, 1, 1, J.near || 0, 1 + (J.a / K.T + J.z + z * .43) % 1 * K.n], j); }
    return i;
  }
  // 隠れた煙を省く: 手前の煙が厚くて見えない所を、先に粗い絵で調べておく（描画の直前に呼ばれる）。煙が少ないときは、調べる手間（約 0.3 ms）のほうが大きいので使わない
  mask(R, cam) {
    const u = this.m.uniforms, O = this.O, tg = R.getRenderTarget(); u.uOc.value = 0; if (!tg || !(this.lay > 9) || this.g.instanceCount < 16 || this.noMask) return; const w = Math.ceil(tg.width / 8),
      h = Math.ceil(tg.height / 8);
    if (O.width !== w || O.height !== h) O.setSize(w, h); const ac = R.autoClear, a = R.getClearAlpha(), cc = R.getClearColor(this.cc ||= new T.Color()).clone(); R.autoClear = false; R.setClearColor(0, 0);
    R.setRenderTarget(O); R.clear(true, false, false); R.render(this.os, cam); R.setRenderTarget(tg); R.setClearColor(cc, a); R.autoClear = ac; u.tO.value = O.textures[0]; u.tP.value = O.textures[1];
      u.uOc.value = 1;
  }
  // 日の影と、煙の中の暗さ。日が沈んでいるときと曇りでは、真上から見る（空の光のさえぎりだけに使う）
  shadow(lo, hi) {
    const R = this.r, D_ = this.ms.uniforms.uSunD.value.copy(U.uSunD.value), c = this.sc, mid = this.ms.uniforms.uMid.value.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2),
      H = Math.min(140, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 2); if (D_.z < .06 || U.uSunC.value.lengthSq() < U.uAmbU.value.lengthSq() * .01) D_.set(.02, .01, 1).normalize();
      this.ms.uniforms.uHalf.value = H;
    c.left = c.bottom = -H; c.right = c.top = H; c.near = 0; c.far = H * 2; c.up.set(0, 0, 1); if (Math.abs(D_.z) > .999) c.up.set(0, 1, 0); c.position.copy(mid).addScaledVector(D_, H); c.lookAt(mid);
      c.updateProjectionMatrix(); c.updateMatrixWorld(); this.ms.uniforms.uAxis.value.set(1, 0, 0).transformDirection(c.matrixWorld);
    const tg = R.getRenderTarget(), ac = R.autoClear, a = R.getClearAlpha(), cc = R.getClearColor(this.cc ||= new T.Color()).clone(); R.autoClear = false; R.setClearColor(0, 0);
      R.setRenderTarget(this.S0); R.clear(true, false, false); R.render(this.ss, c); R.setRenderTarget(this.S1); R.render(this.fs, c); R.setRenderTarget(tg); R.setClearColor(cc, a); R.autoClear = ac;
    U.uSmM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); U.uSmS.value = this.S1.texture; U.uSmOn.value = 1;
  }
}
