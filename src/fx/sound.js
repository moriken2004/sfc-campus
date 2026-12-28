// 音: 素材を使わず、全部をその場で計算して作る。爆発・がれき・ガラス・炎・地鳴り・光線・木の折れる音・風
//   const snd = new Sound({ ray });  利用者の操作の中で snd.wake()  毎コマ snd.update(演出の dt, カメラ, 時間の速さ)
//   snd.boom({ p, power })  snd.rubble({ p, m, v, mat, n })  snd.glass({ p, n, power })  snd.crack({ p, size, mat:'wood'|'conc' })  snd.whoosh({ p, t, kind })  snd.wind({ p, power })  snd.daze(強さ)
//   続く音は、{ move(p), power(k), stop(秒) } を返す: snd.fire({ p, r })  snd.beam({ p })  snd.rumble({ p, power })  snd.meteor({ p })  snd.groan({ p, power })
//   距離: 340 m/s で遅れて届き、遠いほど高い音が落ちてこもる。近くの壁からの反響は ray（map.col.ray）で測る。snd.mute = true で消音。録画には snd.stream()
const TAU = Math.PI * 2, C = 340, cl = (x, a, b) => Math.min(b, Math.max(a, x)), E = Math.exp;
export const rng = s => { s = (s * 2654435761 >>> 0) + 1831565813 | 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
// 高さの変えられるろ波器（低い側・帯・高い側を同時に出す）
class Fil { constructor(sr) { this.k = Math.PI / sr; this.a = this.b = 0; this.l = this.p = this.h = 0;
  } run(x, f, q = .7) { const g = Math.tan(Math.min(f * this.k, 1.5)), r = 1 / q, h = (x - (r + g) * this.a - this.b) / (1 + g * (g + r)), v = g * h, p = v + this.a, w = g * p, l = w + this.b; this.a = p + v;
  this.b = l + w; this.l = l; this.p = p * r; this.h = h; return l; } }
const norm = (x, k = .95) => { let m = 1e-9; for (const v of x) { const a = Math.abs(v); if (a > m) m = a; } k /= m; for (let i = 0; i < x.length; i++) x[i] *= k; return x; };
const fade = (x, n) => { for (let i = 0; i < n && i < x.length; i++) x[x.length - 1 - i] *= i / n; return x; };
// 終わりを始めに重ねて、つなぎ目を消す
const loop = (x, n) => { const L = x.length - n, y = x.slice(0, L); for (let i = 0; i < n; i++) { const k = i / n; y[i] = x[i] * Math.sqrt(k) + x[L + i] * Math.sqrt(1 - k); } return y; };

// ゆっくり変わる乱数（標準偏差 1）。ゆらぎと、低い音のもとに使う
class Slow { constructor(sr, f, r) { this.a = E(-TAU * f / sr); this.g = Math.sqrt((1 - this.a * this.a) * 3); this.r = r; this.v = 0; } next() { return this.v = this.v * this.a + (this.r() * 2 - 1) * this.g;
  } }

// 係数を時々だけ計算し直す、軽いろ波器（長い音・ステレオの音に使う）
class Sv { constructor(sr, f = 1000, q = .7) { this.k = Math.PI / sr; this.a = this.b = this.l = this.p = this.h = 0; this.set(f, q); }
  set(f, q = .7) { const g = this.g = Math.tan(Math.min(f * this.k, 1.5)); this.r = 1 / q; this.d = 1 / (1 + g * (g + this.r)); }
  run(x) { const g = this.g, h = (x - (this.r + g) * this.a - this.b) * this.d, v = g * h, p = v + this.a, w = g * p, l = w + this.b; this.a = p + v; this.b = l + w; this.h = h; this.p = p * this.r; return this.l = l; } }
// 左右で別の乱数を使って 2 回作る（低い音の位相は左右でそろう）。f(乱数, 左右の番号, 左右で同じ乱数) → Float32Array
const duo = (s, f) => { const L = f(rng(s * 7 + 1), 0, rng(s + 901)), R = f(rng(s * 7 + 2), 1, rng(s + 901)); let m = 1e-9; for (const x of [L, R]) for (const v of x) m = Math.max(m, Math.abs(v)); for (const x of [L, R]) for (let i = 0; i < x.length; i++) x[i] *= .95 / m; return [L, R]; };
const bump = (t, a, up, dn) => t < a ? 0 : (1 - E(-(t - a) / up)) * E(-(t - a) / dn);

// ── 音のもと。どれも (1 秒の点の数, 種, 値) → Float32Array。画面なしでも試せるように、ここでは WebAudio を使わない
export const GEN = {
  // 近い爆発（ステレオ）: 圧力の壁と地面からの返り → 腹に来る低い音 → 空気の裂けるばりばり → 転がって消える残り
  near(sr, s) { return duo(s, (r, ch, q) => { const n = Math.round(sr * 3.4), x = new Float32Array(n), j = .88 + .24 * q(), A = new Sv(sr), B = new Sv(sr), C = new Sv(sr, 3400, .7), R = new Sv(sr), T = new Sv(sr), H = new Sv(sr, 27), a1 = new Slow(sr, 2.8, q), a2 = new Slow(sr, 30, r), a3 = new Slow(sr, 8, r), br = new Slow(sr, 50, q),
      W = [[0, 2.2], [.010 + .003 * q() + .0015 * ch, 1], [.026 + .008 * q() - .002 * ch, .65], [.055 + .02 * q() + .004 * ch, .4]], b0 = .16 + .10 * q(); let p = 0, c = 0, sg = 1; for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1, m1 = a1.next(), m2 = a2.next(), m3 = a3.next(), lo = br.next();
      if (!(i & 7)) { A.set((190 + 9500 * E(-t / .06) + 1700 * E(-t / .42)) * j, .6); B.set((640 + 1100 * E(-t / .30) + 120 * m3) * j, .75); R.set(170 + 240 * E(-t / 1.1) + 25 * m3, .7); T.set(2600 + 15500 * E(-t / .75), .7); }
      let v = 0; for (const [o, g] of W) { const u = t - o; if (u >= 0 && u < .026) v += g * (u < .0042 ? 1 - u / .0024 : -.75 * (1 - (u - .0042) / .0218)); } p += TAU * (37 + 115 * E(-t / .040) + 15 * E(-t / .38)) * j / sr; v += Math.sin(p) * (1.35 * E(-t / .30) + .5 * bump(t, b0, .04, .35)) * (1 - E(-t / .0016));
      A.run(z); v += A.l * (3.2 * E(-t / .065) + 1.55 * E(-t / .30) + .35 * E(-t / .95)); B.run(z); v += B.p * (1.5 * E(-t / .46) + .7 * bump(t, b0, .05, .32)) * Math.max(.2, .8 + .4 * m2); if (r() < 210 * E(-t / .62) / sr) { c = (.4 + r() * r() * 2.6) * E(-t / 1.1); sg = r() < .8 ? 1 : -1; } c *= 1 - 430 / sr; C.run(c * sg + c * z * .8); v += (C.l * 1.2 + C.p * .8) * (1 - E(-t / .012));
      R.run(lo * .45 + z * .75); v += R.p * .80 * (1 - E(-t / .16)) * E(-t / .62) * Math.max(.15, .75 + .5 * m1) * Math.max(.3, .8 + .3 * m3); T.run(Math.tanh(v * .68)); H.run(T.l); x[i] = H.h; } return fade(x, sr * 1.2 | 0); }); },
  // 遠い爆発（ステレオ）: 角の取れた一撃が、地形に返りながらずれて届き、雷のように広がる
  far(sr, s) { return duo(s + 77, (r, ch, q) => { const n = Math.round(sr * 4.6), x = new Float32Array(n), A = new Sv(sr), B = new Sv(sr), G = new Sv(sr), T = new Sv(sr, 2200, .6), H = new Sv(sr, 28), a1 = new Slow(sr, 1.9, q), a2 = new Slow(sr, 7, r), br = new Slow(sr, 55, r), h = [[0, 1, 1]]; for (let i = 0; i < 3; i++) h.push([.08 + q() * q() * 1.0 + ch * .012, .14 + q() * .22, .45 + q() * .4]);
      let p = 0; const e = new Float32Array(n); for (const [a, g, k] of h) for (let i = Math.round(a * sr); i < n; i++) { const u = i / sr - a; if (u > 3) break; e[i] += (1 - E(-u / (.004 + .012 * k))) * E(-u / (.24 * k + .10)) * g; } for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1, m = Math.max(.1, .7 + .5 * a1.next()), k = Math.max(.3, .85 + .3 * a2.next()); if (!(i & 15)) { A.set(110 + 260 * E(-t / .7), .7); B.set(330 + 900 * E(-t / .5), .7); G.set(190 + 120 * E(-t / 2), .7); }
      p += TAU * (34 + 48 * E(-t / .08)) / sr; A.run(br.next()); B.run(z); G.run(z); const y = .30 * (1 - E(-t / .3)) * m; H.run(Math.tanh(T.run((Math.sin(p) * e[i] * E(-t / .7) * .75 + A.l * (e[i] * .8 + y * E(-t / .8)) + B.p * e[i] * 1.5 * k + G.p * (e[i] * .8 + 1.5 * y * E(-t / .9)) * k) * 1.1))); x[i] = H.h; } return fade(x, sr * 1.8 | 0); }); },
  // 発破の 1 発: 張りつめた短い破裂音と、まわりの壁からすぐ返る音
  snap(sr, s) {
    const r = rng(s + 31), n = Math.round(sr * .9), x = new Float32Array(n), F = () => new Fil(sr), A = F(), B = F(), H = F(), L = [[0, 1]];
      for (let i = 0; i < 4; i++) L.push([.035 + i * .045 + r() * .04, .34 * E(-i * .55)]); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1; let e = 0; for (const [a, g] of L) if (t >= a) e += g * E(-(t - a) / .020); ph += TAU * (62 + 150 * E(-t / .012)) / sr;
      let v = (t < .006 ? 1 - t / .003 : 0) * 1.3 + Math.sin(ph) * E(-t / .075) * 1.1; A.run(z, 700 + 6500 * E(-t / .03), .6); v += A.l * e * 2.4; B.run(z, 420, .7); v += B.l * E(-t / .22) * .55;
      H.run(Math.tanh(v), 45, .7); x[i] = H.h; } return fade(norm(x), sr * .3 | 0);
  },
  // 石やコンクリートが当たる音 1 つ。a = 大きさ（m）。小さい粒は高く短く、大きい塊は低く、くだける音が混じる
  stone(sr, s, a = .1) {
    const r = rng(s), dur = cl(.05 + a * .85, .05, 1.1), n = Math.round(sr * dur), x = new Float32Array(n), f0 = 230 / Math.pow(a, .72),
      M = Array.from({ length: 7 }, (_, i) => ({ f: f0 * (1 + i * .62 + r() * .5), d: (.004 + .020 * Math.sqrt(a)) / (1 + i * .3) * (.7 + r() * .6), g: (.5 + r()) / (1 + i * .5), p: r() * TAU })),
      A = new Fil(sr), B = new Fil(sr), D = new Fil(sr), big = cl((a - .12) * 2.2, 0, 1); let ph = 0, cr = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1; let v = 0; for (const m of M) if (m.f < sr * .42) v += Math.sin(m.p + TAU * m.f * t) * E(-t / m.d) * m.g * .55; A.run(z, f0 * 2.2 + 700, .6);
      v += A.l * E(-t / (.005 + a * .03)) * 2.6; if (big) { ph += TAU * (46 + 80 * E(-t / .025)) / sr; v += Math.sin(ph) * E(-t / (.05 + a * .07)) * 1.7 * big;
      if (r() < 150 * E(-t / (.07 + a * .16)) / sr) cr = .3 + r() * 1.1; cr *= 1 - 105 / sr; B.run(z, 520 + 1300 * E(-t / .12), .7); D.run(z, 2300, .8);
      v += (B.p * 2.6 + D.p * .9) * cr * big * E(-t / (.12 + a * .22)); } x[i] = Math.tanh(v * .55); } return fade(norm(x), n * .25 | 0);
  },
  // がれきが崩れ落ちて続く音。粒の大きさをばらつかせて、たくさん重ねる
  pour(sr, s, a = .25, dur = 3) {
    const r = rng(s), n = Math.round(sr * dur), x = new Float32Array(n), S = [.025, .05, .10, .22, .5, .9].filter(v => v < a * 3.2).map((v, i) => [1, 2, 3].map(j => GEN.stone(sr, s * 7 + i * 3 + j, v))),
      N = Math.round(dur * 150), A = new Fil(sr), H = new Fil(sr), br = new Slow(sr, 80, r);
    for (let k = 0; k < N; k++) { const u = r(), t = (u < .5 ? r() * r() : r()) * dur * .86, L = S[Math.min(S.length - 1, Math.floor(Math.pow(r(), 1.7) * S.length))], g = L[Math.floor(r() * 3)],
      q = .75 + r() * .6, v = (.12 + r() * r()) * E(-t / (dur * .42)), o = Math.round(t * sr); for (let i = 0; i < g.length / q - 1 && o + i < n; i++) x[o + i] += g[Math.floor(i * q)] * v; }
    for (let i = 0; i < n; i++) { const t = i / sr; A.run(br.next(), 240, .7); H.run(Math.tanh((x[i] * .75 + A.l * .8 * a * (1 - E(-t / .08)) * E(-t / (dur * .35))) * .9), 40, .7); x[i] = H.h; }
      return fade(norm(x), sr * .4 | 0);
  },
  // ガラス 1 枚: ひびの音と、破片が鳴りながら落ちて散る音。q = 破片の数、dur = 続く長さ
  glass(sr, s, q = 70, dur = 1.7) {
    const r = rng(s), n = Math.round(sr * dur), x = new Float32Array(n), A = new Fil(sr), B = new Fil(sr); for (let i = 0; i < sr * .3; i++) { const t = i / sr, z = r() * 2 - 1; A.run(z, 3400, .8);
      B.run(z, 900, .9); x[i] += A.h * E(-t / .035) * .8 + B.p * E(-t / .020) * 1.5 + A.p * E(-t / .11) * .22; }
    for (let k = 0; k < q; k++) { const t0 = k < 8 ? r() * .03 : .03 + -Math.log(1 - r() * .96) * dur * .2, o = Math.round(t0 * sr), z = r(), f = 1900 * Math.pow(5.2, z),
      d = (.012 + .085 * r() * r()) * (1.3 - z * .6), g = (.10 + .5 * r() * r()) * E(-t0 / dur * 1.4), L = Math.min(n - o, Math.round(d * 5.5 * sr));
      [1, 1.47 + r() * .2, 2.09 + r() * .3, 2.71 + r() * .4].forEach((e, j) => { if (f * e > sr * .45) return; const c = 2 * Math.cos(TAU * f * e / sr), m = E(-(1 + j * .8) / d / sr);
      let y1 = Math.sin(j - TAU * f * e / sr), y2 = Math.sin(j - 2 * TAU * f * e / sr), en = g / (1 + j * .7); for (let i = 0; i < L; i++) { const y = c * y1 - y2; y2 = y1; y1 = y;
      x[o + i] += y * en * Math.min(1, i / 18); en *= m; } }); } return fade(norm(x, .9), sr * .2 | 0);
  },
  // 木の折れる音: 繊維が続けて裂け、最後に太い一撃
  wood(sr, s, a = 1) {
    const r = rng(s), dur = .5 + a * .5, n = Math.round(sr * dur), x = new Float32Array(n), N = 11 + Math.round(a * 14);
      for (let k = 0; k < N; k++) { const last = k === N - 1, t0 = last ? dur * .42 : Math.pow(r(), .7) * dur * .42, o = Math.round(t0 * sr), f = last ? 480 : 700 + r() * 2300,
      d = last ? .030 : .003 + r() * .009, g = last ? 1.4 : .3 + r() * .8, A = new Fil(sr), B = new Fil(sr); let ph = 0; for (let i = 0; i < d * 9 * sr && o + i < n; i++) { const t = i / sr, z = r() * 2 - 1;
      A.run(z, f, 1.6); B.run(z, f * 2.7, 1.2); ph += TAU * (last ? 85 + 90 * E(-t / .02) : f * .32) / sr; x[o + i] += (A.p * 2.6 + B.p * 1.3 + Math.sin(ph) * (last ? .9 : .4)) * E(-t / d) * g; } }
      for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i] * 1.1); return fade(norm(x), n * .2 | 0);
  },
  // 葉がこすれ、枝が地面を打つ
  leaves(sr, s, dur = 1.8) { const r = rng(s), n = Math.round(sr * dur), x = new Float32Array(n), A = new Fil(sr), B = new Fil(sr), a = new Slow(sr, 14, r); let c = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1; if (r() < 46 * E(-t / .6) / sr) c = .5 + r(); c *= 1 - 190 / sr; A.run(z, 3200, .6); B.run(z, 1200, 1);
    const e = (1 - E(-t / .09)) * E(-t / (dur * .34)); x[i] = (A.h * .4 + A.p * .6) * e * Math.max(.1, .5 + .4 * a.next()) + B.p * c * e * 1.2; } return fade(norm(x, .8), sr * .3 | 0); },
  // 炎（ステレオ）: ごうごうと息をする風の帯と、樹脂や木のはぜる音。左右でゆらぎが違うので、囲まれて聞こえる
  fire(sr, s, dur = 7) { return duo(s, (r, ch, q) => {
      // 低い「ゴー」は途切れさせず、大きさだけをゆっくり（1 秒に 1 回より遅く）揺らす。速く揺らすと、旗や風のようにボフボフと聞こえる。はぜる音は、音程の残らない短い雑音にする
      const n = Math.round(sr * (dur + .6)), x = new Float32Array(n), A = new Sv(sr, 210, .6), A2 = new Sv(sr, 420, .6), B = new Sv(sr, 1100, .5), B2 = new Sv(sr, 2600, .5), D = new Sv(sr, 4200, .6), P = new Sv(sr, 3000, .6), K = new Sv(sr, 1100, .6), H = new Sv(sr, 45), br = new Slow(sr, 110, r), a1 = new Slow(sr, .55, q), a2 = new Slow(sr, 2.2, r), a3 = new Slow(sr, .8, q); let c = 0, k = 0, dc = 0, dn = 0, w = 0;
      for (let i = 0; i < n; i++) { const z = r() * 2 - 1, z2 = r() * 2 - 1, m = Math.max(.45, 1 + .22 * a1.next() + .15 * a2.next()), h = Math.max(.55, 1 + .22 * a3.next()); if (w > 0) w -= 1 / sr;
        if (r() < (w > 0 ? 46 : 9) / sr) { c = .06 + r() ** 4 * 1.9; dc = 1 - 1 / (sr * (.0007 + .0022 * r())); P.set(2200 + 3200 * r(), .6); if (w <= 0 && r() < .16) w = .05 + .16 * r(); } if (r() < .7 / sr) { k = .35 + r() ** 2 * .9; dn = 1 - 1 / (sr * (.004 + .006 * r())); K.set(700 + 700 * r(), .6); c = Math.max(c, k * .8); dc = 1 - 1 / (sr * .0015); }
        A.run(br.next()); A2.run(A.l); B.run(z); B2.run(B.l); D.run(z); P.run(z2 * c); K.run(z2 * k); c *= dc; k *= dn;
        H.run(Math.tanh(A2.l * .075 * m + B2.l * .46 * m * h + D.p * .045 * h + P.h * 1.5 + K.p * 2.4)); x[i] = H.h; } return loop(x, sr * .6 | 0); }); },
  // 地鳴り（ステレオ）: 地面の低いうねりに、建物のがたつきと、土の擦れる音が乗る
  rumble(sr, s, dur = 9) { return duo(s, (r, ch, q) => { const n = Math.round(sr * (dur + 1)), x = new Float32Array(n), A = new Sv(sr, 74, .9), B = new Sv(sr, 165, .7), D = new Sv(sr, 560, .6), H = new Sv(sr, 28), M = [new Sv(sr, 310, 6), new Sv(sr, 720, 6), new Sv(sr, 1350, 5)], br = new Slow(sr, 60, q), a1 = new Slow(sr, 1.5, q), a2 = new Slow(sr, 7, r), a3 = new Slow(sr, 21, r); let c = [0, 0, 0]; for (let i = 0; i < n; i++) { const z = r() * 2 - 1, m = Math.max(.2, .72 + .4 * a1.next()), k = Math.max(0, a2.next()), g = Math.max(.25, .85 + .4 * a3.next()); A.run(br.next()); B.run(z); D.run(z); let v = A.l * .26 * m + B.p * 1.15 * m * g + D.p * .55 * m * (.3 + k);
      M.forEach((w, j) => { if (r() < (9 + 16 * k) / sr) c[j] = .3 + r() * r() * 1.5; c[j] *= 1 - (90 + 120 * j) / sr; w.run(z * c[j]); v += w.p * .55 * m; }); H.run(Math.tanh(v * .95)); x[i] = H.h; } return loop(x, sr); }); },
  // 光線（ステレオ）: 弧光の荒い唸りに、空気の焼ける高い音と、芯の張りつめた響きが乗る
  beam(sr, s, dur = 4) { return duo(s, (r, ch, q) => { const n = Math.round(sr * (dur + .4)), x = new Float32Array(n), A = new Sv(sr, 1900, 1.6), A2 = new Sv(sr, 640, 1.4), B = new Sv(sr, 980, .6), D = new Sv(sr, 5200, .7), S = new Sv(sr, 1500, 1), H = new Sv(sr, 34), a = new Slow(sr, 14, r), w = new Slow(sr, 7, q), w2 = new Slow(sr, 2.4, q), a3 = new Slow(sr, 85, r), F = [[466, .5], [700.5, .36], [1171, .2]], ph = [0, 0, 0]; let p = 0, im = 0, c = 0, sb = 0; for (let i = 0; i < n; i++) { const z = r() * 2 - 1, wv = w.next(), am = a.next(), gr = a3.next(), lw = w2.next(); if (!(i & 15)) B.set(980 * (1 + .25 * lw), .6);
      p += 112 * (1 + .012 * wv) / sr; if (p >= 1) { p -= 1; im = .7 + .5 * r(); } im *= 1 - 620 / sr; const e = .35 + .9 * im; A.run(im * (1 + z)); A2.run(im + z * im * .4); B.run(z); D.run(z); let sc = 0; F.forEach(([f, g], j) => { ph[j] = (ph[j] + f * (1 + .006 * wv + .008 * am + .006 * z) / sr) % 1; sc += (2 * ph[j] - 1) * g; }); S.run(Math.tanh(sc * 1.7)); sb += TAU * 56 / sr; if (r() < 90 / sr) c = (.4 + r() * r() * 1.8) * (r() < .5 ? -1 : 1); c *= 1 - 900 / sr;
      H.run(Math.tanh((A.p * 1.1 + A2.p * .9 + B.p * 1.35 * Math.max(.25, .8 + .35 * gr) + D.h * .42 * e + S.p * .30 + c * .5 + Math.sin(sb) * .06) * Math.max(.5, .95 + .16 * am))); x[i] = H.h; } return loop(x, sr * .4 | 0); }); },
  // ため（短い版）: 放射熱線のためと同じ作りで .55 秒
  charge(sr, s) { return GEN.xcharge(sr, s, .55); },
  // 飛んでくる弾（ステレオ）: 空気を裂く音が太りながら迫る。音程のある音は使わない
  shell(sr, s, dur = .5) { return duo(s, (r, ch, q) => { const n = Math.round(sr * dur), x = new Float32Array(n), A = new Sv(sr), B = new Sv(sr), L = new Sv(sr, 260, .8), a = new Slow(sr, 120, r); let c = 0; for (let i = 0; i < n; i++) { const u = i / n, z = r() * 2 - 1, m = Math.max(.2, .8 + .45 * a.next()); if (!(i & 7)) { A.set(2900 - 1300 * u * u, 2.6); B.set(700 + 2400 * u, .7); }
      if (r() < (60 + 400 * u * u) / sr) c = (.3 + r()) * (r() < .5 ? -1 : 1); c *= 1 - 900 / sr; A.run(z); B.run(z); L.run(z); x[i] = Math.tanh(A.p * .75 + B.p * 1.15 * m + L.l * 1.6 * u + c * .5) * u ** 2.6 * (1 - cl((u - .985) / .015, 0, 1)); } return x; }); },
  // 落ちてくる隕石（ステレオ）: 火の塊が空気を引き裂く、荒くはためく轟き
  roar(sr, s, dur = 5) { return duo(s, (r, ch, q) => { const n = Math.round(sr * (dur + .5)), x = new Float32Array(n), A = new Sv(sr, 460, .5), B = new Sv(sr, 1500, .7), D = new Sv(sr, 4200, .6), V = new Sv(sr, 830, 3.5), L = new Sv(sr, 120, .7), H = new Sv(sr, 32), a = new Slow(sr, 62, r), b = new Slow(sr, 12, q), w = new Slow(sr, 2.2, q), br = new Slow(sr, 70, q); let c = 0; for (let i = 0; i < n; i++) { const z = r() * 2 - 1, rg = Math.max(.1, .75 + .45 * a.next()), fl = Math.max(.2, .8 + .35 * b.next()), lw = w.next(); if (!(i & 15)) { A.set(460 * (1 + .2 * lw), .5); V.set(830 * (1 + .14 * lw), 3.5); }
      A.run(z); B.run(z); D.run(z); V.run(z); L.run(br.next()); if (r() < 240 / sr) c = (.35 + r() * r() * 2) * (r() < .8 ? 1 : -1); c *= 1 - 520 / sr; H.run(Math.tanh((A.p * 1.7 * rg + B.p * .8 * rg + D.h * .16 + V.p * .34 + L.l * .34 + c * .75) * fl)); x[i] = H.h; } return loop(x, sr * .5 | 0); }); },
  // 折れる前の鉄とコンクリートのきしみ: 引っかかっては滑る力が、鉄骨を鳴らす
  groan(sr, s, dur = 6) { const r = rng(s), n = Math.round(sr * (dur + .5)), x = new Float32Array(n), M = [148, 231, 377, 612, 940].map(f => [f * (.92 + r() * .16), new Fil(sr)]), a1 = new Slow(sr, .55, r),
    a2 = new Slow(sr, 1.4, r), a3 = new Slow(sr, 13, r), H = new Fil(sr); let p = 0; for (let i = 0; i < n; i++) { const w = a1.next(), g = cl(w * .9 + .25, 0, 1.4), f = 46 + 34 * a2.next();
    p += Math.max(9, f) * (1 + .05 * a3.next()) / sr; let q = 0; if (p >= 1) { p -= 1; q = (.6 + r() * .8) * g; } let v = 0;
    M.forEach(([m, z], j) => { z.run(q * 60 + (r() * 2 - 1) * .05 * g, m * (1 + a2.v * .035), 14); v += z.p / (1 + j * .28); }); H.run(Math.tanh(v * 1.6), 70, .7); x[i] = H.h; }
    return norm(loop(x, sr * .5 | 0), .8); },
  // 爆風
  gust(sr, s, dur = 2.6) { return duo(s, (r, ch, q) => { const n = Math.round(sr * dur), x = new Float32Array(n), A = new Sv(sr), B = new Sv(sr, 2600, .7), a = new Slow(sr, 7, r), b = new Slow(sr, 40, r); for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1, m = Math.max(.15, .8 + .4 * a.next()); if (!(i & 15)) A.set(210 + 1000 * E(-t / .30) + 50 * a.v, .7); A.run(z); B.run(z); x[i] = (A.p + B.p * .35 * E(-t / .25)) * (1 - E(-t / .04)) * E(-t / .60) * m * Math.max(.5, .95 + .2 * b.next()); } return fade(x, sr * .5 | 0); }); },
  // 棟が地面に落ちて砕ける 9 秒（ステレオ）: 続けざまの重い着地 → コンクリートの擦れ合う轟き → 流れ落ちるがれき → 土ぼこりの風
  slam(sr, s) { return duo(s, (r, ch, q) => { const n = Math.round(sr * 9), x = new Float32Array(n), W = [[0, 1], [.13 + .08 * q(), .75], [.34 + .1 * q(), .9], [.62 + .15 * q(), .6], [1.05 + .3 * q(), .5], [1.7 + .4 * q(), .3]], A = new Sv(sr), B = new Sv(sr), G = new Sv(sr, 1500, .8), D = new Sv(sr), K = new Sv(sr, 620, 2.2), H = new Sv(sr, 28), T = new Sv(sr, 9000, .6), a1 = new Slow(sr, 9, r), a2 = new Slow(sr, 34, r), a3 = new Slow(sr, 2, q), br = new Slow(sr, 55, q); let c = 0, k = 0; const ph = W.map(() => 0);
      for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1, m = Math.max(.2, .8 + .4 * a1.next()), g = Math.max(.15, .8 + .5 * a2.next()), sl = Math.max(.3, .85 + .3 * a3.next()), en = (1 - E(-t / .05)) * E(-t / 1.9); let v = 0, e = 0; W.forEach(([o, w], j) => { const u = t - o; if (u < 0 || u > 1.6) return; ph[j] += TAU * (33 + 62 * E(-u / .05)) / sr; v += Math.sin(ph[j]) * w * E(-u / .22) * (1 - E(-u / .003)) * .62; e += w * E(-u / .11); });
      if (!(i & 15)) { A.set(260 + 2600 * E(-t / .35), .6); B.set(420 + 380 * E(-t / 1.2) + 60 * a1.v, .8); D.set(520 + 900 * E(-t / 1.5), .5); } A.run(z); v += A.l * e * 1.9; B.run(z); v += B.p * 2.6 * en * m * g * sl; if (r() < (30 + 620 * E(-t / 1.4)) * (1 - E(-t / .15)) * E(-t / 2.6) / sr) c = (.3 + r() ** 3 * 2.6) * (r() < .5 ? -1 : 1); c *= 1 - 480 / sr; G.run(c * (.6 + z)); v += (G.p * 1.35 + G.l * .4) * sl;
      if (r() < 26 * E(-t / 2.2) / sr) { k = .4 + r() * 1.5; K.set(280 + 900 * r(), 2.4); } k *= 1 - 60 / sr; K.run(z * k); v += K.p * .75; D.run(z); v += D.p * .75 * (1 - E(-t / .5)) * E(-t / 2.4) * m; H.run(T.run(Math.tanh(v * .85 + br.next() * .06 * en))); x[i] = H.h; } return fade(x, sr * 2.5 | 0); }); },
  // ── 放射熱線（どれもステレオ）──
  // ため 1.5 秒: 地の底のうなりが速く脈打ちながら高まり、空気が吸い込まれて帯電し、撃つ直前に一瞬だけ音が消える
  xcharge(sr, s, D = 1.5) { return duo(s, (r, ch, q) => { const n = Math.round(sr * (D + .12)), x = new Float32Array(n), M = [[116, 7], [233, 8], [447, 9], [811, 11]].map(([f, k]) => new Sv(sr, f, k)), I = new Sv(sr), C = new Sv(sr, 4200, 1.2), G = new Sv(sr), H = new Sv(sr, 28), br = new Slow(sr, 90, r), a = new Slow(sr, 32, r), w = new Slow(sr, 5, q),
      P = [311, 419, 587, 797, 1123], ph = P.map(() => q() * TAU); let sb = 0, pl = 0, c = 0, im = 0; for (let i = 0; i < n; i++) { const t = i / sr, u = Math.min(1, t / D), z = r() * 2 - 1, wv = w.next(), am = a.next(); if (!(i & 15)) { I.set(260 + 3600 * u ** 2.4, 1.5); G.set(130 + 520 * u * u, .8); }
      sb += TAU * (25 + 31 * u * u) / sr; pl += (6 + 44 * u ** 1.8) * (1 + .05 * wv) / sr; if (pl >= 1) { pl -= 1; im = 1; } im *= 1 - 320 / sr; let v = Math.sin(sb) * .34 * u ** 1.3; for (const m of M) { m.run(im * (3 + z * 1.6)); v += m.p * .72 * u ** 1.5; }
      G.run(br.next()); v += G.p * .55 * u ** 1.6 * (.45 + .9 * im); I.run(z); v += I.p * 1.7 * u ** 2.6 * (.75 + .25 * am); for (let j = 0; j < 5; j++) { ph[j] += TAU * P[j] * (1 + .75 * u ** 1.6) * (1 + .010 * wv + .006 * am) / sr; v += Math.sin(ph[j]) * .11 * u ** 3.2 * (.5 + .7 * Math.abs(am)) * (.4 + im); }
      if (r() < (8 + 170 * u * u) / sr) c = (.3 + r() * r() * 1.5) * (r() < .5 ? -1 : 1); c *= 1 - 900 / sr; C.run(c + z * Math.abs(c)); v += C.p * 1.1 * u; const g = t < D - .055 ? 1 : Math.max(0, 1 - (t - D + .055) / .022); H.run(Math.tanh(v * 1.25) * g * Math.min(1, t / .03)); x[i] = H.h; } return fade(x, sr * .03 | 0); }); },
  // 撃ち出しの一撃: 空気が裂け、太い音が落ちていく
  xhit(sr, s) { return duo(s, (r, ch, q) => { const n = Math.round(sr * 1.6), x = new Float32Array(n), A = new Sv(sr), B = new Sv(sr), K = [173, 277, 431, 709].map(f => new Sv(sr, f * (.98 + .04 * r()), 16)), H = new Sv(sr, 28); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1; if (!(i & 15)) { A.set(420 + 8500 * E(-t / .10), .7); B.set(5200 * E(-t / .22) + 380, 1.3); }
      p += TAU * (34 + 120 * E(-t / .07)) / sr; let v = (t < .002 ? 1 - t / .001 : 0) * 1.8 + A.run(z) * (2.8 * E(-t / .05) + .7 * E(-t / .32)) + Math.sin(p) * .95 * E(-t / .30) * (1 - E(-t / .002)); B.run(z); v += B.p * 1.4 * E(-t / .26); for (const k of K) { k.run(t < .004 ? z * 5 : 0); v += k.p * .5; } H.run(Math.tanh(v)); x[i] = H.h; } return fade(x, sr * .5 | 0); }); },
  // 照射の間: 炉のような轟きと、空気が絶え間なく裂ける音、その奥で軋む高い声
  xbeam(sr, s) { return duo(s, (r, ch, q) => { const D = 3, n = Math.round(sr * (D + .5)), x = new Float32Array(n), A = new Sv(sr, 330, .55), B = new Sv(sr, 1350, .8), C = new Sv(sr, 4700, .6), L = new Sv(sr, 95, .8), N = new Sv(sr, 520, .8), S1 = new Sv(sr, 1250, 1.1), H = new Sv(sr, 28), a = new Slow(sr, 75, r), b = new Slow(sr, 13, r), w = new Slow(sr, 9, q), w2 = new Slow(sr, 2.2, q), br = new Slow(sr, 70, q),
      F = [[617, .5], [929, .34], [1511, .2]], ph = [0, 0, 0]; let p1 = 0, p2 = 0, sw = 0, c = 0; for (let i = 0; i < n; i++) { const z = r() * 2 - 1, am = a.next(), bm = b.next(), wv = w.next(), lw = w2.next(); if (!(i & 15)) { A.set(330 * (1 + .18 * lw), .55); B.set(1350 * (1 + .16 * wv), .8); }
      A.run(z); B.run(z); C.run(z); L.run(br.next()); const rg = Math.max(.12, .72 + .42 * am), bg = Math.max(.25, .85 + .25 * bm); p1 += TAU * 41 / sr; p2 += TAU * 43.6 / sr; sw = (sw + 54 * (1 + .03 * wv) / sr) % 1; let sc = 0; F.forEach(([f, g], j) => { ph[j] = (ph[j] + f * (1 + .035 * wv + .02 * am + .012 * z) / sr) % 1; sc += (2 * ph[j] - 1) * g; }); S1.run(Math.tanh(sc * 2.2)); N.run(2 * sw - 1);
      if (r() < 260 / sr) c = (.4 + r() * r() * 1.9) * (r() < .5 ? -1 : 1); c *= 1 - 700 / sr; const v = (A.p * 1.9 * rg + B.p * 1.45 * rg * bg + C.h * .30 * bg + c * .55) * bg + Math.sin(p1) * .15 + Math.sin(p2) * .13 + L.l * .16 + N.l * .42 + S1.p * .24 * (.6 + .4 * Math.abs(wv)); H.run(Math.tanh(v * .95)); x[i] = H.h; } return loop(x, sr * .5 | 0); }); },
  // 閃光のあとの空白: 熱線の名残が吸い込まれ、腹で感じる低さだけが沈んでいく
  xvoid(sr, s) { return duo(s, (r, ch, q) => { const n = Math.round(sr * 2.4), x = new Float32Array(n), A = new Sv(sr), H = new Sv(sr, 24), P = [1873, 2411, 3167].map(f => f * (1 + ch * .0013)); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1; if (!(i & 15)) A.set(120 + 2600 * E(-t / .16), .8);
      p += TAU * (27 + 46 * E(-t / .30)) / sr; let v = A.run(z) * .55 * E(-t / .20) + Math.sin(p) * .85 * E(-t / .45) * (1 - E(-t / .01)); P.forEach((f, j) => { v += Math.sin(TAU * f * t) * .018 / (1 + j) * (1 - E(-t / .12)) * E(-t / 1.1); }); H.run(v); x[i] = H.h; } return fade(x, sr * .4 | 0); }); },
  // 核爆発 17 秒: 圧力の壁 → 空が裂け続ける轟音 → 遅れて押し寄せる二の波 → 山に返りながら遠ざかる雷鳴
  xnuke(sr, s) { return duo(s, (r, ch, q) => { const n = Math.round(sr * 17), x = new Float32Array(n), A = new Sv(sr), B = new Sv(sr), C = new Sv(sr, 2600, .7), D = new Sv(sr), R1 = new Sv(sr), R2 = new Sv(sr), Y = new Sv(sr), H = new Sv(sr, 24), T = new Sv(sr), br = new Slow(sr, 55, r), bq = new Slow(sr, 38, q), a1 = new Slow(sr, 1.3, q), a2 = new Slow(sr, 5.5, r), a3 = new Slow(sr, 24, r),
      W = [[0, 2.4], [.019 + .004 * ch, 1.1], [.043 - .005 * ch, .8], [.081 + .007 * ch, .6], [.14 - .01 * ch, .45]], Q = [[1.55, .62, 420], [2.5, .50, 330], [3.9, .42, 260], [5.9, .32, 210], [8.3, .22, 170]].map(([t, g, f]) => [t + (q() - .5) * .3 + ch * .03, g, f]); let p = 0, c = 0, sg = 1;
      for (let i = 0; i < n; i++) { const t = i / sr, z = r() * 2 - 1, m1 = a1.next(), m2 = a2.next(), m3 = a3.next(), lo = bq.next(); if (!(i & 15)) { A.set(180 + 9500 * E(-t / .13) + 1500 * E(-t / 1.1), .6); B.set(620 + 900 * E(-t / .8) + 140 * m2, .7); D.set(300 + 260 * E(-t / 2.5), .7); R1.set(78 + 110 * E(-t / 3), .8); R2.set(210 + 190 * E(-t / 3.5) + 25 * m2, .7); T.set(2600 + 15000 * E(-t / 1.6), .7); let f = 150, g = 0; for (const e of Q) if (t >= e[0]) f = e[2]; Y.set(f, .8); }
      let v = 0; for (const [o, g] of W) { const u = t - o; if (u >= 0 && u < .075) v += g * (u < .010 ? 1 - u / .0056 : -.79 * (1 - (u - .010) / .065)); } p += TAU * (27 + 88 * E(-t / .075) + 15 * E(-t / .9)) / sr;
      v += Math.sin(p) * (1.5 * E(-t / .42) + .55 * bump(t, .62, .10, .7)) * (1 - E(-t / .002)); A.run(z); v += A.l * (3.4 * E(-t / .12) + 1.9 * E(-t / .60) + .55 * E(-t / 1.9)); B.run(z); v += B.p * (1.6 * E(-t / 1.5) + 1.1 * bump(t, .55, .12, 1.1)) * Math.max(.2, .8 + .4 * m3);
      // 空気が裂けるばりばり: 立ち上がりの鋭い小さな衝撃が、数え切れないほど重なる
      if (r() < 230 * E(-t / 2.4) / sr) { c = (.35 + r() * r() * 2.4) * E(-t / 3.2); sg = r() < .8 ? 1 : -1; } c *= 1 - 330 / sr; C.run(c * sg + c * z * .8); v += (C.l * 1.35 + C.p * .75) * (1 - E(-t / .03));
      const e1 = (1 - E(-t / .35)) * E(-t / 4.6), k1 = Math.max(.12, .75 + .55 * m1); R1.run(lo); v += R1.l * .42 * e1 * k1; R2.run(br.next() * .5 + z * .6); v += R2.p * 1.25 * e1 * k1 * Math.max(.3, .8 + .35 * m2); D.run(z); let ec = 0; for (const [o, g] of Q) ec += g * bump(t, o, .05, .85); Y.run(z * .8 + lo * .5); v += Y.l * 2.2 * ec * Math.max(.3, .8 + .4 * m2);
      T.run(Math.tanh(v * .62)); H.run(T.l); x[i] = H.h; } return fade(x, sr * 4 | 0); }); },
  // 吹き戻し 2.9 秒: 空気が中心へ引かれて唸りが高まり、ふっと切れて、低く閉じる
  xsuck(sr, s) { return duo(s, (r, ch, q) => { const D = 2.35, n = Math.round(sr * 3.6), x = new Float32Array(n), A = new Sv(sr), B = new Sv(sr), V = new Sv(sr), G = new Sv(sr, 2300, .9), L = new Sv(sr, 80, .8), H = new Sv(sr, 28), a = new Slow(sr, 6, r), b = new Slow(sr, 1.6, q), br = new Slow(sr, 60, q); let c = 0, p = 0; for (let i = 0; i < n; i++) { const t = i / sr, u = Math.min(1, t / D), z = r() * 2 - 1, am = a.next(), w = b.next(); if (!(i & 15)) { A.set(150 + 620 * u ** 1.7, .6); B.set(900 + 1900 * u * u, .7); V.set((390 + 330 * u) * (1 + .10 * w), 7); }
      const e = u ** 1.7 * (t > D ? E(-(t - D) / .045) : 1), y = Math.max(.35, .85 + .3 * am); A.run(z); B.run(z); V.run(z); L.run(br.next()); if (r() < 70 * u / sr) c = .3 + r() * r() * 1.4; c *= 1 - 420 / sr; G.run(z * c); const o = t - D - .03; let v = (A.p * 1.7 * y + B.p * .55 * y + V.p * .42 + L.l * .30 + G.p * .9) * e; if (o > 0) { p += TAU * (27 + 38 * E(-o / .09)) / sr; v += Math.sin(p) * 1.05 * E(-o / .36) * (1 - E(-o / .006)); } H.run(Math.tanh(v)); x[i] = H.h; } return fade(x, sr * .4 | 0); }); },
  // 火の嵐: 遠くで燃え続ける街の、低い風と炎
  xstorm(sr, s) { return duo(s, (r, ch, q) => { const n = Math.round(sr * 9), x = new Float32Array(n), A = new Sv(sr, 85, .8), B = new Sv(sr), C = new Sv(sr, 1700, 1.4), H = new Sv(sr, 30), br = new Slow(sr, 60, q), a = new Slow(sr, .8, q), b = new Slow(sr, 4.5, r); let c = 0; for (let i = 0; i < n; i++) { const z = r() * 2 - 1, m = Math.max(.25, .75 + .35 * a.next()), k = Math.max(.2, .7 + .35 * b.next()); if (!(i & 15)) B.set(270 + 60 * a.v, .5); A.run(br.next()); B.run(z); if (r() < 5 / sr) c = r() ** 3 * 2.2 + .1; c *= 1 - 420 / sr; C.run(z * c); H.run(Math.tanh(A.l * .28 * m + B.p * 1.0 * m * k + C.p * .7)); x[i] = H.h; } return loop(x, sr); }); },
  // 雨（ステレオ）: 途切れない「ザーッ」という面の音に、地面を打つ細かな粒立ちを薄く重ねる。音程のある音は使わない（雫に聞こえるため）
  xrain(sr, s) { return duo(s, (r, ch, q) => { const n = Math.round(sr * 9), x = new Float32Array(n), h = new Sv(sr, 900, .6), l = new Sv(sr, 7500, .55), b = new Sv(sr, 3000, .5), lo = new Sv(sr, 420, .6), g = new Sv(sr, 3800, .55), a = new Slow(sr, .5, q), a2 = new Slow(sr, 3, r); let c = 0; for (let i = 0; i < n; i++) { const z = r() * 2 - 1, m = 1 + .07 * a.next() + .04 * a2.next();
      h.run(z); l.run(h.h); b.run(z); lo.run(z); c *= .82; if (r() < 2600 / sr) c += (r() * 2 - 1) * (.25 + 1.1 * r() ** 4); g.run(c); x[i] = (l.l * .62 + b.p * .42 + lo.l * .30 + g.p * .55) * m; } return loop(x, sr); }); },
  // 屋外の残響（建物に囲まれた広場）: まばらな反射のあと、低い音ほど長く残る
  space(sr, s, dur = 2.6) { const r = rng(s), n = Math.round(sr * dur), x = new Float32Array(n), A = new Fil(sr); for (let i = 0; i < n; i++) { const t = i / sr, d = cl((t - .015) / .25, .03, 1);
    x[i] = A.run(r() < d * .6 ? r() * 2 - 1 : 0, 5200 * E(-t / .55) + 320, .6) * E(-t / .52) * (t < .012 ? 0 : 1); } return norm(x, .5); }
};

