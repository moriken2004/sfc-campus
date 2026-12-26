// 飛ばされた体: 13 の部分を関節でつないだ剛体として落とす。関節は人の曲がる範囲を守り、身を守る姿勢へ弱く引く。床と壁に当たり、転がって止まる。three.js に頼らない
// 解き方: 位置を直す方法（XPBD。Müller ほか 2020）。1 コマを細かく割り、割った 1 回ごとに 1 度ずつ解く。重さは体全体を 1 とする
import { sin, cos, sqrt, abs, min, max, PI, hypot, exp, clamp, lerp, step, damp, qmul, mul, inv, get, put, rot, axis, qy, log, qexp, dot, cross, sub, add, norm, len, frame } from './ik.js';
const S = 'LR', KNEE = [0, 1, 0];
// 1 つの部分: 骨 b, 親 p, 関節の位置 a, 重さ m, 重心 c, 長い向き d と長さ l・太さ r（慣性を出す）, 当たりの球 s = [[初めの姿勢での位置, 半径], …]
const parts = R => {
  const I = R.ix, h = n => R.h[I[n]], t = n => R.t[I[n]], mid = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), k = R.leg / .8126, at = (o, x, y, z) => [o[0] + x * k, o[1] + y * k, o[2] + z * k], Z = [0, 0, 1], hp = h('hips'), up = h('upperChest'), hd = h('head'), L = [
    { b: 'hips', p: -1, a: hp, m: .17, c: at(hp, -.005, 0, .03), d: Z, l: .24, r: .15, s: [[at(hp, .01, .085, -.02), .105], [at(hp, .01, -.085, -.02), .105], [at(hp, -.05, 0, -.03), .08], [at(hp, .045, 0, .06), .07]] },
    { b: 'chest', p: 0, a: h('chest'), m: .33, c: at(up, 0, 0, .02), d: Z, l: .34, r: .16, s: [[at(up, 0, .12, .10), .085], [at(up, 0, -.12, .10), .085], [at(up, .02, .08, -.06), .10], [at(up, .02, -.08, -.06), .10], [at(up, -.035, 0, .12), .085], [at(up, -.13, 0, -.05), .055]] },
    { b: 'head', p: 1, a: h('neck'), m: .08, c: at(hd, .025, 0, .07), d: Z, l: .26, r: .09, s: [[at(hd, .005, 0, .08), .095], [at(hd, .055, 0, .03), .075]] }];
  for (const s of S) { const u = h('upperArm' + s), e = h('lowerArm' + s), w = h('hand' + s), f = t('hand' + s), i = L.length; L.push({ b: 'upperArm' + s, p: 1, a: u, m: .028, c: mid(u, e, .45), d: norm(sub(e, u)), l: len(sub(e, u)), r: .045, s: [[e, .042]] }, { b: 'lowerArm' + s, p: i, a: e, m: .022, c: mid(e, f, .5), d: norm(sub(f, e)), l: len(sub(f, e)), r: .035, s: [[w, .032], [add(f, norm(sub(f, w)), .05 * k), .026]] }); }
  for (const s of S) { const u = h('upperLeg' + s), n = h('lowerLeg' + s), a = h('foot' + s), y = h('toes' + s), e = t('toes' + s), i = L.length; L.push({ b: 'upperLeg' + s, p: 0, a: u, m: .11, c: mid(u, n, .43), d: norm(sub(n, u)), l: len(sub(n, u)), r: .075, s: [[mid(u, n, .5), .075], [n, .056]] }, { b: 'lowerLeg' + s, p: i, a: n, m: .045, c: mid(n, a, .43), d: norm(sub(a, n)), l: len(sub(a, n)), r: .05, s: [[mid(n, a, .4), .055]] }, { b: 'foot' + s, p: i + 1, a, m: .016, c: mid(a, y, .4), d: norm(sub(y, a)), l: .24, r: .05, s: [[at(a, -.04, 0, -.065), .04], [[y[0], y[1], .035 * k], .035], [[e[0], e[1], .03 * k], .028]] }); }
  // 関節の曲がる範囲: 真ん中の姿勢 C と、そこからの回転の幅 e（軸の組 F から見て）。g: 姿勢へ引く強さ, v: ねばり
  const J = { chest: [qy(.2), null, [.32, .5, .42], 3.2, 9], head: [qy(.05), null, [.42, .6, .8], .7, 12] }; for (const s of S) { const o = s === 'L' ? 1 : -1, e = h('lowerArm' + s), w = h('hand' + s), b = R.M['lowerArm' + s].bend; J['upperArm' + s] = [qexp([.55 * o, -.75, 0]), null, [1.15, 1.5, 1.0], .45, 9]; J['lowerArm' + s] = [axis(...b, 1.15), frame(sub(w, e), b), [.8, 1.13, .06], .22, 9]; J['upperLeg' + s] = [qexp([.12 * o, -.75, 0]), null, [.42, 1.1, .45], 2.2, 9]; J['lowerLeg' + s] = [qy(1.15), null, [.05, 1.12, .06], 1.0, 9]; J['foot' + s] = [qy(.25), null, [.25, .5, .25], .12, 10]; }
  for (const b of L) { const m = b.m, ip = m * (b.l * b.l / 12 + b.r * b.r / 4), ia = max(m * b.r * b.r / 2, ip * .3); b.im = 1 / m; b.ip = 1 / ip; b.ia = 1 / ia - 1 / ip; b.i = I[b.b]; b.r0 = sub(b.a, b.c); b.x = [0, 0, 0]; b.q = [0, 0, 0, 1]; b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.x0 = [0, 0, 0]; b.q0 = [0, 0, 0, 1]; b.s = b.s.map(([p, r]) => ({ p: sub(p, b.c), r: r * k, o: 0, n: Z, g: -1e9, sl: 0, hit: 0, n2: null, g2: 0 })); if (b.p >= 0) { const [C, F, e, g, v] = J[b.b]; Object.assign(b, { C, Ci: inv(C), F, Fi: F && inv(F), e, g, vi: v, T: [0, 0, 0, 1], rp: sub(b.a, L[b.p].c) }); } }
  return L;
};
// 部分 b の、世界の向き n まわりの回りにくさの逆数をかける
const II = (b, n) => { const u = rot(inv(b.q), 0, n), k = dot(b.d, u) * b.ia; return rot(b.q, 0, [u[0] * b.ip + b.d[0] * k, u[1] * b.ip + b.d[1] * k, u[2] * b.ip + b.d[2] * k]); };
const turn = (b, v, k = 1) => { const q = b.q, x = v[0] * k * .5, y = v[1] * k * .5, z = v[2] * k * .5, a = q[0], c = q[1], d = q[2], w = q[3], n = [a + x * w + y * d - z * c, c + y * w + z * a - x * d, d + z * w + x * c - y * a, w - x * a - y * c - z * d], l = 1 / hypot(...n); q[0] = n[0] * l; q[1] = n[1] * l; q[2] = n[2] * l; q[3] = n[3] * l; };

