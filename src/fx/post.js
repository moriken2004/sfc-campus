// 描画の最後の段。場面を描画面に描き、煙などの重ね・細かい粒・空気のゆがみ・強い光のにじみ・閃光を入れて、最後に 1 回だけ現像する
//   const post = new Post(renderer, { quality });   …毎コマ  renderer.render(scene, cam) の代わりに  post.render(scene, cam, dt)
//   post.fx.add(煙や炎)      縦横半分の描画面に描く（奥行きを見て元の大きさに戻す）
//   post.fine.add(火花や灰)  元の大きさのまま描く。煙の手前に重ねる
//     どちらも出力は「線形の値（場面の材質が現像の前に持つ値と同じ単位）・premultiplied alpha」。光を足すだけの物は a=0 で出す
//     材質は new T.ShaderMaterial({ uniforms: { ...D, … }, vertexShader, fragmentShader, ...PREMUL }) で作る
//     GLSL に ${DEPTH} を入れると  eyeZ(gl_FragCoord.xy) = その画素に写っている面までの、視線の前後方向の距離（m。-mvPosition.z と比べる）
//                                  soft(z, w) = 面の手前 w m のあいだで 1→0 に消える係数
//     depthTest: true を足すと、面の後ろの部分は計算の前に捨てられる（速い）。境目をやわらかくするのは soft() の仕事
//   post.warp.add(ゆがみ)    材質は ...ADD。出力 vec4(ずれ x, ずれ y, 重み÷距離, 重み)。ずれは画面の高さを 1 とした長さ
//                            距離は、ゆがませる空気までの m（手前の物を引きずらないための目印。無ければ 0, 0 でよい）
//   post.flash.set(r, g, b)  強い光でレンズの中が白くなる分。露出を掛けたあとの明るさ（1.7 が日なたの白い壁くらい。爆発で .4〜1.2）。flashT 秒（既定 .07）ごとに 1/e に弱まり、暗くなった終わりは早めに切る
//     post.flashAt = Vector3  光の元の場所。渡すと、画面の上でその場所に近いほど強くかぶる（null なら一様）。物の陰の光は、渡す側で弱めておく
//   post.bloom = { k, t }    にじみの強さ（散らばる光の割合）と、にじみ始める明るさ（露出を掛けたあとの値。t は場面の面。煙と粒は t の 1/5 から）
import * as T from '../../lib/three.module.min.js';

const V = v => ({ value: v }), black = new T.DataTexture(new Uint8Array(4), 1, 1); black.needsUpdate = true;
// 描く面ごとに Post が値を入れ替えるので、材質では同じ物を共有する。uExp 露出 / uPix 1 m 先での 1 画素の幅（m）/ uFx 煙の描画面
export const D = { uDepth: V(null), uNF: V(new T.Vector4(.12, 8e4, 0, 0)), uPxF: V(new T.Vector2(1, 1)), uExp: V(1), uPix: V(.001), uFx: V(black) };
export const DEPTH = /* glsl */`
uniform highp sampler2D uDepth; uniform highp vec4 uNF; uniform highp vec2 uPxF; uniform highp float uExp, uPix;
float eyeZ(vec2 f){ float d=texture2D(uDepth,f*uPxF).r; return uNF.w>.5?uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)):d; }
#define soft(z,w) smoothstep(0.,1.,(eyeZ(gl_FragCoord.xy)-(z))/(w))
`;
const BL = (s, d) => ({
  transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true, toneMapped: false,
  blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: s, blendDst: d, blendSrcAlpha: s, blendDstAlpha: d
});
export const PREMUL = BL(T.OneFactor, T.OneMinusSrcAlphaFactor), ADD = BL(T.OneFactor, T.OneFactor);

