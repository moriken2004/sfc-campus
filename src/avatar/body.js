// 操作する人の体: 骨つきの形（肌・目・髪・服・くつとかばん）と、その材質。形と絵は build/avatar/pack.py が書く。動きは motion.js / avatar.js の担当
import * as T from '../../lib/three.module.min.js';
import { U, SHADOW, HAZE, FIRE, SHS, plain } from '../uber.js';
import { Springs } from './spring.js';
import { LOOKS, pick, lin } from './looks.js';

const gz = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), V = a => new T.Vector3(...a), NONE = new T.DepthTexture(1, 1); NONE.compareFunction = T.LessEqualCompare; NONE.minFilter = NONE.magFilter = T.LinearFilter; plain(NONE); NONE.needsUpdate = true;      // 影の絵が無いときの代わり（null のままだと、影用の読み方と型が合わず描けない）

// ── 光の受け方（構内の光に合わせる。uber.js の AO の節と同じ考え方）
const PARS = /* glsl */`
uniform sampler2D uGnd, uGrime; uniform vec4 uTopBox, uHaze; uniform float uWet, uSnow, uLamp, uNite, uTime, uWetB, uSz, uOwnOn; uniform vec3 uSunD, uSunC; uniform highp ${SHS} uOwn; uniform mat4 uOwnM;
varying vec3 vWP, vWN; varying vec4 vA; float gSh, gV, gAO; vec3 gL, gNs;
${SHADOW}${FIRE}
// 自分の体が落とす影（鼻・あご・前髪・肩ひも）。体だけを写した細かい影の地図を使う
float ownSh(vec3 p, vec3 n){ if(uOwnOn<.5) return 1.; vec3 q=(uOwnM*vec4(p+n*.0035,1.)).xyz; if(abs(q.x-.5)>.49||abs(q.y-.5)>.49) return 1.; float a=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), s=0.; mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a)); q.z-=.0006;
  for(int i=0;i<8;i++){ float f=(float(i)+.5)/8., b=float(i)*2.39996; s+=shT(uOwn,vec3(q.xy+r*vec2(cos(b),sin(b))*sqrt(f)*.0024,q.z)); } return s*.125; }
void skyLit(vec3 n){ vec2 t=(vWP.xy+n.xy*.35-uTopBox.xy)/uTopBox.zw; vec4 m=(t.x<0.||t.y<0.||t.x>1.||t.y>1.)?vec4(0.,0.,0.,1.):texture2D(uGnd,t); gL=m.rgb*m.rgb*6.*vec3(1.131,.984,.769); gV=m.a; }
`;
// 影の濃さを取り出して、材質ごとの式（BODY）に渡す。構内の影の地図では、自分から 0.5 m 以内のさえぎりは数えない（自分の影は ownSh）
const LIGHTS = T.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap([^;]*?)directionalLightShadow\.shadowBias([^;]*);/, 'gSh = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap$1directionalLightShadow.shadowBias-uSz*.5$2;\n gSh*=farOnly(vWP+gNs*.3)*smokeOnly(vWP); gTh=gSh; gSh*=ownSh(vWP,gNs);');
const FN = '( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight )';
const AMB = /* glsl */`
{ float v=min(gV,1.2), w_=clamp(gV,0.,1.); vec3 ao=AOC; reflectedLight.indirectDiffuse*=v*ao; reflectedLight.indirectDiffuse+=vec3(.155,.147,.126)*uSunC*max(uSunD.z,0.)*(w_*(1.-w_)*1.4+w_*.42*(.5-.5*gNs.z))*diffuseColor.rgb*RECIPROCAL_PI*ao;
  float so=clamp(pow(clamp(dot(normal,normalize(vViewPosition)),0.,1.)+gAO,exp2(-8.*roughnessFactor-1.))-1.+gAO,0.,1.); reflectedLight.indirectSpecular*=min(1.,v*1.2)*so; reflectedLight.indirectDiffuse+=(gL*uLamp*1.7+uNite*.0008*vec3(.66,.82,1.))*diffuseColor.rgb*ao; if(uFlN>0) reflectedLight.directDiffuse+=fireLit(vWP,gNs,.25)*diffuseColor.rgb*RECIPROCAL_PI*ao; }
`;
const VERT = 'varying vec3 vWP, vWN; varying vec4 vA; attribute vec4 aA; attribute float aB;\n', VEND = 'if(aB>0.){ vec4 q_=projectionMatrix*vec4(mvPosition.xyz*(1.+aB/max(length(mvPosition.xyz),.05)),1.); gl_Position.z=q_.z/q_.w*gl_Position.w; }      // 服の下の肌・ズボンの中のくつは、奥へずらして描く（突き抜けて見えない）\nvWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normalize(mat3(modelMatrix)*objectNormal); vA=aA;\n';
// k: 材質の名前, o: 差し込む式 { pars, map, rough, nor, body, amb, vert, vend, end }
function mat(k, uni, o, p = {}) {
  const m = new T.MeshStandardMaterial({ roughness: .5, metalness: 0, ...p }); m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, uni); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT + (o.vert || '')).replace('#include <project_vertex>', '#include <project_vertex>\n' + VEND + (o.vend || ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS + 'float gTh=1.;\n' + (o.pars || '')).replace('#include <map_fragment>', 'gNs=normalize(vWN)*(gl_FrontFacing?1.:-1.); gAO=1.; skyLit(gNs);\n' + o.map).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=' + (o.rough || 'roughness') + ';').replace('#include <normal_fragment_maps>', o.nor || '').replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n#undef RE_Direct\n#define RE_Direct RE_Body\nvoid RE_Body${FN}{ ${o.body} }`).replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <aomap_fragment>', AMB.replace('AOC', o.aoc || 'vec3(gAO)') + (o.amb || '')).replace('#include <opaque_fragment>', (o.end || '') + '#include <opaque_fragment>').replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', HAZE + '\n#include <tonemapping_fragment>');
  }; m.customProgramCacheKey = () => 'body-' + k; return m;
}
// 接線の向きを uv の傾きから作る（pack.py の焼き方と同じ）
const TBN = /* glsl */`mat3 tbn(vec3 n, vec2 uv){ vec3 p=-vViewPosition, q0=dFdx(p), q1=dFdy(p); vec2 s0=dFdx(uv), s1=dFdy(uv); vec3 a=cross(q1,n), b=cross(n,q0), t=a*s0.x+b*s1.x, w=a*s0.y+b*s1.y; float d=max(dot(t,t),dot(w,w)); float k=d==0.?0.:inversesqrt(d); return mat3(t*k,w*k,n); }
vec3 tn2(vec2 e){ vec2 n=e*2.-1.; return vec3(n,sqrt(max(0.,1.-dot(n,n)))); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+1.),f.x),f.y); }
`;

