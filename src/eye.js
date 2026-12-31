// 目の慣れ: 画面の明るさを 1 秒に 4 回測って、露出をゆっくり合わせる（日かげや室内に入ると明るく、雪の日なたでは少し暗く見せる）
//   const eye = new Eye(renderer); …毎コマ  eye.take(); （影や映り込みを描く） eye.before(dt, map); renderer.render(scene, camera); eye.after(dt);
// 描いた直後の画面を GPU の中で 24 × 14 に縮め、受け渡しの置き場（PBO）へ写しておいて、GPU が終えたころ（4 コマ以上あと）に受け取る。その場で読むと、GPU が追いつくまで画面が止まる（Chrome で 150 ms、Safari で 36 ms）
import * as T from '../lib/three.module.min.js';
export class Eye {
  constructor(renderer, { fast = false, key = .15 } = {}) {
    this.r = renderer; this.gl = renderer.getContext(); this.fast = fast; this.key = key; this.rk = 1.3; this.rp = .25; this.rh = .70; this.rb = 1.4; this.rc = 1; this.k = this.want = 1; this.t = 9; const W = this.W = 24, H = this.H = 14; this.sz = new T.Vector2(); this.d = new Uint8Array(W * H * 4); this.sync = null; this.n = 0;
    this.w = Float32Array.from({ length: W * H }, (_, i) => { const x = (i % W + .5) / W * 2 - 1, y = 1 - (Math.floor(i / W) + .5) / H; return (y < .38 ? .30 : 1) * (1 - .45 * x * x); });      // 上のほう（空）は軽く、まん中と足元を重く見る。GPU の画素は下の行から並ぶ
    this.rt = new T.WebGLRenderTarget(W, H, { depthBuffer: false }); this.u = { t: { value: null } }; this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.qs = new T.Scene();
    // 1 ますを 8 × 8 点で平均する（1 点は、隣り合う 4 画素のまん中）
    const q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D t; varying vec2 v; void main() { vec3 s = vec3(0.); for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) s += texture2D(t, v + ((vec2(i, j) + .5) / 8. - .5) / vec2(${W}., ${H}.)).rgb; gl_FragColor = vec4(s / 64., 1.); }` })); q.frustumCulled = false; this.qs.add(q);
  }
  before(dt, map) { const o = map.room && !map.sky?.dark ? 1 : 0; this.o = (this.o || 0) + (o - (this.o || 0)) * (this.fast ? 1 : 1 - Math.exp(-dt * 2)); this.lim = map.eye || [1, 1] /* 下限, 上限, 合わせたい明るさ（夜だけ） */; this.want = Math.min(this.lim[1] * (1 + .8 * this.o), Math.max(this.lim[0], this.want)); this.k += (this.want - this.k) * (this.fast ? 1 : 1 - Math.exp(-dt * (this.want > this.k ? 1.5 : 3))); this.r.look = this.o * this.rc; this.r.toneMappingExposure = map.exposure * this.k; if (map.sky?.night) { map.glow.fit(this.k); map.U.uPicE.value = map.picE / this.k; } }
  after(dt) { this.t += dt; if (this.sync || (this.t < .25 && !this.fast)) return; this.t = 0; this.ask(); }
  ask() {
    const { r: R, gl, sz, W, H } = this; R.getDrawingBufferSize(sz); if (this.tex?.image.width !== sz.x || this.tex?.image.height !== sz.y) { this.tex?.dispose(); const t = this.tex = this.u.t.value = new T.FramebufferTexture(sz.x, sz.y); t.format = T.RGBFormat; t.internalFormat = 'RGB8'; t.minFilter = t.magFilter = T.LinearFilter; }
    const ac = R.autoClear, ar = R.info.autoReset; R.autoClear = R.info.autoReset = false; R.setRenderTarget(null); R.copyFramebufferToTexture(this.tex); R.setRenderTarget(this.rt); R.render(this.qs, this.cam); this.k0 = this.k;
    if (this.fast) { gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, this.d); this.sum(); } else {
      if (!this.pbo) { this.pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, W * H * 4, gl.STREAM_READ); }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); this.n = 0; }
    R.setRenderTarget(null); R.autoClear = ac; R.info.autoReset = ar;
  }
  // コマの始めに呼ぶ。命令を出し切ったあとに呼ぶと、Safari では、そのコマの命令が片づくまで待たされる。Safari は終わったかを聞くだけでも待つので、聞かずに 6 コマ後に受け取る
  take() {
    if (!this.sync) return; const gl = this.gl; this.wk ??= /Apple/.test(navigator.vendor); if (++this.n < 6 || (!this.wk && gl.getSyncParameter(this.sync, gl.SYNC_STATUS) !== gl.SIGNALED && this.n < 40)) return; gl.deleteSync(this.sync); this.sync = null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); this.sum();
  }
  sum() {
    const { d, w } = this; let s = 0, n = 0; const L = []; /* 昼の室内は白い壁が多いので、そのぶん明るめに合わせる（this.o）。値は、構内の室内の写真 8 枚の明るさの分布（中央の画素 106〜187）に合わせた */ for (let i = 0; i < w.length; i++) { const f = j => (d[i * 4 + j] / 255) ** 2.2, l = .2126 * f(0) + .7152 * f(1) + .0722 * f(2); s += Math.log(l + .004) * w[i]; n += w[i]; L.push(l); }
    this.lum = Math.exp(s / n) / this.k0 ** .85; const r = (this.lim?.[2] ?? this.key * (1 + this.rk * (this.o || 0))) / this.lum; this.want = r ** (r > 1 ? .62 + this.rp * (this.o || 0) : this.lim?.[2] ? .3 : .95);
    if (this.o > .01) { this.hi = L.sort((a, b) => a - b)[Math.floor(L.length * .85)] / this.k0 ** .85; this.want *= Math.min(this.rb, Math.max(1, (this.rh / (this.hi * this.want ** .85)) ** 1.18)) ** this.o; }      // 白い壁ばかりの部屋が灰色に沈まないよう、画面の明るいほうの面が白に近づくまで上げる（窓や灯りが写って、もう十分明るいときは上げない）
         // まぶしいほう（夜に、灯りのついた室内へ入る）は、強めに絞る
  }
}
