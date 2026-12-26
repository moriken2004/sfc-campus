// 目の慣れ: 画面の明るさを 1 秒に 4 回測って、露出をゆっくり合わせる（日かげや室内に入ると明るく、雪の日なたでは少し暗く見せる）
//   const eye = new Eye(renderer); …毎コマ  eye.before(dt, map); renderer.render(scene, camera); eye.after(dt);
export class Eye {
  constructor(renderer, { fast = false, key = .15 } = {}) {
    this.r = renderer; this.fast = fast; this.key = key; this.k = this.want = 1; this.t = 9; this.busy = false; this.W = 24; this.H = 14;
    const c = document.createElement('canvas'); c.width = this.W; c.height = this.H; this.c = c.getContext('2d', { willReadFrequently: true });
    this.w = Float32Array.from({ length: this.W * this.H }, (_, i) => { const x = (i % this.W + .5) / this.W * 2 - 1, y = (Math.floor(i / this.W) + .5) / this.H; return (y < .38 ? .30 : 1) * (1 - .45 * x * x); });      // 上のほう（空）は軽く、まん中と足元を重く見る
  }
  before(dt, map) { this.lim = map.eye || [1, 1]; this.want = Math.min(this.lim[1], Math.max(this.lim[0], this.want)); this.k += (this.want - this.k) * (this.fast ? 1 : 1 - Math.exp(-dt * (this.want > this.k ? 1.5 : 3))); this.r.toneMappingExposure = map.exposure * this.k; }
  after(dt) {
    this.t += dt; if (this.busy || (this.t < .25 && !this.fast) || !self.createImageBitmap) return; this.t = 0; this.busy = true; const k0 = this.k;
    createImageBitmap(this.r.domElement, { resizeWidth: this.W, resizeHeight: this.H, resizeQuality: 'medium' }).then(b => {      // 描いた直後の画面を小さくして読む（描画を待たせない）
      this.c.drawImage(b, 0, 0); b.close(); const d = this.c.getImageData(0, 0, this.W, this.H).data; let s = 0, n = 0; for (let i = 0; i < this.w.length; i++) { const f = j => (d[i * 4 + j] / 255) ** 2.2, l = .2126 * f(0) + .7152 * f(1) + .0722 * f(2); s += Math.log(l + .004) * this.w[i]; n += this.w[i]; }
      this.lum = Math.exp(s / n) / k0 ** .85; this.want = (this.key / this.lum) ** .62;
    }).catch(() => { }).finally(() => { this.busy = false; });
  }
}