// ── 肌: 赤い光ほど深くしみて、影の境や薄い所（耳・鼻・指）ににじむ
const SKIN = u => mat('skin', u, {
  pars: TBN + 'uniform sampler2D tC, tN, tP; uniform vec3 uTan; uniform float uCap; uniform vec3 uHair; uniform vec4 uMole[3]; varying vec2 vU; varying vec4 vP0; float gCav, gThin, gFace; vec3 gVN; float sk(vec2 q){ return vn(q*.95)*.55+vn(q*1.9+7.)*.35-1.5*smoothstep(.60,.90,vn(q*.36+3.)); }\n', vert: 'varying vec2 vU; varying vec4 vP0; uniform vec3 uEye0; uniform float uHb, uEb[2], uLb[2], uLidA;\n', vend: 'vU=uv; float upl=0.; { float lw=0.; for(int i=0;i<4;i++) if(abs(skinIndex[i]-uLb[0])<.5||abs(skinIndex[i]-uLb[1])<.5) lw+=skinWeight[i]; vP0=vec4(position,smoothstep(.02,.25,lw)*smoothstep(.35,.85,uLidA)); upl=smoothstep(.10,.60,lw)*smoothstep(.30,.80,uLidA); } if(aA.y>.5){ float sd=position.y>0.?1.:-1.; vec3 c0=vec3(uEye0.x,uEye0.y*sd,uEye0.z), d0=position-c0; if(dot(d0,d0)<.0004){ mat4 Hb=bindMatrixInverse*getBoneMatrix(uHb)*bindMatrix, Eb=bindMatrixInverse*getBoneMatrix(sd>0.?uEb[0]:uEb[1])*bindMatrix; vec3 c=(Hb*vec4(c0,1.)).xyz, d=transformed-c; float l=length(d), r=.01235+.00105*smoothstep(.80,.93,dot(d/l,normalize(mat3(Eb)*vec3(1.,0.,0.))))+.00015+.00085*smoothstep(-.35,.35,dot(objectNormal,d)/l)+upl*.0010; if(l<r){ transformed=c+d*(r/l); mvPosition=modelViewMatrix*vec4(transformed,1.); gl_Position=projectionMatrix*mvPosition; } } }\n',
  map: 'vec3 pm=texture2D(tP,vU).rgb; diffuseColor.rgb=texture2D(tC,vU).rgb; gCav=mix(pm.g,1.,max(vP0.w,uCap*smoothstep(.1,.7,vA.z))); gThin=pm.b; gFace=vA.y; gAO=mix(vA.x,max(vA.x,.8),vP0.w)*mix(1.,gCav,.85); { vec3 p=vP0.xyz*1e3; float a=vn(p.yz*.045+p.x*.02), b=vn(p.yz*.11+31.+p.x*.05); diffuseColor.rgb*=exp(-((a-.5)*.16+(b-.5)*.07)*vec3(.5,1.15,1.05)); for(int i=0;i<3;i++){ float d=distance(p,uMole[i].xyz*1e3); diffuseColor.rgb*=exp(-smoothstep(uMole[i].w*1.35,uMole[i].w*.6,d)*vec3(.75,1.2,1.4)); } } diffuseColor.rgb*=uTan*mix(vec3(1.),vec3(.80,.74,.70),uWetB*.6); { float cl=dot(texture2D(tC,vU).rgb,vec3(.3333)), ck=uCap*smoothstep(.17,.05,cl)*smoothstep(.0,.15,vA.z); diffuseColor.rgb=mix(diffuseColor.rgb,mix(uHair,vec3(dot(uHair,vec3(.3333))),.25)*1.65,ck); }',
  rough: 'mix(clamp(pm.r+.04,.2,.9),.24,uWetB*.7)',
  nor: 'gVN=normal; { mat3 M=tbn(normal,vU); vec3 e=tn2(texture2D(tN,vU).xy); float ds=length(vViewPosition); float mk=smoothstep(1.6,.35,ds); if(mk>0.){ vec2 q=vU*2048.; float a=sk(q), bx=sk(q+vec2(.36,0.)), by=sk(q+vec2(0.,.36)); e.xy+=vec2(a-bx,a-by)*.22*mk; } normal=normalize(M*e); }',
  body: `vec3 L=directLight.direction, C=directLight.color; float sn=dot(gVN,L), dn=dot(geometryNormal,L); vec3 nl=vec3(mix(dn,sn,.80),mix(dn,sn,.45),mix(dn,sn,.30)); vec3 w=mix(vec3(.10,.045,.03),vec3(.36,.14,.085),vA.w); float gs=mix(gSh,gTh,vP0.w*.9), sc_=1.-.94*vA.z; vec3 d=clamp((nl+w)/(1.+w),0.,1.); d=mix(d,d*d*(3.-2.*d),.25)/(1.+w*.55);
    vec3 sh=pow(vec3(clamp(gs,0.,1.)),vec3(.86,1.04,1.08)); vec3 ir=C*d*sh; reflectedLight.directDiffuse+=ir*BRDF_Lambert(material.diffuseContribution)*mix(.55,1.,vA.x*gCav);
    float bk=clamp(dot(-geometryNormal,L)*.55+.45,0.,1.); float vd=pow(clamp(dot(geometryViewDir,-normalize(L+geometryNormal*.35)),0.,1.),2.)*.7+.3; reflectedLight.directDiffuse+=C*gTh*gThin*gThin*bk*vd*vec3(1.,.24,.105)*.30*RECIPROCAL_PI*smoothstep(.15,-.35,sn);
    PhysicalMaterial a=material, b=material; a.roughness=max(.14,material.roughness*.76); b.roughness=min(1.,material.roughness*1.35); vec3 si=C*clamp(dn,0.,1.)*gs*mix(.3,1.,gCav)*sc_; reflectedLight.directSpecular+=si*(.34*BRDF_GGX(L,geometryViewDir,geometryNormal,a)+.74*BRDF_GGX(L,geometryViewDir,geometryNormal,b));`,
  aoc: 'pow(vec3(max(gAO,.02)),vec3(.85,1.02,1.05))', amb: 'reflectedLight.indirectSpecular*=.62*mix(.35,1.,gCav)*(1.-.94*vA.z); reflectedLight.indirectDiffuse*=vec3(1.05,.985,1.)*(1.-.45*vA.z); { float bk=gThin*gThin; reflectedLight.indirectDiffuse+=reflectedLight.indirectDiffuse*vec3(1.,.18,.08)*bk*.5; }\n'
});
// ── 目: 角膜の映り込みと、奥にある虹彩（視差）、白目のまぶたの陰
const EYE = u => mat('eye', u, {
  pars: TBN + 'uniform float uLidA; varying vec3 vE, vEV, vH; float gIr, gLd;\n', vert: 'varying vec3 vE, vEV, vH; uniform vec3 uEye0; uniform float uHb;\n',
  vend: '{ vec3 c=vec3(uEye0.x,aA.x>.5?-uEye0.y:uEye0.y,uEye0.z); vE=position-c; mat4 B=bindMatrixInverse*getBoneMatrix(skinIndex.x)*bindMatrix; mat3 W=mat3(modelMatrix)*mat3(B); vec3 wc=(modelMatrix*(B*vec4(c,1.))).xyz; vEV=(cameraPosition-vWP)*W; mat3 Hm=mat3(modelMatrix)*mat3(bindMatrixInverse*getBoneMatrix(uHb)*bindMatrix); vH=(vWP-wc)*Hm; vH.y*=aA.x>.5?-1.:1.; }\n',
  map: `{ vec3 p=vE*1e3, v=normalize(vEV); float R0=5.75; vec3 rd=refract(-v,normalize(vec3(p.x>9.9?max(p.x-4.5,.1):p.x,p.yz)),1./1.336); vec2 q=p.yz; if(p.x>10.3){ float t=(p.x-9.6)/max(-rd.x,.25); q=p.yz+rd.yz*min(t,3.2); } float r=length(q), a=atan(q.y,q.x), pu=2.05; float ir=smoothstep(R0+.35,R0-.35,r); gIr=ir;
    float f1=vn(vec2(a*9.,r*.7)), f2=vn(vec2(a*26.,r*.5+3.)), f3=vn(vec2(a*60.,r*.35)); vec3 iris=mix(vec3(.0130,.0064,.0038),vec3(.064,.030,.0145),clamp(f1*.45+f2*.40+f3*.25-.18,0.,1.)); iris*=mix(1.25,.70,smoothstep(2.2,5.,r)); iris*=mix(1.,.16,smoothstep(R0-1.35,R0+.1,r)); iris=mix(iris,vec3(.0035),smoothstep(pu+.22,pu-.18,r)); iris*=1.+.9*clamp(dot(normalize(q+1e-4),vec2(0.,-1.)),0.,1.)*smoothstep(1.8,4.6,r);
    float ed=length(p.yz); vec3 sc=vec3(.50,.455,.425); float vein=smoothstep(.62,.80,vn(vec2(a*7.+vn(p.yz*.9)*2.6,ed*.55)))*smoothstep(6.5,10.5,ed); sc=mix(sc,vec3(.46,.25,.215),vein*.30+.22*smoothstep(8.,12.,abs(p.y))); diffuseColor.rgb=mix(sc,iris,ir); if(vA.z>.5){ float u=abs(vWN.x)*0.+abs(vH.y)*1e3; diffuseColor.rgb=vec3(.60,.545,.44)*mix(.42,1.,smoothstep(.0,.16,abs(fract(u/7.6+.5)-.5)*2.)); gIr=0.; }
    vec3 h=vH*1e3; float y=h.y, zu=4.75-12.*sin(uLidA)-.030*(y+1.5)*(y+1.5), zl=-6.6+.026*(y-1.)*(y-1.); float up=zu-h.z, lo=h.z-zl; gAO=mix(.10,1.,smoothstep(-.5,4.6,up))*mix(.45,1.,smoothstep(-.4,2.2,lo))*mix(.5,1.,smoothstep(14.,8.5,abs(y))); gLd=smoothstep(.0,1.1,up)*smoothstep(.0,.8,lo); if(vA.z>.5) gAO=.46; }`,
  rough: '.11', nor: '', body: 'vec3 L=directLight.direction, C=directLight.color; float nl=dot(geometryNormal,L); reflectedLight.directDiffuse+=C*clamp((nl+.25)/1.25,0.,1.)*gSh*gAO*BRDF_Lambert(material.diffuseContribution); PhysicalMaterial a=material; a.roughness=.085; reflectedLight.directSpecular+=C*clamp(nl,0.,1.)*gSh*min(vec3(6.),BRDF_GGX(L,geometryViewDir,geometryNormal,a)); vec3 L2=normalize(L+geometryViewDir*.75); a.roughness=.19; reflectedLight.directSpecular+=C*gTh*.40*gLd*min(vec3(6.),BRDF_GGX(L2,geometryViewDir,geometryNormal,a))*step(vA.z,.5);',
  aoc: 'vec3(gAO,gAO*.97,gAO*.95)', amb: 'reflectedLight.indirectSpecular*=.9*smoothstep(.12,.7,gAO);\n'
});
// ── 髪: 毛の束の板。つやは、毛の向きに沿った 2 本の帯（表の白い帯と、毛の色の帯）
const HAIR = u => mat('hair', u, {
  pars: TBN + 'uniform sampler2D tC; uniform vec3 uHair; varying vec2 vU; varying vec3 vD; vec4 gT; float gLash; vec3 gDir;\n', vert: 'varying vec2 vU; varying vec3 vD; attribute vec4 aD;\n', vend: 'vU=uv; { vec4 d=skinMatrix*vec4(aD.xyz,0.); vD=mat3(modelMatrix)*d.xyz; }\n',
  map: `gT=texture2D(tC,vU,-.6); gLash=step(.872,vU.x); { vec2 ts=vec2(textureSize(tC,0)); vec2 dx=dFdx(vU*ts), dy=dFdy(vU*ts); float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))-.6); float a=gT.a*(1.+lod*.30); a*=mix(smoothstep(1.02,.86,vA.x)*smoothstep(.0,.075,vA.x+(gT.r-.5)*.16+(gT.g-.6)*.05),1.,gLash); float w=max(fwidth(a),.06); diffuseColor.a=vU.x>.9995?1.:clamp((a-.42)/w+.5,0.,1.); if(diffuseColor.a<.02) discard; }
    float tone=mix(.70,1.32,gT.r)*mix(.93,1.08,vA.z); vec3 hc=uHair*tone; hc=mix(hc,hc*vec3(1.16,1.05,.97),smoothstep(.45,1.,vA.x)*.5); diffuseColor.rgb=mix(hc,uHair*mix(1.05,.45,step(.5,vU.y)),gLash); diffuseColor.rgb*=mix(1.,.55,uWetB); gAO=vA.w*mix(.72,1.,gT.g); gDir=normalize(vD);`,
  rough: 'mix(.42,.24,uWetB)', nor: 'normal=normalize(faceDirection*normal); if(dot(normal,normalize(vViewPosition))<0.) normal=normalize(normal+normalize(vViewPosition)*(-dot(normal,normalize(vViewPosition))+.05));',
  body: `vec3 L=directLight.direction, C=directLight.color, D=normalize((viewMatrix*vec4(gDir,0.)).xyz), Vd=geometryViewDir; float nl=dot(geometryNormal,L), sl=sqrt(max(0.,1.-pow(dot(D,L),2.))); float df=mix(clamp((nl+.45)/1.45,0.,1.),sl*clamp(nl*.7+.5,0.,1.),.45); float occ=mix(.25,1.,gAO); reflectedLight.directDiffuse+=C*df*gSh*occ*BRDF_Lambert(material.diffuseContribution)*1.1;
    if(gLash<.5){ float j=(gT.r-.5)*.16+(vA.z-.5)*.05; vec3 h=normalize(L+Vd), t1=normalize(D+geometryNormal*(-.10+j)), t2=normalize(D+geometryNormal*(.16+j)); float a=dot(t1,h), b=dot(t2,h); float s1=pow(sqrt(max(0.,1.-a*a)),mix(64.,60.,uWetB)), s2=pow(sqrt(max(0.,1.-b*b)),20.); float vis=clamp(nl*1.6+.35,0.,1.)*gSh*occ; reflectedLight.directSpecular+=C*vis*(vec3(.0125,.0120,.0118)*s1*mix(.5,1.5,gT.r)+material.diffuseContribution*1.15*s2*mix(.8,1.2,gT.r))*mix(1.,1.7,uWetB); float bk=pow(clamp(dot(-Vd,L),0.,1.),6.); reflectedLight.directSpecular+=C*gSh*bk*pow(material.diffuseContribution,vec3(.7))*.16*smoothstep(.25,1.,vA.y)*(1.-.7*gT.g); }`,
  aoc: 'pow(vec3(max(gAO,.02)),vec3(.9,1.,1.05))', amb: '{ vec3 E_=reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(1e-4)); reflectedLight.indirectSpecular*=mix(.09,0.,gLash)*mix(1.,2.4,uWetB); float sk_=pow(sqrt(max(0.,1.-pow(dot(normalize((viewMatrix*vec4(gDir,0.)).xyz),normalize(vViewPosition)),2.))),2.); reflectedLight.indirectSpecular+=E_*mix(.046*sk_,.004,gLash)*mix(.45,1.55,gT.r)*mix(.6,1.,gT.g)*mix(1.,1.6,uWetB); }\n'
}, { side: T.DoubleSide, alphaToCoverage: true });
// ── 布: 織り目、斜めから見たときの起毛の明るさ、雨でぬれると濃くなる
const CLOTH = u => mat('cloth', u, {
  pars: TBN + 'uniform sampler2D tN, tM; uniform float uM; uniform vec3 uCl[4]; varying vec2 vU; varying vec4 vT; vec3 gFz; float gWv;\n', vert: 'varying vec2 vU; varying vec4 vT; attribute vec4 aD;\n', vend: 'vU=uv; { vec4 d=skinMatrix*vec4(aD.xyz,0.); vT=vec4(mat3(modelViewMatrix)*d.xyz,aD.w); }\n',
  map: `vec4 nn=texture2D(tN,vU); float sm=texture2D(tM,vU).r; gAO=nn.b; int kd=int(vA.a*3.+.5); vec3 c0=uCl[kd]; vec2 q=vU*uM; float px=max(length(dFdx(q)),length(dFdy(q)));
    float slub=vn(vec2(q.x*2400.,q.y*70.))*.5+vn(vec2(q.x*70.,q.y*2400.))*.5, mot=vn(q*22.)*.6+vn(q*61.)*.4; float ks=kd==0?.05:kd==1?.13:.11; c0*=1.+(slub-.5)*ks*2.*smoothstep(.0011,.0002,px)+(mot-.5)*.07; gWv=0.;
    { float p1=kd==0?1150.:kd==1?1900.:1500.; vec2 w=q*p1*6.2832*.5; float f=smoothstep(.00042,.00012,px); if(f>0.){ float a=kd==0?sin(w.x)*.5+.5*sin(w.y*.8+abs(sin(w.x*.5))*2.):kd==1?sin(w.x)*sin(w.y):sin(w.x*.75+w.y*.75)*.8; gWv=a*f; c0*=1.+a*.10*f; } }
    c0*=sm; float bf=gl_FrontFacing?1.:0.; c0*=mix(.82,1.,bf); gAO*=mix(.62,1.,bf); float dr=0.; if(uWetB>0.&&uWetB<.9){ vec2 g=floor(q*150.), f=fract(q*150.); vec2 o=vec2(h21(g),h21(g+17.))*.6+.2; dr=step(h21(g+5.),uWetB*1.1)*smoothstep(.34,.20,length(f-o)); } float wt=max(smoothstep(.05,.75,uWetB*1.5-.75+gNs.z*.55+(vn(q*5.)-.5)*.45),dr*.8)*step(1e-4,uWetB); c0*=mix(1.,.58,wt); gFz=mix(c0*.55+.10,c0,wt); diffuseColor.rgb=c0;`,
  rough: 'mix(vA.a>.9?.60:.92,.45,uWetB*.7)', nor: '{ vec3 e=tn2(nn.xy), N0=normalize(vNormal), t=normalize(vT.xyz-N0*dot(vT.xyz,N0)); normal=normalize(t*e.x+cross(N0,t)*(e.y*sign(vT.w))+N0*e.z)*faceDirection; }',
  body: `vec3 L=directLight.direction, C=directLight.color; float nl=dot(geometryNormal,L), nv=clamp(dot(geometryNormal,geometryViewDir),0.,1.); float ao=mix(.45,1.,gAO); vec3 ir=C*gSh*ao; reflectedLight.directDiffuse+=ir*clamp((nl+.10)/1.10,0.,1.)*BRDF_Lambert(material.diffuseContribution); float th=clamp((-nl+.10)/1.1,0.,1.); reflectedLight.directDiffuse+=C*gTh*th*material.diffuseContribution*RECIPROCAL_PI*.10;
    float fz=pow(1.-nv,3.2)*(vA.a>.9?.25:1.); reflectedLight.directDiffuse+=ir*clamp((nl+.35)/1.35,0.,1.)*fz*gFz*.34*RECIPROCAL_PI; reflectedLight.directSpecular+=ir*clamp(nl,0.,1.)*BRDF_GGX(L,geometryViewDir,geometryNormal,material)*mix(vA.a>.9?1.:.45,1.,uWetB);`,
  aoc: 'mix(vec3(gAO),pow(vec3(max(gAO,.02)),vec3(.8)),clamp(diffuseColor.rgb*1.3,0.,1.))', amb: '{ float fz=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.); reflectedLight.indirectDiffuse*=1.+(vA.a>.9?.08:.35)*fz; reflectedLight.indirectSpecular*=vA.a>.9?.75:.5; }\n'
}, { side: T.DoubleSide });
// ── くつ・かばん
const GEAR = u => mat('gear', u, {
  pars: TBN + 'uniform sampler2D tC, tN; uniform vec4 uBag, uShoe; uniform vec3 uBag0; varying vec2 vU; float gR0;\n', vert: 'varying vec2 vU;\n', vend: 'vU=uv;\n',
  map: 'vec4 nn=texture2D(tN,vU); { vec3 c=texture2D(tC,vU).rgb, w=vec3(.3,.55,.15); float l=dot(c,w), l0=dot(uBag0,w); if(vU.y<.495) c=mix(c,uBag.rgb*l/l0,uBag.w*smoothstep(1.1,.6,distance(c/max(l,1e-3),uBag0/l0))); else if(vU.y<.752||vU.y>.812&&vU.x>.515&&vU.x<.765) c=mix(c,uShoe.rgb*l/.73,uShoe.w); diffuseColor.rgb=c; } gR0=nn.b; gAO=vA.x; if(!gl_FrontFacing) gAO*=.5; diffuseColor.rgb*=mix(1.,mix(1.,.6,step(.7,gR0)),uWetB);', rough: 'mix(gR0,gR0*.45,uWetB)', nor: 'normal=normalize(tbn(normal,vU)*tn2(nn.xy));',
  body: 'vec3 L=directLight.direction, C=directLight.color*gSh*mix(.5,1.,gAO); float nl=dot(geometryNormal,L), nv=clamp(dot(geometryNormal,geometryViewDir),0.,1.); reflectedLight.directDiffuse+=C*clamp((nl+.06)/1.06,0.,1.)*BRDF_Lambert(material.diffuseContribution)*(1.+.25*pow(1.-nv,3.)*step(.7,gR0)); reflectedLight.directSpecular+=C*clamp(nl,0.,1.)*BRDF_GGX(L,geometryViewDir,geometryNormal,material);'
}, { side: T.DoubleSide });

