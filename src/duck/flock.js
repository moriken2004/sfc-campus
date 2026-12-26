// カモの群れの動き: 泳ぐ・休む・気づく・逃げる・飛ぶ・戻る。絵も音も持たず、水（out.trail / ring / foam / drops）と声（out.say）へ出来事を渡すだけ
//   const f = new Flock({ zw 水面, high(x, y) その場所の棟と木のいちばん高い所, floor(x, y) 床の高さ, avoid: [[x, y, r], …] ヨシと柱, n, winter, seed, out })
//   f.night = 真夜中か;  f.step(dt, { x, y, z, v 速さ, fly, d 池の縁からの距離 });  f.D[i].pose = 体に渡す姿勢（いない鳥は d.st === 'gone'）
// 座標は m。z が上。向きは x から左回り。pitch は頭が上がる向き、roll は右の翼が下がる向きが正
export const RING = [[-135.5,-144.8],[-103.2,-140.9],[-97.5,-139.4],[-87.5,-135.4],[-83.3,-133.3],[-79.3,-130.4],[-75,-126.8],[-70.7,-122.2],[-68.6,-120.3],[-55,-110.3],[-51.7,-108.2],[-46.7,-105.8],[-44.2,-104.9],[-40.8,-104.1],[-36.8,-104.2],[-34.3,-104.9],[-32.7,-105.7],[-30,-107.8],[-28.4,-110],[-27.5,-111.7],[-26.9,-113.6],[-26.3,-116.2],[-26,-120.9],[-26.1,-123.9],[-26.8,-128.2],[-28.9,-133.5],[-33.4,-141.9],[-36.5,-146.1],[-45.7,-154.6],[-49.3,-157.3],[-52,-158.6],[-59.4,-156.4],[-65,-155.2],[-70.1,-153.6],[-74.2,-152.8],[-82.5,-152.1],[-91.1,-152.6],[-95.1,-153.5],[-101.5,-156],[-105,-158.5],[-111,-163.9],[-113.2,-165.5],[-117,-167.3],[-120.6,-168.1],[-124.1,-168.2],[-127.9,-167.4],[-130.5,-166.3],[-132.5,-164.5],[-133.8,-161.5]];
export const TAU = Math.PI * 2, cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), D2R = Math.PI / 180;
export const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// 岸までの距離（水の中が正）。はじめに 1 m のます目で測っておき、あとは間を読む
export const edge = (x, y) => { let d = 1e9, k = false; for (let i = 0, n = RING.length; i < n; i++) { const a = RING[i], b = RING[(i + 1) % n], ux = b[0] - a[0], uy = b[1] - a[1], t = cl(((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy)); d = Math.min(d, Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t)); if ((a[1] > y) !== (b[1] > y) && x < ux * (y - a[1]) / uy + a[0]) k = !k; } return k ? d : -d; };
class Field { constructor(avoid) { this.w = 122; this.h = 76; const D = this.D = new Float32Array(this.w * this.h); for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) { const x = i - 142, y = j - 174; let d = edge(x, y); for (const [a, b, r] of avoid) d = Math.min(d, Math.hypot(x - a, y - b) - r); D[j * this.w + i] = d; } }
  at(x, y) { x = cl(x + 142, 0, this.w - 1.001); y = cl(y + 174, 0, this.h - 1.001); const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * this.w + i, D = this.D; return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + this.w] * (1 - u) + D[k + this.w + 1] * u) * v; }
  dir(x, y) { const a = this.at(x + 1, y) - this.at(x - 1, y), b = this.at(x, y + 1) - this.at(x, y - 1), l = Math.hypot(a, b) || 1; return [a / l, b / l]; } }

const KIND = { karugamo: { s: 1, f: 8, v: 15.2 }, magamo_m: { s: 1, f: 8.4, v: 15.6 }, magamo_f: { s: .95, f: 8.5, v: 15.4 }, kogamo_m: { s: .63, f: 10.6, v: 16.4 }, kogamo_f: { s: .61, f: 10.8, v: 16.2 } };
const rep = (k, n) => Array(n).fill(k);
// 群れの顔ぶれと、いる所（c = 群れのまん中、r = 動きまわる広さ、sp = 1 羽ずつの間、bank = 岸で休む数）
const CAST = { summer: [{ c: [-46, -116.5], r: 9, sp: 1.15, b: rep('karugamo', 10) }, { c: [-93, -143.5], r: 11, sp: 1.35, b: rep('karugamo', 7) }],
  winter: [{ c: [-50, -121], r: 8, sp: 1.9, b: ['karugamo', 'magamo_m', 'magamo_f', 'karugamo', 'magamo_m', 'karugamo', 'magamo_f', 'magamo_m', 'karugamo'] }, { c: [-96, -143], r: 8, sp: 1.25, b: ['kogamo_m', 'kogamo_f', 'kogamo_m', 'kogamo_f', 'kogamo_m', 'kogamo_f'] }, { c: [-50, -152], r: 6, sp: 1.5, bank: 7, b: ['karugamo', 'karugamo', 'magamo_m', 'karugamo', 'magamo_f', 'karugamo', 'karugamo'] }] };
const H = .15, NT = 240, T1 = NT * H;      // 飛ぶ道の刻み（秒）と点の数

