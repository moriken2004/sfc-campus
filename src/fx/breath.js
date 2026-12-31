// 放射熱線: 空の向こうから届く青白い熱線と、着弾点でふくらむ火球、画面全体の色の移り変わり
//   const b = new Breath(show);  b.run(狙い, X)  撃つ。毎コマ b.update(演出の dt)。b.clear() 消す
//   段取り: 青い光がたまる → 熱線が地面をなめて届く → 白い閃光 → 音の無い火球（青白 → 紫 → 橙 → 赤）→ 遅れて届く衝撃波と土けむりの壁 → 中心へ吸い込む風 → きのこ雲
import * as T from '../../lib/three.module.min.js';
import { U } from '../uber.js';
import { D, DEPTH, PREMUL } from './post.js';
import { rng } from './sound.js';

const V = v => ({ value: v }), cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const mad = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), sub = (a, b) => a.map((v, i) => v - b[i]), mul = (a, k) => a.map(v => v * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), unit = a => mul(a, 1 / (len(a) || 1)), UP = [0, 0, 1];

const BV = /* glsl */`uniform vec3 uC; uniform float uR, uFull; varying vec3 vW; void main(){ if(uFull>.5){ vW=(inverse(viewMatrix)*vec4(position.x/projectionMatrix[0][0]*5.,position.y/projectionMatrix[1][1]*5.,-5.,1.)).xyz; gl_Position=vec4(position.xy,0.,1.); return; } vec4 c=viewMatrix*vec4(uC,1.); float d=length(c.xyz), s=uR*2.6*d/sqrt(max(d*d-uR*uR*1.2,d*d*.12)); vec3 p=c.xyz+vec3(position.xy*s,0.); p.z=min(p.z,-.3);
 vW=(inverse(viewMatrix)*vec4(p,1.)).xyz; gl_Position=projectionMatrix*vec4(p,1.); gl_Position.z=0.; }`;