const Q0 = new T.Quaternion(), V0 = new T.Vector3(), V1 = new T.Vector3(), BL = new T.Color();
// 回転 q の、軸 a まわりのねじれ
const twist = (q, a, out) => { const d = q.x * a.x + q.y * a.y + q.z * a.z; return out.set(a.x * d, a.y * d, a.z * d, q.w).normalize(); };

// 詰めた点の並び → three.js の形
const geom = (d, bin) => {
  const G = new T.BufferGeometry(), n = d.n, q = new Uint16Array(bin, d.pos, n * 4), P = new Float32Array(n * 3), B = new Float32Array(n); for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) P[i * 3 + j] = d.lo[j] + q[i * 4 + j] / 65535 * d.sc; B[i] = q[i * 4 + 3] / 65535 * .02; } const I8 = a => new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int8Array(bin, a, n * 4), 4), 3, 0, true);
      G.setAttribute('position', new T.BufferAttribute(P, 3)); G.setAttribute('aB', new T.BufferAttribute(B, 1)); G.setAttribute('normal', I8(d.nor)); G.setAttribute('uv', new T.BufferAttribute(new Uint16Array(bin, d.uv, n * 2), 2, true)); G.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(bin, d.si, n * 4), 4)); G.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(bin, d.sw, n * 4), 4, true)); 
  if (d.aux !== undefined) G.setAttribute('aA', new T.BufferAttribute(new Uint8Array(bin, d.aux, n * 4), 4, true)); if (d.dir !== undefined) G.setAttribute('aD', new T.BufferAttribute(new Int8Array(bin, d.dir, n * 4), 4, true));
      G.setIndex(new T.BufferAttribute(d.i32 ? new Uint32Array(bin, d.idx, d.t * 3) : new Uint16Array(bin, d.idx, d.t * 3), 1)); G.boundingSphere = new T.Sphere(new T.Vector3(0, 0, .9), 1.4); G.boundingBox = new T.Box3(new T.Vector3(-1, -1, -.2), new T.Vector3(1, 1, 2.2)); return G;
};

