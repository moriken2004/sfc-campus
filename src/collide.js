// 当たり判定: 三角形を 2 m のます目に入れておき、縦長のカプセルを押し出す。段差は 0.45 m まで上れる
import * as T from '../lib/three.module.min.js';
const C = 2.0; export const SPARE = 220000;
export class Collider {
  constructor() { this.t = []; this.n = 0; this.F = new Float32Array(0); this.cy = []; this.src = []; }
  // 三角形 n 枚ぶんの場所を先に取る。継ぎ足しながら作ると、電話では読み込みの山で記憶が足りなくなる
  reserve(n) { if (n * 9 <= this.F.length) return; const F = new Float32Array(n * 9); F.set(this.F.subarray(0, this.n * 9)); this.F = F; }
  room(k) { if ((this.n + k) * 9 > this.F.length) this.reserve(Math.ceil((this.n + k) * 1.1)); return this.F; }
  // 地図の外周（左回りの折れ線）。中から外へは出られない（人だけに効く。光線には当たらない）
  setBound(P) { this.bd = P.map((a, i) => { const b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; }); }
  inside(x, y) { let k = false; const B = this.bd; if (!B) return true; for (let i = 0, n = B.length; i < n; i++) { const a = B[i], b = B[(i + 1) % n]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) k = !k; } return k; }
  keep(p, r = .35) { if (!this.bd) return false; let d = 1e9, qx = 0, qy = 0, nx = 0, ny = 0; for (const [x, y, u, v, l] of this.bd) { const t = Math.max(0, Math.min(l, (p.x - x) * u + (p.y - y) * v)), a = x + u * t, b = y + v * t, e = Math.hypot(p.x - a, p.y - b); if (e < d) { d = e; qx = a; qy = b; nx = -v; ny = u; } } const inn = this.inside(p.x, p.y); if (inn && d > r) return false; if (d > 1e-6) { const s = (inn ? 1 : -1) / d; nx = (p.x - qx) * s; ny = (p.y - qy) * s; } p.x = qx + nx * r; p.y = qy + ny * r; return true; }
  // 木の幹: 縦の円筒。中心 x y、下と上の高さ、半径
  cyl(x, y, z0, z1, r) { this.cy.push(x, y, z0, z1, r); }
  // 生け垣など: 輪郭 [[x, y, 下, 上], …] を縦に立てた箱
  hull(P, up = 0, dn = .1) {
    const n = P.length, F = new Float32Array((n * 2 + (n - 2)) * 9); let k = 0; const put = (a, za, b, zb, c, zc) => { F.set([a[0], a[1], za, b[0], b[1], zb, c[0], c[1], zc], k); k += 9; };
    let area = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; } if (area < 0) P = P.slice().reverse();
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; put(a, a[2] - dn, b, b[2] - dn, b, b[3] + up); put(a, a[2] - dn, b, b[3] + up, a, a[3] + up); }
    const L = P.map((_, i) => i), X = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]); let g = 0;                             // 上の面は耳を切って三角形に分ける
    while (L.length > 2 && g++ < 4000) { let ok = false; for (let i = 0; i < L.length; i++) { const a = L[(i + L.length - 1) % L.length], b = L[i], c = L[(i + 1) % L.length]; if (X(a, b, c) <= 0 && L.length > 3) continue; if (L.some(q => q !== a && q !== b && q !== c && X(a, b, q) >= 0 && X(b, c, q) >= 0 && X(c, a, q) >= 0)) continue; put(P[a], P[a][3] + up, P[b], P[b][3] + up, P[c], P[c][3] + up); L.splice(i, 1); ok = true; break; } if (!ok) L.splice(0, 1); }
    this.room(k / 9).set(F.subarray(0, k), this.n * 9); this.n += k / 9;
  }
  // src: { o: 描いている Mesh, k: 並べた物の番号 }。三角形の番号から、描いている形の三角形をたどれるようにする
  add(geo, M, tag, src) {
    this.src.push({ n0: this.n, n: geo.index.count / 3, tag, ...src });
    const p = geo.attributes.position, ix = geo.index.array, e = M.elements, V = this.V?.length >= p.count * 3 ? this.V : (this.V = new Float32Array(Math.max(p.count * 3, 200000))), a = p.array, st = p.itemSize, of = 0; for (let i = 0; i < p.count; i++) { const x = a[i * st + of], y = a[i * st + of + 1], z = a[i * st + of + 2]; V[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; V[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; V[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } const F = this.room(ix.length / 3); for (let i = 0, o = this.n * 9; i < ix.length; i++, o += 3) { const k = ix[i] * 3; F[o] = V[k]; F[o + 1] = V[k + 1]; F[o + 2] = V[k + 2]; } this.n += ix.length / 3;
  }
  build() {
    this.reserve(this.n + SPARE); const X = this.F.length / 9; this.n1 = this.n; const cells = new Map(); this.N = new Float32Array(X * 3); this.dead = new Map(); this.own = []; this.cells = cells;      // うしろの空きは、壊した跡の形と、落ちたがれきを足すため
    // ます目の中身は 1 本の列に詰める（ますごとに配列を持つと、伸ばすたびに捨てる分が山になる）。足すときだけ、そのますを配列に戻す
    let P = new Uint32Array(this.n * 4), m = 0; const id = new Map(), cn = []; this.V = null; for (let i = 0; i < this.n; i++) this.file(i, q => { let j = id.get(q); if (j === undefined) { id.set(q, j = cn.length); cn.push(0); } cn[j]++; if (m + 2 > P.length) { const O = P; P = new Uint32Array(Math.ceil(m * 1.25)); P.set(O); } P[m++] = j; P[m++] = i; });
    const A = new Uint32Array(m / 2), at = new Uint32Array(cn.length); for (let j = 1; j < cn.length; j++) at[j] = at[j - 1] + cn[j - 1]; for (const [q, j] of id) cells.set(q, A.subarray(at[j], at[j] + cn[j])); for (let k = 0; k < m; k += 2) A[at[P[k]]++] = P[k + 1]; P = null;
    this.mark = new Uint32Array(X); this.tick = 0;
    const Y = this.Y = new Float32Array(this.cy), cc = this.cc = new Map(); this.cy = null; for (let i = 0; i < Y.length; i += 5) { const r = Y[i + 4]; for (let a = Math.floor((Y[i] - r) / C); a <= Math.floor((Y[i] + r) / C); a++) for (let b = Math.floor((Y[i + 1] - r) / C); b <= Math.floor((Y[i + 1] + r) / C); b++) { const q = (a + 4096) * 8192 + b + 4096; let L = cc.get(q); if (!L) cc.set(q, L = []); L.push(i); } }
  }
  // 三角形 i の向きを出し、ます目に入れる
  file(i, to) {
      const F = this.F, cells = this.cells, o = i * 9, x0 = Math.min(F[o], F[o + 3], F[o + 6]), x1 = Math.max(F[o], F[o + 3], F[o + 6]), y0 = Math.min(F[o + 1], F[o + 4], F[o + 7]), y1 = Math.max(F[o + 1], F[o + 4], F[o + 7]); const ux = F[o + 3] - F[o], uy = F[o + 4] - F[o + 1], uz = F[o + 5] - F[o + 2], vx = F[o + 6] - F[o], vy = F[o + 7] - F[o + 1], vz = F[o + 8] - F[o + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; this.N[i * 3] = nx / l; this.N[i * 3 + 1] = ny / l; this.N[i * 3 + 2] = nz / l;
      const a0 = Math.floor(x0 / C), a1 = Math.floor(x1 / C), b0 = Math.floor(y0 / C), b1 = Math.floor(y1 / C), big = (a1 - a0) * (b1 - b0) > 60; for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { if ((a1 > a0 && b1 > b0) && !this.hit2(o, a * C, b * C, (a + 1) * C, (b + 1) * C)) continue; const q = (a + 4096) * 8192 + b + 4096; if (to) { to(q); continue; } let L = cells.get(q); if (!L) cells.set(q, L = []); else if (!Array.isArray(L)) cells.set(q, L = Array.from(L)); L.push(i); }
  }
  // ── 壊す演出のための出し入れ
  // 三角形 i の元: { o: Mesh, k: 並べた物の番号, t: その形の中の三角形の番号, tag }。壊した跡に足した形では null
  from(i) { if (i >= this.n1) return null; const S = this.src; let a = 0, b = S.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (S[m].n0 <= i) a = m; else b = m - 1; } const s = S[a]; return s && i < s.n0 + s.n ? { ...s, t: i - s.n0 } : null; }
  // 三角形を無いものにする（reset か revive で戻る）
  kill(i) { if (this.dead.has(i)) return; const o = i * 9; this.dead.set(i, this.F.slice(o, o + 9)); this.F.fill(1e7, o, o + 9); }
  revive(i) { const v = this.dead.get(i); if (v) { this.F.set(v, i * 9); this.dead.delete(i); } }
  // 三角形を足す（9 数で 1 枚）。返す値を unpatch に渡すと外せる。空きが無ければ null。うしろの 6 万枚は、must（地面・床・壁）だけが使える
  patch(F, must = false) {
    const n = F.length / 9, top = this.F.length / 9 - (must ? 0 : 60000); let a = this.own.length ? this.own[this.own.length - 1][1] : this.n1; if (a + n > top) { const g = this.gap(n, top); if (g < 0) return null; a = g; } const h = [a, a + n]; this.F.set(F, a * 9); for (let i = a; i < a + n; i++) this.file(i); this.own.push(h); this.own.sort((p, q) => p[0] - q[0]); this.n = Math.max(this.n, a + n); return h;
  }
  gap(n, top) { let e = this.n1; for (const [a, b] of this.own) { if (a - e >= n) return e; e = b; if (e + n > top) return -1; } return e + n <= top ? e : -1; }
  unpatch(h) {
    const k = this.own.indexOf(h); if (k < 0) return; this.own.splice(k, 1); const F = this.F, q = new Set(); for (let i = h[0]; i < h[1]; i++) { const o = i * 9; for (let a = Math.floor(Math.min(F[o], F[o + 3], F[o + 6]) / C); a <= Math.floor(Math.max(F[o], F[o + 3], F[o + 6]) / C); a++) for (let b = Math.floor(Math.min(F[o + 1], F[o + 4], F[o + 7]) / C); b <= Math.floor(Math.max(F[o + 1], F[o + 4], F[o + 7]) / C); b++) q.add((a + 4096) * 8192 + b + 4096); }
    for (const c of q) { const L = this.cells.get(c); if (L) this.cells.set(c, L.filter(i => i < h[0] || i >= h[1])); }
  }
  // 幹の円筒を外す・戻す（i は木の番号）
  cut(i, on = true) { const o = i * 5; (this.cutY ||= new Map()); if (on) { if (!this.cutY.has(i)) { this.cutY.set(i, this.Y[o + 3]); this.Y[o + 3] = -1e6; } } else if (this.cutY.has(i)) { this.Y[o + 3] = this.cutY.get(i); this.cutY.delete(i); } }
  reset() { for (const h of [...this.own]) this.unpatch(h); for (const i of [...this.dead.keys()]) this.revive(i); if (this.cutY) for (const i of [...this.cutY.keys()]) this.cut(i, false); this.n = this.n1; }
  hit2(o, x0, y0, x1, y1) {                     // 平面図での三角形とます目の重なり（分離軸）
    const F = this.F, X = [F[o], F[o + 3], F[o + 6]], Y = [F[o + 1], F[o + 4], F[o + 7]]; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, k = (i + 2) % 3, nx = Y[j] - Y[i], ny = X[i] - X[j], d = nx * X[i] + ny * Y[i], s = nx * X[k] + ny * Y[k] - d, c = [nx * x0 + ny * y0, nx * x1 + ny * y0, nx * x0 + ny * y1, nx * x1 + ny * y1].map(v => v - d); if (s > 0 ? Math.max(...c) < 0 : Math.min(...c) > 0) return false; } return true;
  }
  near(x0, y0, x1, y1, f) { const t = ++this.tick; for (let a = Math.floor(x0 / C); a <= Math.floor(x1 / C); a++) for (let b = Math.floor(y0 / C); b <= Math.floor(y1 / C); b++) { const L = this.cells.get((a + 4096) * 8192 + b + 4096); if (L) for (const i of L) if (this.mark[i] !== t) { this.mark[i] = t; f(i); } } }
  // 真下の床の高さ。z0 から下へ dn まで
  floor(x, y, z0, dn = 60) {
    const F = this.F; let best = -1e9, bi = -1; const L = this.cells.get((Math.floor(x / C) + 4096) * 8192 + Math.floor(y / C) + 4096); if (!L) return null; for (const i of L) { if (this.N[i * 3 + 2] < .2) continue; const o = i * 9, x1 = F[o], y1 = F[o + 1], x2 = F[o + 3], y2 = F[o + 4], x3 = F[o + 6], y3 = F[o + 7], d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3); if (!d) continue; const a = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / d, b = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / d; if (a < -1e-4 || b < -1e-4 || a + b > 1.0001) continue; const z = a * F[o + 2] + b * F[o + 5] + (1 - a - b) * F[o + 8]; if (z <= z0 && z > best && z > z0 - dn) { best = z; bi = i; } } return bi < 0 ? null : { z: best, n: [this.N[bi * 3], this.N[bi * 3 + 1], this.N[bi * 3 + 2]], i: bi };
  }
  // 球を三角形の外へ押し出す
  push(p, r, lo, hi) {
    const F = this.F, q = this._q || (this._q = [0, 0, 0]); let hit = 0; this.near(p.x - r, p.y - r, p.x + r, p.y + r, i => { const o = i * 9; if (Math.min(F[o + 2], F[o + 5], F[o + 8]) > hi || Math.max(F[o + 2], F[o + 5], F[o + 8]) < lo) return; near3(F, o, p.x, p.y, p.z, q); const dx = p.x - q[0], dy = p.y - q[1], dz = q[2] < p.z && q[2] >= lo && Math.abs(this.N[i * 3 + 2]) < .35 ? 0 : p.z - q[2], d = dx * dx + dy * dy + dz * dz;       /* 上れない高さの低い壁は、角を乗り越えないように水平に押し戻す */ if (d < r * r && d > 1e-10) { const l = Math.sqrt(d), k = (r - l) / l; p.x += dx * k; p.y += dy * k; p.z += dz * k; hit++; } });
    const Y = this.Y; for (let a = Math.floor((p.x - r) / C); a <= Math.floor((p.x + r) / C); a++) for (let b = Math.floor((p.y - r) / C); b <= Math.floor((p.y + r) / C); b++) { const L = this.cc.get((a + 4096) * 8192 + b + 4096); if (L) for (const i of L) { if (Y[i + 2] > hi || Y[i + 3] < lo) continue; const dx = p.x - Y[i], dy = p.y - Y[i + 1], R = r + Y[i + 4], d = dx * dx + dy * dy; if (d < R * R) { const l = Math.sqrt(d) || 1e-4, k = (R - l) / l; p.x += dx * k; p.y += dy * k; hit++; } } } return hit;
  }
  twin(x, y, z, n, e = .015) {                  // 点 (x, y, z) の面とぴったり重なる、裏向きの面があるか（厚さ 0 の板）
    const F = this.F, N = this.N, L = this.cells.get((Math.floor(x / C) + 4096) * 8192 + Math.floor(y / C) + 4096); if (L) for (const i of L) { const k = i * 9, j = i * 3, a = N[j], b = N[j + 1], c = N[j + 2]; if (a * n[0] + b * n[1] + c * n[2] > -.98 || Math.abs((x - F[k]) * a + (y - F[k + 1]) * b + (z - F[k + 2]) * c) > e) continue;
      let p = 0, m = 0; for (let u = 0; u < 3; u++) { const q = k + u * 3, r = k + (u + 1) % 3 * 3, ex = F[r] - F[q], ey = F[r + 1] - F[q + 1], ez = F[r + 2] - F[q + 2], wx = x - F[q], wy = y - F[q + 1], wz = z - F[q + 2], s = (ey * wz - ez * wy) * a + (ez * wx - ex * wz) * b + (ex * wy - ey * wx) * c; if (s >= -1e-5) p++; if (s <= 1e-5) m++; } if (p === 3 || m === 3) return true; } return false; }
  ray(o, d, max = 1e3) {                        // 光線（ます目を順にたどる）
    const F = this.F; let x = Math.floor(o.x / C), y = Math.floor(o.y / C); const sx = d.x > 0 ? 1 : -1, sy = d.y > 0 ? 1 : -1, dx = Math.abs(C / (d.x || 1e-9)), dy = Math.abs(C / (d.y || 1e-9)); let tx = d.x ? ((sx > 0 ? (x + 1) * C : x * C) - o.x) / d.x : Infinity, ty = d.y ? ((sy > 0 ? (y + 1) * C : y * C) - o.y) / d.y : Infinity, t = 0, best = max, bi = -1, cn = null, ci = -1; while (t < best) { const L = this.cells.get((x + 4096) * 8192 + y + 4096); if (L) for (const i of L) { const k = i * 9, ax = F[k], ay = F[k + 1], az = F[k + 2], e1x = F[k + 3] - ax, e1y = F[k + 4] - ay, e1z = F[k + 5] - az, e2x = F[k + 6] - ax, e2y = F[k + 7] - ay, e2z = F[k + 8] - az, px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, de = e1x * px + e1y * py + e1z * pz; if (Math.abs(de) < 1e-12) continue; const iv = 1 / de, qx = o.x - ax, qy = o.y - ay, qz = o.z - az, u = (qx * px + qy * py + qz * pz) * iv; if (u < 0 || u > 1) continue; const rx = qy * e1z - qz * e1y, ry = qz * e1x - qx * e1z, rz = qx * e1y - qy * e1x, v = (d.x * rx + d.y * ry + d.z * rz) * iv; if (v < 0 || u + v > 1) continue; const s = (e2x * rx + e2y * ry + e2z * rz) * iv; if (s > 1e-4 && s < best) { best = s; bi = i; } } const K = this.cc.get((x + 4096) * 8192 + y + 4096); if (K) for (const i of K) { const ox = o.x - this.Y[i], oy = o.y - this.Y[i + 1], R = this.Y[i + 4], A = d.x * d.x + d.y * d.y, B = ox * d.x + oy * d.y, D = B * B - A * (ox * ox + oy * oy - R * R); if (D < 0 || A < 1e-9) continue; const s = (-B - Math.sqrt(D)) / A, z = o.z + d.z * s; if (s > 1e-4 && s < best && z > this.Y[i + 2] && z < this.Y[i + 3]) { best = s; bi = -2; ci = i / 5; cn = [(ox + d.x * s) / R, (oy + d.y * s) / R, 0]; } } if (tx < ty) { t = tx; tx += dx; x += sx; } else { t = ty; ty += dy; y += sy; } } return bi === -2 ? { t: best, n: cn, tree: true, i: ci } : bi < 0 ? null : { t: best, n: [this.N[bi * 3], this.N[bi * 3 + 1], this.N[bi * 3 + 2]], i: bi };
  }
}
function near3(F, o, px, py, pz, q) {           // 三角形の上のいちばん近い点
  const ax = F[o], ay = F[o + 1], az = F[o + 2], bx = F[o + 3], by = F[o + 4], bz = F[o + 5], cx = F[o + 6], cy = F[o + 7], cz = F[o + 8]; const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az, apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; const S = (x, y, z) => { q[0] = x; q[1] = y; q[2] = z; }; if (d1 <= 0 && d2 <= 0) return S(ax, ay, az); const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz; if (d3 >= 0 && d4 <= d3) return S(bx, by, bz); const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return S(ax + abx * v, ay + aby * v, az + abz * v); } const cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz; if (d6 >= 0 && d5 <= d6) return S(cx, cy, cz); const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return S(ax + acx * w, ay + acy * w, az + acz * w); } const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return S(bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w); } const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; S(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}