// 火球は、面ではなく立体の炎と煙。視線に沿って少しずつ進みながら、熱い所の光を足し、すすの影で弱めていく。
// 初めはなめらかな白い球 → 表面がわき立つ → 外側から冷えて黒いすすをかぶり、割れ目に火が残る → まん中が上り外が下りる渦になって、傘の形に巻く
const BF = /* glsl */`precision highp float; precision highp sampler3D; ${DEPTH} varying vec3 vW; uniform vec3 uC, uSunC, uSunD, uAmbU, uAmbD; uniform float uR, uHot, uBlue, uDis, uHalo, uT, uSd, uTor, uRoll, uAmp, uSh, uNs, uAge; uniform vec2 uJ; uniform sampler3D uNz;
vec3 ramp(float t){ vec3 c=vec3(1.,.085,.008)*1.0*smoothstep(.16,.50,t)+vec3(1.,.31,.035)*3.2*smoothstep(.42,.84,t)+vec3(1.,.62,.22)*7.*smoothstep(.78,1.25,t)+vec3(1.,.88,.70)*11.*smoothstep(1.2,1.9,t); return mix(c,vec3(.45,.74,1.)*dot(c,vec3(.4,.4,.2))*1.5,uBlue*smoothstep(.6,1.4,t)); }
// x = 濃さ、y = 表面からの深さ、z = むら
vec3 field(vec3 p,float fine){ float rh=length(p.xy); vec2 v=vec2(rh-.54,p.z-.06); float a=uRoll*exp(-dot(v,v)*1.5), s=sin(a), c=cos(a); vec2 w=mat2(c,-s,s,c)*v; vec3 q=vec3(p.xy/max(rh,.02)*(w.x+.54),w.y);
 float n=texture(uNz,q*.46+uSd+vec3(0.,0.,-uT*.010)).r, m=texture(uNz,q*1.27+vec3(.3,.7,uSd)+vec3(0.,0.,-uT*.03)).r, h=fine>.5?texture(uNz,q*3.6+vec3(.1,.5,.2)-vec3(0.,0.,uT*.07)).r:.5, f=n*.50+m*.33+h*.17;
 float ball=.80-length(p*vec3(1.,1.,p.z<0.?.92:1.)), cap=.43-length(vec2(max(rh-.42,0.),(p.z-.06)*1.12)), stem=(.19+.07*smoothstep(-.2,-1.0,p.z))-rh; stem=min(stem,.12-p.z); float d=mix(ball,max(cap,stem),uTor);
 float e=d+(f-.50)*uAmp*1.05-uTor*.42*smoothstep(-.52,-1.10,p.z);      // 柱の下のほうは、ほつれるように細って消える（その下は cloud() の煙がつなぐ）
 return vec3(smoothstep(0.,.075,e),e,f); }
// 生まれたての火球: 縁のはっきりした、琥珀色に透ける球。奥にぼやけた暗い帯、片側に寄って集まる白く光る丸い泡、細かな黒い点、すその黒い土ぼこり
float bub(vec3 q,float dn,float sf){ vec3 i=floor(q), f=q-i; float h=fract(sin(dot(i,vec3(12.99,78.23,37.72)))*43758.55), g=fract(h*57.31), u=fract(h*913.7); if(h>dn) return 0.; float r=mix(.10,.30,g*g), d=length(f-.5-(vec3(g,u,fract(g*7.7+u))-.5)*.36); return smoothstep(r,r*(1.-mix(.12,.75,u)*sf),d)*mix(.35,1.,u); }
vec3 skin(vec3 n,vec3 v,float mu){ vec3 m=n*.36+uSd; vec3 w=vec3(texture(uNz,m).r,texture(uNz,m+.37).r,texture(uNz,m+.71).r)-.4; float a=texture(uNz,vec3(n.xy*.30,n.z*.16)+w*.34+uSd+uT*.006).r, b=texture(uNz,vec3(n.xy*.62,n.z*.24)-w*.30+uSd*1.7).r, k=smoothstep(.22,.62,a*.62+b*.38);
 vec3 c=mix(vec3(.30,.085,.008),vec3(1.25,.50,.045),k)+vec3(1.3,.80,.12)*smoothstep(.55,.85,a)*.8; float sd=smoothstep(-.35,.85,dot(n,normalize(vec3(sin(uSd*9.),cos(uSd*9.),.55)))+(a-.4)*1.2), dn=.05+.62*sd*sd; c*=.75+.75*sd;
 vec3 q=n+v*.10; float g=bub(n*6.+uSd,dn*.8,1.)+bub(n*12.5+3.+uSd,dn*.9,.8)*.85+bub(n*25.+7.,dn*.75,.7)*.55, gb=bub(q*8.+11.,dn,1.6)*.45+bub(q*17.+5.,dn,1.6)*.30; c+=vec3(1.,.90,.62)*8.5*g*g+vec3(1.,.72,.20)*3.*gb;
 float s=bub(n*31.+17.,.16,.3), s2=bub(n*54.+2.,.10,.3); c*=1.-.62*max(s,s2)*(1.-min(g,1.)); c*=mix(1.35,.80,smoothstep(.0,.5,mu)); float fr=texture(uNz,vec3(n.xy*2.6,n.z*.7)).r; return mix(vec3(.018,.012,.008),c,smoothstep(.0,.05,n.z-.02-.17*smoothstep(.25,.75,fr))); }
void main(){ vec3 rd=normalize(vW-cameraPosition), oc=uC-cameraPosition; float tc=dot(oc,rd); vec3 pc=rd*tc-oc; float b=length(pc)/uR, dS=eyeZ(gl_FragCoord.xy)/max(-(viewMatrix*vec4(rd,0.)).z,.05), B=1.22, s=sqrt(max(B*B-b*b,0.))*uR;
 float t0=max(tc-s,.3), t1=min(tc+s,dS), T=1., sa=0.; vec3 c=vec3(0.), sn=c;
 if(b<B&&t1>t0){ float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uT*7.13), t=t0+(uJ.x+uJ.y*j)*.05*uR, st;
  float tn=tc-sqrt(max(.6400-b*b,0.))*uR; if(uSh>.001&&b<.81&&tn>.2){ vec3 n=(cameraPosition+rd*tn-uC)/(uR*.80); float tr=texture(uNz,n*.9+uSd).r*.6+texture(uNz,n*2.6).r*.4; sa=smoothstep(.80,.80-max(fwidth(b)*1.5,.004),b)*smoothstep(.3,-.3,tn-dS)*smoothstep(1.-uSh-.10,1.-uSh+.06,mix(tr*1.3,1.1,step(.999,uSh))); if(sa>.001) sn=skin(n,rd,dot(n,-rd)); }
  // 外では表面までの近さに合わせて大きく進み、面に当たったら細かく刻む（等間隔だと、面の位置がとびとびになって横じまが出る）
  if(sa<.995) for(int i=0;i<NS;i++){ if(float(i)>=uNs||t>t1) break; float left=(t1-t)/(uNs-float(i))*REST;      // 残りの回数で奥まで届くように、歩幅の下限を決める（足りないと、雲に穴が開いて空が見える）
   vec3 p=(cameraPosition+rd*t-uC)/uR, f=field(p,1.); float d=f.x*uDis; if(d<.01){ t+=max(uR*clamp(-f.y*.60,.014,.20),left); continue; }
   st=min(max(mix(.016,.075,smoothstep(.02,.40,f.y)+.35*(1.-T))*uR*(.8+.4*uJ.y*j),left),t1-t+.01*uR); t+=st; float sg=st/uR*mix(38.,12.,smoothstep(.06,.50,uHot));      // 熱いうちは、すすの皮が薄く、奥の火が透ける
  
   float te=uHot*(.34+1.25*smoothstep(.0,.42,f.y)+2.3*(.50-f.z)*uAmp), al=1.-exp(-d*sg), so=max(field(p+uSunD*.13,0.).y,0.)+.45*max(field(p+uSunD*.40,0.).y,0.); vec3 em=ramp(te);
   vec3 cl=mix(mix(vec3(.050,.044,.040),vec3(.074,.063,.055),smoothstep(.1,-.9,p.z)*.8+.2*uTor),vec3(.235,.205,.180)*mix(.72,1.12,smoothstep(.25,.62,f.z)),uAge*(.55+.45*smoothstep(-.5,.5,p.z))), li=cl/3.14159*(uSunC*exp(-so*9.)*1.1+mix(uAmbD,uAmbU,.5+.5*clamp(p.z+.2,-1.,1.))*mix(1.,.42+.58*max(smoothstep(.10,.85,length(p.xy)),smoothstep(-.10,.35,p.z)),uTor));      // 傘の裏は、柱に近いほど空の光が届かず暗い
  
   li*=mix(1.,mix(.38,1.30,smoothstep(.22,.62,f.z)),.35+.65*uTor);      // 粒の谷は暗く
   li+=cl*vec3(1.,.32,.06)*uHot*1.6*smoothstep(-.35,.30,f.y);      // 奥の火が、すすを内から照らす
   c+=T*al*(em+li); T*=1.-al; if(T<.02) break; } }
 c=mix(c,sn,sa); T*=1.-sa;
 float a=1.-T, h=exp(-max(b-.80,0.)*2.7)*T*smoothstep(2.6,1.2,b)*smoothstep(-uR*.5,uR*.7,dS-tc+uR*.5)*uHalo; c+=mix(vec3(1.,.22,.05),vec3(.20,.50,1.),uBlue)*h;
 if(a+h<.003) discard; gl_FragColor=vec4(c/uExp,a); }`;
