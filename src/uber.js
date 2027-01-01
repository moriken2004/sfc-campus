// 構内の全部の面に使う 1 種類の材質。材質の番号で表（色・粗さ・目地・模様）を引き、目地・汚れ・ぬれ・水たまり・雪・窓の中の部屋・夜の灯りまで、この中で描く
import * as T from '../lib/three.module.min.js';

export const U = {   // 全部の面で共有する値
  uTab: { value: null }, uDet: { value: null }, uGrime: { value: null }, uTop: { value: null }, uGnd: { value: null }, uRoad: { value: new T.DataTexture(new Uint8Array(4), 1, 1) },
  uTopBox: { value: new T.Vector4(-350, -270, 480, 540) }, uWet: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uLamp: { value: 0 }, uNite: { value: 0 }, uTime: { value: 0 }, uAmb: { value: new T.Vector3(1, 1, 1) },
  uGrass: { value: new T.Vector3(1, 1, 1) }, uDyn: { value: null }, uDynM: { value: new T.Matrix4() }, uDynOn: { value: 0 }, uHaze: { value: new T.Vector4(.6, .7, .8, .00004) }, uPics: { value: null }, uPicE: { value: 1 }, uGoods: { value: null }, uGdOn: { value: 0 }, uRoom: { value: 1 }
};
/*カモ*/
Object.assign(U, { uDkOn: { value: 0 }, uDkW: { value: (() => { const t = new T.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })() }, uDkBox: { value: new T.Vector4(0, 0, 1, 1) } });/*カモここまで*/
Object.assign(U, { uSunD: { value: new T.Vector3(0, 0, 1) }, uSunC: { value: new T.Vector3() }, uAmbU: { value: new T.Vector3() }, uAmbI: { value: new T.Vector3() }, uAmbW: { value: new T.Vector3(1, 1, 1) }, uAmbD: { value: new T.Vector3() }, uSh: { value: null }, uShM: { value: new T.Matrix4() }, uFsh: { value: null }, uFshM: { value: new T.Matrix4() }, uWind: { value: 1 }, uNear: { value: new T.Vector3(40, 90, 8) }, uSea: { value: 0 }, uLit: { value: 0 }, uPal: { value: null }, uEye: { value: new T.Vector3() }, uTurf: { value: null }, uGrs: { value: null }, uHt: { value: null }, uWin: { value: 0 }, uRefl: { value: null }, uReflM: { value: new T.Matrix4() }, uReflOn: { value: 0 }, uReflZ: { value: -99 }, uPoolZ: { value: -99 }, uHard: { value: 0 } });
// 壊す演出（fx/）が書き込む値。火の光: 位置と届く半径、強さと玉の半径。焦げ: 球の中心と半径、濃さ（正 = すす、負 = ほこり）。煙の影: 太陽の側から見た煙の濃さの絵。飛ぶ塊: 番号ごとの、もとの位置 → 今の位置の行列の表（4×N）
const many = (n, f) => Array.from({ length: n }, f);
Object.assign(U, { uFlN: { value: 0 }, uFlP: { value: many(6, () => new T.Vector4(0, 0, -999, 1)) }, uFlC: { value: many(6, () => new T.Vector4(0, 0, 0, 1)) }, uBnN: { value: 0 }, uBnP: { value: many(24, () => new T.Vector4(0, 0, -999, 1)) }, uBnK: { value: many(24, () => 0) }, uSmS: { value: null }, uSmM: { value: new T.Matrix4() }, uSmOn: { value: 0 }, uPc: { value: null } });
// 棟の中の部屋（fx/room.js）。C = 穴の中心と半径、A = 奥への向き・下と上の高さ、B = 幅の両端・奥行き・窓から入る光（負なら本物の室内 = 広い 1 部屋）、L = 灯りの色・天井までの高さ（負なら間仕切りの無い部屋）、Lo・Hi = 部屋ぜんぶを囲む箱
Object.assign(U, { uVoN: { value: 0 }, uVoA: { value: many(16, () => new T.Vector4()) }, uVoB: { value: many(16, () => new T.Vector4()) }, uRmN: { value: 0 }, uRmLo: { value: new T.Vector3() }, uRmHi: { value: new T.Vector3() }, uRmC: { value: many(12, () => new T.Vector4()) }, uRmA: { value: many(12, () => new T.Vector4()) }, uRmB: { value: many(12, () => new T.Vector4()) }, uRmL: { value: many(12, () => new T.Vector4()) } });
// 歩く人の影: 棒の数、体のまん中、太陽の向き、それに直角な 2 つの軸、棒の両端（平面の上）と太さ
Object.assign(U, { uBoN: { value: 0 }, uBoC: { value: new T.Vector3() }, uBoD: { value: new T.Vector3(0, 0, 1) }, uBoX: { value: new T.Vector3(1, 0, 0) }, uBoY: { value: new T.Vector3(0, 1, 0) }, uBoA: { value: many(20, () => new T.Vector4()) }, uBoR: { value: many(20, () => 0) } });

// 影の地図を「比べて読む」命令（sampler2DShadow）が効くかを、始めに 1 度だけ試す。いつも 0 を返す機種（iPhone のシミュレーターなど）では全部が日かげになるので、深さをそのまま読んで、自分で比べる
export const CMP = (() => { try { if (/[?&]cmp=0/.test(location.search)) return false; const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return true; const x = gl.createTexture(), D = gl.TEXTURE_2D, f = gl.createFramebuffer(), p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, 'void main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.); }'], [gl.FRAGMENT_SHADER, 'precision highp float; precision highp sampler2DShadow; uniform sampler2DShadow s; out vec4 o; void main(){ o=vec4(texture(s,vec3(.5,.5,.2)),texture(s,vec3(.5,.5,.8)),0.,1.); }']]) { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\n' + s); gl.compileShader(h); gl.attachShader(p, h); }
  gl.linkProgram(p); gl.bindTexture(D, x); gl.texStorage2D(D, 1, gl.DEPTH_COMPONENT24, 4, 4); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, D, x, 0); gl.clearDepth(.5); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(p); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); const bad = !gl.getError() && gl.getProgramParameter(p, gl.LINK_STATUS) && b[3] === 255 && !(b[0] > 200 && b[1] < 50); gl.getExtension('WEBGL_lose_context')?.loseContext(); return !bad; } catch { return true; } })();
export const plain = d => { if (!CMP) { d.compareFunction = null; d.minFilter = d.magFilter = T.NearestFilter; } return d; }, SHS = CMP ? 'sampler2DShadow' : 'sampler2D';
const PCF4 = (s, p, r) => `{ vec2 n_=vec2(textureSize(${s},0)),q_=${p}.xy*n_-.5,f_=fract(q_),e_=1./n_; q_=(floor(q_)+.5)*e_; vec4 d_=step(vec4(${p}.z),vec4(textureLod(${s},q_,0.).r,textureLod(${s},q_+vec2(e_.x,0.),0.).r,textureLod(${s},q_+vec2(0.,e_.y),0.).r,textureLod(${s},q_+e_,0.).r)); ${r}mix(mix(d_.x,d_.y,f_.x),mix(d_.z,d_.w,f_.x),f_.y); }`;
if (!CMP) { const c = T.ShaderChunk, a = 'shadow = step( shadowCoord.z, depth );'; c.shadowmap_pars_fragment = c.shadowmap_pars_fragment.replace(a, PCF4('shadowMap', 'shadowCoord', 'shadow=')); }

// 日なたか日かげか: 近くは細かい影の地図、その外は構内全体の影の地図
export const SHADOW = /* glsl */`
float shT(highp ${SHS} s, vec3 p)${CMP ? '{ return texture(s,p); }' : PCF4('s', 'p', 'return ')}
uniform highp ${SHS} uSh, uFsh; uniform mat4 uShM, uFshM, uSmM; uniform sampler2D uSmS; uniform float uSmOn;
float farSh(vec3 p){ vec3 r=(uFshM*vec4(p,1.)).xyz; vec2 d=abs(r.xy-.5); if(max(d.x,d.y)>.499||r.z>1.) return 1.; vec2 t=vec2(.7/float(textureSize(uFsh,0).x)); float z=r.z-.0011; return .25*(shT(uFsh,vec3(r.xy+t,z))+shT(uFsh,vec3(r.xy-t,z))+shT(uFsh,vec3(r.xy+t*vec2(1.,-1.),z))+shT(uFsh,vec3(r.xy+t*vec2(-1.,1.),z))); }
float nearK(vec3 p){ vec3 q=(uShM*vec4(p,1.)).xyz; vec2 e=abs(q.xy-.5)*2.; return smoothstep(.86,.98,max(e.x,e.y)); }
float farOnly(vec3 p){ float k=nearK(p); return k<.001?1.:mix(1.,farSh(p),k); }
float sunVis(vec3 p){ float k=nearK(p), n=1.; if(k<.999){ vec3 q=(uShM*vec4(p,1.)).xyz; n=shT(uSh,vec3(q.xy,q.z-.0004)); } return k<.001?n:mix(n,farSh(p),k); }
// 歩く人が落とす影。影の地図は止まった物だけを写すので、体は丸い棒の集まりとみなし、太陽から見た平面の上で棒までの近さを測る（棒の位置は avatar/avatar.js の cast が毎コマ入れる）
uniform int uBoN; uniform vec3 uBoC, uBoD, uBoX, uBoY; uniform vec4 uBoA[20]; uniform float uBoR[20];
float bodySh(vec3 p){ if(uBoN<1) return 1.; vec3 q=p-uBoC; float t=dot(q,uBoD); vec2 s=vec2(dot(q,uBoX),dot(q,uBoY)); if(t>.2||dot(s,s)>1.8) return 1.; float d=1.;
  for(int i=0;i<20;i++){ if(i>=uBoN) break; vec2 a=s-uBoA[i].xy,b=uBoA[i].zw-uBoA[i].xy; d=min(d,length(a-b*clamp(dot(a,b)/max(dot(b,b),1e-5),0.,1.))-uBoR[i]); } return smoothstep(-.014+.004*min(t,0.),.014-.006*min(t,0.),d); }
float smokeOnly(vec3 p){ if(uSmOn<.5) return 1.; vec2 t=(uSmM*vec4(p,1.)).xy; return min(t.x,t.y)<.002||max(t.x,t.y)>.998?1.:1.-textureLod(uSmS,t,0.).r; }      // 煙が落とす影
float smokeSh(vec3 p){ return smokeOnly(p)*bodySh(p); }
float sunS(vec3 p){ return sunVis(p)*smokeSh(p); }
`;

