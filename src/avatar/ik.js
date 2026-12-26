// 骨の計算の道具: 四元数（x y z w を並べた配列と、その始まりの番号）・骨の列・脚と腕の逆運動学。three.js に頼らないので、Node だけでも動く（tools/mocap/check.mjs）
export const { sin, cos, sqrt, abs, min, max, atan2, asin, acos, hypot, exp, PI, floor, sign, tan } = Math;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, wrap = a => atan2(sin(a), cos(a)), damp = (hz, dt) => 1 - exp(-hz * dt);
// ── 四元数
export function qmul(o, i, a, ai, b, bi) { const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3]; o[i] = ax * bw + aw * bx + ay * bz - az * by; o[i + 1] = ay * bw + aw * by + az * bx - ax * bz; o[i + 2] = az * bw + aw * bz + ax * by - ay * bx; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz; return o; }
export const mul = (a, b) => qmul([0, 0, 0, 1], 0, a, 0, b, 0), inv = (a, i = 0) => [-a[i], -a[i + 1], -a[i + 2], a[i + 3]], get = (a, i) => [a[i], a[i + 1], a[i + 2], a[i + 3]], put = (o, i, q) => { o[i] = q[0]; o[i + 1] = q[1]; o[i + 2] = q[2]; o[i + 3] = q[3]; };
export function rot(q, i, v) { const x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3], [a, b, c] = v, p = 2 * (y * c - z * b), r = 2 * (z * a - x * c), s = 2 * (x * b - y * a); return [a + w * p + y * s - z * r, b + w * r + z * p - x * s, c + w * s + x * r - y * p]; }
export const axis = (x, y, z, a) => { const l = hypot(x, y, z) || 1, s = sin(a / 2) / l; return [x * s, y * s, z * s, cos(a / 2)]; }, qz = a => [0, 0, sin(a / 2), cos(a / 2)], qy = a => [0, sin(a / 2), 0, cos(a / 2)], qx = a => [sin(a / 2), 0, 0, cos(a / 2)];
export function nlerp(o, i, a, ai, b, bi, t) { const d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3] < 0 ? -t : t, s = 1 - t, x = a[ai] * s + b[bi] * d, y = a[ai + 1] * s + b[bi + 1] * d, z = a[ai + 2] * s + b[bi + 2] * d, w = a[ai + 3] * s + b[bi + 3] * d, l = 1 / (sqrt(x * x + y * y + z * z + w * w) || 1); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l; return o; }
export const mix = (a, b, t) => nlerp([0, 0, 0, 1], 0, a, 0, b, 0, t), pow = (q, t) => { const v = log(q); return qexp([v[0] * t, v[1] * t, v[2] * t]); };
export const log = q => { const s = q[3] < 0 ? -1 : 1, l = hypot(q[0], q[1], q[2]), a = 2 * atan2(l, q[3] * s), k = l > 1e-9 ? a / l * s : 2 * s; return [q[0] * k, q[1] * k, q[2] * k]; }, qexp = v => { const a = hypot(v[0], v[1], v[2]), k = a > 1e-9 ? sin(a / 2) / a : .5; return [v[0] * k, v[1] * k, v[2] * k, cos(a / 2)]; };
// ── ベクトル
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], norm = a => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, len = a => hypot(a[0], a[1], a[2]);
export const fromTo = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b); if (w < 1e-6) { const n = abs(a[0]) < .9 ? norm(cross(a, [1, 0, 0])) : norm(cross(a, [0, 1, 0])); return [...n, 0]; } const l = 1 / hypot(c[0], c[1], c[2], w); return [c[0] * l, c[1] * l, c[2] * l, w * l]; };
// 直交する 3 軸 d・h・d×h への回転
export const frame = (d, h) => { d = norm(d); h = norm(add(h, d, -dot(h, d))); const k = cross(d, h), m = [d[0], h[0], k[0], d[1], h[1], k[1], d[2], h[2], k[2]], t = m[0] + m[4] + m[8]; let q; if (t > 0) { const s = .5 / sqrt(t + 1); q = [(m[7] - m[5]) * s, (m[2] - m[6]) * s, (m[3] - m[1]) * s, .25 / s]; } else if (m[0] > m[4] && m[0] > m[8]) { const s = 2 * sqrt(1 + m[0] - m[4] - m[8]); q = [.25 * s, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; } else if (m[4] > m[8]) { const s = 2 * sqrt(1 + m[4] - m[0] - m[8]); q = [(m[1] + m[3]) / s, .25 * s, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; } else { const s = 2 * sqrt(1 + m[8] - m[0] - m[4]); q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, .25 * s, (m[3] - m[1]) / s]; } return q; };

// 骨の列（skel.json から、動きのデータが動かす 22 本）。初めの姿勢の向きはどの骨も単位なので、世界の回転 G をかけると、初めの姿勢の点がそのまま動く
export class Rig {
  constructor(J, B) {
    const M = Object.fromEntries(J.bones.map(b => [b.n, b])); this.J = J; this.M = M; this.B = B; this.n = B.length; this.ix = Object.fromEntries(B.map((b, i) => [b, i])); this.par = B.map(b => this.ix[M[b].p] ?? -1); this.h = B.map(b => M[b].head); this.t = B.map(b => M[b].tail); this.o = B.map((b, i) => this.par[i] < 0 ? [0, 0, 0] : sub(this.h[i], this.h[this.par[i]]));
    const h = this.h, I = this.ix, S = k => I[k]; this.legI = ['L', 'R'].map(s => ['upperLeg', 'lowerLeg', 'foot', 'toes'].map(b => S(b + s))); this.armI = ['L', 'R'].map(s => ['shoulder', 'upperArm', 'lowerArm', 'hand'].map(b => S(b + s)));
    this.L1 = len(sub(h[I.lowerLegL], h[I.upperLegL])); this.L2 = len(sub(h[I.footL], h[I.lowerLegL])); this.leg = this.L1 + this.L2; this.ank = h[I.footL][2]; const f = this.legI.map(l => sub(h[l[3]], h[l[2]])); this.out = f.map(v => atan2(v[1], v[0])); this.ball = hypot(f[0][0], f[0][1]); this.heel = -.045 * this.ank / .10658; this.tip = this.ball + .085 * this.ank / .10658;      // 足首から見た、かかと・指の付け根・つま先（足の向きに沿って）
    this.rl = this.legI.map(([a, b, c]) => [inv(frame(sub(h[b], h[a]), [0, 1, 0])), inv(frame(sub(h[c], h[b]), [0, 1, 0]))]); this.ro = this.out.map(a => qz(-a)); this.G = new Float64Array(this.n * 4); this.P = B.map(() => [0, 0, 0]);
  }
  // 親に対する回転 q と腰の位置から、世界の回転 G と根もとの位置 P を出す（from 番目から）
  fk(q, hip, from = 0) { const { G, P, par, o } = this; for (let i = from; i < this.n; i++) { const p = par[i]; if (p < 0) { put(G, 0, get(q, 0)); P[0] = [...hip]; } else { qmul(G, i * 4, G, p * 4, q, i * 4); P[i] = add(P[p], rot(G, p * 4, o[i])); } } return P; }
  // 脚: 股関節 a から足首 c へ。ひざは pole（曲がる軸）で決める。G と q を書きかえ、届いた足首の位置を返す
  leg2(q, s, c, pole, foot, stretch = .999) {
    const { G, P, L1, L2 } = this, [u, l, f, t] = this.legI[s], a = P[u], v = sub(c, a), d = hypot(...v) || 1e-6, e = clamp(d, abs(L1 - L2) + .02, this.leg * stretch), n = [v[0] / d, v[1] / d, v[2] / d], ax = norm(add(pole, n, -dot(pole, n))), g = cross(ax, n), th = acos(clamp((L1 * L1 + e * e - L2 * L2) / (2 * L1 * e), -1, 1)), d1 = norm(add([n[0] * cos(th), n[1] * cos(th), n[2] * cos(th)], g, -sin(th))), kn = add(a, d1, L1), an = add(a, n, e), d2 = sub(an, kn);
    put(G, u * 4, mul(frame(d1, ax), this.rl[s][0])); put(G, l * 4, mul(frame(d2, ax), this.rl[s][1])); if (foot) put(G, f * 4, foot); P[l] = kn; P[f] = an; for (const [i, p] of [[u, this.par[u]], [l, u], [f, l]]) put(q, i * 4, mul(inv(G, p * 4), get(G, i * 4))); qmul(G, t * 4, G, f * 4, q, t * 4); P[t] = add(an, rot(G, f * 4, this.o[t])); return an;
  }
  // 骨 i の世界の回転を g にする（子は、親に対する回転のままついてくる。あとで fk(from) を呼ぶ）
  set(q, i, g) { put(this.G, i * 4, g); const p = this.par[i]; put(q, i * 4, p < 0 ? g : mul(inv(this.G, p * 4), g)); }
  // 腕: 手首を c へ。ひじは今の曲がる面のまま
  arm2(q, s, c) {
    const { G, P } = this, [, u, l, h] = this.armI[s], a = P[u], b = P[l], w = P[h], A = len(sub(b, a)), B = len(sub(w, b)), v = sub(c, a), d = hypot(...v) || 1e-6, e = clamp(d, abs(A - B) + .01, (A + B) * .999), n = norm(v), k = sub(b, a); let g = add(k, n, -dot(k, n)); if (len(g) < 1e-4) g = [0, 0, -1]; g = norm(g); const th = acos(clamp((A * A + e * e - B * B) / (2 * A * e), -1, 1)), d1 = add([n[0] * cos(th), n[1] * cos(th), n[2] * cos(th)], g, sin(th)), el = add(a, d1, A), wr = add(a, n, e), gh = get(G, h * 4);
    this.set(q, u, mul(fromTo(norm(k), norm(d1)), get(G, u * 4))); const f = rot(G, u * 4, sub(this.h[h], this.h[l])); let gl = mul(get(G, u * 4), get(q, l * 4)); const now = rot(gl, 0, sub(this.h[h], this.h[l])); gl = mul(fromTo(norm(now), norm(sub(wr, el))), gl); P[l] = el; P[h] = wr; this.set(q, l, gl); this.set(q, h, gh); return f && wr;
  }
}
// 2 次の遅れ（行き過ぎない、ばね）。x に近づく。v は速さ
export const spring = (s, x, w, dt) => { const n = max(1, Math.ceil(w * dt / .25)), h = dt / n; for (let i = 0; i < n; i++) { s.v += (w * w * (x - s.x) - 2 * w * s.v) * h; s.x += s.v * h; } return s.x; };
