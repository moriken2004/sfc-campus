// 置いた物（車・自転車・街灯など、同じ形をまとめて描く物）のうち、画面に入っている分だけを描く。もとは 1 台でも入れば構内の全部を描いていた
// もとの o は番号のまま残す（当たり判定・破壊・影が使う）。画面を描くときだけ、見えている分を詰めた v と入れかわる
import * as T from '../lib/three.module.min.js';
const F = new T.Frustum(), M = new T.Matrix4(), S = new T.Sphere(), C = new T.Vector3();
export class Crowd {
  constructor(root, low) {
    this.L = []; this.cam = null; this.last = new Float64Array(32); this.min = low ? .0032 : .0018;      // これより小さく見える物（半径 ÷ 距離）は描かない = 1〜2 画素
    for (const o of [...root.children]) { if (!o.isInstancedMesh || !/^f_/.test(o.name) || o.count < 3) continue; const g = o.geometry, tri = (g.index ? g.index.count : g.attributes.position.count) / 3; if (tri * o.count < 9000) continue; g.boundingSphere || g.computeBoundingSphere();
      const v = new T.InstancedMesh(g, o.material, o.count), e = { o, v, ver: -1, n: 0 }; v.name = 'view_' + o.name; v.instanceMatrix.setUsage(T.DynamicDrawUsage); v.instanceMatrix.array.set(o.instanceMatrix.array); v.frustumCulled = false; v.castShadow = false; v.receiveShadow = o.receiveShadow; v.renderOrder = o.renderOrder; v.matrixAutoUpdate = false; v.matrix.copy(o.matrix); v.matrixWorld.copy(o.matrixWorld);
      const swap = (q, no) => { q.onBeforeRender = (r, s, c) => { if (no(c)) { q.n_ = q.count; q.count = 0; } }; q.onAfterRender = () => { if (q.n_ !== undefined) { q.count = q.n_; q.n_ = undefined; } }; }; swap(o, c => c === this.cam); swap(v, c => c !== this.cam); root.add(v); this.L.push(e); }
  }
  update(cam) {
    if (!this.L.length) return; this.cam = cam; M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); let same = true; for (let i = 0; i < 16; i++) if (this.last[i] !== M.elements[i]) { same = false; this.last[i] = M.elements[i]; } F.setFromProjectionMatrix(M); const p = cam.matrixWorld.elements, x = p[12], y = p[13], z = p[14];
    for (const e of this.L) { const { o, v } = e; v.material = o.material; v.visible = o.visible; if (!o.visible || same && e.ver === o.instanceMatrix.version && e.n === o.count) continue; e.ver = o.instanceMatrix.version; e.n = o.count; const A = o.instanceMatrix.array, B = v.instanceMatrix.array, b = o.geometry.boundingSphere; let n = 0;
      for (let k = 0; k < o.count; k++) { const a = k * 16, s = Math.max(Math.hypot(A[a], A[a + 1], A[a + 2]), Math.hypot(A[a + 4], A[a + 5], A[a + 6]), Math.hypot(A[a + 8], A[a + 9], A[a + 10])); if (!s) continue; const c = b.center; S.center.set(A[a] * c.x + A[a + 4] * c.y + A[a + 8] * c.z + A[a + 12], A[a + 1] * c.x + A[a + 5] * c.y + A[a + 9] * c.z + A[a + 13], A[a + 2] * c.x + A[a + 6] * c.y + A[a + 10] * c.z + A[a + 14]); S.radius = b.radius * s * 1.03;
        if (S.radius < this.min * Math.hypot(S.center.x - x, S.center.y - y, S.center.z - z) || !F.intersectsSphere(S)) continue; for (let i = 0; i < 16; i++) B[n * 16 + i] = A[a + i]; n++; }
      v.count = n; if (n) { v.instanceMatrix.clearUpdateRanges(); v.instanceMatrix.addUpdateRange(0, n * 16); v.instanceMatrix.needsUpdate = true; } }
  }
}
