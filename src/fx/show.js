// 演出の指揮: 種類ごとの段取り（時刻つきの台本）で、割る・飛ばす・燃やす・鳴らす・揺らすを、順番に呼ぶ
//   const show = await Show.create({ renderer, scene, map, cam, P, post, quality, knock });
//   show.fire('blast'|'shell'|'beam'|'breath'|'meteor'|'collapse'|'quake'|'fire', 狙い { p, n, d, i, tree, sky }, { mode, seed, power })      'beam' だけは { aim(狙い), stop() } を返す
//   毎コマ  s = show.tick(dt)（演出の時間の進み。人とカメラは実時間）→ show.update(s, dt)
//   show.speed = 1 | .5 | .25 | .1 | 0    show.again() 同じ種でもう一度    show.reset() もとに戻す    show.shake = { on, p, r } カメラの揺れ    show.sound = 音
//   部品（煙・火花・衝撃波・割る・剛体・部屋・窓・崩壊・草木）は、無いものと、誤りの出た呼び出しを飛ばして進む。await show.ready() で、撃つ前の用意（部屋を作る、棟の割り方を計算する）が終わるまで待つ
import * as T from '../../lib/three.module.min.js';
import { U } from '../uber.js';
import { Sound, rng } from './sound.js';

const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x);
  }, mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => a.map(v => v * k),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l];
  }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dist = (a, b) => len(sub(a, b)), O = a => ({ x: a[0], y: a[1], z: a[2] });
const part = async (f, k) => { try { return await k(await import(f)); } catch (e) { console.info(`${f} を使わずに続ける: ${e.message}`); return null; } };
const CALM = matchMedia?.('(prefers-reduced-motion: reduce)').matches ? .3 : 1;                                    // 画面の動きを減らす設定の人には、揺れと閃光を弱める
const DUST = { conc: [.40, .385, .355], brick: [.40, .285, .215], plaster: [.50, .48, .45], tile: [.42, .405, .375], wood: [.40, .32, .22], soil: [.34, .27, .20], asph: [.24, .23, .22], steel: [.4, .4, .4],
  glass: [.6, .6, .6] };

// 足元から舞う土ぼこりの色
const SOIL = { conc: [.37, .345, .31], tile: [.37, .345, .31], brick: [.36, .28, .22], asph: [.22, .21, .20], soil: [.27, .225, .175], wood: [.30, .25, .19], plaster: [.42, .40, .37], steel: [.33, .32, .30] };

const B_ = { iota: 1, club: 1 };      // れんが色の外壁の棟（崩れたときのほこりの色）

const Sh = new T.Matrix4(), nap = (t = 0) => new Promise(r => setTimeout(r, t));