export class Tumble {
  constructor(rig, floor, push) { this.R = rig; this.floor = floor; this.push = push; this.L = parts(rig); this.on = false; this.t = 0; }
  // いまの姿勢（G: 骨の世界の回転, P: 根もとの世界の位置）から始める。v: 飛ばされる速さ, d: 向き（水平の単位）, fw: 体の前の向き
  start(G, P, v, d, fw, seed = 0) {
    const h = n => { const x = sin((seed + n) * 127.1 + 3.7) * 43758.5; return (x - Math.floor(x)) * 2 - 1; }; this.h = h; this.t = 0; this.ac = 0; this.on = true; this.ht = 0; this.sleep = 0; const L = this.L; this.cm = [0, 0, 0];
    for (const b of L) { put(b.q, 0, get(G, b.i * 4)); b.x = add(P[b.i], rot(b.q, 0, sub(b.c, this.R.h[b.i]))); this.cm = add(this.cm, b.x, b.m); for (const s of b.s) { s.sl = 0; s.hit = 0; s.g = -1e9; } }
    // 上体が先に行くように回す。地面に着くころに、ちょうど横になる速さ
    const c = this.cm, f = this.floor(c[0], c[1], c[2] + .3, 60), H = max(.3, c[2] - (f ? f.z : c[2] - 1) - .22), T = this.T = (v[2] + sqrt(v[2] * v[2] + 19.6 * H)) / 9.8, a = (1.42 + .22 * h(1)) / T, w = [-d[1] * a, d[0] * a, .55 * h(2) / T]; this.d = d; this.al = Math.atan2(fw[0] * d[1] - fw[1] * d[0], dot([...fw, 0], [...d, 0])); this.w0 = w;
    for (const b of L) { const r = sub(b.x, c); b.v = add(v, cross(w, r)); b.w = [...w]; } this.goal(0);
  }
  kick(v) { for (const b of this.L) b.v = add(b.v, v); this.t = 0; this.ht = 0; this.sleep = 0; this.on = true; }