const QV = 'varying vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
// 現像（AgX＋対比）の逆: 画面の値 → 露出を掛けた線形の値。AgX の S 字の逆だけは、読み込みのときに 1 列の表にしておく
// 上限は 16 くらい（それより明るい所は、画面の値が 1 で止まっている）
const inv3 = a => 'mat3(' + new T.Matrix3().fromArray(a).invert().elements.map(v => v.toFixed(9)).join(',') + ')';
const INSET = inv3([.856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859]);
const OUTSET = inv3([1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405]);
const UNDEV = /* glsl */`uniform sampler2D uInv;
const mat3 TO2020=mat3(.6274,.0691,.0164,.3293,.9195,.0880,.0433,.0113,.8956), TO709=mat3(1.6605,-.1246,-.0182,-.5876,1.1329,-.1006,-.0728,-.0083,1.1187);
float ev(float v){ return texture2D(uInv,vec2(v*(1023./1024.)+.5/1024.,.5)).r; }
float mx(vec3 c){ return max(c.r,max(c.g,c.b)); }
vec3 undev(vec3 s){
 vec3 g=pow(mix(s/12.92,pow((s+.055)/1.055,vec3(2.4)),step(.04045,s)),vec3(1./2.2)); float l=dot(g,vec3(.2126,.7152,.0722)); g=clamp(l+(g-l)/1.10,0.,1.);
 vec3 x=g; for(int i=0;i<2;i++) x-=(x*(.58+x*(1.26-.84*x))-g)/(.58+x*(2.52-2.52*x));
 vec3 c=clamp(${OUTSET}*pow(max(TO2020*pow(max(x,0.),vec3(2.2)),0.),vec3(1./2.2)),0.,1.);
 return max(TO709*(${INSET}*exp2(vec3(ev(c.r),ev(c.g),ev(c.b))*16.499999-12.47393)),0.); }
`;
const invTab = () => {
  const P = x => ((((15.5 * x - 40.14) * x + 31.96) * x - 6.868) * x + .4298) * x * x + .1191 * x - .00232, a = new Uint16Array(4096);
  for (let i = 0; i < 1024; i++) { let l = 0, h = 1; for (let k = 0; k < 24; k++) { const m = (l + h) / 2; if (P(m) < i / 1023) l = m; else h = m; } a[i * 4] = T.DataUtils.toHalfFloat((l + h) / 2); }
  const t = new T.DataTexture(a, 1024, 1, T.RGBAFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
};

// 奥行きを縦横半分に: 4 画素のうち、市松に「いちばん手前」と「いちばん奥」を残す（拡大のとき、手前の面にも奥の面にも合う値が近くにあるように）
const F_DEPTH = /* glsl */`uniform highp sampler2D tZ; uniform highp vec4 uNF; float G(int x,int y){ return texelFetch(tZ,ivec2(x,y),0).r; }
void main(){ ivec2 q=ivec2(gl_FragCoord.xy), m=textureSize(tZ,0)-1, p=min(q*2,m), e=min(p+1,m); vec4 d=vec4(G(p.x,p.y),G(e.x,p.y),G(p.x,e.y),G(e.x,e.y));
 float v=((q.x+q.y)&1)==0?min(min(d.x,d.y),min(d.z,d.w)):max(max(d.x,d.y),max(d.z,d.w)); gl_FragColor=vec4(uNF.x*uNF.y/(uNF.y-v*(uNF.y-uNF.x))); gl_FragDepth=v; }`;
// にじみのもと: 場面の明るい所と、煙・粒の明るい所
const F_BRIGHT = /* glsl */`varying vec2 vU; uniform sampler2D tS, tF, tG; uniform float uX, uT; uniform vec4 uHas; ${UNDEV}
void main(){ vec3 s=undev(clamp(texture2D(tS,vU).rgb,0.,1.)), h=vec3(0.); if(uHas.x>.5){ vec4 f=texture2D(tF,vU); s*=1.-min(f.a,1.); h=f.rgb*uX; }
 if(uHas.y>.5){ vec4 g=texture2D(tG,vU); float k=1.-min(g.a,1.); s*=k; h=h*k+g.rgb*uX; } float a=mx(s), b=mx(h);
 gl_FragColor=vec4(min(max(s*max(a-uT,0.)/max(a,1e-3)+h*max(b-uT*.2,0.)/max(b,1e-3),0.),80.),1.); }`;
// 13 点の縮小。1 段目だけ、明るい点ほど軽く数えて、細かい光の点滅を防ぐ
const F_DOWN = /* glsl */`varying vec2 vU; uniform sampler2D t; uniform vec2 uP; uniform float uK; vec3 S(float x,float y){ return texture2D(t,vU+vec2(x,y)*uP).rgb; }
vec4 K(vec3 c,float w){ w/=1.+max(c.r,max(c.g,c.b)); return vec4(c*w,w); }
void main(){ vec3 a=S(-2.,2.), b=S(0.,2.), c=S(2.,2.), d=S(-2.,0.), e=S(0.,0.), f=S(2.,0.), g=S(-2.,-2.), h=S(0.,-2.), i=S(2.,-2.), m=(S(-1.,1.)+S(1.,1.)+S(-1.,-1.)+S(1.,-1.))*.25;
 vec3 p=(a+b+d+e)*.25, q=(b+c+e+f)*.25, r=(d+e+g+h)*.25, s=(e+f+h+i)*.25;
 if(uK>.5){ vec4 z=K(m,.5)+K(p,.125)+K(q,.125)+K(r,.125)+K(s,.125); gl_FragColor=vec4(z.rgb/z.w,1.); } else gl_FragColor=vec4(m*.5+(p+q+r+s)*.125,1.); }`;
const F_UP = /* glsl */`varying vec2 vU; uniform sampler2D t; uniform vec2 uP; uniform float uK; vec3 S(float x,float y){ return texture2D(t,vU+vec2(x,y)*uP).rgb; }
void main(){ gl_FragColor=vec4((S(0.,0.)*4.+(S(-1.,0.)+S(1.,0.)+S(0.,-1.)+S(0.,1.))*2.+S(-1.,-1.)+S(1.,-1.)+S(-1.,1.)+S(1.,1.))*uK/16.,0.); }`;
const F_LAST = /* glsl */`varying vec2 vU; uniform sampler2D tS, tF, tG, tW, tB; uniform highp sampler2D tZ, tH;
uniform highp vec4 uNF; uniform vec3 uFlash, uFlP, uAir, uGrP; uniform vec4 uGr; uniform highp vec4 uHt; uniform highp vec3 uHk; uniform float uSt; uniform highp mat4 uCw; uniform float uX, uBk; uniform vec4 uHas; ${UNDEV}
vec3 dv(vec3 c){ c/=uX;
#ifdef TONE_MAPPING
 c=toneMapping(c);
#endif
 return linearToOutputTexel(vec4(c,1.)).rgb; }
// 焼けた面: 奥行きから画素の場所を求め、爆心に近く、爆心を向いた面ほど熱い。冷めると表面から黒い皮が張り、割れ目だけが赤く残る。壁では縦に垂れる
float hs(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p), f=p-i; f*=f*(3.-2.*f); vec2 e=vec2(0.,1.); vec4 a=mix(vec4(hs(i),hs(i+e.xyx),hs(i+e.xxy),hs(i+e.xyy)),vec4(hs(i+e.yxx),hs(i+e.yyx),hs(i+e.yxy),hs(i+e.yyy)),f.x); a.xy=mix(a.xz,a.yw,f.y); return mix(a.x,a.y,f.z); }
vec4 melt(vec2 v,float z){ highp vec3 P=(uCw*vec4((v*2.-1.)*vec2(uHk.y/uNF.z,uHk.y)*z,-z,1.)).xyz, d=uHt.xyz-P; float r=length(d)/uHt.w; if(r>1.15) return vec4(0.);
 vec3 N=cross(dFdx(P),dFdy(P)); N/=max(length(N),1e-9); float w=1.-smoothstep(.35,.75,abs(N.z)), fc=mix(1.,.62+.60*smoothstep(-.1,.7,dot(N,normalize(d+vec3(0.,0.,6.)))),.8); P-=fract(uHt.xyz)*0.; vec3 q=vec3(P.xy,P.z*mix(1.,.30,w)+uHk.z*.10*w);
 float a=vn(q*.55), b=vn(q*1.9+5.), c=vn(q*6.3+9.), n=a*.45+b*.33+c*.22, age=1.-uHk.x, k=smoothstep(1.05,.12,r+(n-.5)*.55)*fc;
 float cr=min(abs(b-.5+(c-.5)*.35),abs(a-.5+(c-.5)*.22)*1.4), crust=smoothstep(.02,.02+.16*(1.-.55*age),cr), t=k*uHk.x*1.75*(.72+.62*n)*mix(1.28,mix(1.,.34,smoothstep(.05,.6,age)),crust);
 vec3 g=vec3(1.,.09,.008)*1.1*smoothstep(.14,.46,t)+vec3(1.,.33,.04)*2.8*smoothstep(.42,.86,t)+vec3(1.,.68,.28)*5.5*smoothstep(.8,1.35,t)+vec3(1.,.9,.75)*6.*smoothstep(1.3,1.9,t); return vec4(g,smoothstep(.05,.45,k)*smoothstep(0.,.25,uHk.x)); }
// 黒い雨のあと: 壁には縦の筋、地面にはまだらの黒いしみ
float stain(vec2 v,float z){ highp vec3 P=(uCw*vec4((v*2.-1.)*vec2(uHk.y/uNF.z,uHk.y)*z,-z,1.)).xyz; float r=length(P-uHt.xyz); if(r>190.) return 0.; vec3 N=cross(dFdx(P),dFdy(P)); N/=max(length(N),1e-9); float w=1.-smoothstep(.35,.75,abs(N.z)); vec3 q=vec3(P.xy*mix(1.1,3.4,w),P.z*mix(1.1,.16,w));
 float n=vn(q)*.6+vn(q*2.7+3.)*.4; float g=vn(P*.09+7.); return uSt*smoothstep(190.,90.,r)*(.25+.55*smoothstep(.34,.80,n)*mix(.35,1.,smoothstep(.25,.7,g))); }
float lz(vec2 u){ return uNF.x*uNF.y/(uNF.y-texture2D(tZ,u).r*(uNF.y-uNF.x)); }
// 奥行きの近い所の値を重く見て、半分の描画面を元の大きさに戻す
vec4 up(sampler2D t,vec2 u,float z){ vec2 s=vec2(textureSize(tH,0)), p=u*s-.5, f=fract(p); ivec2 i=ivec2(floor(p)), m=ivec2(s)-1; float W=0.; vec4 r=vec4(0.);
 for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1), q=clamp(i+o,ivec2(0),m); float w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)+.004, e=(texelFetch(tH,q,0).r-z)/(z*.03+.08);
  w/=1.+e*e; r+=texelFetch(t,q,0)*w; W+=w; }
 return r/W; }
void main(){ vec2 u=vU; float z=uHas.x+uHas.z>.5||uGr.w>.002||uHk.x>.002||uSt>.002?lz(u):0.;
 if(uHas.z>.5){ vec4 w=up(tW,u,z); vec2 o=w.xy*vec2(uNF.z,1.); if(dot(o,o)>1e-9){ float n=w.w>1e-4?w.w/max(w.z,1e-6):0.;      // ずらした先が、ゆがむ空気より手前の物なら、ずらす量を減らす
  for(int i=0;i<3;i++){ if(lz(clamp(u+o,.001,.999))>n*.97-.05) break; o*=i<2?.45:0.; } u=clamp(u+o,.001,.999); z=lz(u); } }
 vec3 x=texture2D(tS,u).rgb, o=x, e=vec3(0.); float a=1.;
 if(uHas.x>.5){ vec4 f=up(tF,u,z); a=1.-clamp(f.a,0.,1.); e=max(f.rgb,0.)*uX; }
 if(uHas.y>.5){ vec4 g=texture2D(tG,u); float k=1.-clamp(g.a,0.,1.); a*=k; e=e*k+max(g.rgb,0.)*uX; }
 if(uHas.w>.5) e+=texture2D(tB,vU).rgb*uBk;
 if(mx(uFlash)>1e-4){ vec2 d=(vU-uFlP.xy)/vec2(uNF.z,1.); float q=dot(d,d); e+=uFlash*mix(1.,.03+.8*exp(-q*22.)+1.5/(1.+q*140.),uFlP.z); }
 if(uGr.w>.002||uHk.x>.002||uSt>.002){      // 画面全体の色（放射熱線）。強く光る物はそのまま残し、日なたの面と煙だけを染める
  vec3 l=undev(clamp(x,0.,1.)), g=mix(vec3(1.),uGr.rgb,uGr.w); vec2 d=(vU-uGrP.xy)/vec2(uNF.z,1.); l=mix(l,vec3(dot(l,vec3(.3,.6,.1))),.45*uGr.w+.42*uSt*uGr.w)*g; e*=mix(g,vec3(1.),smoothstep(1.1,4.5,mx(e)));
  if(uSt>.002&&z<500.) l*=1.-stain(u,z);
  if(uHk.x>.002&&z<600.){ vec4 m=melt(u,z); l=l*(1.-.86*m.a)+m.rgb; }
  o=dv(l*a+e+uAir*uGr.w*(.10+.90*exp(-dot(d,d)*3.2)*uGrP.z)*(.10+1.05*(1.-exp(-max(z-3.,0.)/55.)))); }      // 光るのは奥の空気。手前の物は影絵になる
 else if(a<.9995||mx(e)>3e-4){ vec3 l=undev(clamp(x,0.,1.)); o=dv(l*a+e)+(x-dv(l))*a; }      // 何も重ならない画素は、描いたままの値を出す。重なる画素も、逆算の誤差を差し引く
 gl_FragColor=vec4(o,1.); }`;

// 暗視: 1 = 光を増やす筒（緑）、2 = 熱の画（白いほど熱い）。描き終えた画面を、もう 1 度通す
const F_NV = `uniform sampler2D t,z; uniform vec2 px; uniform float T,k,G,X; uniform vec4 n; varying vec2 vU;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// t は露出を掛ける前の明るさ。G = 露出 × 暗い所を強める倍率、X = 露出
vec3 s(vec2 o){ return pow(1.-exp(-max(texture2D(t,vU+o*px).rgb,0.)*G),vec3(1./2.2)); } float L(vec3 c){ return dot(c,vec3(.36,.52,.12)); }
void main(){ float a=px.y/px.x; vec2 c=(vU-.5)*vec2(a,1.); float r=length(c), f=floor(T*24.); vec2 g=floor(gl_FragCoord.xy/max(1.,.0016/px.y)); float n1=h(g+f*17.13), n2=h(g*.5+f*7.7); vec3 o;
 if(k<1.5){ float l=0.,b=0.; l=L(s(vec2(0.)))*.4+(L(s(vec2(1.2,0.)))+L(s(vec2(-1.2,0.)))+L(s(vec2(0.,1.2)))+L(s(vec2(0.,-1.2))))*.15; for(int i=0;i<10;i++){ float q=float(i)*2.399; vec2 d=vec2(cos(q),sin(q))*sqrt(float(i)+.5)*.0065/px.y; b+=max(0.,L(s(d))-.90)*1.5; }
  l=pow(l,.82)*1.05+b*.13; l+=(n1-.5)*(.05+.20*exp(-l*4.5))+step(.9985,n2)*.30*exp(-l*3.); l*=.94+.06*sin(gl_FragCoord.y*3.14159/max(1.,.0022/px.y)); l=max(l,0.)*mix(1.,.55,smoothstep(.25,.62,r)); o=mix(vec3(.004,.035,.012),vec3(.24,.98,.34),clamp(l,0.,1.))+vec3(.55,.1,.45)*smoothstep(.75,1.25,l); }
 else { vec3 p=s(vec2(0.)); float e=L(p)*5.-L(s(vec2(1.5,0.)))-L(s(vec2(-1.5,0.)))-L(s(vec2(0.,1.5)))-L(s(vec2(0.,-1.5)))-L(p), d=texture2D(z,vU).r, w=n.x*n.y/(n.y-d*(n.y-n.x)), sky=smoothstep(n.y*.30,n.y*.42,w); float m=max(p.r,max(p.g,p.b)), grn=smoothstep(.0,.16,(p.g-max(p.r,p.b))/max(m,.02)), hot=smoothstep(.10,.42,(p.r-p.b)/max(m,.02))*smoothstep(.12,.6,texture2D(t,vU).r*X)*smoothstep(1.02,1.35,p.r/max(p.g,.01));
  float l=mix(.30+.30*pow(L(p),.6),.44+.12*pow(L(p),.6),grn)+e*.55; l=mix(l,.24,smoothstep(150.,900.,w)*.7); l=mix(l,.05+.06*vU.y,sky); l=mix(l,1.,hot*(1.-sky*.3)); l+=(n1-.5)*.045+(h(vec2(floor(gl_FragCoord.y/max(1.,.0022/px.y)),f))-.5)*.018; o=vec3(clamp(l,0.,1.))*mix(1.,.8,smoothstep(.4,.9,r)); }
 gl_FragColor=vec4(o,1.); }`;
export class Post {
  nv = 0;      // 暗視の種類
  constructor(renderer, { quality = 'high' } = {}) {
    this.r = renderer; this.low = quality === 'low'; this.on = true; this.fx = new T.Scene(); this.fine = new T.Scene(); this.warp = new T.Scene();
    this.bloom = { k: .06, t: 8 }; this.flash = new T.Vector3(); this.flashAt = null; this.flashT = .07;
    this.v3 = new T.Vector3(); this.fl0 = new T.Vector3(); this.sz = new T.Vector2(); this.cc = new T.Color(); this.w = this.h = 0;
    const gl = renderer.getContext(); renderer.setRenderTarget(null); this.ns = Math.min(4, gl.getParameter(gl.SAMPLES)); this.f32 = !!gl.getExtension('EXT_color_buffer_float');
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.qs = new T.Scene(); this.q = new T.Mesh(g, null); this.q.frustumCulled = false; this.qs.add(this.q); this.qs.matrixWorldAutoUpdate = false;
    const U = this.u = {
      tS: V(null), tF: V(black), tG: V(black), tW: V(black), tB: V(black), tZ: V(null), tH: V(null), uNF: V(new T.Vector4()),
      uInv: V(invTab()), uFlash: V(new T.Vector3()), uFlP: V(new T.Vector3()), uGr: V(this.grade = new T.Vector4(1, 1, 1, 0)), uAir: V(this.air = new T.Vector3()), uGrP: V(new T.Vector3(.5, .5, 1)), uHt: V(this.heat = new T.Vector4(0, 0, 0, 1)), uHk: V(this.heatK = new T.Vector3()), uSt: this.soot = V(0), uCw: V(new T.Matrix4()), uX: V(1), uT: V(8), uBk: V(0), uHas: V(new T.Vector4())
    };
    const M = (f, u = U, o = {}) => new T.ShaderMaterial({ vertexShader: QV, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, blending: T.NoBlending, ...o });
    const P = k => ({ t: V(null), uP: V(new T.Vector2()), uK: V(k) });
    this.m = { z: M(F_DEPTH, U, { depthTest: true, depthWrite: true, depthFunc: T.AlwaysDepth }), br: M(F_BRIGHT), dn: M(F_DOWN, P(0)), up: M(F_UP, P(.8), ADD), last: M(F_LAST, U, { toneMapped: true }) };
  }
  rt(w, h, o = {}) { return new T.WebGLRenderTarget(w, h, { depthBuffer: false, type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, ...o }); }
  alloc(w, h) {
    this.free(); const a = w + 1 >> 1, b = h + 1 >> 1, near = { minFilter: T.NearestFilter, magFilter: T.NearestFilter }; this.w = w; this.h = h; this.zh = new T.DepthTexture(a, b, T.UnsignedIntType);
    // この印（isXRRenderTarget）があると、three.js は描画面にも、画面に描くときと同じ計算プログラムで現像と sRGB を掛ける。入る値は「画面の値」（0〜1）で、
    // 点ごとの平均の取り方も半透明の重なり方も、画面に直接描くときと同じになる。元の明るさは undev() で戻す
    // 画面の値なので 1 色 10 ビットで足りる（16 ビットの浮動小数より、4 点ずつ描いて平均する手間が 0.8 ms 軽い。1536×1152 で計った）
    this.S = this.rt(w, h, { depthBuffer: true, depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType), samples: this.ns,
      type: this.low ? T.UnsignedByteType : 'UNSIGNED_INT_2_10_10_10_REV', colorSpace: this.r.outputColorSpace });
    this.S.isXRRenderTarget = true; this.S.texture.internalFormat = this.low ? 'RGBA8' : 'RGB10_A2';
    this.H = this.rt(a, b, { type: this.f32 ? T.FloatType : T.HalfFloatType, format: T.RedFormat, depthBuffer: true, depthTexture: this.zh, ...near });
    this.B = []; for (let x = a, y = b, i = 0; i < (this.low ? 5 : 7) && Math.min(x, y) > 5; i++) { this.B.push(this.rt(x, y)); x = x + 1 >> 1; y = y + 1 >> 1; }
  }
  lay(k) { return this[k] ||= k === 'G' ? this.rt(this.w, this.h) : this.rt(this.H.width, this.H.height, { depthBuffer: true, depthTexture: this.zh }); }      // 使うときに初めて作る（F 煙、W ゆがみ、G 細かい粒）
  free() { for (const k of ['S', 'H', 'F', 'W', 'G', 'N']) if (this[k]) { this[k].depthTexture?.dispose(); this[k].dispose(); this[k] = null; } this.B?.forEach(b => b.dispose()); this.B = null; }
  pass(m, t) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.qs, this.qc); }
  busy(s) { return s.children.some(o => o.visible && (o.children.length > 0 || !o.geometry || ((o.geometry.instanceCount ?? 1) > 0 && (o.count ?? 1) > 0))); }
  out = null;      // 描き出す先。null = 画面。下ごしらえの試し描きは、ここに小さな描画面を入れて、画面には 1 度も描かない
  force = false;      // 軽い画質でも、重ね合わせの道すじで描く（その計算プログラムを、先に画面へ 1 度通しておくため）
  hold = false;      // 撃つ前の下ごしらえの間（show.js の warm）。試しに出した煙や火を、ふだんのコマには描かない
  render(scene, cam, dt = 1 / 60) {
    const R = this.r, u = this.u, fl = this.flash, X = Math.max(R.toneMappingExposure, 1e-6), fx = !this.hold && this.busy(this.fx), fi = !this.hold && this.busy(this.fine), wa = !this.hold && this.busy(this.warp), f0 = this.fl0;
    // 閃光は、描く前に、たった分だけ弱める（このコマで書き込まれたばかりの値は、1/60 秒を超えた分だけ）。わずかに小さくして覚えておくので、毎コマ同じ値を書き込む使い方（光線など）でもちらつかない
    const q = Math.exp(-(fl.equals(f0) ? dt : Math.max(0, dt - 1 / 60)) / this.flashT), g = this.glare, k = g > 0 ? Math.max(0, (g + .12) * q - .12) / g : 0;
    f0.copy(fl.set(fl.x * k, fl.y * k ** 1.12, fl.z * k ** 1.3).multiplyScalar(.9999)); const fs = this.glare > 1e-3;      // 弱まるほど、少しだけ赤みが残る
    D.uExp.value = u.uX.value = X;
    if (!this.on || !cam.isPerspectiveCamera || (this.low && !fx && !fi && !wa && !fs && !(this.grade.w > .002 || this.heatK.x > .002 || this.soot.value > .002) && !this.force && !this.nv)) { R.setRenderTarget(this.out); R.render(scene, cam); R.setRenderTarget(null); return; }      // 軽い画質では、重ねる物が無いコマは画面に直接描く（見え方は同じ）
    R.getDrawingBufferSize(this.sz); if (this.sz.x !== this.w || this.sz.y !== this.h || !this.S) this.alloc(this.sz.x, this.sz.y);
    const { S, H, B, m } = this, ar = R.info.autoReset, ac = R.autoClear, ca = R.getClearAlpha(), pix = 2 * Math.tan(cam.fov * Math.PI / 360) / cam.zoom; R.getClearColor(this.cc);
    const end = this.out; if (this.nv) this.out = this.N ||= this.rt(this.w, this.h, { type: T.HalfFloatType }); S.resolveDepthBuffer = this.nv > 1 || fx || fi || wa || this.grade.w > .002 || this.heatK.x > .002 || this.soot.value > .002; u.uCw.value.copy(cam.matrixWorld); this.heatK.y = pix / 2; R.setRenderTarget(S); R.render(scene, cam);      // 重ねる物が無いコマは、奥行きを読める形に落とす手間を省く
    R.info.autoReset = false; R.autoClear = false;
    u.uNF.value.set(cam.near, cam.far, H.height / H.width, 0); u.tZ.value = S.depthTexture; u.tS.value = S.texture; u.tH.value = H.texture; u.uHas.value.set(+fx, +fi, +wa, +(this.bloom.k > 0));
    const layer = (k, s) => {
      const t = this.lay(k), full = k === 'G'; D.uDepth.value = full ? S.depthTexture : H.texture; D.uNF.value.set(cam.near, cam.far, 0, full ? 1 : 0);
      D.uPxF.value.set(1 / t.width, 1 / t.height); D.uPix.value = pix / t.height;
      R.setRenderTarget(t); R.setClearColor(0, 0); R.clear(true, false, false); R.render(s, cam); R.setClearColor(this.cc, ca); return t.texture;
    };
    if (fx || wa) this.pass(m.z, H); u.tF.value = D.uFx.value = fx ? layer('F', this.fx) : black; u.tG.value = fi ? layer('G', this.fine) : black; u.tW.value = wa ? layer('W', this.warp) : black;
    if (this.bloom.k > 0) {      // にじみ: 明るい所だけを取り出し、縮小を重ねてから、大きい絵へ足し戻していく
      const n = B.length, d = m.dn.uniforms, p = m.up.uniforms, s = p.uK.value; u.uT.value = this.bloom.t; this.pass(m.br, B[0]);
      for (let i = 1; i < n; i++) { const a = B[i - 1]; d.t.value = a.texture; d.uP.value.set(1 / a.width, 1 / a.height); d.uK.value = i === 1 ? 1 : 0; this.pass(m.dn, B[i]); }
      for (let i = n - 1; i > 0; i--) { p.t.value = B[i].texture; p.uP.value.set(1 / B[i].width, 1 / B[i].height); this.pass(m.up, B[i - 1]); }
      u.tB.value = B[0].texture; u.uBk.value = this.bloom.k * (1 - s) / (1 - s ** n);
    }
    if (fs && this.flashAt) {
      const q = this.v3.copy(this.flashAt).applyMatrix4(cam.matrixWorldInverse), k = q.z < -.1; q.applyMatrix4(cam.projectionMatrix); u.uFlP.value.set(k ? q.x * .5 + .5 : 9, k ? q.y * .5 + .5 : 9, 1);      // 目の後ろの光は、ほとんどかぶらない
    } else u.uFlP.value.z = 0;
    if (this.grade.w > .002 && this.gradeAt) { const q = this.v3.copy(this.gradeAt).applyMatrix4(cam.matrixWorldInverse), k = q.z < -.1; q.applyMatrix4(cam.projectionMatrix); u.uGrP.value.set(k ? q.x * .5 + .5 : .5, k ? q.y * .5 + .5 : .5, k ? 1 : .35); }
    u.uFlash.value.copy(fl); this.pass(m.last, this.out); if (this.nv) { this.out = end; const q = m.nv ||= new T.ShaderMaterial({ vertexShader: QV, fragmentShader: F_NV, uniforms: { t: V(null), z: V(null), px: V(new T.Vector2()), T: V(0), k: V(1), G: V(1), X: V(1), n: V(new T.Vector4()) }, depthTest: false, depthWrite: false, toneMapped: false, blending: T.NoBlending }), n = q.uniforms; n.t.value = this.N.texture; n.z.value = S.depthTexture; n.px.value.set(1 / this.w, 1 / this.h); n.T.value = performance.now() / 1000 % 500; n.k.value = this.nv; n.G.value = X * (this.nvG || 1) * (this.nvK || 1); n.X.value = X; n.n.value.set(cam.near, cam.far, 0, 0); this.pass(q, end); } if (this.out) R.setRenderTarget(null); R.autoClear = ac; R.info.autoReset = ar;
  }
  get glare() { return Math.max(this.flash.x, this.flash.y, this.flash.z); }      // いまの閃光の強さ（目の慣れの計測を休むかどうかに使う）
  dispose() { this.free(); for (const k in this.m) this.m[k].dispose(); this.u.uInv.value.dispose(); this.q.geometry.dispose(); }
}