// 髪型のファイル（h_<型>.bin.gz）: 先頭に見出し、後ろに、差を取って上下のバイトを分けた数の並び
const cutFile = async (dir, cut) => {
  const b = await gz(dir + 'h_' + cut + '.bin.gz'), h = new DataView(b).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, h))), D = J.d, R = new Uint8Array(b, 4 + h), N = D.pos[1];
  const get = (k, C) => { const [o, n, c, w] = D[k], a = new C(n * c), z = n * c; for (let j = 0; j < c; j++) for (let i = 0, v = 0, p = o + j * n; i < n; i++, p++) { v += w > 1 ? R[p] | R[p + z] << 8 : R[p]; a[i * c + j] = v; } return a; }, A = (a, k, f) => new T.BufferAttribute(a, k, f);
  const q = get('pos', Uint16Array), dw = get('dw', Int8Array), P = new Float32Array(N * 3), Pw = new Float32Array(N * 3), G = new T.BufferGeometry(); for (let i = 0; i < N * 3; i++) { P[i] = D.lo[i % 3] + q[i] / 65535 * D.sc; Pw[i] = P[i] + dw[i] * D.ds; }
  const four = a => { const o = new Int8Array(N * 4); for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) o[i * 4 + j] = a[i * 3 + j]; return o; };
  for (const [k, a] of Object.entries({ position: A(P, 3), aB: A(new Float32Array(N), 1), normal: A(four(get('nor', Int8Array)), 4, true), aD: A(four(get('dir', Int8Array)), 4, true), uv: A(get('uv', Uint16Array), 2, true), skinIndex: A(get('si', Uint8Array), 4), skinWeight: A(get('sw', Uint8Array), 4, true), aA: A(get('aux', Uint8Array), 4, true) })) G.setAttribute(k, a);
  G.setIndex(A(get('idx', Uint16Array), 1)); G.boundingSphere = new T.Sphere(new T.Vector3(0, 0, .9), 1.4); G.boundingBox = new T.Box3(new T.Vector3(-1, -1, -.2), new T.Vector3(1, 1, 2.2)); const W = new T.BufferGeometry(); for (const k in G.attributes) W.setAttribute(k, k === 'position' ? A(Pw, 3) : G.attributes[k]); W.setIndex(G.index); W.boundingSphere = G.boundingSphere; W.boundingBox = G.boundingBox;
  return { names: J.names, bones: J.bones, geo: { '': G, w: W }, skin: { '': get('skin', Uint8Array), w: get('skinw', Uint8Array) } };
};