  // 身を守る姿勢（親に対する回転の目標）。飛んでいる間は、手足が飛ぶ向きと逆に残り、着く前に縮めて手を出す。落ちたら力を抜く
  goal(dt) {
    const { al, h } = this, f = cos(al), s = sin(al), t = this.t, k = this.ht ? 0 : step(.18, max(.4, this.T - .12), t), bk = clamp(-f * 1.3), fr = clamp(f * 1.3), sd = clamp(abs(s) * 1.2), lie = this.ht ? step(0, .5, this.t - this.ht) : 0, up = rot(this.L[1].q, 0, [1, 0, 0])[2], G = {}, put3 = (n, w, v) => { const g = G[n] ||= [0, 0, 0, 0]; if (w > 0) { g[3] += w; for (let i = 0; i < 3; i++) g[i] += v[i] * w; } };
    // 後ろへ飛ぶ
    put3('chest', bk, [0, .35 + .2 * k, .15 * h(3)]); put3('head', bk, [0, .35 + .25 * k, .1 * h(4)]);
    // 前へ飛ぶ
    put3('chest', fr, [0, lerp(-.28, .1, k), .15 * h(3)]); put3('head', fr, [0, lerp(.1, -.35, k), .2 * h(4)]);
    // 横へ飛ぶ: 上体が、残る足のほうへ曲がる
    const o = Math.sign(s) || 1; put3('chest', sd, [.28 * o * (1 - k) - .1 * o, .22 + .2 * k, .25 * o * k]); put3('head', sd, [.25 * o, .1, 0]);
    for (const [i, L] of [[0, 'L'], [1, 'R']]) {
      const m = i ? -1 : 1, r = h(10 + i) * .22, near = o === m ? 1 : 0;                        // near: 地面に近いほうの腕と脚
      put3('upperArm' + L, bk, [(.35 + .25 * k + r) * m, -(1.15 - .55 * k + r), 0]); put3('lowerArm' + L, bk, [.55 + .5 * k + r]); put3('upperLeg' + L, bk, [.12 * m, -(.75 + .15 * k + r * 1.6), 0]); put3('lowerLeg' + L, bk, [.45 + .5 * k - r]);
      put3('upperArm' + L, fr, [(.55 - .2 * k) * m, lerp(.55, -2.0, k) + r, 0]); put3('lowerArm' + L, fr, [.35 + .45 * k + r]); put3('upperLeg' + L, fr, [.10 * m, lerp(.22, -.35, k) + r * 1.5, 0]); put3('lowerLeg' + L, fr, [.55 + .35 * k + r]);
      put3('upperArm' + L, sd, [(near ? .9 : 1.1 - .5 * k) * m, -(near ? .7 : .4) + r, 0]); put3('lowerArm' + L, sd, [.6 + .4 * k + r]); put3('upperLeg' + L, sd, [(near ? -.05 : .25) * m, -(near ? .75 : .35) - .15 * k + r, 0]); put3('lowerLeg' + L, sd, [(near ? 1.0 : .55) + .2 * k]);
      put3('foot' + L, 1, [0, .35, 0]);
    }
    const soft = this.ht ? lerp(.40, .05, step(0, .4, this.t - this.ht)) : lerp(.6, 1, step(0, .2, t)); for (const b of this.L) { if (b.p < 0) continue; const g = G[b.b]; let v = [0, 1, 2].map(i => (g[i] || 0) / (g[3] || 1)); if (lie) { const m = b.b.slice(-1) === 'L' ? 1 : -1, z = /^upperArm/.test(b.b) ? [(.55 + .15 * h(24 + m)) * m, -.35 * up - .1, 0] : /^lowerArm/.test(b.b) ? [.75, 0, 0] : /^upperLeg/.test(b.b) ? [.22 * m, -.22 + .12 * h(20 + m), 0] : /^lowerLeg/.test(b.b) ? [up > -.2 ? .32 + .25 * h(22 + m) : .06, 0, 0] : [0, b.b === 'chest' ? .06 : 0, 0]; v = v.map((x, i) => lerp(x, z[i], lie * .8)); }
      b.T = /^lowerArm/.test(b.b) ? axis(...this.R.M[b.b].bend, v[0]) : /^lowerLeg/.test(b.b) ? qy(v[0]) : qexp(v); b.k = b.g * soft; b.vk = b.vi * lerp(1, .45, lie); }
  }