const make = (sr, k, s, ...a) => GEN[k](sr, 11 + s * 101 + k.length * 7, ...a);
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {      // 頼まれた音を 1 つずつ作る。急ぎ（hot）は列の先頭へ
  const Q = []; let on = 0; const next = () => { const q = Q.shift(); if (!q) { on = 0; return; } const [sr, id, ...a] = q, x = make(sr, ...a); self.postMessage([id, x], (Array.isArray(x) ? x : [x]).map(v => v.buffer)); setTimeout(next, 0); };
  self.onmessage = e => { const [sr, L, hot] = e.data, q = L.map(a => [sr, ...a]); if (hot) Q.unshift(...q); else Q.push(...q); if (!on) { on = 1; next(); } };
}

export class Sound {
  constructor({ ray, context } = {}) { this.ray = ray; this.c = context || null; this.q = []; this.live = []; this.buf = {}; this.pend = {}; this.ear = [0, 0, 0]; this.rt = [1, 0]; this.k = 1; this.n = 0;
    this._m = false; if (context) this.build(); }
  // 音を鳴らしてよいのは利用者の操作のあとだけなので、押したときに呼ぶ
  wake() { if (!this.c) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { this.c = new A({ latencyHint: 'interactive' }); } catch { return; } this.build(); this.warm();
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.c.suspend?.(); else if (this.k > 0) this.c.resume?.(); }); }
    if (this.c.state !== 'running' && this.k > 0) this.c.resume?.()?.catch?.(() => { }); }
  // 出口: 低すぎる音を切り、胸に来る帯域（bf）と、割れて裂ける帯域（mf）を足し、小さなスピーカーでも低音が分かるように倍音（ex）を作り、2 段で抑えて、最後の角を丸める。side = 爆発のほかの音（大きな爆発の間は下げる）
  // 1 段目の抑えは、効き始めを遅く（at）、戻りも遅く（re）する。大きな一撃が立ち、そのあとの音がしばらく小さく聞こえて、尾を引いて減っていく（戻りが速いと、一撃のあとも同じ大きさが続いて平らに聞こえる）
  static K = { hp: 30, sh: -6, shf: 58, body: 1, bf: 125, mb: 4, mf: 1600, ex: .25, th: -10, ra: 3, at: .03, re: 1.0, lim: -4, pre: .6, duck: .6, deb: .34, echo: .12, tail: .46 };
  build() {
    const c = this.c, K = Sound.K, G = v => { const g = c.createGain(); g.gain.value = v; return g; }, F = (t, f, q = .7, g = 0) => { const b = c.createBiquadFilter(); b.type = t; b.frequency.value = f;
      b.Q.value = q; if (g) b.gain.value = g; return b; }, W = f => { const w = c.createWaveShaper(), v = new Float32Array(1025); for (let i = 0; i < 1025; i++) v[i] = f(i / 512 - 1); w.curve = v; return w;
      }, C = (th, kn, ra, at, re) => { const k = c.createDynamicsCompressor(); k.threshold.value = th; k.knee.value = kn; k.ratio.value = ra; k.attack.value = at; k.release.value = re; return k; };
    this.in = G(1); this.side = G(1); this.side.connect(this.in); this.air = F('lowpass', 20000); const pre = G(K.pre);
      this.in.connect(this.air).connect(F('highpass', K.hp)).connect(F('lowshelf', K.shf, .7, K.sh)).connect(F('peaking', K.bf, .8, K.body)).connect(F('peaking', K.mf, .7, K.mb)).connect(pre);
      this.air.connect(F('lowpass', 105)).connect(F('lowpass', 105)).connect(G(2.6)).connect(W(x => Math.tanh(x * 3 + .35) - Math.tanh(.35))).connect(F('highpass', 85)).connect(F('lowpass',
      340)).connect(G(K.ex)).connect(pre);
    this.vol = G(1); this.out = G(this._m ? 0 : .9); this.a = C(K.th, 12, K.ra, K.at, K.re);
      pre.connect(this.a).connect(C(K.lim, 3, 20, .001, .09)).connect(W(x => Math.tanh(x * 1.15) / Math.tanh(1.15) * .96)).connect(this.vol).connect(this.out).connect(c.destination);
      this.rev = c.createConvolver(); const h = c.createBuffer(2, c.sampleRate * 2.6 | 0, c.sampleRate); [5, 6].forEach((s, i) => h.copyToChannel(GEN.space(c.sampleRate, s).subarray(0, h.length), i));
      this.rev.normalize = true; this.rev.buffer = h; this.rev.connect(G(.5)).connect(this.air);
  }
  duck(k) { const g = this.side.gain, h = this.c.currentTime; g.cancelScheduledValues(h); g.setTargetAtTime(1 - Sound.K.duck * k, h, .012); g.setTargetAtTime(1, h + .30 + .35 * k, .55); }
  // よく使う音を、別の糸（Worker）で先に作っておく。間に合わなかった音は、でき次第鳴らす（.5 秒より遅れたら鳴らさない）。Worker が使えなければ、その場で作る
  async warm() {
    if (!this.c || this.wk || this.nowk) return; const L = [['near', 0], ['far', 0], ['xcharge', 0], ['xhit', 0], ['xbeam', 0], ['xvoid', 0], ['xnuke', 0], ['near', 1], ['near', 2], ['gust', 0], ['glass', 0], ['glass', 1], ['glass', 2], ['pour', 0, .3, 3], ['pour', 1, .3, 3],
      ['far', 1], ['slam', 0], ['slam', 1], ['glass', 0, 260, 3], ['glass', 1, 260, 3], ['fire', 0], ['wood', 0, 1], ['wood', 1, 1], ['wood', 2, 1], ['leaves', 0], ['leaves', 1], ['beam', 0], ['charge', 0], ['shell', 0], ['roar', 0],
      ['rumble', 0], ['groan', 0], ['snap', 0], ['snap', 1], ['snap', 2], ['xsuck', 0], ['xstorm', 0], ['xrain', 0]]; for (const z of [.03, .07, .16, .4, .9]) for (let i = 0; i < 4; i++) L.push(['stone', i, z]);
    try { const w = this.wk = new Worker(new URL('./sound.js', import.meta.url), { type: 'module' }); w.onmessage = e => { const [id, x] = e.data, b = this.buf[id] ||= this.wrap(x), W = this.pend[id];
      if (W) { delete this.pend[id]; for (const o of W) this.begin(o, b); } }; w.onerror = () => { this.wk = null; this.nowk = true; this.pend = {}; };
      w.postMessage([this.c.sampleRate, L.map(q => [Sound.id(...q), ...q])]); } catch { this.nowk = true; this.wk = null; }
  }
  static id(k, s, ...a) { return k + s + '_' + a.join(); }
  wrap(x) { const X = Array.isArray(x) ? x : [x], b = this.c.createBuffer(X.length, X[0].length, this.c.sampleRate); X.forEach((v, i) => b.copyToChannel(v, i)); return b; }
  get(k, s, ...a) { const id = Sound.id(k, s, ...a), b = this.buf[id]; if (b) return b;
    if (this.wk) { if (!this.pend[id]) { this.pend[id] = []; this.wk.postMessage([this.c.sampleRate, [[id, k, s, ...a]], true]); } return { wait: id }; }
    return this.buf[id] = this.wrap(make(this.c.sampleRate, k, s, ...a)); }
  begin(o, b) { const h = this.c.currentTime; if (o.dead || (!o.lop && h - o.t0 > .5)) { o.dead = true; return; } o.s.buffer = b; const t = Math.max(h, o.t0); try { o.s.start(t, o.lo); } catch { o.dead = true;
    return; } if (!o.lop) o.end = t + b.duration / Math.max(.05, o.s.playbackRate.value) + .1; }
  get mute() { return this._m; } set mute(v) { this._m = !!v; this.out?.gain.setTargetAtTime(v ? 0 : .9, this.c.currentTime, .03); }
  stream() { if (!this.c) return null; if (!this.md) { this.md = this.c.createMediaStreamDestination(); this.vol.connect(this.md); } return this.md.stream; }
  dist(p) { return Math.hypot(p[0] - this.ear[0], p[1] - this.ear[1], p[2] - this.ear[2]); }
  // 1 つの音を置く。db = 10 m での大きさ（1 = 目いっぱい）。wet = 残響へ送る割合
  voice(b, p, { g = 1, rate = 1, wet = .25, ref = 10, lp = 1, at = 0, lo = 0, lop = false, far = 1, top = false, dk = null } = {}) {
    const c = this.c, d = this.dist(p), t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(), pn = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
      s.loop = lop; s.playbackRate.value = rate * this.slow(); f.type = 'lowpass'; f.Q.value = .5; const o = { s, f, v, pn, rate, g, ref, lp, wet, p: [...p], far, t0: t, end: lop ? 1e9 : t + 1, lop, lo };
    let q = s; if (dk) { q = c.createGain(); q.gain.setTargetAtTime(0, t + dk[0], dk[1]); s.connect(q); }      // dk = [何秒あとから, どれだけの速さで] 尾を絞る
    this.set(o, d, 0); q.connect(f).connect(v).connect(pn).connect(top ? this.in : this.side); if (wet > 0) { const w = c.createGain(); w.gain.value = wet * Math.min(2.2, 1 + d / 60);
      v.connect(w).connect(this.rev); o.w = w; } if (b.wait) this.pend[b.wait]?.push(o); else this.begin(o, b); s.onended = () => { o.dead = true; pn.disconnect(); v.disconnect(); }; this.live.push(o);
      return o;
  }
  gain(d, ref, far = 1) { return ref / (ref + Math.max(0, d - ref * .5) * far) * E(-d / 900); }
  set(o, d, tc) { const c = this.c, h = this.c.currentTime, fc = cl(20000 * E(-d / 210) * o.lp + 260, 120, 20000), dx = o.p[0] - this.ear[0], dy = o.p[1] - this.ear[1], l = Math.hypot(dx, dy) || 1,
    pan = cl((dx * this.rt[0] + dy * this.rt[1]) / l, -1, 1) * .82 * cl(d / 4, 0, 1), gn = o.g * this.gain(d, o.ref, o.far); if (tc) { o.f.frequency.setTargetAtTime(fc, h, tc);
    o.v.gain.setTargetAtTime(gn, h, tc); o.pn.pan?.setTargetAtTime(pan, h, tc); } else { o.f.frequency.value = fc; o.v.gain.value = gn; if (o.pn.pan) o.pn.pan.value = pan; } }
  slow() { return this.k >= .99 ? 1 : Math.max(.16, Math.pow(this.k, .62)); }                                                              // 時間を遅くすると、音も低くのびる
  // 演出の時間で w 秒あとに鳴らす。音の届く遅れもここで数える
  later(p, f, w = 0) { this.q.push({ w: w + this.dist(p) / C, f }); }
  update(dt, cam, k = 1) {
    if (cam) { const e = cam.matrixWorld.elements; this.ear = [e[12], e[13], e[14]]; const l = Math.hypot(e[0], e[1]) || 1; this.rt = [e[0] / l, e[1] / l]; } if (!this.c) { if (this.q.length) this.q.length = 0;
      return; }
    if (k !== this.k) { const z = this.k; this.k = k; if (k <= 0) { this.vol.gain.setTargetAtTime(0, this.c.currentTime, .02); clearTimeout(this.sp);
      this.sp = setTimeout(() => { if (this.k <= 0) this.c.suspend?.(); }, 90); } else { if (z <= 0) { this.c.resume?.(); this.vol.gain.setTargetAtTime(1, this.c.currentTime, .03); }
      for (const o of this.live) o.s.playbackRate.setTargetAtTime(o.rate * this.slow(), this.c.currentTime, .05); } }
    if (this.q.length) { const Q = this.q; this.q = []; for (const e of Q) if ((e.w -= dt) <= 0) e.f(); else this.q.push(e); } this.n = (this.n + 1) % 6;
      if (this.live.length && !this.n) { const h = this.c.currentTime; this.live = this.live.filter(o => !o.dead && h < o.end + 2);
      for (const o of this.live) if (o.lop || o.far !== 1) this.set(o, this.dist(o.p), .06); }
  }
  room(n) { return this.live.length < n; }                                                                                                  // 同時に鳴らす数の上限
  boom({ p, power = 1, delay = 0, seed = 0, mass = false }) {
    if (!this.c) return; p = [...p]; this.later(p, () => {
      // 核爆発と同じ時に鳴る小さな爆発は、奥に退かせる（重ねると濁り、抑えが働いて平らに割れるため）
      if (power < 9 && this.c.currentTime < (this.hug || 0)) { const w = Math.sqrt(power), d = this.dist(p); if (this.room(30)) this.voice(this.get('far', (seed >>> 0) % 2), p, { g: .34 * w * cl(.5 + d / 120, 0, 1), rate: .85, ref: 40 * w, wet: .3, lp: .5 }); return; }
      if (power < 9 && this.c.currentTime < (this.big || 0)) power *= .16;      // 核爆発のあとに棟が落ちる音は、余韻より前に出さない
      const K = Sound.K, d = this.dist(p), w = Math.sqrt(power), kn = cl(1.25 - d / 130, 0, 1), i = (seed >>> 0) % 3, rate = cl(1.18 - .20 * w, .62, 1.35) * (.95 + (seed * 37 % 10) * .01),
        loud = this.gain(d, 40 * w) * w; if (loud > .25) this.duck(cl(loud, 0, 1));
        if (mass) { this.voice(this.get('slam', i % 2), p, { g: 1.35 * w, rate: cl(1.22 - .14 * w, .8, 1.1), ref: 55 * w, wet: .22, lp: 1.6, top: true }); return; }      // 棟が落ちた音
        // 隕石などの大きな一撃は、長く轟く専用の音で
        if (power >= 2.5) { this.voice(this.get('xnuke', 0), p, { g: 1.0 * Math.sqrt(power / 3), rate: 1.24, ref: 110, wet: .06, lp: 1.9, top: true, dk: [1.1, 1.5] }); this.dip(.30, 1.3); if (d < 13 * w) this.daze(cl(1.3 - d / (13 * w), 0, 1)); return; }
        if (kn > .02) this.voice(this.get('near', i), p, { g: 3.2 * w * kn, rate, ref: 40 * w, wet: .05, lp: 1.3, top: true });
        this.voice(this.get('far', i % 2), p, { g: 1.25 * w * cl(.35 + d / 120, 0, 1.1) * K.tail, rate: rate * .95, ref: 60 * w, wet: .10, lp: .7, top: true });
        if (d < 60 * w) this.voice(this.get('gust', 0), p, { g: .5 * w * cl(1 - d / (60 * w), 0, 1), ref: 14, wet: .1, at: .02 });
      this.echo(p, d, w, i); if (d < 13 * w) this.daze(cl(1.3 - d / (13 * w), 0, 1));
    }, delay);
  }
  // 発破の 1 発（柱の根もとの火薬）。棟が落ちる音より小さく、乾いた音
  snap({ p, power = .3, delay = 0 }) { if (!this.c) return; p = [...p];
    this.later(p, () => { if (!this.room(34)) return; const w = Math.sqrt(power), i = this.n % 3; this.voice(this.get('snap', i), p, { g: 1.1 * w, rate: 1.08 - .2 * w + i * .05, ref: 26, wet: .14 });
    if (this.n % 2 === 0) this.voice(this.get('far', i % 2), p, { g: .3 * w, rate: 1.15, ref: 30, wet: .12, lp: .6 }); }, delay); }
  // 近くの壁からの反響: 耳のまわりの 8 方向を調べ、壁までの回り道のぶん遅らせて、こもった音を返す
  echo(p, d, w, i) { if (!this.ray) return; const [x, y, z] = this.ear, L = [];
    for (let a = 0; a < 8; a++) { const u = a * Math.PI / 4 + .3, h = this.ray({ x, y, z: z + 1.5 }, { x: Math.cos(u), y: Math.sin(u), z: .03 }, 190); if (!h || h.tree || h.t < 7) continue;
    const q = [x + Math.cos(u) * h.t, y + Math.sin(u) * h.t, z], l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) + h.t; if (l - d > 12) L.push([l - d, q, l, h.t]); } L.sort((a, b) => a[0] - b[0]);
    for (const [e, q, l, a] of L.slice(0, 2)) this.voice(this.get('far', i % 2), q, { g: Sound.K.echo * w, rate: 1.05, ref: 40 * w * a / l, wet: .08, lp: .5, at: e / C / Math.max(.2, this.slow()) }); }
  // すぐ近くの爆発のあと、耳が遠くなって、かん高く鳴る
  daze(k) { const f = this.air.frequency, h = this.c.currentTime; f.cancelScheduledValues(h); f.setValueAtTime(Math.min(f.value, 20000), h); f.linearRampToValueAtTime(20000 - 19300 * Math.sqrt(k), h + .05);
    f.setTargetAtTime(20000, h + .5 + 1.6 * k, .9); const o = this.c.createOscillator(), g = this.c.createGain(); o.frequency.value = 4150; g.gain.setValueAtTime(0, h);
    g.gain.linearRampToValueAtTime(.022 * k, h + .2); g.gain.setTargetAtTime(0, h + .7 + k * 1.5, .7); o.connect(g).connect(this.vol); o.start(h); o.stop(h + 6); }
  // がれき。m = 重さ kg、v = 当たる速さ m/s、mat = 'conc'|'glass'|'wood'|'steel'|'soil'、n = 続けて落ちる数（多いとまとめた音）
  rubble({ p, m = 5, v = 4, mat = 'conc', n = 1, delay = 0 }) {
    if (!this.c || (!this.room(26) && n < 8)) return; p = [...p]; if (n < 2 && m * v * v < .4 * this.dist(p)) return;
      this.later(p, () => { if (!this.room(30)) return; const s = this.n + this.live.length, a = cl(Math.cbrt(m / 2300), .02, 1.2), e = cl(Math.sqrt(m) * v / 90, .04, 1.4);
      if (mat === 'glass') return this.voice(this.get('glass', s % 3, 22, .8), p, { g: .5 * cl(e * 3, .1, .8), rate: 1 + s % 5 * .07, ref: 7, wet: .15 });
        if (mat === 'wood') return this.voice(this.get('wood', s % 3, .4), p, { g: .6 * cl(e * 2, .1, 1), rate: cl(1.4 - a, .6, 1.4), ref: 9, wet: .2 });
        if (n > 7) return this.voice(this.get('pour', s % 2, .3, 3), p, { g: cl(.25 + e * .6, .1, 1.1) * Sound.K.deb, rate: cl(1.25 - a * .6, .55, 1.3), ref: 14 + a * 20, wet: .3 });
      const c = [.03, .07, .16, .4, .9], i = c.findIndex(q => a < q * 1.6), z = c[i < 0 ? 4 : i];
        this.voice(this.get('stone', s % 4, z), p, { g: cl(e * 1.1, .05, 1.3) * (mat === 'soil' ? .6 : 1) * Sound.K.deb, rate: cl(z / a, .6, 1.5) * (mat === 'steel' ? 1.7 : 1), lp: mat === 'soil' ? .15 : 1,
        ref: 8 + a * 22, wet: .25 }); }, delay);
  }
  glass({ p, n = 1, power = 1, delay = 0 }) { if (!this.c) return; p = [...p];
    this.later(p, () => { if (this.room(32)) this.voice(n > 6 ? this.get('glass', this.n % 2, 260, 3) : this.get('glass', (this.n + n) % 3), p, { g: cl(.35 + .12 * Math.sqrt(n), .2, 1) * power,
    rate: .92 + this.n * .05, ref: 11 + n * .6, wet: .22 }); }, delay); }
  crack({ p, size = 1, mat = 'wood', delay = 0 }) { if (!this.c) return; p = [...p];
    this.later(p, () => { if (!this.room(32)) return; if (mat === 'wood') { this.voice(this.get('wood', this.n % 3, 1), p, { g: .9 * size, rate: cl(1.3 - size * .4, .5, 1.4), ref: 16, wet: .3 });
    this.voice(this.get('leaves', this.n % 2), p, { g: .4 * size, ref: 10, wet: .1, at: .12 }); } else this.voice(this.get('stone', this.n % 4, .4), p, { g: .8 * size, rate: 1.25, ref: 14, wet: .35 });
    }, delay); }
  leaves({ p, size = 1, delay = 0 }) { if (!this.c) return; p = [...p];
    this.later(p, () => { if (this.room(30)) this.voice(this.get('leaves', this.n % 2), p, { g: .55 * size, rate: cl(1.2 - size * .25, .6, 1.3), ref: 11, wet: .15 }); }, delay); }
  whoosh({ p, kind = 'shell', power = 1, delay = 0 }) { if (!this.c) return; p = [...p]; this.q.push({ w: delay, f: () => this.voice(this.get(kind, 0), p, { g: .8 * power, ref: 25, wet: .15 }) }); }
  // ── 放射熱線 ──
  charge({ p }) { if (!this.c) return; this.voice(this.get('xcharge', 0), [...p], { g: .62, ref: 40, wet: .12, top: true }); }
  blaze({ p }) { if (!this.c) return this.hold('xbeam', p, {}); this.voice(this.get('xhit', 0), [...p], { g: 1.25, ref: 40, wet: .28, top: true }); this.dip(.45, 1.2); return this.hold('xbeam', p, { must: 1, g: .80, ref: 40, wet: .22 }, .03); }
  // 閃光のあとの空白。まわりの音を引かせる
  hush({ p, t = 1.75 }) { if (!this.c) return; this.dip(.10, t); this.voice(this.get('xvoid', 0), [...p], { g: .30, ref: 60, wet: .2, top: true }); }
  dip(v, t) { const g = this.side.gain, h = this.c.currentTime; g.cancelScheduledValues(h); g.setTargetAtTime(v, h, .02); g.setTargetAtTime(1, h + t, .8); }
  nuke({ p, power = 5 }) { if (!this.c) return; p = [...p]; this.hug = this.c.currentTime + this.dist(p) / C + 1.8; this.big = this.hug + 28; this.later(p, () => { const w = Math.sqrt(power / 5), d = this.dist(p), h = this.c.currentTime; this.hug = h + 1.8; this.big = h + 30; { const s = this.side.gain; s.cancelScheduledValues(h); s.setTargetAtTime(.10, h, .015); s.setTargetAtTime(.34, h + 2.0, 1.2); s.setTargetAtTime(1, h + 30, 6); }
    this.voice(this.get('xnuke', 0), p, { g: 1.15 * w, ref: 190 * w, wet: .08, lp: 2.2, top: true }); if (d < 90 * w) { const k = 1 - d / (90 * w), f = this.air.frequency; f.cancelScheduledValues(h); f.setValueAtTime(20000, h + 1.1); f.linearRampToValueAtTime(20000 - 17600 * Math.sqrt(k), h + 1.9); f.setTargetAtTime(20000, h + 3.2, 1.3); } }); }
  suck({ p }) { if (!this.c) return; this.voice(this.get('xsuck', 0), [...p], { g: .95, ref: 130, wet: .2, lp: 2.4, top: true }); }
  storm({ p }) { return this.hold('xstorm', p, { must: 1, g: .30, ref: 150, wet: .1, lp: 2 }, 2.5); }
  rain() { const v = this.hold('xrain', this.ear, { must: 1, g: .20, ref: 40, wet: .05, lp: 4 }, .6); return { ...v, power: k => { v.move(this.ear); v.power(k); } }; }
  wind({ p, power = 1, delay = 0 }) { if (!this.c) return; p = [...p]; this.later(p, () => this.voice(this.get('gust', 0), p, { g: .7 * power, ref: 20, wet: .1 }), delay); }
  // 続く音
  hold(k, p, o, tin = .15) { const N = { move() { }, power() { }, stop() { } }; if (!this.c || !o.must && !this.room(34)) return N;
    const v = this.voice(this.get(k, 0), p, { ...o, g: 0, lop: true, lo: this.n * .37 }), S = this; let g = o.g; v.g = g; v.v.gain.value = 0; S.set(v, S.dist(p), tin);
    return { move(q) { v.p = [...q]; }, power(x) { v.g = g * x; S.set(v, S.dist(v.p), .08); }, stop(t = .4) { if (v.dead) return; v.g = 0; v.lop = false; const h = S.c.currentTime;
    v.v.gain.cancelScheduledValues(h); v.v.gain.setTargetAtTime(0, h, t / 3); try { v.s.stop(h + t * 2); } catch { } v.end = h + t * 2; } }; }
  fire({ p, r = 1 }) { return this.hold('fire', p, { g: 4.6 * cl(.22 + r * .16, .1, 1), rate: cl(1.25 - r * .09, .6, 1.3), ref: 5 + r * 2, wet: .12 }, .5); }
  beam({ p }) { if (this.c) this.voice(this.get('xhit', 0), [...p], { g: .42, rate: 1.6, ref: 40, wet: .3, top: true }); return this.hold('beam', p, { must: 1, g: .62, ref: 40, wet: .22 }, .04); }
  rumble({ p, power = 1 }) { if (this.c && this.c.currentTime < (this.big || 0)) power *= .22; return this.hold('rumble', p, { g: 1.1 * power, ref: 400, wet: .1 }, .5); }
  meteor({ p }) { return this.hold('roar', p, { g: 1.3, ref: 60, wet: .3 }, .3); }
  groan({ p, power = 1 }) { return this.hold('groan', p, { g: .7 * power, ref: 25, wet: .4 }, .4); }
  // 鳴っている音を全部やめる
  stop() { this.q.length = 0; this.hug = this.big = 0; if (!this.c) return; const h = this.c.currentTime; for (const o of this.live) { if (o.keep) continue; /* 乗り物の続く音は残す */ o.v.gain.cancelScheduledValues(h); o.v.gain.setTargetAtTime(0, h, .04);
    try { o.s.stop(h + .3); } catch { } } this.live = this.live.filter(o => o.keep && !o.dead); this.air.frequency.cancelScheduledValues(h); this.air.frequency.setTargetAtTime(20000, h, .05); this.side.gain.cancelScheduledValues(h);
    this.side.gain.setTargetAtTime(1, h, .05); }
}
