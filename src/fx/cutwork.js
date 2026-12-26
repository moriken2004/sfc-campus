// 形を割る計算の芯。three.js に頼らないので、画面の側（breach）からも Worker（shatter）からも同じ物を使う
//   fracture(job) → { pieces, V（飛ぶ塊の頂点）, st（区画ごとの、動かない継ぎはぎの頂点）, hit（消す三角形）, edge（穴のふち）, bars（鉄筋）, … }
// 流れ: 面の厚みを測り、裏の無い面に厚みを付ける → 種をまく → ボロノイの塊 → 三角形を切り分ける → 塊をまとめる → 割れ口の面を作る → 書き出し
const { abs, sqrt, min, max, floor, ceil, round, hypot, cos, sin } = Math;
export const rng = s => { let a = (Math.imul(s | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1; const f = () => { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; }; f(); f(); f();
  return f; };
const hs = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const NT = new Float32Array(32768); for (let i = 0; i < 32768; i++) NT[i] = hs(i & 31, (i >> 5) & 31, i >> 10);
// 0〜1 のなめらかな雑音（32 でくり返す）
export function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z), a = i & 31, b = (j & 31) << 5, c = (k & 31) << 10, A = (i + 1) & 31, B = ((j + 1) & 31) << 5, D = ((k + 1) & 31) << 10; let u = x - i, v = y - j, w = z - k;
    u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const p = NT[a | b | c], q = NT[a | B | c], r = NT[a | b | D], s = NT[a | B | D], m = p + (NT[A | b | c] - p) * u, n = q + (NT[A | B | c] - q) * u, e = r + (NT[A | b | D] - r) * u, f = s + (NT[A | B | D] - s) * u,
    g = m + (n - m) * v; return g + (e + (f - e) * v - g) * w;
}
// x を整数だけずらした 3 か所の雑音を 1 度に（結果は n3）
const n3 = new Float64Array(3), o3 = new Int32Array(3);
function noise3(x, y, z, o0, o1, o2) {
  const i = floor(x), j = floor(y), k = floor(z), b = (j & 31) << 5, c = (k & 31) << 10, B = ((j + 1) & 31) << 5, D = ((k + 1) & 31) << 10; let u = x - i, v = y - j, w = z - k; u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v); w *= w * (3 - 2 * w); o3[0] = o0; o3[1] = o1; o3[2] = o2;
  for (let e = 0; e < 3; e++) { const a = (i + o3[e]) & 31, A = (a + 1) & 31, p = NT[a | b | c], q = NT[a | B | c], r = NT[a | b | D], s = NT[a | B | D], m = p + (NT[A | b | c] - p) * u,
    n = q + (NT[A | B | c] - q) * u, d = r + (NT[A | b | D] - r) * u, f = s + (NT[A | B | D] - s) * u, g = m + (n - m) * v; n3[e] = g + (d + (f - d) * v - g) * w - .5; }
}
// 材質の種類。割れ目のゆらぎの大きさ（m）と密度（kg/m3）
export const KINDS = ['conc', 'brick', 'plaster', 'tile', 'wood', 'steel', 'soil', 'asph'], AMP = [.036, .028, .014, .010, .028, .003, .05, .026], DENS = [2300, 1800, 1200, 2200, 600, 7800, 1600, 2200];