export class Flock {
  constructor(o) {
    Object.assign(this, o); this.r = rng(o.seed ?? 7); this.F = new Field(o.avoid || []); this.t = 0; this.D = []; this.G = []; this.calm = 0; this.night = false; this.away = 0;
    const cast = CAST[o.winter ? 'winter' : 'summer'], tot = cast.reduce((a, g) => a + g.b.length, 0), k = Math.min(1, o.n / tot), r = this.r;
    for (const c of cast) { const g = { c: [c.c[0] + (r() - .5) * 5, c.c[1] + (r() - .5) * 3], r: c.r, sp: c.sp, bank: !!c.bank, D: [], w: 0, x: 0, y: 0, U: 0, tx: 0, ty: 0, wait: r() * 2, st: 'home', plan: null }; this.inside(g.c, 5); g.c0 = g.c.slice(); g.x = g.tx = g.c[0]; g.y = g.ty = g.c[1]; this.G.push(g);
      const m = Math.max(2, Math.round(c.b.length * k)); for (let i = 0; i < m; i++) { const kind = c.b[i], K = KIND[kind], d = { i: this.D.length, g, kind, K, s: K.s, nerve: .88 + r() * .26, id: r(), st: 'swim', t: r() * 9, x: 0, y: 0, z: this.zw, yaw: r() * TAU, U: 0, hy: 0, hp: 0, al: 0, neck: .4, tuck: 0, dip: 0, up: 0, fly: 0, amp: 0, feet: 0, land: 0, pitch: 0, roll: 0, pd: r() * TAU, ph: 0, act: null, next: 2 + r() * 12, go: 1e9, tr: 0, sl: r(), pose: {} };
        g.D.push(d); this.D.push(d); }
      this.place(g); }
  }
  // 人が来る側の岸の沖 10 m ほどに、いちばん近い群れの居場所を寄せる。遠いうちに寄せておき、岸に着いたとき、カモが見える大きさで泳いでいるようにする
  lure(g) { const w = this.who; if (!w || g.bank || w.d < 12 || w.d > 140) return; let m = 1e9, p = null; for (let i = 0, n = RING.length; i < n; i++) { const a = RING[i], b = RING[(i + 1) % n], ux = b[0] - a[0], uy = b[1] - a[1], t = cl(((w.x - a[0]) * ux + (w.y - a[1]) * uy) / (ux * ux + uy * uy)), x = a[0] + ux * t, y = a[1] + uy * t, q = Math.hypot(x - w.x, y - w.y); if (q < m) { m = q; p = [x, y]; } }
    this.inside(p, .5); this.inside(p, 10.5); const f = o => Math.hypot(o.c0[0] - p[0], o.c0[1] - p[1]), l = f(g); if (this.G.some(o => o !== g && !o.bank && f(o) < l)) { g.c = g.c0.slice(); return; } const k = Math.min(1, 34 / (l || 1)), c = this.inside([mix(g.c0[0], p[0], k), mix(g.c0[1], p[1], k)], 5); if (this.G.every(o => o === g || o.bank || Math.hypot(o.c[0] - c[0], o.c[1] - c[1]) > 20)) g.c = c; }
  inside(p, m) { for (let i = 0; i < 60 && this.F.at(p[0], p[1]) < m; i++) { const [a, b] = this.F.dir(p[0], p[1]); p[0] += a * .5; p[1] += b * .5; } return p; }
  // 群れの中の置き場所。ひまわりの種の並びを崩したもの。岸で休む群れは、南の岸の縁に沿って並べる
  place(g) {
    const r = this.r, n = g.D.length, a0 = r() * TAU; g.x = g.tx = g.c[0]; g.y = g.ty = g.c[1]; g.press = 0; g.wait = r() * 2;
    const head = r() * TAU; g.D.forEach((d, i) => { const q = g.sp * Math.sqrt(i + .35) * 1.05, a = a0 + i * 2.39996 + (r() - .5) * .7; d.ox = Math.cos(a) * q * 1.25; d.oy = Math.sin(a) * q * .85; Object.assign(d, { st: 'swim', act: null, go: 1e9, fly: 0, land: 0, feet: 0, pitch: 0, roll: 0, al: 0, up: 0, dip: 0, tuck: 0, U: 0, z: this.zw, path: null, next: 1 + r() * 10 });
      const p = this.inside([g.x + d.ox, g.y + d.oy], 1.6); d.x = p[0]; d.y = p[1]; d.yaw = head + (r() - .5) * 1.6; });
    if (g.bank) this.line(g);
  }
  line(g) { const r = this.r, sg = []; let s = 0; for (let i = 26; i <= 32; i++) { const a = RING[i], b = RING[i + 1]; sg.push([a, b, s, s += Math.hypot(b[0] - a[0], b[1] - a[1])]); } let u = 14 + r() * 8;
    for (const d of g.D) { const q = sg.find(v => u <= v[3]) || sg[sg.length - 1], [a, b] = q, l = q[3] - q[2], t = (u - q[2]) / l, ex = (b[0] - a[0]) / l, ey = (b[1] - a[1]) / l, off = .22 + r() * .5; d.x = a[0] + ex * l * t - ey * -off; d.y = a[1] + ey * l * t + ex * -off; if (edge(d.x, d.y) > -.1) { d.x = a[0] + ex * l * t - ey * off; d.y = a[1] + ey * l * t + ex * off; }
      d.st = 'bank'; const f = this.floor(d.x, d.y); d.gz = f ?? this.zw + .05; d.stand = d.sl < .62 ? 0 : 1; d.z = d.gz + .049 * d.s * (1 - d.stand); const n = Math.atan2(ex, -ey) + (edge(d.x + ey, d.y - ex) > edge(d.x - ey, d.y + ex) ? Math.PI : 0); d.yaw = n + (r() - .5) * 1.9; d.sl = r(); d.tuck = d.sl < .55 ? 1 : 0; d.neck = d.sl < .8 ? 0 : .4; u += .55 + r() * r() * 1.9; } }

