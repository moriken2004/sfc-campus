// 剛体（Rapier 0.12）と細かな破片。塊は凸包の当たり、まわりの動かない形は、動いている塊の近くのます目だけを三角形の網で渡す
//   const phys = await Phys.create(map, cut);  phys.add(piece, { v: [0, -6, 2], w: [1, 0, 0], delay: .2 });  phys.blast({ p, r: 8, J: 4000 })
//   phys.debris({ p, n, count: 200, v: 9 });  phys.crumble({ edge });  phys.on('hit', f);  毎コマ phys.step(dt)
// すり抜けの防ぎ方: Rapier の CCD は三角形の網に対して 1 歩 0.5 秒かかったので使わず、次の 1 歩で面に届く物を、面に触れる所まで先に進めておく（sweep）
import * as T from '../../lib/three.module.min.js';
import * as R from '../../lib/rapier/rapier.es.js';
import { uber } from '../uber.js';
import { rng, DENS, KINDS } from './cutwork.js';

const V3 = p => Array.isArray(p) ? p : [p.x, p.y, p.z], xyz = v => ({ x: v[0], y: v[1], z: v[2] }), { hypot, min, max, floor, sqrt, abs } = Math;
const G = 8, GZ = 6, H = 1 / 60, ONE = new T.Vector3(1, 1, 1), A = new T.Vector3(), Q = new T.Quaternion(), M = new T.Matrix4();
const GHOST = 0x00010003, LIVE = 0x00010007, STATIC = 0x0002ffff, RIM = 0x0004ffff;      // 当たりの組（上 16 ビット = 自分、下 = 相手）。動き出した塊は、しばらく穴のふちの壁に当てない
const BRITTLE = new Set(['conc', 'brick', 'plaster', 'tile', 'asph']), { Dynamic, Fixed } = { Dynamic: 0, Fixed: 1 };

// 点の集まりに合う、傾いた箱。いちばん離れた 2 点の向きを長い軸にし、それと直角な広がりから残りの軸を決める
function fit(P) {
  const n = P.length / 3, X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), v = new T.Vector3(), far = f => { let m = -1, k = 0;
    for (let i = 0; i < n; i++) { const d = f(v.fromArray(P, i * 3)); if (d > m) { m = d; k = i; } } return k; }, a = far(p => p.lengthSq()), A_ = new T.Vector3().fromArray(P, a * 3),
    b = far(p => p.distanceToSquared(A_));
  X.fromArray(P, b * 3).sub(A_).normalize(); if (X.lengthSq() < .5) X.set(1, 0, 0); const c = far(p => { p.sub(A_); return p.lengthSq() - p.dot(X) ** 2; }); Y.fromArray(P, c * 3).sub(A_);
    Y.addScaledVector(X, -Y.dot(X)); if (Y.lengthSq() < 1e-8) Y.set(-X.y, X.x, 0).addScaledVector(X, 0); if (Y.lengthSq() < 1e-8) Y.set(0, 1, 0).addScaledVector(X, -X.y); Y.normalize(); Z.crossVectors(X, Y);
  const h = [], o = new T.Vector3(); for (const e of [X, Y, Z]) { let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { const d = v.fromArray(P, i * 3).dot(e); lo = min(lo, d); hi = max(hi, d);
    } h.push(max(.012, (hi - lo) * .44)); o.addScaledVector(e, (hi + lo) / 2); } const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z)); return { h, c: o.toArray(), q };
}
// 平たい・細い点の集まりには、厚み 2 cm を付ける（そのままでは凸包が作れない）
function plump(P) {
  const n = P.length / 3, at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    sub = (a, b) => a.map((v, k) => v - b[k]), most = f => { let m = -1, k = 0; for (let i = 0; i < n; i++) { const d = f(at(i)); if (d > m) { m = d; k = i; } } return [at(k), m];
    }, un = v => { const l = hypot(...v) || 1; return v.map(x => x / l); };
  const a = at(0), b = most(p => hypot(...sub(p, a)))[0], u = un(sub(b, a)), [c, w] = most(p => hypot(...cr(u, sub(p, a)))), m = w > .01 ? un(cr(u, sub(c, a))) : un(cr(u, abs(u[2]) < .8 ? [0, 0, 1] : [1, 0, 0]));
    let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { const d = m[0] * P[i * 3] + m[1] * P[i * 3 + 1] + m[2] * P[i * 3 + 2]; lo = min(lo, d); hi = max(hi, d); }
  if (hi - lo > .02 && w > .02) return P; const out = [], v = cr(m, u); for (const [e, f] of w > .02 ? [[-.5, 0], [.5, 0]] :
    [[-.5, -.5], [-.5, .5], [.5, -.5], [.5, .5]]) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out.push(P[i * 3 + k] + (m[k] * e + v[k] * f) * .02); return Float32Array.from(out);
}

// 10 cm に満たない面（見切りや取っ手など）は、塊の当たりに使わない。塊 1 つが何百枚もの面に触れると、1 歩の計算がその枚数ぶん重くなる
const tiny = (F, o) => { for (let a = o; a < o + 3; a++) if (max(F[a], F[a + 3], F[a + 6]) - min(F[a], F[a + 3], F[a + 6]) >= .1) return false; return true; };
export class Phys {
  static async create(map, cut) { await R.init(); return new Phys(map, cut); }
  constructor(map, cut) {
    this.map = map; this.cut = cut; const w = this.w = new R.World(xyz([0, 0, -9.81])); w.timestep = H; w.integrationParameters.numAdditionalFrictionIterations = 2;
    this.B = new Set(); this.S = new Set(); this.cell = new Map(); this.inc = new Set(); this.re = []; this.pads = new Map(); this.cr = []; this.f = []; this.fp = []; this.h = H;
      this.acc = this.fr = this.t = this.gen = this.k = this.t1 = this.tc = 0; this.sh = null; this.was = false; this.brittle = true;      // B = 動く塊、S = 落ち着いて固めた塊
    cut.slow = true; cut.onChange.push((b, wake) => this.stale(b, wake)); this.deb = new Debris(map, cut);
  }
  get count() { let n = 0; for (const o of this.B) if (!o.fx) n++; return n; }
  get moving() { return this.count > 0 || this.deb.live > 0 || this.deb.em.length > 0 || this.cr.length > 0 || this.cut.up.length > 0; }
  on(k, f) { (k === 'person' ? this.fp : this.f).push(f); }

