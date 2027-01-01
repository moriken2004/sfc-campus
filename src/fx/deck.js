// 床と天井が本当にある所の表（data/fx/deck.*。作るのは tools/fx_any.mjs --deck）。棟が崩れるときに作り足す床・天井・梁・間仕切りと、壊れた棟の中に足す足場を、もとの形にある所だけに限る
//   部分（bldg.json の 1 つ）ごとに、その向きにそろえた .5 m のます目 × 階（最後は屋根）。1 ます 2 バイト
//   A: 0 = 床は無い。下 5 桁 = 床の上の面の高さ（1 → 表の高さ −.60 m、1 増えるごとに +.05 m）、32 = 梁を足してよい、64 = この床の上に間仕切りと柱を足してよい（中を作っていない所）、128 = うすい床
//   B: 0 = 天井の板は足さない、255 = 表の高さに足す（中を作っていない所）、ほか = 床の上の面から .05 × B m 下に足す
const { floor, min, max } = Math, C = .5;
export class Deck {
  static async load() { try { const u = f => new URL('../../data/fx/' + f, import.meta.url), [J, d] = await Promise.all([fetch(u('deck.json')).then(r => r.ok ? r.json() : null), fetch(u('deck.bin.gz')).then(r => r.ok ? r.arrayBuffer() : null)]); if (!J || !d) return null;
    const h = new Uint8Array(d, 0, 2), b = h[0] === 31 && h[1] === 139 ? await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : d; return new Deck(J, new Uint8Array(b)); } catch (e) { console.warn('床の表を読めない: ' + e.message); return null; } }
  static key(p) { return `${p.c[0]},${p.c[1]},${p.fl ? p.fl[0] : p.lv[0].z}`; }
  constructor(J, B) { this.J = J.parts; this.B = B; }
  of(p) { const q = this.J[Deck.key(p)]; if (!q) return null; const { nu, nv, n, o, hu, hv } = q, B = this.B, at = (f, i, j) => i < 0 || j < 0 || i >= nu || j >= nv || f < 0 || f >= n ? 0 : B[o + (f * nv * nu + j * nu + i) * 2] | B[o + (f * nv * nu + j * nu + i) * 2 + 1] << 8;
    const a = (p.a || 0) * Math.PI / 180, cs = p.t ? p.t[0] : Math.cos(a), sn = p.t ? p.t[1] : Math.sin(a); /* collapse.js の部分は、向きを t に持つ */ return { hu, hv, nu, nv, n, at, uv: (f, u, v) => at(f, floor((u + hu) / C), floor((v + hv) / C)), xy: (f, x, y) => { x -= p.c[0]; y -= p.c[1]; return at(f, floor((x * cs + y * sn + hu) / C), floor((-x * sn + y * cs + hv) / C)); },
      // 階 f の、u0〜u1 × v0〜v1 の中を、同じ高さの四角にまとめる → [[u0, v0, u1, v1, 値, 全部か]]
      rects(f, u0, v0, u1, v1) { const i0 = max(0, floor((u0 + hu) / C + 1e-6)), i1 = min(nu - 1, floor((u1 + hu) / C - 1e-6)), j0 = max(0, floor((v0 + hv) / C + 1e-6)), j1 = min(nv - 1, floor((v1 + hv) / C - 1e-6)), w = i1 - i0 + 1, h = j1 - j0 + 1, L = []; if (w < 1 || h < 1) return L;
        const T = new Uint16Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) T[j * w + i] = at(f, i0 + i, j0 + j); if (T.every(t => t === T[0])) return T[0] & 31 ? [[u0, v0, u1, v1, T[0], true]] : L;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = T[j * w + i]; if (!(t & 31)) continue; let e = i + 1; while (e < w && T[j * w + e] === t) e++; let g = j + 1; for (; g < h; g++) { let ok = true; for (let k = i; k < e && ok; k++) ok = T[g * w + k] === t; if (!ok) break; } for (let b = j; b < g; b++) T.fill(0, b * w + i, b * w + e);
          const r = [max(u0, (i0 + i) * C - hu), max(v0, (j0 + j) * C - hv), min(u1, (i0 + e) * C - hu), min(v1, (j0 + g) * C - hv), t, false]; if (min(r[2] - r[0], r[3] - r[1]) > .4 && (r[2] - r[0]) * (r[3] - r[1]) > .7) L.push(r); } return L; } }; }
}
export const top = t => ((t & 31) - 1) * .05 - .6, ceil = t => t >> 8;