  // ── 1 コマ
  step(dt, who) {
    if (!(dt > 0)) return; this.t += dt; const D = this.D; this.who = who; let near = 1e9; if (!this.set) { this.set = 1; for (const g of this.G) if (!g.bank) { this.lure(g); this.place(g); } }
    for (const g of this.G) this.group(g, dt, who);
    for (const d of D) { if (d.st === 'gone') continue; d.dist = Math.hypot(d.x - who.x, d.y - who.y, d.z - who.z); near = Math.min(near, d.dist); if (this.t >= d.go && (d.st === 'swim' || d.st === 'bank')) this.leap(d); d.st === 'swim' ? this.swim(d, dt, who) : d.st === 'bank' ? this.rest(d, dt, who) : d.st === 'fly' ? this.air(d, dt) : d.st === 'in' ? this.come(d, dt) : this.skid(d, dt); this.show(d, dt); }
    this.near = near; this.far = who.d > 40 && this.t > (this.loud || 0) ? this.far + dt : 0;
  }
  // 群れ: 気がかりの度合い、行き先、戻る時機
  group(g, dt, who) {
    if (g.st === 'gone') { if (this.far > 40 + this.G.indexOf(g) * 7) this.back(g); return; }
    if (g.st === 'left') { if (g.D.every(d => d.st === 'gone')) g.st = 'gone'; return; }
    if (g.st === 'come') { if (g.D.every(d => d.st === 'swim')) g.st = 'home'; else if ((who.d < 22 || (this.loud || 0) > this.t + 18) && g.D.every(d => d.st === 'in' && d.tt - this.t > 3.2)) this.again(g); return; }
    let m = 1e9; for (const d of g.D) if (d.st === 'swim' || d.st === 'bank') m = Math.min(m, Math.hypot(d.x - who.x, d.y - who.y, d.z - who.z));
    if (m < 19.5 && !(g.told > this.t)) { g.told = this.t + 25; if (this.r() < .65) this.out.say?.('quack', g.D[this.r() * g.D.length | 0], .5); }
    const near = m < 19, v = g.m === undefined ? 0 : (g.m - m) / dt; g.m = m; g.press = cl((g.press || 0) + dt * (near && v > .35 && who.v > .5 ? (who.d < 3.5 ? 1.2 : .25) : -.9), 0, 6.5);      // 近づいてくる人に、だんだんがまんできなくなる。じっとしていれば落ち着く。水ぎわまで来たら、もう先へは進めないので、早くがまんが切れる
    const T = ((who.fly || who.v > 4.4 ? 15 : 9) + g.press) * (this.night ? .8 : 1) * (g.wary > this.t ? 1.35 : 1); g.T = T;
    // 水ぎわに立つ人は、それ以上近づけない（南は、生けがきの手前で止まることもある。その分は、ゆっくりで、19 m まで）。そのまま待つと、遠くの群れも順に気が立って飛ぶ（14 m ならすぐ、20 m で 2 秒、30 m で 6 秒、40 m で 9 秒ほど。48 m より遠い群れは残る）
    g.ashore = who.d < 14 && !who.fly ? Math.min(12, (g.ashore || 0) + dt * (who.d < 4 ? 1 : who.v < 1 ? .5 : .08)) : Math.max(0, (g.ashore || 0) - dt * 2); const T2 = g.ashore > 0 ? Math.max(T, Math.min(who.d < 4 ? 48 : 19, 13.5 + g.ashore * (2.4 + .09 * g.ashore)) * (this.night ? .7 : 1)) : T; g.see = Math.max(20.5, T2 * 1.3);
    if (m < Math.max(19, T2 * 1.15) && g.st === 'home') for (const d of g.D) if (d.go > 1e8 && Math.hypot(d.x - who.x, d.y - who.y, d.z - who.z) < T2 * d.nerve) { this.flush(g, d, 0); break; }
    // 行き先: ときどき決めなおし、着いたらしばらく休む。人が近いあいだは、反対の側へ寄る
    if (g.bank) return; const dx = g.tx - g.x, dy = g.ty - g.y, l = Math.hypot(dx, dy), run = m < T * 1.55, U = run ? .5 : l < .4 ? 0 : g.run ? .55 : .36; g.run = run; if (run) { const a = Math.atan2(g.y - who.y, g.x - who.x), p = this.inside([g.x + Math.cos(a) * 5, g.y + Math.sin(a) * 5], 5); g.tx = p[0]; g.ty = p[1]; g.wait = 6; }
    g.U += (U - g.U) * Math.min(1, dt * 1.2); if (l > .4) { g.x += dx / l * g.U * dt; g.y += dy / l * g.U * dt; } else if ((g.wait -= dt) < 0) { this.lure(g); const r = this.r, a = r() * TAU, q = g.r * Math.sqrt(r()), p = this.inside([g.c[0] + Math.cos(a) * q, g.c[1] + Math.sin(a) * q * .6], 4); g.tx = p[0]; g.ty = p[1]; g.wait = this.night ? 60 : 2.5 + r() * 9; if (r() < .5) for (const d of g.D) { const c = (r() - .5) * .8; const x = d.ox * Math.cos(c) - d.oy * Math.sin(c); d.oy = d.ox * Math.sin(c) + d.oy * Math.cos(c); d.ox = x; } }
  }
  // 1 羽が飛ぶと、近いものから 0.1〜0.9 秒遅れて続く。ほかの群れは、気が立って、少し遠くても逃げるようになる
  flush(g, d, wait, x, y) {
    const w = this.who, r = this.r; g.st = 'left'; g.lead = d; const ax = x ?? w.x, ay = y ?? w.y; let cx = 0, cy = 0, cz = 0; for (const q of g.D) { cx += q.x; cy += q.y; cz += q.z; } const n = g.D.length; cx /= n; cy /= n; let ux = cx - ax, uy = cy - ay; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul; if (g.bank) { const [a, b] = this.F.dir(cx, cy); ux += a * 2.2; uy += b * 2.2; }      // 岸からは、うしろの林へは入らず、水の上へ出る
    g.plan = this.route(cx, cy, cz / n, Math.atan2(uy, ux));
    g.D.slice().sort((a, b) => Math.hypot(a.x - d.x, a.y - d.y) - Math.hypot(b.x - d.x, b.y - d.y)).forEach((q, i) => { q.go = this.t + wait + (i ? .10 + Math.min(.8, .028 * i + Math.hypot(q.x - d.x, q.y - d.y) * .045 + r() * .26) : .02); q.rank = i; });
    this.out.say?.('quack', d, 1); for (const o of this.G) if (o !== g) { o.wary = this.t + 14; for (const q of o.D) q.al = Math.max(q.al, .6); }
  }
  // 大きな音: 近くの全部がすぐ飛び立つ
  bang(p) { const t = this.t; this.loud = t + 20; for (const g of this.G) if (g.st === 'home') { const d = g.D.reduce((a, b) => Math.hypot(a.x - p[0], a.y - p[1]) < Math.hypot(b.x - p[0], b.y - p[1]) ? a : b), l = Math.hypot(d.x - p[0], d.y - p[1]); if (l < 150) this.flush(g, d, .08 + l / 340 + this.r() * .15, p[0], p[1]); } }