  // ── 動かない形: 8 × 8 × 6 m のます目ごとに、当たり判定の三角形を渡す。1 枚は 1 つのます目だけが持つ（またぐ所で二重に計算しない）。形が変わった所だけ作り直す
  // b = [x0, y0, x1, y1] か [x0, y0, x1, y1, z0, z1]、null なら全部。wake: 足もとが変わった塊を起こす
  stale(b, wake = true) {
    for (const [k, c] of this.cell) {
      if (b && (c.x * G > b[2] || (c.x + 1) * G < b[0] || c.y * G > b[3] || (c.y + 1) * G < b[1] || (b.length > 4 && (c.z * GZ > b[5] || (c.z + 1) * GZ < b[4])))) continue;
      for (const h of c.h) if (h) this.w.removeCollider(h, true); for (const i of c.i) if (typeof i === 'number') this.inc.delete(i); else i.own = null; this.cell.delete(k); if (b) this.re.push([c.x, c.y, c.z]);
    } if (!b) { this.inc.clear(); this.re = []; }
    this.deb.fc.clear(); if (!b || !wake) return;
    for (const o of [...this.S]) { const p = o.p1, r = o.r + .2; if (p.x + r > b[0] && p.x - r < b[2] && p.y + r > b[1] && p.y - r < b[3] && (b.length < 6 || (p.z + r > b[4] && p.z - r < b[5]))) { this.wake(o);
      this.t1 = this.t; } }
  }
  need(x0, y0, z0, x1, y1, z1) { for (let a = floor(x0 / G), A1 = floor(x1 / G); a <= A1; a++) for (let b = floor(y0 / G), B1 = floor(y1 / G); b <= B1; b++) for (let c = floor(z0 / GZ),
    C1 = floor(z1 / GZ); c <= C1; c++) this.load(a, b, c); }
  load(a, b, c) {
    const k = (a * 8192 + b) * 64 + c; if (this.cell.has(k)) return; const C = this.map.col, F = C.F, N = C.N, L = [], E = [], own = [], lo = c * GZ, hi = lo + GZ, inc = this.inc;
    C.near(a * G, b * G, (a + 1) * G - .001, (b + 1) * G - .001, i => {
      const o = i * 9, p = F[o + 2], q = F[o + 5], r = F[o + 8]; if (F[o] > 9e6 || (p > hi && q > hi && r > hi) || (p < lo && q < lo && r < lo) || inc.has(i) || tiny(F, o)) return;
      if (i < C.n1) { inc.add(i); own.push(i); L.push(i); return; } const s = this.cut.src(i); if (!s || s.piece?.b) return;
        const g = !s.piece && s.st.gp.length ? s.st.group(s.t) : null, m = abs(N[i * 3 + 2]) < .7 ? E : L; if (!g) { inc.add(i); own.push(i); m.push(i); } else if (!g.own) { g.own = 1; own.push(g);
        if (g.F.length && !(g.up <= .5)) (g.up ? L : m).push(g.F); }      // 割れ口は、上を向いた面だけを、細かく分ける前の粗い形で渡す
    }); this.cell.set(k, { h: [this.mesh(L, STATIC), this.mesh(E, RIM)], x: a, y: b, z: c, i: own }); this.nw = true;
  }
  mesh(L, g) {
    const F = this.map.col.F; let n = 0; for (const i of L) n += i.length ? i.length / 9 : 1; if (!n) return null; const V = new Float32Array(n * 9), I = new Uint32Array(n * 3); let k = 0;
      for (const i of L) { const f = i.length ? i : F.subarray(i * 9, i * 9 + 9); V.set(f, k); k += f.length; } for (let i = 0; i < n * 3; i++) I[i] = i;
    return this.w.createCollider(R.ColliderDesc.trimesh(V, I).setFriction(.8).setRestitution(.1).setCollisionGroups(g));
  }