// 火の光と焦げ跡（uGrime の宣言より後ろに置く）
export const FIRE = /* glsl */`
uniform highp int uFlN, uBnN; uniform highp vec4 uFlP[6], uFlC[6], uBnP[24]; uniform highp float uBnK[24];
vec3 fireLit(vec3 p, vec3 n, float w){ vec3 s=vec3(0.); for(int i=0;i<6;i++){ if(i>=uFlN) break; vec3 d=uFlP[i].xyz-p; float r2=dot(d,d), b=uFlC[i].w, a=clamp(1.-r2/(uFlP[i].w*uFlP[i].w),0.,1.); s+=uFlC[i].rgb*max(0.,(dot(n,d)*inversesqrt(r2+1e-4)+w)/(1.+w))*a*a/(r2+b*b*.5+.3); } return s; }
// 薄い葉のための、表と裏をいちどに数える形: fireLit(p,n,a)*A + fireLit(p,-n,b)*B と同じ
vec3 fireLeaf(vec3 p, vec3 n, float a, float b, vec3 A, vec3 B){ vec3 s=vec3(0.); for(int i=0;i<6;i++){ if(i>=uFlN) break; vec3 d=uFlP[i].xyz-p; float r2=dot(d,d), c=uFlC[i].w, k=clamp(1.-r2/(uFlP[i].w*uFlP[i].w),0.,1.), q=dot(n,d)*inversesqrt(r2+1e-4); s+=uFlC[i].rgb*(A*max(0.,(q+a)/(1.+a))+B*max(0.,(b-q)/(1.+b)))*(k*k/(r2+c*c*.5+.3)); } return s; }
// 窓やぬれた面に映る火の玉。r = 映り込みの向き、ro = 面の粗さ
vec3 fireSpec(vec3 p, vec3 r, float ro){ vec3 s=vec3(0.); for(int i=0;i<6;i++){ if(i>=uFlN) break; vec3 d=uFlP[i].xyz-p; float l=length(d)+1e-3, b=min(uFlC[i].w/l,1.2), w=b+ro*1.4, a=acos(clamp(dot(r,d/l),-1.,1.)), f=clamp(1.-l/(uFlP[i].w*2.),0.,1.); s+=uFlC[i].rgb/(3.1416*max(uFlC[i].w*uFlC[i].w,.1))*smoothstep(w*1.3,w*.45,a)*(b*b)/(w*w)*f; } return s; }
// 焦げ（x）と、積もったほこり（y）
vec2 burnt(vec3 p){ if(uBnN==0) return vec2(0.); vec2 q=p.xy+p.z*vec2(.83,.71); float g=(texture2D(uGrime,q/6.1).b-.5)*1.3+(texture2D(uGrime,q/1.7+.37).r-.5)*.9; vec2 s=vec2(0.); for(int i=0;i<24;i++){ if(i>=uBnN) break; float r=length(p-uBnP[i].xyz)/uBnP[i].w, k=uBnK[i]; if(k>0.) s.x=max(s.x,k*smoothstep(1.,.25,r+g*.45)); else s.y=max(s.y,-k*smoothstep(1.,.2,r+g*.35)); } return s; }
`;

// 壊した棟の中の明るさ。窓は奥ほど暗く、破った穴は、穴の大きさと離れ方と面の向きで決まる（uGnd・topUV・gV0 の宣言より後ろに置く）
//   どの部屋かを探すくり返しが重い（図書館で 1 コマの 3 割。2026-12-26 に実測）。部屋を囲む箱の外と、空の見える所では探さない。家具と飛ぶ塊（ROOMV）は、頂点ごとに 1 回だけ探す
export const RMFIND = /* glsl */`
uniform highp int uRmN; uniform highp vec4 uRmC[12], uRmA[12], uRmB[12]; uniform highp vec3 uRmLo, uRmHi;
int rmFind(vec3 p, float lm, out float o){ o=0.; if(any(lessThan(p,uRmLo))||any(greaterThan(p,uRmHi))) return -1; float q=-1.; int j=-1; for(int i=0;i<uRmN;i++){ vec4 A=uRmA[i], C=uRmC[i], B=uRmB[i]; vec3 d=p-C.xyz; float v=dot(d.xy,A.xy), u=dot(d.xy,vec2(A.y,-A.x)); if(v>B.z||u<B.x||u>B.y||p.z>A.w||p.z<A.z-(v<.03?2.5:0.)) continue;
  if(v<.03){ if(v>-2.5&&lm<.5) o=max(o,mix(.36,.56,smoothstep(-.1,-1.,v))); continue; }      // 外の壁より手前の、焼いた光の地図を持たない面（こぼれた塊、むき出しの梁の先）
  float w=C.w*C.w/(C.w*C.w+dot(d,d)); if(w>q){ q=w; j=i; } } return j; }      // いくつも重なるときは、大きく近い穴の部屋
#ifdef ROOMV
flat varying highp vec2 vRm; varying highp vec4 vRl; varying highp float vRt;
#endif
`;
const RMONE = /* glsl */`
uniform highp vec4 uRmL[12];
// 1 つの範囲の明るさ: s = 窓や穴からの空の光の割合, G = 天井の灯り
void rmOne(int j, vec3 p, vec3 N, out float s, out vec3 G){ vec4 C=uRmC[j], A=uRmA[j], B=uRmB[j], L=uRmL[j]; vec2 T=vec2(A.y,-A.x); vec3 d=p-C.xyz; float v=max(dot(d.xy,A.xy),0.); bool real=B.w<0.;
  // すみの暗がり: 床・天井・間仕切り（5.4 m おき）・奥の壁（6.5 m）との境めほど暗い。L.w = 天井までの高さ（負なら間仕切りの無い部屋）。本物の室内は天井の高さがまちまちなので、天井裏の暗がりを付けない
  float ch=abs(L.w), z=p.z-A.z-.25, U=dot(p.xy,T), cl=L.w>0.?1.:0., up=!real&&z>ch+.02?1.:0.; vec3 e=vec3(mix(9.,abs(fract(U/5.4+.5)-.5)*5.4,cl),mix(9.,abs(v-6.5),cl),real?abs(z):min(abs(z),abs(ch-z))), n=abs(vec3(dot(N.xy,T),dot(N.xy,A.xy),N.z)), k3=mix(mix(vec3(.58),vec3(1.),smoothstep(0.,1.2,e)),vec3(1.),smoothstep(.4,.8,n)); float k=k3.x*k3.y*k3.z*(1.-.55*up);
  float l=length(d)+1e-3, R=C.w*C.w; s=k*(abs(B.w)*exp(-(real?.13:.42)*v)+1.1*R/(R+l*l)*clamp(v/l+.25,0.,1.)*(.35+.65*max(-dot(N,d)/l,0.)));      // 広い部屋は、割れた窓の光が奥まで届く
  float sc=real?1.:1.+.20*cos(2.618*(v-1.2))*smoothstep(.5,.9,n.x)*smoothstep(ch-1.6,ch-.2,z), zc=real?min(z,ch*.8):z; G=L.rgb*k*sc*(.64*mix(.66,1.16,smoothstep(0.,ch*.8,zc))+(N.z>0.?.36:real?.05:.30)*N.z)*(1.-.88*up)*mix(dot(N.xy,A.xy)<-.3?.30:.8,1.,smoothstep(.1,.6,v)); }      // 天井の灯り: 床と机の上がいちばん明るく、壁は上ほど明るくて灯りの列に合わせてむら、天井は照り返しだけ。窓ぎわの布の、外を向いた面は、透けた光だけ
// 本物の室内どうしが隣り合う所は、境め 1.5 m ずつで明るさを混ぜる（区画の境めが線になって見えないように）。窓の面のうしろ側（v<0）も同じにぼかす。戻り値: どの範囲からも遠いほど 0
float roomMix(vec3 p, vec3 N, out float s, out vec3 G){ float W=0., m=0., a; vec3 b; s=0.; G=vec3(0.); for(int i=0;i<uRmN;i++){ vec4 B=uRmB[i]; if(B.w>=0.) continue; vec4 A=uRmA[i], C=uRmC[i]; if(p.z>A.w+.02||p.z<A.z-.02) continue; vec3 d=p-C.xyz; float v=dot(d.xy,A.xy), u=dot(d.xy,vec2(A.y,-A.x)), e=min(min(min(u-B.x,B.y-u),B.z-v),v+.2); if(e<-1.5) continue; float q=smoothstep(-1.5,1.5,e), w=q*(.04+C.w*C.w/(C.w*C.w+dot(d,d)+1e-3)); rmOne(i,p,N,a,b); W+=w; s+=a*w; G+=b*w; m=max(m,q); }
 if(W<=1e-4) return 0.; s/=W; G/=W; return smoothstep(0.,.25,m); }
`;
export const ROOM = RMFIND + RMONE + /* glsl */`
uniform vec3 uAmbW;      // 部屋の中での、空の光の色の割り増し（青みを抑える。室内の写真は、窓の光が白く写るように撮られている）
void roomLit(vec3 p, vec3 N, float lm, inout float vis, inout vec3 gl, inout vec3 gRm){ if(any(lessThan(p,uRmLo))||any(greaterThan(p,uRmHi))) return; vec2 tu=topUV(p.xy+N.xy*.35*lm); float g=max(smoothstep(.78,.5,textureLod(uGnd,tu,0.).a),smoothstep(.3,.9,textureLod(uTop,tu,0.).r-p.z)), o, s; /* 屋上やテラスの下の部屋: 地面の地図は上の面の明るさなので、上に覆いがあれば室内とみなす */ vec3 G; g*=1.-gFo; if(lm>.5) g*=smoothstep(.26,.09,vis/gV0); else g*=1.-max(gOut,smoothstep(.5,.7,N.z)*(1.-smoothstep(.15,.5,textureLod(uTop,tu,0.).r-p.z))); /* 芝と空き地（gOut）と、上に何も無い、上を向いた面 = 屋外の地面。館のすぐ外の芝や舗装に、部屋の範囲の箱の形で明暗の境目が出ていた */ /* gFo = 屋外の空気に面した面（tools/web_out.py）。空の見える外の壁には、部屋の明るさを掛けない（近づくと壁の色まで変わって見えるため） */ if(lm>.5&&g<=0.) return;
#ifdef ROOMV
 int j=int(vRm.x); o=vRm.y; float t=vRt; if(t>1e-3){ G=vRl.xyz/t; s=vRl.w/t; }      // 家具は、頂点ごとに測った明るさをなめらかにつなぐ（三角形ごとに 1 つの範囲だけを見ると、大きな机に斜めの境めが出る）
#else
 float t=roomMix(p,N,s,G); int j=t>1e-3?-1:rmFind(p,lm,o);
#endif
 if(t>1e-3){ g*=t; gIn=g; vis=mix(vis,gV0*min(s+.045,1.),g); gRm=G*g; gl*=1.-g; return; }
 if(j>=0){ gIn=g; rmOne(j,p,N,s,G); gRm=G*g; vis=mix(vis,gV0*min(s+(uRmB[j].w<0.?.045:.012),1.),g); gl*=1.-g; } if(o>0.) vis=max(vis,gV0*o); }
`;

