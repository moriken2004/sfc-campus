// 人の足音・着地・水の中を歩く音。録音は使わず、その場で計算して作る
//   鳴らす時: 体（avatar/motion.js）の足が地面に着いた瞬間。体がまだ無いときは、進んだ長さで数える
//   何の音か: 踏んだ三角形の材質の名前から（硬い床・草・土と落ち葉・砂利・木・鉄・じゅうたん・雪）。水面より下に足があれば水の音。雨の日はぬれた音を重ねる
//   出口: 壊す演出の音（fx/sound.js）が動いていればそこへ、無ければ自分で出す（duck/voice.js と同じ）
const SR = 32000, TAU = Math.PI * 2, E = Math.exp, cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, NV = 5;
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
class F { constructor(f = 1000, q = .7) { this.a = this.b = this.l = this.p = this.h = 0; this.set(f, q); } set(f, q) { const g = Math.tan(Math.min(f * Math.PI / SR, 1.45)); this.g = g; this.r = 1 / q; this.d = 1 / (1 + g * (g + 1 / q)); } run(x) { const h = (x - (this.r + this.g) * this.a - this.b) * this.d, v = this.g * h, p = v + this.a, w = this.g * p, l = w + this.b; this.a = p + v; this.b = l + w; this.l = l; this.p = p * this.r; this.h = h; return l; } }
const mk = (d, f) => { const x = new Float32Array(SR * d | 0); for (let i = 0; i < x.length; i++) x[i] = f(i / SR, i); let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); const n = SR * .03 | 0; for (let i = 0; i < x.length; i++) x[i] *= .95 / m * Math.min(1, (x.length - i) / n); return x; };
const on = (t, a, k) => t < a ? 0 : E(-(t - a) / k) * (1 - E(-(t - a) / .0009));       // a 秒から始まり、k 秒で消える
export const GEN = {
  // かかと → つま先の 2 つの当たりと、靴底のこすれ。u = つま先の遅れ
  hard(r) { const u = .055 + .03 * r(), A = new F(260 + 90 * r(), 1.1), B = new F(1500 + 700 * r(), .9), C = new F(3400, .7), g = .35 + .3 * r(); return mk(.24, t => { const z = r() * 2 - 1, h = on(t, 0, .011), c = on(t, u, .014) * .55; A.run(z * (h + c)); B.run(z * (on(t, 0, .006) + on(t, u, .008) * .6)); C.run(z); return A.p * 2.1 + B.p * .9 + C.p * .10 * g * on(t, u * .3, .05) + Math.sin(TAU * 78 * t) * on(t, 0, .022) * .30; }); },
  soft(r) { const A = new F(190 + 50 * r(), .9), C = new F(1500, .6); return mk(.24, t => { const z = r() * 2 - 1; A.run(z * (on(t, 0, .022) + on(t, .07, .025) * .5)); C.run(z); return A.l * 2.4 + C.p * .10 * on(t, .01, .06); }); },
  // 草: 葉のこすれる「サッ」。低い当たりはごく小さい
  // 草: 足が沈む低い音と、葉をなでるなめらかな「さっ」。粒の音（ざくざく）は入れない。q = 走り（短く、すれる音は小さい）
  grass(r, q = 0) { const A = new F(120 + 25 * r(), .8), B = new F(1250 + 350 * r(), .5), C = new F(2600, .6), W = new F(16, .7), t1 = q ? .045 : .07, t2 = q ? .12 : .19, s1 = q ? .026 : .038, s2 = q ? .030 : .048; return mk(q ? .24 : .36, t => { const z = r() * 2 - 1, e = E(-(((t - t1) / s1) ** 2)) + (q ? .30 : .45) * E(-(((t - t2) / s2) ** 2)); W.run(r() * 2 - 1); const m = cl(1 + W.l * 9, .6, 1.4); A.run(z * (1 - E(-t / .008)) * E(-t / .045)); B.run(z); C.run(B.p); return A.l * 3.4 + C.l * e * m * (q ? .34 : .42); }); },
  grassR(r) { return GEN.grass(r, 1); },
  // 土と落ち葉: 葉のつぶれる細かな「カサッ」がいくつも重なる
  leaf(r) { const A = new F(180, .8), B = new F(3100 + 900 * r(), .8), C = new F(1300 + 300 * r(), 1); let c = 0, k = 0; return mk(.36, t => { const z = r() * 2 - 1, e = E(-(((t - .07) / .07) ** 2)) + .55 * E(-(((t - .20) / .06) ** 2)); if (r() < 380 * e / SR) c = .25 + r() ** 3 * 2; if (r() < 90 * e / SR) k = .4 + r(); c *= .972; k *= .988; A.run(z * on(t, .01, .03)); B.run(z * c); C.run(z * k); return A.l * 1.7 + B.p * .9 + C.p * .6; }); },
  // 砂利: 石どうしが当たって動く「ジャッ」
  gravel(r) { const A = new F(240, .8), B = new F(2300 + 500 * r(), 1.3), C = new F(5200, .8); let c = 0; return mk(.32, t => { const z = r() * 2 - 1, e = E(-(((t - .05) / .045) ** 2)) + .7 * E(-(((t - .15) / .06) ** 2)); if (r() < 700 * e / SR) c = .3 + r() ** 2 * 1.6; c *= .955; A.run(z * on(t, .01, .025)); B.run(z * c); C.run(z * c); return A.l * 1.4 + B.p * 1.1 + C.p * .5; }); },
  // 木の床: 板の下が空いている、丸くこもった当たり
  wood(r) { const f = 128 + 34 * r(), A = new F(f * 2.6, 3), B = new F(1700, .8), u = .06 + .02 * r(); return mk(.3, t => { const z = r() * 2 - 1, h = on(t, 0, .006) + on(t, u, .008) * .5; A.run(z * h); B.run(z * h); return Math.sin(TAU * f * t) * on(t, 0, .035) * .5 + A.p * 2.2 + B.p * .5; }); },
  metal(r) { const L = [310, 743, 1290, 2180].map(f => [f * (.94 + .12 * r()), .3 + r() * .5, .03 + .05 * r()]), A = new F(420, 1), B = new F(3000, .8); return mk(.4, t => { const z = r() * 2 - 1, h = on(t, 0, .006) + on(t, .06, .007) * .5; let v = 0; for (const [f, g, k] of L) v += Math.sin(TAU * f * t) * g * on(t, 0, k * .7) * .07; A.run(z * h); B.run(z * h); return v + A.p * 1.5 + B.p * .8; }); },
  // 雪: 粒がつぶれて締まる「ギュッ」
  snow(r) { const A = new F(1050 + 250 * r(), 1.6), B = new F(2900, .8), C = new F(210, .8); let c = 0; return mk(.36, t => { const z = r() * 2 - 1, e = Math.sin(Math.PI * cl(t / .29)) * (1 - .3 * t / .29); if (r() < 1900 * e / SR) c = .3 + r(); c *= .93; A.run(z * c); B.run(z * c); C.run(z * on(t, .02, .05)); return A.p * 1.3 + B.p * .55 + C.l * 1.0; }); },
  // ぬれた地面: 薄い水をはねる「ピチャ」。雑音だけで作る（高さのある音は雫に聞こえる）
  wet(r) { const B = new F(2600, .7), C = new F(5200, .7); return mk(.22, t => { const z = r() * 2 - 1, e = on(t, .004, .020) + .5 * on(t, .06, .035); if (!(t * SR & 15)) B.set(1500 + 3200 * cl(t / .08), .8); B.run(z * e); C.run(z * e); return B.p + C.p * .45; }); },
  // 水の中を歩く: 足が水を押しのける「ザブ」→ 水が寄せて戻る「ジャバ」→ 細かなしぶきが落ちる。大小の泡が鳴る低い音は、短く多く重ねて 1 つずつは聞こえないようにする
  wade(r, q = 0) { const D = q ? .62 : .95, A = new F(500, .75), L = new F(150, .9), H = new F(2300, .5), W = new F(7, .7), V = new F(11, .7), t2 = q ? .15 : .30 + .08 * r(), up = q ? .028 : .050, f0 = 330 + 90 * r(), f1 = (q ? 620 : 760) + 200 * r(), n = q ? 3 : 6, U = Array.from({ length: n }, () => [(q ? .05 : .08) + r() * (q ? .28 : .55), 300 + 420 * r(), .022 + .028 * r(), .25 + .75 * r()]);
    return mk(D, (t, i) => { const z = r() * 2 - 1, e = (1 - E(-t / up)) * E(-t / (q ? .085 : .13)), g = t > t2 ? (1 - E(-(t - t2) / (up * 1.7))) * E(-(t - t2) / (q ? .10 : .17)) : 0; W.run(r() * 2 - 1); V.run(r() * 2 - 1); if (!(i & 15)) A.set((f0 + f1 * (e * 1.5 + g * 1.1)) * cl(1 + W.l * 14, .6, 1.6), .8);
      A.run(z); L.run(z); H.run(z); let o = A.l * (e * 1.5 + g * .95) * cl(1 + V.l * 12, .55, 1.5) + L.l * 2.0 * e + H.p * .48 * (e * .5 + g); for (const [s, f, k, a] of U) { const u = t - s; if (u > 0 && u < k * 6) o += .075 * a * Math.sin(TAU * f * (u + 2.2 * u * u)) * (1 - E(-u / .005)) * E(-u / k); } return o; }); },
  wadeR(r) { return GEN.wade(r, 1); },
  // 水に飛びこんで着く: 重い「ドボン」と、上がったしぶきが水面へ落ちる「ザーッ」
  splash(r) { const A = new F(), B = new F(1900, .6), C = new F(4600, .6), L = new F(140, .9), G = new F(500, 1.6); let m = 0, w = 0, k = 0; return mk(1.7, (t, i) => { const z = r() * 2 - 1; if (!(i % 60)) w = r() * 2 - 1; m += (w - m) * .003; const e = (1 - E(-t / .006)) * E(-t / .13), f = (1 - E(-t / .16)) * E(-t / .34) * cl(.9 + m * 1.1, .3, 1.5); if (!(i & 15)) A.set(420 + 3200 * E(-t / .09), .7); A.run(z); B.run(z); C.run(z); L.run(z); if (r() < 200 * (e + f) / SR) { k = .5 + r(); G.set(200 + 480 * r(), 2); } k *= .997; G.run(z * k); return A.l * 1.7 * e + L.l * 1.8 * e + B.p * .75 * f + C.p * .5 * f + G.p * .8 * (e + f * .6); }); },
  // 着地の重み: 体の重さが両足に乗る低い一撃と、服のこすれ
  land(r) { const A = new F(150, .9), B = new F(900, .7), C = new F(2600, .6), d = .018 + .02 * r(); return mk(.42, t => { const z = r() * 2 - 1; A.run(z * (on(t, 0, .035) + .7 * on(t, d, .035))); B.run(z * (on(t, 0, .012) + .8 * on(t, d, .014))); C.run(z); return Math.sin(TAU * (58 * t - 1.1 * E(-t / .02))) * on(t, 0, .06) * .8 + A.l * 2.6 + B.p * .9 + C.p * .09 * on(t, .05, .09); }); },
  // 体ごと倒れる
  body(r) { const A = new F(120, .8), B = new F(600, .7), C = new F(2300, .6); return mk(.7, t => { const z = r() * 2 - 1, e = on(t, 0, .06) + .6 * on(t, .09, .06) + .35 * on(t, .21, .05); A.run(z * e); B.run(z * e); C.run(z); return A.l * 3 + B.p * .8 + C.p * .16 * E(-(((t - .16) / .13) ** 2)) + Math.sin(TAU * 49 * t) * on(t, 0, .09) * .6; }); }
};
const SET = Object.keys(GEN), GAIN = { hard: .12, soft: .07, grass: .07, grassR: .065, leaf: .12, gravel: .12, wood: .12, metal: .11, snow: .12, wet: .065, wade: .22, wadeR: .19, splash: .42, land: .26, body: .40 };
// 材質の名前 → 音の種類
export const kind = m => /carpet|mat_|sheet|sofa|tatami/.test(m) ? 'soft' : /gravel|gsnd|ballast|pebble/.test(m) ? 'gravel' : /wood|deck|plank|ply|cedar/.test(m) ? 'wood' : /bark|soil|leaf|mulch|dirt|mud|bed60|crop|humus/.test(m) ? 'leaf' : /lawn|grass|weed|moss|reed|grs|bank/.test(m) ? 'grass' : /^sand|_sand/.test(m) ? 'gravel'
  : /steel|galv|iron|alu|grating|metal|lap_grid|_mm$|_mg$/.test(m) ? 'metal' : 'hard';