  // ── 剛体を作る。hulls = 部分ごとの凸包の点（隣とかみ合ったまま動けなくなるのを防ぐため、少し縮める）
  shape(o, hulls, half) {
    const D = [], P = o.P = []; let W = 0; o.rm = 1e9; for (const h of hulls || []) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], s = new Float32Array(h.length); for (let i = 0; i < s.length; i++) { lo[i % 3] = min(lo[i % 3], h[i]); hi[i % 3] = max(hi[i % 3], h[i]); }
      const d = hi.map((v, i) => max(.012, v - lo[i])), c = hi.map((v, i) => (v + lo[i]) / 2), k = d.map(v => 1 - min(.12, .035 / v));
        for (let i = 0; i < s.length; i++) s[i] = c[i % 3] + (h[i] - c[i % 3]) * k[i % 3]; P.push(...s); o.rm = min(o.rm, ...d.map(v => v / 2));
      if (o.r && o.r < .42) { const q = fit(s); D.push([R.ColliderDesc.cuboid(...q.h).setTranslation(...q.c).setRotation(q.q), W = q.h[0] * q.h[1] * q.h[2], null]); o.rm = min(o.rm, ...q.h); continue;
        }      // 小さい塊は、向きを合わせた箱で当てる（凸包より速い）
      const e = d[0] * d[1] * d[2], box = () => R.ColliderDesc.cuboid(...d.map(v => v / 2)).setTranslation(...c); D.push([R.ColliderDesc.convexHull(plump(s)) || box(), e, box]); W += e;
    }
    if (!D.length) { const h = (half || [.1, .1, .1]).map(v => max(.015, v)); D.push([R.ColliderDesc.cuboid(...h), W = 1, null]); o.rm = min(...h);
      for (let i = 0; i < 8; i++) P.push(i & 1 ? h[0] : -h[0], i & 2 ? h[1] : -h[1], i & 4 ? h[2] : -h[2]); }
    o.C = D.map(([q, e, box]) => { const f = q => this.w.createCollider(q.setMass(o.m * e / W).setFriction(.7).setRestitution(.12).setCollisionGroups(o.gh ? GHOST : LIVE), o.b);
      try { return f(q); } catch { return f(box()); } });      // 凸包が作れない形は箱で
  }
  make(p, q, v, w, fx, m) {
    const d = (fx ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic()).setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v[0], v[1], v[2]).setAngvel(xyz(w)).setLinearDamping(.02).setAngularDamping(.15);
      if (!fx) this.t1 = this.t;
    return { b: this.w.createRigidBody(d), fx, m, p0: p.clone(), q0: q.clone(), p1: p.clone(), q1: q.clone(), a: p.clone(), qa: q.clone(), v: new T.Vector3(...v), still: 0, age: 0, n: this.gen++,
      M: new T.Matrix4() };
  }
  // 塊を剛体にする。fixed: 動かない（もう一度 add すると動き出す）。delay: 動き出すまでの秒
  add(pc, { v = [0, 0, 0], w = [0, 0, 0], fixed = false, delay = 0 } = {}) {
    v = V3(v); w = V3(w); let o = pc.b; const fx = fixed || delay > 0, rim = !pc.old && pc.out?.filter(e => e[3] > .015);
      if (rim?.length) { v = [...v]; for (let k = 0; k < 3; k++) for (const e of rim) { const d = v[0] * e[0] + v[1] * e[1] + v[2] * e[2]; if (d > 0) for (let i = 0; i < 3; i++) v[i] -= d * e[i]; } }
    if (o) { if (this.S.has(o)) this.wake(o); if (fx !== o.fx) { o.fx = fx; o.b.setBodyType(fx ? Fixed : Dynamic, true); } if (!fx) this.kick(o, v, w); }
    else {
      this.cut.lift(pc); const z = [0, 0, 0]; A.set(...pc.c).applyMatrix4(pc.m); Q.setFromRotationMatrix(pc.m); o = this.make(A, Q, fx ? z : v, fx ? z : w, fx, pc.mass); o.pc = pc; o.r = pc.r; o.gh = pc.old ? 0 : 1;
        o.rim = rim; o.o = A.clone(); this.shape(o, pc.hulls?.length ? pc.hulls : [pc.pts]); pc.b = o; this.B.add(o);
    } o.go = delay > 0 && !fixed ? { t: this.t + delay, v, w } : null; return o;
  }
  kick(o, v, w) { this.t1 = this.t; o.b.setLinvel(xyz(v), true); o.b.setAngvel(xyz(w), true); o.v.set(...v); o.still = o.age = 0; }
  // 塊のほかの物（家具・木など）。毎コマ draw(今の行列, 止まったか) を呼ぶ
  body({ p, q = [0, 0, 0, 1], half, pts, mass = 20, v = [0, 0, 0], w = [0, 0, 0], draw, mat = 'wood' }) {
    p = new T.Vector3(...V3(p)); q = Array.isArray(q) ? new T.Quaternion(...q) : q.clone(); const o = this.make(p, q, V3(v), V3(w), false, mass); this.shape(o, pts && [pts], half); o.r = 0;
      for (let i = 0; i < o.P.length; i += 3) o.r = max(o.r, hypot(o.P[i], o.P[i + 1], o.P[i + 2])); o.draw = draw; o.mat = mat; this.B.add(o); return o;
  }
  free(o) { o = o?.b?.b ? o.b : o; if (!o || !(this.B.delete(o) || this.S.delete(o))) return; if (o.pc) o.pc.b = null; this.w.removeRigidBody(o.b); }
  // 下から支えられているか。横からはさまれているだけの塊は、すべりをよくして落とす（壁の中ほどに引っかかったまま宙に残らないように）
  held(o) { let up = false; const W = this.w; for (const c of o.C) { W.contactPairsWith(c, q => { if (!up) W.contactPair(c, q, (m, f) => { if (m.numContacts() && (f ? 1 : -1) * m.normal().z > .25) up = true; }); });
    if (up) return true; } return false; }
  // 落ち着いた塊: 固定した剛体に変え、人・光線・破片の当たり判定に入れる。強く押されれば、また起きる
  settle(o) { this.B.delete(o); if (o.slip) { o.slip = 0; for (const c of o.C) c.setFriction(.7); } o.b.setBodyType(Fixed, false); this.S.add(o); this.ghost(o, 0); o.p0.copy(o.p1); o.q0.copy(o.q1);
    if (o.pc) { this.pose(o, o.p1, o.q1); this.cut.settle(o.pc); } else o.draw?.(o.M.compose(o.p1, o.q1, ONE), true); }
  wake(o, up = true) { if (!this.S.delete(o)) return; if (up) for (const q of [...this.S]) if (q.p1.z > o.p1.z && q.p1.distanceTo(o.p1) < (q.r + o.r) * .8) this.wake(q, false); if (o.pc) this.cut.lift(o.pc);
    o.b.setBodyType(Dynamic, true); o.fx = false; o.still = o.age = 0; o.v.set(0, 0, 0); this.B.add(o); }
  // 塊の置き場が残り少ない間、止まっている塊を、人から遠い小さい物の順に片づける（1 コマに 6 個まで）
  thin() {
    if (!this.th?.length) { const p = this.P?.p, far = o => (p ? hypot(o.p1.x - p.x, o.p1.y - p.y) : 0) - o.r * 15 - o.n * .01;
      this.th = [...this.S].filter(o => o.pc).sort((a, b) => far(b) - far(a)).slice(0, 240).reverse(); }
    for (let i = 0; i < 6 && this.th.length; i++) { const o = this.th.pop(); if (!this.S.has(o)) continue; for (const q of [...this.S]) if (q.p1.z > o.p1.z && q.p1.distanceTo(o.p1) < (q.r + o.r) * .8) this.wake(q,
      false); this.free(o); this.cut.erase(o.pc); }
  }
  ghost(o, on) { if (!!o.gh === !!on) return; o.gh = on; for (const c of o.C) c.setCollisionGroups(on ? GHOST : LIVE); }
  pose(o, p, q) { const m = o.pc.m, c = o.pc.c, e = m.compose(p, q, ONE).elements; e[12] = p.x - e[0] * c[0] - e[4] * c[1] - e[8] * c[2]; e[13] = p.y - e[1] * c[0] - e[5] * c[1] - e[9] * c[2];
    e[14] = p.z - e[2] * c[0] - e[6] * c[1] - e[10] * c[2]; this.cut.row(o.pc.id, m); }

  // ── 力。J は N·s（大きい塊ほど受ける面が広い）。止まっている塊も、動く強さなら起こす
  blast({ p, r = 6, J = 3000 }) {
    p = V3(p); for (const o of [...this.B, ...this.S]) {
      if (o.fx) continue; const c = o.p1, x = c.x - p[0], y = c.y - p[1], z = c.z - p[2], d = hypot(x, y, z) || 1e-3; if (d > r) continue;
        const k = min(J * Math.pow(1 - d / r, 1.2) * min(1.4, o.r * o.r * 2) / o.m, 22) / d; if (this.S.has(o)) { if (k * d < .7 || this.deb.cap && this.B.size > this.deb.cap / 14) continue; this.wake(o); }
      const u = [o.v.x + x * k, o.v.y + y * k, o.v.z + (z + d * .35) * k], s = o.b.angvel(); this.kick(o, u, [s.x + y * k * .3, s.y - x * k * .3, s.z]);
    } this.deb.blast(p, r, J);
  }
  // 吹き戻し: 中心へ吸い寄せる。dv = 1 回ごとに足す速さ m/s（中心に近いほど強い）、wake = 止まっている軽い物も起こす
  pull({ p, r = 60, dv = 1, wake = false }) {
    p = V3(p); for (const o of [...this.B, ...(wake ? this.S : [])]) { if (o.fx || o.m > 2600) continue; const c = o.p1, x = c.x - p[0], y = c.y - p[1], d = hypot(x, y) || 1e-3; if (d > r || d < 3) continue;
      if (this.S.has(o)) { if (this.B.size > (this.deb.cap || 1500) / 16) continue; this.wake(o); } const k = d < 9 ? 0 : dv * Math.pow(1 - d / r, .6) / (1 + o.m / 900) / d, s = o.b.angvel(); this.kick(o, [o.v.x - x * k, o.v.y - y * k, o.v.z + d * k * .55], [s.x - y * k * .4, s.y + x * k * .4, s.z]); } this.deb.pull(p, r, dv, wake);
  }
  shake(s) { this.sh = { a: 2, hz: 1.6, t: 8, ...s, t0: this.t }; for (const o of [...this.S]) this.wake(o); this.t1 = this.t + this.sh.t; }
  person(P) { this.P = P; }
  debris(o) { this.deb.spawn(o); }
  // 穴のふちから、小さなかけらがしばらくこぼれ落ちる（breach の edge をそのまま渡す）
  crumble(o) { if (o.edge?.length) this.deb.em.push({ t: 4, count: 90, size: [.012, .05], seed: 1, ...o, a: 0, n: 0 }); }

  // ── 1 コマ
  step(dt) {
    const nx = this.tc > 11 ? 1 : 2; if (this.deb.cap && this.tc > 7 && this.count > 60) dt *= max(.45, 7 / this.tc);      // 大きな爆発の間だけ: 計算が重ければ、塊の時間を少しゆっくり進めて、コマの滑らかさを保つ
    dt = max(1e-4, min(dt, (nx + .5) * this.h - this.acc)); this.cut.tick(dt); const L = this.cut.last; if (L && (L.t += dt) > .25) this.cut.last = null; this.acc += dt; let n = 0;
      while (this.acc >= this.h - 1e-9 && n < nx) { this.acc -= this.h; n++; const c = this.count, t = performance.now(); this.h = c > 140 || (c > 24 && this.tc > 5) ? 2 * H : c < 110 && this.tc < 3 ? H : this.h; this.sub(this.h);
      this.tc += (performance.now() - t - this.tc) * .2; } if (this.cr.length) this.crack1();      // 塊が多い間と、1 歩に 5 ms より長くかかる間は、1 歩を 1/30 秒にする（3 ms を切ったら戻す）。1 歩に 11 ms より長くかかる間は 1 コマ 1 歩までにして、時間のほうをゆっくり進める（破片も同じ dt）
    const a = this.acc / this.h; for (const o of this.B) { if (o.fx) continue; A.lerpVectors(o.p0, o.p1, a); Q.slerpQuaternions(o.q0, o.q1, a); if (o.pc) this.pose(o, A, Q);
      else o.draw?.(o.M.compose(A, Q, ONE), false); }
    if (this.cut.left < 320) this.thin(); this.deb.step(dt); const mv = this.moving, s = this.map.sky.sun.shadow; if (mv && this.fr++ % (this.B.size > 60 ? 6 : 3) === 0) s.needsUpdate = true;
      if (this.was && !mv) { s.needsUpdate = true; this.map.far?.(); } this.was = mv;      // 構内全体の影は、みな止まってから 1 回だけ
  }
  sub(D) {
    const W = this.w, B = this.B, C = this.map.col; W.timestep = D; this.t += D; for (const o of B) if (o.go && o.go.t <= this.t) { const g = o.go; o.go = null; o.fx = false; o.b.setBodyType(Dynamic, true);
      this.kick(o, g.v, g.w); } if (!this.count) return; let g = [0, 0, -9.81];
    if (this.sh) { const s = this.sh, t = this.t - s.t0; if (t > s.t) this.sh = null; else { const e = min(1, t * 2, s.t - t) * s.a, w = 6.2832 * s.hz * t;
      g = [e * (Math.sin(w) + .4 * Math.sin(w * 2.3 + 1)), e * (Math.cos(w * .93) + .4 * Math.sin(w * 1.9)), -9.81 + .4 * e * Math.sin(w * 1.7)]; } } W.gravity = xyz(g);      // 地震: 重さの向きを揺らす
    this.man(); for (const q of this.re.splice(0)) this.load(...q); for (const o of B) if (!o.fx && !o.b.isSleeping()) { const c = o.p1, v = o.v, e = o.r + .3;
      this.need(min(c.x, c.x + v.x * .1) - e, min(c.y, c.y + v.y * .1) - e, min(c.z, c.z + v.z * .1) - e, max(c.x, c.x + v.x * .1) + e, max(c.y, c.y + v.y * .1) + e, max(c.z, c.z + v.z * .1) + e); } this.k++;
      if (this.nw) { this.w.updateSceneQueries(); this.nw = false; } for (const o of B) if (!o.fx && !o.b.isSleeping()) this.sweep(o);
    W.step(); const late = this.t - this.t1 > 12.5 && !this.sh, out = [], hit = [], P = this.P?.p; for (const o of B) {
      if (o.fx) continue; const c = o.b.translation(), q = o.b.rotation(), v = o.b.linvel(), a = o.b.angvel(); let s = hypot(v.x, v.y, v.z), w = hypot(a.x, a.y, a.z); const sp = o.v.length(); o.age += D;
      const uz = max(1.8, o.v.z); let m = hypot(o.v.x, o.v.y, o.v.z + g[2] * D) + .06; if (s > m) m = this.push(o, m, s);
        if (s > m || v.z > uz) { const k = min(1, m / s); v.x *= k; v.y *= k; v.z = min(v.z * k, uz); s = hypot(v.x, v.y, v.z); o.b.setLinvel(v, true);
        } const mx = c.x - o.p1.x, my = c.y - o.p1.y, mz = c.z - o.p1.z, ml = hypot(mx, my, mz), mm = max(s, sp) * D * 1.2 + .02;
        if (ml > mm) { const k = mm / ml; c.x = o.p1.x + mx * k; c.y = o.p1.y + my * k; c.z = o.p1.z + mz * k; o.b.setTranslation(c, true); } if (w > 24) { const k = 24 / w;
        o.b.setAngvel({ x: a.x * k, y: a.y * k, z: a.z * k }, true); w = 24; }      // めり込みの押し戻しで、もとの速さより速く弾け飛ばないように
      o.p0.copy(o.p1); o.q0.copy(o.q1); this.back(o, c, v); o.p1.set(c.x, c.y, c.z); o.q1.set(q.x, q.y, q.z, q.w); const dx = v.x - o.v.x - g[0] * D, dy = v.y - o.v.y - g[1] * D, dz = v.z - o.v.z - g[2] * D,
        d = hypot(dx, dy, dz); o.v.set(v.x, v.y, v.z); if (d > 1.1 && o.age > .05) hit.push([d * sqrt(o.m), o, d, dx / d, dy / d, dz / d]);
      if (o.gh && (o.age > .5 || o.rim?.some(e => v.x * e[0] + v.y * e[1] + v.z * e[2] > .4) || (o.age > .12 && o.p1.distanceToSquared(o.o) > o.r * o.r * 1.4))) this.ghost(o, 0);
      if (P && this.fp.length && s > 2.5 && hypot(c.x - P.x, c.y - P.y) < o.r * .7 + .35 && c.z > P.z - o.r && c.z < P.z + 1.8 + o.r) for (const f of this.fp) f({ p: [c.x, c.y, c.z], v: [v.x, v.y, v.z], m: o.m,
        r: o.r });
      const e = .02 + max(0, o.age - 2) * .014 + max(0, o.age - 5) * .08, f = min(.5, e / o.r); if (!o.b.isSleeping() && (o.p1.distanceToSquared(o.a) > e * e || abs(o.q1.dot(o.qa)) < 1 - f * f / 8)) {
        o.a.copy(o.p1); o.qa.copy(o.q1); o.still = 0; } else o.still += D;      // 同じ所で細かく震えているだけの物も、止まったとみなす
      if (o.age > 5 && !o.dm) { o.dm = 1; o.b.setLinearDamping(.35); o.b.setAngularDamping(1.2); }
      if (((o.n + this.k) & 3) === 0 && !C.floor(c.x, c.y, c.z + .15, 80)) this.pad(c.x, c.y); if (c.z < -60) o.lost = 1;      // 下に何も無い所（床の無い棟の中など）へ落ちていく物には、受け皿を置く
      if (o.lost || o.still > (o.age > 2.5 ? .3 : .5) || late) out.push(o);
    }
    if (hit.length) {
      hit.sort((a, b) => b[0] - a[0]); for (const [, o, d, x, y, z] of hit.slice(0, 10)) {
        const c = o.p1, k = -o.r * .75, h = { p: [c.x + x * k, c.y + y * k, c.z + z * k], n: [x, y, z], v: d, m: o.m, r: o.r, mat: o.pc?.mat || o.mat }; for (const f of this.f) f(h);
          if (d * o.m > 60 && this.t - this.t1 < 8) for (const q of [...this.S]) if (q.m < o.m * 5 && q.p1.distanceTo(c) < (q.r + o.r) * .8) this.wake(q);      // 重い物が落ちてきたら、先に止まっていた塊も動く
        if (this.brittle && o.pc && !o.hard && d > 3.6 && o.r > ((o.pc.gen || 0) ? .95 : .55) && BRITTLE.has(o.pc.mat) && this.cr.length < 24 && !this.cr.some(q => q[0] === o)) this.cr.push([o, h.p, d]);
      }
    } for (const o of out) if (B.has(o)) { if (!o.lost && !late && !o.slip && !this.held(o)) { o.slip = 1; o.still = 0; for (const c of o.C) c.setFriction(0); o.b.wakeUp(); continue; } if (o.lost) { this.free(o);
      if (o.pc) this.cut.erase(o.pc); } else this.settle(o); }
  }
  // 落ちる以外で速くなってよい上限: 触れるほど近くにある、同じくらい重い物の速さの 8 割まで
  push(o, m, s) { for (const q of this.B) if (q !== o && !q.fx && q.m > o.m * .4) { const l = q.v.length() * .8; if (l > m && q.p1.distanceToSquared(o.p1) < (q.r + o.r) * (q.r + o.r)) { m = l; if (m >= s) break;
    } } return m; }
  padAt(x, y, z) { const h = this.pads.get(floor(x / 4) * 8192 + floor(y / 4)); return !!h && z > h.translation().z; }
  // 見えない受け皿: 4 m のます目ごとに、近くの地面の低い所の高さに置く。ますの中に、それより低い床があれば、その下に置く
  pad(x, y) {
    const a = floor(x / 4), b = floor(y / 4), k = a * 8192 + b; if (this.pads.has(k)) return; const C = this.map.col, F = C.F; let z = 1e9;
      for (const r of [4, 10, 24, 60]) { C.near(x - r, y - r, x + r, y + r, i => { if (i < C.n1 && F[i * 9] < 9e6 && C.N[i * 3 + 2] > .7 && /^site_/.test(C.from(i)?.tag)) z = min(z, F[i * 9 + 2], F[i * 9 + 5],
      F[i * 9 + 8]); }); if (z < 1e8) break; }
    const x0 = a * 4, y0 = b * 4, zg = z; if (z < 1e8) C.near(x0, y0, x0 + 4, y0 + 4, i => { const o = i * 9, nz = C.N[i * 3 + 2]; if (F[o] > 9e6 || nz < .7) return; let q = 1e9;
      for (const [u, w] of [[x0, y0], [x0 + 4, y0], [x0, y0 + 4], [x0 + 4, y0 + 4]]) q = min(q, F[o + 2] - (C.N[i * 3] * (u - F[o]) + C.N[i * 3 + 1] * (w - F[o + 1])) / nz);
      q = max(q, min(F[o + 2], F[o + 5], F[o + 8])); if (q > zg - 5) z = min(z, q); });
    this.pads.set(k, z > 1e8 ? null : this.w.createCollider(R.ColliderDesc.cuboid(2.05, 2.05, 1).setTranslation(a * 4 + 2, b * 4 + 2, z - 1.05).setFriction(.8).setCollisionGroups(STATIC))); this.nw = true;
  }
  // n の向きの、いちばん遠い点までの長さ
  ext(o, x, y, z) { A.set(x, y, z).applyQuaternion(Q.copy(o.q1).conjugate()); const P = o.P; let m = 0; for (let i = 0; i < P.length; i += 3) m = max(m, P[i] * A.x + P[i + 1] * A.y + P[i + 2] * A.z); return m; }
  // 動かない形への光線（剛体の側の網を使うので速い）。→ { t, n: 来た側を向いた法線 }
  cast(o, p, x, y, z, L) {
    const r = this.ry ||= new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), u = r.origin, d = r.dir; u.x = p.x; u.y = p.y; u.z = p.z; d.x = x; d.y = y; d.z = z;
      const h = this.w.castRayAndGetNormal(r, L, false, undefined, o.gh ? 0x00010002 : 0x00010006); if (!h) return null;
    const n = h.normal, s = n.x * x + n.y * y + n.z * z > 0 ? -1 : 1; return { t: h.toi, x: n.x * s, y: n.y * s, z: n.z * s };
  }
  sweep(o) {
    const v = o.v, s = v.length(), L = s * this.h; if (L < o.rm * .4) return; const x = v.x / s, y = v.y / s, z = v.z / s, h = this.cast(o, o.p1, x, y, z, L + o.r); if (!h) return;
    const e = h.x * x + h.y * y + h.z * z, f = (-h.t * e - this.ext(o, -h.x, -h.y, -h.z) + .004) / (-L * e || 1e-9); if (f > 0 && f < 1) { o.p1.addScaledVector(v, this.h * f); o.b.setTranslation(o.p1, true); }
  }
  // 中心が面を越えていたら、面の手前まで戻して、残りの動きは面に沿って滑らせる
  back(o, c, v) {
    const p = o.p0, x = c.x - p.x, y = c.y - p.y, z = c.z - p.z, l = hypot(x, y, z); if (l < 1e-4 || (l < o.rm * .3 && (o.n + this.k & 3))) return false; const h = this.cast(o, p, x / l, y / l, z / l, l + .002);
      if (!h) return false;
    const s = v.x * h.x + v.y * h.y + v.z * h.z; if (s < 0) { v.x -= h.x * s * 1.1; v.y -= h.y * s * 1.1; v.z -= h.z * s * 1.1; o.b.setLinvel(v, true);
      } const a = max(0, h.t - .004) / l, d = (x * h.x + y * h.y + z * h.z) * (1 - a), q = { x: p.x + x * a + h.x * .003, y: p.y + y * a + h.y * .003, z: p.z + z * a + h.z * .003 };
    const u = x * (1 - a) - h.x * d, w = y * (1 - a) - h.y * d, e = z * (1 - a) - h.z * d, m = hypot(u, w, e); let k = 0;
      if (m > 1e-4) { const g = this.cast(o, q, u / m, w / m, e / m, m + .002); k = g ? max(0, g.t - .004) / m : 1; } c.x = q.x + u * k; c.y = q.y + w * k; c.z = q.z + e * k; o.b.setTranslation(c, true);
      return true;
  }

  // 大きな塊が強く当たったら、さらに割れる（1 コマに 1 つずつ計算する）
  crack1() {
    const [o, p, d] = this.cr.shift(), pc = o.pc; if (!this.B.has(o) || o.fx || !pc || this.B.size > 220) return; const g = (pc.gen || 0) + 1; if (g > 2) return; this.pose(o, o.p1, o.q1);
      const L = this.cut.crack(pc, { p, n: 3 + min(4, d * .22 * o.r) | 0, seed: pc.id * 7 + o.n }); if (L.length < 2) { o.hard = 1; return; }
    const a = o.b.angvel(), c = o.p1.clone(), v = o.v, f = min(1.6, d * .16), t1 = this.t1; this.free(o); for (const q of L) {
      q.gen = g; q.old = 1; A.set(...q.c).applyMatrix4(q.m); const x = A.x - c.x, y = A.y - c.y, z = A.z - c.z, l = hypot(x, y, z) || 1,
        u = [v.x + a.y * z - a.z * y + x / l * f, v.y + a.z * x - a.x * z + y / l * f, v.z + a.x * y - a.y * x + z / l * f];
      if (q.r > .2) this.add(q, { v: u, w: [a.x + y / l * f, a.y - x / l * f, a.z] }); else { this.cut.erase(q); this.deb.spawn({ p: A, count: 4, size: [q.r * .6, q.r * 1.3], v: u, spread: .25, kind: pc.mat,
        seed: o.n * 9 + q.id, r: q.r * .5, delay: 0 }); }      // 小さなかけらは、破片の仲間に入れる
    } this.t1 = t1; this.deb.spawn({ p, n: [0, 0, 1], count: min(24, 6 + o.r * 16 | 0), size: [.012, .05], v: min(4, d * .5), spread: 1, kind: pc.mat, seed: o.n + 5, r: o.r * .5 });
  }
  // 人の体: 縦のカプセル。塊を押しのける（人が押されるかどうかは、on('person') で受け取った側が決める）
  man() {
    const P = this.P; if (!P?.p) return; const q = P.p; let near = false; for (const o of this.B) if (!o.fx && abs(o.p1.x - q.x) < 6 + o.r && abs(o.p1.y - q.y) < 6 + o.r) { near = true; break;
      } if (!near && !this.cap) return; const h = P.h || 1.72, r = P.r || .32, c = { x: q.x, y: q.y, z: q.z + h / 2 + .05 };
    if (!this.cap) { this.cap = this.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(c.x, c.y, c.z).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }));
      this.w.createCollider(R.ColliderDesc.capsule(max(.1, h / 2 - r - .05), r).setFriction(.3).setCollisionGroups(STATIC), this.cap); }
    const t = this.cap.translation(); if (this.cap.isEnabled() !== near) this.cap.setEnabled(near); if (!near) return; if (hypot(t.x - c.x, t.y - c.y, t.z - c.z) > 1.5) this.cap.setTranslation(c, true);
      else this.cap.setNextKinematicTranslation(c);
  }
  reset() { for (const o of [...this.B, ...this.S]) this.free(o); for (const h of this.pads.values()) if (h) this.w.removeCollider(h, false); this.pads.clear(); this.stale(null); this.acc = 0; this.h = H;
    this.sh = null; this.cr = []; this.th = null; this.was = false; this.deb.reset(); }
}

