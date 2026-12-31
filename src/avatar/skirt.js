// 長いスカートとコートのすそ: 腰から下を、まわり n 本 × 高さ数段の骨で動かす。
// 布は向きごとに、腰から「脚の外側をぴんと通る線」をたどり、最後に触れた所（上げた足ならかかと）の先からは垂れる。だから、脚がすそを突き抜けない
import * as T from '../../lib/three.module.min.js';
const I = new T.Matrix4(), W = new T.Vector3(), a = new T.Vector3(), e = new T.Vector3(), d = new T.Vector3(), ss = (x, y, v) => { v = Math.min(1, Math.max(0, (v - x) / (y - x))); return v * v * (3 - 2 * v); };
const LO = .72, HI = 1.18;        // 段の長さの、もとの長さに対する下と上の限り
export class Hem {
  // o: { n: 本数, z: 段の高さ, top: 腰の高さ }（build/avatar/outfit.py）。bones: 体の骨, K: 骨組み, list: [[骨, 初めの場所]]（向き → 段の順）
  constructor(o, bones, K, list) {
    const at = n => new T.Vector3(...K.bones.find(q => q.n === n).head); this.o = o; this.B = bones; this.h = at('hips'); const m = o.z.length, step = Math.PI / o.n; this.q0 = 1 / Math.cos(step); this.g0 = step * 1.35; this.g1 = step * 3.0;
    this.pts = []; for (const s of ['L', 'R']) { const u = at('upperLeg' + s), l = at('lowerLeg' + s), f = at('foot' + s), on = (n, p, r) => this.pts.push({ b: bones[n + s], v: p.clone().sub(at(n + s)), r, q: new T.Vector3() }), mix = (p, q, t) => p.clone().lerp(q, t);
      on('upperLeg', mix(u, l, .55), .080); on('upperLeg', mix(u, l, .8), .066); on('lowerLeg', l, .060); for (const [t, r] of [[.25, .066], [.5, .063], [.75, .054]]) on('lowerLeg', mix(l, f, t), r); on('foot', f, .054); on('foot', f.clone().add(e.set(-.055, 0, -.045)), .035); on('foot', f.clone().add(e.set(.10, 0, -.055)), .035); on('foot', f.clone().add(e.set(.175, 0, -.06)), .025); }
    this.c = Array.from({ length: o.n }, (_, i) => { const t = 2 * Math.PI * i / o.n, x = Math.cos(t), y = Math.sin(t), j = Array.from({ length: m }, (_, k) => { const [bone, r] = list[i * m + k], v = new T.Vector3(...r); return { bone, r: v, p: v.clone().sub(this.h), v: new T.Vector3(), t: new T.Vector3(), N: new T.Vector3() }; }), r0 = j[0].r.clone(); r0.x *= .95; r0.y *= .95; r0.z = o.top; let q = r0;
      for (const s of j) { s.dir = s.r.clone().sub(q); s.len = s.dir.length(); s.dir.divideScalar(s.len); s.a = Math.atan2(s.dir.x * x + s.dir.y * y, -s.dir.z); s.y = -(s.r.x - r0.x) * y + (s.r.y - r0.y) * x; q = s.r; } return { x, y, t, top: r0.sub(this.h), j, L: j.reduce((n, s) => n + s.len, 0), P: j.map(() => [0, 0]) }; }); this.on = false;
  }
  reset() { this.on = false; }
  // 1 つの向きの、布の通り道。o は外へ、z は上へ
  path(c) {
    const o0 = c.top.x * c.x + c.top.y * c.y, z0 = c.top.z, ob = []; for (const p of this.pts) {
      const R = Math.hypot(p.q.x, p.q.y); if (R < .02) continue; let g = Math.abs(Math.atan2(p.q.y, p.q.x) - c.t) % (2 * Math.PI); if (g > Math.PI) g = 2 * Math.PI - g; g = 1 - ss(this.g0, this.g1, g); if (g < .02) continue;
      const D = Math.hypot(R - o0, p.q.z - z0); g *= 1 - ss(c.L - .10, c.L + .02, D); if (g > .02) ob.push([(R + p.r) * this.q0 * g, p.q.z + p.r * .8 * Math.max(0, Math.min(1, (R - .2) * 4))]); }
    let O = o0, Z = z0, k = 0, left = c.j[0].len, live = ob, off = false; const m = c.j.length;
    while (k < m) {
      let A = off ? c.j[k].a * .3 : c.j[k].a, hit = null; for (const p of live) { const x = p[0] - O, y = Z - p[1], t = Math.atan2(x, y); if (t > A && t < 2.6) { A = t; hit = p; } }
      let D = hit ? Math.hypot(hit[0] - O, hit[1] - Z) : 1e9; if (hit) live = live.filter(p => p !== hit && Math.hypot(p[0] - o0, p[1] - z0) > Math.hypot(hit[0] - o0, hit[1] - z0) - .02);
      const s = Math.sin(A), h = Math.cos(A); while (k < m && D >= left) { O += s * left; Z -= h * left; D -= left; c.P[k][0] = O; c.P[k][1] = Z; if (++k < m) left = c.j[k].len; if (!hit) break; } if (hit && k < m) { off = true; O += s * D; Z -= h * D; left -= D; }
    }
    for (let it = 0; it < 4; it++) for (const p of ob) {                          // 段と段のあいだの直線が、脚の角を切り落とさないように外へ寄せる
      let x0 = o0, y0 = z0; for (let i = 0; i < m; i++) { const q = c.P[i], ux = q[0] - x0, uz = q[1] - y0, l2 = ux * ux + uz * uz, f = ((p[0] - x0) * ux + (p[1] - y0) * uz) / l2; if (f > 0 && f < 1) { const l = Math.sqrt(l2), nx = -uz / l, nz = ux / l, w = (p[0] - x0) * nx + (p[1] - y0) * nz; if (w > 0 && w < .2) { const b = i ? 1 - f : 0, S = Math.max(.35, b * b + f * f); q[0] += nx * w * f / S; q[1] += nz * w * f / S; if (i) { c.P[i - 1][0] += nx * w * b / S; c.P[i - 1][1] += nz * w * b / S; } } } x0 = q[0]; y0 = q[1]; } }
    { let x0 = o0, y0 = z0; for (let i = 0; i < m; i++) { const q = c.P[i], L = c.j[i].len, ux = q[0] - x0, uz = q[1] - y0, l = Math.hypot(ux, uz) || 1e-6, k = Math.min(L * HI, Math.max(L * LO, l)) / l; q[0] = x0 + ux * k; q[1] = y0 + uz * k; x0 = q[0]; y0 = q[1]; } }        // 布はほとんど伸び縮みしない。膝が腰のすぐ前へ来る姿勢（起き上がり）でも、段の長さを守る
    let x0 = o0, y0 = z0; c.j.forEach((s, i) => { const q = c.P[i], n = c.P[i + 1] || q, ux = n[0] - x0, uz = n[1] - y0, l = Math.hypot(ux, uz) || 1; s.t.set(c.x * q[0] - c.y * s.y, c.y * q[0] + c.x * s.y, q[1]); s.N.set(-uz / l * c.x, -uz / l * c.y, ux / l); x0 = q[0]; y0 = q[1]; });
  }
  update(dt) {
    const H = this.B.hips.matrixWorld; I.copy(H).invert(); for (const p of this.pts) p.q.copy(p.v).applyMatrix4(p.b.matrixWorld).applyMatrix4(I);
    W.set(0, 0, 1).transformDirection(I); const fl = this.floor === undefined ? -9 : this.floor + .012, n = dt > 0 ? Math.min(6, Math.ceil(dt * 90)) : 1, h = Math.min(dt, .1) / n;
    for (const c of this.c) {
      this.path(c); let q = c.top; c.j.forEach((s, k) => {
        const t = s.t; if (!this.on) { s.p.copy(t); s.v.set(0, 0, 0); } else { const K = [900, 620, 420, 330][k] ?? 330, D = 2 * Math.sqrt(K) * .82; for (let i = 0; i < n; i++) { s.v.addScaledVector(e.copy(t).sub(s.p), K * h).multiplyScalar(Math.exp(-D * h)); s.p.addScaledVector(s.v, h); } }
        const o = a.copy(s.p).sub(t).dot(s.N); if (o < 0) { s.p.addScaledVector(s.N, -o); const v = s.v.dot(s.N); if (v < 0) s.v.addScaledVector(s.N, -v); }                 // 遅れても、脚より内へは入らない
        const wz = e.copy(s.p).applyMatrix4(H).z; if (wz < fl) s.p.addScaledVector(W, fl - wz);
        { const l = d.copy(s.p).sub(q).length(), L = s.len, r = Math.min(L * HI, Math.max(L * LO, l)); if (r !== l) { if (l > 1e-5) d.multiplyScalar(1 / l); else d.copy(s.dir); s.p.copy(q).addScaledVector(d, r); const v = s.v.dot(d); if (l > r ? v > 0 : v < 0) s.v.addScaledVector(d, -v); } const V = s.v.length(); if (V > 9) s.v.multiplyScalar(9 / V); }        // 骨の長さと速さの上限
        s.bone.position.copy(s.p); s.bone.quaternion.setFromUnitVectors(s.dir, d.copy(s.p).sub(q).normalize()); s.bone.updateWorldMatrix(false, false); q = s.p;
      });
    } this.on = true;
  }
}
