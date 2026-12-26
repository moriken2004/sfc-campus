// 空: 写真の空（太陽は抜いてある）を丸天井に貼り、太陽の方位に合わせて回す。日ざし・空の光・かすみの色もここで決める
import * as T from '../lib/three.module.min.js';
const D = Math.PI / 180, LUM = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
// 名前: 空の明るさ, 日ざしの明るさ（水平面・垂直面の放射照度。Blender 版 shot.py の PHOTO と同じ）
const LEVEL = { cumulus: [1.35, 4.9], winter: [.60, 4.5], overcast: [3.4, 0], evening: [.62, 2.6], sunset2: [.34, .16], dusk: [.11, 0], moon: [.0014, .0046], gloom: [.09, 0], cnight: [.0019, 0] };
// くもり・雨の日の夕方（gloom）と夜（cnight）は、くもり空の写真を暗くして色を付ける
const FILE = { gloom: 'overcast', cnight: 'overcast' }, TINT = { gloom: [.80, .97, 1.26], cnight: [1.07, .98, .90] };

export function sunPos(month, day, hour) {   // 太陽の方位（真北から時計回り）と高さ。緯度経度は構内の中心
  const la = 35.3885 * D, lo = 139.4272, n = Math.floor(275 * month / 9) - Math.floor((month + 9) / 12) * 2 + day - 30, g = 2 * Math.PI / 365 * (n - 1 + (hour - 12) / 24), eq = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g)), de = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g), ha = ((hour * 60 + eq + 4 * (lo - 135)) / 4 - 180) * D, el = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha)), az = Math.atan2(-Math.sin(ha), Math.tan(de) * Math.cos(la) - Math.sin(la) * Math.cos(ha)); return { az: (az / D + 360) % 360, el: el / D };
}