// 芝の色。むらの地図（土・明るさ・枯れ具合）と伸び具合の地図から決める（Blender 版 kit/mats_x_turf.py と同じ色）
export const LAWN = /* glsl */`
#ifdef GOODS
#define uTurf uGrime
#define uGrs uGrime
#define uHt uGrime
#else
uniform sampler2D uTurf, uGrs, uHt;
#endif
uniform float uWin, uLit;
vec3 lawnCol(vec2 p, out float soil, out float tall){ vec2 t=(p-uTopBox.xy)/uTopBox.zw; vec3 f=texture2D(uTurf,t).rgb, r=texture2D(uGrs,t).rgb, a=texture2D(uGrime,mat2(.8,.6,-.6,.8)*p/13.).rgb, b=.5*(texture2D(uGrime,p/3.7).rgb+texture2D(uGrime,mat2(.8,.6,-.6,.8)*p/5.9+.31).rgb), c=.5*(texture2D(uGrime,mat2(.6,.8,-.8,.6)*p/.83).rgb+texture2D(uGrime,mat2(.96,.28,-.28,.96)*p/1.37+.57).rgb); float tone=f.g*2.-1., A=(a.b-.5)*.80, B=(b.b-.5)*.90, Cc=(c.b-.5)*1.35, dr=clamp(f.b+A*.20+B*.17+Cc*.10,0.,1.); tall=r.g; soil=f.r;
 vec3 c0=vec3(.058,.120,.033), c1=vec3(.106,.168,.049), c2=vec3(.190,.198,.084), lu=vec3(.044,.100,.029), r0=vec3(.052,.096,.029), r1=vec3(.104,.142,.046); { float w_=clamp(uWin*1.7,0.,1.); c0=mix(c0,vec3(.150,.128,.062),w_); c1=mix(c1,vec3(.232,.186,.102),w_); c2=mix(c2,vec3(.300,.245,.150),w_); lu=mix(lu,vec3(.078,.104,.034),w_); r0=mix(r0,vec3(.165,.135,.072),w_); r1=mix(r1,vec3(.255,.208,.118),w_); }
 vec3 col=mix(c0,c1,smoothstep(.10,.48,dr)); col=mix(col,c2,smoothstep(.52,.98,dr)); col=mix(col,lu,.34*smoothstep(.56,.72,b.r+A*.12)); vec3 rc=mix(mix(r0,r1,smoothstep(.35,.65,b.b*.6+a.b*.4)),vec3(.215,.195,.105),dr*.55); col=mix(col,rc,tall*.82); col*=exp2(tone*.92+A*.26+B*.28+Cc*mix(.30,.62,tall)); col*=mix(vec3(.66,.69,.62),vec3(.92),uWin); vec3 ea=mix(vec3(.062,.048,.026),vec3(.118,.092,.050),smoothstep(.3,.7,c.b)); col=mix(col,ea,smoothstep(.25,.75,soil+Cc*.5*step(.02,soil)));
 if(uLit>.5){ float k=smoothstep(.90,.45,texture2D(uGnd,t).a), n=texture2D(uGrime,p*.9).b*.35+texture2D(uGrime,mat2(.8,.6,-.6,.8)*p*7.3).b*.65, s=smoothstep(.0,.07,n-mix(.80,.44,k))*step(.02,k); col=mix(col,mix(vec3(.150,.066,.022),vec3(.290,.170,.045),smoothstep(.35,.65,c.r)),s*.88); }      // 秋: 木の下ほど落ち葉が多い
 return col; }
`;

// 室内だけの模様（tools/inside_pack.py の wood: flower: check: cover:）。13 木目（床の板は 1 枚ごとに木目をずらす）、14 花模様のタイル（4 枚で 1 つの花）、15 市松、16 本と雑誌の表紙
export const PATS = /* glsl */`
#ifdef GOODS
uniform sampler2D uGoods; uniform float uGdOn;
#endif
void roomPat(float kind, vec2 uv, vec2 fw, vec4 c, vec2 ic, vec2 q, vec3 r, float dist){
#ifdef GOODS
 // 棚に並ぶ品物の絵（tools/goods_tex.py。8 列 × 16 段）。c.w = 段 × 64 + 始めの列 × 8 + 数 − 1。並んだ 1 個ごとに、違う列の絵になる
 if(kind>16.5){ if(uGdOn<.1) return; vec3 h=h32(ic*1.31+vec2(vIns*.77+3.,c.w*.13+vIns*.31)); float row=floor(c.w/64.), k=c.w-row*64., c0=floor(k/8.), n=k-c0*8.+1.; vec2 g=fw/c.xy, t=clamp(q/c.xy+.5,.012,.988); float L=clamp(log2(max(g.x,g.y)*128.*uGdOn),0.,5.); vec4 s=textureLod(uGoods,vec2((c0+floor(h.x*n*.9999)+t.x)/8.,(row+1.-t.y)/16.),L); gB=mix(gB*.45,s.rgb*(.90+.20*h.y),s.a); return; }
#endif
 if(kind<13.5){ vec2 o=r.xy*vec2(37.,19.); vec3 A=texture2D(uGrime,vec2(uv.x*.13,uv.y*1.3)+o).rgb, B=texture2D(uGrime,vec2(uv.x*.50,uv.y*8.5)+o.yx).rgb; float w=fw.y/.012, l=(A.b-.5)*1.5+(B.b-.5)*.95+(B.r-.5)*.8, y=uv.y/.012+(A.b-.5)*16.+r.z*9.; l+=(abs(fract(y)-.5)-.25)*.55*clamp(1.5-w*1.6,0.,1.); gB*=exp(l*vec3(.42,.60,.86)*.62); gR=clamp(gR+l*.05,.05,1.); }
 else if(kind<14.5){ // 白い円に 8 枚の丸い花びら、四隅に唐草（tools/pat_tex.py の flower と同じ式）
  vec2 P=c.xy*2., t=fract(uv/P+.5)-.5; float l=length(t), a=atan(t.y,t.x), w=max(fw.x,fw.y)/P.x*.8+.003, k=clamp(1.35-max(fw.x,fw.y)/P.x*5.,0.,1.); vec3 b=gB, C=vec3(1.), WH=vec3(1.85,2.35,4.20), OG=vec3(.60,.38,.20), BR=vec3(.16,.11,.10), OL=vec3(.60,.70,.72);
  #define SM(x) (1.-smoothstep(-w,w,x))
  float f=abs(fract(a*1.27324)-.5), ph=f*.7854, q_=l*sin(ph), p_=l*cos(ph), sp=(.5-f)*.7854*l, sc=.243+.050*sqrt(max(0.,1.-4.*f*f));
  C=mix(C,OL,SM(l-.412)); C=mix(C,WH,SM(l-.400)); C=mix(C,BR,SM(max(sp-max(.020*(1.-abs(l-.305)/.046),.0032),l-.378))); C=mix(C,BR,SM(l-sc-.012)); C=mix(C,OG,SM(l-sc)); C=mix(C,BR,SM(abs(l-sc+.026)-.0035)*.55);
  float d=p_<.150?q_-.050*clamp(p_/.150,0.,1.):length(vec2(p_-.150,q_))-.050; C=mix(C,BR,SM(d-.009)*.75); C=mix(C,WH*.96,SM(max(d,.030-l))); C=mix(C,BR,SM(max(sp-.0045,l-.235))); C=mix(C,BR,SM(l-.026));
  if(l>.42){ vec2 e=.5-abs(t), g=vec2(e.x+e.y,abs(e.x-e.y))*.5238, h1=g-vec2(.088,.030), h2=g-vec2(.150,.026); float R1=max(abs(length(h1)-.021)-.0052,-h1.x-h1.y*.8-.01155), R2=max(abs(length(h2)-.016)-.0048,-h2.x-h2.y*.8-.0088), K=min(min(min(max(g.y-.0050,abs(g.x-.075)-.055),R1),min(R2,length(g-vec2(.186,0.))-.011)),min(length(g-vec2(.120,.052))-.009,length(g-vec2(.030,0.))-.013)), s_=max(e.x,e.y), r_=min(e.x,e.y);
   C=mix(C,OL,SM(max(abs(r_-.030*abs(sin(s_*10.5)))-.0032,s_-.42))*.6); C=mix(C,BR*1.2,SM(K)); }
  gB*=mix(vec3(1.077,1.197,1.725),C,k); }
 else if(kind<15.5) gB*=mix(mix(c.w,1.,.5),mix(1.,c.w,mod(ic.x+ic.y,2.)),clamp(1.6-max(fw.x/c.x,fw.y/c.y)*2.,0.,1.));
 else { vec2 t=q/c.xy, w=fw/c.xy+.004; vec3 h=h32(ic*1.31+7.), g=h32(ic*2.17+31.), k=h32(ic*3.7+3.); vec3 C=mix(gB*(.75+.4*h.z),mix(vec3(.04+.30*h.z*h.z),.13+.13*cos(6.2832*(h.y*.45-.10+vec3(0.,.24,.46))),step(.35,k.y)),step(.45,h.x)), D=mix(vec3(.08+.40*g.z),.17+.15*cos(6.2832*(g.y+vec3(.0,.22,.42))),step(.45,k.y)), I=mix(vec3(.66,.64,.60),vec3(.03),step(.30,dot(C,vec3(.33))));
  #define BX(X_,Y_,A_,B_) (smoothstep(w.x,-w.x,abs(t.x-(X_))-(A_))*smoothstep(w.y,-w.y,abs(t.y-(Y_))-(B_)))
  float n=step(.35,g.x); vec3 E=mix(D,D*(.55+.9*step(length((t-vec2((k.x-.5)*.3,-.08+(k.y-.5)*.2))*vec2(c.x/c.y,1.)),.12+.08*k.z)),.8); C=mix(C,E,BX(0.,-.09,.40+.1*step(.5,k.z),.27)*n); C=mix(C,I,BX((h.z-.5)*.08,.33,.36,.035+.03*g.z)*.9); C=mix(C,I,BX(-.10,.24,.24,.012)*.7); C=mix(C,I,BX(0.,-.42,.20,.012)*.6*n); gB=mix(gB*vec3(.62,.60,.62),C,clamp(1.5-max(w.x,w.y)*2.2,0.,1.))*mix(.25,1.,smoothstep(0.,.02,min(.5-abs(t.x),.5-abs(t.y))+.004)); }
}
`;