// 足りなくなったら倍にする入れ物
class G {
  constructor(C, n) { this.C = C; this.a = new C(n); this.n = 0; }
  more(k) { if (this.n + k > this.a.length) { const b = new this.C(max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } return this.a; }
  add(v) { if (this.n === this.a.length) this.more(1); this.a[this.n] = v; return this.n++; }
}
// 書き出す形。位置・向き・材質と役目・目地の座標・光の地図の座標・塊の番号
const FLD = [['P', Float32Array, 3], ['N', Int8Array, 4], ['M', Uint16Array, 2], ['V', Float32Array, 2], ['L', Uint16Array, 2], ['A', Float32Array, 1]];
export class Out {
  constructor(v = 4096, i = 12288) { this.nv = this.ni = 0; this.make(v, i); }
  make(v, i) { this.cv = v; this.ci = i; for (const [k, C, s] of FLD) { const a = new C(v * s); if (this[k]) a.set(this[k]); this[k] = a; } const I = new Uint32Array(i); if (this.I) I.set(this.I); this.I = I; }
  room(v, i) { if (this.nv + v > this.cv || this.ni + i > this.ci) this.make(max(this.cv * 2, this.nv + v), max(this.ci * 2, this.ni + i)); }
  vert(x, y, z, nx, ny, nz, m, r, u, v, lu, lv, p = 0) {
    const k = this.nv++, a = k * 3, b = k * 2, c = k * 4, { P, N, M, V, L } = this; this.A[k] = p; P[a] = x; P[a + 1] = y; P[a + 2] = z; N[c] = round(nx * 127); N[c + 1] = round(ny * 127);
      N[c + 2] = round(nz * 127); M[b] = m; M[b + 1] = r; V[b] = u; V[b + 1] = v; L[b] = lu < 0 ? 0 : lu > 1 ? 65535 : lu * 65535 + .5; L[b + 1] = lv < 0 ? 0 : lv > 1 ? 65535 : lv * 65535 + .5; return k;
  }
  tri(a, b, c) { const I = this.I, n = this.ni; I[n] = a; I[n + 1] = b; I[n + 2] = c; this.ni = n + 3; }
  done() { const o = { nv: this.nv, ni: this.ni, ns: this.ns, I: this.I.slice(0, this.ni) }; for (const [k, , s] of FLD) o[k] = this[k].slice(0, this.nv * s); return o; }
}

// ── ボロノイの塊。塊は面（平面）の集まりで、角は「3 枚の面の交わり」として持つ（面の番号 3 つ。外から見て左回り）
//    近い隣から順に二等分面で切り、もう届かない距離になったら止める
//    返す面 = { j 隣の番号（-1〜-6 は箱の面）, (a, b, c)・h 平面, p 角の位置（外から見て左回り）, v 角の番号, e 辺の向こうの隣の番号 }
const MP = 96, MT = 256, pA = new Float64Array(MP), pB = new Float64Array(MP), pC = new Float64Array(MP), pH = new Float64Array(MP), pJ = new Int32Array(MP), t0_ = new Int32Array(MT), t1_ = new Int32Array(MT),
  t2_ = new Int32Array(MT), vX = new Float64Array(MT), vY = new Float64Array(MT), vZ = new Float64Array(MT), eA = new Int32Array(MT * 3), eB = new Int32Array(MT * 3), at_ = new Int32Array(MP);
function corner(t, a, b, c) {
  t0_[t] = a; t1_[t] = b; t2_[t] = c; const ax = pA[a], ay = pB[a], az = pC[a], bx = pA[b], by = pB[b], bz = pC[b], cx = pA[c], cy = pB[c], cz = pC[c], x1 = by * cz - bz * cy, y1 = bz * cx - bx * cz,
    z1 = bx * cy - by * cx, d = ax * x1 + ay * y1 + az * z1 || 1e-30, u = pH[a] / d, v = pH[b] / d, w = pH[c] / d;
  vX[t] = u * x1 + v * (cy * az - cz * ay) + w * (ay * bz - az * by); vY[t] = u * y1 + v * (cz * ax - cx * az) + w * (az * bx - ax * bz); vZ[t] = u * z1 + v * (cx * ay - cy * ax) + w * (ax * by - ay * bx);
}
export function cells(S, box, want) {
  const n = S.length / 3, out = new Array(n).fill(null), ds = new Float64Array(n), id = new Int32Array(n); let hn = 0;
  const down = k => { const v = id[k], d = ds[v]; for (; ;) { let c = k * 2 + 1; if (c >= hn) break; if (c + 1 < hn && ds[id[c + 1]] < ds[id[c]]) c++; if (ds[id[c]] >= d) break; id[k] = id[c]; k = c; } id[k] = v; };
    // 近い隣から 1 つずつ取り出すための、山の形の並び
  for (let i = 0; i < n; i++) {
    if (want && !want[i]) continue; const sx = S[i * 3], sy = S[i * 3 + 1], sz = S[i * 3 + 2]; let np = 6, nt = start(box);
    for (let j = 0; j < n; j++) { const a = S[j * 3] - sx, b = S[j * 3 + 1] - sy, c = S[j * 3 + 2] - sz; ds[j] = a * a + b * b + c * c; id[j] = j; } hn = n; for (let k = (n >> 1) - 1; k >= 0; k--) down(k);
      let R = 1e30;
    while (hn && np < MP) {
      const j = id[0]; id[0] = id[--hn]; if (hn > 1) down(0); if (j === i) continue; const d = sqrt(ds[j]); if (d * .5 > R) break; if (d < 1e-6) continue;
      const p = (i < j ? i : j) * 3, q = (i < j ? j : i) * 3, s = i < j ? 1 : -1, a = s * (S[q] - S[p]) / d, b = s * (S[q + 1] - S[p + 1]) / d, c = s * (S[q + 2] - S[p + 2]) / d,
        h = a * (S[p] + S[q]) * .5 + b * (S[p + 1] + S[q + 1]) * .5 + c * (S[p + 2] + S[q + 2]) * .5;      // 番号の小さいほうから大きいほうへ向けて作り、両側でまったく同じ平面を使う
      const w = slice(np, nt, a, b, c, h, j); if (w < 0) continue; nt = w; np++;
      R = 0; for (let t = 0; t < nt; t++) { const x = vX[t] - sx, y = vY[t] - sy, z = vZ[t] - sz, r = x * x + y * y + z * z; if (r > R) R = r; } R = sqrt(R);
    }
    out[i] = facets(np, nt);
  } return out;
}
// 今の平面と角から、面ごとの多角形を作る
function facets(np, nt) {
    const F = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], X = new Float64Array(nt * 3); for (let t = 0; t < nt; t++) { X[t * 3] = vX[t]; X[t * 3 + 1] = vY[t]; X[t * 3 + 2] = vZ[t];
      for (let k = 0; k < 3; k++) { const v = X[t * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
    for (let p = 0; p < np; p++) {
      at_.fill(-1, 0, np); let s = -1; for (let t = 0; t < nt; t++) { if (t0_[t] === p) { at_[t1_[t]] = t; s = t1_[t]; } else if (t1_[t] === p) { at_[t2_[t]] = t; s = t2_[t];
        } else if (t2_[t] === p) { at_[t0_[t]] = t; s = t0_[t]; } } if (s < 0) continue;
      const P = [], v = [], e = []; let x = s; for (let g = 0; g < 64; g++) { const t = at_[x]; if (t < 0) break; at_[x] = -1; const y = t0_[t] === p ? t2_[t] : t1_[t] === p ? t0_[t] : t1_[t];
        P.push(vX[t], vY[t], vZ[t]); v.push(t); e.push(pJ[y]); x = y; } if (e.length > 2) F.push({ j: pJ[p], a: pA[p], b: pB[p], c: pC[p], h: pH[p], p: P, v, e });
    } return { F, lo, hi, nc: nt, X };
}
// 平面で 1 回切る（中 = a x + b y + c z ≤ h）。→ 残った角の数。切れなければ -1
function slice(np, nt, a, b, c, h, j) {
  let ne = 0, w = 0; for (let t = 0; t < nt; t++) { if (a * vX[t] + b * vY[t] + c * vZ[t] > h) { const x = t0_[t], y = t1_[t], z = t2_[t]; eA[ne] = x; eB[ne++] = y; eA[ne] = y; eB[ne++] = z; eA[ne] = z;
    eB[ne++] = x; } else { if (w !== t) { t0_[w] = t0_[t]; t1_[w] = t1_[t]; t2_[w] = t2_[t]; vX[w] = vX[t]; vY[w] = vY[t]; vZ[w] = vZ[t]; } w++; } } if (!ne) return -1; nt = w;
  pA[np] = a; pB[np] = b; pC[np] = c; pH[np] = h; pJ[np] = j; for (let e = 0; e < ne; e++) { let k = 0; while (k < ne && (eA[k] !== eB[e] || eB[k] !== eA[e])) k++;
    if (k === ne && nt < MT) corner(nt++, eA[e], eB[e], np); } return nt;
}
function start(box) {      // 箱の 6 面と 8 つの角
  for (let k = 0; k < 6; k++) { const s = k & 1 ? 1 : -1, x = k >> 1; pA[k] = x === 0 ? s : 0; pB[k] = x === 1 ? s : 0; pC[k] = x === 2 ? s : 0; pH[k] = s * box[x + (k & 1 ? 3 : 0)]; pJ[k] = -1 - k; } let nt = 0;
    for (let a = 0; a < 2; a++) for (let b = 2; b < 4; b++) for (let c = 4; c < 6; c++) if ((a + b + c) & 1) corner(nt++, a, b, c); else corner(nt++, a, c, b); return nt;
}
// 外から渡された凸の区切り { F: [{ j, a, b, c, h }], lo, hi } を、cells と同じ形にする。外の面（j < 0）には、1 つずつ別の番号を付ける
export function convex(D) {
  return D.map(d => { let nt = start([...d.lo.map(v => v - 1), ...d.hi.map(v => v + 1)]), np = 6, o = -7; for (const f of d.F) { if (np >= MP) break;
    const k = slice(np, nt, f.a, f.b, f.c, f.h, f.j >= 0 ? f.j : max(-10, o--)); if (k >= 0) { nt = k; np++; } } return facets(np, nt); });
}

// ── 三角形を塊ごとに切り分ける。on(三角形, 塊, 点の数, V, E) が、できた多角形ごとに呼ばれる
//    V = 1 点 5 数（x, y, z, 重心座標 b1, b2）、E = 辺の札（k 番の点から次の点まで。0 以上 = 隣の塊、-1〜-6 = 箱の面、-11・-12・-13 = もとの三角形の辺）
const W0 = [new Float64Array(600), new Float64Array(600)], E0 = [new Int32Array(120), new Int32Array(120)], D0 = new Float64Array(120);
export function split(P, t0, t1, C, on, skip) {
  const id = [], bb = []; C.forEach((c, i) => { if (c) { id.push(i); bb.push(...c.lo, ...c.hi); } }); const m = id.length, lo = new Float64Array(bb), M0 = [1e9, 1e9, 1e9], M1 = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m * 6; i++) { const k = i % 3; if (i % 6 < 3) M0[k] = min(M0[k], lo[i]); else M1[k] = max(M1[k], lo[i]); }
  for (let t = t0; t < t1; t++) {
    if (skip && skip[t]) continue; const o = t * 9, x0 = min(P[o], P[o + 3], P[o + 6]), x1 = max(P[o], P[o + 3], P[o + 6]), y0 = min(P[o + 1], P[o + 4], P[o + 7]), y1 = max(P[o + 1], P[o + 4], P[o + 7]),
      z0 = min(P[o + 2], P[o + 5], P[o + 8]), z1 = max(P[o + 2], P[o + 5], P[o + 8]); if (x0 > M1[0] || x1 < M0[0] || y0 > M1[1] || y1 < M0[1] || z0 > M1[2] || z1 < M0[2]) continue;
    for (let i = 0; i < m; i++) {
      const l = i * 6; if (x0 > lo[l + 3] || x1 < lo[l] || y0 > lo[l + 4] || y1 < lo[l + 1] || z0 > lo[l + 5] || z1 < lo[l + 2]) continue;
      let A = W0[0], B = W0[1], a = E0[0], b = E0[1], k = 3; for (let q = 0; q < 3; q++) { const w = q * 5; A[w] = P[o + q * 3]; A[w + 1] = P[o + q * 3 + 1]; A[w + 2] = P[o + q * 3 + 2]; A[w + 3] = q === 1 ? 1 : 0;
        A[w + 4] = q === 2 ? 1 : 0; a[q] = -11 - q; } const F = C[id[i]].F;
      for (let g = 0; g < F.length; g++) {
        const f = F[g], nx = f.a, ny = f.b, nz = f.c, h = f.h; let mi = 1e30, ma = -1e30; for (let q = 0; q < k; q++) { const w = q * 5, d = D0[q] = nx * A[w] + ny * A[w + 1] + nz * A[w + 2] - h; if (d < mi) mi = d;
          if (d > ma) ma = d; } if (ma <= 1e-9) continue; if (mi >= -1e-9) { k = 0; break; }
        let c = 0; for (let q = 0; q < k; q++) {
          const r = q + 1 === k ? 0 : q + 1, da = D0[q], db = D0[r], u = q * 5, v = r * 5;
          if (da <= 0) { const w = c * 5; for (let e = 0; e < 5; e++) B[w + e] = A[u + e]; b[c++] = a[q]; if (db > 0) { const s = da / (da - db), w = c * 5;
            for (let e = 0; e < 5; e++) B[w + e] = A[u + e] + (A[v + e] - A[u + e]) * s; b[c++] = f.j; } }
          else if (db <= 0) { const s = da / (da - db), w = c * 5; for (let e = 0; e < 5; e++) B[w + e] = A[u + e] + (A[v + e] - A[u + e]) * s; b[c++] = a[q]; }
        } k = c; let x = A; A = B; B = x; x = a; a = b; b = x; if (k < 3) break;
      } if (k >= 3) on(t, id[i], k, A, a);
    }
  }
}

// ── 短い光線で、近くの面を探すためのます目（1.2 m）
const cl = (v, m) => v < 0 ? 0 : v >= m ? m - 1 : v;
class Near {
  constructor(P, n, box) {
    const g = this.g = 1.2, x0 = this.x0 = box[0], y0 = this.y0 = box[1], z0 = this.z0 = box[2], nx = this.nx = max(1, ceil((box[3] - x0) / g)), ny = this.ny = max(1, ceil((box[4] - y0) / g)),
      nz = this.nz = max(1, ceil((box[5] - z0) / g)); this.P = P; this.hd = new Int32Array(nx * ny * nz).fill(-1); this.nxt = new G(Int32Array, n * 6 + 64); this.ti = new G(Int32Array, n * 6 + 64);
      this.mk = new Int32Array(n); this.tk = 0;
    for (let t = 0; t < n; t++) {
      const o = t * 9, a0 = min(P[o], P[o + 3], P[o + 6]) - x0, a1 = max(P[o], P[o + 3], P[o + 6]) - x0, b0 = min(P[o + 1], P[o + 4], P[o + 7]) - y0, b1 = max(P[o + 1], P[o + 4], P[o + 7]) - y0,
        c0 = min(P[o + 2], P[o + 5], P[o + 8]) - z0, c1 = max(P[o + 2], P[o + 5], P[o + 8]) - z0; if (a1 < 0 || b1 < 0 || c1 < 0 || a0 > nx * g || b0 > ny * g || c0 > nz * g) continue;
      const A = cl(floor(a1 / g), nx), B = cl(floor(b1 / g), ny), C = cl(floor(c1 / g), nz); for (let c = cl(floor(c0 / g), nz); c <= C; c++) for (let b = cl(floor(b0 / g),
        ny); b <= B; b++) for (let a = cl(floor(a0 / g), nx); a <= A; a++) { const q = (c * ny + b) * nx + a, e = this.nxt.add(this.hd[q]); this.ti.add(t); this.hd[q] = e; }
    }
  }
  ray(ox, oy, oz, dx, dy, dz, mx) {      // いちばん近い三角形。距離は this.t
    const { g, nx, ny, nz, P, hd, mk } = this, nxt = this.nxt.a, ti = this.ti.a, k = ++this.tk, ex = ox + dx * mx, ey = oy + dy * mx, ez = oz + dz * mx, A = cl(floor((max(ox, ex) - this.x0) / g), nx),
      B = cl(floor((max(oy, ey) - this.y0) / g), ny), C = cl(floor((max(oz, ez) - this.z0) / g), nz); let best = mx, bi = -1;
    for (let c = cl(floor((min(oz, ez) - this.z0) / g), nz); c <= C; c++) for (let b = cl(floor((min(oy, ey) - this.y0) / g), ny); b <= B; b++) for (let a = cl(floor((min(ox, ex) - this.x0) / g),
      nx); a <= A; a++) for (let e = hd[(c * ny + b) * nx + a]; e >= 0; e = nxt[e]) {
      const t = ti[e]; if (mk[t] === k) continue; mk[t] = k; const o = t * 9, ax = P[o], ay = P[o + 1], az = P[o + 2], e1x = P[o + 3] - ax, e1y = P[o + 4] - ay, e1z = P[o + 5] - az, e2x = P[o + 6] - ax,
        e2y = P[o + 7] - ay, e2z = P[o + 8] - az, px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, de = e1x * px + e1y * py + e1z * pz; if (de > -1e-12 && de < 1e-12) continue;
      const iv = 1 / de, qx = ox - ax, qy = oy - ay, qz = oz - az, u = (qx * px + qy * py + qz * pz) * iv; if (u < -1e-6 || u > 1.000001) continue;
        const rx = qy * e1z - qz * e1y, ry = qz * e1x - qx * e1z, rz = qx * e1y - qy * e1x, v = (dx * rx + dy * ry + dz * rz) * iv; if (v < -1e-6 || u + v > 1.000001) continue;
        const s = (e2x * rx + e2y * ry + e2z * rz) * iv; if (s > 0 && s < best) { best = s; bi = t; }
    } this.t = best; return bi;
  }
}
// 同じ位置の点に、同じ番号を付ける（0.2 mm）
function weld(P, n) {
  const m = n * 3, w = new Int32Array(m); let H = 16; while (H < m * 2) H *= 2; const tb = new Int32Array(H).fill(-1), X = new Int32Array(m * 3); let c = 0;
  for (let k = 0; k < m; k++) { const x = round(P[k * 3] * 5e3), y = round(P[k * 3 + 1] * 5e3), z = round(P[k * 3 + 2] * 5e3);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (H - 1), q; while ((q = tb[h]) >= 0 && (X[q * 3] !== x || X[q * 3 + 1] !== y || X[q * 3 + 2] !== z)) h = (h + 1) & (H - 1);
    if (q < 0) { tb[h] = q = c; X[c * 3] = x; X[c * 3 + 1] = y; X[c * 3 + 2] = z; c++; } w[k] = q; } return [w, c];
}
// 辺でつながる隣の三角形（無ければ -1）
function mates(w, c, n) {
  const nb = new Int32Array(n * 3).fill(-1); let H = 16; while (H < n * 6) H *= 2; const tb = new Int32Array(H).fill(-1), M = H - 1;
  for (let t = 0; t < n; t++) for (let e = 0; e < 3; e++) { const a = w[t * 3 + e], b = w[t * 3 + (e + 1) % 3]; if (a === b) continue; const lo = a < b ? a : b, hi = a < b ? b : a;
    let h = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & M, q; while ((q = tb[h]) >= 0) { const u = (q / 3) | 0, f = q % 3, x = w[q], y = w[u * 3 + (f + 1) % 3];
    if ((x === lo && y === hi) || (x === hi && y === lo)) break; h = (h + 1) & M; } if (q < 0) tb[h] = t * 3 + e; else { const u = (q / 3) | 0; if (nb[q] < 0) nb[q] = t; nb[t * 3 + e] = u; } } return nb;
}

// ── 多角形を三角形に分ける（耳を、短い対角線の順に切る）。X, Y = 平面の座標、R = 点の番号の輪（左回り）。穴は先に橋でつないでおく
const LN = new Int32Array(8192), LP = new Int32Array(8192), LC = new Float64Array(8192);
export function tess(X, Y, R, out) {
  const n = R.length; if (n < 3 || n > 8000) return; if (n === 3) { out.push(R[0], R[1], R[2]); return; } for (let i = 0; i < n; i++) { LN[i] = i + 1 === n ? 0 : i + 1; LP[i] = i ? i - 1 : n - 1; }
  const ar = (a, b, c) => (X[R[b]] - X[R[a]]) * (Y[R[c]] - Y[R[a]]) - (Y[R[b]] - Y[R[a]]) * (X[R[c]] - X[R[a]]), refl = []; let sc = 0;
    for (let i = 0; i < n; i++) { const a = ar(LP[i], i, LN[i]); sc = max(sc, abs(a)); if (a < -1e-12) refl.push(i); } const ep = sc * 1e-7 + 1e-13;
  const cost = i => {
    const p = LP[i], q = LN[i], a = ar(p, i, q); if (a <= ep) return 1e30; const ax = X[R[p]], ay = Y[R[p]], bx = X[R[i]], by = Y[R[i]], cx = X[R[q]], cy = Y[R[q]];
    for (let k = 0; k < refl.length; k++) { const r = refl[k]; if (LN[r] < 0 || r === p || r === i || r === q) continue; const x = X[R[r]], y = Y[R[r]];
      if ((x === ax && y === ay) || (x === bx && y === by) || (x === cx && y === cy)) continue; if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) >= -1e-13 && (cx - bx) * (y - by) - (cy - by) * (x - bx) >= -1e-13 &&
      (ax - cx) * (y - cy) - (ay - cy) * (x - cx) >= -1e-13) return 1e30; }
    const d = (cx - ax) * (cx - ax) + (cy - ay) * (cy - ay); return d / min(1, a / (d + 1e-9) * 6 + .05);
  };
  for (let i = 0; i < n; i++) LC[i] = cost(i); let left = n, st = 0, again = 0;
  while (left > 3) {
    let b = -1, c = 1e30, i = st; for (let k = 0; k < left; k++) { if (LC[i] < c) { c = LC[i]; b = i; } i = LN[i]; }
    if (b < 0) { if (again++) { let i = st, m = -1e30; for (let k = 0; k < left; k++) { const a = ar(LP[i], i, LN[i]); if (a > m) { m = a; b = i; } i = LN[i]; } } else { let i = st;
      for (let k = 0; k < left; k++) { LC[i] = cost(i); i = LN[i]; } continue; } } else again = 0;
    const p = LP[b], q = LN[b]; if (ar(p, b, q) > ep) out.push(R[p], R[b], R[q]); LN[p] = q; LP[q] = p; LN[b] = -1; st = p; left--; LC[p] = cost(p); LC[q] = cost(q);
  } const a = st, b = LN[a], c = LN[b]; if (ar(a, b, c) > ep) out.push(R[a], R[b], R[c]);
}
const area2 = (X, Y, R) => { let s = 0; for (let i = 0, n = R.length; i < n; i++) { const a = R[i], b = R[i + 1 === n ? 0 : i + 1]; s += X[a] * Y[b] - X[b] * Y[a]; } return s * .5; };
const holds = (X, Y, R, x, y) => { let k = false; for (let i = 0, n = R.length; i < n; i++) { const a = R[i], b = R[i + 1 === n ? 0 : i + 1];
  if ((Y[a] > y) !== (Y[b] > y) && x < (X[b] - X[a]) * (y - Y[a]) / (Y[b] - Y[a]) + X[a]) k = !k; } return k; };
// 穴の輪を、いちばん近い見える点どうしの橋で外の輪につなぐ
function bridge(X, Y, O, Hs) {
  const cr = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]), cross = (a, b, R) => { for (let k = 0; k < R.length; k++) { const p = R[k], q = R[k + 1 === R.length ? 0 : k + 1];
    if (p === a || q === a || p === b || q === b) continue; if (cr(a, b, p) * cr(a, b, q) < 0 && cr(p, q, a) * cr(p, q, b) < 0) return true; } return false; };
  for (const H of Hs) { const L = []; for (let i = 0; i < O.length; i++) for (let j = 0; j < H.length; j++) { const d = (X[O[i]] - X[H[j]]) ** 2 + (Y[O[i]] - Y[H[j]]) ** 2;
    if (L.length < 40) { L.push([d, i, j]); if (L.length === 40) L.sort((a, b) => a[0] - b[0]); } else if (d < L[39][0]) { let k = 39; while (k && L[k - 1][0] > d) { L[k] = L[k - 1]; k--; } L[k] = [d, i, j];
    } } if (L.length < 40) L.sort((a, b) => a[0] - b[0]); let e = L[0]; for (const l of L) if (!cross(O[l[1]], H[l[2]], O) && !cross(O[l[1]], H[l[2]], H)) { e = l; break;
    } O = [...O.slice(0, e[1] + 1), ...H.slice(e[2]), ...H.slice(0, e[2] + 1), ...O.slice(e[1])]; } return O;
}
// 輪の集まり（正の面積 = 外、負 = 穴）を三角形にする。できた面積を返す
function fill(X, Y, loops, out) {
  const Os = [], Hs = []; let A = 0; for (const R of loops) { if (R.length < 3) continue; const a = area2(X, Y, R); if (a > 1e-7) Os.push([a, R, []]); else if (a < -1e-7) Hs.push(R); A += a;
    } if (!Os.length) return -1; Os.sort((a, b) => a[0] - b[0]);
  for (const H of Hs) { let o = null; for (const q of Os) if (holds(X, Y, q[1], X[H[0]], Y[H[0]])) { o = q; break; } (o || Os[Os.length - 1])[2].push(H);
    } for (const [, R, H] of Os) tess(X, Y, H.length ? bridge(X, Y, R, H) : R, out); return A;
}