  // ── 飛ぶ道。候補を試し、棟と木より高く、人から離れ、開けた向きのものを選ぶ
  lane(x, y, z, psi, s, up, th, o = {}) {      // up = 上がる角度（度）、s = 回る向き、th = 回る角（ラジアン）
    const X = new Float32Array(NT * 5); let g = 0, turned = 0, w = 0, low = 1e9; const R = 56, zc = this.zw + (o.top ?? 40); for (let i = 0; i < NT; i++) {
      const t = i * H, V = o.v0 ? mix(o.v0, 15.4, 1 - Math.exp(-t / 2)) : 2.7 + 12.7 * (1 - Math.exp(-t / 1.75)), g1 = up * D2R; g = o.v0 ? mix(o.g0, g1, ss(0, 2, t)) : g1 + (47 * D2R - g1) * (t < .75 ? 1 : Math.exp(-(t - .75) / 1.25)); g *= 1 - ss(zc - 9, zc + 3, z) * .93;
      const on = t > (o.v0 ? 1 : 1.5) && turned < th ? 1 : 0; w += (on * V / R * Math.min(1, (th - turned) / .5 + .15) - w) * Math.min(1, H / .55); turned += w * H; psi += s * w * H; const k = i * 5; X[k] = x; X[k + 1] = y; X[k + 2] = z; X[k + 3] = psi; X[k + 4] = -Math.atan(s * w * V / 9.81);
      if (i > 5) low = Math.min(low, z - this.high(x, y)); x += Math.cos(psi) * Math.cos(g) * V * H; y += Math.sin(psi) * Math.cos(g) * V * H; z += Math.sin(g) * V * H; }
    X.low = low; X.psi = psi; return X;
  }
  route(x, y, z, away, o) {
    let best = null, b = -1e9; const r = this.r; for (let h = 0; h < 16; h++) { const psi = o ? away + (h - 8) * .06 : h * TAU / 16 + .1, f = Math.cos(psi - away); if (!o && f < .05) continue; for (const s of [-1, 1]) for (const up of [17, 25, 33]) for (const th of [2.4, 4.1]) { const X = this.lane(x, y, z, psi, s, up, th, o), k = Math.min(X.low, 7) * .8 + (X.low < 3 ? (X.low - 3) * 4 : 0) + f * 2.6 - (up - 17) * .10 - Math.max(0, Math.sin(X.psi)) * 1.3 + r() * .5; if (k > b) { b = k; best = X; } } }
    return best;
  }
  leap(d) { const g = d.g, r = this.r, k = (d.rank || 0) + 1; if (!g.plan) g.plan = this.route(d.x, d.y, d.z, 0); const P = g.plan; d.st = 'fly'; d.t0 = this.t; d.act = null; d.ph = 0; d.wet = d.z < this.zw + .1; d.sx = d.x - P[0]; d.sy = d.y - P[1]; d.sz = d.z - P[2]; d.fx = -(.5 + k * .45); d.fy = (k % 2 ? 1 : -1) * (.7 + k * .55 + r()); d.fz = (r() - .5) * 2.2; d.lift = 0; d.w1 = r() * TAU; d.w2 = .5 + r() * .5; d.re = 0; d.go = 1e9; d.vm = .97 + r() * .05; d.y0 = d.yaw;
    for (let j = 0; j < 7; j++) { let low = 1e9; for (let t = 1.2; t < T1 - 1; t += .24) { const p = this.on(d, t); low = Math.min(low, p[2] - this.high(p[0], p[1])); } if (low > 2) break; d.lift += 1.6; }
    if (d.wet) { this.out.ring(d.x, d.y, 1.25 * d.s, .34, 0); this.out.ring(d.x, d.y, .9 * d.s, .19, .10); for (let j = 0; j < 5; j++) this.out.foam(d.x + (r() - .5) * .62 * d.s, d.y + (r() - .5) * .62 * d.s, (.15 + r() * .16) * d.s, .85 + r() * .4); this.out.drops(d.x, d.y, this.zw, P[3], 1.5, 1.5, d.s, Math.cos(P[3]) * -.4, Math.sin(P[3]) * -.4); } this.out.say?.('leap', d, d.wet ? 1 : 0); if (r() < .45) this.out.say?.('quack', d, .8); }
  // 群れの道に、1 羽ずつの置き所を足した位置
  on(d, t) { const P = d.g.plan, u = cl(t * d.vm / H, 0, NT - 2.001), i = u | 0, f = u - i, k = i * 5, L = j => P[k + j] + (P[k + 5 + j] - P[k + j]) * f, psi = L(3), a = ss(.3, 6, t), c = Math.cos(psi), s = Math.sin(psi), wx = Math.sin(t * d.w2 + d.w1) * .7 * a, fx = d.fx * a, fy = d.fy * a + wx; return [L(0) + d.sx * (1 - a) + c * fx - s * fy, L(1) + d.sy * (1 - a) + s * fx + c * fy, L(2) + d.sz * (1 - a) + d.fz * a + d.lift * ss(.4, 4, t) + Math.sin(t * d.w2 * .7 + d.w1 * 2) * .3 * a, psi, L(4)]; }
  air(d, dt) {
    const t_ = this.t - d.t0, p = this.on(d, t_), q = this.on(d, t_ + .12), t = t_ + (d.re || 0), vx = (q[0] - p[0]) / .12, vy = (q[1] - p[1]) / .12, vz = (q[2] - p[2]) / .12, h = Math.hypot(vx, vy), was = d.z; d.x = p[0]; d.y = p[1]; d.z = p[2]; d.V = Math.hypot(h, vz); const g = Math.atan2(vz, h);
    d.yaw += wrap(Math.atan2(vy, vx) - d.yaw) * Math.min(1, dt * (t < .7 ? 7 : 12)); d.roll += (p[4] * .95 + Math.sin(t * 2.1 + d.w1) * .05 - d.roll) * Math.min(1, dt * 6); d.pitch += (g * mix(.88, .72, ss(.4, 2.4, t)) + mix(.17, .04, ss(.15, 1.6, t)) - d.pitch) * Math.min(1, dt * 11);
    d.fly = Math.min(1, d.fly + dt / .11); d.amp += ((t < 1.3 ? 1 : mix(.92, .62, ss(1.3, 6, t))) - d.amp) * Math.min(1, dt * 14); d.ph += dt * TAU * d.K.f * (t < 1.1 ? 1.18 : mix(1.08, .96, ss(1.1, 6, t))); d.feet = ss(.55, 1.5, t); d.neck += (1 - d.neck) * Math.min(1, dt * 9); d.hy += (0 - d.hy) * Math.min(1, dt * 6); d.hp += (0 - d.hp) * Math.min(1, dt * 9); d.tuck = d.dip = d.up = 0; d.land = 0; d.al = 1;
    // はじめの 2 回の羽ばたきは、翼の先が水をたたく。足と腹からは、しずくが落ちる
    if (d.wet && t < 1.3) { d.drip = (d.drip || 0) - dt; if (d.drip < 0) { d.drip = .045; this.out.drops(d.x, d.y, d.z - .08, d.yaw, .5, .10 * (1.3 - t), d.s, vx * .5, vy * .5, vz * .4); if (t > .1 && t < .42) this.out.ring(d.x + (this.r() - .5) * .9, d.y + (this.r() - .5) * .9, .45 * d.s, .15, 0); } }
    if (t_ > T1 - .5 || (t > 9 && this.cam && Math.hypot(d.x - this.cam.x, d.y - this.cam.y, d.z - this.cam.z) > 430)) d.st = 'gone';
  }