// かばんの三角形の終わり（くつの始まり）
const bagEnd = G => { const p = G.attributes.position, x = G.index.array; for (let i = 0; i < x.length; i += 3) if (Math.max(p.getZ(x[i]), p.getZ(x[i + 1]), p.getZ(x[i + 2])) < .25) return i; return 0; };
// 眼鏡: ふち 2 つ・鼻の上のつなぎ・つる。顔の寸法（目の中心・鼻の付け根・耳の上）に合わせる。r: ふちの太さの半分（m）
function specs(J, head, r = .00135) {
  const f = J.eye[0][2] < 1.56, [ex, , ez] = J.eye[0], cy = f ? .0322 : .0338, w = f ? .0232 : .0242, h = f ? .0188 : .0200, x0 = ex + (f ? .0272 : .0270), hy = f ? .0652 : .0682, hx = ex + .0168, zc = ez - .0035, X = y => x0 - (x0 - hx) * (Math.abs(y) / hy) ** 2.2, L = [], tube = (P, closed, rad, n) => L.push(new T.TubeGeometry(new T.CatmullRomCurve3(P.map(V), closed), n, rad, 7, closed));
  for (const s of [1, -1]) {
    const P = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 2 * Math.PI, c = Math.cos(a), b = Math.sin(a), e = 2 / 2.5, y = Math.sign(c) * Math.abs(c) ** e * w * (1 + .07 * b), z = Math.sign(b) * Math.abs(b) ** e * h; P.push([X(cy + y), s * (cy + y), zc + z]); } tube(P, true, r, 56);
    const o = cy + w * 1.03, zt = zc + h * .52; tube([[X(o), s * o, zt], [hx + .001, s * hy, zt + .001], [hx - .006, s * (hy + .0016), zt + .001]], false, r * 1.05, 8); const T_ = f ? [[.090, .0688], [.050, .0757], [.024, .0762], [.010, .0735], [.002, .0705]] : [[.092, .0722], [.052, .0790], [.028, .0796], [.012, .0765], [.003, .0730]];
    tube([[hx - .006, s * (hy + .0016), zt + .001], ...T_.map(([x, y], i) => [x, s * y, zt + [.0005, 0, -.001, -.010, -.026][i]])], false, r * .85, 26);
  }
  tube([[X(cy - w * .97), cy - w * .97, zc + h * .30], [x0 + .0012, .004, zc + h * .52], [x0 + .0012, -.004, zc + h * .52], [X(cy - w * .97), -(cy - w * .97), zc + h * .30]], false, r, 10);
  const n = L.reduce((a, g) => a + g.attributes.position.count, 0), G = new T.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = []; let o = 0; for (const g of L) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); for (const i of g.index.array) I.push(i + o); o += g.attributes.position.count; g.dispose(); }
  const A = (a, k) => new T.BufferAttribute(a, k), one = new Float32Array(n * 4), id = new Uint8Array(n * 4), ao = new Float32Array(n * 4); for (let i = 0; i < n; i++) { one[i * 4] = 1; id[i * 4] = head; ao[i * 4] = .85; } G.setAttribute('position', A(P, 3)); G.setAttribute('normal', A(N, 3)); G.setAttribute('uv', A(new Float32Array(n * 2).fill(.6), 2)); G.setAttribute('skinIndex', A(id, 4)); G.setAttribute('skinWeight', A(one, 4)); G.setAttribute('aA', A(ao, 4)); G.setAttribute('aB', A(new Float32Array(n), 1)); G.setIndex(I); return G;
}
export class Body {
  // base: web/data/avatar/ の場所。who: 人の種類（looks.js。1 文字目が形の組: m 男子学生・f 女子学生）
  static async load(base, o = {}) {
    if (typeof base === 'object') { o = base; base = o.base || o.dir; } const id = pick(o.who), who = id[0], dir = base.replace(/\/?$/, '/'), get = f => fetch(dir + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); });
    const cut = LOOKS[id].cut, hc = cut ? cutFile(dir, cut).catch(e => { console.info('髪型の形が読めない: ' + e.message); return null; }) : null; const [K, J, bin] = await Promise.all([o.skel || get(who === 'f' ? 'skel_f.json' : 'skel.json'), get(who + '.json'), gz(dir + who + '.bin.gz')]), tl = new T.TextureLoader(), tx = {};
    await Promise.all(['skin_a', 'skin_n', 'skin_p', 'cloth_n', 'cloth_m', 'gear_a', 'gear_n', 'hair'].map(async n => { const t = tx[n] = await tl.loadAsync(dir + who + '_' + n + '.webp'); t.colorSpace = /_a$/.test(n) ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = o.quality === 'low' ? 2 : 8; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; }));
    const b = Object.assign(new Body(K, J, bin, tx, o), { dir, who }); if (cut) b.cuts[cut] = b.graft(await hc); return b.wear(id);
  }
  constructor(K, J, bin, tx, o) {
    this.root = new T.Group(); this.root.name = 'avatar'; this.mesh = new T.Group(); this.root.add(this.mesh); this.bones = {}; this.J = J; this.K = K; this.meshes = []; this.t = 0; this.auto = o.auto !== false; this.tx = tx; this.quality = o.quality || 'high'; const by = Object.fromEntries(K.bones.map(b => [b.n, b])), list = K.bones.map(b => { const e = this.bones[b.n] = new T.Bone(), p = by[b.p]; e.name = b.n; e.position.set(...(p ? b.head.map((v, i) => v - p.head[i]) : b.head)); (p ? this.bones[b.p] : this.root).add(e); return e; });
    if (!U.uSh.value) U.uSh.value = NONE; if (!U.uFsh.value) U.uFsh.value = NONE; this.root.updateMatrixWorld(true); const sk = this.skeleton = new T.Skeleton(list); const g = this.u = { uWetB: { value: 0 }, uSz: { value: .005 }, uOwn: { value: NONE }, uOwnM: { value: new T.Matrix4() }, uOwnOn: { value: 0 }, uHair: { value: new T.Vector3(...J.hair) }, uEye0: { value: V(J.eye[0]) }, uHb: { value: list.indexOf(this.bones.head) }, uEb: { value: ['eyeL', 'eyeR'].map(n => list.indexOf(this.bones[n])) }, uLidA: { value: J.lid ?? .1 }, uLb: { value: ['lidL', 'lidR'].map(n => list.indexOf(this.bones[n])) }, uTan: { value: new T.Vector3(1, 1, 1) }, uCap: { value: 0 }, uCl: { value: [0, 1, 2, 3].map(() => new T.Vector3()) }, uBag: { value: new T.Vector4() }, uShoe: { value: new T.Vector4() }, uBag0: { value: new T.Vector3(1, 1, 1) }, uMole: { value: (J.mole || [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]).map(a => new T.Vector4(...a)) } }, t = n => ({ value: tx[n] });
    const M = { skin: SKIN({ ...g, tC: t('skin_a'), tN: t('skin_n'), tP: t('skin_p') }), eye: EYE({ ...g }), hair: HAIR({ ...g, tC: t('hair') }), cloth: CLOTH(this.cu = { ...g, tN: t('cloth_n'), tM: t('cloth_m'), uM: { value: J.draws.cloth.meter || 1.8 } }), gear: GEAR({ ...g, tC: t('gear_a'), tN: t('gear_n') }) }; this.mats = M;
    for (const [k, d] of Object.entries(J.draws)) {
      const G = geom(d, bin); if (k === 'gear') G.userData.bag = bagEnd(G); const m = new T.SkinnedMesh(G, M[k]); m.name = k; m.bind(sk, new T.Matrix4()); m.castShadow = k !== 'eye'; m.receiveShadow = true; m.frustumCulled = false; this.mesh.add(m); this.meshes.push(m);
      if (k === 'hair') m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: tx.hair, alphaTest: .4, side: T.DoubleSide }); if (k === 'cloth' || k === 'gear') m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
    }
    { const one = a => { const t = new T.DataTexture(new Uint8Array(a), 1, 1); t.needsUpdate = true; return t; }, s = this.specs = new T.SkinnedMesh(specs(J, list.indexOf(this.bones.head)), GEAR({ ...g, uBag: { value: new T.Vector4() }, uShoe: { value: new T.Vector4() }, tC: { value: tx.specs_a = one([255, 255, 255, 255]) }, tN: { value: tx.specs_n = one([128, 128, 66, 255]) } })); s.name = 'specs'; s.bind(sk, new T.Matrix4()); s.castShadow = s.visible = false; s.receiveShadow = true; s.frustumCulled = false; this.mesh.add(s); this.meshes.push(s); }
    this.own = this.quality === 'low' ? null : new OwnShadow(this); this.meshes[0].onBeforeRender = (r, s) => this.own?.render(r, s); const h = n => this.K.bones.find(b => b.n === n), tail = n => h(n).tail.map((v, i) => v - h(n).head[i]);
    this.ax = Object.fromEntries(['upperArm', 'lowerArm'].flatMap(n => ['L', 'R'].map(s => [n + s, V(tail(n + s)).normalize()]))); this.blink = 2; this.lid = 0; this.rest = 0; this.lid0 = J.lid ?? .10; this.cuts = {}; this.springs = new Springs([['hair1', 260, 9, .10, .30], ['hair2', 230, 9, .10, .30], ['hair3', 230, 9, .10, .30], ['hair4', 230, 9, .10, .30], ['hair5', 340, 11, .05, .16], ['bag', 300, 9, .10, .16]].filter(a => this.bones[a[0]]).map(([n, k, drag, gr, max]) => ({ bone: this.bones[n], tail: tail(n), k, drag, g: gr, max })));
  }
  // 骨を決めた後に毎コマ呼ぶ。ねじれの骨、まばたき、髪とかばんの揺れ、自分の影
  update(dt, o = {}) {
    if (this.auto) this.follow(dt); const B = this.bones; this.t += dt; for (const s of 'LR') { const u = B['upperArm' + s], tw = B['upperArmTwist' + s], f = B['hand' + s], ft = B['lowerArmTwist' + s]; if (tw) twist(u.quaternion, this.ax['upperArm' + s], tw.quaternion).invert(); if (ft) { twist(f.quaternion, this.ax['lowerArm' + s], ft.quaternion); if (ft.quaternion.w < 0) ft.quaternion.set(-ft.quaternion.x, -ft.quaternion.y, -ft.quaternion.z, -ft.quaternion.w); ft.quaternion.slerp(Q0.identity(), .25); } }
    this.blink -= dt; if (this.blink < -.17) this.blink = Math.random() < .14 ? .12 : 1.6 + Math.random() * 4.2; const c = this.blink < 0 ? Math.sin(clamp(-this.blink / .17) * Math.PI) ** .7 : 0; this.lid = this.shut !== undefined ? this.shut : c; for (const s of 'LR') { const e = B['eye' + s], l = B['lid' + s]; if (l) { const p = 2 * Math.asin(clamp(e.quaternion.y, -1, 1)); const a = (clamp(p * .55, -.25, .35) + this.rest) * (1 - this.lid) + this.lid * (1.03 - this.lid0); l.quaternion.setFromAxisAngle(V0.set(0, 1, 0), a); this.u.uLidA.value = a + this.lid0; } }
    this.root.updateMatrixWorld(true); this.springs.floor = this.root.matrixWorld.elements[14] + .02; if (dt > 0 && dt < .5 && !o.still) this.springs.update(dt, o.wind || null); else this.springs.reset(); if (this.own) this.own.dirty = true;
  }
  // 構内の季節と雨（uber.js の値）に合わせて、着替え・ぬれ・乾きを進める。look を呼んだ後は、呼んだ側に任せる
  follow(dt) { const w = U.uRain.value > 0 ? 1 : 0, u = this.u.uWetB, s = U.uSnow.value > 0 ? 'snow' : U.uGrass.value.x > 1.2 ? 'winter' : 'summer'; if (s !== this.season) this.look({ season: s }, true); u.value = this.t === 0 ? w : u.value + (w - u.value) * (1 - Math.exp(-dt / (w ? 12 : 70))); if (u.value < .004) u.value = 0; }
  // season: 'summer' | 'winter' | 'snow'（冬は中綿の上着に着替える）, wet: 0〜1（雨でぬれた度合い）
  look({ season, wet } = {}, auto = false) { this.auto = auto; if (wet !== undefined) this.u.uWetB.value = clamp(wet); if (season && season !== this.season) { this.season = season; return this.dress(/winter|snow/.test(season) ? 'w' : ''); } }
  // 人の種類（looks.js）の色を着ける。形の組が同じものどうしは、読み込みなしで変わる
  // 髪型がちがうときは、その髪だけを読んで、読み終わってから替わる
  wear(id) {
    const cut = LOOKS[this.wish = id = pick(id)].cut || ''; if (cut && this.cuts[cut] === undefined) { this.cutting ??= {}; this.cutting[cut] ??= cutFile(this.dir, cut).catch(e => { console.info('髪型の形が読めない: ' + e.message); return null; }).then(c => { this.cuts[cut] = this.dead ? null : this.graft(c); if (!this.dead && LOOKS[this.wish].cut === cut) this.wear(this.wish); }); return this; }
    const o = LOOKS[this.id = id], u = this.u, c = u.uCl.value; [o.tee, o.shirt, o.pants, o.coat].forEach((v, i) => c[i].set(...lin(v))); u.uHair.value.set(...o.hair); const k = o.tan || 0; u.uTan.value.set(Math.exp(-.55 * k), Math.exp(-1.0 * k), Math.exp(-1.35 * k)); u.uBag0.value.set(...lin(this.who === 'f' ? [158, 138, 112] : [56, 60, 70])); u.uBag.value.set(...(o.bag ? [...lin(o.bag), 1] : [0, 0, 0, 0])); u.uShoe.value.set(...(o.shoe ? [...lin(o.shoe), 1] : [0, 0, 0, 0]));
    this.bag = o.bag !== null; this.carry(); this.specs.visible = !!o.specs; if (o.specs) { const [f, w] = o.specs, d = this.tx.specs_a; d.image.data.set(f.map(v => 255 * (v / 255) ** 2.2)); d.needsUpdate = true; this.specs.geometry.dispose(); this.specs.geometry = specs(this.J, this.K.bones.findIndex(b => b.n === 'head'), w / 1e3); } this.cut = this.cuts[cut] || null; u.uCap.value = this.cut ? 1 : 0; this.groom(true); if (this.own) this.own.dirty = true; return this;
  }
  // 髪型の骨を作る。初めの姿勢では、骨の向きはみな同じなので、逆行列は位置だけ
  graft(c) {
    if (!c) return null; const at = {}, B = c.bone = {}; for (const b of this.K.bones) at[b.n] = b.head; for (const b of c.bones) at[b.n] = b.head; for (const b of c.bones) { const e = B[b.n] = new T.Bone(), p = at[b.p]; e.name = b.n; e.position.set(...b.head.map((v, i) => v - p[i])); B[b.p]?.add(e); } const F = n => B[n] || this.bones[n];
    c.sk = new T.Skeleton(c.names.map(F), c.names.map(n => new T.Matrix4().makeTranslation(...at[n].map(v => -v)))); c.top = c.bones.filter(b => !B[b.p]).map(b => [F(b.p), B[b.n]]); c.top.forEach(([p, e]) => p.add(e)); c.L = new Springs(c.bones.map(b => ({ bone: B[b.n], tail: b.tail.map((v, i) => v - b.head[i]), k: b.k, drag: b.drag, g: b.g, max: b.max, air: b.air ?? 1, rise: b.rise, eq: b.eq, to: b.to ? [this.bones.upperChest, b.to] : null, hit: b.hit.map(([n, q, r]) => [this.bones[n], q, r]) }))).L; c.top.forEach(([, e]) => e.removeFromParent()); return c;
  }
  // 髪型と季節に合う形・骨・揺れ・肌の陰にそろえる
  groom(swap) {
    const c = this.cut, m = this.meshes.find(m => m.name === 'hair'), w = this.on || ''; this.bob ??= m.geometry; m.geometry = c ? c.geo[w] : this.bob; const sk = c ? c.sk : this.skeleton; if (m.skeleton !== sk) m.bind(sk, new T.Matrix4());
    if (swap) { this.base ??= this.springs.L; for (const o of Object.values(this.cuts)) if (o && o !== c) o.top.forEach(([, e]) => e.removeFromParent()); if (c) { if (c.top[0][1].parent !== c.top[0][0]) c.L.forEach(s => { s.on = false; }); c.top.forEach(([p, e]) => p.add(e)); } this.springs.L = c ? this.base.concat(c.L) : this.base; }
    const g = this.meshes.find(m => m.name === 'skin').geometry, a = g.attributes.aA, k = c ? c.skin[w] : null; if (g.userData.cut === c || !g.userData.cut && !k) return; const o = g.userData.ao ??= a.array.filter((_, i) => i % 4 === 0), s = k && k.length === a.count ? k : o; for (let i = 0; i < a.count; i++) a.array[i * 4] = s[i]; a.needsUpdate = true; g.userData.cut = c;
  }
  carry() { const g = this.meshes.find(m => m.name === 'gear').geometry; g.setDrawRange(this.bag ? 0 : g.userData.bag, Infinity); }        // かばんを持たないときは、くつだけを描く（並びは、かばん → くつ）
  // 着替え: 肌・服・小物の形と、服の絵を入れ替える。冬の組は、初めて着るときに読む
  async dress(k) {
    this.want = k; const S = this.sets ??= { '': { geo: Object.fromEntries(this.meshes.map(m => [m.name, m.geometry])), n: this.tx.cloth_n, m: this.tx.cloth_m, uM: this.J.draws.cloth.meter } }; try { S[k] ??= (async () => { const f = this.dir + this.who + k, [J, bin, ...t] = await Promise.all([fetch(f + '.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }), gz(f + '.bin.gz'), ...['n', 'm'].map(n => new T.TextureLoader().loadAsync(f + '_cloth_' + n + '.webp'))]); t.forEach(x => { x.colorSpace = T.NoColorSpace; x.anisotropy = this.tx.cloth_n.anisotropy; }); const geo = Object.fromEntries(Object.entries(J.draws).map(([n, d]) => [n, geom(d, bin)])); geo.gear.userData.bag = bagEnd(geo.gear); return { geo, n: t[0], m: t[1], uM: J.draws.cloth.meter }; })();
      const d = await S[k]; if (this.want !== k) return; for (const m of this.meshes) if (d.geo[m.name] && m.name !== 'specs' && m.name !== 'hair') m.geometry = d.geo[m.name]; this.on = k; this.groom(); this.carry(); const u = this.cu; u.tN.value = d.n; u.tM.value = d.m; u.uM.value = d.uM; } catch (e) { S[k] = undefined; console.info('着替えの形が読めない: ' + e.message); }
  }
  dispose() {
    this.dead = true; for (const c of Object.values(this.cuts)) if (c) { c.geo[''].dispose(); c.geo.w.dispose(); c.sk.dispose(); } this.bob?.dispose();
    for (const p of Object.values(this.sets || {})) Promise.resolve(p).then(d => { if (d) { Object.values(d.geo).forEach(g => g.dispose()); d.n.dispose(); d.m.dispose(); } }); this.root.removeFromParent();
    for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial?.dispose(); } for (const t of Object.values(this.tx)) t.dispose(); this.skeleton.dispose(); this.own?.dispose();
  }
}

// 体だけを写す細かい影の地図（2.3 m 四方）。構内の影の地図は 1 点が数 cm あるので、鼻やえりの影が出ない
class OwnShadow {
  constructor(b) { this.b = b; const n = 1024, d = new T.DepthTexture(n, n, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; plain(d); this.rt = new T.WebGLRenderTarget(n, n, { depthTexture: d, depthBuffer: true }); this.cam = new T.OrthographicCamera(-1.15, 1.15, 1.15, -1.15, .1, 6); this.dirty = true; const D = o => new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide, ...o }); this.m = { hair: D({ map: b.tx.hair, alphaTest: .45 }), '': D({}) }; this.dir = new T.Vector3(); }
  find(s) { if (this.sun?.parent) return this.sun; this.sun = null; s.traverse(o => { if (o.isDirectionalLight && o.castShadow && !this.sun) this.sun = o; }); return this.sun; }
  render(r, s) {
    if (!this.dirty || this.busy) return; this.dirty = false; const u = this.b.u, L = this.find(s); if (!L || !L.visible || L.intensity <= 0) { u.uOwnOn.value = 0; return; } const c = L.shadow.camera; u.uSz.value = 1 / Math.max(1, c.far - c.near); this.dir.setFromMatrixPosition(L.matrixWorld).sub(V0.setFromMatrixPosition(L.target.matrixWorld)).normalize(); if (this.dir.z < .02) { u.uOwnOn.value = 0; return; }
    V1.setFromMatrixPosition(this.b.bones.spine.matrixWorld); const k = this.cam; k.position.copy(V1).addScaledVector(this.dir, 3); k.up.set(0, 0, 1); if (Math.abs(this.dir.z) > .99) k.up.set(1, 0, 0); k.lookAt(V1); k.updateMatrixWorld(); k.matrixWorldInverse.copy(k.matrixWorld).invert(); u.uOwnM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(k.projectionMatrix).multiply(k.matrixWorldInverse);
    this.busy = true; const B = this.b, keep = B.meshes.map(m => m.material), rt = r.getRenderTarget(), au = r.shadowMap.autoUpdate, ac = r.autoClear, xr = r.xr.enabled, tm = r.toneMapping; B.meshes.forEach(m => { m.material = this.m[m.name] || this.m['']; }); r.shadowMap.autoUpdate = false; r.autoClear = true; r.xr.enabled = false; r.toneMapping = T.NoToneMapping; u.uOwnOn.value = 0; r.setRenderTarget(this.rt); r.clear(); r.render(B.mesh, k); r.setRenderTarget(rt); r.shadowMap.autoUpdate = au; r.autoClear = ac; r.xr.enabled = xr; r.toneMapping = tm; B.meshes.forEach((m, i) => { m.material = keep[i]; }); u.uOwn.value = this.rt.depthTexture; u.uOwnOn.value = 1; this.busy = false;      // 1 回描くまでは、中身のない絵をつながない
  }
  dispose() { this.rt.dispose(); this.rt.depthTexture.dispose(); Object.values(this.m).forEach(m => m.dispose()); }
}