// ── 割る。下の変数は、1 回の計算のあいだだけ使う（同時に 2 つは動かさない）
// job: { n, P(9n, m), N(9n), UV(6n, m), LM(6n), mt, ro, kd(種類), th(裏の無い面に付ける厚み), own(区画), nb(1 = 裏と側面を、残る形には描かない), ow:[{ s:[1/x, 1/y, 1/z], o:[x, y, z], uo, us }],
//        box, c, nrm, r, depth, size, seed, mode: 'breach'（c のまわり r を抜く） | 'all'（全部を塊にする）, fx:[種類ごとの割れ口の材質], fxb:[裏の面の材質], bar: 鉄筋の材質, zg: この高さより下は割らない, heave: 地面のめくれ, S（種を渡すとき）, cells（区切りを渡すとき）, merge（1 = 触れ合う部品を区切りごとに 1 つにまとめる）, shut（閉じた形だとわかっているときの厚み） }
let J, rnd, n, n0, P, N, UV, LM, mt, ro, kd, own, T, nt, src, vk, cq, QL, nq, S, sel, take, m, C, hE, hC, lmQ = 0, nf, ft, fi, fo, fk, fv, fe, tf, ah, an, AI, AC, AQ, AV, wf, pid, np, iv;
const sg = new Float64Array(64);
// 点が、抜けた塊の側にあるか（Worker からは関数を渡せないので、種の表を渡し、受けた側で作る）
export const taken = ({ s, k }) => (x, y, z) => { let b = 1e30, i = 0; for (let e = 0; e < s.length; e += 3) { const d = (s[e] - x) ** 2 + (s[e + 1] - y) ** 2 + (s[e + 2] - z) ** 2; if (d < b) { b = d; i = e / 3; } } return k[i] === 1; };
export function fracture(job) {
  J = job; rnd = rng(J.seed); const t0 = performance.now(), tm = [], tick = k => tm.push(k + ' ' + (performance.now() - t0).toFixed(1)); ({ n, P, N, UV, LM, mt, ro, kd, own } = J); n0 = n;
    hE = J.hE || min(.19, .10 + (J.r || 2) * .028); hC = J.hC || hE * 1.36;
  const R = { pieces: [], V: null, st: [], hit: new Uint8Array(n0), edge: [], inner: [], bars: [], area: 0, gone: 0, was: 0, rest: 0, tm }; if (!n) return R; const Q = thick(); tick('厚み'); sow(Q);
    if (m < 2) return R;
  C = J.cells ? convex(J.cells) : cells(S, J.box, sel); tick('塊 ' + m); carve(R); tick('切り分け ' + nf); inside(); tick('内外'); group(); const O = caps(); tick('割れ口 ' + O.n); if (J.check) check(O, R); emit(O, R);
    if (J.mode === 'breach') { R.near = { s: S, k: Uint8Array.from(sel) }; R.taken = taken(R.near); } tick('書き出し'); J = P = N = UV = LM = C = QL = null; return R;
}

// 1. 三角形の向き・範囲の中の部分・厚み。裏の無い面には、内側へずらした裏と、縁の側面を足して、閉じた立体にする
function norm(t) { const o = t * 9, a = P[o + 3] - P[o], b = P[o + 4] - P[o + 1], d = P[o + 5] - P[o + 2], e = P[o + 6] - P[o], f = P[o + 7] - P[o + 1], g = P[o + 8] - P[o + 2], x = b * g - d * f, y = d * e - a * g,
  z = a * f - b * e, l = sqrt(x * x + y * y + z * z); if (l > 0) { nt[t * 3] = x / l; nt[t * 3 + 1] = y / l; nt[t * 3 + 2] = z / l; } }
function thick() {
  const box = J.box, th = J.th; nt = new Float64Array(n * 3); for (let t = 0; t < n; t++) norm(t); const Q = { W: new G(Float64Array, 1024), t: new G(Int32Array, 1024), v: new G(Float64Array, 9216), w: 0 },
    ctr = new Float64Array(n * 3), inn = new Float64Array(n), bx = cells([(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2], box);
  split(P, 0, n, bx, (t, _, k, V) => {
    let x = 0, y = 0, z = 0; for (let q = 0; q < k; q++) { x += V[q * 5]; y += V[q * 5 + 1]; z += V[q * 5 + 2]; } ctr[t * 3] = x / k; ctr[t * 3 + 1] = y / k; ctr[t * 3 + 2] = z / k;
    for (let q = 1; q + 1 < k; q++) {
      const b = q * 5, d = b + 5, ux = V[b] - V[0], uy = V[b + 1] - V[1], uz = V[b + 2] - V[2], vx = V[d] - V[0], vy = V[d + 1] - V[1], vz = V[d + 2] - V[2], a = uy * vz - uz * vy, e = uz * vx - ux * vz,
        f = ux * vy - uy * vx, A = .5 * sqrt(a * a + e * e + f * f); if (A < 1e-7) continue;
      inn[t] += A; Q.w += A; Q.W.add(Q.w); Q.t.add(t); const w = Q.v.more(9), o = Q.v.n; w[o] = V[0]; w[o + 1] = V[1]; w[o + 2] = V[2]; w[o + 3] = ux; w[o + 4] = uy; w[o + 5] = uz; w[o + 6] = vx; w[o + 7] = vy;
        w[o + 8] = vz; Q.v.n += 9;
    }
  });
  // つながった形ごとに、縁が閉じているかを見る。閉じた形は立体（1）。そうでない形は、内側へ短い光線を出し、同じ形の向かい合う面があれば立体、無ければ 1 枚の面（0）
  const [w, nw] = weld(P, n), nb = mates(w, nw, n), so = new Uint8Array(n), gr = J.shut ? null : new Near(P, n, box), uf = new Int32Array(nw), rt = i => { while (uf[i] !== i) i = uf[i] = uf[uf[i]]; return i; };
    T = new Float64Array(n); for (let i = 0; i < nw; i++) uf[i] = i; for (let t = 0; t < n; t++) { const a = rt(w[t * 3]); uf[rt(w[t * 3 + 1])] = a; uf[rt(w[t * 3 + 2])] = a; }
  const op = new Int32Array(nw), cc = new Int32Array(n); for (let t = 0; t < n; t++) { const c = cc[t] = rt(w[t * 3]); for (let e = 0; e < 3; e++) if (nb[t * 3 + e] < 0) { const a = t * 9 + e * 3,
    b = t * 9 + (e + 1) % 3 * 3; let u = 1; for (let k = 0; k < 3; k++) { const v = (P[a + k] + P[b + k]) / 2; if (v < box[k] || v > box[k + 3]) u = 0; } op[c] += u; } }
  // くぼんだ多角形を扇に分けた所には、裏返しで重なる三角形が混じる。1 枚の面に厚みを付けるときは、それを除く（iv = 1）
  iv = new Uint8Array(n); for (let t = 0; t < n; t++) for (let e = 0; e < 3; e++) {
    const q = nb[t * 3 + e]; if (q < 0 || nt[t * 3] * nt[q * 3] + nt[t * 3 + 1] * nt[q * 3 + 1] + nt[t * 3 + 2] * nt[q * 3 + 2] > -.97) continue;
      const a = w[t * 3 + e], b = w[t * 3 + (e + 1) % 3], k = [0, 1, 2].find(k => w[q * 3 + k] !== a && w[q * 3 + k] !== b); if (k === undefined) continue;
    const o = t * 9, A = o + e * 3, B = o + (e + 1) % 3 * 3, D = o + (e + 2) % 3 * 3, H = q * 9 + k * 3, ex = P[B] - P[A], ey = P[B + 1] - P[A + 1], ez = P[B + 2] - P[A + 2], l = ex * ex + ey * ey + ez * ez || 1,
      off = X => { const x = P[X] - P[A], y = P[X + 1] - P[A + 1], z = P[X + 2] - P[A + 2], c = (x * ex + y * ey + z * ez) / l; return [x - ex * c, y - ey * c, z - ez * c];
      }, u = off(D), v = off(H), du = hypot(...u), dv = hypot(...v);
    if (du < dv && u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 0) iv[t] = 1;
  }
  // 縁が範囲の外にしか無い形は、中へ 4 m までの光線が反対側の面へ抜けるかを、面積の多数決で見る。抜けた先が別の形なら、同じ立体の表と裏なので 1 つにまとめる。抜けなければ、裏の無い 1 枚の面
  const vo = new Float64Array(nw * 2), jn = []; if (J.shut) { so.fill(1); T.fill(J.shut); } else for (let t = 0; t < n; t++) {
    const shut = !op[cc[t]]; if (!inn[t]) { T[t] = th[t]; so[t] = shut ? 1 : 0; continue; } const x = nt[t * 3], y = nt[t * 3 + 1], z = nt[t * 3 + 2], K = inn[t] > .7 ? 3 : 1, o = t * 9;
      let s = 0, d = 1e9, gap = 1e9;
    for (let k = 0; k < K; k++) {
      const f = k ? .55 : 0, a = ctr[t * 3], b = ctr[t * 3 + 1], c = ctr[t * 3 + 2], h = gr.ray(a + (P[o + k * 3] - a) * f - x * .002, b + (P[o + k * 3 + 1] - b) * f - y * .002,
        c + (P[o + k * 3 + 2] - c) * f - z * .002, -x, -y, -z, shut ? 4 : 1.3); if (h < 0) continue;
      const back = nt[h * 3] * x + nt[h * 3 + 1] * y + nt[h * 3 + 2] * z < -.4; if (back && (cc[h] === cc[t] || (shut && !op[cc[h]]))) { d = min(d, gr.t + .002); if (cc[h] !== cc[t]) jn.push(cc[t], cc[h]);
        if (!k) { s = K; break; } s++; } else gap = min(gap, gr.t * (back ? .5 : .85));
    }
    if (shut) { vo[cc[t] * 2 + (s * 2 >= K ? 0 : 1)] += inn[t]; so[t] = 1; T[t] = d < 1e8 ? min(d, 1.3) : -max(.012, min(th[t], gap)); } else if (s * 2 >= K && d > .009) { so[t] = 1; T[t] = min(d, 1.3);
      } else T[t] = max(.012, min(th[t], gap));
  }
  for (let t = 0; t < n; t++) if (!J.shut && !op[cc[t]]) { const c = cc[t] * 2; if (vo[c + 1] > vo[c]) { so[t] = 0; T[t] = min(abs(T[t]), th[t]); } else if (T[t] < 0) T[t] = min(1.3, max(th[t], .3)); }
  for (let t = 0; t < n; t++) if (iv[t]) { if (so[t]) iv[t] = 0; else so[t] = 4; }
  // 1 枚の面の厚みは、その平らな所の幅（面積 ÷ さしわたし）の 0.4 倍まで（細い枠や縁に、幅より厚い裏が付かないように）
  const fl = new Int32Array(n), fr = i => { while (fl[i] !== i) i = fl[i] = fl[fl[i]]; return i; }, fa = new Float64Array(n), fb = new Float64Array(n * 6);
    for (let t = 0; t < n; t++) { fl[t] = t; for (let k = 0; k < 6; k++) fb[t * 6 + k] = k < 3 ? 1e9 : -1e9; }
  for (let t = 0; t < n; t++) if (!so[t]) for (let e = 0; e < 3; e++) { const q = nb[t * 3 + e]; if (q > t && !so[q] &&
    nt[t * 3] * nt[q * 3] + nt[t * 3 + 1] * nt[q * 3 + 1] + nt[t * 3 + 2] * nt[q * 3 + 2] > .985) fl[fr(t)] = fr(q); }
  for (let t = 0; t < n; t++) if (!so[t]) { const r = fr(t), o = t * 9; fa[r] += area3(P, o, o + 3, o + 6); for (let k = 0; k < 9; k++) { const v = P[o + k], b = r * 6 + k % 3; if (v < fb[b]) fb[b] = v;
    if (v > fb[b + 3]) fb[b + 3] = v; } }
  for (let t = 0; t < n; t++) if (!so[t]) { const r = fr(t), b = r * 6; T[t] = max(.006, min(T[t], .4 * fa[r] / (hypot(fb[b + 3] - fb[b], fb[b + 4] - fb[b + 1], fb[b + 5] - fb[b + 2]) + 1e-6))); }
  for (let t = 0; t < n; t++) if (!so[t]) for (let e = 0; e < 3; e++) { const q = nb[t * 3 + e]; if (q >= 0 && so[q] === 1 &&
    abs(nt[t * 3] * nt[q * 3] + nt[t * 3 + 1] * nt[q * 3 + 1] + nt[t * 3 + 2] * nt[q * 3 + 2]) < .8) { so[t] = 2; T[t] = T[q]; break; } }
  const sh = t => !so[t] && inn[t] > 0; let ns = 0, ne = 0; for (let t = 0; t < n; t++) if (sh(t)) { ns++; for (let e = 0; e < 3; e++) { const q = nb[t * 3 + e]; if (q < 0 || !sh(q)) ne++; } }
  const nn = n + ns + ne * 2, up = new Int32Array(nw * 2), fd = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; src = new Int32Array(nn); vk = new Uint8Array(nn); cq = new Int32Array(nn);
    for (let t = 0; t < n; t++) src[t] = t;
  for (let i = 0; i < up.length; i++) up[i] = i; for (let t = 0; t < n; t++) { const k = so[t] ? 0 : nw, a = fd(w[t * 3] + k); up[fd(w[t * 3 + 1] + k)] = a; up[fd(w[t * 3 + 2] + k)] = a;
    } for (let i = 0; i < jn.length; i += 2) if (vo[jn[i] * 2 + 1] <= vo[jn[i] * 2] && vo[jn[i + 1] * 2 + 1] <= vo[jn[i + 1] * 2]) up[fd(jn[i])] = fd(jn[i + 1]); if (ns) shell(w, nw, nb, sh, nn);
  const qi = new Map(); QL = []; for (let t = 0; t < n; t++) { const s = src[t], a = fd(w[s * 3] + (so[s] ? 0 : nw)); let q = qi.get(a); if (q === undefined) { qi.set(a, q = QL.length); QL.push([]); } cq[t] = q;
    QL[q].push(t); } nq = QL.length; return Q;      // つながった形ごとの番号
}
function shell(w, nw, nb, sh, nn) {
  const gw = (A, F, k) => { const B = new F(nn * k); B.set(A.subarray(0, n * k)); return B; }; P = gw(P, Float64Array, 9); N = gw(N, Float32Array, 9); UV = gw(UV, Float32Array, 6); LM = gw(LM, Float32Array, 6);
    mt = gw(mt, Uint16Array, 1); ro = gw(ro, Uint8Array, 1); kd = gw(kd, Uint8Array, 1); own = gw(own, Int32Array, 1); T = gw(T, Float64Array, 1); nt = gw(nt, Float64Array, 3);
  // 点ごとに、まわりの面の向きの平均。角では、どの面からも厚みが同じになるように、ずらす量を延ばす
  const vn = new Float64Array(nw * 3), vt = new Float64Array(nw).fill(1e9), vc = new Float64Array(nw).fill(1);
  for (let t = 0; t < n0; t++) if (sh(t)) for (let e = 0; e < 3; e++) { const v = w[t * 3 + e], a = t * 9 + e * 3, b = t * 9 + (e + 1) % 3 * 3, d = t * 9 + (e + 2) % 3 * 3, ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2],
    g = Math.acos(max(-1, min(1, (ux * vx + uy * vy + uz * vz) / (sqrt(ux * ux + uy * uy + uz * uz) * sqrt(vx * vx + vy * vy + vz * vz) + 1e-12)))); for (let k = 0; k < 3; k++) vn[v * 3 + k] += nt[t * 3 + k] * g;
    vt[v] = min(vt[v], T[t]); }
  for (let v = 0; v < nw; v++) { const l = hypot(vn[v * 3], vn[v * 3 + 1], vn[v * 3 + 2]) || 1; vn[v * 3] /= l; vn[v * 3 + 1] /= l; vn[v * 3 + 2] /= l; }
  for (let t = 0; t < n0; t++) if (sh(t)) for (let e = 0; e < 3; e++) { const v = w[t * 3 + e]; vc[v] = min(vc[v], max(.4, vn[v * 3] * nt[t * 3] + vn[v * 3 + 1] * nt[t * 3 + 1] + vn[v * 3 + 2] * nt[t * 3 + 2])); }
  const add = (t, mat, k, a) => { P.set(a, n * 9); norm(n); for (let e = 0; e < 9; e++) N[n * 9 + e] = nt[n * 3 + e % 3]; mt[n] = mat; ro[n] = ro[t]; kd[n] = kd[t]; own[n] = own[t]; T[n] = T[t]; src[n] = t;
    vk[n] = k; return n++; };
  const inner = (t, e) => { const v = w[t * 3 + e], s = vt[v] / vc[v], a = t * 9 + e * 3; return [P[a] - vn[v * 3] * s, P[a + 1] - vn[v * 3 + 1] * s, P[a + 2] - vn[v * 3 + 2] * s];
    }, at = (t, e) => [P[t * 9 + e * 3], P[t * 9 + e * 3 + 1], P[t * 9 + e * 3 + 2]];
  for (let t = 0; t < n0; t++) if (sh(t)) {
    const I = [inner(t, 0), inner(t, 1), inner(t, 2)], k = add(t, J.fxb[kd[t]], 1, [...I[0], ...I[2], ...I[1]]); for (let e = 0; e < 3; e++) { const s = e ? 3 - e : 0;
      for (let q = 0; q < 2; q++) { UV[k * 6 + e * 2 + q] = UV[t * 6 + s * 2 + q]; LM[k * 6 + e * 2 + q] = LM[t * 6 + s * 2 + q]; } }
    for (let e = 0; e < 3; e++) {
      const q = nb[t * 3 + e]; if (q >= 0 && sh(q)) continue; const f = (e + 1) % 3, a = at(t, e), b = at(t, f), l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = T[t];
      for (const [g, uv, L] of [[[...a, ...I[e], ...I[f]], [0, 0, 0, h, l, h], [e, e, f]], [[...a, ...I[f], ...b], [0, 0, l, h, l, 0], [e, f, f]]]) { const k = add(t, J.fx[kd[t]], 2, g); UV.set(uv, k * 6);
        for (let i = 0; i < 3; i++) { LM[k * 6 + i * 2] = LM[t * 6 + L[i] * 2]; LM[k * 6 + i * 2 + 1] = LM[t * 6 + L[i] * 2 + 1]; } }
    }
  }
}

