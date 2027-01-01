// 木・生け垣・草。形と置き場所は Blender 版と同じ（tools/web_veg.py が作る）。近い木は幹の筒と葉のかたまりの板、遠い木は読み込んだ後に焼いた 8 方位 × 3 段の絵 1 枚
import * as T from '../lib/three.module.min.js';
import { U, HAZE, SHADOW, FIRE, LAWN } from './uber.js';
export const LAWNV = LAWN.replace('uniform sampler2D uTurf','uniform highp sampler2D uTurf');



export const COM = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2DShadow;
#define PI 3.14159265
uniform vec3 uSunD, uSunC, uAmbU, uAmbD, uNear, uEye; uniform float uTime, uWind, uSnow, uWet, uLamp, uNite, uHard; uniform sampler2D uPal, uGnd, uGrime; uniform vec4 uTopBox, uHaze;
float h1(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec4 pal(float l,int k){ return texelFetch(uPal,ivec2(k,int(l+.5)),0); }
uniform float uSea;      // 葉の季節: 0 夏と冬、1 秋、2 春
void seas(float l,float id,float k,inout vec3 D,inout vec3 L,inout vec3 R){ if(uSea<.5) return; float a=h1(id*7.31+.7), b=h1(id*3.17+5.1), c=h1(id*1.137+8.3); vec4 A=pal(l,4), B=pal(l,5); if(uSea<1.5){ if(A.a<.5) return; vec3 m=mix(vec3(.92,.74,.85),vec3(1.,1.22,1.1),c)*mix(.60,1.05,b), C=pal(l,6).rgb; float g=smoothstep(.42,.92,mix(-.30,.95,a)+(.6-k)*.40);
   D=mix(mix(C,B.rgb,.45)*.80*m,D*vec3(1.55,1.05,.80),g); L=mix(mix(B.rgb,A.rgb,.35+.5*c)*.86*m,L*vec3(1.60,1.05,.75),g); R=mix(mix(B.rgb,A.rgb,.6)*1.15*m,R*vec3(1.15,.85,.75),g); return; }
 if(B.a>1.5){ vec3 f=mix(vec3(.80,.555,.565),vec3(.80,.68,.665),a); L=f*.78; D=vec3(.085,.060,.050); R=f*.50*smoothstep(.3,.8,k); } else if(B.a>.5){ vec3 f=c<.86?mix(vec3(.17,.24,.040),vec3(.26,.29,.055),a):mix(vec3(.17,.115,.050),vec3(.21,.165,.055),a); L=f; D=f*.55; R=f*1.25; } }      // 桜の花 / 芽吹き（黄緑の木と、赤茶の若芽の木）
`;
// 葉の光: 表に当たる光、裏から透ける光、空と地面からの光、夜の灯り
export const LEAF = SHADOW + FIRE + /* glsl */`
uniform float uWin; vec3 under(float a,float h){ float k=(1.-(.46+.54*a))*(1.-.55*uWin)*(1.-smoothstep(1.2,8.,h)); return mix(vec3(1.),vec3(.88,1.,.72),min(1.,k*1.6))*(1.-k); }      // a: 地面で空の見える量、h: 地面からの高さ
vec3 tint(vec3 c,float id,float mixd){ float a=h1(id*1.37+3.1), b=h1(id*2.71+9.4); c*=.84+.32*a; vec3 o=vec3(1.20,1.01,.80), g=vec3(.80,.99,1.12); return c*mix(vec3(1.),b<.5?mix(o,vec3(1.),b*2.):mix(vec3(1.),g,b*2.-1.),mixd*.75); }
vec3 leafLit(vec3 al,vec3 tr,vec3 N,vec3 V,float occ,float sh,vec3 wp,float z0){ if(uBnN>0){ float k=min(1.,burnt(wp).x); al=mix(al,vec3(.014,.012,.010),k*.94); tr*=1.-k; } float nl=dot(N,uSunD), f=clamp(nl*.80+.10,0.,1.)*.70, b=clamp(.22-nl*.78,0.,1.)*(.42+.7*pow(max(0.,dot(-V,uSunD)),3.)); vec4 g=texture2D(uGnd,(wp.xy-uTopBox.xy)/uTopBox.zw); vec3 lamp=g.rgb*g.rgb*vec3(2.45,2.05,1.50)*uLamp*exp(-max(0.,wp.z-z0)*.42)+uNite*.0015*vec3(.66,.82,1.);
  float ks=uSnow*smoothstep(.10,.62,N.z+.25*(occ-.5)); al=mix(al,vec3(.80,.83,.88),ks); tr*=1.-ks; vec3 am=mix(uAmbD*(.5+.5*occ),uAmbU,clamp(N.z*.5+.5,0.,1.))*mix(.46,1.,occ); vec3 ud=under(g.a,max(0.,wp.z-z0)*2.5); am*=ud; vec3 c=al*(uSunC*sh*f*mix(.55,1.,occ)+am*.62)+tr*(uSunC*sh*b*mix(.35,1.,occ)+am*.20)+al*lamp; if(uFlN>0) c+=fireLeaf(wp,N,.4,.3,al,tr*.7); float fr=1.-max(0.,dot(N,V)); c+=uAmbU*ud*(.010+.035*fr*fr*fr)*clamp(N.z*.7+.4,0.,1.)*mix(.2,1.,occ)*(1.-ks);      // 葉のつや: 空が白っぽく映る
  c=mix(vec3(dot(c,vec3(.25,.65,.10))),c,.84); return c/PI; }
`;
export const END = /* glsl */`gl_FragColor=vec4(col,1.); ${HAZE}
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
const INST = /* glsl */`mat4 im=instanceMatrix; vec4 I=vec4(im[0].w,im[1].w,im[2].w,0.); im[0].w=im[1].w=im[2].w=0.; vec3 org=im[3].xyz; float sz=length(im[2].xyz), sx=length(im[0].xyz);`;
const SWAY = /* glsl */`{ float h=max(0.,w.z-org.z), a=uWind*.0009*h*h, p=uTime*.9+org.x*.13+org.y*.11; w.xy+=a*vec2(sin(p)+.4*sin(p*2.7+1.),.7*sin(p*.83+2.)+.3*sin(p*3.1)); }`;

const WV = /* glsl */`${COM} attribute vec2 aU; uniform float uPS, uFl; varying vec2 vU; varying vec3 vN, vW, vViewPosition; varying vec4 vI; varying float vH;
void main(){ ${INST} vec4 w=im*vec4(position*uPS,1.); vN=normalize(mat3(im)*(normal/vec3(sx*sx,sx*sx,sz*sz))); vH=w.z-org.z;
#ifndef BAKE
 if(position.z*uPS<-.01){ w.xy+=vN.xy*uFl*sx; w.z-=.35; }      // 根元は少し太らせ、斜面でも切り口が見えないように深く埋める
 ${SWAY}
#endif
 vW=w.xyz; vI=vec4(I.xyz,org.z); vU=aU/256.; vec4 mv=viewMatrix*w; vViewPosition=-mv.xyz; gl_Position=projectionMatrix*mv; }`;
const WF = /* glsl */`${COM} ${LEAF} varying vec2 vU; varying vec3 vN, vW, vViewPosition; varying vec4 vI; varying float vH;
float bark(vec2 u){ return texture2D(uGrime,vec2(u.x*1.7,u.y*.19)).r*.50+texture2D(uGrime,vec2(u.x*4.9+.3,u.y*.61)).g*.32+texture2D(uGrime,vec2(u.x*13.,u.y*2.1)).b*.18; }
void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 g=texture2D(uGrime,vec2(vU.x*.55,vU.y*.10)).rgb; float cr=texture2D(uGrime,vec2(vU.x*2.1+g.r*.12,vU.y*.21)).r, l=.62+.76*cr*g.b*2.;
#ifdef BAKE
 vec3 n=(viewMatrix*vec4(N,0.)).xyz; gl_FragColor=vec4(.30*clamp(l*.55,0.,1.),n.xy*.5+.5,1.); return;
#else
 if(vI.x<1.&&ign(gl_FragCoord.xy)>vI.x) discard; { float h=bark(vU); vec3 px=dFdx(vW), py=dFdy(vW), r1=cross(py,N), r2=cross(N,px); float dt=dot(px,r1); N=normalize(abs(dt)*N-sign(dt)*(dFdx(h)*r1+dFdy(h)*r2)*.045*smoothstep(.35,1.7,length(vViewPosition))); l*=clamp(.35+1.30*h,.45,1.35); float m=texture2D(uGrime,vec2(vU.x*.9+.17,vU.y*.42)).g*.6+texture2D(uGrime,vec2(vU.x*2.3,vU.y*1.1+.4)).r*.4; l*=mix(1.18,.74,smoothstep(.47,.54,m)); } vec3 al=pal(vI.z,3).rgb*l*(.88+.24*h1(vI.y*3.7)); al=mix(vec3(dot(al,vec3(.3,.6,.1))),al,.72); al=mix(al,al*vec3(.72,.86,.62),.5*smoothstep(.4,.7,g.b)*smoothstep(3.,.2,vH)); al*=1.-.35*uWet;
 vec3 V=normalize(cameraPosition-vW); float sh=sunS(vW+N*.05+uSunD*.13); if(uBnN>0) al=mix(al,vec3(.014,.013,.012),min(1.,burnt(vW).x)*.95); vec4 gl=texture2D(uGnd,(vW.xy-uTopBox.xy)/uTopBox.zw); al=mix(al,vec3(.80,.83,.88),uSnow*max(smoothstep(.35,.8,N.z),.5*smoothstep(.55,.9,dot(N.xy,vec2(-.6,.8))*g.r*1.8)*step(vH,9.)));
 vec3 am=mix(uAmbD,uAmbU,N.z*.5+.5)*mix(.75,.42,smoothstep(1.5,5.,vH))*under(gl.a,vH)*mix(.45,1.,smoothstep(-.05,.55,vH)); al*=mix(.62,1.,smoothstep(0.,.45,vH)); vec3 col=al/PI*(uSunC*sh*max(0.,dot(N,uSunD))+fireLit(vW,N,.1)+am+gl.rgb*gl.rgb*vec3(2.45,2.05,1.50)*uLamp*exp(-vH*.42)+uNite*.0018*vec3(.66,.82,1.)); ${END}
#endif
}`;

const CV = /* glsl */`${COM} attribute vec4 aO, aC; uniform float uPS, uHalf, uGrow, uQ, uBare; varying vec2 vUv; varying vec3 vNo, vW, vViewPosition; varying vec4 vI, vS;
void main(){ ${INST} vec4 w=im*vec4(position*uPS,1.); vNo=normalize(mat3(im)*(aO.xyz/vec3(sx*sx,sx*sx,sz*sz))+vec3(0.,0.,.08));
 float r=aC.w/255., an=(r-.5)*1.5, sg=fract(r*7.3)<.5?-1.:1.;
#ifndef BAKE
 ${SWAY} an+=uWind*.055*sin(uTime*(1.7+r*1.6)+r*40.+w.x*.7); w.xyz+=uWind*.02*vec3(sin(uTime*2.1+r*50.),cos(uTime*1.8+r*31.),0.);
#endif
 vec2 q=aC.xy*2.-1.; vec2 k=mat2(cos(an),sin(an),-sin(an),cos(an))*q*uHalf*uGrow*sx*(.80+.42*fract(r*13.7)); vec4 mv=viewMatrix*w; mv.xy+=k;
#ifdef SHADOWPASS
 mv.z-=.10;
#endif
 float c=mod(aC.z,2.), rw=uQ+2.*uBare; vUv=vec2((c+(sg>0.?aC.x:1.-aC.x))*.5,1.-(rw+1.-aC.y)*.25); vS=vec4(cos(an)*sg,sin(an)*sg,sin(an),cos(an)); vW=(vec4(mv.xyz-viewMatrix[3].xyz,0.)*viewMatrix).xyz; vI=vec4(I.xyz,aO.w); vViewPosition=-mv.xyz; gl_Position=projectionMatrix*mv; }`;
const CF = /* glsl */`${COM} ${LEAF} uniform sampler2D uLeaf; uniform float uHalf, uBare, uZ0; varying vec2 vUv; varying vec3 vNo, vW, vViewPosition; varying vec4 vI, vS;
void main(){ vec4 s=texture2D(uLeaf,vUv); float a=s.a;
#ifdef SHADOWPASS
 if(a<mix(.42,.30,uBare)) discard; gl_FragColor=vec4(1.);
#else
#ifdef BAKE
 if(a<(uBare>.5?.06+.88*ign(gl_FragCoord.xy+vI.y*517.):.40)) discard; vec3 n=vec3(s.gb*2.-1.,0.); n.z=sqrt(max(.05,1.-dot(n.xy,n.xy))); n.xy=vec2(n.x*vS.x+n.y*-vS.z,n.x*vS.y+n.y*vS.w); vec3 M=normalize(normalize((viewMatrix*vec4(vNo,0.)).xyz)*1.1+n*.8); float L=clamp(s.r*1.75,0.,1.)*mix(.30,1.,vI.w); gl_FragColor=vec4(uBare>.5?.30*clamp(s.r*1.9,0.,1.):.35+.65*L,M.xy*.5+.5,1.);
#else
 if(vI.x<1.&&ign(gl_FragCoord.xy)>vI.x) discard; float nf=smoothstep(.55,1.5,length(vViewPosition)); if(nf<=0.||uHard>.5&&nf<ign(gl_FragCoord.xy)) discard; float lod=length(vec2(dFdx(vUv.x),dFdy(vUv.y)))*512.; float a0=a; a*=1.+.30*log2(max(1.,lod)); a=clamp((a-.46)/max(fwidth(a),.02)+.5,0.,1.); if(uBare>.5){ a=mix(clamp((a0-.40)/max(fwidth(a0),.02)+.5,0.,1.),a0,smoothstep(1.,3.,lod)); a=clamp(a+(ign(gl_FragCoord.xy+vI.y*517.)-.5)*.24*step(a,.98)*step(.03,a)*(1.-uHard),0.,1.); if(uHard>.5){ if(a<ign(gl_FragCoord.xy+vI.y*517.)) discard; a=1.; } } if(a<.06) discard;
 vec3 n=vec3(s.gb*2.-1.,0.); n.z=sqrt(max(.05,1.-dot(n.xy,n.xy))); n.xy=vec2(n.x*vS.x+n.y*-vS.z,n.x*vS.y+n.y*vS.w); vec3 N=normalize(vNo*1.1+(vec4(n,0.)*viewMatrix).xyz*.8), V=normalize(cameraPosition-vW); vec4 D=pal(vI.z,0), L=pal(vI.z,1), R=pal(vI.z,2); vec3 al,tr; float occ=vI.w;
 if(uBare>.5){ al=vec3(L.a,D.a,R.a)*(.5+1.2*s.r); tr=vec3(0.); } else { float k=clamp(s.r*1.75,0.,1.); vec3 d=D.rgb, l=L.rgb, r=R.rgb; seas(vI.z,vI.y,k,d,l,r); al=tint(mix(d,l,k)*(.35+.95*k),vI.y,pal(vI.z,3).a); tr=tint(r,vI.y,pal(vI.z,3).a)*(.35+.65*k); }
 vec3 jt=(vec4(n,0.)*viewMatrix).xyz; float sh=(.5*sunVis(vW+uSunD*uHalf*.75+jt*uHalf*.55)+.5*sunVis(vW+uSunD*uHalf*.35-jt*uHalf*.45))*smokeSh(vW); vec3 col=leafLit(al,tr,N,V,occ,sh,vW,vW.z-3.); ${END} gl_FragColor.a=a*nf;
#endif
#endif
}`;

// 遠い木: 焼いた絵を、見ている向きに合わせて選ぶ
const FV = /* glsl */`${COM} attribute vec4 aP, aS; attribute vec2 aR; uniform vec3 uFrom; uniform float uDepth; varying vec3 vUv, vRt, vUp, vFw, vW, vViewPosition, vBl; varying vec4 vI; varying float vFade;
void main(){ float H=aR.x*aS.y, R=aR.y*aS.x*1.06; vec3 c=aP.xyz+vec3(0.,0.,H*.5); vec3 e=uDepth>.5?uFrom:cameraPosition-c; float d=length(cameraPosition-c); e=normalize(e); vFade=uDepth>.5?1.:clamp((d-uNear.y)/uNear.z+1.,0.,1.); if(vFade<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
 float el=asin(clamp(e.z,-.1,1.)), r=h1(aS.w*1.9); float ei=el<.35+(r-.5)*.12?0.:el<.92+(r-.5)*.12?1.:2.; float az=atan(e.y,e.x)-aP.w, k=floor(mod(az/.78539816+.5+(r-.5)*.3,8.)); float hh=(H*.5*cos(el)+R*sin(max(el,0.)))*1.03; vec3 rt=normalize(vec3(-e.y,e.x,1e-5)), up=cross(e,rt); vec2 q=uv*2.-1.; vec3 w=c+rt*q.x*R+up*q.y*hh; if(uDepth<.5) w+=e*R*.35; vBl=vec3(q,R); vUv=vec3((k+uv.x)/8.,(ei+uv.y)/3.,aS.z); vRt=rt; vUp=up; vFw=e; vI=vec4(aS.w,uv.y,aP.z,H); vW=w; vec4 mv=viewMatrix*vec4(w,1.); vViewPosition=-mv.xyz; gl_Position=projectionMatrix*mv; }`;
const FF = /* glsl */`${COM} ${LEAF} uniform sampler2DArray uImp; uniform float uDepth; varying vec3 vUv, vRt, vUp, vFw, vW, vViewPosition, vBl; varying vec4 vI; varying float vFade;
void main(){ vec4 s=texture(uImp,vUv); float a=s.a; if(uDepth>.5){ if(a<.4) discard; gl_FragColor=vec4(1.); return; } if(vFade<1.&&ign(gl_FragCoord.xy)<=1.-vFade) discard; vec2 fw=fwidth(vUv.xy)*vec2(1024.,384.); float lod=log2(max(1.,max(fw.x,fw.y))); float a0=a; a*=1.+.22*lod; a=clamp((a-.42)/max(fwidth(a),.02)+.5,0.,1.); if(s.r<.325){ a=clamp(a0*1.05+(ign(gl_FragCoord.xy)-.5)*.24*step(a0,.95)*(1.-uHard),0.,1.); if(uHard>.5){ if(a<ign(gl_FragCoord.xy)) discard; a=1.; } } if(a<.06) discard; vec3 n=vec3(s.gb*2.-1.,0.); n.z=sqrt(max(.02,1.-dot(n.xy,n.xy))); vec3 N=normalize(vRt*n.x+vUp*n.y+vFw*n.z); vec3 V=vFw, al, tr; float occ=1.; vec4 D=pal(vUv.z,0), L=pal(vUv.z,1), R=pal(vUv.z,2), B=pal(vUv.z,3);
 if(s.r<.325){ al=mix(B.rgb,vec3(L.a,D.a,R.a),smoothstep(.3,.6,vI.y))*(s.r/.30)*1.9; tr=vec3(0.); occ=.75; } else { float k=(s.r-.35)/.65; occ=clamp(k*1.5,0.,1.); vec3 d=D.rgb, l=L.rgb, r=R.rgb; seas(vUv.z,vI.x,k,d,l,r); al=tint(mix(d,l,clamp(k*1.25,0.,1.))*(.40+.95*k),vI.x,B.a); tr=tint(r,vI.x,B.a)*(.35+.65*k); }
 vec3 P=vW+vFw*vBl.z*(sqrt(max(0.,1.-dot(vBl.xy,vBl.xy)))-.35), jt=(vRt*n.x+vUp*n.y)*vBl.z;      // 影は、平らな板の上でなく、樹冠の丸みの上で読む（板どうしが交わると、影の端が直線になる）。葉の向きで散らして境をほぐす
 float sh=(farSh(P+uSunD*2.2+jt*.40)+farSh(P+uSunD*(2.2+vBl.z*.30)-jt*.30)+farSh(P+uSunD*(2.2+vBl.z*.60)+jt.yzx*.35))/3.*smokeSh(vW)*mix(.45,1.,smoothstep(.0,.35,vI.y)); vec3 col=leafLit(al,tr,N,V,occ,sh,vW,vI.z); ${END} gl_FragColor.a=a; }`;

const SAKURA = [[-80, -152], [-88, -163], [-101, -164], [-71, -167], [-78, -172], [-96, -173], [-75, -181], [-117, -174], [-323, 141], [-311, 142], [-302, 143], [-291, 141], [-260, 141], [-244, 146], [-232, 144], [-267, -173], [-272, -184], [-258, -200]];      // 鴨池の南東の岸の桜（2019 年 4 月の空撮。位置は、そこにある落葉樹のうち岸に近い 8 本とした）と、部室棟の前の土手の桜（7 本）
const SPROUT = ['keyaki', 'konara', 'konara_f', 'zoki', 'naegi', 'kabudachi', 'momiji', 'shinanoki'];      // 4 月初めに芽吹いている木。同じ樹種でも 2 つの形のうち片方だけで、もう片方はまだ裸
export class Veg {
  constructor(renderer, scene, gunzip, base, quality) { Object.assign(this, { r: renderer, s: scene, gunzip, base, low: quality === 'low' }); U.uHard.value = this.low ? 1 : 0; this.root = new T.Group(); this.root.name = 'veg'; this.root.matrixAutoUpdate = false; this.dirty = true; this.last = new T.Vector3(1e9, 0, 0); this.L = this.low ? { a: 14, b: 38, na: 24, nb: 80, px: 80 } : { a: 30, b: 74, na: 80, nb: 340, px: 144 }; }
  async load() {
    const [J, buf] = await Promise.all([fetch(this.base + 'veg.json').then(r => r.json()), this.gunzip(this.base + 'veg.bin.gz')]); this.J = J; const tl = new T.TextureLoader(), A = (C, [o, n], k) => new C(buf, o, n * k); this.names = Object.keys(J.sp); const N = this.names.length, pal = new Float32Array(N * 2 * 32); this.V = [];
    await Promise.all(this.names.map(async (k, si) => {
      const S = J.sp[k], t = await tl.loadAsync(`${this.base}leaf_${k}.webp`); t.colorSpace = T.NoColorSpace; t.premultiplyAlpha = false; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; S.v.forEach((v, q) => {
        const id = si * 2 + q; pal.set([...S.d, S.tw[1], ...S.l, S.tw[0], ...S.t, S.tw[2], S.bc[0] * .15, S.bc[1] * .125, S.bc[2] * .095, S.mixed], id * 32); if (S.au) S.au.forEach((c, i) => pal.set([...c, i ? 0 : 1], id * 32 + 16 + i * 4)); pal[id * 32 + 23] = k === 'sakura' ? 2 : S.ever ? 0 : 1;
        const w = new T.BufferGeometry(); w.setAttribute('position', new T.BufferAttribute(A(Int16Array, v.wood.p, 3), 3)); w.setAttribute('normal', new T.BufferAttribute(A(Int8Array, v.wood.n, 3), 3, true)); w.setAttribute('aU', new T.BufferAttribute(A(Int16Array, v.wood.u, 2), 2)); w.setIndex(new T.BufferAttribute(A(Uint16Array, v.wood.i, 3), 1));
        const c = A(Int16Array, v.card, 8), n = v.card[1], P = new Int16Array(n * 12), O = new Int8Array(n * 16), C = new Uint8Array(n * 16), X = new Uint16Array(n * 6); for (let i = 0; i < n; i++) { const r = (i * 97 + 31) % 256; for (let j = 0; j < 4; j++) { const a = i * 4 + j; P.set([c[i * 8], c[i * 8 + 1], c[i * 8 + 2]], a * 3); O.set([c[i * 8 + 4] >> 8, c[i * 8 + 5] >> 8, c[i * 8 + 6] >> 8, c[i * 8 + 7] >> 8], a * 4); C.set([j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0, i % 2, r], a * 4); } X.set([0, 1, 2, 0, 2, 3].map(e => e + i * 4), i * 6); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('aO', new T.BufferAttribute(O, 4, true)); g.setAttribute('aC', new T.BufferAttribute(C, 4)); g.setIndex(new T.BufferAttribute(X, 1)); this.V[id] = { k, q, S, real: v.real, dbh: v.dbh || .12, cb: v.cb || 1.5, half: v.half, ps: v.ps, wood: w, card: g, n, tex: t, ever: S.ever };
      });
    })); U.uPal.value = new T.DataTexture(pal, 8, N * 2, T.RGBAFormat, T.FloatType); U.uPal.value.needsUpdate = true;
    const M = this.names.reduce((s, k) => s + J.sp[k].inst[1], 0), I = this.I = new Float32Array(M * 8); let o = 0; this.names.forEach((k, si) => { const a = A(Float32Array, J.sp[k].inst, 8); for (let i = 0; i < a.length; i += 8) { I.set(a.subarray(i, i + 6), o); I[o + 6] = si * 2 + a[i + 6]; I[o + 7] = a[i + 7]; o += 8; } }); this.M = M; { const sk = this.names.indexOf('sakura'), rh = J.sp.sakura.v.map(v => v.real[0]); if (sk >= 0) for (const [x, y] of SAKURA) { let b = -1, bd = 9; for (let i = 0; i < I.length; i += 8) { const d = Math.hypot(I[i] - x, I[i + 1] - y); if (d < bd && !J.sp[this.names[I[i + 6] >> 1]].ever) { bd = d; b = i; } } if (b >= 0) { const q = I[b + 6] & 1, h = Math.min(9.5, Math.max(6, I[b + 5] * J.sp[this.names[I[b + 6] >> 1]].v[q].real[0])), k = h / rh[q]; I[b + 4] = k; I[b + 5] = k; I[b + 6] = sk * 2 + q; } } } this.build(); return this;
  }
  // 幹の当たり判定。竹のように根元から何本も出る種類は、株のまん中の 1 本で代える
  trunks(col) { const I = this.I; for (let i = 0; i < this.M; i++) { const o = i * 8, v = this.V[I[o + 6]]; col.cyl(I[o], I[o + 1], I[o + 2] - .5, I[o + 2] + Math.max(3, v.cb * I[o + 5]), Math.max(.05, v.dbh * .5 * I[o + 4])); } }
  mat(vs, fs, u = {}, o = {}, d = {}) { return new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: Object.assign({}, U, u), side: T.DoubleSide, defines: d, ...o }); }
  build() {
    const a2c = !this.low, cap = [this.L.na, this.L.nb, this.low ? 160 : 700]; this.set = []; this.V.forEach((v, id) => {
      if (!v) return; const u = { uPS: { value: v.ps }, uHalf: { value: v.half }, uGrow: { value: 1 }, uQ: { value: v.q }, uBare: { value: 0 }, uFl: { value: Math.min(.10, v.dbh * .24) }, uLeaf: { value: v.tex } }; v.u = u; const mw = this.mat(WV, WF, u, { side: T.FrontSide }), mc = this.mat(CV, CF, u, { alphaToCoverage: a2c }), mc1 = this.mat(CV, CF, { ...u, uGrow: { value: 1.62 } }, { alphaToCoverage: a2c }), ms = this.mat(CV, CF, { ...u, uGrow: { value: 1.62 } }, {}, { SHADOWPASS: 1 }); const g1 = v.card.clone(); g1.setDrawRange(0, Math.floor(v.n * .36) * 6);
      const mk = (g, m, n, cast) => { const o = new T.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.frustumCulled = false; o.count = 0; o.castShadow = cast; o.receiveShadow = false; o.matrixAutoUpdate = false; this.root.add(o); return o; };
      const e = { v, w0: mk(v.wood, mw, cap[0] + cap[1]), c0: mk(v.card, mc, cap[0]), c1: mk(g1, mc1, cap[1]), sw: mk(v.wood, mw, cap[2], true), sc: mk(g1, mc1, cap[2], true), n: [0, 0, 0] }; e.sc.customDepthMaterial = ms; e.sw.customDepthMaterial = this.mat(WV, 'precision highp float; void main(){ gl_FragColor=vec4(1.); }', u, { side: T.DoubleSide }); for (const o of [e.sw, e.sc]) { o.onBeforeShadow = () => { o.count = e.n[2]; }; o.onAfterShadow = () => { o.count = 0; }; } this.set[id] = e;
    });
    const q = new T.InstancedBufferGeometry(); q.setAttribute('position', new T.BufferAttribute(new Float32Array(12), 3)); q.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); q.setIndex([0, 1, 2, 0, 2, 3]); this.fP = new T.InstancedBufferAttribute(new Float32Array(this.M * 4), 4); this.fS = new T.InstancedBufferAttribute(new Float32Array(this.M * 4), 4); this.fR = new T.InstancedBufferAttribute(new Float32Array(this.M * 2), 2); q.setAttribute('aP', this.fP); q.setAttribute('aS', this.fS); q.setAttribute('aR', this.fR); q.instanceCount = this.M; this.uI = { value: null };
    this.far = new T.Mesh(q, this.mat(FV, FF, { uImp: this.uI, uDepth: { value: 0 }, uFrom: { value: new T.Vector3(0, 0, 1) } }, { alphaToCoverage: a2c })); this.far.frustumCulled = false; this.root.add(this.far); this.farD = new T.Mesh(q, this.mat(FV, FF, { uImp: this.uI, uDepth: { value: 1 }, uFrom: { value: new T.Vector3(0, 0, 1) } })); this.farD.frustumCulled = false; this.s.add(this.root);
  }
  // 遠い木の絵を焼く。季節が変わったときだけ
  bake(bare) {
    const R = this.r, px = this.L.px, W = px * 8, Hh = px * 3, n = this.V.length, big = new T.WebGLRenderTarget(W * 2, Hh * 2, { depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.imp?.dispose(); const rt = this.imp = new T.WebGLArrayRenderTarget(W, Hh, n, { depthBuffer: false }); rt.texture.minFilter = T.LinearMipmapLinearFilter; rt.texture.magFilter = T.LinearFilter; rt.texture.generateMipmaps = true; rt.texture.anisotropy = 2; const s = new T.Scene(), I4 = new T.Matrix4(), cam = new T.OrthographicCamera(); cam.up.set(0, 0, 1);
    const dq = new T.Scene(), uD = { t: { value: big.texture } }; dq.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: uD, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D t; void main(){ ivec2 p=ivec2(gl_FragCoord.xy)*2; vec4 s=vec4(0.); float a=0.; for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec4 q=texelFetch(t,p+ivec2(x,y),0); s+=vec4(q.rgb*q.a,q.a); } a=s.a*.25; if(s.a<.5){ s=vec4(0.); for(int r=1;r<7&&s.a<.5;r++) for(int k=0;k<8;k++){ float g=float(k)*.785; vec4 q=texelFetch(t,p+ivec2(vec2(cos(g),sin(g))*float(r*2)),0); s+=vec4(q.rgb*q.a,q.a); } } gl_FragColor=vec4(s.a>0.?s.rgb/s.a:vec3(.5),a); }' })));
    const old = R.getRenderTarget(), cc = R.getClearColor(new T.Color()), ca = R.getClearAlpha(), ac = R.autoClear, sh = R.shadowMap.enabled, sa = R.shadowMap.autoUpdate; R.shadowMap.enabled = false; R.setClearColor(0x808080, 0); R.autoClear = false; const mw = this.mat(WV, WF, {}, { side: T.DoubleSide, toneMapped: false }, { BAKE: 1 }), mc = this.mat(CV, CF, {}, { toneMapped: false }, { BAKE: 1 });
    const used = []; this.V.forEach((v, id) => {
      const b = v.S.dead || !v.ever && (bare === 'winter' || bare === 'autumn' && v.k === 'katsura' || bare === 'spring' && v.k !== 'sakura' && (v.q || !SPROUT.includes(v.k))) ? 1 : 0; v.u.uBare.value = b; const [H, Rr] = v.real, rr = Rr * 1.06; const a = new T.InstancedMesh(v.wood, mw.clone(), 1), c = new T.InstancedMesh(v.card, mc.clone(), 1); for (const o of [a, c]) { Object.assign(o.material.uniforms, U, v.u); o.setMatrixAt(0, I4); o.frustumCulled = false; s.add(o); } R.setRenderTarget(big); R.clear();
      for (let e = 0; e < 3; e++) for (let k = 0; k < 8; k++) { const el = [.10, .62, 1.22][e], az = k * Math.PI / 4, hh = (H * .5 * Math.cos(el) + rr * Math.sin(el)) * 1.03; cam.left = -rr; cam.right = rr; cam.top = hh; cam.bottom = -hh; cam.near = 1; cam.far = 200; cam.position.set(Math.cos(el) * Math.cos(az) * 90, Math.cos(el) * Math.sin(az) * 90, H / 2 + Math.sin(el) * 90); cam.lookAt(0, 0, H / 2); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); big.viewport.set(k * px * 2, e * px * 2, px * 2, px * 2); R.setRenderTarget(big); R.render(s, cam); }
      big.viewport.set(0, 0, W * 2, Hh * 2); rt.texture.generateMipmaps = id === n - 1; R.setRenderTarget(rt, id); R.render(dq, cam); s.remove(a, c); a.dispose(); c.dispose(); used.push(a.material, c.material);
    }); used.forEach(m => m.dispose());      // 1 種類ごとに捨てると、計算プログラムも消えて、毎回作り直しになる（88 回、0.9 秒）
    R.setRenderTarget(old); R.setClearColor(cc, ca); R.autoClear = ac; R.shadowMap.enabled = sh; R.shadowMap.autoUpdate = sa; big.dispose(); this.uI.value = rt.texture; this.bare = bare;
  }
  async set_(bare) {      // 桜の花の絵は、初めて春にしたときにだけ読む
    this.want = bare; const V = this.V.filter(v => v.k === 'sakura'); if (bare === 'spring' && !this.bloom) try { const t = this.bloom = await new T.TextureLoader().loadAsync(this.base + 'leaf_sakura_f.webp'), o = V[0].tex; for (const k of ['colorSpace', 'premultiplyAlpha', 'anisotropy', 'generateMipmaps', 'minFilter']) t[k] = o[k]; } catch { }
    if (this.want !== bare) return; for (const v of V) v.u.uLeaf.value = bare === 'spring' && this.bloom || v.tex; U.uSea.value = { autumn: 1, spring: 2 }[bare] || 0; if (this.bare !== bare) this.bake(bare); this.dirty = true; }
  // 距離で 3 段に分け直す。影に使う木は、影の地図を描き直すときの範囲で選ぶ
  sort(p) {
    const I = this.I, M = this.M, D = this.D ||= new Float32Array(M), B = 48, cnt = new Uint32Array(B + 1), bk = this.bk ||= new Uint8Array(M); for (let i = 0; i < M; i++) { const o = i * 8, d = Math.hypot(I[o] - p.x, I[o + 1] - p.y, I[o + 2] - p.z); D[i] = d; const b = Math.min(B - 1, Math.log2(1 + d / 12) * 7 | 0); bk[i] = b; cnt[b + 1]++; } for (let b = 0; b < B; b++) cnt[b + 1] += cnt[b]; const P = this.fP.array, S = this.fS.array, R = this.fR.array; for (let i = 0; i < M; i++) { const j = cnt[bk[i]]++, o = i * 8, v = this.V[I[o + 6]]; P[j * 4] = I[o]; P[j * 4 + 1] = I[o + 1]; P[j * 4 + 2] = I[o + 2]; P[j * 4 + 3] = I[o + 3]; S[j * 4] = I[o + 4]; S[j * 4 + 1] = I[o + 5]; S[j * 4 + 2] = I[o + 6]; S[j * 4 + 3] = I[o + 7]; R[j * 2] = v.real[0]; R[j * 2 + 1] = v.real[1]; } this.fP.needsUpdate = this.fS.needsUpdate = this.fR.needsUpdate = true;
    const c = []; for (let i = 0; i < M; i++) if (D[i] < this.L.b + 26) c.push(i); c.sort((a, b) => D[a] - D[b]); this.cand = c; this.last.copy(p);
  }
  put(o, i, j, fade) { const I = this.I, q = i * 8, c = Math.cos(I[q + 3]), s = Math.sin(I[q + 3]), x = I[q + 4], z = I[q + 5]; o.instanceMatrix.array.set([c * x, s * x, 0, fade, -s * x, c * x, 0, I[q + 7], 0, 0, z, I[q + 6], I[q], I[q + 1], I[q + 2], 1], j * 16); }
  update(cam) {
    const p = cam.position, L = this.L; if (this.dirty || p.distanceTo(this.last) > 9) { this.sort(p); this.dirty = false; } const F = this.F ||= new T.Frustum(), m = this.m4 ||= new T.Matrix4(), sp = this.sph ||= new T.Sphere(); F.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const e of this.set) if (e) e.n[0] = e.n[1] = 0; let na = 0, nb = 0, ra = L.a, rb = L.b; const I = this.I, C = this.cand, Dn = C.map(i => { const o = i * 8, v = this.V[I[o + 6]]; return Math.hypot(I[o] - p.x, I[o + 1] - p.y, I[o + 2] + v.real[0] * I[o + 5] * .5 - p.z); }); const srt = Dn.slice().sort((a, b) => a - b); if (srt.length > L.nb) rb = Math.min(rb, srt[L.nb - 1] - 2); if (srt.length > L.na) ra = Math.min(ra, srt[L.na - 1]); ra = Math.min(ra, rb * .6); const f = Math.min(8, rb * .2); U.uNear.value.set(ra, rb, f);
    C.forEach((i, n) => { const d = Dn[n]; if (d >= rb) return; const o = i * 8, v = this.V[I[o + 6]], e = this.set[I[o + 6]], h = v.real[0] * I[o + 5], r = Math.max(h * .5, v.real[1] * I[o + 4]) * 1.15; sp.center.set(I[o], I[o + 1], I[o + 2] + h * .5); sp.radius = r; if (!F.intersectsSphere(sp)) return; const fade = Math.min(1, Math.max(0, (rb - d) / f)); const near = d < ra, k = near ? 0 : 1; this.put(near ? e.c0 : e.c1, i, e.n[k], fade); this.put(e.w0, i, e.n[0] + e.n[1], fade); e.n[k]++; });
    let tri = 0; for (const e of this.set) if (e) { e.c0.count = e.n[0]; e.c1.count = e.n[1]; e.w0.count = e.n[0] + e.n[1]; if (e.n[0]) e.c0.instanceMatrix.needsUpdate = true; if (e.n[1]) e.c1.instanceMatrix.needsUpdate = true; if (e.w0.count) e.w0.instanceMatrix.needsUpdate = true; e.c0.visible = e.n[0] > 0; e.c1.visible = e.n[1] > 0; e.w0.visible = e.w0.count > 0; tri += e.n[0] * e.v.n * 2 + e.n[1] * e.v.n * .72 + e.w0.count * e.v.wood.index.count / 3; } this.tri = tri | 0;
  }
  shadowSet(cx, cy, R) { const I = this.I; for (const e of this.set) if (e) e.n[2] = 0; const c = []; for (let i = 0; i < this.M; i++) { const o = i * 8, d = Math.max(Math.abs(I[o] - cx), Math.abs(I[o + 1] - cy)); if (d < R + 14) c.push([d, i]); } c.sort((a, b) => a[0] - b[0]); for (const [, i] of c) { const e = this.set[I[i * 8 + 6]]; if (e.n[2] >= e.sc.instanceMatrix.count) continue; this.put(e.sc, i, e.n[2], 1); this.put(e.sw, i, e.n[2], 1); e.n[2]++; } for (const e of this.set) if (e) { e.sc.instanceMatrix.needsUpdate = e.sw.instanceMatrix.needsUpdate = true; } }
}