export class Show {
  static async create(o) { const s = new Show(o); await s.load(); return s; }
  constructor(o) { Object.assign(this, o); this.t = 0; this.k = 1; this._v = 1; this.Q = []; this.run = []; this.jobs = []; this.jk = 0; this.pre = null; this.pq = []; this.sk = []; this.mk = []; this.fl = [];
    this.er = new Set(); this.any = false; this.last = null; this.shake = { on: false, p: [0, 0, 0], r: [0, 0, 0] }; this.dustN = 0; this.nz = new T.Vector3(); this.gen = 0; }
  // 建物の中を見せる部品だけを先に読み、すぐ働かせる（煙や火の用意は十数秒かかるので、待たせない）
  inner() { return this.in_ ||= (async () => { const { map } = this; this.low = this.quality === 'low'; this.cut = await part('./cut.js', m => new m.Cut(map)); this.rooms = this.cut && await part('./room.js', m => new m.Rooms(map, this.cut, null).load()); const I = this.rooms?.inside; if (!I) return;
    try { const k = await part('./peek.js', m => new m.Peek(this)); if (!k) return; k.early = k.busy = true; this.peek = k;      /* 遠くからの軽い室内と窓の絵は、すぐ始める。細かい区画は、その計算プログラムができてから */ let n = 0; const turn = () => { if (!k.early) return; this.do('peek', 'step'); if (!this.hot && ++n % 15 === 0) try { const z = I.near(U.uEye.value); if (z) I.prep(z); } catch (e) { this.oops('室内', e); } requestAnimationFrame(turn); }; turn(); const w = I.probe(); if (w) { await this.both(w.o); await this.touch([w.o]); I.onPrep = o => this.touch([o]); } k.busy = false; await k.glass('lounge'); } catch (e) { this.oops('室内', e); } })(); }
  async load() {
    await this.inner(); const { renderer: R, scene, map, post, quality } = this, low = this.low, col = map.col; this.sound = new Sound({ ray: (o, d, m) => col.ray(o, d, m) });
    const fx = post ? [part('./smoke.js', async m => { const s = new m.Smoke(R, { quality, base: './data/' }); await s.load(); post.fx.add(s.mesh || s.scene); const f = s.puff.bind(s);
      s.puff = o => { const c = o.kind === 'crawl'; if (o.v && (c || o.kind === 'dust')) o = this.slope(o); f(c ? { ...o, p: [o.p[0], o.p[1], o.p[2] - Math.min(.7, .16 * (o.r || 1))] } : o); }; return s; }),
      part('./sparks.js', m => new m.Sparks(post, { quality })), part('./shock.js', m => new m.Shock(post)), part('./streak.js', m => { this.halo = new m.Halo(post, map); return new m.Streaks(post, scene); })] : [];
    [this.smoke, this.sparks, this.shock, this.streak] = await Promise.all(fx); this.breath = post && this.streak && await part('./breath.js', m => new m.Breath(this)); if (this.breath) { this.calm_ = CALM < 1 ? .55 : 1; await this.breath.made; }
      this.phys = this.cut && await part('./phys.js', m => m.Phys.create(map, this.cut)); if (this.rooms) this.rooms.phys = this.phys;
      this.glass = await part('./glass.js', m => new m.Glass(map, this.cut, this.phys)); this.collapse = this.phys && await part('./collapse.js', m => new m.Collapse(map, this.cut, this.phys, this.rooms));
      this.flora = await part('./flora.js', m => new m.Flora(map, this.phys, { sparks: this.sparks, smoke: this.smoke, sound: this.sound, scene, quality }));
    this.do('phys', 'on', 'hit', h => this.hit(h)); this.do('phys', 'on', 'person', h => this.struck(h)); this.do('phys', 'person', this.P); if (this.flora) this.flora.on = (k, o) => this.leaf(k, o);
      this.do('rooms', 'on', 'spark', o => this.spark(o)); this.do('glass', 'on', 'break', o => this.sound.glass(o)); this.do('collapse', 'on', 'puff', o => this.puffs(o));
      this.do('collapse', 'on', 'sound', o => this.noise(o)); this.do('collapse', 'on', 'shake', o => this.jolt(o.p, o.power ?? o.a ?? 1, o.t)); this.do('collapse', 'on', 'phase', o => this.phase(o));
      this.do('collapse', 'on', 'loose', o => this.do('flora', 'toss', o.list, o)); try { await this.warm(); } catch (e) { this.oops('下ごしらえ', e); this.reset(); if (this.rooms?.inside) this.rooms.inside.still = false; } if (this.peek) this.peek.early = false;
  }
  used = new WeakSet();      // 1 度使ったことのある計算プログラム（初めて使うときに、GPU の側の組み立てで止まることがある）
  // ここまでの GPU の仕事が片づくのを、画面を止めずに待つ。続けて頼むと、たまった分だけ、ふだんのコマが待たされる
  hurry = false;      // 演出が選ばれて、用意が済むのを人が待っている
  async done(ms = 2500, last) { if (this.hurry) return nap(4); const gl = this.renderer.getContext(); if (!gl.fenceSync) return nap(30); let f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); const t0 = performance.now(); gl.flush(); if (last) { const g = f; f = this.fe || null; this.fe = g; /* 1 つ前に頼んだ分だけを待つ */ } do await nap(8); while (f && !this.hurry && performance.now() - t0 < ms && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()); gl.deleteSync(f); }
  // GPU の計算プログラムを裏で作ってもらう（出来るまで待つ間も、画面は動き続ける）。w = 明かりのもとになる場面、t = 描く先（null = 画面と同じ、現像つき）
  async prep(o, w = this.scene, t = null) { const R = this.renderer, q = R.getRenderTarget(); if (!R.compile) return; let L; R.setRenderTarget(t); try { L = R.compile(o, this.cam, w); } finally { R.setRenderTarget(q); }
    L = (o === this.scene ? R.info.programs : [...new Set([...L].map(m => R.properties.get(m).currentProgram))]).filter(p => p && !this.pins?.has(p)); const t0 = performance.now(); while (L.some(p => p.program && !p.isReady()) && performance.now() - t0 < 15000) await nap(12);
    for (const p of L) if (p.program && !this.used.has(p)) { this.used.add(p); p.getUniforms(); await nap(); } }
  // 画面用と、水面に映る絵用の両方を、裏で作ってもらう
  async both(o) { await this.prep(o); if (!this.low) await this.prep(o, this.scene, this.rt0 ||= new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType })); }
  // 影を描くための専用の材質（customDepthMaterial）も、裏で作ってもらう。compile はふつうの材質しか見ない
  async dark() {
    const R = this.renderer, q = R.getRenderTarget(), sh = this.map.sky?.sun?.shadow, seen = this.dk ||= new WeakSet(), L = []; if (!sh?.map) return; this.scene.traverse(o => { const d = o.customDepthMaterial; if (o.isMesh && d && !seen.has(d)) { seen.add(d); L.push(o); } }); if (!L.length) return; const b = new Set(R.info.programs);
    R.setRenderTarget(sh.map); try { for (const o of L) { const m = o.material, a = [m].flat()[0], d = o.customDepthMaterial; d.side = a.shadowSide ?? (a.side === T.DoubleSide ? T.DoubleSide : a.side === T.BackSide ? T.FrontSide : T.BackSide); d.alphaMap = a.alphaMap ?? null; d.alphaTest = a.alphaTest; d.map = a.map ?? null; o.material = d; try { R.compile(o, this.cam, this.scene); } finally { o.material = m; } } } finally { R.setRenderTarget(q); }
    const t0 = performance.now(); for (const p of R.info.programs) if (!b.has(p) && p.program) { while (!p.isReady() && performance.now() - t0 < 8000) await nap(12); if (!this.used.has(p)) { this.used.add(p); p.getUniforms(); await nap(); } }
  }
  // 物を 1 つ（配列なら 1 組）ずつ、画面と同じ形式の小さな描画面に、影つきで描いておく（形の送り込みと、描く先ごとの組み立てを済ませる。影用の材質は compile では作られない）
  async touch(L) {
    // 明かりの組が違うと、別の計算プログラムになる
    const R = this.renderer, s = this.post?.S, sun = this.map.sky?.sun; if (!s || !sun || !R.render) return;
      const t = this.tiny ||= (() => { const q = new T.WebGLRenderTarget(8, 8, { depthBuffer: true, depthTexture: new T.DepthTexture(8, 8, T.UnsignedIntType), samples: s.samples, type: s.texture.type,
      minFilter: T.LinearFilter, magFilter: T.LinearFilter }); q.texture.colorSpace = s.texture.colorSpace; q.texture.internalFormat = s.texture.internalFormat; q.isXRRenderTarget = true; return q; })(),
      G = this.gen, w = new T.Scene(), S = this.scene; w.matrixWorldAutoUpdate = false; w.environment = S.environment; w.environmentIntensity = S.environmentIntensity; w.fog = S.fog;

    for (const e of L) {
      if (G !== this.gen) return; const g = [e].flat(), a = g.map(o => [o.visible, o.frustumCulled, o.count]), q = R.getRenderTarget(); w.children = [sun, ...g];
        for (const o of g) { o.visible = true; o.frustumCulled = false; if (o.count === 0) o.count = 1; } sun.shadow.needsUpdate = true;
      try { R.setRenderTarget(t); R.compile(w, this.cam); R.render(w, this.cam); if (!this.low) this.mirror(w, this.cam); /* compile を先に通すのは、影を描く段階では明かりがまだ数えられておらず、明かり 0 個用の計算プログラムを余分に作るため */ } catch (e) {
        this.oops('試し描き', e); } finally { R.setRenderTarget(q); g.forEach((o, i) => { o.visible = a[i][0]; o.frustumCulled = a[i][1]; if (o.isInstancedMesh) o.count = a[i][2]; }); w.children = [];
        sun.shadow.needsUpdate = true; } await this.done(2500, 1);
    }
  }
  // 1 度作った計算プログラムは、もとに戻して材質が捨てられても取っておく（次の 1 発で作り直しになり、数秒止まるため）
  pin() { const S = this.pins ||= new Set(); for (const p of this.renderer.info.programs || []) if (!S.has(p)) { S.add(p); p.usedTimes++; } }
  // 水面に映る絵と同じ形式の小さな描画面にも、1 度描いておく。描く先の形式が違うと、GPU の組み立てが材質ごとにもう 1 回（1 つ .25 秒）要る
  mirror(w, cam) { const R = this.renderer, q = R.getRenderTarget(), a = R.shadowMap.autoUpdate, n = R.shadowMap.needsUpdate, h = U.uHard?.value,
    z = this.rt0 ||= new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }), hid = w === this.scene ? ['site_water', 'green', 'far', 'fall'].map(k => w.getObjectByName(k)).filter(o => o?.visible) : [];
    hid.forEach(o => { o.visible = false; }); R.shadowMap.autoUpdate = false; if (h !== undefined) U.uHard.value = 1;
    try { R.setRenderTarget(z); R.render(w, cam); } finally { hid.forEach(o => { o.visible = true; }); R.setRenderTarget(q); R.shadowMap.autoUpdate = a; R.shadowMap.needsUpdate = n;
    if (h !== undefined) U.uHard.value = h; } }
  // 初めの 1 発で画面が止まらないように、画面に写っていない窓のそばで小さな 1 発を出して、描く物をひととおりそろえる。計算プログラムを裏で作ってから、もう 1 度出し、こんどは 1 度ずつ描く（描く先ごとの組み立ても済ませる）
  async warm() {
    const { post, scene, cam, map } = this; if (!post?.render) return; let t0 = performance.now(), b = null; const made_ = new WeakSet() /* 計算プログラムが出来ている部屋 */, mark = () => scene.traverse(o => { if (/^fx_room/.test(o.name)) made_.add(o); }); mark(); const fresh = [] /* 試しに作った部屋。計算プログラムが出来るまで隠す */; const tw = this.tw = {}, T_ = k => { const t = performance.now(); tw[k] = Math.round(t - t0); t0 = t;
      }, e = this.eye(), up = [0, 0, 1], c2 = cam.clone(), snd = this.sound;
    const hid = p => { const w = sub(p, e), h = this.hits(e, unit(w), len(w) - .6); return !!h && !h.tree; }; let c = 0;
    // 待つ間も歩いて向きを変えられるので、「いま画面の外」では足りない。140 m より遠く、間に建物のある窓を使う。窓の一覧は、離れた棟の分まで少しずつ作る（まとめて作ると 0.5 秒止まる）
    for (let R = 60; R <= 330; R += 30) { this.do('glass', 'near', e, R); await nap(40); }
    { const L = (this.do('glass', 'near', e, 330) || []).filter(([d, w]) => d > 140 && Math.abs(w.n[2]) < .3 && w.w > .6 && w.h > .8 && w.st < 2).sort((a, b) => a[0] - b[0]); await nap(); let k = 0;
      for (const [, w] of L) { if (++k % 40 === 0) await nap(); if (!hid(w.c)) continue; if (++c > 24) break; const n = [1, -1].map(k => mul(w.n, k)).find(n => { const h = this.hits(mad(w.c, n, .3), n, 9), g = this.hits(mad(w.c, n, 1.5), mul(up, -1), 9);
      return (!h || h.t > 6) && g; }); if (!n) continue; if (this.rooms?.inside) this.rooms.inside.still = true; const had = new Set(); scene.traverse(o => { if (/^fx_room/.test(o.name)) had.add(o); }); const made = this.do('rooms', 'ensure', { p: w.c, n, r: 2.6 })?.made || 0; scene.traverse(o => { if (o.visible && /^fx_room/.test(o.name) && !had.has(o)) { o.visible = false; fresh.push(o); } }); if (!b || made > 1) b = { p: w.c, n, made }; if (made > 1) break; await nap();
      } } { const q = this.flora?.around?.(e, 160, 1)[0]; if (q) this.do('flora', 'slot', map.veg.I[q[1] * 8 + 6] | 0); } T_('場所');
    const bk = new T.Vector3(); cam.getWorldDirection(bk); const z = b ? b.p : mad([e[0] - bk.x * 160, e[1] - bk.y * 160, e[2]], up, -1), n = b ? b.n : up, X = () => ({ seed: 7, power: .1, mode: '', mat: 'conc', k: i => rng(217 + i * 977), rec: {} }),
      Z = this.rt0 ||= new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }), quiet = new Proxy({}, { get: (_, k) => k === 'then' ? undefined : () => ({ move() {}, power() {}, stop() {} }) });
    // 待つ間は、試しに出した物を隠しておく（画面は、ふだんどおり描かれ続ける）
    const off = [], veil = v => { post.hold = v; if (v) scene.traverse(o => { if (o.visible && (/^fx_room/.test(o.name) ? !made_.has(o) : /^fx_(?!far_|inside_|shade)/.test(o.name))) { o.visible = false; off.push(o); } }); else { off.forEach(o => { o.visible = true; }); off.length = 0; } }, wait = async (t, d) => { veil(true); await nap(t); if (d) await this.done(); veil(false); };
    const out = this.out0 ||= (() => { const q = new T.WebGLRenderTarget(64, 64, { depthBuffer: true, samples: post.ns || 0 }); q.texture.colorSpace = this.renderer.outputColorSpace; q.texture.internalFormat = 'RGBA8'; q.isXRRenderTarget = true; return q; })(), eye0 = U.uEye.value.clone();      // 画面の代わり（画面と同じ現像つき）
    const there = on => { this.cam = on ? c2 : cam; if (on) { eye0.copy(U.uEye.value); U.uEye.value.copy(c2.position); } else { U.uEye.value.copy(eye0); if (this.peek?.on.length) this.do('rooms', 'light'); } };
    // 重ね合わせの段と煙の計算プログラムも、描く前に裏で作っておく。はじめのほうだけに出る物もあるので、途中でも作る
    const passes = () => { const R = this.renderer, q = R.getRenderTarget(), m0 = post.q.material; for (const t of [null, Z]) { R.setRenderTarget(t); for (const m of Object.values(post.m)) { post.q.material = m; R.compile(post.qs, post.qc); } } post.q.material = m0; R.setRenderTarget(q); };
    const pre = async () => { const S = this.smoke, L = [this.dark(), this.prep(scene), ...(this.low ? [] : [this.prep(scene, scene, Z)]), ...[post.fx, post.fine, post.warp, S?.ss, S?.fs, S?.os].filter(Boolean).map(s => this.prep(s, null, Z))]; veil(true); try { await Promise.all(L); } finally { veil(false); } this.pin(); mark(); };
    const go = async (N, draw) => {
      there(true); this.sound = quiet; this.burst(z, n, .2, X(), { wall: !!b, person: 0, fires: 2, trails: 2, glass: 26 }); if (b) this.do('glass', 'hit', { p: z, n, r: .8, v: 3, seed: 1 });
        const S = ['beam', 'shell', 'meteor', 'breath'].map(kind => this.streak?.ray({ a: mad(mad(z, up, 3), n, 1), b: mad(z, n, 1), r: .05, kind })), m = this.streak?.melt({ w: .1 }), g = this.floor(mad(z, n, 2), 30), bb = this.breath,
        y = g ? [z[0] + n[0] * 2, z[1] + n[1] * 2, g.z] : z; for (const q of [0, .2, .4]) m?.to(mad(y, [1, 0, 0], q), up, .1);
      if (bb) { bb.u.uC.value.set(...mad(z, n, 1)); bb.u.uR.value = .05; bb.m.visible = true; } this.do('streak', 'crack', { p: y, n: up, ray: (o, d, q) => map.col.ray(o, d, q), size: 1, seed: 1, w: .01 }); there(false); for (let i = 0; i < N; i++) { there(true); this.update(1 / 60, 1 / 60);
        post.flash.set(0, 0, 0); if (draw.includes(i)) { map.sky.sun.shadow.needsUpdate = true; post.out = out; try { post.render(scene, c2, 1 / 60); } finally { post.out = null; } if (i > 2 && !this.low) this.mirror(scene, c2); this.pin(); map.sky.sun.shadow.needsUpdate = true; } there(false);
        if (draw.includes(i)) await wait(0, 1); else if (i % 3 === 0) await wait(); if (!draw.length && (i === 2 || i === 10)) await pre(); } for (const q of S) q?.stop();
    }, s0 = this.shake.on, I = this.rooms?.inside, end = () => { const K = this.peek?.on.filter(z => z.on); this.reset(); if (K) this.do('peek', 'back', K); this.shake.on = s0; this.t = 0; this.last = null; post.flash.set(0, 0, 0); };
    try {
      this.hot = true; if (I) I.still = true; c2.position.set(...mad(mad(z, n, 10), up, 1.5)); c2.lookAt(...z); c2.updateMatrixWorld(); passes(); await pre(); await go(26, []); T_('用意');
        await pre(); fresh.forEach(o => { o.visible = true; }); T_('計算プログラム'); end();
        // ふだん画面に出ている物も、煙と重ねるときは別の描画面に描くので、GPU の組み立てが材質ごとにもう 1 回要る。まとめて行うと数秒止まるので、少しずつ済ませておく
        if (!post.S) { this.renderer.getDrawingBufferSize(post.sz); post.alloc(post.sz.x, post.sz.y); }      // 軽い画質では、初めの演出まで描画面が無い
        { const M = new Set(), L = []; scene.traverseVisible(o => { if (!o.isMesh || /^fx_/.test(o.name)) return; const k = [o.material].flat().map(m => m.userData.view ? m.customProgramCacheKey() : m.uuid).join() + (o.isInstancedMesh ? 'i' : '') + (o.isSkinnedMesh ? 's' : '') + o.castShadow + Object.keys(o.geometry.attributes); if (!M.has(k)) { M.add(k); L.push(o); } });
          for (let i = 0; i < L.length; i += 2) { await this.touch([L.slice(i, i + 2)]); } } T_('ふだんの物');
        await nap(); await go(26, [0, 2, 5, 11, 25]); end(); T_('描く');
      { const L = []; scene.traverse(o => { if (o.isInstancedMesh && /^fx_/.test(o.name)) L.push(o); }); for (const e of this.flora?.S || []) if (e) L.push(e.w.o, e.c0.o, e.c1.o);
        if (this.collapse?.seed) L.push(this.collapse.seed); for (let i = 0; i < L.length; i += 3) await this.touch([L.slice(i, i + 3)]); } T_('並べる物');
    } finally { veil(false); this.hot = false; if (I) I.still = false; this.cam = cam; this.sound = snd; } map.update(0, cam); map.sky.sun.shadow.needsUpdate = true; post.force = true; try { post.render(scene, cam, 1 / 60); } finally { post.force = false; } T_('最後'); tw.部屋 = b ? b.made : -1;
  }
  // 部品を呼ぶ。無ければ何もしない。誤りは 1 度だけ知らせて、演出は続ける
  do(o, k, ...a) { const q = this[o]; if (!q || !q[k]) return; try { const r = q[k](...a); if (r?.catch) r.catch(e => this.oops(o + '.' + k, e)); return r; } catch (e) { this.oops(o + '.' + k, e); } }
  oops(k, e) { const q = k + e.message; if (this.er.has(q)) return; this.er.add(q); console.error(k, e); }

  // ── 時間と予定
  get speed() { return this._v; } set speed(v) { this._v = v; if (v > 0) this.sound?.wake?.(); this.onspeed?.(); }
  tick(dt) { this.k += (this._v - this.k) * (1 - Math.exp(-dt / .055)); if (Math.abs(this.k - this._v) < .004) this.k = this._v; return dt * this.k; }
  at(w, f) { const t = this.t + w, Q = this.Q; let i = Q.length; while (i > 0 && Q[i - 1][0] > t) i--; Q.splice(i, 0, [t, f]); }
  each(f) { const t0 = this.t, r = { f, t0, a: 0 }; this.run.push(r); return r; }                                     // f(dt, 始まってからの秒) が true を返すまで続ける
  // 仕事は頼んだ順に行う。壁を割る計算（cut.later）を待つ間は、次へ進まない。1 コマに使う時間が 5 ms に届くまでは続ける
  work() {
    const t0 = performance.now(), J = this.jobs, C = this.cut; for (let k = 0; k < 12; k++) {
      if (C?.bq.length) { let r = false; const q = C.bq[0]; try { r = C.turn(); } catch (e) { if (C.bq[0] === q) C.bq.shift(); this.oops('割る', e); } if (!r) return; } else if (J.length) { this.jk = 0; try { J.shift()(); } catch (e) { this.oops('仕事', e); } } else break;
      if (performance.now() - t0 > 5) break; } this.jk = 0; }
  next(f) { this.jobs.splice(this.jk++, 0, f); }      // いま頼まれている仕事より先に行う（続けて呼べば、呼んだ順）
  job(f) { this.jobs.push(f); }                                                                                       // 重い計算は、1 コマに 1 つずつ
  async ready() { while (this.pre || this.pq.length) { this.pump(); await new Promise(r => setTimeout(r, 4)); } }
  pump() { if (this.pre || !this.pq.length) return; const f = this.pq.shift(); let r; try { r = f(); } catch (e) { this.oops('用意', e); } if (r?.then) { const g = this.gen;
    this.pre = r.catch(e => this.oops('用意', e)).finally(() => { if (g === this.gen) this.pre = null; }); } }
  update(s, dt) {
    this.pump(); this.t += s; const t = this.t; this.work();
    while (this.Q.length && this.Q[0][0] <= t) { const [, f] = this.Q.shift(); try { f(); } catch (e) { this.oops('台本', e); } }
    if (s > 0) { const L = this.run; this.run = []; const K = L.filter(r => { r.a += s; try { return !r.f(s, r.a); } catch (e) { this.oops('続き', e); return false; } }); this.run = K.concat(this.run); }
      this.dustN = Math.max(0, this.dustN - s * 46);
    if (this.phys?.moving !== false) this.do('phys', 'step', s); this.do('collapse', 'update', s); this.do('glass', 'update', s); this.do('rooms', 'update', s, this.cam); if (this.any && !this.hot) this.do('rooms', 'under', this.P); if (!this.hot) this.do('peek', 'step'); this.do('flora', 'update', s, this.cam);
      this.marks(s); this.do('smoke', 'update', s, this.cam, this.map); this.do('sparks', 'update', s, this.cam, this.map); this.do('shock', 'update', s, this.cam); this.do('streak', 'update', s); this.do('breath', 'update', s); this.do('halo', 'update', this.cam, this.smoke, this.hot); this.sway();
      this.do('sound', 'update', s, this.cam, this._v ? this.k : 0);
  }

  // ── 小さな道具
  floor(p, dn = 60) { return this.map.col.floor(p[0], p[1], p[2] + .6, dn); }
  hits(p, d, m) { return this.map.col.ray(O(p), O(d), m); }
  eye() { return this.cam.position.toArray(); }
  sees(p) { const e = this.eye(), d = sub(p, e), l = len(d); this.cam.getWorldDirection(this.nz); const f = dot(unit(d), this.nz.toArray()), h = l > 3 && this.hits(e, unit(d), l - 2.5);
    return sm(-.2, .6, f) * (h && !h.tree ? .35 : 1); }
  flash(p, w = 1) { const S = this.post; if (!S) return; const k = 1.15 * CALM * Math.min(1.15, 24 * Math.sqrt(w) / (dist(p, this.eye()) + 5)) * this.sees(p), f = S.flash; if (k < f.x) return;
    S.flashAt = (this.fv ||= new T.Vector3()).set(...p); f.set(k, k * .92, k * .76); }
  light(o) { return this.do('smoke', 'light', o); }
  dark() { const k = this.map.sky; return !!k.dark || k.el < 8; }      // 小さな火の光が、まわりに映って見える暗さか（日なたでは埋もれて見えないのに、画素ごとの計算は同じだけ重い）
  puff(o) { this.do('smoke', 'puff', o); }
  matOf(i) { const s = i >= 0 && (this.cut?.src?.(i) || this.map.col.from(i)); if (!s) return 'conc';
    const a = s.st ? s.st.M : s.o?.geometry.attributes.aMat?.array, v = (s.st ? s.st.I : s.o?.geometry.index?.array)?.[s.t * 3], m = a && this.map.J.mats[a[v * 2]] || '';
    return /wood|plank/.test(m) ? 'wood' : /brick/.test(m) ? 'brick' : /steel|alu|galv|iron|metal/.test(m) ? 'steel' : /asph/.test(m) ? 'asph' : /soil|lawn|grass|sand|gravel|dirt|mulch/.test(m) ? 'soil' : /tile/.test(m) ? 'tile' : 'conc'; }

  // ── カメラの揺れ。届く時刻は距離で遅れ、強さも距離で決まる。ゆっくり大きい揺れと、細かい震えを重ねる
  jolt(p, w = 1, t = 1.5, air = false) { const d = p ? dist(p, this.eye()) : 0, a = Math.min(1.25, w * 17 / (d + 9)) * CALM;
    if (a > .015) this.sk.push({ t0: this.t + d / (air ? 340 : 900), a, t: t * (.8 + .35 * Math.sqrt(w)), s: this.sk.length * 7.3 + w * 3.1 }); if (this.sk.length > 24) this.sk.shift(); }
  sway() {
    const K = this.shake, p = K.p, r = K.r; p[0] = p[1] = p[2] = r[0] = r[1] = r[2] = 0; if (!this.sk.length) { K.on = false; return; }
      const t = this.t, N = (q, s) => (Math.sin(q * 6.283 + s) + .55 * Math.sin(q * 10.91 + s * 2.3) + .3 * Math.sin(q * 17.3 + s * 3.7)) / 1.4; let g = 0;
    this.sk = this.sk.filter(s => { const u = t - s.t0; if (u < 0) return true; if (u > s.t * (s.hold ? 1 : 3.2)) return false;
      const e = s.hold ? Math.min(1, u * 1.2, (s.t - u) / 1.5) : Math.exp(-u / (s.t * .55)), f = s.hold ? e * .8 : Math.exp(-u / (s.t * .22)), a = s.a, h = s.a * f * .5; g += a * e;
      p[0] += a * e * .050 * N(u * 1.5, s.s); p[1] += a * e * .050 * N(u * 1.3, s.s + 2); p[2] += a * e * .060 * N(u * 1.9, s.s + 4) + h * .016 * N(u * 9.1, s.s);
      r[0] += a * e * .0125 * N(u * 1.7, s.s + 6) + h * .0085 * N(u * 9.7, s.s + 1); r[1] += a * e * .0085 * N(u * 1.4, s.s + 8) + h * .0055 * N(u * 8.3, s.s + 3);
      r[2] += a * e * .0120 * N(u * 1.1, s.s + 9) + h * .0035 * N(u * 7.9, s.s + 5); return true; });
    const m = g > 1.3 ? 1.3 / g : 1; for (let i = 0; i < 3; i++) { p[i] *= m; r[i] *= m; } K.on = true;
  }

  // ── 焦げ（k > 0）と積もったほこり（k < 0）。24 個まで。あふれたら、目立たないものから手放す
  mark(p, r, k, t = .3, w = 0) {      // 画素ごとに全部を数えるので、もう焦げている範囲に入る物は足さず、10 個を超えたら近い物とまとめる
    const M = this.mk, same = m => Math.sign(m.k) === Math.sign(k), had = M.find(m => same(m) && Math.abs(m.k) >= Math.abs(k) * .75 && dist(m.p, p) + r * .55 < m.r1); if (had) return had;
    if (M.length >= (this.low ? 7 : 10)) { const q = M.filter(m => same(m) && dist(m.p, p) < (m.r1 + r) * .75).sort((a, b) => dist(a.p, p) - dist(b.p, p))[0];
      if (q) { q.r1 = Math.min(q.r1 * 1.35, dist(q.p, p) + Math.max(r, q.r1 * .6)); q.k = Math.sign(k) * Math.max(Math.abs(k), Math.abs(q.k)); return q; } let j = 0;
      M.forEach((m, i) => { if (m.r1 * Math.abs(m.k) * (m.k < 0 ? .3 : 1) < M[j].r1 * Math.abs(M[j].k) * (M[j].k < 0 ? .3 : 1)) j = i; }); M.splice(j, 1); }
    const m = { p: [...p], r: r * .55, r1: r, k, t, a: -w }; M.push(m); return m;
  }
  marks(dt) { const M = this.mk, P = U.uBnP.value, K = U.uBnK.value; let n = 0; for (const m of M) { m.a += dt; const u = cl(m.a / m.t); if (m.a <= 0) continue;
    m.r += (m.r1 * (.55 + .45 * Math.sqrt(u)) - m.r) * Math.min(1, dt * 12 + (dt ? .02 : 0)); P[n].set(m.p[0], m.p[1], m.p[2], Math.max(.05, m.r)); K[n++] = m.k * Math.sqrt(u); } U.uBnN.value = n; }

  // ── 塊が強く当たった所: 音と、小さな土ぼこり
  hit(h) { const e = h.m * h.v * h.v; this.sound.rubble({ p: h.p, m: h.m, v: h.v, mat: h.mat }); const ca = this.calm || 1; if (e < 25 || this.dustN > 26 * ca) return; const D = this.hd ||= [];
    while (D.length && this.t - D[0][1] > .5) D.shift(); if (D.some(q => dist(q[0], h.p) < 1.6)) return; D.push([h.p, this.t]); this.dustN += 1; const r = cl(.16 + Math.cbrt(e) * .055, .2, 1.5), kr = this.clr && this.t - this.clr[1] < 9 && dist(h.p, this.clr[0]) < 13 ? .42 : 1;      // 本物の室内が見える穴のまわりでは、土ぼこりを薄くする
    this.puff({ kind: 'puff', p: mad(h.p, [0, 0, r * .4]), r, t: (1.1 + r * 1.5) * (kr < 1 ? .75 : 1), v: [0, 0, .5], out: .8, rise: .25, n: r > .6 ? 2 : 1, spread: r * .5, grow: 1.4, col: DUST[h.mat] || DUST.conc,
    dens: cl(.22 + r * .22, 0, .6) * ca * kr }); if (e > 4e4) this.jolt(h.p, cl(e / 6e5, .04, .5), .6); }
  // 部品から届く、煙と音の頼み
  // 崩れる棟のほこり: 粉の色を日なたの雲より暗く黄みがかった灰色にし、丸い綿に見えないよう、散らして薄くする
  puffs(o) { for (const q of Array.isArray(o) ? o : [o]) { const c = q.col;
    this.puff(q.kind === 'air' ? q : { ...q, col: c && [c[0] * .66, c[1] * .61, c[2] * .54], tone: .22, dens: (q.dens ?? 1) * (q.kind === 'puff' && q.r < 2 ? .72 : .92),
    spread: (q.spread || 0) * (q.r < 2 ? 1.7 : 1.15) }); } }
  // 足元の地面の高さの差のぶん、下り（上り）ながら進ませる。行き先 = 速さ ÷ なじむ早さ
  slope(o) { const v = o.v, l = Math.hypot(v[0], v[1]); if (l < 1.5) return o;
    const k = o.drag || 1.1, a = this.floor([o.p[0], o.p[1], o.p[2] + 1.6], 12), b = this.floor([o.p[0] + v[0] / k, o.p[1] + v[1] / k, o.p[2] + 1.6], 14);
    return a && b && b.z < a.z + 1 ? { ...o, p: [o.p[0], o.p[1], Math.min(o.p[2], a.z)], v: [v[0], v[1], v[2] + cl(b.z - a.z, -9, 1) * k] } : o; }
  noise({ kind = 'rubble', delay = 0, ...o }) { const S = this.sound; if (kind === 'rumble' || kind === 'groan') { const h = S[kind](o); this.at((o.t || 4) + delay, () => h.stop(1.2));
    } else S[kind === 'conc' ? 'crack' : kind === 'boom' && o.power < .5 ? 'snap' : kind]?.({ ...o, delay }); }
  // 切れた電線や灯具の火花
  spark({ p, n = [0, 0, -1], k = .6 }) { this.do('sparks', 'burst', { p, n: 70 * k, kind: 'spark', v: [1.5, 7], spread: 1.2, dir: n, life: [.3, 1] });
    this.light({ p, c: [.8, .9, 1], i: 1.3 * k, r: 9, b: .25, t: .09 }); if (dist(p, this.eye()) < 30) this.sound.crack({ p, size: .12, mat: 'steel' }); }
  leaf(k, o) { if (k === 'crack') { if (o.mat === 'steel') this.sound.rubble({ p: o.p, m: 40, v: 8, mat: 'steel' }); else this.sound.crack({ p: o.p, size: o.size, mat: 'wood' });
    } else if (k === 'leaves') this.sound.leaves({ p: o.p, size: o.size }); else if (k === 'fall') { this.sound.leaves({ p: o.p, size: o.size }); this.sound.rubble({ p: o.p, m: o.m || 200, v: 5, mat: 'wood' });
    this.jolt(o.p, .10 * o.size, .5); if (this.dustN < 24) { this.dustN += 2; this.puff({ kind: 'crawl', p: o.p, r: 1.2 + o.size * .8, t: 3, col: DUST.soil, dens: .3, n: 2, spread: o.size });
    } } else if (k === 'fire') this.flame(o.p, { s: o.size || 1, t: o.t || 14, smoke: o.smoke === false ? 0 : 1 }); else if (k === 'hit') this.hit(o);
    else if (k === 'glass') { this.sound.glass({ p: o.p, n: o.n, power: o.power });
    this.do('sparks', 'burst', { p: o.p, r: o.r, n: this.low ? 120 : 320, kind: 'grit', v: [2, 5 + 7 * o.power], spread: 1.9, dir: [0, 0, .5], size: [.008, .028], life: [2.5, 5], color: [.72, .84, .80] }); } }

  // ── 近くの人: 爆風で飛ばされて、起き上がる
  person(p, w, D = 18) { const P = this.P; if (P.fly) return; const c = [P.p.x, P.p.y, P.p.z + 1], v = sub(c, p), d = len(v), R = D * w; if (d > R) return;
    const h = d > 1.5 && this.hits(mad(p, unit(v), .6), unit(v), d - 1), k = (1 - d / R) * (h && !h.tree ? .3 : 1); if (k < .10) return;
    this.at(d / 190, () => { const l = Math.hypot(v[0], v[1]) || 1, a = 3 + 10 * k * Math.min(1.4, Math.sqrt(w)), x = v[0] / l, y = v[1] / l; P.v.set(x * a, y * a, 2.4 + 4.6 * k); P.on = false; P.p.z += .05;
    const t = this.knock?.([x, y, .5], k); P.down = Math.max(P.down || 0, t > 0 ? t : 2.1 + 1.3 * k); }); }

  // 飛んできた塊が体に当たった: 重くて速いほど、強くはじかれる
  struck({ v, m }) { const P = this.P, l = Math.hypot(v[0], v[1]), k = cl(m * Math.hypot(l, v[2]) / 900); if (P.fly || P.down > 0 || k < .10) return; const x = v[0] / (l || 1), y = v[1] / (l || 1);
    P.v.set(x * (1.5 + 6 * k), y * (1.5 + 6 * k), 1 + 2.4 * k); P.on = false; P.p.z += .03; const t = this.knock?.([x, y, .3], k); P.down = Math.max(P.down || 0, t > 0 ? t : 1.5 + 1.2 * k); }

  // 揺れに足を取られて転ぶ
  trip(a) { const P = this.P; if (P.fly || P.down > 0) return; const x = Math.cos(a), y = Math.sin(a); P.v.set(x * 1.5, y * 1.5, .7); P.on = false; P.p.z += .02; const t = this.knock?.([x, y, .1], .1);
    P.down = t > 0 ? t : 2; }

  // ── 燃える所: 炎・黒煙・明かり・熱のゆらぎ・火の粉・音。s = 炎の太さ（m）
  flame(p, { s = 1, t = 16, smoke = 1, dir = [0, 0, 1], delay = 0, tag, light = 1, hold = .62 } = {}) {
    if (delay > 0) { this.at(delay, () => this.flame(p, { s, t, smoke, dir, tag, light, hold })); return; } const L = this.fl, near = L.find(f => dist(f.p, p) < (f.s + s) * .45);
      if (near) { near.t = Math.max(near.t, near.a + t); near.s1 = Math.max(near.s1, s); return near; }
      if (L.length >= (this.low ? 8 : 16)) { const q = L.slice().sort((a, b) => a.s * (1 - a.a / a.t) - b.s * (1 - b.a / b.t))[0]; q.t = Math.min(q.t, q.a + 1.2); if (L.length >= 22) return; }
    const q = Math.sqrt(s), up = dir[2] > .8, F = { p: [...p], s, s1: s, t, a: 0, tag, ph: p[0] * 3.1 + p[1] * 1.7, k: 0 }, S = this.smoke; L.push(F); const j = [], jf = [];
    if (S) { F.fk = !!S.K?.flame; const fd = up ? [0, 0, 1] : [dir[0] * .7, dir[1] * .7, .9], sd = up ? [Math.cos(F.ph), Math.sin(F.ph), 0] : unit(cross(dir, [0, 0, 1]));
      if (F.fk) for (const [o, k] of s > .9 ? [[0, .60], [.62, .40], [-.55, .34]] : [[0, .62]]) jf.push(S.jet({ kind: 'flame', p: mad(p, sd, o * s), r: s * k, dir: fd, heat: 1 }));
      else jf.push(S.jet({ kind: 'air', p: mad(p, [0, 0, s * .35]), r: s * .60, rate: 8, t: .80 * q, dir: [dir[0] * 2.4 * q, dir[1] * 2.4 * q, (1.2 + dir[2]) * 1.1 * q], cone: .22, rise: 2.9 * q,
      spread: s * .34, vary: .38, heat: 1, dens: .75, wind: .5, col: [.05, .045, .04] }));
      if (smoke && s < .8) j.push(S.jet({ kind: 'puff', p: mad(p, [0, 0, s * 1.6]), r: s * .5, rate: 7, t: 3.4, dir: [0, 0, 1.6], cone: .1, rise: 1.4, spread: s * .15, col: [.16, .155, .15], dens: .34 * smoke,
      grow: 3.4, wind: 1 })); else if (smoke) j.push(S.jet({ kind: 'rise', p: mad(p, [dir[0] * s, dir[1] * s, s * 2]), r: s * 1.15, rate: 2.2 * smoke, t: 7.5, dir: [dir[0] * 1.5, dir[1] * 1.5, 2.2 * q],
      cone: .12, rise: 1.7 + .6 * q, spread: s * .4, col: [.085, .08, .075], dens: .62, grow: 1.7 }));
      F.l = (this.dark() || s > 1.1 && L.filter(f => f.l).length < 2) && this.light({ p: mad(p, [0, 0, s * .8]), c: [1, .47, .15], i: .9 * light, r: 10 + s * 11, b: s * .55, t: 1e6, fade: 0 }); }
    F.j = j; F.e = this.do('sparks', 'jet', { kind: 'ember', p: mad(p, [0, 0, s * .5]), rate: 9 * s, v: [.6, 2.4], spread: .7, r: s * .4, life: [1.4, 4] });
      if (s > .7) F.h = this.do('shock', 'haze', { p: mad(p, [0, 0, s * .8]), r: s * .9, h: s * 4.2, k: .8 }); F.n = L.length < 10 ? this.sound.fire({ p, r: s }) : null;
    F.off = () => { for (const x of [...j, ...jf]) x.stop(); F.e?.stop?.(); F.h?.stop?.(); F.n?.stop?.(1.2); if (F.l) F.l.t = 0; this.fl = this.fl.filter(x => x !== F); };
    this.each((dt, a) => { F.a = a; if (a > F.t) { F.off(); return true; } const k = F.k = sm(0, .5, a) * (1 - sm(hold, 1, a / F.t)); F.s += (F.s1 - F.s) * Math.min(1, dt * .8);
      jf.forEach((x, i) => x.power(k * (i ? .82 + .18 * Math.sin(a * (1.7 + i) + F.ph * i) : 1))); j[0]?.power(.35 + .65 * k); F.n?.power(k);
      if (F.l) F.l.i = .9 * light * k * (.80 + .16 * Math.sin(a * 11.3 + F.ph) + .12 * Math.sin(a * 23.7 + F.ph * 2.1) + .08 * Math.sin(a * 5.1)); }); return F;
  }
  // 地を這う低い火（高さ .2〜.8 m）: 焦げた縁に沿って、とぎれとぎれの帯になって燃え、風下へ傾き、少しずつ外へ広がって消える
  creep(p, { R = 5, N = 16, t = 13, delay = 0, light = .5, seed = 1, smoke = 1 } = {}) {
    if (delay > 0) { this.at(delay, () => this.creep(p, { R, N, t, light, seed, smoke })); return; } const S = this.smoke, r = rng(seed * 31 + 5), up = [0, 0, 1], a0 = r() * 6.283, L = [];
      N = Math.min(this.low ? Math.ceil(N * .5) : N, 46 - (this.nc ||= 0)); if (!S?.K?.flame || N < 2) return; const w = S.wind;
    for (let i = 0; i < N; i++) {
      const a = a0 + i % 3 * 2.1 + (r() + r() - 1) * .95, l = R * (.84 + .30 * r()), u = [Math.cos(a), Math.sin(a), 0], s = .07 + .17 * r() ** 1.7, d = r() * 2.4, T_ = t * (.35 + .65 * r()),
        g = this.floor(mad(mad(p, u, l), up, .3), 3); if (!g || Math.abs(g.z - p[2]) > 1.8 || this.hits(mad(p, up, .7), u, l)) continue;
      const q = [p[0] + u[0] * l, p[1] + u[1] * l, g.z], j = S.jet({ kind: 'flame', p: q, r: s, dir: [w.x * .30 + (r() - .5) * .2, w.y * .30 + (r() - .5) * .2, 1], heat: .95 }); j.power(0);
        L.push({ j, p: q, u, d, t: T_, v: .015 + .03 * r(), ph: r() * 9 });
    } if (!L.length) return; this.nc += L.length; const l = this.dark() && this.light({ p: mad(L[0].p, up, .5), c: [1, .45, .13], i: 0, r: 7 + R * 2, b: .35 + R * .10, t: 1e6, fade: 0 }),
      n = R > 2 ? this.sound.fire({ p, r: .5 }) : null, m = smoke ? S.jet({ kind: 'puff', p: mad(L[0].p, up, .5), r: .45, rate: 1.5 + N * .16, t: 3.6, dir: [0, 0, .9], cone: .15, rise: 1.2,
      spread: Math.min(3, R * .6), col: [.30, .29, .27], dens: .20, grow: 3, wind: 1 }) : null;
    this.each((dt, a) => { let on = 0, any = false; for (const f of L) { if (!f.j) continue; const u = (a - f.d) / f.t; if (u >= 1) { f.j.stop(); f.j = null; this.nc--; continue; } any = true;
      if (u <= 0) continue; on++; f.p = mad(f.p, f.u, f.v * dt); f.j.move(f.p); f.j.power(sm(0, .12, u) * (1 - sm(.5, 1, u)) * (.72 + .28 * Math.sin(a * 2.3 + f.ph))); } const k = Math.min(1, on / 5);
      if (l) l.i = light * k * (.85 + .12 * Math.sin(a * 9.1) + .08 * Math.sin(a * 21.7)); n?.power(k * .7); m?.power(k); if (any) return; if (l) l.t = 0; n?.stop?.(1); m?.stop(); return true; });
  }
  // くすぶる煙だけが、しばらく上がる
  smolder(p, { s = 1.4, t = 22, col = [.16, .155, .15], dens = .5, dir = [0, 0, 1.6] } = {}) { const S = this.smoke; if (!S) return;
    const j = S.jet({ kind: 'rise', p, r: s, rate: 1.7, t: 8, dir, cone: .15, rise: 1.6, spread: s * .5, col, dens, grow: 1.9 });
    this.each((dt, a) => { j.power(1 - sm(.4, 1, a / t)); if (a > t) { j.stop(); return true; } }); }
  // 煙の尾を引いて飛ぶかけら。落ちた所に、小さな火か土ぼこりを残す
  hurl(p, v, { s = .28, t = 4, fire = false, col = [.12, .115, .11], heat = 0 } = {}) {
    if ((this.nh ||= 0) >= (this.low ? 6 : 14)) return; this.nh++;
      const S = this.smoke, q = { p: [...p], v: [...v] }, j = S?.jet({ kind: 'puff', p, r: s, rate: cl(len(v) / (s * 2.6), 9, this.low ? 15 : 26), t: 1.55, dir: [0, 0, .25], cone: .4, spread: s * .2, col,
      dens: .62, grow: 2.4, vary: .3, wind: .7, fade: [.03, .30] }), h = fire && S?.jet({ kind: 'air', p, r: s * .8, rate: 20, t: .34, dir: [0, 0, .3], heat: 1, vary: .3, dens: .7 }),
      e = this.do('sparks', 'jet', { kind: fire ? 'ember' : 'grit', p, rate: fire ? 55 : 14, v: [.2, 1.6], life: [.5, 1.6] });
    this.each((dt, a) => { q.v[2] -= 9.8 * dt; const k = Math.exp(-.22 * dt); q.v = mul(q.v, k); const n = mad(q.p, q.v, dt), l = dist(n, q.p), c = l > 1e-4 && this.hits(q.p, unit(sub(n, q.p)), l + .1);
      q.p = n; j?.move(n); h?.move?.(n); e?.move?.(n); j?.power(1 - sm(.55, 1, a / t)); if ((c && !c.tree) || a > t) { this.nh--; j?.stop(); h?.stop?.(); e?.stop?.();
      if (c) { this.sound.rubble({ p: n, m: 14, v: len(q.v), mat: 'conc' }); this.puff({ kind: 'puff', p: mad(n, [0, 0, .2]), r: .5, t: 1.6, n: 2, spread: .3, out: 1, col: DUST.soil, dens: .35, grow: 1.5 });
      if (fire) this.flame(mad(n, c.n, .05), { s: .32 + s * .5, t: 7, smoke: .5, light: .7 }); } return true; } });
  }

  // ── 壁や地面を割って、塊を飛ばす。jet = 塊を押し出す向きの割合（1 = 面の外へ、-1 = 奥へ）
  crack(c, n, r, o = {}) {
    // 本物の室内の前では、棟の壁と室内を 2 コマに分けて割る（いちどに割ると、撃った瞬間に引っかかる）。家具を飛ばすのは、室内の床まで割れたあと
    if (r > 1.5 && this.rooms?.realAt?.(c, n)) { const v = s => s.tag === 'room'; this.job(() => this.crack_(c, n, r, { ...o, size: Math.max(o.size || 0, r * .21), debris: 0, only: v, then: null })); return this.crack_(c, n, r, { ...o, room: 0, only: s => !v(s) }); }
    return this.crack_(c, n, r, o); }
  // 割る計算は別の処理（Worker）で行う。できたら穴をあけ、塊は 1 コマに 5 ms ずつ飛ばす。then(結果) は、割れたあとに呼ぶ
  crack_(c, n, r, o) { if (this.cut) this.next(() => this.crack1_(c, n, r, o)); }
  crack1_(c, n, r, { only = null, depth = 1.1, size, seed, v = 9, jet = 1, up = 2.5, from = null, spin = 5, debris = 1, mat = 'conc', room = 1, then } = {}) {
    const nb = this.phys?.B?.size || 0; if (nb > 90) size = Math.max(size || 0, .48 + Math.min(.24, (nb - 90) * .002));      // 動いている塊が多いときは、少し粗く割る（粗すぎると、壁が薄い板に見える）
    this.cut.later({ c, n, r, depth, size, seed, only }, b => { const q = rng(seed + 5), o = from || mad(c, n, -r * .45 * Math.sign(jet || 1));
      this.do('streak', 'erase', c, r * .97); if (b.furn?.length) this.do('flora', 'toss', b.furn, { p: o, r: r * 2.4, power: v / 9 });
    // 穴にかかった窓は砕け、穴のふちからは、しばらくかけらがこぼれる
    if (b.glass?.length) { this.do('glass', 'hit', { p: c, n, r, v: Math.max(3, v * .6), seed }); this.do('cut', 'drop', b.glass); }
      if (debris && r > 1.2 && b.edge?.length) this.do('phys', 'crumble', { edge: b.edge, count: Math.round((this.low ? 40 : 90) * debris), seed });
    // それでも多いときは、大きい順に残し、小さい物は細かな破片にして消す（消さないと、割れたのにもとの所に浮いたまま残る）。前に割れて、もう動いている塊は残す
    let L = b.pieces, D = []; if (nb > 90 || (this.low && L.length > 24)) { const k = nb > 90 ? Math.max(8, Math.round(36 - (nb - 90) * .25)) : 24, x = L.length - k; if (x > 0) { const A = L.slice().sort((a, b) => (b.mass || 0) - (a.mass || 0)); L = A.filter((p, i) => i < k || p.b); D = A.filter((p, i) => i >= k && !p.b);
      this.do('phys', 'debris', { p: mad(c, n, .2), n: mul(n, Math.sign(jet) || 1), count: Math.min(this.low ? 40 : 110, x * 6), size: [.06, .19], v, spread: .9, kind: mat, seed: seed + 21 }); } }
    const fly = pc => { const d = sub(pc.c, o), l = len(d) || 1, e = cl(1.25 - dist(pc.c, c) / (r * 1.25), .12, 1), s = v * e / (1 + Math.pow((pc.mass || 40) / 260, .55)) * (.65 + .7 * q()),
      f = q() < .24 ? -.45 : 1; this.do('phys', 'add', pc, { v: [(d[0] / l * .8 + n[0] * jet * .9 * f) * s + (q() - .5) * 1.4, (d[1] / l * .8 + n[1] * jet * .9 * f) * s + (q() - .5) * 1.4,
      (d[2] / l * .55 + n[2] * jet * .9) * s + up * e * (.4 + q())], w: [0, 0, 0].map(() => (q() - .5) * 2 * spin * e) }); };
    let i = 0; const some = () => { const t0 = performance.now(); while (i < L.length && performance.now() - t0 < 5) fly(L[i++]); while (i >= L.length && D.length && performance.now() - t0 < 5) this.do('cut', 'erase', D.pop()); if (i < L.length || D.length) { this.jk = 0; this.next(some); } }; this.next(some);
    if (debris) for (const [k, u] of [[1, 1], [-1, .35]]) this.do('phys', 'debris', { p: mad(c, n, .15 * k), n: mul(n, k), count: Math.round((this.low ? 90 : 260) * r * r / 7 * debris * u), size: [.02, .11],
      v: v * 1.15, spread: .75, kind: mat, seed: seed + 9 * k });
      if (room && Math.abs(n[2]) < .6 && r > 1.2) this.next(() => this.do('rooms', 'blast', { p: c, n, r, power: cl(v / 13 * room, .1, 1.6), seed, out: jet < 0 ? .1 : .5 })); then?.(b); });
  }

  // ── 爆発ひとつ。p 中心、n 面の向き、w 大きさ（1 = 火の玉の半径 7.6 m）。どの演出もこれを使う
  burst(p, n, w, X, { wall = false, air = false, inside = false, minor = false, breach = !air, pit = !wall && !air, fires = 4, person = 1, glass = 60, trails = 6, dir = n, snd = 1, dust = 1, soot = 1 } = {}) {
    const q = Math.cbrt(w), r = X.k(1), R = 7.6 * q, g = air ? null : this.floor(p), low = g && p[2] - g.z < 3, G = g && [p[0], p[1], g.z], m = X.mat || 'conc', dc = DUST[m] || DUST.conc, up = [0, 0, 1],
      rnd = (a, b) => a + (b - a) * r(), rl = !air && this.rooms?.realAt?.(p, n) ? .45 : 1;      // rl: 本物の室内が見える穴では、煙を早く薄くする
    if (rl < 1) this.clr = [p, this.t];
    this.flash(p, inside ? w * .6 : minor ? w * .45 : w); this.sound.boom({ p, power: w * snd, seed: X.seed + this.gen }); this.jolt(p, w * (minor ? .55 : 1.1), 1.5 * q);
      if (!minor) this.jolt(p, w * .5, .7, true); this.do('shock', 'wave', { p, v: 340, r: 75 * q, power: w * (minor ? .5 : 1), dust: mul(dc, .85) }); if (person) this.person(p, q * person);
    // 火の玉と光。地面では足元から巻き上がり（煙の部品の、爆発ひとそろい）、壁では面の外へ、空中では四方へ吹き出す
    const full = !wall && !inside && !air, c1 = SOIL[m] || SOIL.conc, lp = inside ? p : mad(p, dir, R * .3);
    if (full) this.do('smoke', 'boom', { p: G || p, r: R, soil: c1, smoke: minor ? .4 : 1, dust: dust * (minor ? .5 : 1) });
    else {
      const F = R * (air ? 1 : inside ? .46 : .60), T_ = 3.3 * Math.sqrt(F / 5), N = air ? 8 : 6; this.puff({ kind: 'glow', p: lp, r: R * (inside ? 1.12 : 1.95), t: .13 * q, heat: 2, col: [1, .84, .60] });
        this.light({ p: lp, c: [1, .76, .45], i: 3, r: R * 9, b: R * .8, t: .28 * q });
        if (!minor || this.dark()) this.light({ p: mad(lp, up, R * .15), c: [1, .50, .17], i: 1.05, r: R * 7, b: R * .8, t: 2.1 * q });
      this.puff({ kind: 'air', p: air ? p : mad(p, dir, F * .72), r: F * 1.12, t: T_ * 1.15, ease: .74, v: air ? [0, 0, 1.5] : mad(mul(dir, 5 * q), up, 2.5) });
      for (let i = 0; i < N; i++) { const a = i / N * 6.283 + rnd(-.5, .5), s = air ? unit([Math.cos(a), Math.sin(a), rnd(-.8, 1)]) : unit(mad(mad(mul(dir, rnd(.5, 1.3)), up, Math.sin(a) * .9 + .25),
        cross(dir, up), Math.cos(a) * 1.1));
        this.puff({ kind: 'air', p: mad(p, s, F * rnd(.45, .95)), r: F * rnd(.42, .74), t: T_ * rnd(.75, 1.05), ease: .78, v: mul(s, rnd(5, 11) * q), delay: rnd(.01, .13) * q }); }
      if (low && !inside && wall) this.puff({ kind: 'fire', p: mad(G, dir, R * .5), r: R * .6, t: 3.4 * q, ease: .78, delay: .03 });
    }
    // 重い計算は、閃光のあとの各コマに 1 つずつ: 奥の部屋 → 壁 → 足元 → 窓 → 草木と、置いた物
    if (breach && !wall && n[2] > .6) this.under(p, n, 3.6 * q, X);
    if (breach && wall) { if (!inside) this.job(() => this.do('rooms', 'ensure', { p, n, r: 3.6 * q }));
      this.job(() => this.crack(p, n, 2.7 * q, { depth: 1.2, size: minor ? .44 : 0, seed: X.seed + 11, mat: m, v: 13 * q, from: inside ? p : mad(p, n, -.9), jet: inside ? 1 : .8 }));
      if (low && !inside) this.job(() => this.crack(mad(G, n, .8), g.n || up, 2.0 * q, { depth: .7, mat: 'soil', seed: X.seed + 12, v: 8 * q, up: 4 })); }
    else if (breach && g && low) { this.job(() => this.crack(G, g.n || up, 2.5 * q, { depth: .85 * q, size: minor ? .44 : 0, seed: X.seed + 13, mat: m, v: 9 * q, up: 5.5 * q, from: mad(G, up, -1.1 * q) }));
      if (!minor) this.job(() => { for (let i = 0, c = 0; i < 10 && c < 2; i++) { const a = i * .628 + X.seed % 7, d = [Math.cos(a), Math.sin(a), .12], h = this.hits(mad(p, up, .6), unit(d), 4.6 * q);
      if (h && !h.tree && Math.abs(h.n[2]) < .5) { const c0 = mad(mad(p, up, .6), unit(d), h.t), s = X.seed + 20 + i, k = dot(h.n, d) > 0 ? mul(h.n, -1) : h.n; c++; i += 3;
      this.job(() => this.do('rooms', 'ensure', { p: c0, n: k, r: 2.6 })); this.job(() => this.crack(c0, k, 1.9 * q, { seed: s, v: 9 * q, jet: -.8, from: p })); } } }); }
    if (glass) this.job(() => { if (this.glass) this.do('glass', 'blast', { p, r: glass * q, power: w, seed: X.seed }); else this.sound.glass({ p: mad(p, dir, 6), n: minor ? 3 : 9, power: .8, delay: .06 }); });
    this.job(() => { this.do('phys', 'blast', { p, r: 13 * q, J: 5200 * w }); this.do('flora', 'blast', { p, r: 34 * q, power: w });
      if (!minor || X.seed % 2) this.do('flora', 'burn', { p, r: 6.5 * q, power: w }); });
    // 火花・火の粉・砂つぶ
    const n1 = (this.low ? .4 : 1) * (minor ? .45 : 1), sd = X.seed;
      this.do('sparks', 'burst', { p: mad(p, n, .3), n: 620 * n1 * q, kind: 'spark', v: [8, 46 * q], spread: air ? 2 : 1.15, dir, life: [.25, 1.3], seed: sd + 1 });
      this.do('sparks', 'burst', { p: mad(p, dir, 1.5), r: R * .4, n: 420 * n1 * q, kind: 'ember', v: [3, 15 * q], spread: 1.7, dir: mad(dir, up, .6), life: [1.5, 6], delay: [.02, .5], seed: sd + 2 });
      if (!air) this.do('sparks', 'burst', { p: mad(p, n, .3), r: .8, n: 900 * n1 * q * dust, kind: 'grit', v: [4, 26 * q], spread: .9, dir: mad(dir, up, .5), size: [.006, .04], life: [3, 6], color: dc,
      seed: sd + 3 }); this.at(1.6, () => this.do('sparks', 'burst', { p: mad(p, up, R), r: R * 1.1, n: 260 * n1, kind: 'ash', v: [.5, 3], life: [5, 11], delay: [0, 3], seed: sd + 4 }));
    // 煙の尾を引く塊
    for (let i = 0; i < (minor ? Math.min(trails, X.seed % 3 ? 1 : 0) : trails);
      i++) { const a = r() * 6.283, s = unit(mad(mad(mul(dir, wall ? .9 : .15), [Math.cos(a), Math.sin(a), 0], wall ? .7 : .85), up, rnd(.35, 1.15)));
      this.hurl(mad(p, dir, .8), mul(s, rnd(13, 27) * q), { s: rnd(.18, .42) * q, fire: r() < .45, t: rnd(2.6, 4.4) }); }
    // 土と壁の粉（壁ぎわなら面に沿って上へも広がる）と、火の玉が冷めるころから塊がずれて上がっていく黒煙
    if (!full && !air && dust) {
      if (low) for (let i = 0; i < (minor ? 1 : 2); i++) this.puff({ kind: 'dust', p: [G[0] + rnd(-.3, .3) * R, G[1] + rnd(-.3, .3) * R, G[2] - .1], r: R * rnd(.5, .75), t: rnd(3.4, 4.6) * q, ease: .85,
        delay: rnd(.01, .05), col: c1, dens: .85 * dust }); if (low) for (let i = 0, N = minor ? 7 : rl < 1 ? 9 : 15; i < N;
        i++) { const a = i / N * 6.283 + rnd(-.15, .15), v = rnd(5, 10) * q, d = [Math.cos(a), Math.sin(a), 0]; if (wall && dot(d, n) < -.2) continue;
        this.puff({ kind: 'crawl', p: mad(G, d, R * .4), r: R * rnd(.28, .48), t: rnd(7, 11) * q * (rl < 1 ? .5 : 1), ease: .8, v: mul(d, v), delay: rnd(.04, .16), col: c1, dens: rnd(.55, .9) * dust * (rl < 1 ? .6 : 1), grow: .5 }); }
      if (wall) for (let i = 0; i < (minor ? 4 : 10); i++) { const a = r() * 6.283, s = unit(mad(mad(mul(n, rnd(.5, 1.3)), up, Math.sin(a) * .8), cross(n, up), Math.cos(a) * .9));
        this.puff({ kind: 'puff', p: mad(p, s, 1.2 * q), r: rnd(1, 2.1) * q, t: rnd(2.6, 5.2) * (rl < 1 ? .55 : 1), ease: .8, v: mul(s, rnd(5, 12) * q), drag: 2.2, delay: rnd(.02, .12), col: dc, tone: .2, dens: .72 * (rl < 1 ? .6 : 1), grow: 1.6 }); }
    }
    if (!full) for (let i = 0, N = Math.round((inside ? 10 : 15) * (minor ? .45 : 1) * rl); i < N; i++) { const u = i / N;
      this.puff({ kind: 'rise', p: air ? mad(p, [rnd(-.6, .6) * R, rnd(-.6, .6) * R, rnd(-.4, .9) * R], 1) : mad(mad(p, dir, rnd(.15, .6) * R), up, (u * 1.5 + rnd(-.2, .2)) * R * .8), r: R * rnd(.30, .56),
      t: rnd(7, 10.5) * q, ease: .85, delay: (.8 + 2.6 * r()) * q, rise: rnd(1.2, 2.6), v: [0, 0, 2.2], col: [.066, .063, .060], tone: .3, dens: rnd(.7, .95), grow: .8 }); }
    // 残る火と、くすぶり
    if (fires && !air && wall && this.rooms?.realAt?.(p, n)) this.at(.35, () => { this.low_(p, n, 2.7 * q, r).forEach((f, i) => this.flame(f, { s: i ? .42 : .62, t: rnd(9, 14), smoke: i ? 0 : .6, dir: up, delay: i * .4 }));
      this.spots(p, n, R * .75, 5, X, false).filter(f => { const k = dot(sub(f.p, p), n); return k > 1.2 && k < 4; }).slice(0, 2).forEach((f, i) => this.flame(f.p, { s: rnd(.26, .5), t: rnd(9, 16), dir: up, smoke: 0, delay: .3 + i * .5 })); });
    else if (fires && !air) this.at(.35, () => { const F = this.spots(p, n, R * .75, fires, X, wall);
      F.forEach((f, i) => { const in_ = wall && dot(sub(f.p, p), n) < 0;
      this.flame(f.p, { s: (in_ ? i ? rnd(.45, .95) : 1.25 : rnd(.26, .52)) * Math.min(1.5, q) * (minor ? .7 : 1), t: rnd(9, 20) * (i ? 1 : 1.5) * (minor ? .6 : 1), dir: in_ ? unit(mad(n, up, 1.6)) : up,
      smoke: i < 3 ? 1 : 0, delay: rnd(0, 1.2) }); });
      if (low && !inside) { const so = this.matOf(g.i) === 'soil';
        this.creep(G, { R: R * (minor ? .42 : so ? .70 : .52), N: minor ? 6 : so ? 20 : 9, t: minor ? 8 : so ? 17 : 11, delay: minor ? .3 : 1.1, seed: X.seed + 7 }); } });
        if (!air && !minor) this.at(3, () => this.smolder(mad(p, dir, .4), { s: 1.5 * q, t: rl < 1 ? 9 : 26, dens: rl < 1 ? .22 : .5, dir: mad(mul(dir, .8), up, 1.6) }));
    // 焦げと、降りつもるほこり
    if (soot && !air) { this.mark(p, (minor ? 3.8 : 7) * q, soot * 1.35, .3); if (!minor) { this.mark(G || p, 14 * q, m === 'soil' ? -.22 : -.30, 4.5, .8);
      if (wall) { this.mark(mad(p, up, 3.6 * q), 5.2 * q, 1.15, 1.8, .3); this.mark(mad(p, up, 7 * q), 4.4 * q, .8, 6, 1.2); } } } if (!minor) this.sound.rubble({ p, m: 900 * w, v: 9, n: 20, delay: .55 });
  }
  // 屋根を破ったとき: 下に本物の室内があれば、先に置き、続けて天井も抜く（屋根と天井の間があいているため）
  under(p, n, r, X) { if (!this.rooms?.realAt?.(p, n)) return; this.job(() => this.do('rooms', 'ensure', { p, n, r }));
    for (let i = 0; i < 2; i++) this.at(.10 + .07 * i, () => { const z = this.rooms.realAt(p, n), h = z && this.hits(mad(p, n, -.7), [0, 0, -1], 6); if (!h || h.tree || p[2] - .7 - h.t < z.z[0] + 3.2) return;
      if (!i) this.at(1, () => { const f = this.hits([p[0], p[1], p[2] - 4], [0, 0, -1], 16); if (f) this.do('rooms', 'blast', { p: [p[0], p[1], p[2] - 4 - f.t + .4], n: [0, 0, 1], r: 1.7, power: .5, seed: X.seed + 5, out: .7 }); }); /* 落ちてきた塊が、下のいすをはね飛ばす */
      this.job(() => this.crack([p[0], p[1], p[2] - .7 - h.t], [0, 0, 1], r * .72, { depth: 1.2, seed: X.seed + 51 + i, v: 5, up: 0, jet: -.6, debris: .6, mat: 'conc' })); }); }
  // 本物の室内が見える穴に残す火: 穴の両わきの床で低く燃やし、まん中をあける
  low_(p, n, R, r) { const t = cross(n, [0, 0, 1]), L = []; for (const s of r() < .5 ? [1, -1] : [-1, 1]) for (const [k, d] of [[1, .8], [.8, 1.6], [1.15, .3], [.6, .8]]) { const q = mad(mad(p, t, s * R * k), n, -d), h = this.hits(q, [0, 0, -1], 5);
    if (h && !h.tree && Math.abs(h.n[2]) > .5 && h.t > .15) { L.push([q[0], q[1], q[2] - h.t + .03]); break; } } return L; }
  // 火の残る場所: まわりの床と地面。壁に穴があいたなら、穴の奥の床から探す（炎の足元が壁に浮かないように）
  spots(p, n, R, N, X, wall) {
    const r = X.k(7), up = [0, 0, 1], dn = [0, 0, -1], L = [], add = (q, m) => { const h = this.hits(q, dn, m); if (!h || h.tree || Math.abs(h.n[2]) < .5) return; const c = mad(mad(q, dn, h.t), up, .03);
      if (!L.some(f => dist(f.p, c) < 1.3)) L.push({ p: c, n: up }); }, t = cross(n, up);
    if (wall) for (let i = 0; i < 4 && L.length < Math.max(1, N >> 1); i++) add(mad(mad(p, n, -.7 - r() * .9), t, (r() - .5) * R * .5), 3.6);
      for (let i = 0; i < N * 5 && L.length < N; i++) { const a = r() * 6.283, l = R * (.25 + .75 * r()), d = [Math.cos(a), Math.sin(a), 0], k = wall ? dot(d, n) : 1,
      q = mad(mad(p, k < .1 ? mad(d, n, .25 - k) : d, l), up, .9), w = this.hits(mad(p, n, .3), unit(sub(q, mad(p, n, .3))), l); if (!w || w.tree) add(q, 16); } return L;
  }

  // ── 種類ごとの台本
  fire(kind, h, { mode = 'implode', seed, power = 1, path } = {}) {
    h = { ...h, p: [...h.p], n: h.n ? [...h.n] : [0, 0, 1], d: h.d ? [...h.d] : [0, 0, -1] }; if (dot(h.n, h.d) > 0) h.n = mul(h.n, -1);
      if (seed === undefined) seed = ((Math.round(h.p[0] * 10) * 73856093 ^ Math.round(h.p[1] * 10) * 19349663 ^ Math.round(h.p[2] * 10) * 83492791 ^ kind.length * 911) >>> 0) % 100003;
      const X = { seed, power, mode, mat: this.matOf(h.i), k: n => rng(seed * 31 + n * 977), rec: { kind, h, o: { mode, seed, power }, path: path || null } };
    this.last = X.rec; this.any = true; this.sound.wake(); this.onspeed?.(); if (this.smoke) this.smoke.s = seed % 2147483000 + 1; return this[kind + '_']?.(h, X);
  }
  blast_(h, X) {
    const w = X.power, n = h.tree || h.sky ? [0, 0, 1] : h.n, wall = !h.sky && !h.tree && Math.abs(n[2]) < .6, p = h.sky ? h.p : mad(h.p, n, .12);
      if (h.sky) { this.pq.push(() => this.burst(p, n, w * 1.2, X, { air: true, dir: [0, 0, 1], trails: 9, glass: 45 })); return; } if (h.tree) { const g = this.floor(p);
      if (g && p[2] - g.z > 4) { this.pq.push(() => this.burst(p, n, w, X, { air: true, dir: [0, 0, 1], glass: 45 })); return; } }
    this.pq.push(() => this.burst(p, n, w, X, { wall, person: 1 }));
  }
  // 砲弾: 画面の外から飛び込み、壁に小さい穴をあけ、奥の部屋で破裂する
  shell_(h, X) {
    const n = h.tree || h.sky ? [0, 0, 1] : h.n, wall = !h.sky && !h.tree && Math.abs(n[2]) < .6, p = h.p, e = this.eye(), f = unit(sub(p, e)), rt = unit(cross(f, [0, 0, 1])),
      S = h.from || mad(mad(mad(e, f, -14), rt, 5), [0, 0, 1], 1.6), D = dist(S, p), d = unit(sub(p, S)), T_ = h.from ? cl(D / 900, .03, .5) : cl(D / 330, .16, .55);
    this.pq.push(() => {
      if (wall) this.job(() => this.do('rooms', 'ensure', { p, n, r: 7 })); this.sound.whoosh({ p: mad(e, rt, 2), kind: 'shell', power: 1 });
        const ry = this.streak?.ray({ a: S, b: S, r: .10, kind: 'shell', k: 1.1, taper: .25 }), L = this.light({ p: S, c: [1, .7, .4], i: .5, r: 26, b: 1, t: 1e6, fade: 0 }); let done = 0;
      this.each((dt, a) => { const u = cl(a / T_), x = mad(S, d, D * u), y = mad(S, d, Math.max(0, D * u - 26)); ry?.set(y, x); if (L) L.p = x;
        for (; done < Math.floor(u * D / 5); done++) { const z = mad(S, d, done * 5 + 2);
        if (dist(z, e) > 4) this.puff({ kind: 'puff', p: z, r: .20, t: 1.3, col: [.5, .5, .5], dens: .22, grow: 2.4, v: [0, 0, .1] }); } if (u >= 1) { ry?.stop(); if (L) L.t = 0;
        this.pierce(h, X, { n, wall, d }); return true; } });
    });
  }
  pierce(h, X, { n, wall, d }) {
    const p = h.p, up = [0, 0, 1], w = X.power * .75, real = !h.sky && !h.tree && this.rooms?.realAt?.(p, n), cl_ = real ? .5 : 1; if (h.sky) return this.burst(p, up, w, X, { air: true, dir: up }); if (!wall) { this.burst(mad(p, n, .2), n, w, X, { dust: 1.25, trails: 4 });
      for (let i = 0; i < 4; i++) this.puff({ kind: 'dust', p: mad(p, up, -.1), r: 4.2 + i * .9, delay: .02 * i, t: 3.6, v: [0, 0, 3 + i * 2], col: DUST[X.mat] || DUST.soil, dens: .95 }); return; }
    this.crack(p, n, .85, { depth: 1.4, size: .2, seed: X.seed + 3, v: 10, jet: -.5, debris: .8, mat: X.mat });
      this.do('sparks', 'burst', { p: mad(p, n, .1), n: 260, kind: 'spark', v: [6, 30], spread: .9, dir: n, seed: X.seed }); this.sound.crack({ p, size: 1.2, mat: 'conc' }); this.jolt(p, .35, .5);
      this.puff({ kind: 'puff', p: mad(p, n, .4), r: .9, n: 4, t: 2.4, v: mul(n, 7), out: 3, drag: 2.4, col: DUST[X.mat] || DUST.conc, dens: .7, grow: 1.7 });
    const b = this.hits(mad(p, d, .7), d, 9), q = mad(p, d, .7 + Math.max(.4, Math.min(4.6, (b && !b.tree ? b.t : 9) - .7)));
    this.at(.055, () => { this.burst(q, n, w, X, { wall: false, inside: true, breach: false, pit: false, dir: n, fires: 0, trails: 0, dust: .6, soot: .9, glass: 34 });
      this.crack(mad(p, n, .05), n, 2.7, { depth: 1.2, seed: X.seed + 41, v: 15, from: mad(p, n, -1.8), up: 2, mat: X.mat, room: 1.3 }); const a = this.sound, r = X.k(3);
      a.rubble({ p, m: 600, v: 8, n: 16, delay: .5 });
      for (let i = 0; i < 5; i++) { const s = unit(mad(mad(mul(n, 1.2), up, r() * .7 - .1), cross(n, up), (r() - .5) * .9));
        this.puff({ kind: 'air', p: mad(p, s, .6 + i * .6), r: 1.5 + r() * 1.4, v: mul(s, 9 + r() * 9), delay: .015 + i * .022, heat: 1 });
        this.hurl(mad(p, n, .5), mul(s, 13 + r() * 12), { s: .22 + r() * .15, fire: i % 2 === 0 }); }
      for (let i = 0; i < 8; i++) this.puff({ kind: 'puff', p: mad(mad(p, n, 1), up, r() * 2 - 1), r: 1.0 + r() * .8, t: (3 + r() * 2.5) * cl_, v: mad(mul(n, 5 + r() * 6), up, r() * 2), drag: 2, delay: .03 + r() * .1,
        col: DUST[X.mat] || DUST.conc, dens: .62, grow: 1.2 }); this.mark(p, 6.4, 1.35, .3, .02); this.mark(mad(p, up, 3.4), 5, 1.15, 2.5, .5); this.mark(mad(p, up, 6.6), 4, .8, 7, 1.5);
        this.job(() => this.crack(mad(q, up, -.6), up, 1.7, { depth: .5, seed: X.seed + 42, v: 5 }));
      if (real) this.at(.4, () => { this.low_(p, n, 2.5, r).forEach((f, i) => this.flame(f, { s: i ? .45 : .70, t: 13 - i * 3, smoke: i ? 0 : .6, delay: i * .4 })); this.spots(p, n, 5, 6, X, false).filter(f => { const k = dot(sub(f.p, p), n); return k > .8 && k < 3; }).slice(0, 2).forEach((f, i) => this.flame(f.p, { s: .3 + r() * .2, t: 9 + r() * 6, delay: i * .4, smoke: 0 })); });
      else this.at(.4, () => { this.flame(mad(p, n, -.5), { s: 1.35, t: 26, dir: unit(mad(n, up, .9)), smoke: 1.4 }); this.flame(mad(q, up, -.4), { s: 1.1, t: 22 });
        this.spots(p, n, 5, 3, X, true).forEach((f, i) => this.flame(f.p, { s: .5 + r() * .3, t: 9 + r() * 8, delay: i * .4, smoke: 0 })); });
    });
  }
  // 光線: 押している間、照準の先をなぞる。当たった所は赤く溶け、少し遅れて、なぞった線に沿って爆発が続く
  beam_(h, X) {
    const up = [0, 0, 1], e = this.eye(), f = unit(sub(h.p, e)), rt = unit(cross(f, up)), M = mad(mad(mad(e, f, -7), rt, 7.5), up, 6.5), rec = X.rec, play = rec.path, r = X.k(2), S = this.streak, G = this.gen;
      if (!play) rec.path = []; let T1 = [...h.p], on = false, end = false, dead = false, run = 0, fr = 0, n = 0, prev = null, gap = 2.2, sm_ = null; const D = { d: unit(sub(h.p, M)) };
    this.sound.whoosh({ p: mad(e, rt, 3), kind: 'charge', power: 1 }); const L0 = this.light({ p: M, c: [1, .75, .4], i: .2, r: 60, b: 2, t: 1e6, fade: 0 }); let ry, L, js = [], nd, ml, t1 = 0, a0 = 0;
    const cast = d => { let o = M, m = 0; for (let i = 0; i < 6; i++) { const c = this.hits(o, d, 700 - m); if (!c) return null; m += c.t; const p = mad(M, d, m);
      if (!c.tree) return { p, n: dot(c.n, d) > 0 ? mul(c.n, -1) : c.n, i: c.i }; if (r() < .25) this.do('flora', 'burn', { p, r: 2.2, power: .8 }); m += .4; o = mad(M, d, m); } return null; };
    const off = () => { if (dead) return; dead = true; for (const j of js) j?.stop?.(); nd?.stop?.(.25); if (L0) L0.t = 0; if (L) L.t = 0;
      this.each((dt, a) => { if (!ry) return true; ry.k = Math.max(0, 1 - a / .13); ry.r = .42 * (1 - a / .16); if (a > .13) { ry.stop(); return true; } }); };
    this.each((dt, a) => {
      if (G !== this.gen) return true; if (play) { while (play.length > n && play[n][0] <= a) T1 = play[n++][1]; if (n >= play.length && a >= (rec.end ?? 1)) end = true; } if (!on) { if (L0) L0.i = .2 + a * 3;
        if (a < .35) return false; on = true; a0 = a; ry = S?.ray({ a: M, b: h.p, r: .42, kind: 'beam', k: 1.2, seed: X.seed }); nd = this.sound.beam({ p: mad(e, f, 6) }); ml = S?.melt({ w: .9 });
        this.jolt(null, .20, .5); }
      if (end && a - a0 > .22) { rec.end ??= a; off(); return true; }
      // 照準へは、重い物を振るように遅れてついていく
      const want = unit(sub(T1, M)), c = cl(dot(want, D.d), -1, 1), an = Math.acos(c), st = Math.min(an, (an * 7 + .02) * dt, 1.1 * dt), N = Math.max(1, Math.min(14, Math.ceil(st * 60 / .25))); let H = null;
      for (let i = 0; i < N; i++) { if (an > 1e-5) D.d = unit(mad(mul(D.d, 1 - st / an / N), want, st / an / N)); H = cast(D.d);
        if (H) { const l = prev ? dist(H.p, prev.p) : 99, so = H.n[2] > .6 && this.matOf(H.i) === 'soil' ? 1 : 0; if (l > .9 && l < 22 && dot(prev.n, H.n) > .8) for (let j = 1, m = Math.ceil(l / .8); j < m;
        j++) { const o = mad(mad(prev.p, sub(H.p, prev.p), j / m), H.n, 1), k = this.hits(o, mul(H.n, -1), 2.4); if (k && !k.tree) ml?.to(mad(o, H.n, -k.t), k.n, .82 + .30 * r(), so);
        } ml?.to(H.p, H.n, .82 + .30 * r(), so); if (l < 22) run += Math.min(l, 6); if (so && l < 9 && (fr += l) > 1.7) { fr = -r() * 1.4; const q = mad(H.p, H.n, .02);
        this.creep(q, { R: .5, N: 4, t: 5 + r() * 5, delay: .1 + r() * .3, light: .3, seed: X.seed + n * 7 + (run * 97 | 0), smoke: 0 }); } prev = H; if (run > gap && t1 < 15) { run = 0; gap = 2.3 + r() * 1.5;
        t1++; const q = H.p, m = H.n, hi = H.i, k = t1;
        this.at(.5 + r() * .35, () => { if (G !== this.gen) return; const w = .34 + r() * .30;
        this.burst(mad(q, m, .1), m, w, { ...X, seed: X.seed + k * 57, mat: this.matOf(hi), k: z => rng(X.seed * 17 + k * 131 + z) }, { wall: Math.abs(m[2]) < .6, minor: true, breach: k % 3 === 1,
        fires: 1 + k % 2, glass: 16, person: .7 }); if (k % 3 === 1) this.at(1, () => this.smolder(mad(q, m, .4), { s: 1, t: 15, col: [.11, .105, .10], dens: .46 })); });
        if (k % 2) this.mark(q, 2.3, .85, .8, .1); } } }
      const B = H ? H.p : mad(M, D.d, 600); ry?.set(M, B); if (ry) { ry.k = 1.15 * Math.min(1, (a - a0) / .05); ry.r = .42 * (1 + .06 * Math.sin(a * 63)) * (1 + .8 * Math.exp(-(a - a0) / .06));
        } nd?.move(mad(e, unit(sub(B, e)), Math.min(12, dist(B, e))));
      if (H) { if (!js.length) { const p = H.p; js = [this.smoke?.jet({ kind: 'puff', p, r: .55, rate: 26, t: 1.5, dir: mul(H.n, 4), cone: .5, col: [.30, .28, .26], dens: .5, grow: 2.4, drag: 2 }),
        this.smoke?.jet({ kind: 'air', p, r: .75, rate: 15, t: .40, dir: mul(H.n, 4), cone: .5, heat: 1.2, vary: .4 }),
        this.do('sparks', 'jet', { kind: 'spark', p, dir: H.n, rate: 700, v: [5, 26], spread: 1.05, life: [.25, 1.1], heat: 1.2 })];
        L = this.light({ p, c: [1, .70, .36], i: 2.2, r: 42, b: 1.7, t: 1e6, fade: 0 }); sm_ = this.sound.fire({ p, r: 2 }); js.push(sm_); } const q = mad(H.p, H.n, .12); for (const j of js) j?.move?.(q, H.n);
        if (L) { L.p = mad(H.p, H.n, 1); L.i = 2.2 * (.85 + .15 * Math.sin(a * 71)); } this.dustN += 0; this.do('flora', 'burn', { p: H.p, r: 2.4, power: .9, soft: true }); this.jolt(H.p, .12, .2);
        if (this.sk.length > 10) this.sk.splice(0, this.sk.length - 10); if (L0) L0.i = .35; }
    });
    return { aim: q => { T1 = [...q.p]; if (!play) rec.path.push([(this.t - (rec.t0 ??= this.t)), T1]); }, stop: () => { end = true; } };
  }
  // 放射熱線: 段取りは breath.js
  breath_(h, X) { this.pq.push(() => this.do('breath', 'run', h, X)); }
  // 隕石: 空のかなたから燃えながら落ち、地面をえぐり、まわりの木をなぎ倒す
  meteor_(h, X) {
    const up = [0, 0, 1], r = X.k(4), p = h.sky ? (() => { const g = this.floor([h.p[0], h.p[1], 90], 200); return g ? [h.p[0], h.p[1], g.z] : h.p; })() : h.p, e = this.eye(), f = sub(p, e),
      hf = this.cam.fov * Math.PI / 360, sd = r() < .5 ? -1 : 1, az = Math.atan2(f[1], f[0]) + sd * (.16 + r() * .20) * Math.min(1.3, this.cam.aspect),
      D_ = el => [-Math.cos(az) * Math.cos(el), -Math.sin(az) * Math.cos(el), -Math.sin(el)]; let el = cl(Math.asin(cl(h.d[2], -1, 1)) + hf * .66, .34, .85);
      for (let j = 0; j < 6; j++) { const c = this.hits(mad(p, up, 1.2), mul(D_(el), -1), 260); if (!c || c.tree) break; el += .10; }
      const d = D_(el), V = 300, T_ = 2.7, S = mad(p, d, -V * T_), top = this.floor([p[0], p[1], p[2] + 3], 8), roof = !h.tree && !h.sky && this.tagOf(h.i), n = !h.sky && !h.tree ? h.n : up;
    if (roof) this.pq.push(() => this.do('rooms', 'building', roof)); if (roof && this.rooms?.realAt?.(p, n)) this.pq.push(() => this.do('rooms', 'ensure', { p, n, r: 5 })); this.pq.push(() => {
      const ry = this.streak?.ray({ a: S, b: S, r: 2.6, kind: 'meteor', k: 1, taper: .22, seed: X.seed }), L = this.light({ p: S, c: [1, .62, .30], i: 1.6, r: 420, b: 9, t: 1e6, fade: 0 }),
        nd = this.sound.meteor({ p: S }), em = this.do('sparks', 'jet', { kind: 'ember', p: S, rate: 260, r: 2, v: [4, 22], spread: 2, life: [.6, 2.4], size: [.03, .09] }); let done = 0;
      this.each((dt, a) => { const u = cl(a / T_), x = mad(S, d, V * T_ * u), l = V * T_ * u; ry?.set(mad(x, d, -Math.min(105, l)), x); if (ry) ry.r = 2.3 + 1.1 * u + .009 * dist(x, e) * (1 - u);
        if (L) { L.p = x; L.i = 1 + 1.6 * u * u; } nd.move(x); nd.power(.25 + 1.1 * u * u); em?.move?.(x); for (; done < l / 11; done++) { const z = mad(S, d, done * 11 - 14 + r() * 5);
        if (z[2] - p[2] < 6) continue; this.puff({ kind: 'rise', p: z, r: 2.4 + r() * 1.9, t: 9 + r() * 7, v: mul(d, 22), drag: 1.8, rise: .4, col: mul([.26, .235, .215], .7 + r() * .6), dens: .8, grow: 1.7,
        fade: [.012, .30], ease: .8 }); this.puff({ kind: 'air', p: mad(z, d, 9), r: 2.0 + r() * 1.3, t: .8 + r() * .4, v: mul(d, 60), heat: 1.1, ease: .8, fade: [.02, .4] }); }
        if (a > T_ - .9) this.jolt(null, .05 + .18 * (a - T_ + .9), .25); if (u >= 1) { ry?.stop(); if (L) L.t = 0; nd.stop(.08); em?.stop?.(); this.impact(p, n, d, X, roof); return true; } });
    });
  }
  impact(p, n, d, X, roof) {
    const up = [0, 0, 1], w = 3.4 * X.power, r = X.k(5), wall = Math.abs(n[2]) < .6, c1 = SOIL[X.mat === 'conc' && !roof ? 'soil' : X.mat] || SOIL.soil;
      this.burst(mad(p, n, .3), wall ? n : up, w, X, { wall: false, breach: false, pit: true, fires: 7, trails: 12, glass: 0, person: 1.9, dust: 1, soot: 1 });
      this.do('glass', 'blast', { p, r: 150, power: 3, seed: X.seed }); this.jolt(p, 3, 3);
    if (roof) { this.crack(p, n, 4.2, { depth: 2, size: .5, seed: X.seed + 61, v: 13, up: 5, from: mad(p, d, 1.6) });
      for (let i = 1; i < 4; i++) this.at(.03 * i, () => { const q = mad(p, d, i * 3.1); this.crack(q, up, 3.4 - i * .3, { depth: 3, size: .5, seed: X.seed + 61 + i, v: 12, up: 2, from: mad(q, d, -1) }); });
      this.at(.08, () => { const q = mad(p, d, 5); for (let i = 0; i < 6; i++) { const a = i * 1.047 + r(), t = [Math.cos(a), Math.sin(a), 0], k = this.hits(q, t, 14);
      if (k && !k.tree && Math.abs(k.n[2]) < .5) { const c0 = mad(q, t, k.t); this.job(() => this.crack(c0, dot(k.n, t) > 0 ? k.n : mul(k.n, -1), 2.3, { seed: X.seed + 71 + i, v: 14, from: mad(c0, t, -1.5) }));
      this.puff({ kind: 'air', p: mad(c0, t, 1.5), r: 2.4, v: mul(t, 13), heat: 1, delay: .05 }); } } });
      } else this.crack(p, up, 5.4, { depth: 2.2, size: .55, seed: X.seed + 61, v: 15, up: 9, from: mad(mad(p, up, -2.6), d, -1.2), spin: 4, debris: 1.6, mat: X.mat === 'conc' ? 'soil' : X.mat });
      this.do('flora', 'blast', { p, r: 75, power: 26 });
    for (let i = 0; i < 9; i++) { const a = i * .698 + r() * .4, s = [Math.cos(a), Math.sin(a), 0];
      this.puff({ kind: 'dust', p: mad(p, s, 3 + r() * 3.5), r: 7 + r() * 6, t: 7 + r() * 3, delay: r() * .10, v: [s[0] * 5, s[1] * 5, 0], col: c1, dens: 1 }); } for (let k = 0; k < 2; k++) for (let i = 0;
      i < 20; i++) { const a = i * .314 + r() * .2, s = [Math.cos(a), Math.sin(a), 0], z = this.floor(mad(p, s, 7), 30);
      this.puff({ kind: 'crawl', p: z ? [p[0] + s[0] * 7, p[1] + s[1] * 7, z.z - .1] : mad(p, s, 7), r: 4 + r() * 3.5, t: 9 + r() * 5, v: mul(s, 15 + k * 9 + r() * 6), drag: .8, delay: .05 + r() * .12,
      col: c1.map(c => Math.min(.8, c * 1.2)), dens: .9 }); }
    this.mark(p, 12, 1, .3); this.mark(p, 34, -.75, 6, .8); this.at(.6, () => this.flame(mad(p, up, roof ? .2 : -1.2), { s: 1.9, t: 34, smoke: 1.6 }));
      if (!roof) for (const [R, d] of [[7.4, 1.6], [10.5, 2.6]]) this.creep(p, { R, N: 14, t: 20, delay: d, seed: X.seed + R }); this.at(2, () => this.smolder(p, { s: 3, t: 45, dens: .62 }));
      this.sound.rubble({ p, m: 2300, v: 12, n: 40, delay: .9 });
  }
  // 三角形の番号から、棟の名前
  tagOf(i) { const s = i >= 0 && (this.map.col.from(i) || this.cut?.src?.(i)), t = s && (s.tag || s.o?.name) || '', k = t.replace(/_(solid|glass|clear)$/, '');
    return k && !/^(site|f_|fx|far|veg)/.test(k) && this.map.mesh[k + '_solid'] ? k : null; }
  halls() { return this.bx ||= Object.keys(this.map.mesh).filter(k => /_solid$/.test(k) && !/^(site|f_|fx|far)/.test(k)).map(k => { const b = new T.Box3();
    for (const o of this.map.mesh[k]) if (!o.isInstancedMesh) b.union((o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox)).clone().applyMatrix4(o.matrixWorld));
    return { k: k.slice(0, -6), b, c: b.getCenter(new T.Vector3()).toArray(), r: b.getSize(new T.Vector3()).length() / 2 }; }).filter(q => !q.b.isEmpty()); }
  // 崩せる棟の一覧。小さな棟の集まり（each の印）は、1 棟ずつに分ける
  falls(B) { return this.fb ||= this.halls().filter(q => B[q.k]?.length).flatMap(q => !B[q.k][0].each ? [q] : B[q.k].map((p, i) => ({ k: q.k + '#' + i, c: [p.c[0], p.c[1], (p.fl[0] + p.rf) / 2], r: Math.hypot(...p.h), b: { min: { x: p.c[0] - p.h[0], y: p.c[1] - p.h[1], z: p.fl[0] } } }))); }
  // 倒す向き: 広くあいた側で、画面の横へ倒れて見える向き。見ている人の上には倒さない
  lean(q, d, top, base) {
    const e = this.eye(), H = Math.max(6, top - base), R = q.r * .6; let b = d, bs = -1e9; for (let i = 0; i < 24; i++) { const a = i * .2618, v = [Math.cos(a), Math.sin(a), 0];
      let s = 2.2 * Math.abs(v[0] * d[1] - v[1] * d[0]) - .5 * dot(v, d); for (let j = 1; j < 6; j++) { const g = this.floor([q.c[0] + v[0] * (R + H * j / 5), q.c[1] + v[1] * (R + H * j / 5), top + 5], 90);
      s += g ? g.z < base + 2.5 ? 1 : -.09 * Math.min(16, g.z - base) : -.5; }
      const x = e[0] - q.c[0], y = e[1] - q.c[1], t = x * v[0] + y * v[1], o = Math.hypot(x - v[0] * t, y - v[1] * t); if (t > 0 && t < R + H * 1.2 && o < q.r * .8) s -= 7; if (s > bs) { bs = s; b = v; } }
        return b;
  }
  // 棟の崩壊: 照準の先の棟（表に無い小さな棟なら、いちばん近い棟）を、発破・横倒し・地震のどれかで崩す。部品から届く時期の知らせに合わせて、地鳴り・土ぼこりの広がり・草木のゆれを足す
  collapse_(h, X) {
    if (!this.collapse) { console.info('棟の崩壊の部品がまだ無い'); return; } const B = this.rooms?.bldg || {}, e = this.eye(), H = this.falls(B); let k = this.tagOf(h.i); if (B[k]?.[0]?.each) { const n = B[k].map((p, i) => { const a = (p.a || 0) * Math.PI / 180, x = h.p[0] - p.c[0], y = h.p[1] - p.c[1], c = Math.cos(a), s = Math.sin(a);
        return [Math.hypot(Math.max(0, Math.abs(x * c + y * s) - p.h[0]), Math.max(0, Math.abs(y * c - x * s) - p.h[1])), i]; }).sort((a, b) => a[0] - b[0])[0]; k = n[0] < 4 ? k + '#' + n[1] : null; }
      if (!k || !H.some(q => q.k === k)) k = H.map(q => { const v = sub(q.c, e), t = dot(v, h.d), o = len(sub(v, mul(h.d, t))); return [t > 0 ? o - q.r * .5 + t * .04 : 1e9, q.k]; }).sort((a, b) => a[0] - b[0])[0]?.[1];
      const q = H.find(q => q.k === k); if (!q) return; const f = unit([h.d[0], h.d[1], 0]);
    this.onwait?.(true); this.pq.push(async () => {
      const I = this.collapse.plan(k), G = this.gen; if (!I) { this.onwait?.(false); return; }
        const J = this.collapse.J?.get?.(k), dir = X.mode === 'topple' ? this.lean({ ...q, c: I.c || q.c }, f, I.top, I.base) : f;
      while (J?.gen && G === this.gen) { this.do('collapse', 'update', 0); await nap(); } if (J?.O?.length && this.renderer.compile) { this.rt0 ||= new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType });
        await Promise.all(J.O.flatMap(o => [this.prep(o), ...(this.low ? [] : [this.prep(o, this.scene, this.rt0)])])); this.pin(); await this.touch(J.O); } if (G !== this.gen) return;
      (this.cw ||= new Map()).set(k, { X, q, I, dir, r: X.k(9), G }); this.do('collapse', 'start', { name: k, mode: X.mode, dir, seed: X.seed });
    });
  }
  phase({ k, name }) {
    const W = this.cw?.get(name); if (!W || W.G !== this.gen) return; const { X, q, I, r } = W, c = I.c || q.c, base = I.base ?? q.b.min.z, up = [0, 0, 1], mid = [c[0], c[1], base + 3], H = I.top - base,
      quake = X.mode === 'quake', S = this.sound, dc = B_[name.split('#')[0]] ? DUST.brick : DUST.conc;
    if (k === 'charge') { this.onwait?.(false); W.m = S.rumble({ p: mid, power: quake ? 1.6 : .4 }); this.jolt(mid, quake ? 1.6 : .5, quake ? 4 : 1.2);
      if (quake) { this.do('flora', 'shake', { a: .8, t0: 0, t1: .4, t: 5, p: c, r: q.r * 2 }); W.g = S.groan({ p: mid, power: 1 }); } else for (let i = 0; i < 5;
      i++) this.at(.12 * i + r() * .05, () => this.flash([c[0], c[1], base + 2], .5)); }
    else if (k === 'fall') { W.m?.power(2.6); this.jolt(mid, 1.3, 4); S.rubble({ p: mid, m: 2300, v: 12, n: 34 });
      if (!this.glass?.burst) this.do('glass', 'blast', { p: mid, r: q.r * 1.5, power: .8, seed: X.seed }); this.mark([c[0], c[1], base], q.r * 1.9, -.8, 9, 1.5);
      this.at(.9, () => this.do('flora', 'blast', { p: mid, r: q.r * 1.8, power: .5 })); }
    // 地面に届いたとき: つぶれた階から押し出された空気が、土ぼこりを四方へはわせ、上へ立ちのぼる
    else if (k === 'land') {
      const t = W.dir, off = X.mode === 'topple' ? H * .5 : 0, o = [c[0] + t[0] * off, c[1] + t[1] * off, base], R = Math.min(34, q.r * .62), n = this.low ? 14 : 26, w = cl(H / 14, .5, 1.6); W.m?.power(3);
        this.at(1.2, () => W.m?.stop(4)); W.g?.stop(2); S.boom({ p: mid, power: 2.4 * w, seed: X.seed, mass: true }); S.rubble({ p: mid, m: 2300, v: 13, n: 40 }); this.jolt(mid, 2.6 * w, 2.6);
        this.do('shock', 'wave', { p: mad(o, up, 1), v: 150, r: 60, power: .5, dust: mul(dc, .9) });
      for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r() * .2, s = [Math.cos(a), Math.sin(a), 0], p = mad(o, s, R * (.75 + r() * .35)), g = this.floor(mad(p, up, 6), 30);
        this.puff({ kind: 'crawl', p: [p[0], p[1], (g ? g.z : base) - .1], r: 3.6 + r() * 3.4, t: 13 + r() * 9, v: mul(s, (11 + r() * 8) * w), drag: .7, delay: r() * .35, col: dc, dens: .85, grow: 1.7,
        ease: .85 }); }
      for (let i = 0; i < n * .6; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * R * .8;
        this.puff({ kind: 'rise', p: [o[0] + Math.cos(a) * d, o[1] + Math.sin(a) * d, base + 2 + r() * H * .4], r: 4 + r() * 4, t: 14 + r() * 10, v: [Math.cos(a) * 3, Math.sin(a) * 3, 4 + r() * 4], drag: .8,
        rise: 1.1, delay: r() * 1.2, col: dc, dens: .62, grow: 1.5, ease: .85 }); }
      this.do('flora', 'blast', { p: [o[0], o[1], base + 2], r: q.r * 2, power: .9 }); this.person(mad(o, up, 1), 1.6 * w, 24);
    } else if (k === 'rest') { this.cw.delete(name);
      for (let i = 0; i < 3; i++) this.smolder([c[0] + (r() - .5) * q.r * .7, c[1] + (r() - .5) * q.r * .7, base + 1.5], { s: 2.6, t: 34, col: mul(dc, .9), dens: .34 }); }
  }
  // 地震: 小刻みな揺れ → 大きな揺れ。棟がしなり、地面が裂け、物が倒れ、窓が割れ、軒からほこりが落ち、弱い所が崩れる
  quake_(h, X) {
    const T0 = 1.3, T1 = 10, r = X.k(6), e = this.eye(), A = X.power, up = [0, 0, 1], dn = [0, 0, -1], c = h.sky ? e : h.p, S = this.sound.rumble({ p: mad(e, up, -3), power: .3 }),
      ray = (o, d, m) => this.map.col.ray(o, d, m), az = Math.atan2(h.d[1], h.d[0]);
      this.sk.push({ t0: this.t, a: .16 * A * CALM, t: T0 + .6, s: 3, hold: 1 }, { t0: this.t + T0, a: .95 * A * CALM, t: T1, s: 9, hold: 1 });
      this.at(T0, () => { S.power(3); this.do('phys', 'shake', { a: 1.7 * A, hz: 1.5, t: T1 }); }); this.at(T0 + T1 - 2, () => S.stop(3));
      this.do('flora', 'shake', { a: A, t0: .2, t1: T0, t: T0 + T1, p: c, r: 60 });
    const G = this.sound.groan({ p: c, power: .9 }); this.at(T0 + T1, () => G.stop(2)); this.bend(T0, T1, A * CALM); const W = [], q0 = X.k(15); this.calm = .45;
    // 地面の揺れで、重い塊が空へ跳ね上がることはない
    this.each((dt, a) => { for (const o of this.phys?.B || []) { if (o.fx || !o.b?.linvel) continue; const v = o.b.linvel(), l = Math.hypot(v.x, v.y), k = l > 4 ? 4 / l : 1;
      if (k < 1 || v.z > 1.8) o.b.setLinvel({ x: v.x * k, y: v.y * k, z: Math.min(v.z, 1.8) }, true); } return a > T0 + T1 + 9; });
    // 見えている範囲から、壁と地面を探しておく
    for (let i = 0; i < 110 && W.length < 30; i++) { const a = az + (r() - .5) * 1.5, d = unit([Math.cos(a), Math.sin(a), -.25 + r() * .5]), q = this.hits(e, d, 75); if (!q || q.tree) continue;
      const p = mad(e, d, q.t), n = dot(q.n, d) > 0 ? mul(q.n, -1) : q.n; if (W.some(k => dist(k.p, p) < 4)) continue; const o = this.map.col.from(q.i)?.o, how = o?.userData.c?.how;
      if (how === 'glass' || how === 'clear' || o?.isInstancedMesh) continue; W.push({ p, n, i: q.i, wall: Math.abs(n[2]) < .5 }); }
    const eave = k => { let z = k.p[2]; for (let j = 0; j < 22; j++) { const q = this.hits([k.p[0] + k.n[0] * .6, k.p[1] + k.n[1] * .6, z + 1], mul(k.n, -1), 1.3); if (!q || q.tree) break; z += 1; }
      return [k.p[0], k.p[1], z]; };
    let ng = 0; W.forEach((k, i) => this.at(T0 + .3 + r() * 6, () => { if (!k.wall && ++ng > 4) return;
      this.do('streak', 'crack', { p: k.p, n: k.n, ray, size: k.wall ? 3 + r() * 4 : 4 + r() * 4, seed: X.seed + i, w: k.wall ? .022 : .026, keep: k.wall ? .05 : .16,
      up: k.wall ? (r() < .5 ? .7 : 2.4) + (r() - .5) * .6 : az + (r() - .5) * 1.4 }); this.sound.crack({ p: k.p, size: .5 + r() * .5, mat: 'conc' });
      if (k.wall) this.puff({ kind: 'puff', p: mad(k.p, k.n, .2), r: .45, n: 2, t: 2.4, v: mul(k.n, .6), spread: 1.1, rise: -.6, col: DUST.conc, dens: .16, grow: 2 }); }));
    // 軒から、ほこりが幕のように落ちる
    W.filter(k => k.wall).slice(0, 11).forEach((k, i) => { const q = eave(k), t = cross(k.n, up);
      for (let j = 0; j < 3; j++) this.at(T0 + .4 + i * .32 + j * 2.4 + r() * .8, () => { for (let m = 0; m < 5;
      m++) this.puff({ kind: 'puff', p: mad(mad(q, t, (r() - .5) * 7), k.n, .3 + r() * .4), r: .7 + r() * .5, t: 3.6 + r() * 1.6, v: [k.n[0] * .5, k.n[1] * .5, -1.4 - r() * 1.6], drag: .3, rise: -1.6,
      col: mul(DUST.conc, .9), dens: .17 + r() * .12, grow: 2.4, delay: r() * .7 }); }); });
    // 地面の裂け目: 手前から、照準の先へ走る
    const f = [Math.cos(az), Math.sin(az), 0], sd = cross(f, up), g0 = this.floor(mad(mad(e, f, 6.5), sd, (q0() - .5) * 3), 40);
      if (g0) { let p = [...mad(mad(e, f, 6.5), sd, (q0() - .5) * 3).slice(0, 2), g0.z], a = az + (q0() - .5) * .5; const V = 9;
      this.at(T0 + .7, () => this.do('streak', 'crack', { p, n: up, ray, size: 34, seed: X.seed + 51, w: .10, up: a, speed: V, keep: .22, fork: .05, lift: .5 }));
      for (let k = 0; k < 5; k++) { const l = 2 + k * 3.6 + q0() * 2, o = mad(mad(p, [Math.cos(a), Math.sin(a), 0], l), up, .6), g = this.floor(o, 3);
      if (g) this.at(T0 + .75 + l / V, () => this.do('streak', 'crack', { p: [o[0], o[1], g.z], n: up, ray, size: 4 + q0() * 5, seed: X.seed + 52 + k, w: .036, up: a + (k % 2 ? 1 : -1) * (.5 + q0() * .5),
      speed: V, keep: .18, fork: .07, lift: .4 })); }
      for (let i = 0; i < 4; i++) { const l = 3 + i * 5.2 + q0() * 2, o = mad(p, [Math.cos(a), Math.sin(a), 0], l), t = T0 + .8 + l / V;
        this.at(t, () => { const g = this.floor(mad(o, up, 1), 6); if (!g || Math.abs(g.z - p[2]) > 1.2) return; const z = [o[0], o[1], g.z];
        for (let m = 0; m < 3; m++) this.puff({ kind: 'puff', p: mad(z, f, (r() - .5) * 4), r: .28 + r() * .25, t: 1.5 + r() * 1.2, v: [0, 0, 1 + r()], drag: 1.6, col: SOIL.soil, dens: .20, grow: 1.5,
        delay: r() * .3 }); }); } }
    // 見えている棟の窓が、揺れのたびに割れていく
    const tq = this.t, P = []; W.filter(k => k.wall).slice(0, 14).forEach(k => this.job(() => { for (const w of this.windows(k.p, 6)) { if (P.length > 70 || P.some(q => dist(q.c, w.c) < .6)) continue;
      P.push(w); if (q0() < .5) this.at(Math.max(0, T0 + .5 + q0() * 8 - (this.t - tq)), () => this.do('glass', 'hit', { p: w.c, n: w.n, r: Math.max(w.ww, w.hh) * .5, v: 2.5, seed: X.seed })); } }));
    for (let i = 0; i < 5; i++) this.at(T0 + .9 + i * 1.5 + r() * .6, () => { const a = r() * 6.283, d = 6 + r() * 26;
      this.do('glass', 'blast', { p: [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d, c[2] + 2 + r() * 6], r: 11, power: .22, seed: X.seed + i }); });
    // 軒や屋上のふちの、弱い所が落ちる（近い所から）
    W.filter(k => k.wall).sort((a, b) => dist(a.p, e) - dist(b.p, e)).slice(0, 9).forEach((k, i) => this.at(T0 + 1.1 + i * .85 + r() * .5, () => { const q = eave(k), p = [q[0], q[1], q[2] - .1 - r() * .7];
      if (p[2] - e[2] > 45 || this.phys?.B?.size > 230) return;
      this.crack(p, k.n, (i < 4 ? 1.8 : 1.3) + r() * .9, { depth: .8, size: .5, seed: X.seed + 90 + i, v: 1.8, up: .2, jet: .9, spin: 1.6, debris: .7, then: b => {
      if (b.pieces.length) { this.sound.rubble({ p, m: 300, v: 6, n: 12, delay: .6 });
      for (let m = 0; m < 4; m++) this.puff({ kind: 'puff', p: mad(p, k.n, .4 + r()), r: .6 + r() * .4, t: 3.2, v: mad(mul(k.n, 1 + r()), up, -2 - r() * 3), drag: .4, rise: -1.2, spread: .8, col: DUST.conc,
      dens: .30, grow: 1.7, delay: r() * .5 }); } } }); }));
    // 明かりがちらついて消え、軒先の電線や灯具が火花を散らす
    this.flicker(T0, T1, X.seed % 97);
      W.filter(k => k.wall).slice(0, 6).forEach((k, i) => this.at(T0 + .7 + i * .9 + r() * .7, () => { const q = eave(k);
      this.spark({ p: [q[0] + k.n[0] * .3, q[1] + k.n[1] * .3, q[2] - .4 - r() * 1.5], n: unit(mad(k.n, up, -.6)), k: 1.3 }); }));
    // 地面から立つ、うすい土ぼこり
    for (let i = 0; i < 10; i++) this.at(T0 + .6 + r() * 3, () => { const a = az + (r() - .5) * 1.6, d = 9 + r() * 30, q = [e[0] + Math.cos(a) * d, e[1] + Math.sin(a) * d, e[2] + 1], g = this.floor(q, 30);
      if (g) this.puff({ kind: 'crawl', p: [q[0], q[1], g.z - .1], r: 4 + r() * 3, t: 9 + r() * 5, v: [(r() - .5) * 2, (r() - .5) * 2, 0], col: SOIL.conc, dens: .22, grow: .9 }); });
    this.at(T0 + 1, () => this.trip(az + 2 + q0() * 2.3)); this.at(T0 + 2, () => this.mark(c, 34, -.3, 9));
  }
  // 停電: 揺れのあいだに明かりがちらついて消え、おさまると戻る（建物の明かりと外灯は U.uLamp、外灯のにじみは glow の強さ。わずかに負の値 = 停電）。途中で時刻が変わったら、その明るさに合わせる
  flicker(t0, t1, seed) {
    this.lamp?.(); const G = this.map.glow?.m?.uniforms.uK, H = n => { const x = Math.sin((n + seed) * 127.1) * 43758.5; return x - Math.floor(x); };
      let a0 = U.uLamp.value, b0 = G?.value ?? 0, a1 = a0, b1 = b0; if (a0 < .05) return;
    const me = this.lamp = () => { if (U.uLamp.value === a1) U.uLamp.value = a0; if (G && G.value === b1) G.value = b0; this.lamp = null; };
    this.each((dt, a) => { if (this.lamp !== me) return true; if (U.uLamp.value !== a1) a0 = U.uLamp.value; if (G && G.value !== b1) b0 = G.value;
      const u = a - t0, on = u < .4 || u >= t1 || (u < 2.8 ? H(Math.floor(u * 13)) > .42 : u > t1 - 2 && H(Math.floor(u * 11) + 50) > .5); U.uLamp.value = a1 = on ? a0 : -1e-4;
      if (G) G.value = b1 = on ? b0 : 0; if (u > t1) { me(); return true; } });
  }
  // 棟のしなり: 棟ごとに、足元を止めたまま上ほど大きく横へずらす（高さ 15 m で 14 cm くらい）。形の行列だけを変えるので、計算は軽い
  bend(t0, T_, A) {
    this.unbend(); const M = this.map.mesh, e = this.eye(),
      L = this.bent = this.halls().filter(q => dist(q.c, e) < 300).map((q, i) => ({ L: Object.keys(M).filter(k => k.startsWith(q.k + '_')).flatMap(k => M[k]).filter(o => o.isMesh && !o.isInstancedMesh),
      z: q.b.min.z + 1, f: 2.1 - cl((q.b.max.z - q.b.min.z) / 36) * .9, ph: i * 1.7 }));
    this.each((dt, a) => { if (this.bent !== L) return true; const u = a - t0; if (u > T_ + 2) { this.unbend(); return true; } if (u < 0) return;
      const E = A * .0095 * Math.min(1, u * .8) * (u > T_ - 2 ? Math.exp(-(u - T_ + 2) * 1.3) : 1);
      for (const b of L) { const w = 6.283 * b.f * u, x = E * (Math.sin(w + b.ph) + .35 * Math.sin(w * 2.31 + b.ph * 2)), y = E * .7 * (Math.sin(w * .91 + b.ph * 3) + .35 * Math.sin(w * 2.7));
      Sh.set(1, 0, x, -x * b.z, 0, 1, y, -y * b.z, 0, 0, 1, 0, 0, 0, 0, 1); for (const o of b.L) { o.updateMatrix(); o.matrix.premultiply(Sh); o.matrixWorldNeedsUpdate = true; } } });
  }
  unbend() { for (const b of this.bent || []) for (const o of b.L) { o.updateMatrix(); o.matrixWorldNeedsUpdate = true; } this.bent = null; }
  // 火災: 窓が近ければその部屋から、壁なら足元から、地面と木ならその場から燃え始め、上と横の窓・木・生け垣・芝へ、時間をかけて広がる
  fire_(h, X) {
    if (h.sky) return; const up = [0, 0, 1], r = X.k(8), T_ = 46, n = h.tree ? up : h.n, p = h.p, wall = !h.tree && Math.abs(n[2]) < .6, L = [], win = this.windows(p, 14);
      let o = { p: mad(p, n, .04), n: up, s: 1.1 }; if (wall) { const w = win.find(q => dist(q.c, p) < 5.5); if (w) { w.on = 1; o = w; } else { const b = mad(p, n, .5), g = this.floor(b, 40);
      o = { p: g ? [b[0], b[1], g.z + .03] : b, n: up, s: 1.3, w: n }; } }
    const S0 = mad(o.p, o.win ? o.n : up, o.win ? .6 : .8); this.puff({ kind: 'air', p: S0, r: 1.9, v: mad(mul(o.win ? o.n : up, 3), up, 2), heat: 1 }); this.sound.boom({ p: S0, power: .10, seed: X.seed });
      this.light({ p: mad(S0, h.tree ? unit(sub(this.eye(), S0)) : up, h.tree ? 4 : 1), i: h.tree ? .5 : 1.1, r: 24, b: 2, t: .8 }); this.do('flora', 'burn', { p: h.tree ? p : o.p, r: 3, power: 1 });
      if (h.tree) { const g = this.floor(p); if (g) o.p = [p[0], p[1], g.z + .03]; }
    const lit = (q, k) => {
      L.push(q); const t = T_ * (.55 + r() * .3) * k; if (q.win) {
        const tw = cross(q.n, up), m = q.ww > 2.3 ? 2 : 1;
          for (let i = 0; i < m; i++) this.flame(mad(q.p, tw, m > 1 ? (i - .5) * q.ww * .46 : 0), { s: q.s * (m > 1 ? .8 : 1), t, dir: unit(mad(q.n, up, .9)), smoke: i ? .6 : 1.6, hold: .7, delay: i * .5 });
          this.mark(mad(mad(q.c, up, q.hh * .5 + .9), q.n, .1), 2.2 + q.ww * .5, 1.35, 9); this.mark(mad(q.c, up, q.hh * .5 + 3), 2.2, .8, 16, 3);
          this.do('glass', 'hit', { p: q.c, n: q.n, r: Math.max(q.ww, q.hh) * .5 }); if (!this.glass) this.sound.glass({ p: q.c, n: 2 });
          this.puff({ kind: 'air', p: mad(q.c, q.n, .8), r: 1.6, v: mul(q.n, 6), heat: 1 });
          for (let i = 0; i < 4; i++) this.puff({ kind: 'puff', p: mad(q.c, q.n, .5), r: .8, v: mul(q.n, 4 + r() * 4), t: 3, drag: 2, grow: 1.6, col: [.08, .075, .07], dens: .7, delay: r() * .3 });
      } else { this.flame(q.p, { s: q.s, t, dir: up, smoke: 1, hold: .7 }); this.mark(q.p, 1.9 + q.s, 1.1, 8); if (q.w) { this.mark(mad(q.p, up, 2), 2.4, 1.2, 8, 1); this.mark(mad(q.p, up, 4.2), 2, .7, 14, 4);
        } }
      this.do('flora', 'burn', { p: q.p, r: 3.2, power: 1 });
    }; lit(o, 1);
    let nx = 1.6; this.each((dt, a) => {
      if (a > T_ * .62) return true; if (a < nx) return; nx = a + 1.3 + r() * 1.7; if (L.length > 13) return; for (let tr = 0; tr < 8; tr++) {
        const o = L[Math.floor(Math.pow(r(), .7) * L.length)], W = win.filter(q => !q.on && Math.min(dist(q.c, o.c || o.p), dist(q.p, o.p)) < 5.4 && q.p[2] > o.p[2] - 1.5).sort((a, b) => dist(a.c,
          o.c || o.p) - dist(b.c, o.c || o.p))[0]; if (W && r() < .75) { W.on = 1; lit(W, 1 - a / T_ * .4); return; } if (o.win) continue;
        const v = r() * 6.283, l = 1.6 + r() * 2.2, d = o.w && r() < .7 ? mul(cross(o.w, up), r() < .5 ? -1 : 1) : [Math.cos(v), Math.sin(v), 0], c = this.hits(mad(o.p, up, .6), d, l);
          if (c && !c.tree) continue; const b = mad(mad(o.p, d, l), up, 1.3), k = this.hits(b, [0, 0, -1], 3.2); if (!k || k.tree || Math.abs(k.n[2]) < .5) continue; const m = mad(b, up, .03 - k.t);
          if (L.some(f => dist(f.p, m) < 1.4) || !this.burns(k.i, r())) continue; const bk = o.w && this.hits(mad(m, up, 1), mul(o.w, -1), 1.8);
          lit({ p: m, n: up, s: .6 + r() * .7, w: bk && !bk.tree ? o.w : null }, 1 - a / T_ * .4); return;
      }
    });
  }
  burns(i, q) { const m = this.matOf(i); return m === 'wood' || m === 'soil' || q < .25; }
  // まわりの窓: まん中 c、外向き n、炎の足元 p（下のふちの、少し奥）、幅 ww、高さ hh。窓の部品が、枠で分けた 1 枚ずつを返す
  windows(p, R) {
    const L = this.do('glass', 'near', p, R); if (!L) return []; const up = [0, 0, 1], e = this.eye();
      return L.filter(([, w]) => Math.abs(w.n[2]) < .3 && w.w > .5 && w.h > .6 && w.st < 2).sort((a, b) => a[0] - b[0]).slice(0, 60).map(([, w]) => { let n = [...w.n];
      const o = q => { const h = this.hits(mad(w.c, q, .35), unit(mad(q, up, .8)), 60); return !h || h.tree; }, a = o(n), b = o(mul(n, -1)); if (b && !a || a === b && dot(sub(e, w.c), n) < 0) n = mul(n, -1);
      return { c: [...w.c], n, p: mad(mad(w.X(w.w / 2, 0), n, -.3), up, .05), ww: w.w, hh: w.h, s: cl(w.w * .45, .55, 1.4), win: true }; });
  }

  // ── もとに戻す・もう一度
  reset() {
    this.gen++; this.calm = 1; this.hd = []; this.nc = this.nh = 0; this.lamp?.(); this.Q.length = this.run.length = this.jobs.length = this.pq.length = this.sk.length = this.mk.length = 0; this.pre = null;
      this.unbend(); this.cw?.clear(); this.onwait?.(false); for (const f of [...this.fl]) f.off(); this.fl = []; this.sound.stop();
      for (const k of ['collapse', 'glass', 'flora', 'phys', 'rooms', 'cut']) this.do(k, 'reset'); for (const k of ['smoke', 'sparks', 'shock', 'streak', 'halo', 'breath']) this.do(k, 'clear'); this.marks(0); this.sway();
      if (this.post) this.post.flash.set(0, 0, 0); this.map.sky.sun.shadow.needsUpdate = true; this.any = false;
    const P = this.P; P.down = 0; if (!P.fly) { const g = this.map.col.floor(P.p.x, P.p.y, P.p.z + 3.2, 9); if (g && g.z > P.p.z + .1) { P.p.z = g.z + .02; P.v.set(0, 0, 0); } } this.onspeed?.();
  }
  again() { const q = this.last; if (!q) return; this.reset(); if (!this._v) this.speed = 1; const o = { ...q.o, path: q.path }; this.pq.push(() => { this.fire(q.kind, q.h, o); this.last.end = q.end; }); }
}