// 2. 種。面の上に、当たった所の近くほど細かくまき、厚みの中ほどへ押し込む（厚みの向きには分けすぎない）。抜く塊を選ぶ
function sow(Q) {
  const all = J.mode === 'all', c = J.c || [0, 0, 0], d_ = J.nrm || [0, 0, 1], r = J.r || 1, size = J.size, dep = J.depth ?? 1e9, Rg = J.Rg || 1e9, mx = J.max || 170, W = Q.W.a, w9 = Q.v.a, s = []; let bad = 0;
    sel = [];
  if (J.cells) for (const d of J.cells) s.push((d.lo[0] + d.hi[0]) / 2, (d.lo[1] + d.hi[1]) / 2, (d.lo[2] + d.hi[2]) / 2); else if (J.S) s.push(...J.S);
    else for (let q = 0; q < mx * 14 && s.length < mx * 3 && bad < mx * 1.6 && Q.w; q++) {
    const wv = rnd() * Q.w; let a = 0, b = Q.W.n - 1; while (a < b) { const e = (a + b) >> 1; if (W[e] < wv) a = e + 1; else b = e; } const t = Q.t.a[a], o = a * 9; let u = rnd(), v = rnd();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
    let x = w9[o] + w9[o + 3] * u + w9[o + 6] * v, y = w9[o + 1] + w9[o + 4] * u + w9[o + 7] * v, z = w9[o + 2] + w9[o + 5] * u + w9[o + 8] * v; const d = all ? 0 : hypot(x - c[0], y - c[1], z - c[2]);
      if (d > Rg) continue;
    const g = all ? size * (.62 + .9 * rnd()) : size * (.30 + 1.9 * Math.pow(min(1.3, d / r), 1.15)) * (.60 + .9 * rnd()), h = T[t] * (T[t] > g * 1.7 ? .5 * rnd() : .32 + .36 * rnd()); x -= nt[t * 3] * h;
      y -= nt[t * 3 + 1] * h; z -= nt[t * 3 + 2] * h;
    let ok = true; for (let e = 0; e < s.length; e += 3) { const i = s[e] - x, j = s[e + 1] - y, k = s[e + 2] - z; if (i * i + j * j + k * k < g * g) { ok = false; break; } } if (ok) { s.push(x, y, z); bad = 0;
      } else bad++;
  }
  S = Float64Array.from(s); m = S.length / 3; for (let i = 0; i < m; i++) { const x = S[i * 3] - c[0], y = S[i * 3 + 1] - c[1], z = S[i * 3 + 2] - c[2], q = hypot(x, y, z) * (.86 + .3 * rnd()),
    h = x * d_[0] + y * d_[1] + z * d_[2]; sel.push(all ? 1 : h < -dep || S[i * 3 + 2] < J.zg ? 0 : q < r ? 1 : J.heave && q < r * 1.32 && rnd() < .7 && abs(h) < .6 ? 2 : 0); }
}

// 3. 切り分け。小さな部品（塊より小さい物）は割らずに、中心のある塊へそのまま入れる。範囲の中におさまる物（窓枠など）は、抜いた残りが宙に浮かないように、まるごと落とす
const S2 = (i, q) => i >= 0 && (sel[i] > 0 || take[q] > 0);
function atom(i, q) { let a = AI[i * nq + q]; if (a < 0) { a = AI[i * nq + q] = AC.length; AC.push(i); AQ.push(q); AV.push(0); } return a; }
function carve(R) {
  const FT = new G(Int32Array, 4096), FI = new G(Int32Array, 4096), FO = new G(Int32Array, 4096), FK = new G(Int32Array, 4096), FV = new G(Float64Array, 65536), FE = new G(Int32Array, 16384),
    skip = new Uint8Array(n), V9 = new Float64Array(15), E9 = new Int32Array([-11, -12, -13]), all = J.mode === 'all', b = J.box; take = new Uint8Array(nq);
  const keep = (t, i, k, V, E) => { if (iv[t]) { if (iv[t] === 1) { const a = area3(P, t * 9, t * 9 + 3, t * 9 + 6); iv[t] = 2; R.hit[t] = 1; R.area += a; R.gone += a; } return; } FT.add(t); FI.add(i); FK.add(k);
    FO.add(FE.n); const a = FV.more(k * 5), b = FE.more(k), o = FV.n, p = FE.n; for (let q = 0; q < k * 5; q++) a[o + q] = V[q]; for (let q = 0; q < k; q++) b[p + q] = E[q]; FV.n += k * 5; FE.n += k; }, may = [];
  for (let q = 0; q < nq; q++) {
    const L = QL[q]; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (const t of L) for (let o = t * 9; o < t * 9 + 9; o += 3) { x0 = min(x0, P[o]); x1 = max(x1, P[o]); y0 = min(y0, P[o + 1]);
      y1 = max(y1, P[o + 1]); z0 = min(z0, P[o + 2]); z1 = max(z1, P[o + 2]); }
    if (hypot(x1 - x0, y1 - y0, z1 - z0) > J.size * 1.3) { if (!all && x0 > b[0] && y0 > b[1] && z0 > b[2] && x1 < b[3] && y1 < b[4] && z1 < b[5]) may.push(q); continue; }
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2, z = (z0 + z1) / 2; let e = 0, bd = 1e30; for (let i = 0; i < m; i++) { const d = (S[i * 3] - x) ** 2 + (S[i * 3 + 1] - y) ** 2 + (S[i * 3 + 2] - z) ** 2;
      if (d < bd) { bd = d; e = i; } }
    for (const t of L) { skip[t] = 1; if (!sel[e]) continue; for (let k = 0; k < 3; k++) { for (let q = 0; q < 3; q++) V9[k * 5 + q] = P[t * 9 + k * 3 + q]; V9[k * 5 + 3] = k === 1 ? 1 : 0;
      V9[k * 5 + 4] = k === 2 ? 1 : 0; } keep(t, e, 3, V9, E9); }
  }
  split(P, 0, n, C.map((c, i) => sel[i] ? c : null), keep, skip); const poly = g => { const o = FO.a[g] * 5, k = FK.a[g], v = FV.a; let A = 0;
    for (let q = 1; q + 1 < k; q++) { const b = o + q * 5, d = b + 5, ux = v[b] - v[o], uy = v[b + 1] - v[o + 1], uz = v[b + 2] - v[o + 2], vx = v[d] - v[o], vy = v[d + 1] - v[o + 1], vz = v[d + 2] - v[o + 2],
    a = uy * vz - uz * vy, e = uz * vx - ux * vz, f = ux * vy - uy * vx; A += .5 * sqrt(a * a + e * e + f * f); } return A; };
  if (may.length) { if (!J.cells) cells(S, b, sel.map(v => !v)).forEach((c, i) => { if (c) C[i] = c; }); const A = new Float64Array(nq), rest = C.map((c, i) => sel[i] ? null : c);
    for (let g = 0; g < FT.n; g++) A[cq[FT.a[g]]] += poly(g); for (const q of may) { let W = 0; for (const t of QL[q]) W += area3(P, t * 9, t * 9 + 3, t * 9 + 6);
    if (A[q] > W * .3) { take[q] = 1; for (const t of QL[q]) split(P, t, t + 1, rest, keep); } } }
  nf = FT.n; ft = FT.a; fi = FI.a; fo = FO.a; fk = FK.a; fv = FV.a; fe = FE.a; tf = new Int32Array(n).fill(-1); an = new Int32Array(nf); AI = new Int32Array(m * nq).fill(-1); AC = []; AQ = []; AV = [];
    const tn = new Int32Array(nf), hd = [];
  for (let g = nf - 1; g >= 0; g--) { const t = ft[g], a = atom(fi[g], cq[t]), A = poly(g); tn[g] = tf[t]; tf[t] = g; an[g] = hd[a] ?? -1; hd[a] = g; AV[a] += A * T[t] * .5;
    if (!vk[t]) { if (A > 1e-7) R.hit[t] = 1; R.area += A; } } ah = hd; tf.nx = tn;
}

// 点が形 q の中にあるか（まわりの面が張る立体角の合計。縁が少し開いていても判定できる）
function solidAt(q, x, y, z) {
  const L = QL[q]; let s = 0; for (let i = 0; i < L.length; i++) { const o = L[i] * 9, ax = P[o] - x, ay = P[o + 1] - y, az = P[o + 2] - z, bx = P[o + 3] - x, by = P[o + 4] - y, bz = P[o + 5] - z, cx = P[o + 6] - x,
    cy = P[o + 7] - y, cz = P[o + 8] - z, a = sqrt(ax * ax + ay * ay + az * az), b = sqrt(bx * bx + by * by + bz * bz), c = sqrt(cx * cx + cy * cy + cz * cz);
    s += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx),
    a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b); } return s > 3.6;
}
// 4. 表面の切れ端が届いていない境の面が、立体の中か外か。切れ端が塊の稜線を横切る所から、稜線の両端の角の内外を決め、稜線に沿って広げる
function inside() {
  wf = []; const key = (a, b) => a < b ? a * 128 + b : b * 128 + a; for (let a = 0; a < AC.length; a++) {
    const i = AC[a], q = AQ[a], { F, nc } = C[i], st = new Uint8Array(nc), dd = new Float64Array(nc).fill(1e30), has = new Uint8Array(F.length), cut = new Set(), ix = new Map(), w = wf[a] = [];
      F.forEach((f, k) => ix.set(f.j, k));
    if (ah[a] === undefined) st.fill(1); else for (let g = ah[a]; g >= 0; g = an[g]) {
      const o = fo[g], k = fk[g], t = ft[g] * 3; for (let e = 0; e < k; e++) {
        const j = fe[o + e]; if (j <= -11) continue; const u = ix.get(j); if (u === undefined) continue; has[u] = 1; const e2 = e + 1 === k ? 0 : e + 1, j2 = fe[o + e2]; if (j2 <= -11 || j2 === j) continue;
          const f = F[u], h = f.e.indexOf(j2); if (h < 0) continue; cut.add(key(u, ix.get(j2)));
        const x = (o + e2) * 5; for (const y of [h, h + 1 === f.e.length ? 0 : h + 1]) { const c = f.v[y], dx = f.p[y * 3] - fv[x], dy = f.p[y * 3 + 1] - fv[x + 1], dz = f.p[y * 3 + 2] - fv[x + 2],
          d = dx * dx + dy * dy + dz * dz; if (d < dd[c]) { dd[c] = d; st[c] = nt[t] * dx + nt[t + 1] * dy + nt[t + 2] * dz < 0 ? 1 : 2; } }
      }
    }
    for (let go = true, g = 0; go && g < 40; g++) { go = false; for (let u = 0; u < F.length; u++) { const f = F[u], k = f.e.length;
      for (let h = 0; h < k; h++) { const c = f.v[h], d = f.v[h + 1 === k ? 0 : h + 1]; if (!st[c] === !st[d]) continue; const v = ix.get(f.e[h]); if (v !== undefined && cut.has(key(u, v))) continue;
      if (st[c]) st[d] = st[c]; else st[c] = st[d]; go = true; } } }
    for (let u = 0; u < F.length; u++) if (!has[u] && F[u].v.some(c => st[c] === 1)) { const f = F[u], k = f.e.length; let x = 0, y = 0, z = 0;
      for (let h = 0; h < k * 3; h += 3) { x += f.p[h]; y += f.p[h + 1]; z += f.p[h + 2]; } if (!solidAt(q, x / k, y / k, z / k)) continue; w.push(u); const j = f.j;
      if (j >= 0 && S2(j, q) && AI[j * nq + q] < 0) atom(j, q); }
  } na_ = AC.length;
}
let na_ = 0;