export const HEAD = /* glsl */`
#ifdef GLASS
uniform float uVoN; uniform vec4 uVoA[16], uVoB[16];
#endif
uniform highp sampler2D uTab; uniform highp sampler2DArray uDet; uniform sampler2D uGrime, uTop, uGnd, uLM, uRoad; uniform vec4 uTopBox; uniform float uWet, uRain, uSnow, uLamp, uNite, uTime, uLMon, uRoom, uHard; uniform vec3 uGrass; uniform vec4 uHaze, uFloor;
float lawnTex(vec3 wp,vec3 n){ vec2 pq=n.z<.5?vec2(dot(wp.xy,normalize(vec2(-n.y,n.x)+1e-5)),wp.z*.55):wp.xy, q1=pq/1.7, q2=mat2(.8,.6,-.6,.8)*pq/2.3; return mix(texture(uDet,vec3(q1,5.)).r/max(textureLod(uDet,vec3(q1,5.),5.).r,.05),texture(uDet,vec3(q2,5.)).r/max(textureLod(uDet,vec3(q2,5.),5.).r,.05),smoothstep(.35,.65,texture2D(uGrime,wp.xy/5.3).g)); }      // 芝の葉の濃淡
uniform sampler2D uDyn; uniform mat4 uDynM; uniform float uDynOn;
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
vec3 h32(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec2 topUV(vec2 p){ return (p-uTopBox.xy)/uTopBox.zw; }
// 真上から見た面の高さと比べ、空が見えるか（雨・雪が当たるか）を返す
float openSky(vec3 p){ vec2 t=topUV(p.xy); if(t.x<0.||t.y<0.||t.x>1.||t.y>1.) return 1.; vec2 e=vec2(.42)/uTopBox.zw; float h=min(texture2D(uTop,t).r,min(min(texture2D(uTop,t+vec2(e.x,0.)).r,texture2D(uTop,t-vec2(e.x,0.)).r),min(texture2D(uTop,t+vec2(0.,e.y)).r,texture2D(uTop,t-vec2(0.,e.y)).r))); return smoothstep(.65,.15,h-p.z); }
// 雪の日の道（tools/web_snow.py の地図）: x 路面が出ている割合, y 雪の汚れ, z 踏み固められた割合
uniform float uSea;      // 1 秋、2 春（uRoad は、雪の日は車の跡、春と秋は積もった花びら・落ち葉の地図。同時には使わない）
// 1 枚ずつの葉。s はます目の大きさ（m）、cov は覆う割合。返り値 x 覆い, y 色の乱数, z 明るさ
vec3 leafBits(vec2 p,float s,float cov,float el){ vec3 o=vec3(0.); float px=max(length(dFdx(p)),length(dFdy(p)))/s, fr=clamp(px*2.2-.35,0.,1.);
 if(fr<1.) for(int k=0;k<2;k++){ vec2 q=(k==0?p:mat2(.8,.6,-.6,.8)*p+.37*s)/s, i=floor(q); vec3 h=h32(i+float(k)*37.), g=h32(i*1.7+float(k)*11.+5.); if(g.x>cov*1.9) continue; float a=h.z*6.2832, c=cos(a), n=sin(a); vec2 d=q-i-(.32+.36*h.xy); d=mat2(c,-n,n,c)*d*vec2(1.,el); d.y+=d.x*d.x*(g.y-.5)*1.6; float z=.24+.12*g.z, l=length(d)/z, w=px/z; float m=smoothstep(1.+w*.5,1.-w*.5,l*(1.+.10*sin(5.*atan(d.y,d.x)+h.z*9.))); if(m>o.x) o=vec3(m,g.y,.72+.40*g.z-.22*smoothstep(.12,.0,abs(d.y)/z)); }
 return mix(o,vec3(cov*.42,.5,.92),fr); }
vec3 roadSn(vec3 p){ vec2 u=topUV(p.xy); if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return vec3(0.); vec2 k=texelFetch(uRoad,ivec2(u*vec2(textureSize(uRoad,0))),0).ba*255.; if(k.x<1.||abs(p.z-k.y*.25+20.)>.5) return vec3(0.);
 vec2 d=textureLod(uRoad,u,0.).rg*8.5; vec3 a=clamp((texture2D(uGrime,p.xy/2.3).rgb-vec3(0.498,0.086,0.506))*vec3(5.73,3.21,2.10),-1.,1.), b=clamp((texture2D(uGrime,p.xy/27.+.37).rgb-vec3(0.498,0.086,0.506))*vec3(5.73,3.21,2.10),-1.,1.); float f=a.g*.6+a.b*.4, wb=b.r*.35, hw=max(d.y,.3);
 // 人の道: まん中を 1 本、広い所は何本か
 if(k.x<127.5){ float t=abs(hw>2.6?mod(d.x+wb*2.,3.4)-1.7:hw-d.x+wb*.5), pk=smoothstep(.70,.30,t+f*.14)*(hw>2.6?smoothstep(-.5,.2,b.g):1.); return vec3(pk*smoothstep(-.1,.7,f+b.g*.8)*.8,pk*.5,pk); }
 // 車の道: 車線ごとに 2 本の轍。その間は踏まれて灰色になった雪、路肩は白いまま
 bool lot=k.x<200.&&hw>1.7; float n=max(1.,floor(hw/3.3+.5)), lw=hw/n, t=hw<2.7?abs(hw-d.x+wb*.4):abs(mod(d.x+wb*.4,lw)-lw*.5); if(lot) t=abs(d.x-min(5.6,hw*.72)+wb*1.5);
 float w=.24+.05*b.g, e=abs(t-.74)+f*.045, tr=smoothstep(w+.12,w-.06,e), in_=smoothstep(1.30,.95,t+f*.10); if(lot){ float g=smoothstep(-.75,-.1,b.g); return vec3(tr*(.62+.38*f)*g,max(in_*.55*g,smoothstep(.1,.8,b.b)*.30),in_*g); }
 float ch=k.x<235.?1.:0., pt=smoothstep(.15,.75,f*.55+b.b*.55+ch*.35)*in_; return vec3(clamp(max(tr*(1.08+.16*f),pt*.9),0.,1.),max(in_*(.80+.15*f),smoothstep(1.75,1.2,t)*.35),in_); }
// 雨の輪
vec2 ripple(vec2 p, float t){ vec2 s=vec2(0.); for(int k=0;k<2;k++){ float c=k==0?.21:.13; vec2 q=p/c+vec2(.37,.11)*float(k), i=floor(q); vec3 r=h32(i+float(k)*17.); float a=fract(t*(k==0?1.55:2.3)+r.x); vec2 d=(fract(q)-.5-(r.yz-.5)*.4)*c; float l=length(d)+1e-5, w=l-a*c*.42; s+=d/l*cos(w*571.)*(1.-a)*smoothstep(.012,0.,abs(w))*.42; } return s; }
`;

// 飛ぶ塊: 頂点の番号 aP の行から、もとの位置 → 今の位置の行列を読む
const PM = 'attribute float aP; uniform highp sampler2D uPc; mat4 pieceM(){ int k=int(aP+.5); return mat4(texelFetch(uPc,ivec2(0,k),0),texelFetch(uPc,ivec2(1,k),0),texelFetch(uPc,ivec2(2,k),0),texelFetch(uPc,ivec2(3,k),0)); }';
const VERT = /* glsl */`
#ifdef PIECE
varying vec3 vRP, vRN; ${PM}
#endif

#ifdef ROOMV
${RMFIND + RMONE}
uniform float uLMon;
#endif
attribute vec2 aMat, aU, aL; uniform vec3 uUV; varying vec3 vWP, vWN; varying vec2 vU, vL; flat varying float vMat; flat varying float vRole; varying float vIns;
`;