  // ── 戻る。着水の点から時間をさかのぼって道を作る（u = 着水まであと何秒）
  glide(x, y, psi, s, dn, th) {
    const X = new Float32Array(NT * 5); let z = this.zw, turned = 0, w = 0, low = 1e9; for (let i = 0; i < NT; i++) { const u = i * H, V = 5 + 9.4 * (1 - Math.exp(-u / 2.3)), g = mix(7, dn, ss(.2, 1.9, u)) * D2R * (1 - ss(this.zw + 30, this.zw + 40, z) * .96), on = u > 3 && turned < th ? 1 : 0; w += (on * V / 48 * Math.min(1, (th - turned) / .5 + .15) - w) * Math.min(1, H / .6); turned += w * H; psi += s * w * H; const k = i * 5; X[k] = x; X[k + 1] = y; X[k + 2] = z; X[k + 3] = psi; X[k + 4] = Math.atan(s * w * V / 9.81); if (i > 7) low = Math.min(low, z - this.high(x, y)); x -= Math.cos(psi) * Math.cos(g) * V * H; y -= Math.sin(psi) * Math.cos(g) * V * H; z += Math.sin(g) * V * H; }
    X.low = low; return X; }
  back(g) {
    this.lure(g); this.place(g); const r = this.r, w = this.who; let b = -1e9, B = null; for (let h = 0; h < 20; h++) { const psi = h * TAU / 20 + .07, c = Math.cos(psi), s = Math.sin(psi), a = Math.min(this.F.at(g.x + c * 5, g.y + s * 5), 6); if (a < 2) continue; for (const q of [-1, 1]) for (const dn of [13, 19, 26, 34]) { const X = this.glide(g.x, g.y, psi, q, dn, 1.9 + r() * .8), k = Math.min(X.low, 6) + (X.low < 2.5 ? (X.low - 2.5) * 4 : 0) + a * .4 - (dn - 13) * .11 + (c * (g.x - w.x) + s * (g.y - w.y)) / (Math.hypot(g.x - w.x, g.y - w.y) + 1) * .4 + r() * .6; if (k > b) { b = k; B = X; } } }
    g.st = 'come'; g.path = B; const psi = B[3]; g.D.map((d, i) => [d, i]).sort((a, b) => (b[0].x - a[0].x) * Math.cos(psi) + (b[0].y - a[0].y) * Math.sin(psi)).forEach(([d], i) => { d.st = 'in'; d.tt = this.t + 25 + i * .42 + r() * .5; d.lx = d.x - 2.4 * Math.cos(psi) - g.x; d.ly = d.y - 2.4 * Math.sin(psi) - g.y; const p = this.inside([g.x + d.lx, g.y + d.ly], 1.4); d.lx = p[0] - g.x; d.ly = p[1] - g.y; d.fy = (i % 2 ? 1 : -1) * (.8 + i * .5); d.fz = (r() - .5) * 2 + i * .15; d.w1 = r() * TAU; d.w2 = .8 + r() * .6; d.lift = 0; d.fly = 1; d.feet = 1; d.wet = true; d.ph = r() * TAU; d.yaw = B[(NT - 1) * 5 + 3]; d.z = 1e3; d.neck = 1;
      for (let j = 0; j < 60; j++) { let m = 9, q = null; for (let u = 0; u < 1.9; u += .1) { const o = this.off(d, u); if (o[2] > this.zw + 1.1) continue; const e = this.F.at(o[0], o[1]); if (e < m) { m = e; q = o; } } if (m > .9) break; const [a, b] = this.F.dir(q[0], q[1]); d.lx += a * .25; d.ly += b * .25; }      // 低く入ってくるあいだは、岸でなく水の上を通る
      for (let j = 0; j < 7; j++) { let low = 1e9; for (let u = 1.1; u < 16; u += .24) { const q = this.off(d, u); low = Math.min(low, q[2] - this.high(q[0], q[1])); } if (low > 1.6) break; d.lift += 1.3; } });
  }
  off(d, t) { const P = d.g.path, u = cl(t / H, 0, NT - 2.001), i = u | 0, f = u - i, k = i * 5, L = j => P[k + j] + (P[k + 5 + j] - P[k + j]) * f, psi = L(3), a = ss(1, 7, t), c = Math.cos(psi), s = Math.sin(psi), fy = d.fy * a + Math.sin(t * d.w2 + d.w1) * .8 * a; return [L(0) + d.lx * (1 - a) - s * fy, L(1) + d.ly * (1 - a) + c * fy, L(2) + d.fz * a + d.lift * ss(.8, 4, t), psi, L(4)]; }
  come(d, dt) {
    const u = d.tt - this.t; if (u <= 0) { d.st = 'skid'; d.t0 = this.t; d.z = this.zw; d.V = 5; this.out.say?.('land', d, 1); this.out.ring(d.x, d.y, 1.3 * d.s, .36, 0); this.out.ring(d.x, d.y, .8 * d.s, .18, .12); return this.skid(d, 1e-4); }
    if (u > T1 - .3) { d.x = 1e4; return; } const p = this.off(d, u), q = this.off(d, Math.max(0, u - .12)), k = 1 / Math.min(.12, u), vx = (q[0] - p[0]) * k, vy = (q[1] - p[1]) * k, vz = (q[2] - p[2]) * k, h = Math.hypot(vx, vy), g = Math.atan2(vz, h); d.x = p[0]; d.y = p[1]; d.z = p[2]; d.V = h;
    d.yaw += wrap(Math.atan2(vy, vx) - d.yaw) * Math.min(1, dt * 10); d.roll += (p[4] + Math.sin(this.t * 2.3 + d.w1) * .13 * ss(9, 5, u) * ss(1.2, 3, u) - d.roll) * Math.min(1, dt * 6); d.land = ss(1.9, .5, u); d.pitch += (mix(g * .6 + .07, .62, d.land) - d.pitch) * Math.min(1, dt * 8); d.feet = ss(1.1, 2.6, u); const beat = u > 8.5 ? .6 : u < 1.25 ? .85 : Math.sin(this.t * .9 + d.w1) > .72 ? .45 : 0; d.amp += (beat - d.amp) * Math.min(1, dt * 9); d.ph += dt * TAU * d.K.f * (u < 1.25 ? 1.08 : .92); d.neck += (mix(1, .7, d.land) - d.neck) * Math.min(1, dt * 5); d.hp += (-.12 * d.land - d.hp) * Math.min(1, dt * 8); d.hy *= Math.exp(-dt * 4); d.fly = 1; d.al = 0;
  }
  // 降りる途中で人が池に来たら、降りずにもう 1 度上がっていく
  again(g) { const L = g.D.filter(d => d.x < 9e3), n = L.length; if (!n) { for (const d of g.D) d.st = 'gone'; g.st = 'gone'; return; } const m = k => L.reduce((a, d) => a + d[k], 0) / n, x = m('x'), y = m('y'), z = m('z'), yaw = Math.atan2(L.reduce((a, d) => a + Math.sin(d.yaw), 0), L.reduce((a, d) => a + Math.cos(d.yaw), 0)); g.st = 'left'; g.plan = this.route(x, y, z, yaw, { v0: Math.max(8, L[0].V || 12), g0: -.12 }); const P = g.plan, c = Math.cos(P[3]), s = Math.sin(P[3]);
    for (const d of g.D) { if (d.x > 9e3) { d.st = 'gone'; continue; } d.st = 'fly'; d.t0 = this.t; d.re = 3; d.sx = d.x - x; d.sy = d.y - y; d.sz = d.z - z; d.fx = c * d.sx + s * d.sy; d.fy = c * d.sy - s * d.sx; d.fz = d.sz * .4; d.wet = false; d.vm = 1; d.go = 1e9; d.w2 = .6; d.lift = 0; for (let j = 0; j < 7; j++) { let low = 1e9; for (let t = 1; t < T1 - 1; t += .24) { const p = this.on(d, t); low = Math.min(low, p[2] - this.high(p[0], p[1])); } if (low > 2) break; d.lift += 1.6; } } }
  // 着水: 足で水を引き、体が沈んで止まる
  skid(d, dt) { const t = this.t - d.t0; d.V = .45 + 4.5 * Math.exp(-t / .42); d.U = d.V; this.push(d, dt, d.V); d.z = this.zw + .05 * d.s * Math.exp(-t / .3) - .018 * d.s * Math.sin(t * 9) * Math.exp(-t / .35); d.pitch = .62 * Math.exp(-t / .26) - .10 * Math.sin(t * 7) * Math.exp(-t / .4); d.roll += -d.roll * Math.min(1, dt * 8); d.land = ss(.75, .1, t); d.feet = 0; d.amp += ((t < .22 ? .8 : .15) - d.amp) * Math.min(1, dt * 12); d.ph += dt * TAU * d.K.f; d.fly = ss(.95, .38, t); d.neck += (.65 - d.neck) * Math.min(1, dt * 5); d.hp += (-d.pitch * .5 * (1 - d.fly) - d.hp) * Math.min(1, dt * 9); d.pd += dt * 12;
    d.drip = (d.drip || 0) - dt; if (t < .8 && d.drip < 0) { d.drip = .03; const k = Math.exp(-t / .38), c = Math.cos(d.yaw), n = Math.sin(d.yaw), r = this.r; for (const q of [-1, 1]) this.out.drops(d.x + c * .16 - n * q * .09 * d.s, d.y + n * .16 + c * q * .09 * d.s, this.zw, d.yaw, 1.15 * k, .24 * k, d.s, c * d.V * .62 - n * q * .9 * k, n * d.V * .62 + c * q * .9 * k, 1.1 * k); this.out.foam(d.x - c * .1 + (r() - .5) * .16, d.y - n * .1 + (r() - .5) * .16, (.10 + .10 * r()) * d.s, .85 * k); }
    if (t > 1.15) { d.st = 'swim'; d.act = this.r() < .6 ? { n: 'shake', t: 0, T: .9 } : null; d.next = 4 + this.r() * 9; } }
  push(d, dt, v) { let x = d.x + Math.cos(d.yaw) * v * dt, y = d.y + Math.sin(d.yaw) * v * dt; const e = this.F.at(x, y); if (e < .45) { const [a, b] = this.F.dir(x, y); x += a * (.45 - e); y += b * (.45 - e); d.U *= 1 - Math.min(1, dt * 3); } d.x = x; d.y = y; }