// 5. 選んだ塊の中で、同じ形どうしを気まぐれにまとめて、大きさと形をばらつかせる。ごく小さなかけらは、同じ塊の大きい形に付ける
function group() {
  const na = na_, nbA = Array.from({ length: na }, () => null), all = J.mode === 'all', c = J.c || [0, 0, 0], done = new Uint8Array(na), cm = J.clump ?? 1, big = new Int32Array(m).fill(-1), gp = new Int32Array(na),
    gf = i => { while (gp[i] !== i) i = gp[i] = gp[gp[i]]; return i; }, near = (a, j, q) => { if (j < 0 || !S2(j, q)) return; const b = AI[j * nq + q]; if (b < 0) return; const L = nbA[a] ||= [];
    if (!L.includes(b)) L.push(b); };
  for (let a = 0; a < na; a++) gp[a] = a; for (let g = 0; g < nf; g++) { const q = cq[ft[g]], a = AI[fi[g] * nq + q], o = fo[g]; for (let e = 0; e < fk[g]; e++) near(a, fe[o + e], q);
    } for (let a = 0; a < na; a++) for (const u of wf[a]) near(a, C[AC[a]].F[u].j, AQ[a]);
  if (J.merge) { const B = AC.map(() => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let g = 0; g < nf; g++) { const b = B[AI[fi[g] * nq + cq[ft[g]]]];
    for (let v = fo[g] * 5, e = v + fk[g] * 5; v < e; v += 5) for (let k = 0; k < 3; k++) { b[k] = min(b[k], fv[v + k]); b[k + 3] = max(b[k + 3], fv[v + k]); } } const by = Array.from({ length: m }, () => []);
    for (let a = 0; a < na; a++) by[AC[a]].push(a); for (const L of by) for (let x = 0; x < L.length; x++) for (let y = x + 1; y < L.length; y++) { const a = B[L[x]], b = B[L[y]];
    if (a[0] < b[3] + .06 && b[0] < a[3] + .06 && a[1] < b[4] + .06 && b[1] < a[4] + .06 && a[2] < b[5] + .06 && b[2] < a[5] + .06) gp[gf(L[y])] = gf(L[x]); } }
  else for (let k = 0; k < na; k++) {
    const a = floor(rnd() * na); if (done[a] || !nbA[a]) continue; const i = AC[a] * 3, d = all ? 1 : hypot(S[i] - c[0], S[i + 1] - c[1], S[i + 2] - c[2]) / J.r, u = rnd();
      let g = (u < .50 ? 1 : u < .74 ? 2 : u < .90 ? 3 : 5) * cm; if (d < .3) g = min(g, 2); done[a] = 1;
    const F = [a]; for (; g > 1; g--) { let b = -1, bs = F.length > 1 ? 2 : 1; for (const f of F) for (const e of nbA[f] || []) { if (done[e] || sel[AC[e]] !== sel[AC[a]]) continue; let v = rnd() * .9;
      for (const h of nbA[e] || []) if (F.includes(h)) v++; if (v >= bs) { bs = v; b = e; } } if (b < 0) break; done[b] = 1; gp[gf(b)] = gf(a); F.push(b); }
  }
  for (let a = 0; a < na; a++) { const i = AC[a]; if (big[i] < 0 || AV[a] > AV[big[i]]) big[i] = a; } for (let a = 0; a < na; a++) { const b = big[AC[a]]; if (b !== a && AV[a] < (J.vmin ?? 6e-4)) gp[gf(a)] = gf(b);
    }
  const id = new Map(); np = 0; pid = new Int32Array(na); for (let a = 0; a < na; a++) { const g = gf(a); let k = id.get(g); if (k === undefined) id.set(g, k = np++); pid[a] = k; }
}
// 塊 i（抜く側）と j の間が割れているか（形 q について）
function broke(i, j, q) { if (!S2(j, q)) return true; const a = AI[i * nq + q], b = AI[j * nq + q]; return b < 0 || pid[a] !== pid[b]; }

// 割れ目の線のゆらぎ。A→B の途中の点を、面 (nx, ny, nz) の中でずらす。両側の塊で同じ値になるように、位置だけで決める。途中の点を sg に (t, x, y, z) で入れ、数を返す
function seg(ax, ay, az, bx, by, bz, nx, ny, nz, amp) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = sqrt(dx * dx + dy * dy + dz * dz), k = min(12, ceil(l / hE)); if (k < 2) return 0; const A = min(amp, l * .13);
  for (let i = 1; i < k; i++) {
    const t = i / k, x = ax + dx * t, y = ay + dy * t, z = az + dz * t, e = min(1, t * (1 - t) * 5.5) * A; noise3(x * 2.6, y * 2.6, z * 2.6, 0, 31, 71); let u = n3[0] * 2.2, v = n3[1] * 2.2, w = n3[2] * 2.2;
      noise3(x * 8.7, y * 8.7, z * 8.7, 9, 47, 83); u = (u + n3[0] * 1.7) * e; v = (v + n3[1] * 1.7) * e; w = (w + n3[2] * 1.7) * e;
    const d = u * nx + v * ny + w * nz, o = i * 4 - 4; sg[o] = t; sg[o + 1] = x + u - d * nx; sg[o + 2] = y + v - d * ny; sg[o + 3] = z + w - d * nz;
  } return k - 1;
}
function lmu(t, o) { const b1 = fv[o + 3], b2 = fv[o + 4], b0 = 1 - b1 - b2, k = t * 6; lmQ = LM[k + 1] * b0 + LM[k + 3] * b1 + LM[k + 5] * b2; return LM[k] * b0 + LM[k + 2] * b1 + LM[k + 4] * b2; }

// 6. 割れ口。塊の境の面（凸な多角形 f.p）ごとに、立体の切り口の多角形を作る
//    辺を鎖につなぎ、鎖の端から次の鎖の始まりまでは、境の面の縁に沿って（左回りに）閉じる
let kf = 1, sl_ = 0, sx_ = 0, sy_ = 0, sz_ = 0, F_, Fk, ux, uy, uz, vx, vy, vz, O_, knd; let NK = 0, NC = 4096, nd = new Float64Array(NC * 8), X = new Float64Array(NC), Y = new Float64Array(NC),
  KY = new Uint8Array(NC);      // 点: 平面の上の位置 3、光の地図 2、ずらした位置 3。KY = 1 なら角（0 は割れ目の線の途中に足した点）
function node(x, y, z, lu, lv, a, b, d) {
  if (NK === NC) { const G_ = (A, k) => { const B = new A.constructor(NC * 2 * k); B.set(A); return B; }; nd = G_(nd, 8); X = G_(X, 1); Y = G_(Y, 1); KY = G_(KY, 1); NC *= 2; } const o = NK * 8; nd[o] = x;
    nd[o + 1] = y; nd[o + 2] = z; nd[o + 3] = lu; nd[o + 4] = lv; nd[o + 5] = a; nd[o + 6] = b; nd[o + 7] = d; KY[NK] = kf; X[NK] = x * ux + y * uy + z * uz; Y[NK] = x * vx + y * vy + z * vz; return NK++;
}
const d2 = (a, b) => (fv[a] - fv[b]) ** 2 + (fv[a + 1] - fv[b + 1]) ** 2 + (fv[a + 2] - fv[b + 2]) ** 2;
function caps() {
  const O = O_ = { n: 0, i: [], j: [], q: [], f: [], n0: [], nn: [], t0: [], tn: [], ar: [], cs: [], N: new G(Float64Array, 65536), I: new G(Int32Array, 32768), wn: [], mid: [], th: [], kd: [] };
  for (let a = 0; a < na_; a++) {
    const i = AC[a], q = AQ[a], F = C[i].F, Ls = new Map(), mine = j => (j < 0 || !S2(j, q) || i < j || AI[j * nq + q] < 0) && broke(i, j, q);
      if (ah[a] !== undefined) for (let g = ah[a]; g >= 0; g = an[g]) { const o = fo[g]; for (let e = 0; e < fk[g]; e++) { const j = fe[o + e]; if (j <= -11 || !mine(j)) continue; let L = Ls.get(j);
      if (!L) Ls.set(j, L = []); L.push(g, e); } }
    for (const [j, L] of Ls) { const f = F.find(f => f.j === j); if (f) { plane(f); face1(i, j, q, L); } } for (const u of wf[a]) { const f = F[u]; if (mine(f.j)) { plane(f); face1(i, f.j, q, null); } }
  } return O;
}
function plane(f) { F_ = f; Fk = f.e.length; const x = f.a, y = f.b, z = f.c; let a = abs(z) < .85 ? -y : 1, b = abs(z) < .85 ? x : 0, d = a * x + b * y, c = -d * z; a -= d * x; b -= d * y;
  const l = sqrt(a * a + b * b + c * c); ux = a / l; uy = b / l; uz = c / l; vx = y * uz - z * uy; vy = z * ux - x * uz; vz = x * uy - y * ux; }