export function uber(o = {}) {
  const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: o.side ?? T.FrontSide, transparent: !!o.clear }); const L = { uUV: { value: o.uv || new T.Vector3(0, 0, 1) }, uLM: { value: o.lm || null }, uLMon: { value: o.lm ? 1 : 0 }, uFloor: { value: o.floor || new T.Vector4(0, 3.6, 3.6, 6) } };
  m.defines = { ...(m.defines || {}) }; if (o.glass) m.defines.GLASS = 1; if (o.water) m.defines.WATER = 1; if (o.clear) m.defines.CLEAR = 1; if (o.net) { m.defines.NET = 1; m.alphaToCoverage = !U.uHard.value; } if (o.piece) m.defines.PIECE = 1; if (o.piece || o.room) m.defines.ROOMV = 1; if (o.goods) m.defines.GOODS = 1;      /* 家具だけの塗り: 品物の絵を使い、芝の絵 3 枚は使わない（1 つの塗りで使える絵は 16 枚まで） */ if (o.pic) { m.defines.PIC = 1; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; } m.userData.L = L; m.userData.o = o;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, L);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <beginnormal_vertex>', '\n#ifdef PIECE\n mat4 pM=pieceM(); vec3 objectNormal=mat3(pM)*normal; vWN=objectNormal; vRN=normal;\n#else\n vec3 objectNormal=normal; { mat3 q=mat3(modelMatrix); vec3 sc=vec3(length(q[0]),length(q[1]),length(q[2]));\n#ifdef USE_INSTANCING\n mat3 im=mat3(instanceMatrix); vec3 si=vec3(length(im[0]),length(im[1]),length(im[2])); objectNormal=normal*si;\n vWN=normalize(im*(normal/max(si,1e-9)));\n#else\n objectNormal=normal*sc; vWN=normalize(q*(normal/max(sc,1e-9)));\n#endif\n }\n#endif\n')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vU=aU*uUV.z+uUV.xy; vL=aL; vMat=aMat.x; vRole=aMat.y; vIns=0.;\n{ vec4 w=vec4(position,1.);\n#ifdef USE_INSTANCING\n w=instanceMatrix*w; vIns=float(gl_InstanceID);\n#endif\n vWP=(modelMatrix*w).xyz; }\n#ifdef PIECE\n transformed=(pM*vec4(position,1.)).xyz; vWP=transformed; vRP=position;\n#endif\n#ifdef ROOMV\n vRm=vec2(-1.,0.); vRl=vec4(0.); vRt=0.; if(uRmN>0){ float o_; int j_=rmFind(vWP,uLMon,o_); vRm=vec2(float(j_),o_); float s_; vec3 G_; vRt=roomMix(vWP,vWN,s_,G_); vRl=vec4(G_,s_)*vRt; }\n#endif\n');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD + SHADOW + FIRE + LAWN + '\nfloat gOut=0., gIn=0., gFo=0.;\nfloat gV0;\n#ifdef GLASS\nuniform vec3 uAmbU;\n#endif\n' + ROOM + '\n#ifdef PIECE\nvarying vec3 vRP, vRN;\n#endif\nuniform sampler2D uPics; uniform float uPicE;/*カモ*/ uniform sampler2D uDkW; uniform vec4 uDkBox; uniform float uDkOn;/*カモここまで*/ float gA=1.; varying vec3 vWP, vWN; varying vec2 vU, vL; flat varying float vMat; flat varying float vRole; varying float vIns; vec3 gB; float gR, gM, gOpen, gVis, gWet, gPd, gSn, gGr; uniform vec3 uSunD, uSunC; uniform sampler2D uRefl; uniform mat4 uReflM; uniform float uReflOn, uReflZ, uPoolZ, uWind; vec3 gE, gN, gL;\n' + PATS)
      .replace('#include <map_fragment>', SURF)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;')
      .replace('#include <aomap_fragment>', AO)
      .replace('#include <opaque_fragment>', '#ifdef PIC\n diffuseColor.a=gA;\n#endif\n#ifdef CLEAR\n diffuseColor.a=mix(max(.10,gA),1.,pow(1.-abs(dot(normal,normalize(vViewPosition))),4.));\n#endif\n#include <opaque_fragment>')
      .replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', HAZE + '\n#include <tonemapping_fragment>');      // かすみは現像の前に足す（後に足すと、木より棟のほうがかすまない）
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;)/, '$1\n directLight.color*=farOnly(vWP+normalize(vWN)*.4)*smokeSh(vWP);'));
  };
  m.customProgramCacheKey = () => 'uber' + JSON.stringify(m.defines); return m;
}

export const HAZE = /* glsl */`{ float d=length(vViewPosition), T_=exp(-d*uHaze.w); gl_FragColor.rgb=mix(uHaze.rgb,gl_FragColor.rgb,T_); }`;

const AO = /* glsl */`
{ // 空からの光は、焼いた「空の見える量」で弱める。灯りは夜だけ足す
  vec3 gRm=vec3(0.);
#ifndef GLASS
  if(uRmN>0) roomLit(vWP,normalize(vWN)*(gl_FrontFacing?1.:-1.),uLMon,gVis,gL,gRm);      // 壊した棟の中。塗りの初めで呼ぶと、結果を最後まで持ち続けることになり、部屋が無くても全部の面が 1.8 倍遅くなる（2026-12-26 に実測）
#endif
  float v=min(gVis/gV0,1.2), w_=clamp(gVis,0.,1.); reflectedLight.indirectDiffuse*=v*mix(vec3(1.),uAmbW,gIn);      // gV0: さえぎる物が無いときに、その向きの面が受ける割合（縦の壁は約半分）。環境の絵の側で向きは計算ずみなので、割り戻してから掛ける
  reflectedLight.indirectDiffuse+=vec3(.16,.15,.12)*uSunC*max(uSunD.z,0.)*(w_*(1.-w_)*1.4)*diffuseColor.rgb*RECIPROCAL_PI;      // 日なたの地面や壁からの照り返し（ひさしの下、通り抜けの中）
  reflectedLight.indirectSpecular*=mix(min(1.,v*1.2),1.,gPd*.5); if(gIn>0.) reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,dot(reflectedLight.indirectSpecular,vec3(.2126,.7152,.0722))*vec3(1.04,1.,.93),gIn);      /* 部屋の中の面に映るのは、空の青ではなく、窓の光と部屋の色 */
  if(gGr>.5){ reflectedLight.indirectSpecular*=.12; reflectedLight.directSpecular*=.12; }
#ifdef GLASS
  { float c_=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),5.), F_=.11+.89*c_; reflectedLight.indirectSpecular*=F_/(.04+.96*c_); totalEmissiveRadiance*=1.-F_;
    // まわりの木立の映り込み: 環境の絵は空と地面だけなので、そのままだと境目が定規で引いたような水平線になる。高さの不ぞろいな木の帯で隠す
    vec3 Rg=reflect(normalize(vWP-cameraPosition),normalize((vec4(normal,0.)*viewMatrix).xyz)); float hw_=0.; { float lv_=1., rl_=max(length(Rg.xy),.05), s_=2.6; for(int i=0;i<5;i++){ vec2 t_=topUV(vWP.xy+Rg.xy/rl_*s_); float zt=(t_.x<0.||t_.y<0.||t_.x>1.||t_.y>1.)?-99.:textureLod(uTop,t_,0.).r, k_=lv_*smoothstep(0.,.7,zt-vWP.z-Rg.z/rl_*s_); hw_=max(hw_,k_*smoothstep(.2,1.2,zt-vWP.z)); lv_-=k_; s_*=1.75; } }      // 映る向きを屋根の高さの地図でたどり、向かいの建物に当たるか（中庭・通りの向かい・室内から見た窓）
    if(Rg.z>-.2&&Rg.z<.5){ float a_=atan(Rg.y,Rg.x)*.15915, n1=textureLod(uGrime,vec2(a_*3.,.31),3.).r, n2=textureLod(uGrime,vec2(a_*11.,.77),1.).b, n3=textureLod(uGrime,vec2(a_*20.,Rg.z*3.2),0.).b, e_=Rg.z+(n3-.5)*.05, h_=.05+.24*n1+.07*n2;
      reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,F_*.3183*mix(vec3(.028,.042,.015),vec3(.080,.112,.040),n3)*(uAmbU*.7+uSunC*max(uSunD.z,0.)*.4),smoothstep(h_+.015,h_-.015,e_)*smoothstep(-.11,-.05,e_+(n2-.5)*.05)); }
    reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,F_*.3183*vec3(.40,.39,.37)*(uAmbU*.42+uSunC*max(uSunD.z,0.)*.10),hw_); }
#endif
#ifdef WATER
  reflectedLight.indirectSpecular*=1.-step(.5,uReflOn)*step(uReflOn,1.5)*step(abs(vWP.z-uPoolZ),.3);
#elif !defined(GLASS) && !defined(NET) && !defined(CLEAR)
  if(uReflOn>1.5&&gWet>.02){ // ぬれた地面: 折り返した絵を、水たまりでははっきり、ぬれただけの所では縦ににじませて写す
    float mh=smoothstep(.60,.15,abs(vWP.z-uReflZ))*smoothstep(.97,.995,normalize(vWN).z); if(mh>.002){ vec3 V=normalize(cameraPosition-vWP), nr=normalize(mix(normalize(vWN),gN,mix(.16,.75,gPd))); float ds=length(vViewPosition), c0=clamp(dot(nr,V),0.,1.), F=.02+.98*pow(1.-c0,5.), rg=1.-gPd, sp=mix(.0012,.030,rg)*min(1.,14./ds+.35); vec4 q=uReflM*vec4(vWP,1.); vec2 u0=q.xy/q.w+nr.xy*vec2(.35,.8)*.7*min(1.,9./ds+.1); vec3 rf=vec3(0.); float j=(h32(gl_FragCoord.xy).x-.5)*.8, ws=0.; for(int k=-5;k<=5;k++){ float a=(float(k)+j)*.6, w=exp(-a*a*.16); rf+=min(texture2D(uRefl,clamp(u0+vec2(a*sp*.10,a*sp),.001,.999)).rgb,vec3(6.))*w; ws+=w; } rf/=ws; if(gGr<.5) reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,rf*F*mix(1.,.62,rg)*min(1.,gWet*1.1),mh); } }
#endif

  if(uFlN>0){ vec3 Ng=(vec4(normal,0.)*viewMatrix).xyz, R_=reflect(normalize(vWP-cameraPosition),Ng); reflectedLight.directDiffuse+=fireLit(vWP,normalize(mix(normalize(vWN)*(gl_FrontFacing?1.:-1.),Ng,.7)),.12)*diffuseColor.rgb*RECIPROCAL_PI; float c_=clamp(abs(dot(Ng,normalize(cameraPosition-vWP))),0.,1.);
#ifdef GLASS
    totalEmissiveRadiance+=fireSpec(vWP,R_,.01)*(.11+.89*pow(1.-c_,5.));
#else
    float w_=max(gWet,gM); if(w_>.05) reflectedLight.directSpecular+=fireSpec(vWP,R_,mix(roughnessFactor*.5,.03,gPd))*mix(.02+.98*pow(1.-c_,5.),.6,gM)*w_;
#endif
  }
  reflectedLight.indirectDiffuse+=gRm*diffuseColor.rgb; float gNl=dot(gL,vec3(.2126,.7152,.0722)); /* 夜は、灯りから離れた弱い光を強めに落として、明るい所と暗い所の差を付ける */ reflectedLight.indirectDiffuse+=gL*mix(1.,min(1.,1.08*gNl/(gNl+.014)),uNite)*(uLMon>.5?max(uLamp,.7*smoothstep(.18,.03,gVis))*mix(.6,.45,uNite):uLamp*mix(1.7,1.5,uNite))*diffuseColor.rgb; reflectedLight.indirectDiffuse+=uNite*(uLMon>.5?.0004:mix(.0016,.0005,smoothstep(.10,.55,gVis)))*vec3(.66,.82,1.)*(diffuseColor.rgb+(uLMon>.5?0.:.06)); }      // 屋外の地面は、外灯の足元の明るさが見えるように強める
`;