export class Sky {
  constructor(renderer, scene, base, info) {
    this.r = renderer; this.s = scene; this.base = base; this.J = info; this.tex = {}; this.env = {}; this.pm = new T.PMREMGenerator(renderer); this.sun = new T.DirectionalLight(0xffffff, 1); scene.add(this.sun, this.sun.target);
    this.m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: { a: { value: null }, k: { value: 1 }, th: { value: 0 }, sd: { value: new T.Vector3(0, 0, 1) }, sc: { value: new T.Vector3() }, cr: { value: 0 }, tn: { value: new T.Vector3(1, 1, 1) }, hz: { value: new T.Vector3() }, hk: { value: 0 }, st: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform sampler2D a; uniform float k,th,cr,hk,st; uniform vec3 sd,sc,hz,tn; float h(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){ vec3 n=normalize(d); float P=atan(n.y,n.x)-th; vec2 u=vec2(fract(.5-P/6.2831853),.5+asin(clamp(max(n.z,.002),-1.,1.))/3.14159265); vec3 c=pow(textureLod(a,u,0.).rgb,vec3(2.4))*k*tn; float m=dot(n,sd); c+=sc*(smoothstep(.99995,.99999,m)*60.+pow(max(m,0.),900.)*.9+pow(max(m,0.),60.)*.05)*smoothstep(-.02,.0,n.z); if(st>0.){ vec3 q=floor(n*230.), f=fract(n*230.)-.5; float s=step(.9975,h(q)), m1=h(q+3.); f-=(vec3(h(q+7.),h(q+11.),h(q+13.))-.5)*.5; c+=mix(vec3(1.,.86,.72),vec3(.80,.90,1.),h(q+5.))*s*st*(.25+3.2*m1*m1*m1*m1)*smoothstep(.24,.04,length(f))*smoothstep(.02,.35,n.z); } c=mix(c,hz,hk>.5?1.-exp(-1.35/max(n.z,.02)):exp(-max(n.z,0.)*26.)*.35); gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    this.dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), this.m); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
  }
  async load(k) {
    k = FILE[k] || k; if (this.tex[k]) return this.tex[k]; const t = await new T.TextureLoader().loadAsync(this.base + `sky_${k}.jpg`); t.colorSpace = T.NoColorSpace; t.wrapS = T.RepeatWrapping; t.minFilter = T.LinearFilter; t.generateMipmaps = false; return this.tex[k] = t;
  }
  // 空の光の環境（反射と、空から来る光）。回した状態で 1 度だけ作る
  bake(k, th) {
    const key = k + Math.round(th * 20); if (this.env[key]) return this.env[key]; const sc = new T.Scene(), m = this.m.clone(); m.uniforms.a.value = this.tex[FILE[k] || k]; m.uniforms.tn.value.copy(this.m.uniforms.tn.value); m.uniforms.k.value = this.scale; m.uniforms.th.value = th; m.uniforms.sc.value.set(0, 0, 0); m.uniforms.hz.value.copy(this.m.uniforms.hz.value); m.uniforms.hk.value = this.m.uniforms.hk.value; m.fragmentShader = m.fragmentShader.replace('gl_FragColor=vec4(c,1.);', 'if(n.z<0.) c=gr; gl_FragColor=vec4(c,1.);').replace('varying vec3 d;', 'varying vec3 d; uniform vec3 gr;').replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', ''); m.uniforms.gr = { value: this.ground }; m.vertexShader = 'varying vec3 d; void main(){ d=vec3(position.x,-position.z,position.y); gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); }'; const o = new T.Mesh(new T.SphereGeometry(10, 48, 24), m); sc.add(o); const e = this.pm.fromScene(sc, 0, .1, 100).texture; m.dispose(); return this.env[key] = e;
  }
  async set({ month = 7, day = 25, hour = 10.5, weather = 'clear' }) {
    const s = sunPos(month, day, hour), e = s.el, cloud = weather !== 'clear', J = this.J; const k = cloud ? (e < -6 ? 'cnight' : e < 3 ? 'gloom' : 'overcast') : e < -7 ? 'moon' : e < -1.5 ? 'dusk' : e < 3.5 ? 'sunset2' : e < 13 ? 'evening' : (month < 4 || month > 10) ? 'winter' : 'cumulus'; const t = await this.load(k), I = J[FILE[k] || k], tn = TINT[k] || [1, 1, 1], [Hs, Es] = LEVEL[k], night = k === 'moon' || k === 'cnight'; this.m.uniforms.tn.value.set(...tn); let az = s.az, el = e; if (night) { az = (s.az + 180) % 360; el = 38; } if (k === 'sunset2') el = Math.max(e, 1.2);
    const ca = (az - 12) * D, A = Math.PI / 2 - ca, el2 = el * D; this.dir = new T.Vector3(Math.cos(el2) * Math.cos(A), Math.cos(el2) * Math.sin(A), Math.sin(el2)); const kk = Hs / Math.max(LUM(I.E_sky), 1e-6); this.scale = kk * I.max; const u = this.m.uniforms, th = A - (I.phi || 0) * D; u.a.value = t; u.k.value = this.scale; u.th.value = th; u.sd.value.copy(this.dir); const dim = k === 'evening' ? 1 : k === 'sunset2' ? 1 : Math.min(1, Math.max(.25, Math.sin(el2) / .3)); const es = (cloud && !night) ? 0 : Es * dim * (night && cloud ? 0 : 1), c = I.E_sun, l = Math.max(LUM(c), 1e-6), sc = c.map(v => v / l * es); u.sc.value.set(...sc).multiplyScalar(night ? 40 : es > 0 ? 6 : 0); u.st.value = night && !cloud ? .012 : 0;
    const hz = I.horizon.map((v, i) => v * kk * tn[i]), fog = weather === 'fog' ? 1 : 0; this.haze = new T.Vector3(...hz); u.hz.value.copy(this.haze); u.hk.value = fog; this.vis = { clear: month < 4 || month > 10 ? 80 : 32, cloud: 20, rain: 5, snow: 3, fog: .35 }[weather] || 25; if (night) this.vis *= .8;
    this.ground = new T.Vector3(.16, .15, .12).multiplyScalar((Hs + es * Math.max(Math.sin(el2), 0)) / Math.PI); this.sun.color.setRGB(sc[0] / Math.max(...sc, 1e-6), sc[1] / Math.max(...sc, 1e-6), sc[2] / Math.max(...sc, 1e-6)); this.sun.intensity = Math.max(...sc); this.el = el; this.night = night; this.dark = e < 2 || (cloud && e < 6); const mt = Hs + es * Math.max(Math.sin(el2), .52 * Math.cos(el2)); this.exposure = 6.6 / Math.max(mt, night ? .05 : 1e-3) * (night ? .80 : k === 'dusk' ? .5 : k === 'gloom' ? .27 : 1); this.s.environment = this.bake(k, th); this.s.environmentIntensity = 1; this.s.environmentRotation.set(Math.PI / 2, 0, 0); this.kind = k; this.I = { max: I.max, E_sky: I.E_sky.map((v, i) => v * tn[i]) }; return this;
  }
}