  // dt 秒進める。to: ゲームの体の位置と速さ { x, y, vx, vy }（重心を、ここへゆるく引く）。短すぎる時間で解くと、残ったずれの直しが大きな速さに化けるので、ためてから解く
  step(dt, to) {
    if ((this.ac = (this.ac || 0) + dt) < .0011) return this.ht; dt = this.ac; this.ac = 0; const L = this.L; this.t += dt; this.goal(dt); let c = [0, 0, 0], vc = [0, 0, 0], ke = 0, hit = 0; for (const b of L) { c = add(c, b.x, b.m); vc = add(vc, b.v, b.m); }
    if (to) { const g = this.ht ? 7 : 3.5, e = [to.x - c[0], to.y - c[1]], l = hypot(...e), m = l > .5 ? .5 / l : 1, ax = (g * g * e[0] * m + 2 * g * (to.vx - vc[0])) * dt, ay = (g * g * e[1] * m + 2 * g * (to.vy - vc[1])) * dt; for (const b of L) { b.v[0] += ax; b.v[1] += ay; } }
    // 床と壁は 1 コマに 1 度だけ見て、平らな面として持つ。急に深く入った所は、少しずつ押し出す
    for (const b of L) for (const s of b.s) {
      const p = add(b.x, rot(b.q, 0, s.p)), f = this.floor(p[0], p[1], p[2] + .32, 3); if (f) { s.n = f.n; s.g = dot(f.n, [p[0], p[1], f.z]); const d = s.r - (dot(s.n, p) - s.g); s.sl = d > .05 + max(0, -dot(b.v, s.n)) * dt * 1.5 && d > s.sl + .03 ? d : max(0, s.sl - dt * 1.6); } else { s.g = -1e9; s.sl = 0; }
      s.n2 = null; if (this.push && s.r > .045) { const q = { x: p[0], y: p[1], z: p[2] }; if (this.push(q, s.r)) { const e = [q.x - p[0], q.y - p[1], q.z - p[2]], l = len(e); if (l > 1e-4 && l < .4 && abs(e[2]) < l * .7) { s.n2 = [e[0] / l, e[1] / l, e[2] / l]; s.g2 = dot(s.n2, [q.x, q.y, q.z]) - s.r; } } }
    }
    const n = max(1, Math.ceil(dt / .0014)), h = dt / n, h2 = 1 / (h * h); for (let i = 0; i < n; i++) {
      for (const b of L) { b.x0 = b.x; b.v[2] -= 9.8 * h; const v = len(b.v), w = len(b.w); if (v > 16) b.v = b.v.map(x => x * 16 / v); if (w > 22) b.w = b.w.map(x => x * 22 / w); b.x = add(b.x, b.v, h); put(b.q0, 0, b.q); turn(b, b.w, h); }
      for (const b of L) if (b.p >= 0) this.joint(b, L[b.p], h2); if (i % 2) this.apart(); for (const b of L) for (const s of b.s) if (this.touch(b, s, h)) hit = 1;
      for (const b of L) { b.v = [(b.x[0] - b.x0[0]) / h, (b.x[1] - b.x0[1]) / h, (b.x[2] - b.x0[2]) / h]; const d = mul(b.q, inv(b.q0)), k = (d[3] < 0 ? -2 : 2) / h; b.w = [d[0] * k, d[1] * k, d[2] * k]; }
      const lz = this.ht ? 1.6 : .25, dv = exp(-lz * h * .4), dw = exp(-lz * h * 1.6); for (const b of L) { b.v = b.v.map(x => x * dv); b.w = b.w.map(x => x * dw); if (b.p < 0) continue; const a = L[b.p], r = sub(b.w, a.w), l = len(r); if (l < 1e-6) continue; const u = r.map(x => x / l), wa = dot(u, II(a, u)), wb = dot(u, II(b, u)), j = -l * (1 - exp(-b.vk * h)) / (wa + wb); a.w = add(a.w, II(a, u), -j); b.w = add(b.w, II(b, u), j); }
    }
    for (const b of L) ke = max(ke, len(b.v)); const trunk = L[0].s.concat(L[1].s, L[2].s).some(s => s.hit); for (const b of L) for (const s of b.s) s.hit = 0; if (hit && trunk && !this.ht) this.ht = this.t; this.ke = ke; this.sleep = ke < .55 && this.ht ? this.sleep + dt : 0; this.cm = c; return this.ht;
  }
  joint(b, a, h2) {
    // 曲がる範囲: 真ん中の姿勢からの回転を、軸ごとの幅に収める。収まっていれば、目標の姿勢へ弱く引く
    const r = mul(inv(a.q), b.q), e0 = log(mul(b.Ci, r)), e = b.F ? rot(b.Fi, 0, e0) : e0, l = b.e, c = [clamp(e[0], -l[0], l[0]), clamp(e[1], -l[1], l[1]), clamp(e[2], -l[2], l[2])], out = c[0] !== e[0] || c[1] !== e[1] || c[2] !== e[2]; this.bend(b, a, b.T, 1 / (b.k + 1e-6) * h2); if (out) this.bend(b, a, mul(b.C, qexp(b.F ? rot(b.F, 0, c) : c)), 0);
    // 関節の点を合わせる
    const ra = rot(a.q, 0, b.rp), rb = rot(b.q, 0, b.r0), d = [b.x[0] + rb[0] - a.x[0] - ra[0], b.x[1] + rb[1] - a.x[1] - ra[1], b.x[2] + rb[2] - a.x[2] - ra[2]], m = len(d); if (m < 1e-7) return; const n = [d[0] / m, d[1] / m, d[2] / m], xa = cross(ra, n), xb = cross(rb, n), k = m / (a.im + b.im + dot(xa, II(a, xa)) + dot(xb, II(b, xb))); a.x = add(a.x, n, k * a.im); b.x = add(b.x, n, -k * b.im); const ta = II(a, xa), tb = II(b, xb); turn(a, ta, k); turn(b, tb, -k);
  }
  // 前腕と手が、胴にめりこまないように（胴はだ円の筒とみる）。すねどうしも離す
  apart() {
    const L = this.L, k = this.R.leg / .8126; for (const i of [4, 6]) for (const a of [L[0], L[1]]) for (const s of L[i].s) { const b = L[i], rb = rot(b.q, 0, s.p), u = rot(inv(a.q), 0, sub(add(b.x, rb), a.x)), A = (.115 * k + s.r), B = (a.p < 0 ? .15 : .155) * k + s.r, z = abs(u[2]) - .17 * k; if (z > 0) continue; const e = hypot(u[0] / A, u[1] / B); if (e >= 1 || e < 1e-3) continue; const g = [u[0] / (A * A), u[1] / (B * B), 0], l = hypot(g[0], g[1]), n = rot(a.q, 0, [g[0] / l, g[1] / l, 0]), d = min((1 - e) * e / l, .02); this.pair(b, rb, a, rot(a.q, 0, u), n, d); }
    const p = L[8], q = L[11], d = sub(p.x, q.x), l = len(d); if (l < .12 * k && l > 1e-3) this.pair(p, [0, 0, 0], q, [0, 0, 0], d.map(v => v / l), min(.12 * k - l, .01));
  }
  pair(b, rb, a, ra, n, d) { const xa = cross(ra, n), xb = cross(rb, n), ia = II(a, xa), ib = II(b, xb), k = d / (a.im + b.im + dot(xa, ia) + dot(xb, ib)); a.x = add(a.x, n, -k * a.im); b.x = add(b.x, n, k * b.im); turn(a, ia, -k); turn(b, ib, k); }
  bend(b, a, T, al) { const v = log(mul(mul(a.q, T), inv(b.q))), t = len(v); if (t < 1e-5) return; const n = [v[0] / t, v[1] / t, v[2] / t], ia = II(a, n), ib = II(b, n), k = t / (dot(n, ia) + dot(n, ib) + al); turn(b, ib, k); turn(a, ia, -k); }
  touch(b, s, h) {
    let any = 0; for (const w of [0, 1]) {
      if (w && !s.n2) break; const n = w ? s.n2 : s.n, r0 = rot(b.q, 0, s.p), r = add(r0, n, -s.r), p = add(b.x, r), d = dot(n, p) - (w ? s.g2 : s.g) + (w ? 0 : s.sl); if (d >= 0) continue; any = 1; s.hit = 1; const x = cross(r, n), ix = II(b, x), W = b.im + dot(x, ix), k = -d / W; b.x = add(b.x, n, k * b.im); turn(b, ix, k);
      // すべり止め: 押し返した量に応じて、横の動きを止める
      const q0 = add(b.x0, rot(b.q0, 0, s.p)), q1 = add(b.x, rot(b.q, 0, s.p)); let m = sub(q1, q0); m = add(m, n, -dot(m, n)); const l = len(m); if (l > 1e-7) { const u = m.map(v => v / l), y = cross(r, u), iy = II(b, y), Wt = b.im + dot(y, iy), f = min(l / Wt, k * .55); b.x = add(b.x, u, -f * b.im); turn(b, iy, -f); }
    }
    return any;
  }
  // 骨の世界の回転（22 本ぶんを out に）と、腰の骨の位置
  pose(out) {
    const R = this.R, I = R.ix, L = this.L, q = n => L.find(b => b.b === n).q, set = (n, g) => put(out, I[n] * 4, g), P = q('hips'), C = q('chest'), H = q('head'); set('hips', P); const v = log(mul(inv(P), C)); set('spine', mul(P, qexp(v.map(x => x * .3)))); set('chest', mul(P, qexp(v.map(x => x * .65)))); set('upperChest', C); const u = log(mul(inv(C), H)); set('neck', mul(C, qexp(u.map(x => x * .5)))); set('head', H);
    for (const s of S) { set('shoulder' + s, C); for (const n of ['upperArm', 'lowerArm', 'upperLeg', 'lowerLeg', 'foot']) set(n + s, q(n + s)); set('hand' + s, q('lowerArm' + s)); set('toes' + s, q('foot' + s)); } return add(L[0].x, rot(P, 0, sub(R.h[0], L[0].c)));
  }
}
