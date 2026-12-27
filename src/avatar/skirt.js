// 長いスカートとコートのすそ: 腰から下を、まわり n 本 × 高さ数段の骨で動かす。骨は、向きごとに「より外へ出ている方の脚」についていくので、脚がすそから突き出ない
import * as T from '../../lib/three.module.min.js';
const M = new T.Matrix4(), I = new T.Matrix4(), a = new T.Vector3(), b = new T.Vector3(), d = new T.Vector3(), e = new T.Vector3(), W = new T.Vector3();
export class Hem {
  // o: { n: 本数, z: 段の高さ, top: 腰の高さ }（build/avatar/outfit.py）。bones: 体の骨, K: 骨組み, list: [[骨, 初めの場所]]（向き → 段の順）
  constructor(o, bones, K, list) {
    const at = n => new T.Vector3(...K.bones.find(q => q.n === n).head); this.o = o; this.B = bones; this.h = at('hips'); this.legs = ['L', 'R'].map(s => ({ u: bones['upperLeg' + s], l: bones['lowerLeg' + s], hu: at('upperLeg' + s), hl: at('lowerLeg' + s), Mu: new T.Matrix4(), Ml: new T.Matrix4(), k: new T.Vector3() })); const m = o.z.length;
    this.c = Array.from({ length: o.n }, (_, i) => { const t = 2 * Math.PI * i / o.n, j = Array.from({ length: m }, (_, k) => { const [bone, r] = list[i * m + k]; return { bone, r: new T.Vector3(...r), p: new T.Vector3(...r).sub(this.h), v: new T.Vector3() }; }), r0 = j[0].r.clone(); r0.x *= .95; r0.y *= .95; r0.z = o.top; let q = r0; for (const s of j) { s.dir = s.r.clone().sub(q); s.len = s.dir.length(); s.dir.divideScalar(s.len); q = s.r; } return { x: Math.cos(t), y: Math.sin(t), top: r0.sub(this.h), j }; }); this.on = false;
  }
  reset() { this.on = false; }
  update(dt) {
    const H = this.B.hips.matrixWorld; I.copy(H).invert(); for (const l of this.legs) { l.Mu.copy(I).multiply(l.u.matrixWorld).multiply(M.makeTranslation(-l.hu.x, -l.hu.y, -l.hu.z)); l.Ml.copy(I).multiply(l.l.matrixWorld).multiply(M.makeTranslation(-l.hl.x, -l.hl.y, -l.hl.z)); l.k.copy(l.hl).applyMatrix4(l.Ml); }
    W.set(0, 0, 1).transformDirection(I); const fl = this.floor === undefined ? -9 : this.floor + .012, n = dt > 0 ? Math.min(6, Math.ceil(dt * 90)) : 1, h = Math.min(dt, .1) / n, z = this.o.z;
    for (const c of this.c) {
      let q = c.top; c.j.forEach((s, k) => {
        const P = this.legs.map(l => { const p = a.copy(s.r).applyMatrix4(l.Mu).clone(); if (z[k] < .60) { b.copy(s.r).applyMatrix4(l.Ml); const hang = d.copy(s.r).sub(l.hl).add(l.k); const g = z[k] > .40 ? .5 : 1, back = hang.x > b.x + .02 ? .62 : .9; p.lerp(b.lerp(hang, 1 - back), g); } return p; });
        const f = (P[0].x - P[1].x) * c.x + (P[0].y - P[1].y) * c.y, w = 1 / (1 + Math.exp(-f * 38)), t = P[1].lerp(P[0], w); d.copy(t).sub(q); const L = d.length(), mx = s.len * 1.18; if (L > mx) t.copy(q).addScaledVector(d, mx / L);
        if (!this.on) { s.p.copy(t); s.v.set(0, 0, 0); } else { const K = [900, 620, 420, 330][k] ?? 330, D = 2 * Math.sqrt(K) * .82; for (let i = 0; i < n; i++) { s.v.addScaledVector(e.copy(t).sub(s.p), K * h).multiplyScalar(Math.exp(-D * h)); s.p.addScaledVector(s.v, h); } }
        const o = (s.p.x - t.x) * c.x + (s.p.y - t.y) * c.y; if (o < -.02) { s.p.x -= (o + .02) * c.x; s.p.y -= (o + .02) * c.y; }                 // 遅れても、脚より内へは入らない
        const wz = e.copy(s.p).applyMatrix4(H).z; if (wz < fl) s.p.addScaledVector(W, fl - wz);
        s.bone.position.copy(s.p); s.bone.quaternion.setFromUnitVectors(s.dir, d.copy(s.p).sub(q).normalize()); s.bone.updateWorldMatrix(false, false); q = s.p;
      });
    } this.on = true;
  }
}
