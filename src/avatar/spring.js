// 揺れるもの（髪・かばん・ひも・フード・すそ）: 骨の先に重さのある点を置き、元の形へ戻る力・重さ・空気の抵抗で動かし、体の球に当てる。長さは変わらない
import * as T from '../../lib/three.module.min.js';
const v0 = new T.Vector3(), v1 = new T.Vector3(), v2 = new T.Vector3(), q0 = new T.Quaternion(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), up0 = new T.Vector3(), c0 = new T.Vector3(), H = 1 / 120;
export class Springs {
  // list: [{ bone, tail:[x, y, z]（骨から見た先の点）, k 戻る強さ（1/s²）, drag 速さの減り（1/s）, g 重さの効き, max 曲がってよい角度（rad）, rise 持ち上がる向きに曲がってよい角度（rad。跳んで落ちる間に、浮きすぎないように）, to: [骨, 割合]（戻る向きを、親からその骨へ寄せる。肩や背中に乗った髪が、首を回しても体についていく）, air 空気の抵抗（1/s。書くと drag は体から見た速さの減りになる）, eq: 1（まっすぐ立った形を、重さとつり合った形とみなす）, hit: [[骨, [x, y, z], 半径], …] }]。親が先に来る順に並べる
  constructor(list) { this.L = list.map(o => ({ k: 90, drag: 5, g: .4, max: .9, hit: [], ...o, rest: o.bone.quaternion.clone(), dir: new T.Vector3(...o.tail), len: Math.hypot(...o.tail), p: new T.Vector3(), v: new T.Vector3(), on: false })); this.acc = 0; }
  reset() { for (const s of this.L) s.on = false; }
  // 体の骨を決め、updateMatrixWorld した後に呼ぶ。wind: 風（m/s）
  update(dt, wind = null) {
    const n = Math.min(12, Math.max(1, Math.ceil(dt / H))), h = Math.min(dt, .1) / n; for (const s of this.L) {
      const b = s.bone, pa = b.parent; pa.updateWorldMatrix(true, false); pa.getWorldQuaternion(q0); b.getWorldPosition(v0); q1.copy(q0); if (s.to) q1.slerp(s.to[0].getWorldQuaternion(q2), s.to[1]); q1.multiply(s.rest); v1.copy(s.dir).applyQuaternion(q1).add(v0);                 // v1 = 揺れなければ先がある所
      if (!s.on || s.p.distanceToSquared(v1) > 1) { s.p.copy(v1); s.v.set(0, 0, 0); s.on = true; s.h0 = v0.clone(); s.r0 = v1.clone(); }
      const a = s.h0.clone(), r = s.r0.clone(), W = s.air !== undefined, D = Math.max(dt, 1e-4), ux = (v1.x - r.x) / D, uy = (v1.y - r.y) / D, uz = (v1.z - r.z) / D, up = up0.set(0, 0, 1).applyQuaternion(q1).multiplyScalar(s.eq ? 9.8 * s.g : 0), hit = s.hit.map(([hb, c, R]) => [c0.set(...c).applyMatrix4(hb.matrixWorld).clone(), R]); for (let i = 1; i <= n; i++) {                                                                    // 体の動きは、コマの間を等分して渡す（コマ数が少なくても暴れない）
        const t = i / n, hd = v2.lerpVectors(a, v0, t), rx = a.x, tx = r.x + (v1.x - r.x) * t, ty = r.y + (v1.y - r.y) * t, tz = r.z + (v1.z - r.z) * t, e = Math.exp(-s.drag * h); s.v.x += ((tx - s.p.x) * s.k + (wind ? wind.x * .8 : 0)) * h; s.v.y += ((ty - s.p.y) * s.k + (wind ? wind.y * .8 : 0)) * h; s.v.z += ((tz - s.p.z) * s.k - 9.8 * s.g) * h; if (W) { const f = Math.exp(-s.air * h); s.v.x = (ux + (s.v.x + up.x * h - ux) * e) * f; s.v.y = (uy + (s.v.y + up.y * h - uy) * e) * f; s.v.z = (uz + (s.v.z + up.z * h - uz) * e) * f; } else s.v.multiplyScalar(e); const ox = s.p.x, oy = s.p.y, oz = s.p.z; s.p.addScaledVector(s.v, h); s.p.sub(hd).setLength(s.len).add(hd);
        for (const [q, R] of hit) { const d = s.p.distanceTo(q); if (d < R && d > 1e-5) s.p.sub(q).multiplyScalar(R / d).add(q); } if (W && this.floor > s.p.z && this.floor < s.p.z + .25) s.p.z = this.floor; s.p.sub(hd).setLength(s.len).add(hd); s.v.set((s.p.x - ox) / h, (s.p.y - oy) / h, (s.p.z - oz) / h);
      }
      s.h0.copy(v0); s.r0.copy(v1); const now = s.p.clone().sub(v0).normalize(), was = v1.sub(v0).normalize(); let an = Math.acos(Math.min(1, Math.max(-1, now.dot(was)))); let mx = s.max; if (s.rise !== undefined && an > .01) { const w = Math.min(1, Math.max(0, (now.z - was.z) / an)); mx += (s.rise - mx) * w; } if (an > mx) { now.lerpVectors(was, now, mx / an).normalize(); s.p.copy(now).multiplyScalar(s.len).add(v0); } q2.setFromUnitVectors(was, now); b.quaternion.copy(q0).invert().multiply(q2).multiply(q1); b.updateWorldMatrix(false, false);
    }
  }
}