// もくもくしたむらの立体の絵（端がつながる）。丸い粒の寄り集まりを 3 段重ねる。画面を止めないように、少しずつ作る
const puffy = async (N, tex) => { const r = rng(4711), L = [[4, .58], [8, .28], [16, .14]].map(([g, w]) => ({ g, w, P: Float32Array.from({ length: g ** 3 * 3 }, () => r()) })), D_ = tex.image.data; let t0 = performance.now();
  for (let z = 0; z < N; z++) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (const { g, w, P } of L) { const X = x / N * g, Y = y / N * g, Z = z / N * g, a = X | 0, b = Y | 0, c = Z | 0; let m = 9;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = (((c + k + g) % g * g + (b + j + g) % g) * g + (a + i + g) % g) * 3, dx = a + i + P[o] - X, dy = b + j + P[o + 1] - Y, dz = c + k + P[o + 2] - Z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; }
    v += w * Math.max(0, 1 - Math.sqrt(m) * 1.02); } D_[(z * N + y) * N + x] = Math.min(255, Math.max(0, (v - .12) / .72 * 255)); } if (performance.now() - t0 > 7) { await new Promise(q => setTimeout(q)); t0 = performance.now(); } } tex.needsUpdate = true; };

// 画面の色の台本: [秒, 掛ける色, 効き, 空気の光]。0 = 撃った時、着弾してからは HIT
const PRE = [[0, [1, 1, 1], 0, [0, 0, 0]], [.9, [.34, .50, .82], .8, [0, .01, .03]], [1.45, [.24, .40, .78], 1, [.01, .035, .10]], [1.62, [.30, .52, 1.0], 1, [.05, .20, .52]], [9, [.30, .52, 1.0], 1, [.05, .20, .52]]];
const HIT = [[0, [.62, .74, 1.1], 1, [2.6, 3.2, 4.2]], [.16, [.70, .60, 1.0], 1, [1.3, 1.1, 1.8]], [.40, [.80, .50, .50], 1, [.42, .20, .16]], [.75, [.62, .33, .13], 1, [.16, .062, .012]], [1.55, [.46, .22, .085], 1, [.13, .038, .006]], [2.0, [.78, .30, .11], 1, [.36, .075, .014]], [3.2, [.44, .11, .055], 1, [.20, .024, .007]],
  [5.2, [.36, .18, .17], 1, [.080, .026, .034]], [8.2, [.50, .38, .36], .95, [.036, .020, .032]], [14, [.60, .52, .46], .92, [.012, .008, .006]], [21, [.62, .57, .53], .85, [.004, .004, .004]], [30, [.34, .345, .36], 1, [.012, .012, .013]], [76, [.38, .385, .40], .97, [.012, .012, .013]], [105, [1, 1, 1], 0, [0, 0, 0]]];
const at = (K, t) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] <= t) i++; const a = K[i], b = K[i + 1], u = sm(0, 1, (t - a[0]) / (b[0] - a[0])), m = (x, y) => x + (y - x) * u; return [a[1].map((v, j) => m(v, b[1][j])), m(a[2], b[2]), a[3].map((v, j) => m(v, b[3][j]))]; };