function whole() { const R = []; for (let a = 0; a < Fk; a++) side(R, null, null, a, a + 1); return R; }
function face1(i, j, q, L) {
  NK = 0; sl_ = 0; const loops = []; let wn = null, wl = 0, wT = 0, wm = null, wu = -1, wv = -1, bc = 1e30, bt = -1, bA = 0, bB = 0; const cc = J.c; knd = kd[QL[q][0]];
  if (!L) loops.push(whole()); else {
    const E = []; for (let u = 0; u < L.length; u += 2) {
      const g = L[u], a = L[u + 1], K = fk[g], b = a + 1 === K ? 0 : a + 1, o = fo[g], t = ft[g], A = (o + a) * 5, B = (o + b) * 5, l = d2(A, B); if (l < 1e-12) continue;
        if (l > wl) { wl = l; wn = [nt[t * 3], nt[t * 3 + 1], nt[t * 3 + 2]]; wT = T[t]; wm = [(fv[A] + fv[B]) / 2, (fv[A + 1] + fv[B + 1]) / 2, (fv[A + 2] + fv[B + 2]) / 2]; knd = kd[t];
        } const dc = cc ? (fv[A] + fv[B] - cc[0] * 2) ** 2 + (fv[A + 1] + fv[B + 1] - cc[1] * 2) ** 2 + (fv[A + 2] + fv[B + 2] - cc[2] * 2) ** 2 : -l; if (dc < bc && !J.hl) { bc = dc; bt = t; bA = A; bB = B; }
      E.push({ t, A: B, B: A, k0: fe[o + b], k1: fe[o + (a ? a - 1 : K - 1)], u: 0 });      // 塊の側から見て、切り口の輪郭は面の輪郭と逆向き。k0・k1 = 端が、境の面のどの辺の上にあるか
    }
    const open = [], on = k => k > -11, run = e => { const R = [e]; e.u = 1; for (; ;) { const l = R[R.length - 1]; if (on(l.k1)) return R; let b = null, bd = 1e-6;
      for (const h of E) if (!h.u && !on(h.k0)) { const d = d2(l.B, h.A); if (d < bd) { bd = d; b = h; } } if (!b) return R; b.u = 1; R.push(b); } };
    for (const e of E) if (!e.u && on(e.k0)) open.push(run(e));
    for (const e of E) if (!e.u) { let s = e; for (let g = 0; g < 200; g++) { let b = null; for (const h of E) if (!h.u && h !== s && !on(h.k1) && d2(h.B, s.A) < 1e-6) { b = h; break; } if (!b || b === e) break;
      s = b; } const R = run(s); if (R.length > 2 && d2(R[0].A, R[R.length - 1].B) < 1e-6) { const I = []; chain(I, R, true); loops.push(I); } else open.push(R); }
    // 宙で切れている端（もとの形で面が抜けている所）どうしを、近ければまっすぐつなぐ
    for (let s = 0, g = 0; s < open.length && g < 60; s++, g++) { const R = open[s], l = R[R.length - 1]; if (on(l.k1)) continue; let b = -1, bd = 4.8;
      for (let h = 0; h < open.length; h++) { const a = open[h][0]; if (on(a.k0) || (h === s && R.length < 2)) continue; const d = d2(l.B, a.A); if (d < bd) { bd = d; b = h; } } if (b < 0) continue;
      if (b === s) { const I = []; chain(I, R, true); loops.push(I); open.splice(s, 1); } else { R.push(...open[b]); open.splice(b, 1); } s = -1; }
    if (open.length) {
      const H = open.map(R => ({ R, s: along(R[0].A, R[0].k0), e: along(R[R.length - 1].B, R[R.length - 1].k1), u: 0 }));
      for (const h of H) { if (h.u) continue; const I = []; let g = h; for (let c = 0; c < 60; c++) { g.u = 1; chain(I, g.R, false); let b = h, bd = 1e30;
        for (const q of H) { if (q.u && q !== h) continue; let d = q.s - g.e; if (d < -1e-9) d += Fk; if (d < bd) { bd = d; b = q; } } side(I, g.R[g.R.length - 1], b.R[0], g.e, g.e + bd); if (b === h) break; g = b;
        } loops.push(I); }
    }
  }
  let Tr = [], A = 0; if (L) { let lim = .02, s = 0; for (let u = 0; u < L.length; u += 2) { const o = fo[L[u]], K = fk[L[u]], a = L[u + 1];
    lim += sqrt(d2((o + a) * 5, (o + (a + 1 === K ? 0 : a + 1)) * 5)) * T[ft[L[u]]] * 1.6; } for (const R of loops) s += area2(X, Y, R);
    if (abs(s) > lim || (sl_ > max(.01, wT * wT * 1.7) && !solidAt(q, sx_, sy_, sz_))) { loops.length = NK = 0; strips(L, loops); if (!loops.length) return; } }
  A = fill(X, Y, loops, Tr); if (A < 0) { let s = 0; for (const R of loops) s += area2(X, Y, R); if (!(s < -1e-6)) return; const R = whole(); if (area2(X, Y, R) + s < 1e-5) return; loops.push(R); Tr = [];
    A = fill(X, Y, loops, Tr); } if (!Tr.length) return;
  const cs = S2(j, q) ? null : coarse(loops);      // 残る側の割れ口だけ
  // 内側の長い辺を割って、面の向きにでこぼこを付ける
  const bd = new Set(), am = AMP[knd], M = new Map(), mx = F_.a, my = F_.b, mz = F_.c; for (const R of loops) for (let a = 0; a < R.length; a++) { const s = R[a], e = R[a + 1 === R.length ? 0 : a + 1];
    bd.add(s < e ? s * 65536 + e : e * 65536 + s); }
  const mid = (a, b) => {
    const d = (X[a] - X[b]) ** 2 + (Y[a] - Y[b]) ** 2; if (d < hC * hC) return -1; const key = a < b ? a * 65536 + b : b * 65536 + a; if (bd.has(key)) return -1; let v = M.get(key); if (v !== undefined) return v;
      const f = a * 8, g = b * 8, x = (nd[f] + nd[g]) / 2, y = (nd[f + 1] + nd[g + 1]) / 2, z = (nd[f + 2] + nd[g + 2]) / 2;
    const s = ((noise(x * 4.1 + 5, y * 4.1, z * 4.1) - .5) * 2.4 + (noise(x * 13, y * 13 + 3, z * 13) - .5) * 1.6) * am * min(1, sqrt(d) / .2);
      v = node(x, y, z, (nd[f + 3] + nd[g + 3]) / 2, (nd[f + 4] + nd[g + 4]) / 2, (nd[f + 5] + nd[g + 5]) / 2 + mx * s, (nd[f + 6] + nd[g + 6]) / 2 + my * s, (nd[f + 7] + nd[g + 7]) / 2 + mz * s); M.set(key, v);
      return v;
  };
  for (let lv = 0; lv < 2; lv++) {
    const U = []; M.clear(); for (let q = 0; q < Tr.length; q += 3) {
      let a = Tr[q], b = Tr[q + 1], d = Tr[q + 2], x = mid(a, b), y = mid(b, d), z = mid(d, a); const c = (x >= 0 ? 1 : 0) + (y >= 0 ? 1 : 0) + (z >= 0 ? 1 : 0);
        if (!c) { U.push(a, b, d); continue; } if (c === 3) { U.push(a, x, z, x, b, y, z, y, d, x, y, z); continue; }
      while (x < 0 || (c === 2 && y < 0)) { const s = a, u = x; a = b; b = d; d = s; x = y; y = z; z = u; } if (c === 1) U.push(a, x, d, x, b, d); else U.push(x, b, y, a, x, y, a, y, d);
    } if (U.length === Tr.length) break; Tr = U;
  }
  const k = NK, NN = new Float64Array(k * 3); for (let a = 0; a < Tr.length; a += 3) { const u = Tr[a] * 8 + 5, v = Tr[a + 1] * 8 + 5, w = Tr[a + 2] * 8 + 5, ax = nd[v] - nd[u], ay = nd[v + 1] - nd[u + 1],
    az = nd[v + 2] - nd[u + 2], bx = nd[w] - nd[u], by = nd[w + 1] - nd[u + 1], bz = nd[w + 2] - nd[u + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    for (let s = 0; s < 3; s++) { const e = Tr[a + s] * 3; NN[e] += x; NN[e + 1] += y; NN[e + 2] += z; } }
  if (J.hl) { wu = J.hl[0]; wv = J.hl[1]; } else if (bt >= 0) { wu = lmu(bt, bA); wv = lmQ; wu = (wu + lmu(bt, bB)) / 2; wv = (wv + lmQ) / 2; } else { const t = QL[q][0]; wu = LM[t * 6]; wv = LM[t * 6 + 1]; }
  const O = O_, w = O.N.more(k * 10); let o = O.N.n; O.n0.push(o / 10); O.nn.push(k); for (let a = 0; a < k; a++) { const b = a * 8, x = NN[a * 3] + mx * 1e-9, y = NN[a * 3 + 1] + my * 1e-9,
    z = NN[a * 3 + 2] + mz * 1e-9, l = sqrt(x * x + y * y + z * z); w[o] = nd[b + 5]; w[o + 1] = nd[b + 6]; w[o + 2] = nd[b + 7]; w[o + 3] = x / l; w[o + 4] = y / l; w[o + 5] = z / l; w[o + 6] = X[a];
    w[o + 7] = Y[a]; w[o + 8] = wu; w[o + 9] = wv; o += 10; } O.N.n = o;
  const wi = O.I.more(Tr.length); for (let a = 0; a < Tr.length; a++) wi[O.I.n + a] = Tr[a]; O.t0.push(O.I.n); O.tn.push(Tr.length); O.I.n += Tr.length; O.i.push(i); O.j.push(j); O.q.push(q); O.f.push(F_);
    O.ar.push(A); O.wn.push(wn); O.th.push(wT); O.mid.push(wm); O.kd.push(knd); O.cs.push(cs); O.n++;
}
// 角だけを残し、さらに線から TOL より離れていない角も省いた粗い面（剛体の計算に渡す。9 数で三角形 1 枚）
const TOL = .13;
function coarse(loops) {
  const Tr = [], C = []; for (const R of loops) {
    const Q = R.filter(a => KY[a]); for (; Q.length > 3;) { let b = -1, bd = TOL * TOL; for (let i = 0; i < Q.length; i++) { const p = Q[(i + Q.length - 1) % Q.length], q = Q[i], r = Q[(i + 1) % Q.length],
      dx = X[r] - X[p], dy = Y[r] - Y[p], l = dx * dx + dy * dy, ex = X[q] - X[p], ey = Y[q] - Y[p], t = l ? max(0, min(1, (ex * dx + ey * dy) / l)) : 0, d = (ex - dx * t) ** 2 + (ey - dy * t) ** 2;
      if (d < bd) { bd = d; b = i; } } if (b < 0) break; Q.splice(b, 1); }
    if (Q.length > 2 && abs(area2(X, Y, Q)) > .004) C.push(Q);
  } if (!C.length) return new Float32Array(0); fill(X, Y, C, Tr); const F = new Float32Array(Tr.length * 3); for (let a = 0; a < Tr.length; a++) { F[a * 3] = nd[Tr[a] * 8]; F[a * 3 + 1] = nd[Tr[a] * 8 + 1];
    F[a * 3 + 2] = nd[Tr[a] * 8 + 2]; } return F;
}
// 輪郭が閉じない所: 輪郭の辺ごとに、厚みの分だけ内側へ帯を張る
function strips(L, loops) {
  const f = F_; for (let u = 0; u < L.length; u += 2) {
    const g = L[u], a = L[u + 1], K = fk[g], t = ft[g], A = (fo[g] + a) * 5, B = (fo[g] + (a + 1 === K ? 0 : a + 1)) * 5, x = nt[t * 3], y = nt[t * 3 + 1], z = nt[t * 3 + 2], c = x * f.a + y * f.b + z * f.c,
      s = -min(T[t], .5) / max(.3, 1 - c * c), dx = (x - c * f.a) * s, dy = (y - c * f.b) * s, dz = (z - c * f.c) * s; if (d2(A, B) < 1e-10) continue; const I = []; chain(I, [{ t, A: B, B: A }], false);
    I.push(node(fv[A] + dx, fv[A + 1] + dy, fv[A + 2] + dz, 0, 0, fv[A] + dx, fv[A + 1] + dy, fv[A + 2] + dz), node(fv[B] + dx, fv[B + 1] + dy, fv[B + 2] + dz, 0, 0, fv[B] + dx, fv[B + 1] + dy, fv[B + 2] + dz));
      if (area2(X, Y, I) > 1e-7) loops.push(I);
  }
}
// 鎖の点を足す。辺の途中の点は、表の多角形と同じずらし方をする
function chain(I, R, shut) {
  for (let s = 0; s < R.length; s++) {
    const e = R[s], a = e.A, b = e.B, t = e.t; I.push(node(fv[a], fv[a + 1], fv[a + 2], 0, 0, fv[a], fv[a + 1], fv[a + 2]));
      const c = seg(fv[a], fv[a + 1], fv[a + 2], fv[b], fv[b + 1], fv[b + 2], nt[t * 3], nt[t * 3 + 1], nt[t * 3 + 2], AMP[kd[t]]);
    kf = 0; for (let q = 0; q < c; q++) { const u = sg[q * 4]; I.push(node(fv[a] + (fv[b] - fv[a]) * u, fv[a + 1] + (fv[b + 1] - fv[a + 1]) * u, fv[a + 2] + (fv[b + 2] - fv[a + 2]) * u, 0, 0, sg[q * 4 + 1],
      sg[q * 4 + 2], sg[q * 4 + 3])); } kf = 1;
    const nxt = s + 1 < R.length ? R[s + 1] : shut ? R[0] : null; if (!nxt || d2(nxt.A, b) > 1e-6) I.push(node(fv[b], fv[b + 1], fv[b + 2], 0, 0, fv[b], fv[b + 1], fv[b + 2]));
  }
}
// 境の面の縁の上の位置（辺の番号 + 0〜1）
function along(o, l) {
  const p = F_.p, x = fv[o], y = fv[o + 1], z = fv[o + 2], a = l > -11 ? F_.e.indexOf(l) : -1; let bd = 1e30, bt = 0, ba = 0;
    for (let q = 0; q < Fk; q++) { if (a >= 0 && q !== a) continue; const s = q * 3, r = (q + 1) % Fk * 3, dx = p[r] - p[s], dy = p[r + 1] - p[s + 1], dz = p[r + 2] - p[s + 2],
    t = max(0, min(1, ((x - p[s]) * dx + (y - p[s + 1]) * dy + (z - p[s + 2]) * dz) / (dx * dx + dy * dy + dz * dz || 1))), d = (p[s] + dx * t - x) ** 2 + (p[s + 1] + dy * t - y) ** 2 + (p[s + 2] + dz * t - z) ** 2;
    if (d < bd) { bd = d; bt = t; ba = q; } } return ba + min(bt, .999999);
}
// 境の面の縁に沿う点を足す（s0 から s1 まで。整数の所が角）。3 つの塊の境の線なので、どの面からも同じずらし方をする
function side(I, e0, e1, s0, s1) {
  const p = F_.p, at = s => { const a = floor(s) % Fk, t = s - floor(s), u = a * 3, v = (a + 1) % Fk * 3; return [p[u] + (p[v] - p[u]) * t, p[u + 1] + (p[v + 1] - p[u + 1]) * t,
    p[u + 2] + (p[v + 2] - p[u + 2]) * t]; }, pt = [e0 ? [fv[e0.B], fv[e0.B + 1], fv[e0.B + 2]] : at(s0)]; for (let s = floor(s0) + 1; s < s1 - 1e-9; s++) pt.push(at(s));
    pt.push(e1 ? [fv[e1.A], fv[e1.A + 1], fv[e1.A + 2]] : at(s1));
  for (let s = 0; s + 1 < pt.length; s++) {
    const a = pt[s], b = pt[s + 1], dl = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; if (dl > sl_) { sl_ = dl; sx_ = (a[0] + b[0]) / 2; sy_ = (a[1] + b[1]) / 2; sz_ = (a[2] + b[2]) / 2;
      } if (s > 0 || !e0) I.push(node(a[0], a[1], a[2], 0, 0, a[0], a[1], a[2])); const c = seg(a[0], a[1], a[2], b[0], b[1], b[2], 0, 0, 0, AMP[knd]);
    kf = 0; for (let q = 0; q < c; q++) { const u = sg[q * 4]; I.push(node(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, 0, 0, sg[q * 4 + 1], sg[q * 4 + 2], sg[q * 4 + 3])); } kf = 1;
  }
}

// 検査: 割れ口の三角形のうち、もとの立体の外へ出ている分の面積（R.out = [{ i, j, q, A 外の面積, all 面の面積, p, whole }]）
function check(O, R) {
  R.out = []; const A = O.N.a; for (let c = 0; c < O.n; c++) { let w = 0, a = 0, px = 0, py = 0, pz = 0; for (let e = 0; e < O.tn[c]; e += 3) { const v = [0, 1, 2].map(k => (O.n0[c] + O.I.a[O.t0[c] + e + k]) * 10),
    s = area3(A, ...v), x = (A[v[0]] + A[v[1]] + A[v[2]]) / 3, y = (A[v[0] + 1] + A[v[1] + 1] + A[v[2] + 1]) / 3, z = (A[v[0] + 2] + A[v[1] + 2] + A[v[2] + 2]) / 3; a += s;
    if (s > 1e-5 && !solidAt(O.q[c], x, y, z)) { w += s; px += x * s; py += y * s; pz += z * s; } } if (w > .002) R.out.push({ i: O.i[c], j: O.j[c], q: O.q[c], A: w, all: a, p: [px / w, py / w, pz / w],
    whole: !O.wn[c], T: O.th[c], n: QL[O.q[c]].length, name: J.names?.[own[QL[O.q[c]][0]]], S: S2(O.j[c], O.q[c]) }); }
}
// 7. 書き出し
const Z = new Float64Array(8), B_ = new Float64Array(12), UNIT = { s: [1, 1, 1], o: [0, 0, 0], uo: [0, 0], us: 1 };      // Z = 点の値: 法線 3、目地 2、光の地図 2
function attr(t, b1, b2) { const b0 = 1 - b1 - b2, a = t * 9, k = t * 6; Z[0] = N[a] * b0 + N[a + 3] * b1 + N[a + 6] * b2; Z[1] = N[a + 1] * b0 + N[a + 4] * b1 + N[a + 7] * b2;
  Z[2] = N[a + 2] * b0 + N[a + 5] * b1 + N[a + 8] * b2; Z[3] = UV[k] * b0 + UV[k + 2] * b1 + UV[k + 4] * b2; Z[4] = UV[k + 1] * b0 + UV[k + 3] * b1 + UV[k + 5] * b2;
  Z[5] = LM[k] * b0 + LM[k + 2] * b1 + LM[k + 4] * b2; Z[6] = LM[k + 1] * b0 + LM[k + 3] * b1 + LM[k + 5] * b2; if (vk[t] && J.hl) { Z[5] = J.hl[0]; Z[6] = J.hl[1]; } }
function put(V, w, t, x, y, z, b1, b2) { attr(t, b1, b2); return V.vert((x - w.o[0]) * w.s[0], (y - w.o[1]) * w.s[1], (z - w.o[2]) * w.s[2], Z[0], Z[1], Z[2], mt[t], ro[t], (Z[3] - w.uo[0]) / w.us,
  (Z[4] - w.uo[1]) / w.us, Z[5], Z[6]); }
// 三角形の平面の中の座標から重心座標を出すための係数
function basis(t) { const o = t * 9, e1x = P[o + 3] - P[o], e1y = P[o + 4] - P[o + 1], e1z = P[o + 5] - P[o + 2], e2x = P[o + 6] - P[o], e2y = P[o + 7] - P[o + 1], e2z = P[o + 8] - P[o + 2],
  a = e1x * e1x + e1y * e1y + e1z * e1z, b = e1x * e2x + e1y * e2y + e1z * e2z, c = e2x * e2x + e2y * e2y + e2z * e2z, d = a * c - b * b || 1e-30; B_[0] = (e1x * c - e2x * b) / d; B_[1] = (e1y * c - e2y * b) / d;
  B_[2] = (e1z * c - e2z * b) / d; B_[3] = (e2x * a - e1x * b) / d; B_[4] = (e2y * a - e1y * b) / d; B_[5] = (e2z * a - e1z * b) / d; B_[6] = P[o]; B_[7] = P[o + 1]; B_[8] = P[o + 2]; }
const b1of = (x, y, z) => (x - B_[6]) * B_[0] + (y - B_[7]) * B_[1] + (z - B_[8]) * B_[2], b2of = (x, y, z) => (x - B_[6]) * B_[3] + (y - B_[7]) * B_[4] + (z - B_[8]) * B_[5];
// 切り分けた多角形 1 つ。割れた辺には、ゆらぎの点をはさむ
function frag(V, w, g) {
  const t = ft[g], k = fk[g], o = fo[g], i = fi[g], q = cq[t], K = []; let more = false, cx = 0, cy = 0, cz = 0, c1 = 0, c2 = 0; V.room(k * 14 + 2, k * 42 + 6); basis(t);
  for (let a = 0; a < k; a++) {
    const A = (o + a) * 5, B = (o + (a + 1 === k ? 0 : a + 1)) * 5, j = fe[o + a]; K.push(put(V, w, t, fv[A], fv[A + 1], fv[A + 2], fv[A + 3], fv[A + 4])); cx += fv[A]; cy += fv[A + 1]; cz += fv[A + 2];
      c1 += fv[A + 3]; c2 += fv[A + 4]; if (j <= -11 || !broke(i, j, q)) continue;
    const c = seg(fv[A], fv[A + 1], fv[A + 2], fv[B], fv[B + 1], fv[B + 2], nt[t * 3], nt[t * 3 + 1], nt[t * 3 + 2], AMP[kd[t]]); if (c) more = true;
      for (let s = 0; s < c; s++) { const x = sg[s * 4 + 1], y = sg[s * 4 + 2], z = sg[s * 4 + 3]; K.push(put(V, w, t, x, y, z, b1of(x, y, z), b2of(x, y, z))); }
  }
  if (!more) { for (let a = 1; a + 1 < k; a++) V.tri(K[0], K[a], K[a + 1]); return; } const v = put(V, w, t, cx / k, cy / k, cz / k, c1 / k, c2 / k);
    for (let a = 0; a < K.length; a++) V.tri(v, K[a], K[a + 1 === K.length ? 0 : a + 1]);
}
// 残る形: 三角形 t から、抜いた分を引いた形。もとの辺に余分な点を残さないので、隣の三角形との間に細いすき間ができない
function remain(V, w, t) {
  const o = t * 9, q = cq[t], E = [], cov = [[], [], []], x = nt[t * 3], y = nt[t * 3 + 1], z = nt[t * 3 + 2], pt = [[P[o], P[o + 1], P[o + 2], 0, 0], [P[o + 3], P[o + 4], P[o + 5], 1, 0],
    [P[o + 6], P[o + 7], P[o + 8], 0, 1]], at = (e, v) => e === 0 ? v[3] : e === 1 ? v[4] : 1 - v[3] - v[4];
  for (let g = tf[t]; g >= 0; g = tf.nx[g]) { const f = fo[g], k = fk[g]; for (let a = 0; a < k; a++) { const A = (f + a) * 5, B = (f + (a + 1 === k ? 0 : a + 1)) * 5, j = fe[f + a];
    if (j > -11 && S2(j, q)) continue; const p = [fv[A], fv[A + 1], fv[A + 2], fv[A + 3], fv[A + 4]], r = [fv[B], fv[B + 1], fv[B + 2], fv[B + 3], fv[B + 4]];
    if (j > -11) { if (d2(A, B) > 1e-14) E.push({ A: r, B: p, j, u: 0 }); } else cov[-11 - j].push([at(-11 - j, p), at(-11 - j, r), p, r]); } }
  for (let e = 0; e < 3; e++) { const a = pt[e], b = pt[(e + 1) % 3], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = cov[e].sort((p, r) => p[0] - r[0]); let s = 0, p = a;
    for (const [s0, s1, p0, p1] of L) { if ((s0 - s) * l > 2e-5) E.push({ A: p, B: p0, j: -11 - e, u: 0 }); if (s1 > s) { s = s1; p = p1; } } if ((1 - s) * l > 2e-5) E.push({ A: p, B: b, j: -11 - e, u: 0 }); }
  if (!E.length) return; const dd = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, loops = []; ux = P[o + 3] - P[o]; uy = P[o + 4] - P[o + 1]; uz = P[o + 5] - P[o + 2];
    const l = sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l; vx = y * uz - z * uy; vy = z * ux - x * uz; vz = x * uy - y * ux; basis(t); NK = 0;
  for (const e0 of E) {
    if (e0.u) continue; const R = [e0]; e0.u = 1; for (; ;) { const l = R[R.length - 1]; if (R.length > 1 && dd(l.B, e0.A) < 1e-9) break; let b = null, bd = 1e-5;
      for (const h of E) if (!h.u) { const d = dd(l.B, h.A); if (d < bd) { bd = d; b = h; } } if (!b) break; b.u = 1; R.push(b); } if (R.length < 2) continue; const I = [];
    for (const e of R) { const A = e.A, B = e.B; I.push(node(A[0], A[1], A[2], A[3], A[4], 0, 0, 0)); if (e.j <= -11) continue; const c = seg(A[0], A[1], A[2], B[0], B[1], B[2], x, y, z, AMP[kd[t]]); kf = 0;
      for (let q = 0; q < c; q++) { const a = sg[q * 4 + 1], b = sg[q * 4 + 2], d = sg[q * 4 + 3]; I.push(node(a, b, d, b1of(a, b, d), b2of(a, b, d), 0, 0, 0)); } kf = 1; } loops.push(I);
  } const Tr = []; fill(X, Y, loops, Tr); if (!Tr.length) return; V.room(NK, Tr.length); const v0 = V.nv, i0 = V.ni; for (let a = 0; a < NK; a++) put(V, w, t, nd[a * 8], nd[a * 8 + 1], nd[a * 8 + 2], nd[a * 8 + 3],
    nd[a * 8 + 4]); for (let a = 0; a < Tr.length; a += 3) V.tri(v0 + Tr[a], v0 + Tr[a + 1], v0 + Tr[a + 2]); { const F = coarse(loops); if (F.length < Tr.length * 3) (V.grp ||= []).push({ a: i0, b: V.ni, F }); }
}
// 割れ口の面 1 枚。s = 1 なら塊 i の側、-1 なら j の側から見た向き
function capOut(V, w, O, c, s) {
  const k = O.nn[c], a0 = O.n0[c] * 10, t0 = O.t0[c], tn = O.tn[c], W = O.N.a, I = O.I.a, mat = J.fx[O.kd[c]], role = ro[QL[O.q[c]][0]]; V.room(k, tn); const v0 = V.nv;
    for (let a = 0; a < k; a++) { const o = a0 + a * 10; V.vert((W[o] - w.o[0]) * w.s[0], (W[o + 1] - w.o[1]) * w.s[1], (W[o + 2] - w.o[2]) * w.s[2], W[o + 3] * s, W[o + 4] * s, W[o + 5] * s, mat, role,
    (W[o + 6] - w.uo[0]) / w.us, (W[o + 7] - w.uo[1]) / w.us, W[o + 8], W[o + 9]); }
  for (let a = 0; a < tn; a += 3) if (s > 0) V.tri(v0 + I[t0 + a], v0 + I[t0 + a + 1], v0 + I[t0 + a + 2]); else V.tri(v0 + I[t0 + a], v0 + I[t0 + a + 2], v0 + I[t0 + a + 1]);
}
// 点の並び a〜b の、26 の向きにいちばん出ている点（当たりの凸包に使う。多くても 26 点。点が多いときは間引いて見る）
const fq = new Float64Array(13), fl = new Float64Array(13), fh = new Float64Array(13), il = new Int32Array(13), ih = new Int32Array(13);
function far26(P, a, b) {
  fl.fill(1e30); fh.fill(-1e30); const st = b - a > 240 ? 3 : b - a > 90 ? 2 : 1; for (let i = a; i < b; i += st) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; fq[0] = x; fq[1] = y; fq[2] = z; fq[3] = x + y; fq[4] = x - y; fq[5] = x + z; fq[6] = x - z; fq[7] = y + z; fq[8] = y - z; fq[9] = x + y + z;
      fq[10] = x + y - z; fq[11] = x - y + z; fq[12] = y + z - x;
    for (let e = 0; e < 13; e++) { const d = fq[e]; if (d > fh[e]) { fh[e] = d; ih[e] = i; } if (d < fl[e]) { fl[e] = d; il[e] = i; } }
  } return [...new Set([...ih, ...il])];
}
let VT = new Int32Array(65536);      // 塊の頂点 → もとの三角形（外の面の点だけ）
function emit(O, R) {
  const na = na_, V = R.V = new Out(16384, 49152), ch = new Int32Array(na).fill(-1), cn = new Int32Array(O.n * 2), outs = new Map(), stOf = o => { let v = outs.get(o); if (!v) outs.set(o, v = new Out(4096, 12288));
    return v; }, pa = Array.from({ length: np }, () => []), pc = Array.from({ length: np }, () => ({ links: new Map() })),
    link = (p, q, a) => { if (p >= 0 && q >= 0 && p !== q) pc[p].links.set(q, (pc[p].links.get(q) || 0) + a); };
  for (let a = 0; a < na; a++) pa[pid[a]].push(a); const who = (i, q) => S2(i, q) ? AI[i * nq + q] : -1, rim = [];      // rim = 残る側の割れ口（番号と向き）
  for (let c = O.n - 1; c >= 0; c--) { const a = who(O.i[c], O.q[c]), b = who(O.j[c], O.q[c]), p = a < 0 ? -1 : pid[a], q = b < 0 ? -1 : pid[b];
    if (a >= 0) { cn[c * 2] = ch[a]; ch[a] = c * 2; } if (b >= 0) { cn[c * 2 + 1] = ch[b]; ch[b] = c * 2 + 1; } else if (!S2(O.j[c], O.q[c])) { rim.push(c);
    if (p >= 0) { const L = pc[p].out ||= [], f = O.f[c], e = L.find(e => e[0] * f.a + e[1] * f.b + e[2] * f.c > .85); if (e) e[3] += O.ar[c]; else L.push([f.a, f.b, f.c, O.ar[c]]);
    } } if (p >= 0 && q >= 0 && p !== q && O.ar[c] > .01 && R.inner.length < 240) { const o = O.n0[c] * 10, A = O.N.a, f = O.f[c]; let x = 0, y = 0, z = 0, k = O.nn[c];
    for (let e = 0; e < k; e++) { x += A[o + e * 10]; y += A[o + e * 10 + 1]; z += A[o + e * 10 + 2]; } R.inner.push({ p: [x / k, y / k, z / k], n: [f.a, f.b, f.c], mat: KINDS[O.kd[c]], area: O.ar[c] });
    } link(p, q, O.ar[c]); link(q, p, O.ar[c]); }
  const og = J.c || [J.box[0], J.box[1], J.box[2]], ka = new Float64Array(8);
  for (let p = 0; p < np; p++) {
    const v0 = V.nv, i0 = V.ni, hull = [], cl = []; ka.fill(0); let fa = 0, ow = -1; pa[p].sort((a, b) => AV[b] - AV[a]);
    for (const a of pa[p]) {
      const v1 = V.nv; if (ah[a] !== undefined) for (let g = ah[a]; g >= 0; g = an[g]) { const i1 = V.ni, t = ft[g]; const v3 = V.nv; frag(V, UNIT, g);
        if (V.nv > VT.length) { const a = new Int32Array(V.cv); a.set(VT); VT = a; } VT.fill(t, v3, V.nv); let A = 0; for (let e = i1; e < V.ni; e += 3) A += triA(V, e); ka[kd[t]] += A; if (!vk[t]) fa += A;
        if (ow < 0) ow = own[t]; }
      for (let c = ch[a]; c >= 0; c = cn[c]) { capOut(V, UNIT, O, c >> 1, c & 1 ? -1 : 1); ka[O.kd[c >> 1]] += O.ar[c >> 1] * .3; cl.push(c); if (ow < 0) ow = own[QL[O.q[c >> 1]][0]];
        } if (V.nv > v1 && hull.length < 6) hull.push(far26(V.P, v1, V.nv));
    } if (V.nv === v0) { pc[p].no = 1; continue; }
    const W = V.P, i2 = V.ni, v2 = V.nv, nv = v2 - v0; let vol = 0, x = 0, y = 0, z = 0, mx = 0, my = 0, mz = 0;
    for (let e = i0; e < i2; e += 3) { const a = V.I[e] * 3, b = V.I[e + 1] * 3, d = V.I[e + 2] * 3, ax = W[a] - og[0], ay = W[a + 1] - og[1], az = W[a + 2] - og[2], bx = W[b] - og[0], by = W[b + 1] - og[1],
      bz = W[b + 2] - og[2], cx = W[d] - og[0], cy = W[d + 1] - og[1], cz = W[d + 2] - og[2], q = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6; vol += q;
      x += (ax + bx + cx) * q; y += (ay + by + cy) * q; z += (az + bz + cz) * q; }
    for (let a = v0; a < v2; a++) { mx += W[a * 3]; my += W[a * 3 + 1]; mz += W[a * 3 + 2]; } mx /= nv; my /= nv; mz /= nv;
      const rad = c => { let r = 0; for (let a = v0; a < v2; a++) r = max(r, (W[a * 3] - c[0]) ** 2 + (W[a * 3 + 1] - c[1]) ** 2 + (W[a * 3 + 2] - c[2]) ** 2); return sqrt(r); }; let cc = [mx, my, mz], r = 0;
      for (let e = 0; e < 3; e++) { let a0 = 1e9, a1 = -1e9; for (let a = v0 * 3 + e; a < v2 * 3; a += 3) { if (W[a] < a0) a0 = W[a]; if (W[a] > a1) a1 = W[a]; } r += (a1 - a0) ** 2; } r = sqrt(r) / 2;
    if (vol > 1e-6) { const g = [og[0] + x / (4 * vol), og[1] + y / (4 * vol), og[2] + z / (4 * vol)]; if (hypot(g[0] - mx, g[1] - my, g[2] - mz) < r * .8) cc = g; } else vol = 0; r = rad(cc); let k = 0;
      for (let a = 1; a < 8; a++) if (ka[a] > ka[k]) k = a;
    if (k === 6 && fa < .03 && vol > 1e-5) { clod(V, v0, v2, i0, i2, cc, Math.cbrt(vol * .2387)); r = rad(cc); } else if (r > .26 && J.mode === 'breach' && k !== 4 && k !== 5) chip(V, v0, v2, i0, i2, cc, r,
      k === 6 ? 1.7 : 1);
    const rel = L => { const a = new Float32Array(L.length * 3); L.forEach((v, i) => { a[i * 3] = V.P[v * 3] - cc[0]; a[i * 3 + 1] = V.P[v * 3 + 1] - cc[1]; a[i * 3 + 2] = V.P[v * 3 + 2] - cc[2]; }); return a;
      }, hh = hull.map(rel), rd = []; if (J.bar) for (const c of cl) rods(O, c >> 1, c & 1 ? -1 : 1, (a, d, u, w) => { if (u < .40) { const v = V.nv, i = V.ni; rod(V, UNIT, a, d, .05 + u * .55, u, w, .9);
      rd.push([v, V.nv - v, i, V.ni - i]); } });
    Object.assign(pc[p], { c: cc, vol, r, kind: k, own: ow, area: fa, v0, nv: V.nv - v0, i0, ni: V.ni - i0, ns: i2 - i0, rods: rd, hulls: hh, pts: hh.length === 1 ? hh[0] : rel(far26(W, v0, v2)),
      ring: sel[AC[pa[p][0]]] === 2 }); R.gone += fa;
  }
  for (const c of rim) { const o = own[QL[O.q[c]][0]], f = O.f[c], a0 = O.n0[c] * 10, k = O.nn[c], v = stOf(o), i0 = v.ni; capOut(v, J.ow[o], O, c, -1);
    if (O.cs[c]) (v.grp ||= []).push({ a: i0, b: v.ni, F: O.cs[c], up: -f.c }); let x = 0, y = 0, z = 0; for (let a = 0; a < k; a++) { x += O.N.a[a0 + a * 10]; y += O.N.a[a0 + a * 10 + 1];
    z += O.N.a[a0 + a * 10 + 2]; } R.edge.push({ p: [x / k, y / k, z / k], n: [-f.a, -f.b, -f.c], mat: KINDS[O.kd[c]], area: O.ar[c] }); }
  for (let t = 0; t < n; t++) { const s = src[t]; if (!R.hit[s] || iv[t] || (vk[t] && J.nb && J.nb[s])) continue; const o = own[t], v = stOf(o), i0 = v.ni; remain(v, J.ow[o], t);
    if (!vk[t]) for (let e = i0; e < v.ni; e += 3) R.rest += triW(v, e, J.ow[o]); } for (let t = 0; t < n0; t++) if (R.hit[t]) R.was += area3(P, t * 9, t * 9 + 3, t * 9 + 6);
  for (const v of outs.values()) v.ns = v.ni; let nr = 0; if (J.bar) for (const c of rim) { const o = own[QL[O.q[c]][0]], v = stOf(o);
    rods(O, c, -1, (a, d, u, w) => { if (u > .72 || nr > 200) return; nr++; const i0 = v.ni; rod(v, J.ow[o], a, d, .10 + u * u * 1.5, u, w, abs(w[2]) < .6 ? .8 : .35);
    R.bars.push({ own: o, i0, ni: v.ni - i0, p: a }); }); }      // 穴のふちの鉄筋（当たり判定には入れない）
  for (const [o, v] of outs) R.st.push({ own: o, V: v, ns: v.ns, grp: v.grp || [] }); R.pieces = pc.map(q => ({ ...q, links: [...q.links].map(([id, area]) => ({ id, area })) }));
}
// 塊の頂点 a〜b のうち、同じ位置（2.5 mm 以内）の物に同じ番号を付ける → 番号の数
const HK = new Float64Array(16384), HV = new Int32Array(16384), HG = new Int32Array(16384); let hg = 0, WI = new Int32Array(8192);
function same(P, a, b, c) {
  hg++; if (b - a > WI.length) WI = new Int32Array(b - a + 4096); let n = 0; const big = b - a > 9000; for (let i = a; i < b; i++) {
    if (big) { WI[i - a] = n++; continue; } const o = i * 3, k = ((round((P[o] - c[0]) * 400) + 2048) * 4096 + round((P[o + 1] - c[1]) * 400) + 2048) * 4096 + round((P[o + 2] - c[2]) * 400) + 2048;
      let h = ((k % 16381) + 16381) % 16381; while (HG[h] === hg && HK[h] !== k) h = (h + 1) & 16383; if (HG[h] !== hg) { HG[h] = hg; HK[h] = k; HV[h] = n++; } WI[i - a] = HV[h];
  } return n;
}
// 地面の下から出る土だけの塊は、角ばった形をやめて、丸みのあるでこぼこの土くれにする（はじめは地面の下にあって見えないので、形が変わってもよい）。m = 同じ体積の球の半径
function clod(V, a, b, i0, i1, c, m) {
  const { P, N, I } = V, s = c[0] * 3.1 + c[1] * 5.7, K = new Float64Array(same(P, a, b, c) * 3), id = WI; for (let i = a; i < b; i++) {
    const o = i * 3, x = P[o] - c[0], y = P[o + 1] - c[1], z = P[o + 2] - c[2], l = hypot(x, y, z) || 1, u = x / l, v = y / l, w = z / l,
      k = 1 + (noise(u * 1.7 + s, v * 1.7, w * 1.7) - .5) * .8 + (noise(u * 4.3, v * 4.3 + s, w * 4.3) - .5) * .42 + (noise(u * 10, v * 10, w * 10 + s) - .5) * .2, f = (l * .45 + m * .52) * k / l;
      P[o] = c[0] + x * f; P[o + 1] = c[1] + y * f; P[o + 2] = c[2] + z * f;
  }
  for (let e = i0; e < i1; e += 3) { const p = I[e] * 3, q = I[e + 1] * 3, r = I[e + 2] * 3, x1 = P[q] - P[p], y1 = P[q + 1] - P[p + 1], z1 = P[q + 2] - P[p + 2], x2 = P[r] - P[p], y2 = P[r + 1] - P[p + 1],
    z2 = P[r + 2] - P[p + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; for (let k = 0; k < 3; k++) { const j = id[I[e + k] - a] * 3; K[j] += x; K[j + 1] += y; K[j + 2] += z; } }
  for (let i = a; i < b; i++) { const j = id[i - a] * 3, l = 127 / (hypot(K[j], K[j + 1], K[j + 2]) || 1), o = i * 4; N[o] = K[j] * l; N[o + 1] = K[j + 1] * l; N[o + 2] = K[j + 2] * l; }
}
// 塊の角と稜を、ところどころ中心のほうへ欠く（角のきれいな箱に見えないように）。割れ口どうしの角は大きく、外の面のふちは面にそって少しだけ
function chip(V, a, b, i0, i1, c, r, g) {
  const { P, N, M: B, I } = V, f0 = J.fx[0], m = same(P, a, b, c), id = WI, K = new Int32Array(m), W = new Int32Array(m).fill(-1);
    for (let i = a; i < b; i++) { const j = id[i - a]; if (B[i * 2] >= f0) K[j]++; else { K[j] += 16; W[j] = i; } }
  const S = new Float64Array(m); for (let j = 0; j < m; j++) { const k = K[j] & 15, f = K[j] > 15; if (k + (f ? 1 : 0) < 2) continue; const u = hs(j * 7 + 1, round(c[0] * 53), round(c[1] * 37 + c[2] * 91));
    S[j] = g * (k + (f ? 1 : 0) > 2 ? (u < .8 ? min(.11, r * .17) * (.2 + u) : 0) : f ? min(.022, r * .05) * u * u : u < .6 ? min(.05, r * .09) * u * 1.6 : 0); }
  for (let i = a; i < b; i++) { const j = id[i - a], s = S[j]; if (!s) continue; const o = i * 3; let x = c[0] - P[o], y = c[1] - P[o + 1], z = c[2] - P[o + 2];
    if (W[j] >= 0) { const q = W[j] * 4, d = (x * N[q] + y * N[q + 1] + z * N[q + 2]) / 16129 * .8; x -= N[q] * d; y -= N[q + 1] * d; z -= N[q + 2] * d; } const l = min(s / (hypot(x, y, z) || 1), .4); P[o] += x * l;
    P[o + 1] += y * l; P[o + 2] += z * l; if (B[i * 2] < f0) { const t = VT[i]; basis(t); attr(t, b1of(P[o], P[o + 1], P[o + 2]), b2of(P[o], P[o + 1], P[o + 2])); V.V[i * 2] = Z[3]; V.V[i * 2 + 1] = Z[4];
    V.L[i * 2] = max(0, min(1, Z[5])) * 65535; V.L[i * 2 + 1] = max(0, min(1, Z[6])) * 65535; } }
  const G = new Float64Array((b - a) * 3); for (let e = i0; e < i1; e += 3) { if (B[I[e] * 2] < f0) continue; const p = I[e] * 3, q = I[e + 1] * 3, t = I[e + 2] * 3, x1 = P[q] - P[p], y1 = P[q + 1] - P[p + 1],
    z1 = P[q + 2] - P[p + 2], x2 = P[t] - P[p], y2 = P[t + 1] - P[p + 1], z2 = P[t + 2] - P[p + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2;
    for (let k = 0; k < 3; k++) { const j = (I[e + k] - a) * 3; G[j] += x; G[j + 1] += y; G[j + 2] += z; } }
  for (let i = a; i < b; i++) if (B[i * 2] >= f0) { const j = (i - a) * 3, l = 127 / (hypot(G[j], G[j + 1], G[j + 2]) || 1), o = i * 4;
    if (l < 127e6) { N[o] = G[j] * l; N[o + 1] = G[j + 1] * l; N[o + 2] = G[j + 2] * l; } }
}
const area3 = (A, a, b, d) => { const x1 = A[b] - A[a], y1 = A[b + 1] - A[a + 1], z1 = A[b + 2] - A[a + 2], x2 = A[d] - A[a], y2 = A[d + 1] - A[a + 1], z2 = A[d + 2] - A[a + 2], x = y1 * z2 - z1 * y2,
  y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; return .5 * sqrt(x * x + y * y + z * z); }, triA = (V, e) => area3(V.P, V.I[e] * 3, V.I[e + 1] * 3, V.I[e + 2] * 3), tq = new Float64Array(9),
  triW = (V, e, w) => { for (let k = 0; k < 3; k++) { const a = V.I[e + k] * 3; for (let q = 0; q < 3; q++) tq[k * 3 + q] = V.P[a + q] / w.s[q]; } return area3(tq, 0, 3, 6); };
// 割れ口 c を、壁の厚みの中を通る鉄筋の格子（.2 m。厚い壁は表と裏の 2 段）と交わらせる。f(出る位置, 向き, 0〜1 の乱数)
function rods(O, c, s, f) {
  const w = O.wn[c], th = O.th[c], F = O.f[c], M = O.mid[c]; if (!w || O.kd[c] !== 0 || th < .09 || th > 1.4) return; let dx = F.b * w[2] - F.c * w[1], dy = F.c * w[0] - F.a * w[2], dz = F.a * w[1] - F.b * w[0];
    const l = hypot(dx, dy, dz); if (l < .35) return; dx /= l; dy /= l; dz /= l;
  let s0 = 1e9, s1 = -1e9; const A = O.N.a, a0 = O.n0[c] * 10; for (let a = 0; a < O.nn[c]; a++) { const o = a0 + a * 10, d = (A[o] - M[0]) * dx + (A[o + 1] - M[1]) * dy + (A[o + 2] - M[2]) * dz; if (d < s0) s0 = d;
    if (d > s1) s1 = d; }
  const h = hypot(w[0], w[1]), a = h > .5 ? [w[1] / h, -w[0] / h, 0] : [1, 0, 0], b = [w[1] * a[2] - w[2] * a[1], w[2] * a[0] - w[0] * a[2], w[0] * a[1] - w[1] * a[0]];
  for (const dp of th > .3 ? [.06, th - .06] : [th * .5]) for (const [e, g] of [[a, b], [b, a]]) {
    const en = (e[0] * F.a + e[1] * F.b + e[2] * F.c) * s, gd = g[0] * dx + g[1] * dy + g[2] * dz; if (abs(en) < .35 || abs(gd) < .2) continue;
      const p = [M[0] - w[0] * dp, M[1] - w[1] * dp, M[2] - w[2] * dp], g0 = p[0] * g[0] + p[1] * g[1] + p[2] * g[2] + .07, lo = min(g0 + gd * s0, g0 + gd * s1), hi = max(g0 + gd * s0, g0 + gd * s1),
      k = Math.sign(en);
    for (let q = ceil((lo + .012) / .2); q * .2 < hi - .012; q++) { const t = (q * .2 - g0) / gd, x = [p[0] + dx * t, p[1] + dy * t, p[2] + dz * t];
      f(x, [e[0] * k, e[1] * k, e[2] * k], hs(round(x[0] * 97), round(x[1] * 97), round(x[2] * 97) + (s > 0 ? 7 : 0)), w); }
  }
}
// 曲がった棒 1 本。根元は割れ口に少し埋め、先へ行くほど曲がって垂れる。面の外（向き f）へは k の分だけ曲がりにくくする（割れた瞬間に、壁の表から突き出ないように）
function rod(V, w, p, d, L, u, f, k) {
  const r = .008, K = L < .14 ? 2 : L < .4 ? 4 : 6, h = L / K, q = [p[0] - d[0] * .03, p[1] - d[1] * .03, p[2] - d[2] * .03], e = [...d], t = noise(p[0] * 7.7, p[1] * 7.7, p[2] * 7.7) * 6.283, b0 = cos(t + u * 9),
    b1 = sin(t + u * 9), b2 = sin(t * 2.3) * .7 - .35, bn = (b0 * f[0] + b1 * f[1] + b2 * f[2]) * k, bx = b0 - f[0] * bn, by = b1 - f[1] * bn, bz = b2 - f[2] * bn,
    m = (.15 + 1.25 * hs(round(p[0] * 31), round(p[1] * 31), round(p[2] * 31)) ** 2) * min(1, .35 + L * 1.6), mat = J.bar; V.room((K + 1) * 4, K * 24 + 6); let v0 = -1, ln = 0;
  for (let k = 0; k <= K; k++) {
    let ax = abs(e[2]) < .8 ? -e[1] : 1, ay = abs(e[2]) < .8 ? e[0] : 0, az = 0; const c = ax * e[0] + ay * e[1]; ax -= c * e[0]; ay -= c * e[1]; az -= c * e[2]; const l = hypot(ax, ay, az) || 1; ax /= l; ay /= l;
      az /= l; const cx = e[1] * az - e[2] * ay, cy = e[2] * ax - e[0] * az, cz = e[0] * ay - e[1] * ax, v1 = V.nv;
    for (let a = 0; a < 4; a++) { const C = a === 0 ? 1 : a === 2 ? -1 : 0, S = a === 1 ? 1 : a === 3 ? -1 : 0, nx = ax * C + cx * S, ny = ay * C + cy * S, nz = az * C + cz * S;
      V.vert((q[0] + nx * r - w.o[0]) * w.s[0], (q[1] + ny * r - w.o[1]) * w.s[1], (q[2] + nz * r - w.o[2]) * w.s[2], nx, ny, nz, mat, 0, (a * .02 - w.uo[0]) / w.us, (ln - w.uo[1]) / w.us, 0, 0); }
    if (v0 >= 0) for (let a = 0; a < 4; a++) { const b = (a + 1) & 3; V.tri(v0 + a, v0 + b, v1 + b); V.tri(v0 + a, v1 + b, v1 + a); } v0 = v1;
      if (k === K) { V.tri(v1, v1 + 1, v1 + 2); V.tri(v1, v1 + 2, v1 + 3); break; }
    const hh = k ? h : h + .03; q[0] += e[0] * hh; q[1] += e[1] * hh; q[2] += e[2] * hh; ln += hh; const f = m * (k + .5) * 2 / (K * K); e[0] += bx * f; e[1] += by * f; e[2] += bz * f;
      const s = hypot(e[0], e[1], e[2]); e[0] /= s; e[1] /= s; e[2] /= s;
  }
}

// ── Worker として動くとき（cut.js の shatter が { name: 'cutwork' } で起こす）
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope && self.name === 'cutwork') self.onmessage = e => {
  const { id, job } = e.data; try {
    const R = fracture(job), T_ = new Set([R.hit.buffer]), out = o => { const d = o.done(); for (const k in d) if (ArrayBuffer.isView(d[k])) T_.add(d[k].buffer); return d; }; delete R.taken; R.V = R.V && out(R.V);
      for (const s of R.st) s.V = out(s.V); postMessage({ id, R }, [...T_]);
  } catch (x) { postMessage({ id, err: x.message + ' ' + x.stack }); }
};
