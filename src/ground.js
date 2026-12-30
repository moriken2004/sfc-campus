// 飛んでいるとき、地面の下へもぐらせない。真下に上向きの面が 1 枚もなければ、地面の下にいるとみなして、いちばん下の面まで持ち上げる。
// 建物の屋根や床は通り抜けられる（下に地面があるため）。構内の外は、遠景の地面の三角形から高さを出す
export class Ground {
  constructor(map, scene) { this.m = map; this.s = scene; this.L = []; this.at = [1e9, 1e9]; }
  // 遠景の地面。120 m 四方の三角形だけを抜き出しておき、60 m 動いたら抜き直す
  far(x, y) {
    if (Math.abs(x - this.at[0]) > 60 || Math.abs(y - this.at[1]) > 60) { const M = this.M ||= []; if (!M.length) this.s.traverse(o => { if (/^far_(near|mid|out)$/.test(o.name) && o.geometry?.index?.array?.length) M.push(o); }); if (!M.length) return null; this.at = [x, y]; const L = this.L = [], r = 120; for (const o of M) { const p = o.geometry.attributes.position.array, I = o.geometry.index.array; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; if (Math.min(p[a], p[b], p[c]) > x + r || Math.max(p[a], p[b], p[c]) < x - r || Math.min(p[a + 1], p[b + 1], p[c + 1]) > y + r || Math.max(p[a + 1], p[b + 1], p[c + 1]) < y - r) continue; L.push([p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]]); } } }
    let z = null; for (const [x1, y1, z1, x2, y2, z2, x3, y3, z3] of this.L) { const d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3); if (!d) continue; const a = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / d, b = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / d; if (a < -1e-4 || b < -1e-4 || a + b > 1.0001) continue; const h = a * z1 + b * z2 + (1 - a - b) * z3; if (z === null || h > z) z = h; } return z; }
  keep(p, gap = .3) {
    const C = this.m.col; if (C.floor(p.x, p.y, p.z - gap, 1000) || this.m.inRoom?.(p)) return false; let f = null;      // 室内の区画の中なら、床がまだ置かれていなくても、地面の下ではない
    for (const h of [.5, 1, 1.5, 2, 3, 4, 6, 9, 14, 22, 40, 80, 200]) if (f = C.floor(p.x, p.y, p.z + h, h + gap + .1)) break;
    const z = f ? f.z : this.far(p.x, p.y); if (z === null || p.z >= z + gap) return false; p.z = z + gap; return true; }
}