export class Steps {
  constructor(map, scene) {
    this.map = map; this.b = {}; this.x = {}; this.todo = SET.flatMap(k => Array.from({ length: NV }, (_, i) => [k, i])); this.last = {}; this.was = [true, true]; this.d = 0; this.vz = 0; this.on = true; this.t = 0; this.wt = 0; this.n = 0; this.log = null; this.live = 0;
    const W = this.W = []; scene.traverse(o => { if (o.userData.c?.how !== 'water') return; const p = o.geometry.attributes.position, I = o.geometry.index.array, P = i => [0, 1, 2].map(k => p.array[i * p.itemSize + k] * o.scale.getComponent(k) + o.position.getComponent(k)); for (let i = 0; i < I.length; i += 3) W.push([P(I[i]), P(I[i + 1]), P(I[i + 2])]); });
    const wake = () => this.wake(); for (const k of ['pointerdown', 'pointerup', 'keydown']) addEventListener(k, wake, { passive: true }); document.addEventListener('visibilitychange', () => document.hidden ? this.c?.suspend?.() : this.c?.resume?.()); }
  // 音の出口は、始めの画面の間に作っておく（作るときに止まることがある）。鳴りだすのは、押されてから
  make() { if (!this.c) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { this.c = new A({ latencyHint: 'interactive' }); } catch { return; } const g = this.out = this.c.createGain(); g.gain.value = .8; g.connect(this.c.destination); } }
  wake() { const s = window.show?.sound; if (s?.c?.state === 'running') return; this.make(); if (!this.c) return; if (this.c.state !== 'running') this.c.resume?.()?.catch?.(() => { }); }
  // 出口。演出の音が動きだしたら、自分のほうは閉じる
  bus() { const s = window.show?.sound; if (s?.mute || window.ducks?.voice?.mute) return null; if (s?.c?.state === 'running' && s.side) { if (this.c) { this.c.close?.(); this.c = null; this.b = {}; } return [s.c, s.side, 1.25, s.slow()]; } return this.c?.state === 'running' ? [this.c, this.out, 1, 1] : null; }
  data(k, i) { return this.x[k + i] ||= GEN[k](rng(97 + i * 131 + k.length * 17 + k.charCodeAt(0))); }
  play(k, g = 1, rate = 1, pan = 0, wait = 0) {
    let i = Math.random() * NV | 0; if (i === this.last[k]) i = (i + 1) % NV; this.last[k] = i; g = Math.min(.9, g * GAIN[k] * (.86 + Math.random() * .28)); rate *= .94 + Math.random() * .12; this.log?.push([+this.t.toFixed(2), k, i, +g.toFixed(3), +rate.toFixed(3), pan, wait]);
    const o = this.bus(); if (!o || this.live > 10) return; const [c, out, m, sl] = o, id = k + i; let b = this.b[id]; if (!b) { const x = this.data(k, i); b = this.b[id] = c.createBuffer(1, x.length, SR); b.copyToChannel(x, 0); }
    const s = c.createBufferSource(), v = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); s.buffer = b; s.playbackRate.value = rate * sl; v.gain.value = g * m * this.near; if (p.pan) p.pan.value = pan; s.connect(v).connect(p).connect(out); this.live++; s.onended = () => { this.live--; p.disconnect(); }; s.start(c.currentTime + wait); }
  // 水面の高さ。水の上でなければ null
  water(x, y) { for (const [a, b, c] of this.W) { const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (!d) continue; const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; if (u >= 0 && v >= 0 && u + v <= 1) return u * a[2] + v * b[2] + (1 - u - v) * c[2]; } return null; }
  under(x, y, z) { const C = this.map.col, q = C.floor(x, y, z + .3, 1.2); if (!q) return ['hard', z]; const s = C.src.find(s => q.i >= s.n0 && q.i < s.n0 + s.n), g = s?.o?.geometry, a = g?.attributes.aMat?.array, I = g?.index?.array; return [a && I ? kind(this.map.J.mats[a[I[(q.i - s.n0) * 3] * 2]] || '') : 'hard', q.z]; }
  // 1 歩。f = 強さ（歩き 1）, s = 左右（0 左, 1 右）
  step(x, y, z, f, s, run) {
    const pan = s ? .10 : -.10, w = this.water(x, y); let [k, gz] = this.under(x, y, z); const dp = w === null ? 0 : w - gz; if (dp > .04) { const h = cl(dp / .4, .25, 1); this.play(run ? 'wadeR' : 'wade', f * (.45 + .55 * h), 1.15 - .15 * h, pan); this.ripple(x, y, w, f, run); return; }
    const st = this.map.state, wet = st.weather === 'rain', out = this.sky(x, y, z); if (st.season === 'snow' && out && k !== 'metal') k = 'snow'; this.play(k === 'grass' && run ? 'grassR' : k, f, run ? 1.06 : 1, pan); if (wet && out && k !== 'snow') this.play('wet', f, 1, pan, .008); if (this.wt > 0 && !(wet && out)) this.play('wet', f * cl(this.wt / 6) * .8, .9, pan, .01); }
  sky(x, y, z) { return !this.map.col.ray({ x, y, z: z + 1.2 }, { x: 1e-4, y: 1e-4, z: 1 }, 40); }
  ripple(x, y, w, f, run) { this.wt = 8; const d = window.ducks?.water; if (!d) return; try { d.ring(x, y, .5 * f, .42); d.ring(x, y, .3 * f, .26, .22); if (run || f > 1.4) d.drops(x, y, w, Math.random() * TAU, f > 1.4 ? 2.6 : 1.7, f > 1.4 ? .5 : .22, 1); } catch { } }
  update(dt, P, av, cam) {
    if (this.todo.length && (this.n++ & 7) === 0) this.data(...this.todo.shift()); if (!(dt > 0)) return; this.t += dt; const M = av?.motion, v = Math.hypot(P.v.x, P.v.y); this.near = cam ? cl(4.5 / (3 + cam.position.distanceTo(P.p)), .1, 1) : 1; if (this.wt > 0) this.wt -= dt;
    if (P.fly) { this.on = true; this.vz = 0; this.d = 0; this.was = [true, true]; return; }
    if (!P.on) { this.vz = Math.min(this.vz, P.v.z); if (this.on && P.v.z > 3) { const [k] = this.under(P.p.x, P.p.y, P.p.z - .1), w = this.water(P.p.x, P.p.y); w !== null && w > P.p.z - .2 ? this.play('wade', 1.1, 1.2) : this.play(k, .9, 1.1); } this.on = false; this.was = [true, true]; return; }
    if (!this.on) { this.on = true; const i = -this.vz; this.vz = 0; this.d = 0; this.hush = i > 3.2 ? this.t + .16 : 0; if (i > 3.2 && !(P.down > 0)) { const f = cl(i / 5, .3, 2.2), { x, y, z } = P.p, w = this.water(x, y), [k, gz] = this.under(x, y, z); if (w !== null && w - gz > .04) { this.play('splash', f * cl((w - gz) / .4, .3, 1), 1.15 - .12 * f); this.ripple(x, y, w, 1 + f, true); } else { this.play('land', f * (k === 'grass' || k === 'leaf' || k === 'snow' ? .75 : 1), 1.12 - .1 * f); this.step(x, y, z, .9 + .5 * f, 0, false); this.step(x + .1, y, z, .7 + .4 * f, 1, false); } } }
    if (P.down > 0) { if (!this.dn && M?.act?.hit) { this.dn = true; const w = this.water(P.p.x, P.p.y); w !== null && w > P.p.z + .04 ? this.play('splash', 1.1) : this.play('body', 1); } return; } this.dn = false;
    const run = v > 4.2, f = run ? 1.55 : cl(.55 + v / 5.5, .5, 1.05), F2 = M?.foot; if (F2 && !M.first) { for (let s = 0; s < 2; s++) { const o = F2[s], c = !!o.on; if (c && !this.was[s] && this.t > (this.hush || 0) && o.W) this.step(o.W[0], o.W[1], P.p.z, v < .5 ? .4 : f, s, run); this.was[s] = c; } return; }
    this.d += v * dt; const L = run ? 1.25 : .82; if (this.d > L) { this.d -= L; this.s = this.s ? 0 : 1; this.step(P.p.x, P.p.y, P.p.z, f, this.s, run); } }
}