const SURF = /* glsl */`
{ int id=int(vMat+.5); vec4 a=texelFetch(uTab,ivec2(0,id),0), b=texelFetch(uTab,ivec2(1,id),0), c=texelFetch(uTab,ivec2(2,id),0), d=texelFetch(uTab,ivec2(3,id),0);
  gB=a.rgb; gR=abs(a.a); gFo=step(a.a,-1e-4); gM=b.x; gE=vec3(0.); gL=vec3(0.); vec3 N0=normalize(vWN); if(!gl_FrontFacing) N0=-N0; gN=N0;
#ifdef PIECE
  vec3 Np=normalize(vRN)*(gl_FrontFacing?1.:-1.), wp=vRP;
#else
  vec3 Np=N0, wp=vWP;
#endif
  gV0=.5+.5*N0.z+.18*(.5-.5*N0.z); float kind=floor(d.w); gOut=max(step(8.5,kind)*step(kind,11.5),step(abs(kind-4.)+abs(b.y-5.),.5)); float form=fract(d.w)>.3?1.:0.; float dist=length(vViewPosition);
  // 光の地図: 棟は自分の地図、地面と置いた物は真上からの地図
  vec4 lm;
#ifndef PIECE
  if(uLMon>.5) { lm=texture2D(uLM,vL); lm.rgb*=lm.rgb; } else
#endif
  { vec2 t=topUV(vWP.xy+N0.xy*.35); lm=(t.x<0.||t.y<0.||t.x>1.||t.y>1.)?vec4(0.,0.,0.,1.):texture2D(uGnd,t); lm.a=mix(.27+.73*lm.a,1.-(1.-lm.a)*(1.-lm.a)*.62,uWin*.75); if(N0.z<.5) lm.a*=gV0; if(uLamp>.5){ float o=openSky(vWP); if(o<.9){ vec2 q=vec2(1.3)/uTopBox.zw; float z=vWP.z+.3; o=max(o,1.-smoothstep(0.,.6,min(min(texture2D(uTop,t+vec2(q.x,0.)).r,texture2D(uTop,t-vec2(q.x,0.)).r),min(texture2D(uTop,t+vec2(0.,q.y)).r,texture2D(uTop,t-vec2(0.,q.y)).r))-z)); } lm.rgb=max(lm.rgb,vec3(.042*(1.-o))); } }      // 鳥居の横木や標識のような細い覆いの下は、灯りのある軒下とみなさない
  gVis=uLMon>.5?sqrt(lm.a*lm.a+.0036):lm.a;      // 棟の中の奥まった部屋も、窓や廊下から回ってくる光で、開けた空の 6 % までは明るい（照明を作っていない部屋を真っ黒にしない。足すのでなく下限をなめらかに付けるので、境目が見えない）
  gL=lm.rgb*lm.rgb*6.*vec3(1.131,.984,.769);      // 夜の灯りの地図は明るさだけ。色はここで付ける（外灯と室内の灯りの中ほどの、少し黄色い白）
#ifdef CLEAR
  gA=b.w;
#endif
#ifdef PIC
  { vec4 t=texture2D(uPics,vU); if(t.a<.03) discard; gA=t.a; gB*=t.rgb; if(form>.5) gE+=t.rgb*mix(d.x,d.y,uLamp)*uPicE; }
#endif
  // 目地
  vec2 uv=vU; vec2 fw=fwidth(uv)+1e-5; float var=0.;
  if(kind==8.){ vec2 q=wp.xy-vec2(14.1,-7.1); float r=length(q), j=floor(r/c.y); uv=vec2(atan(q.y,q.x)*(j+.5)*c.y+h11(j)*c.x,r); fw=vec2(length(fwidth(wp.xy)))+1e-5; kind=0.; }
  float eD=9.; vec2 kc=vec2(0.), kq=vec2(0.); vec3 kr=vec3(.37,.61,.13); if(kind==9.||(kind>12.5&&form>.5)){ uv=uv.yx; fw=fw.yx; }      // 室内の木目は、.5 が付いていれば向きを入れかえる
  if(c.x>0.){ vec2 cell=c.xy, p=uv/cell; p.x+=kind>12.5?(kind<13.5?h11(floor(p.y)*7.31+a.r*91.):0.):c.w*mod(floor(p.y),2.); vec2 i=floor(p), q=(fract(p)-.5)*cell, e=cell*.5-abs(q), jw=c.z/cell, W_=max(fw/cell,1e-4), pa=p+jw*.5+W_*.5, pb=p+jw*.5-W_*.5, k=1.-clamp((floor(pa)+min(fract(pa)/jw,1.)-floor(pb)-min(fract(pb)/jw,1.))*jw/W_,0.,1.); float far=clamp(max(fw.x/cell.x,fw.y/cell.y)*2.2-.35,0.,1.), f=k.x*k.y; eD=min(e.x,e.y); vec3 r=h32(i); kc=i; kq=q; kr=r; var=(r.x-.5)*2.*d.y*(1.-far); if(d.y>.15) var-=step(.93,r.z+texture2D(uGrime,wp.xy/6.1).b*.12)*.42*(1.-far);
    gB*=mix(d.x,1.,f)*(1.+var); float ed=(1.-smoothstep(c.z*.5,c.z*.5+min(cell.x,cell.y)*.10,min(e.x,e.y)))*(1.-far)*clamp(.004/max(fw.x,fw.y),0.,1.); gB*=1.-ed*.12;
    if(form>.5&&kind<12.){ vec2 t=(fract(uv/vec2(.6,.45))-.5)*vec2(.6,.45); float l=length(t+(r.xy-.5)*.01), w=max(fw.x,fw.y); gB*=1.-.72*(1.-smoothstep(.012-w*.5,.015+w,l))*clamp(1.6-w/.012,0.,1.); }
    vec2 g=sign(q)*(1.-smoothstep(c.z*.5,c.z*.5+.006,e))*(1.-far)*.35*step(d.x,.6)*clamp(.006/max(fw.x,fw.y),0.,1.); if(dist<30.){ vec3 dx=dFdx(vWP), dy=dFdy(vWP); vec2 ux=dFdx(uv), uy=dFdy(uv); float dt=ux.x*uy.y-ux.y*uy.x; if(abs(dt)>1e-12){ vec3 tu=(dx*uy.y-dy*ux.y)/dt, tv=(dy*ux.x-dx*uy.x)/dt; gN=normalize(gN+(normalize(tu)*g.x+normalize(tv)*g.y)*.6); } } }
  // 細かい模様と、大きなむら
  if(b.y>.5){ vec3 t=texture(uDet,vec3(uv/b.z,b.y)).rgb; float l=t.r*2.; vec3 t2=texture(uDet,vec3(uv/(b.z*5.3)+.37,b.y)).rgb; l=mix(l,l*t2.r*2.,.35); gB*=mix(1.,l,b.w); vec2 n=(t.gb*2.-1.)*b.w*1.1*smoothstep(40.,4.,dist); vec3 dx=dFdx(vWP), dy=dFdy(vWP); vec2 ux=dFdx(uv), uy=dFdy(uv); float dt=ux.x*uy.y-ux.y*uy.x; if(abs(dt)>1e-12&&dist<40.){ vec3 tu=normalize((dx*uy.y-dy*ux.y)/dt), tv=normalize((dy*ux.x-dx*uy.x)/dt); gN=normalize(gN+tu*n.x+tv*n.y); } }
  vec3 g1=texture2D(uGrime,Np.z>.6?wp.xy/9.:vec2(uv.x/4.3,uv.y/9.)).rgb, g2=texture2D(uGrime,Np.z>.6?wp.xy/31.:uv/17.).rgb; float por=d.z;
  gB*=mix(1.,(.90+.20*g1.b)*(.92+.16*g2.b),por*(kind==4.?.6:1.)*.8);
  // 空き地: 土の出た所・わだち・雑草（tools/web_lots.py の地図）。雑草の葉は green.js が生やす
  // 本の背: 箱 1 つに 2〜4 cm 幅の本を並べる。色は箱の色を中心に散らし、題の帯・下の札・すき間の暗さを付ける
  if(kind>12.5) roomPat(kind,uv,fw,c,kc,kq,c.x>0.?kr:h32(vec2(vIns*1.3+1.,float(id))),dist);
  else if(kind>11.5){ if(abs(Np.z)>.5) gB=vec3(.62,.58,.49)*(.8+.2*h11(floor(vU.x*160.))); else { float s=floor(wp.z*2.7)*3.+floor(a.r*61.), x=(vU.x+.0075*sin(vU.x*83.+s*5.))/.029, i=floor(x), f=x-i, fr=clamp(fwidth(x)*1.7-.45,0.,1.); vec3 r=h32(vec2(i+s*17.,s+3.)), t=h32(vec2(s*7.+i,i*3.+11.));
    vec3 C=mix(gB,r.z>.45?vec3(.56,.53,.46)*(.55+.6*r.y):.10+.13*cos(6.2832*(r.y+vec3(0.,.36,.62))),step(.42,r.x)); float v=vU.y, bd=step(.115+.05*t.x,v)*step(v,.145+.07*t.x+.03*t.y); C=mix(C,mix(vec3(.60,.56,.46),vec3(.035),step(.2,dot(C,vec3(.33)))),bd*step(.35,t.z)*.7); C=mix(C,vec3(.70,.70,.67),step(.014,v)*step(v,.042)*step(.12,t.y)*step(.1,f)*step(f,.9)*.9);
    C*=mix(.16,1.,smoothstep(0.,.10,min(f,1.-f)))*mix(1.,.62,smoothstep(.0,.9,abs(f-.5)*1.1)); gB=mix(C,mix(gB,vec3(.26,.24,.21),.45)*.86,fr); } }
  else if(kind>10.5){ float so,tl; vec3 L_=lawnCol(wp.xy,so,tl); vec2 t=(wp.xy-uTopBox.xy)/uTopBox.zw; float gk=texture2D(uGrs,t).r, tn=texture2D(uTurf,t).g*2.-1., n3=.5*(texture2D(uGrime,wp.xy/3.1).b+texture2D(uGrime,mat2(.8,.6,-.6,.8)*wp.xy/4.7+.4).b), n5=texture2D(uGrime,mat2(.6,-.8,.8,.6)*wp.xy/11.3+.7).b, n4=mix(texture2D(uGrime,mat2(.96,.28,-.28,.96)*wp.xy/.83).b,texture2D(uGrime,mat2(.6,.8,-.8,.6)*wp.xy/1.27+.2).b,smoothstep(.35,.65,n5)), nr=smoothstep(26.,5.,dist);
    { gB=mix(a.rgb,gB,mix(.25,.75,nr)); } gB*=.80*(1.+tn*.75)*(.70+.60*n5)*(.84+.32*n3)*mix(1.,.60+.80*n4,nr*.6); gB=mix(gB,vec3(.150,.116,.078)*(.72+.56*n3),smoothstep(.22,.72,so+(g1.b-.5)*.40+(n3-.5)*.25)*.72); float m_=smoothstep(.26,.62,gk+(n3-.5)*.42+(n4-.5)*.18*nr); gB=mix(gB,L_*mix(.72,1.,smoothstep(5.,24.,dist)),m_*.82); gR=mix(gR,.96,m_); }
  else if(kind>8.5){ float so,tl; vec3 L_=lawnCol(wp.xy,so,tl); float r=abs(vU.y), n3=texture2D(uGrime,wp.xy/1.9).b;
    if(kind<9.5){ float am=.04+(g1.b-.5)*.10+(g2.b-.5)*.10+.36*smoothstep(.50,.86,r+(g1.b-.5)*.55), fr=clamp(max(fw.x/.93,fw.y/.30)*2.2-.35,0.,1.); float m_=mix(smoothstep(-.012,.02,am+(n3-.5)*.17-eD),clamp(am*5.,0.,1.)*.75,fr); gB=mix(gB,L_*mix(.72,1.,smoothstep(5.,24.,dist))*mix(1.,lawnTex(wp,N0),.55*smoothstep(60.,6.,dist)),m_); gR=mix(gR,.95,m_); gN=normalize(mix(gN,N0,m_*.7)); }
    else gB=mix(L_,vec3(.153,.174,.110)*(.80+.40*n3),smoothstep(.64,.28,r+(g1.b-.5)*.45+(n3-.5)*.30)); }
  gGr=kind==4.||kind==10.?1.:0.;
  if(kind==4.){ if(b.y<5.5&&c.x==0.){ float so,tl; vec3 L_=lawnCol(wp.xy,so,tl)*mix(.72,1.,smoothstep(5.,24.,dist)); gB=L_*mix(1.,lawnTex(wp,N0),.55*smoothstep(60.,6.,dist)); } else { float br=.42*smoothstep(.42,.66,g1.b*.55+g2.b*.50); br=mix(br,.70+.30*br,uWin); gB=mix(gB,vec3(.369,.300,.169)*dot(gB,vec3(1.597,5.373,.542)),br); /* 枯れた色へ。明るさだけを残す（掛け算で赤と青を足すと、緑でない面が冬にピンクになる） */ } }
#ifdef NET
  { vec2 q=abs(fract(uv/.05)-.5); float w=max(fw.x,fw.y)/.05; float f=1.-smoothstep(.42-w,.42+w,max(q.x,q.y)); if(uHard>.5){ if(w<.5?f>.5:h32(gl_FragCoord.xy).x>.18) discard; } else { diffuseColor.a=mix(1.-f,.19,smoothstep(.25,.6,w)); if(diffuseColor.a<.04) discard; } }
#endif
  gOpen=(uWet>0.||uSnow>0.)?openSky(vWP+vec3((g1.rg-.5)*.55+(g2.rg-.5)*.45,0.)):0.; gWet=0.; gPd=0.; gSn=0.;
#ifdef GLASS
  { // 窓: 反射する板の奥に、灯り・天井・壁・机のある部屋を計算で描く
    vec3 n=N0; vec3 t=normalize(cross(vec3(0.,0.,1.),n)+vec3(1e-5,0.,0.)); vec3 v=normalize(wp-cameraPosition); vec3 r=vec3(dot(v,t),v.z,-dot(v,n)); r.z=max(r.z,.05); vec2 s=vec2(dot(wp,t),wp.z-uFloor.x); vec2 sz=uFloor.zy; float D=uFloor.w, vo=0.; for(int i=0;i<16;i++){ if(float(i)>=uVoN) break; vec4 A=uVoA[i], B=uVoB[i]; vec3 p_=wp-n*1.2; vec2 d_=p_.xy-A.xy; if(p_.z>B.z&&p_.z<B.w&&abs(d_.x*A.z+d_.y*A.w)<B.x&&abs(-d_.x*A.w+d_.y*A.z)<B.y){ vo=1.; s.y=wp.z-B.z; sz=vec2(40.,B.w-B.z); D=2.*min(B.x,B.y)-1.; break; } } /* 吹き抜け: 階で区切らず、机も置かない */ vec2 id2=floor(s/sz); vec2 q=fract(s/sz)*sz; vec3 rn=h33(vec3(id2,floor(dot(wp,n)*.3))); vec3 iv=1./r; float tx=((r.x>0.?sz.x:0.)-q.x)*iv.x, ty=((r.y>0.?sz.y:0.)-q.y)*iv.y, tz=D*iv.z; float tm=min(tx,min(ty,tz)); vec3 h=vec3(q,0.)+r*tm; float lit=max(vo,step(rn.x,.30+.33*uRoom*step(.5,uLamp))); vec3 wall=mix(vec3(.55,.54,.50),vec3(.42,.38,.33),rn.y); vec3 col; float gl=0.;
    if(tm==ty){ if(r.y>0.){ col=vec3(.62); vec2 l=abs(vec2(mod(h.x,1.8)-.9,mod(h.z,2.4)-1.2)); gl=step(l.x,.16)*step(l.y,.62); } else { col=vec3(.17,.16,.15); vec2 l=abs(vec2(mod(h.x,1.6)-.8,mod(h.z,1.5)-.75)); } } else if(tm==tz){ col=wall; col*=mix(1.,.45,step(abs(h.x-sz.x*.5),.9)*step(h.y,2.1)); col*=1.-.35*step(1.,h.y)*step(h.y,2.2)*step(.5,rn.z)*step(1.2,abs(h.x-sz.x*.5)); } else col=wall*.86;
    // 机と椅子の高さの帯
    { float td=(.74-q.y)*iv.y; if(vo<.5&&r.y<0.&&td>0.&&td<tm){ vec3 k=vec3(q,0.)+r*td; vec2 l=abs(vec2(mod(k.x+.3,2.1)-1.05,mod(k.z,1.7)-1.)); if(l.x<.78&&l.y<.24&&k.z>.6){ col=vec3(.50,.44,.36); tm=td; } } }
    float dayl=exp(-(tm*r.z)*.42)*.55*gVis; float il=lit*mix(.35,.050*(.55+.9*rn.y),uLamp); vec3 warm=mix(vec3(1.,.93,.82),vec3(.88,.96,1.),step(.4,rn.z)); 
    // ブラインド
    float bl=step(.62,rn.z)*step(sz.y*(.25+.6*rn.y),q.y)*(1.-vo); vec3 blc=vec3(.62,.62,.58)*(.8+.2*sin(q.y*250.)*smoothstep(12.,3.,dist)); vec3 amb=uHaze.rgb; vec3 inn=col*(amb*dayl*2.2+warm*il*mix(.55,1.0,uLamp)*.30)+gl*lit*warm*mix(1.1,.26,uLamp)*.55; inn=mix(inn,blc*(amb*.32*gVis+warm*il*.12),bl);
    gE+=inn*.88*(1.-b.w); gB=vec3(.012); gR=.03; gM=0.; gVis=mix(gVis,1.,.3)*(1.-.75*b.w); }      // b.w = ガラスの色の濃さ
#endif
  if(kind==3.&&form>.5) { gE+=vec3(.004,.06,1.)*uLamp*mix(.055,.018,uNite); gB*=1.-.97*uLamp; }      // 夜に青く光る切り文字（病院）
  else if(kind==3.){ gE+=vec3(1.,.90,.74)*(uLamp*4.+.06+(uLMon>.5?(1.-uLamp)*2.4*smoothstep(.18,.03,lm.a):uRmN>0&&all(greaterThan(vWP,uRmLo))&&all(lessThan(vWP,uRmHi))?(1.-uLamp)*3.4:0.)); gB=vec3(.8); }
  if(uWet>0.){ float up=smoothstep(.25,.8,N0.z); float side=(.12+.45*g1.r)*smoothstep(0.,.6,1.-abs(N0.z)); gWet=mix(side*.8,1.,up)*gOpen*uWet; float flat_=smoothstep(.985,.9985,N0.z); gPd=(kind==4.?0.:1.)*flat_*gOpen*smoothstep(.59-.22*uWet,.46-.22*uWet,g1.b*.6+g2.b*.4)*step(.2,uWet)*uWet; float dk=gWet*por; gB=mix(gB,gB*gB*1.15,.5*dk)*(1.-.28*dk); gR=mix(gR,.22,gWet*.75); gR=mix(gR,.02,gPd); gN=normalize(mix(gN,N0,max(gPd,gWet*.35))); gB*=1.-.45*gPd; if(uRain>0.&&dist<45.){ vec2 w=ripple(wp.xy,uTime)*gPd*uRain*smoothstep(45.,8.,dist); gN=normalize(gN+vec3(w,0.)); } }
  if(uSnow>0.){ float e=(g1.r-.5)*.5+(g2.r-.5)*.4; gSn=smoothstep(.46,.70,Np.z+e*.30)*gOpen*smoothstep(0.,.25,uSnow-(.5-g2.b)*.35); vec3 rs=N0.z>.8&&kind!=2.&&gSn>0.?roadSn(vWP):vec3(0.); gB*=1.-.42*rs.x; gR=mix(gR,.24,rs.x*.75); gSn*=1.-rs.x; gB=mix(gB,mix(vec3(.86,.885,.92),vec3(.30,.302,.30),clamp((rs.y+rs.x*.6)*(.80+.5*(g2.b-.4)),0.,.92)),gSn); gR=mix(gR,.62,gSn); gM*=1.-gSn; gE*=1.-gSn; vec2 k=(texture2D(uGrime,wp.xy/3.1).rg-texture2D(uGrime,wp.xy/3.1+.013).rg)*.30+(texture2D(uGrime,wp.xy/19.).rg-texture2D(uGrime,wp.xy/19.+.02).rg)*.45; gN=normalize(mix(gN,normalize(N0+vec3(k*(1.-.5*rs.z),0.)),gSn));
    if(dist<60.){ float hs=.05*(1.-rs.x)*(1.-.35*rs.z); vec3 q1=dFdx(wp), q2=dFdy(wp), c1=cross(q2,gN), c2=cross(gN,q1); float dt=dot(q1,c1); vec3 gd=sign(dt)*(dFdx(hs)*c1+dFdy(hs)*c2)/max(abs(dt),1e-7); float gl=length(gd); gN=normalize(gN-gd*min(1.,.7/max(gl,1e-4))*step(1e-5,max(rs.y,rs.x))*smoothstep(60.,30.,dist)); } }
#ifdef WATER
  { float t=uTime; vec2 p=wp.xy; vec3 m1=texture2D(uGrime,p/27.+t*.0021).rgb, m2=texture2D(uGrime,p/61.-t*.0013).rgb; float wn=(.25+1.1*smoothstep(.25,.8,m1.b*.5+m2.b*.5))*(.55+.45*uWind); vec2 w=vec2(0.); float px_=max(length(dFdx(p)),length(dFdy(p))); for(int k=0;k<5;k++){ float a=float(k)*1.9+.6, f=2.3*pow(1.72,float(k)); vec2 d=vec2(cos(a),sin(a)); w+=d*cos(dot(p,d)*f+t*sqrt(9.8*f)*.55+float(k)*2.1+(m1.r-.5)*9.)*.0105*pow(.80,float(k))*clamp(1.5-f*px_*.5,0.,1.); } w*=wn; w*=mix(1.,.35,smoothstep(20.,120.,dist)); if(uRain>0.) w+=ripple(p,t)*uRain*.8*smoothstep(55.,8.,dist);/*カモ*/ vec3 dk_=vec3(0.); if(uDkOn>0.){ vec2 u_=(p-uDkBox.xy)/uDkBox.zw, b_=smoothstep(vec2(0.),vec2(.02),u_)*smoothstep(vec2(0.),vec2(.02),1.-u_); dk_=texture2D(uDkW,u_).xyz*b_.x*b_.y*step(abs(wp.z-uPoolZ),.3); w+=dk_.xy*1.6; }/*カモここまで*/ gN=normalize(vec3(w,1.)); gB=mix(vec3(.0150,.0200,.0135),vec3(.0205,.0258,.0172),m2.b); gR=.04; gVis=max(gVis,.55);/*カモ*/ if(dk_.z>.002){ float n_=(texture2D(uGrime,p*.9+t*.02).r+texture2D(uGrime,p*2.7-t*.03).g-1.)*1.7+.5, z_=min(dk_.z,1.)*.95, k_=smoothstep(1.-z_,1.35-z_,n_); gB=mix(gB,vec3(.58,.62,.62),k_*.8); gR=mix(gR,.6,k_); }/*カモここまで*/
    if(uReflOn>.5&&uReflOn<1.5&&abs(wp.z-uPoolZ)<.3){ vec3 V=normalize(cameraPosition-wp); float c0=max(dot(gN,V),0.), F=.02+.98*pow(1.-c0,5.); vec4 q=uReflM*vec4(wp,1.); vec2 uvr=q.xy/q.w+gN.xy*vec2(1.,2.2)*.55*min(1.,12./dist+.25); vec3 rf=vec3(0.); for(int k=-2;k<=2;k++) rf+=texture2D(uRefl,clamp(uvr+vec2(0.,float(k)*.0035*wn),.001,.999)).rgb*.2; gE+=rf*F; } }
#endif
#ifndef GLASS
  if(uSea>.5&&uSnow<.5&&N0.z>.5){ vec2 t=topUV(wp.xy), v_=(wp.xy-vec2(-350.,-425.))/vec2(490.,700.); if(v_.x>0.&&v_.y>0.&&v_.x<1.&&v_.y<1.){ vec4 F=texture2D(uRoad,v_); if(F.g>.01){ vec2 p=wp.xy; bool sp=uSea>1.5; float n=texture2D(uGrime,p/2.7).b*.5+texture2D(uGrime,mat2(.8,.6,-.6,.8)*p/6.1).r*.5, c=F.r;
#ifdef WATER
    { vec2 e=vec2(.8,-.6)/uTopBox.zw; float sh=0.; for(int k=1;k<4;k++) sh=max(sh,smoothstep(.05,.2,texture2D(uTop,t+e*float(k)*.55).r-wp.z)*(1.15-.27*float(k))); vec2 q=mat2(.8,.6,-.6,.8)*p+uTime*vec2(.006,.002); float st=texture2D(uGrime,q*vec2(.05,.21)).b; c=max(F.r*.5,F.g)*(.05+.55*smoothstep(.50,.66,st)+1.1*sh); p+=uTime*vec2(.012,.004); if(!sp) c*=.5; }
#else
    float m=texture2D(uGrime,mat2(.96,.28,-.28,.96)*p/1.9).b, u=smoothstep(.40,.64,n*.7+m*.3); c*=(kind==4.||kind>8.5?(sp?.30:0.):1.)*(sp?mix(.05,.42,u*u):mix(.10,1.05,u*u))*smoothstep(.5,.85,N0.z);
#endif
    c=min(c,.92); if(c>.004){ vec3 L=sp?leafBits(p,.034,c,1.35):leafBits(p,.12,c,1.7); vec3 C=sp?mix(vec3(.70,.47,.53),vec3(.84,.72,.74),L.y):L.y<.34?mix(vec3(.17,.075,.026),vec3(.27,.13,.045),L.y*2.9):L.y<.72?mix(vec3(.34,.15,.030),vec3(.44,.25,.050),(L.y-.34)*2.6):mix(vec3(.36,.075,.020),vec3(.24,.17,.050),(L.y-.72)*3.5); gB=mix(gB,C*L.z,L.x*.95); gR=mix(gR,.8,L.x); } } } }
#endif
  { vec2 k=burnt(wp); if(k.y>0.) gB=mix(gB,vec3(.40,.37,.32)*(.8+.4*g1.b),k.y*(1.-gSn)*smoothstep(-.1,.7,N0.z)*.85); if(k.x>0.){ gB=mix(gB,vec3(.013,.012,.011),min(1.,k.x)*.95); gR=mix(gR,.93,k.x*.8); gM*=1.-k.x; gE*=1.-k.x; } }
  diffuseColor.rgb=gB; }
`;

// 飛ぶ塊の影（影の地図に描くときの材質）
export function pieceDepth() {
  const m = new T.MeshDepthMaterial({ side: T.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.uPc = U.uPc; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + PM).replace('#include <begin_vertex>', 'vec3 transformed=(pieceM()*vec4(position,1.)).xyz;'); }; m.customProgramCacheKey = () => 'pieceDepth'; return m;
}