export class Breath {
  constructor(show) {
    this.s = show; const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const N = show.low ? 40 : 64, nz = this.nz = new T.Data3DTexture(new Uint8Array(N ** 3).fill(128), N, N, N); nz.format = T.RedFormat; nz.minFilter = nz.magFilter = T.LinearFilter; nz.wrapS = nz.wrapT = nz.wrapR = T.RepeatWrapping; nz.unpackAlignment = 1; nz.needsUpdate = true; this.made = puffy(N, nz);
    const u = this.u = { ...D, uSunC: U.uSunC, uSunD: U.uSunD, uAmbU: U.uAmbU, uAmbD: U.uAmbD, uNz: V(nz), uTor: V(0), uRoll: V(0), uAmp: V(1), uSh: V(0), uNs: V(18), uJ: V(show.low ? new T.Vector2(.22, .56) : new T.Vector2(0, 1)), uFull: V(0), uC: V(new T.Vector3()), uR: V(1), uHot: V(0), uBlue: V(0), uDis: V(0), uHalo: V(0), uT: V(0), uSd: V(0), uAge: V(0) };
    const m = this.m = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: BV, fragmentShader: BF, uniforms: u, defines: { NS: show.low ? 30 : 44, REST: show.low ? '.70' : '.40' }, side: T.DoubleSide, ...PREMUL })); m.name = 'fx_ball'; m.frustumCulled = false; m.visible = false; m.renderOrder = 2; show.post.fx.add(m); this.G = null;
  }
  clear() { this.m.visible = false; this.G = this.B = null; this.s.post.grade.w = this.s.post.heatK.x = 0; this.Ht = null; this.Rn?.(); }
  // どこから撃つか: 狙いの横の空。途中に建物が無く、見ている人のすぐそばを通らない向きを選ぶ
  from(p, n, e, r) {
    const S = this.s, f = sub(e, p), a0 = Math.atan2(f[1], f[0]), sd = r() < .5 ? 1 : -1, look = S.cam.getWorldDirection(new T.Vector3()).toArray(); let best = null, bs = -1e9;
    for (const el of [.16, .26, .40, .62, .95]) for (const q of [1.45, 1.85, 1.1, 2.3]) for (const k of [sd, -sd]) {
      const a = a0 + q * k, d = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)]; if (dot(d, n) < .12) continue; const t = cl(dot(f, d), 0, 170), near = len(sub(f, mul(d, t))); if (near < Math.min(12, len(f) * .7)) continue;
      const h = S.hits(mad(p, n, .8), d, 170), free = !h ? 170 : h.t, // 熱線の途中が、見ている人から建物に隠れずに見える向きを選ぶ
        see = [14, 34, 60].reduce((n_, l) => { const m = mad(mad(p, n, .8), d, l), o = sub(m, e), y = unit(o); if (dot(y, look) < .55) return n_; const x = S.hits(e, y, len(o) - 1); return n_ + (!x || x.tree ? 1 : 0); }, 0), v = free + see * 45 - el * 60 - Math.abs(q - 1.45) * 14; if (v > bs) { bs = v; best = d; }
    }
    return best || unit(mad(mul(n, .6), UP));
  }
  run(h, X) {
    const S = this.s, G = S.gen, r = X.k(6), w = X.power, z = Math.sqrt(w), e = S.eye(), low = S.low, u = this.u; let p = h.p, n = h.n;
    if (h.sky || h.tree) { const g = S.floor([p[0], p[1], h.sky ? 90 : p[2]], 200); p = g ? [p[0], p[1], g.z] : p; n = UP; }
    const d = this.from(p, n, e, r), M = mad(p, d, 170), wall = Math.abs(n[2]) < .6, ax = wall ? unit([-n[1], n[0], 0]) : unit([d[0], d[1], 0]), sw = (r() < .5 ? -1 : 1) * (wall ? 7 : 15), roof = !h.tree && !h.sky && S.tagOf(h.i), t0 = 1.5, t1 = t0 + 1.55, t2 = t1 + 1.75;
    S.job(() => { if (roof) { S.do('rooms', 'building', roof); if (wall || S.rooms?.realAt?.(p, n)) S.do('rooms', 'ensure', { p, n, r: 5 }); } });      // 重い用意は、光がたまる間に済ませる
    const F = this.targets(p, h, n, e, X);
    const near = mad(e, d, 9); S.sound.charge({ p: near });
    const Lm = S.light({ p: mad(p, d, 34), c: [.28, .62, 1], i: 0, r: 150, b: 7, t: 1e6, fade: 0 }); S.jolt(null, .10, 2.4); this.G = { K: PRE, a: 0, p };
    let ry, nd, ml, js = [], L, prev = null, det = false, cut = false, up = 0; const stop = () => { if (cut) return; cut = true; for (const j of js) j?.stop?.(); nd?.stop?.(.05); if (Lm) Lm.t = 0; };
    S.each((dt, a) => {
      if (G !== S.gen) { ry?.stop(); return true; } if (a < t0) { if (Lm) Lm.i = 1.5 * (a / t0) ** 3; return false; }
      if (!ry) { ry = S.streak?.ray({ a: M, b: M, r: 1, kind: 'breath', k: 0, seed: X.seed }); nd = S.sound.blaze({ p: near }); ml = S.streak?.melt({ w: 1.7 }); S.jolt(null, .5, 1.8); }
      const b = a - t0, end = a - t1 - .30, k = Math.min(1, b / .11), aim = mad(p, ax, sw * (1 - sm(.12, 1.25, b))), v = unit(sub(mad(aim, n, -.4), M)); let c = S.hits(M, v, 260), H = c && { p: mad(M, v, c.t), n: dot(c.n, v) > 0 ? mul(c.n, -1) : c.n, i: c.i };
      if (H && len(sub(H.p, p)) > 26) H = { p: mad(p, ax, 0), n, i: h.i }; const B = H ? H.p : aim, fl = 1 + .07 * Math.sin(a * 71) + .05 * Math.sin(a * 43); ry?.set(M, mad(M, sub(B, M), k));
      if (ry) { ry.r = 1.55 * z * fl * (1 + .55 * sm(1, 1.55, b)) * (1 + .9 * Math.exp(-b / .07)) * (end > 0 ? Math.max(.02, 1 - end / .22) : 1); ry.k = 1.15 * k * (end > 0 ? Math.max(0, 1 - end / .22) : 1); } if (end > .22) { ry?.stop(); stop(); return true; }
      if (k >= 1 && !cut && a < t1) {
        if (!js.length) { js = [S.smoke?.jet({ kind: 'puff', p: B, r: 1.5, rate: low ? 14 : 26, t: 2.2, dir: mad(mul(n, 9), UP, 3), cone: .6, col: [.34, .35, .38], dens: .55, grow: 2.6, drag: 1.6 }), S.do('sparks', 'jet', { kind: 'spark', p: B, dir: n, rate: low ? 700 : 1500, v: [9, 42], spread: 1.2, life: [.3, 1.3], heat: 1.5 })];
          L = S.light({ p: B, c: [.36, .70, 1], i: 3, r: 95, b: 4, t: 1e6, fade: 0 }); js.push({ stop() { if (L) L.t = 0; }, move: q => { if (L) L.p = mad(q, n, 2.4); } }); S.flash(mad(B, n, 2), .5); }
        const q = mad(B, n, .25); for (const j of js) j?.move?.(q, n); if (L) L.i = 3 * fl; if (H) { if (prev) { const l = len(sub(H.p, prev.p)); if (l < 9 && dot(prev.n, H.n) > .8) for (let i = 1, N = Math.ceil(l / 1.4); i < N; i++) { const o = mad(mad(prev.p, sub(H.p, prev.p), i / N), H.n, 1), y = S.hits(o, mul(H.n, -1), 2.4); if (y && !y.tree) ml?.to(mad(o, H.n, -y.t), y.n, 1.5 + r() * .5, 0); } }
          ml?.to(H.p, H.n, 1.5 + r() * .5, 0); prev = H; } if ((up += dt) > .16) { up = 0; S.do('flora', 'burn', { p: B, r: 5, power: 1, soft: true }); S.jolt(B, .5, .3); }
      }
      nd?.power?.(.72 + .55 * sm(0, 1.5, b)); if (a >= t1 && !det) { det = true; stop(); S.sound.hush({ p: near, t: t2 - t1 + .1 }); this.burst(p, n, d, X, { wall, roof, r, w, z, G, F, wait: t2 - t1 }); }
    });
  }
  // 爆風でなぎ倒す棟。近い順に選び、切り分ける計算を、熱線が届くまでの間に裏で進めておく
  targets(p, h, n, e, X) {
    const S = this.s, C = S.collapse, z = Math.sqrt(X.power), F = []; if (!C) return F; const h2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), me = S.tagOf(h.i);
    const L = S.falls(S.rooms?.bldg || {}).map(q => ({ q, d: q.k === me ? -1 : Math.max(0, h2(q.c, p) - q.r * .62) })).filter(o => o.d < 46 * z && h2(o.q.c, e) > o.q.r * .55 + 3).sort((a, b) => a.d - b.d).slice(0, S.low ? 1 : 3);
    for (const { q, d } of L) S.pq.push(async () => {
      const G = S.gen, I = C.plan(q.k); if (!I) return; const J = C.J?.get?.(q.k); while (J?.gen && G === S.gen) { S.do('collapse', 'update', 0); await new Promise(r => setTimeout(r)); } if (G !== S.gen) return;
      if (J?.O?.length && S.renderer.compile) { S.rt0 ||= new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }); await Promise.all(J.O.flatMap(o => [S.prep(o), ...(S.low ? [] : [S.prep(o, S.scene, S.rt0)])])); S.pin(); await S.touch(J.O); if (G !== S.gen) return; }
      const c = I.c || q.c, v = [c[0] - p[0], c[1] - p[1], 0], f = Math.hypot(v[0], v[1]) > q.r * .25 ? unit(v) : unit([-n[0] || h.d[0], -n[1] || h.d[1], 0]); const o = { q, I, f, d: Math.max(0, d) }; F.push(o); F.go?.(o); });
    F.has = k => L.some(o => o.q.k === k); return F;
  }
  // 着弾。まず音の無い光と火球、wait 秒おくれて衝撃波と音と破壊
  burst(p, n, d, X, { wall, roof, r, w, z, G, F, wait }) {
    const S = this.s, u = this.u, low = S.low, R = 41 * z, c = mad(p, n, wall ? 3 : 2), dust = [.40, .33, .26]; this.G = { K: HIT, a: 0, p: c };
    S.flash(mad(c, UP, 5), 4); u.uSd.value = X.seed % 97 * .37; this.B = { a: 0, R, c, wait, z }; this.m.visible = true; this.Ht = { a: 0, T: 46 }; S.post.heat.set(c[0], c[1], c[2] - 1, 44 * z); this.update(0);
    S.light({ p: mad(c, UP, 6), c: [.70, .85, 1], i: 7, r: 420, b: 24, t: .8 }); S.light({ p: mad(c, UP, 7), c: [1, .42, .12], i: 4.6, r: 380, b: 26, t: 9 }); S.do('flora', 'burn', { p, r: 48 * z, power: 2 });
    S.at(.05, () => S.do('sparks', 'burst', { p: c, r: R * .5, n: low ? 300 : 900, kind: 'ember', v: [6, 30], spread: 2, dir: UP, life: [2, 6], seed: X.seed + 5 }));
    for (const [t, k] of [[.02, 1], [.35, .7], [wait, 1]]) S.at(t, () => S.do('sparks', 'burst', { p: mad(c, UP, 3), r: R * .35, n: (low ? 350 : 1500) * k, kind: 'spark', v: [18, 88], spread: 1.7, dir: mad(n, UP, .6), life: [.7, 2.8], heat: 1.6, seed: X.seed + 90 + t * 100 }));
    S.at(wait, () => { if (G !== S.gen) return;
      S.sound.nuke({ p, power: 5 * w }); const fell = F.has?.(roof), go = o => S.at(.15 + o.d / 90, () => { if (G !== S.gen) return; const m = o.d < 26 * z ? 'topple' : 'quake', X2 = { ...X, mode: m, seed: X.seed + o.q.k.length }; (S.cw ||= new Map()).set(o.q.k, { X: X2, q: o.q, I: o.I, dir: o.f, r: X.k(19), G }); S.do('collapse', 'start', { name: o.q.k, mode: m, dir: o.f, seed: X2.seed }); });
      if (S.phys?.deb) S.phys.deb.cap = low ? 700 : 1500; F.forEach(go); F.go = go; S.do('flora', 'blast', { p, r: 130 * z, power: 60 }); S.do('phys', 'blast', { p, r: 62 * z, J: 42000 * w }); this.blow(p, z, G); S.at(1.2, () => { if (G === S.gen) S.light({ p: mad(c, UP, 3), c: [1, .34, .08], i: 1.5, r: 90, b: 12, t: 26 }); });
      if (fell) { S.burst(mad(p, n, .3), wall ? n : UP, 3.4 * w, X, { wall, breach: false, fires: 7, trails: 14, glass: 0, person: 2 }); S.do('glass', 'blast', { p, r: 230, power: 4, seed: X.seed }); S.jolt(p, 3, 3); }
      else if (wall) { S.burst(p, n, 3 * w, X, { wall: true, fires: 6, trails: 10, glass: 0, person: 2 }); S.crack(p, n, 5 * z, { depth: 1.6, size: .5, seed: X.seed + 61, v: 17, up: 4, from: mad(p, n, 2), jet: .6 }); S.do('glass', 'blast', { p, r: 170, power: 3, seed: X.seed }); S.jolt(p, 3, 3); } else S.impact(p, n, mul(d, -1), X, roof);
      S.do('shock', 'wave', { p: c, v: 250, r: 320, power: 5, humid: .9, dust });  S.jolt(p, 3.4, 4, true); const rb = S.sound.rumble?.({ p, power: .8 }); S.at(9, () => rb?.stop?.(4)); S.at(3, () => { if (G !== S.gen) return; const st = S.sound.storm({ p: mad(p, UP, 12) }); S.each((dt, a) => { if (G !== S.gen || a > 112) { st.stop(3); return true; } st.power(1 - .9 * sm(45, 110, a)); }); });
      // 土けむりの壁が、地面を走って広がる
      for (let k = 0; k < (low ? 1 : 2); k++) for (let i = 0, N = low ? 14 : 22; i < N; i++) { const a = (i + k * .5) / N * 6.283 + r() * .15, s = [Math.cos(a), Math.sin(a), 0], q = mad(p, s, R * .5), g = S.floor([q[0], q[1], p[2] + 3], 30); S.puff({ kind: 'crawl', p: g ? [q[0], q[1], g.z] : q, r: 9 + r() * 6, t: 10 + r() * 5, v: mul(s, 36 + k * 20 + r() * 12), drag: .36, delay: r() * .12, col: mul(dust, .85 + r() * .4), dens: .92, grow: 1.1 }); }
      // 波が届いた順に、まわりの建物の壁が破れる
      for (let i = 0, k = 0; i < 12 && k < (low ? 1 : 3); i++) { const a = i * 2.399 + X.seed % 9, s = unit([Math.cos(a), Math.sin(a), .10]), h = S.hits(mad(c, UP, 1.5), s, 75 * z); if (!h || h.tree || h.t < 8 || Math.abs(h.n[2]) > .5 || F.has?.(S.tagOf(h.i))) continue; k++; const q = mad(mad(c, UP, 1.5), s, h.t), m = dot(h.n, s) > 0 ? mul(h.n, -1) : h.n;
        S.at(.12 + h.t / 70 + k * .10, () => { if (G === S.gen) S.burst(mad(q, m, .1), m, .55, { ...X, seed: X.seed + 40 + k, mat: S.matOf(h.i), k: j => X.k(j + 40 + k) }, { wall: true, minor: true, breach: true, fires: 2, glass: 18, person: .6 }); }); }
      // 中心へ吸い込む風
      S.at(2.5, () => { if (G !== S.gen) return; S.do('flora', 'pull', { p, r: 95 * z, f: 5 }); let k = 0, n_ = 0; S.each((dt, a) => { if (G !== S.gen || a > 2.4) return true; k += dt; if (k > .1) { const f = Math.sin(Math.PI * Math.min(1, a / 2.4)); S.do('phys', 'pull', { p: mad(p, UP, 2), r: 100 * z, dv: 34 * f * k, wake: n_++ % 6 === 2 }); k = 0; } });
        const P = S.P, x = P.p.x - p[0], y = P.p.y - p[1], d = Math.hypot(x, y); if (!P.fly && d > 6 && d < 80 * z) S.at(.5, () => { const q = 1 - d / (80 * z), v = 2.2 + 6 * q; P.v.set(-x / d * v, -y / d * v, 1.6 + 2.2 * q); P.on = false; P.p.z += .05; if (P.down > .4) return; const t = S.knock?.([-x / d, -y / d, .3], q * .6); P.down = Math.max(P.down || 0, t > 0 ? t : 1.6); }); });
      S.at(2.5, () => { if (G !== S.gen) return; S.sound.suck({ p: mad(p, UP, 3) }); S.jolt(p, 1.4, 2.2);
        for (let i = 0, N = low ? 16 : 40; i < N; i++) { const a = i / N * 6.283 + r() * .3, s = [Math.cos(a), Math.sin(a), 0], q = mad(p, s, 40 + r() * 40), g = S.floor([q[0], q[1], p[2] + 4], 30); S.puff({ kind: i % 3 ? 'crawl' : 'puff', p: g ? [q[0], q[1], g.z + (i % 3 ? 0 : 3)] : q, r: 3.5 + r() * 3.5, t: 2.6 + r(), v: mul(s, -(24 + r() * 14)), drag: .12, delay: r() * .7, col: dust, dens: .7, grow: .3 }); }
        S.do('sparks', 'burst', { p: mad(p, UP, 5), r: 26, n: low ? 160 : 420, kind: 'ember', v: [1, 6], spread: 1, dir: UP, life: [2, 5], delay: [0, 1.2], seed: X.seed + 77 }); });
      // 長く燃え続ける火災と、上り続ける煙
      S.at(3.2, () => { if (G !== S.gen) return; const n_ = low ? 4 : 9; for (let i = 0, k = 0; i < 40 && k < n_; i++) { const a = i * 2.399 + X.seed % 5, q = 5 + 40 * z * Math.sqrt((i + .5) / 40), g = S.floor([p[0] + Math.cos(a) * q, p[1] + Math.sin(a) * q, p[2] + 9], 40); if (!g || Math.abs(g.z - p[2]) > 14) continue; k++; S.flame([p[0] + Math.cos(a) * q, p[1] + Math.sin(a) * q, g.z + .1], { s: .9 + r() * 1.3, t: 95 + r() * 50, smoke: k % 2 ? 1.3 : 0, delay: r() * 6, hold: .8 }); }
        S.smolder(mad(p, UP, 1), { s: 9, t: 150, dens: .8, col: [.075, .07, .066], dir: [0, 0, 5] }); this.rain(p, G); });
      this.cloud(p, { r, z: z * 1.7, G });
    });
  }
  // 人: 衝撃波が着いた瞬間に吹き飛ぶ。建物の陰でも、回り込んだ風で倒される
  blow(p, z, G) {
    const S = this.s, P = S.P, v = sub([P.p.x, P.p.y, P.p.z + 1], p), d = len(v), R = 190 * z; if (P.fly || d > R) return; const h = d > 3 && S.hits(mad(p, UP, 1.5), unit(v), d - 1), k = 1.15 * (1 - d / R) ** .8 * (h && !h.tree ? .75 : 1); if (k < .1) return;
    S.at(d / 320, () => { if (G !== S.gen || P.fly) return; const l = Math.hypot(v[0], v[1]) || 1, x = v[0] / l, y = v[1] / l, a = 3 + 11 * k; P.v.set(x * a, y * a, 2.4 + 4.6 * k); P.on = false; P.p.z += .05; const t = S.knock?.([x, y, .5], k); P.down = Math.max(P.down || 0, t > 0 ? t : 2.1 + 1.3 * k); });
  }
  // 黒い雨: きのこ雲が広がったあと、爆心のまわりへ降る。すすを含んだ粒で、地面と壁に黒い跡が残る
  rain(p, G) {
    const S = this.s, M = S.map, w0 = U.uWet.value, r0 = U.uRain.value; this.Rn?.(); this.Rn = () => { M.fall?.black(0); U.uWet.value = w0; U.uRain.value = r0; S.post.soot.value = 0; this.Rn = null; };
    if (M.state?.season === 'snow') return; let sr = null; S.each((dt, a) => { if (G !== S.gen) { sr?.stop(.3); return true; } const b = a - 16, e = S.eye(), k = sm(0, 7, b) * (1 - sm(48, 62, b)), n = 1 - sm(110, 170, Math.hypot(e[0] - p[0], e[1] - p[1])); if (b < 0) return false;
      if (k > .001 && !sr) sr = S.sound.rain(); sr?.power(k * n); if (b > 63 && sr && sr !== 1) { sr.stop(1); sr = { power() { }, stop() { } }; } M.fall?.black(k * n); U.uWet.value = Math.max(w0, .75 * sm(3, 14, b) * (1 - sm(62, 95, b))); U.uRain.value = Math.max(r0, .7 * k); S.post.soot.value = .62 * sm(4, 40, b) * (S.low ? 1 - sm(85, 110, b) : 1); if (b > 112) { U.uWet.value = w0; U.uRain.value = r0; return true; } });
  }
  // きのこ雲: 芯に火を残した柱が上り、傘は外へ巻きながら広がる
  cloud(p, { r, z, G }) {
    const S = this.s, low = S.low, E = 13; let k = 0, i = 0;
    S.each((dt, a) => { if (G !== S.gen || a > 62) return true; const late = sm(E - 3, E + 6, a), st = (low ? .30 : .16) * (1 + 2.4 * late); k += dt; while (k > st) { k -= st; i++; const u = Math.min(1, a / E), H = (4 + 50 * (1 - Math.exp(-(a ** 1.5) / 34))) * z, q = i * 2.399, s = [Math.cos(q), Math.sin(q), 0], c = mul([.20 + .03 * late, .165 + .035 * late, .14 + .035 * late], .75 + r() * .6);
      S.puff({ kind: 'rise', p: mad(mad(p, s, (3 + r() * 3) * z), UP, 2 + r() * H * (.55 + .25 * late)), r: (4 + r() * 2 + 1.5 * late) * z, t: 9 + r() * 4 + 3 * late, v: [0, 0, 9 * (1 - u * .6)], rise: 3.4, drag: .35, wind: .3, col: c, dens: .9, grow: .7, ease: .85 }); } });
  }
  update(dt) {
    const P = this.s.post, g = P.grade, u = this.u; u.uT.value += dt;
    if (this.G) { this.G.a += dt; const [c, w, l] = at(this.G.K, this.G.a), k = this.s.calm_ ?? 1; g.set(c[0], c[1], c[2], w * k); P.air.set(...mul(l, k)); (P.gradeAt ||= new T.Vector3()).set(...this.G.p); if (this.G.K === HIT && this.G.a > 105) { this.G = null; g.w = 0; } }
    if (this.Ht) { const H = this.Ht, k = P.heatK; H.a += dt; k.z = H.a; k.x = H.a > H.T ? 0 : sm(0, .5, H.a) * (.62 * Math.exp(-H.a / 7) + .52 * Math.exp(-H.a / 24)) * (1 - sm(H.T * .7, H.T, H.a)); if (H.a > H.T) this.Ht = null; }
    const B = this.B; if (B && this.m.visible) { const a = B.a += dt, W = B.wait, f = Math.max(0, a - W); u.uR.value = B.R * (1 - Math.exp(-a / .17)) * (1 + .07 * Math.min(a, 2) + .85 * (1 - Math.exp(-f / 12)) + .0022 * f); u.uC.value.set(B.c[0], B.c[1], B.c[2] + 3 * Math.min(a, 3) + 118 * B.z * (1 - Math.exp(-(f ** 1.5) / 34)) + .12 * f);
      const g = sm(W - .2, W + 4.5, a); u.uTor.value = g * .94; u.uRoll.value = 1.75 * (1 - Math.exp(-f / 5)); u.uAmp.value = .10 + .95 * sm(.9, W + .3, a); u.uSh.value = a < .10 ? 0 : a < W - .45 ? 1 : 1 - sm(W - .45, W + .45, a);      // 光が引くと、泡の浮いた琥珀色の膜が見え、やがて内側の炎が破って出る
      u.uHot.value = 2.5 * Math.exp(-a / .55) + 1.35 * Math.exp(-Math.max(0, a - .5) / 3.4) + .30 * Math.exp(-a / 11); u.uBlue.value = Math.exp(-a * a / .16); u.uDis.value = 1 - sm(W + 110, W + 170, a); u.uAge.value = sm(W + 3, W + 24, a); u.uNs.value = this.s.low ? a > 25 ? 24 : 30 : a > 25 ? 36 : 44; if (!this.s.low) u.uJ.value.set(a > 14 ? .2 : 0, a > 14 ? .6 : 1); u.uFull.value = +(u.uC.value.distanceTo(this.s.cam.position) < u.uR.value * 2.1); u.uHalo.value = 3.4 * Math.exp(-a / .20) + .55 * Math.exp(-a / 1.6) + .7 * Math.exp(-((a - W) ** 2) / .3); if (a > W + 170) this.m.visible = false; }
  }
}