// ── 細かな破片。式で落とし、床の高さで跳ねさせる（剛体にしない）。でこぼこの形 6 種類 × 1024 個を、種類ごとに 1 回で描く
const NS = 6, NC = 1024, NN = NS * NC, ICO = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2,
  10, 8, 6, 7, 9, 8, 1];
const BOX = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
function lump(seed) {
  const r = rng(seed), P = [], F = seed & 1 ? ICO : BOX; if (seed & 1) { const t = (1 + sqrt(5)) / 2; P.push([-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]); } else for (let i = 0; i < 8; i++) P.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
  const s = [1, .62 + .3 * r(), .38 + .34 * r()]; let m = 0; for (const p of P) { const k = .68 + .5 * r(), l = hypot(...p); for (let i = 0; i < 3; i++) p[i] = p[i] / l * k * s[i] + (r() - .5) * .16;
    m = max(m, hypot(...p)); }
  const g = new T.BufferGeometry(), n = F.length, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), a = new T.Vector3(), b = new T.Vector3();
  for (let i = 0; i < n; i += 3) { const [X, Y, Z] = [0, 1, 2].map(k => P[F[i + k]].map(v => v / m * .5)); a.set(Y[0] - X[0], Y[1] - X[1],
    Y[2] - X[2]).cross(b.set(Z[0] - X[0], Z[1] - X[1], Z[2] - X[2])).normalize(); const w = [abs(a.x), abs(a.y), abs(a.z)], m0 = w.indexOf(max(...w)), u = (m0 + 1) % 3, v = (m0 + 2) % 3;
    [X, Y, Z].forEach((q, k) => { pos.set(q, (i + k) * 3); nor.set([a.x * 127, a.y * 127, a.z * 127, 0], (i + k) * 4); uv.set([q[u] * .3 + i * .37, q[v] * .3 + i * .11], (i + k) * 2); });
    }      // 模様の座標は、面ごとに真正面から見た向きで（引き伸ばされないように）
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 4, true)); g.setAttribute('aU', new T.BufferAttribute(uv, 2));
    g.setAttribute('aL', new T.BufferAttribute(new Uint16Array(n * 2), 2, true)); g.setAttribute('aMat', new T.InstancedBufferAttribute(new Uint16Array(NC * 2), 2));
    g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6); return g;
}
const MIX = { conc: ['conc', 'conc', 'conc', 'conc', 'plaster'], asph: ['asph', 'asph', 'gravel'], soil: ['soil', 'soil', 'soil', 'gravel'] };      // 破片の色の混ぜ方
class Debris {
  constructor(map, cut) {
    this.map = map; this.cut = cut; const m = uber({ uv: new T.Vector3(0, 0, 1) }), F = k => new Float32Array(NN * k); this.o = Array.from({ length: NS },
      (_, i) => { const o = new T.InstancedMesh(lump(i + 11), m, NC); o.name = 'fx_debris'; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.count = 0; o.instanceMatrix.setUsage(T.DynamicDrawUsage);
      map.root.parent.add(o); return o; });
    this.P = F(3); this.V = F(3); this.Q = F(4); this.W = F(3); this.s = F(3); this.fz = F(1); this.tw = F(1); this.nw = F(2); this.dl = F(1); this.st = new Uint8Array(NN); this.top = this.live = this.nq = 0;
      this.fc = new Map(); this.em = []; this.dirty = new Set();      // st: 0 無し、1 飛んでいる、2 止まった、3 行き先をまだ調べていない
  }
  // p のまわり半径 r の円から、n の向きへ散らす。v = 速さ（または速度の 3 数）、spread = 散り方 0〜1、size = 長さの範囲（m）。at = breach の cracks（割れ目の面の一覧）。省いても、割ったすぐあとに同じ所で呼べば、割れ目から出て、こぶし大から頭ほどの塊も混じる。at: false で、必ず p から出す
  spawn({ p, n = [0, 0, 1], count = 60, size = [.02, .1], v = 6, spread = .6, kind, seed = 1, r, delay = .08, at }) {
    const L = this.cut.last; if (at === undefined && L?.cracks.length && p && hypot(...V3(p).map((x, k) => x - L.c[k])) < L.r) at = L.cracks;
      if (at?.length) { p ||= at[0].p; r = min(r ?? .16, .3); if (L) size = [size[0], max(size[1], min(.26, L.r * .08))]; } p = V3(p); n = V3(n);
      const R_ = rng(seed * 31 + 7), M_ = k => this.cut.mat('fx_' + k), KS = {}, ks_ = k => KS[k] ||= (MIX[k] || [k]).map(M_), ks = ks_(kind || at?.[0]?.mat || 'conc');
    const bv = Array.isArray(v) ? v : null, sv = bv ? hypot(...bv) : v, d = bv ? bv.map(x => x / (sv || 1)) : n, a = abs(n[2]) < .8 ? [-n[1], n[0], 0] : [1, 0, 0], l = hypot(...a) || 1, b = [];
      r ??= min(2.6, sqrt(count) / 8); for (let k = 0; k < 3; k++) a[k] /= l; b.push(n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]);
    if (this.cap) count = Math.ceil(count * max(.12, 1 - this.live / this.cap));      // 大きな爆発の間は、同時に動くかけらの数に上限をつける
    for (let c = 0; c < count; c++) {
      const i = this.top++ % NN, o = this.o[i % NS], sl = (i / NS) | 0, u = R_() * 6.283, q = sqrt(R_()) * r, e = Math.cos(u) * q, f = Math.sin(u) * q, s = size[0] * Math.pow(size[1] / size[0], Math.pow(R_(), 1.9));
        let g = 1, X, Y, Z; do { X = R_() * 2 - 1; Y = R_() * 2 - 1; Z = R_() * 2 - 1; g = X * X + Y * Y + Z * Z; } while (g > 1);
      let x = d[0] + X * spread * 1.6, y = d[1] + Y * spread * 1.6, z = d[2] + Z * spread * 1.6; const h = hypot(x, y, z) || 1, w = sv * (.18 + .95 * Math.pow(R_(), 1.4)) / h;
        if (this.st[i] !== 1 && this.st[i] !== 3) this.live++; const q0 = at?.length ? at[(R_() * at.length) | 0] : null, p0 = q0 ? q0.p : p, k0 = q0 && !kind ? ks_(q0.mat) : ks;
        for (let k = 0; k < 3; k++) { this.P[i * 3 + k] = p0[k] + a[k] * e + b[k] * f + n[k] * .03; this.W[i * 3 + k] = (R_() - .5) * 26; }
      this.V[i * 3] = x * w; this.V[i * 3 + 1] = y * w; this.V[i * 3 + 2] = z * w; this.s[i * 3] = s; this.s[i * 3 + 1] = s * (.75 + .5 * R_()); this.s[i * 3 + 2] = s * (.75 + .5 * R_());
        this.Q.set([R_() - .5, R_() - .5, R_() - .5, R_() - .5], i * 4); this.st[i] = 3; this.tw[i] = 1e9; this.dl[i] = R_() * delay;
      const m = o.geometry.attributes.aMat; m.array[sl * 2] = k0[(R_() * k0.length) | 0]; m.needsUpdate = true; if (o.count <= sl) o.count = sl + 1; this.mtx(i);
    }
    if (L && !L.rub && at === L.cracks) { L.rub = 1; this.spawn({ p, n, count: min(240, 60 + L.cracks.length), size: [.05, max(.12, min(.24, L.r * .07))], v: sv * .55, spread, seed: seed + 77, r: .3, delay: .15,
      at }); }      // 割ったすぐあとは、こぶし大の塊も足す（1 回だけ）
  }
  // 床の高さ（0.5 m のます目で覚えておき、同じ所を何度も調べない）
  floor(x, y, z) { const k = Math.round(x * 2) * 65536 + Math.round(y * 2) + ',' + Math.round(z / 3); let f = this.fc.get(k);
    if (f === undefined) { const q = this.map.col.floor(x, y, z + .3, 60); this.fc.set(k, f = q ? q.z : -1e9); this.nq++; } return f; }
  // 飛ぶ先を調べる: 途中の壁（光線 1 本）と、落ちる所の床
  look(i) {
    const { P, V } = this, a = i * 3, x = P[a], y = P[a + 1], z = P[a + 2], f0 = this.floor(x, y, z), vz = V[a + 2], t = (vz + sqrt(max(0, vz * vz + 19.62 * max(0, z - max(f0, z - 30))))) / 9.81,
      h = hypot(V[a], V[a + 1]); this.st[i] = 1;
    if (h * t > .4) { const q = this.map.col.ray({ x, y, z }, { x: V[a] / h, y: V[a + 1] / h, z: 1e-6 }, min(h * t, 25)); this.nq += 2;
      if (q && !q.tree && abs(q.n[2]) < .7) { this.tw[i] = max(0, q.t - .04) / h; this.nw[i * 2] = q.n[0]; this.nw[i * 2 + 1] = q.n[1]; } } const u = min(t, this.tw[i]);
      this.fz[i] = this.floor(x + V[a] * u, y + V[a + 1] * u, z + max(0, vz) * .3);
  }
  step(dt) {
    for (const e of this.em) { e.a += dt; const R_ = rng(e.seed * 131 + e.n), want = floor(e.count * (1 - Math.exp(-3 * min(1, e.a / e.t))) / .95);
      for (; e.n < want; e.n++) { const q = e.edge[(R_() * e.edge.length) | 0]; this.spawn({ p: q.p, n: q.n, count: 1, size: e.size, v: .35, spread: 1, kind: q.mat, seed: e.seed * 977 + e.n, r: .15, delay: 0 });
      } } this.em = this.em.filter(e => e.a < e.t);
    if (!this.live) return; const { P, V, Q, W, st, s, fz, tw, nw, dl } = this, n = min(this.top, NN); this.nq = 0;
    for (let i = 0; i < n; i++) {
      if (st[i] !== 1 && st[i] !== 3) continue; let h = dt; if (dl[i] > 0) { dl[i] -= dt; if (dl[i] > 0) continue; h = -dl[i]; } if (st[i] === 3) { if (this.nq > 160) continue; this.look(i);
        } const a = i * 3, b = i * 4, sp = hypot(V[a], V[a + 1], V[a + 2]), k = 1 / (1 + 9.81 * sp / (19600 * s[a]) * h);      // 空気の抵抗: 落ちるときの終わりの速さは 140√長さ（m/s）
      V[a] *= k; V[a + 1] *= k; V[a + 2] = V[a + 2] * k - 9.81 * h; P[a] += V[a] * h; P[a + 1] += V[a + 1] * h; P[a + 2] += V[a + 2] * h + 4.905 * h * h;
        if ((tw[i] -= h) <= 0) { tw[i] = 1e9; const x = nw[i * 2], y = nw[i * 2 + 1], d = V[a] * x + V[a + 1] * y; if (d < 0) { V[a] = (V[a] - 1.25 * d * x) * .5; V[a + 1] = (V[a + 1] - 1.25 * d * y) * .5;
        } fz[i] = this.floor(P[a], P[a + 1], P[a + 2]); }
      const g = fz[i] + s[a] * .2; if (P[a + 2] < g && V[a + 2] < 0) {
        P[a + 2] = g; const vz = -V[a + 2]; if (vz < .9 || s[a] < .004) { st[i] = 2; this.live--; this.mtx(i); continue; } const e = .16 + .2 * ((i * 7919 % 97) / 97); V[a + 2] = vz * e;
          V[a] = V[a] * .52 + ((i * 104729 % 89) / 89 - .5) * vz * .22; V[a + 1] = V[a + 1] * .52 + ((i * 1299709 % 83) / 83 - .5) * vz * .22; W[a] *= -.6; W[a + 1] *= .7; const t = 2 * V[a + 2] / 9.81;
          fz[i] = this.floor(P[a] + V[a] * t, P[a + 1] + V[a + 1] * t, P[a + 2]);
      } if (P[a + 2] < -90) { st[i] = 2; this.live--; continue; }
      const x = W[a] * h * .5, y = W[a + 1] * h * .5, z = W[a + 2] * h * .5, qx = Q[b], qy = Q[b + 1], qz = Q[b + 2], qw = Q[b + 3]; Q[b] = qx + x * qw + y * qz - z * qy; Q[b + 1] = qy + y * qw + z * qx - x * qz;
        Q[b + 2] = qz + z * qw + x * qy - y * qx; Q[b + 3] = qw - x * qx - y * qy - z * qz; this.mtx(i);
    } for (const o of this.dirty) o.instanceMatrix.needsUpdate = true; this.dirty.clear();
  }
  mtx(i) {
    const { P, Q, s } = this, b = i * 4, l = 1 / (hypot(Q[b], Q[b + 1], Q[b + 2], Q[b + 3]) || 1), x = Q[b] *= l, y = Q[b + 1] *= l, z = Q[b + 2] *= l, w = Q[b + 3] *= l, o = this.o[i % NS],
      e = o.instanceMatrix.array, k = ((i / NS) | 0) * 16, a = i * 3, sx = s[a], sy = s[a + 1], sz = s[a + 2]; this.dirty.add(o);
    e[k] = (1 - 2 * (y * y + z * z)) * sx; e[k + 1] = 2 * (x * y + w * z) * sx; e[k + 2] = 2 * (x * z - w * y) * sx; e[k + 3] = 0; e[k + 4] = 2 * (x * y - w * z) * sy; e[k + 5] = (1 - 2 * (x * x + z * z)) * sy;
      e[k + 6] = 2 * (y * z + w * x) * sy; e[k + 7] = 0; e[k + 8] = 2 * (x * z + w * y) * sz; e[k + 9] = 2 * (y * z - w * x) * sz; e[k + 10] = (1 - 2 * (x * x + y * y)) * sz; e[k + 11] = 0; e[k + 12] = P[a];
      e[k + 13] = P[a + 1]; e[k + 14] = P[a + 2]; e[k + 15] = 1;
  }
  // 止まっている破片も、爆風で飛ばす
  blast(p, r, J) {
    const n = min(this.top, NN), { P, V, st } = this; for (let i = 0; i < n; i++) {
      if (!st[i]) continue; const a = i * 3, x = P[a] - p[0], y = P[a + 1] - p[1], z = P[a + 2] - p[2], d = hypot(x, y, z) || 1e-3; if (d > r) continue; const k = min(16, J / 500) * (1 - d / r) / d;
        if (st[i] === 2) { if (k * d < 1) continue; st[i] = 3; this.live++; this.tw[i] = 1e9; P[a + 2] += .02; V[a] = V[a + 1] = V[a + 2] = 0; } V[a] += x * k; V[a + 1] += y * k; V[a + 2] += (z + d * .5) * k;
    }
  }
  pull(p, r, dv, wake) { const n = min(this.top, NN), { P, V, st } = this; for (let i = 0; i < n; i++) { if (!st[i]) continue; const a = i * 3, x = P[a] - p[0], y = P[a + 1] - p[1], d = hypot(x, y) || 1e-3; if (d > r || d < 2) continue;
    if (st[i] === 2) { if (!wake || i % 3 || this.live > (this.cap || 1500) * .8) continue; st[i] = 3; this.live++; this.tw[i] = 1e9; P[a + 2] += .02; V[a] = V[a + 1] = V[a + 2] = 0; } if (d < 16) { V[a] *= .72; V[a + 1] *= .72; } const k = d < 9 ? 0 : dv * 1.5 * Math.pow(1 - d / r, .6) / d; V[a] -= x * k; V[a + 1] -= y * k; V[a + 2] += d * k * .5; } }
  reset() { this.cap = 0; this.st.fill(0); this.top = this.live = 0; this.fc.clear(); this.em = []; for (const o of this.o) o.count = 0; }
}
export { DENS, KINDS };