  // ── 泳ぐ
  swim(d, dt, who) {
    const g = d.g, F = this.F, r = this.r, e = F.at(d.x, d.y), s = d.s, sleep = this.night && d.sl < .72 && d.al < .3, m = d.dist, T = g.T || 9, run = m < T * 1.5 * d.nerve && g.st === 'home' || d.go < 1e8, look = m < (d.g.see || 20.5) * d.nerve; let wx = 0, wy = 0;
    d.al += ((look || d.go < 1e8 ? 1 : g.wary > this.t ? .55 : 0) - d.al) * Math.min(1, dt * (look ? 3.2 : .5));
    if (run) { const a = Math.atan2(d.y - who.y, d.x - who.x), U = m < T * 1.15 ? .95 : .42; wx = Math.cos(a) * U; wy = Math.sin(a) * U; } else if (!d.act || d.act.n === 'shake') { const dx = g.x + d.ox - d.x, dy = g.y + d.oy - d.y, l = Math.hypot(dx, dy), k = l < .45 ? 0 : Math.min(sleep ? .12 : .62, .16 + l * .16) / l; wx = dx * k; wy = dy * k; if (d.roam) { wx += Math.cos(d.roam[0]) * d.roam[1]; wy += Math.sin(d.roam[0]) * d.roam[1]; } }
    // ほかのカモ・岸・ヨシから離れる
    for (const o of this.D) if (o !== d && (o.st === 'swim' || o.st === 'skid')) { const dx = d.x - o.x, dy = d.y - o.y, q = Math.hypot(dx, dy) || .01, R = 1.12 * (s + o.s) * .5; if (q < R) { const k = (R - q) / R * 1.7 / q; wx += dx * k; wy += dy * k; if (q < R * .6) { d.x += dx / q * dt * .35; d.y += dy / q * dt * .35; } } }
    if (e < 2.1) { const [a, b] = F.dir(d.x, d.y), k = (2.1 - e) * .5; wx += a * k; wy += b * k; }
    const w = Math.hypot(wx, wy), go = w > .07, L = 1 - Math.exp(-dt / (d.al > .5 ? .13 : .24)), want = go ? wrap(Math.atan2(wy, wx) - d.yaw) : 0; let hy = go ? cl(want, -1.15, 1.15) : d.gaze || 0, hp = 0, neck = .24 + .13 * Math.sin(this.t * .23 + d.id * 9), tuck = 0, dip = 0, up = 0, fly = 0, pitch = 0, amp = 0;
    d.yaw += cl(want * 1.25, -1.3, 1.3) * dt * (go ? cl(.35 + d.U * 1.1, 0, run ? 1.6 : 1) : 0); const U = go ? Math.min(w, run ? 1.1 : .62) * cl(1.25 - Math.abs(want) * .55, .25, 1) : 0; d.U += (U - d.U) * Math.min(1, dt / (U > d.U ? .65 : 1.5));
    d.pd += dt * TAU * (d.U > .06 || go ? 1.0 + 1.7 * d.U / Math.sqrt(s) : .12); this.push(d, dt, d.U * (1 + .10 * Math.sin(d.pd * 2)));
    if (d.pd > (d.pk || 0)) { d.pk = d.pd + TAU * (d.U > .5 ? .5 : 1); const c = this.cam; if (go && d.U > .07 && c && Math.hypot(d.x - c.x, d.y - c.y) < 34) this.out.ring(d.x - Math.cos(d.yaw) * .20 * s, d.y - Math.sin(d.yaw) * .20 * s, (.17 + .22 * d.U) * s, .10 + .03 * r(), 0, 1.9); }
    // 合間のしぐさ
    if (d.al > .45) { d.act = null; d.roam = null; } else if ((d.next -= dt) < 0 && !d.act) this.idle(d, g, sleep, e); const A = d.act; if (A) { A.t += dt; const t = A.t, k = ss(0, .5, t) * ss(A.T, A.T - .5, t);
      if (A.n === 'preen') { hy = A.s * (1.95 + .3 * Math.sin(t * 3.1 + 2 * Math.sin(t * .7))) * k; hp = (-.35 + .22 * Math.sin(t * 9)) * k; neck = mix(neck, .3, k); if ((A.w = (A.w || 0) - dt) < 0) { A.w = .55 + r() * .5; this.out.ring(d.x, d.y, .20 * s, .13, 0, 2.6); } }
      else if (A.n === 'dip') { const q = t % A.q; dip = ss(.15, .45, q) * ss(A.q * .72, A.q * .55, q); hy *= .2; if (dip > .8 && !A.o) { A.o = 1; this.out.ring(d.x + Math.cos(d.yaw) * .3 * s, d.y + Math.sin(d.yaw) * .3 * s, .34 * s, .15, 0); } if (q < .1) A.o = 0; }
      else if (A.n === 'up') { up = ss(0, .55, t) * ss(A.T, A.T - .5, t); d.pd += dt * 9 * up; d.yaw += Math.sin(t * 1.7 + d.id * 9) * .25 * dt; if ((A.w = (A.w || 0) - dt) < 0) { A.w = .38 + r() * .3; this.out.ring(d.x, d.y, .42 * s, .2, 0); } }
      else if (A.n === 'stretch') { fly = ss(.15, .4, t) * ss(A.T, A.T - .4, t); amp = .8 * fly; pitch = .85 * ss(0, .4, t) * ss(A.T, A.T - .55, t); neck = .9; d.ph += dt * TAU * 6.6; if (fly > .5 && (A.w = (A.w || 0) - dt) < 0) { A.w = .14; this.out.ring(d.x, d.y, .5 * s, .2, 0); this.out.drops(d.x, d.y, this.zw, d.yaw, .6, .06, s); } if (!A.o && fly > .5) { A.o = 1; this.out.say?.('flap', d, .5); } }
      else if (A.n === 'shake') { hy = Math.sin(t * 26) * .35 * k; }
      if (t > A.T) { d.act = null; d.next = (A.n === 'stretch' ? 6 : 2.5) + r() * 13; } }
    if (sleep) { tuck = 1; neck = 0; hy = 0; } if (d.al > .25) { const a = wrap(Math.atan2(who.y - d.y, who.x - d.x) - d.yaw), k = ss(.25, .8, d.al); hy = mix(hy, run && go ? cl(want, -.5, .5) + cl(a, -1, 1) * .35 : cl(a - Math.sign(a || 1) * .55, -1.45, 1.45), k); neck = mix(neck, 1, k); hp = mix(hp, .04, k); tuck *= 1 - k; }
    d.hy += (hy - d.hy) * L; d.hp += (hp - d.hp) * L; d.neck += (neck - d.neck) * Math.min(1, dt * (d.al > .4 ? 5 : 1.6)); d.tuck += (tuck - d.tuck) * Math.min(1, dt * (d.al > .4 ? 5 : .9)); d.dip = dip; d.up = up; d.fly = fly; d.amp = amp; d.land = 0; d.feet = 0;
    // 小さな波で上下し、こぐたびに少し左右へふれる
    const t = this.t, q = this.wind || 1, z = (Math.sin(d.x * 1.9 + t * 1.7) + Math.sin(d.y * 2.6 - t * 2.1 + 1)) * .0045 * q; d.z = this.zw + z * (.6 + .4 / s) + (pitch * .11 + d.U * .012) * s; d.pitch = pitch + Math.sin(d.x * 1.9 + t * 1.7 + 1.2) * .013 * q + d.U * .05 + Math.sin(d.pd * 2) * .008 * Math.min(1, d.U * 3); d.roll = Math.sin(d.pd) * .028 * Math.min(1, d.U * 2.4) + Math.sin(d.y * 2.6 - t * 2.1) * .014 * q; if (d.fly < .02) d.ph = 0;
  }
  idle(d, g, sleep, e) { const r = this.r, q = r(); d.gaze = (r() - .5) * 1.5; d.next = 2 + r() * 7; d.roam = null; if (sleep) return; const s = r() < .5 ? -1 : 1; if (g.U > .12 && q < .75) { if (q < .4) d.roam = [r() * TAU, .1 + r() * .16]; return; }
    if (q < .20) d.act = { n: 'preen', s, t: 0, T: 4 + r() * 7 }; else if (q < .40) { const c = 1.7 + r() * .9; d.act = { n: 'dip', t: 0, q: c, T: c * (1 + (r() * 4 | 0)) }; } else if (q < .53) d.act = { n: 'up', t: 0, T: 2.8 + r() * 2.6 }; else if (q < .585) d.act = { n: 'stretch', t: 0, T: 1.7 + r() * .6 }; else if (q < .97) d.roam = [r() * TAU, .20 + r() * .26]; if (q > .985) this.out.say?.('quack', d, .45); }
  rest(d, dt, who) { const m = d.dist, look = m < (d.g.see || 20.5) * d.nerve || d.go < 1e8 || d.g.wary > this.t; d.al += ((look ? 1 : 0) - d.al) * Math.min(1, dt * (look ? 3 : .5)); const k = ss(.25, .8, d.al), sl = d.sl < .55 || this.night, a = wrap(Math.atan2(who.y - d.y, who.x - d.x) - d.yaw); d.next -= dt; if (d.next < 0) { d.next = 3 + this.r() * 12; d.gaze = (this.r() - .5) * 2; if (this.r() < .3 && !sl) d.act = { n: 'preen', s: this.r() < .5 ? -1 : 1, t: 0, T: 4 + this.r() * 8 }; } let hy = sl ? 0 : d.gaze || 0, hp = 0, neck = sl ? 0 : .3; const A = d.act; if (A) { A.t += dt; hy = A.s * (1.9 + .3 * Math.sin(A.t * 3)); hp = -.3 + .2 * Math.sin(A.t * 9); if (A.t > A.T || k > .5) d.act = null; }
    const L = Math.min(1, dt * (d.al > .4 ? 6 : 3)); d.hy += (mix(hy, cl(a - Math.sign(a || 1) * .5, -1.45, 1.45), k) - d.hy) * L; d.hp += (mix(hp, .04, k) - d.hp) * L; d.neck += (mix(neck, 1, k) - d.neck) * L; d.tuck += ((sl ? 1 - k : 0) - d.tuck) * L; d.pitch = d.roll = d.U = d.fly = d.dip = d.up = 0; const q = d.sl > .62 || d.al > .5 ? 1 : 0; d.stand += cl(q - d.stand, -dt * 1.6, dt * 2.4); d.z = d.gz + .049 * d.s * (1 - d.stand); }
  // 体へ渡す姿勢と、水に残す跡
  show(d, dt) {
    const p = d.pose; p.x = d.x; p.y = d.y; p.z = d.z; p.yaw = d.yaw; p.pitch = d.pitch; p.roll = d.roll; p.kind = d.kind; p.fly = d.fly; p.flap = d.ph; p.amp = d.amp; p.neck = cl(d.neck); p.headYaw = d.hy; p.headPitch = d.hp; p.tuck = d.tuck; p.dip = d.dip; p.up = d.up; p.feet = d.feet; p.land = d.land; p.paddle = d.pd; p.stand = d.st === 'bank' ? d.stand : 0;
    if (d.st === 'swim' || d.st === 'skid') this.out.trail(d.i, d.x, d.y, d.yaw, d.st === 'skid' ? Math.min(1.7, d.V) : d.U, d.s, dt); else this.out.trail(d.i, 0, 0, 0, -1, 1, dt);
  }
}
