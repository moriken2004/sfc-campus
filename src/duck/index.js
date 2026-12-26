// 鴨池のカモ。game.js が、池に近づいたときに読みこむ（遠いあいだは何もしない）
//   const d = await load({ R, S, map, quality });  毎コマ d.update(dt, cam, P)  描く前に d.draw(cam)  大きな音 d.bang([x, y])
//   群れの動き flock.js・波としぶき water.js・声 voice.js・体 body.js
import { U } from '../uber.js';
import { loadDucks, Bodies } from './body.js';
import { Flock, edge, rng } from './flock.js';
import { Water } from './water.js';
import { Voice } from './voice.js';

// 棟と木のいちばん高い所を、3 m のます目にしておく（飛ぶ道を選ぶため）。まわりのます目 1 つぶん広げる。構内の外は、林の高さとみなす
const half = h => { const e = h >> 10 & 31, m = h & 1023; return (h >> 15 ? -1 : 1) * (e ? 2 ** (e - 25) * (1024 + m) : m * 2 ** -24); };
function heights(map) {
  const im = U.uTop.value.image, [bx, by, bw, bh] = U.uTopBox.value.toArray(), C = 3, nx = Math.ceil(bw / C), ny = Math.ceil(bh / C), A = new Float32Array(nx * ny).fill(-50), D = im.data, half1 = D instanceof Uint16Array ? half : v => v, sx = im.width / bw, sy = im.height / bh;
  for (let j = 0; j < im.height; j += 2) { const b = Math.min(ny - 1, j / sy / C | 0) * nx; for (let i = 0; i < im.width; i += 2) { const k = b + Math.min(nx - 1, i / sx / C | 0), z = half1(D[j * im.width + i]); if (z > A[k] && z < 90) A[k] = z; } }
  // 屋上の柱やアンテナのような細い物は、上の表に写らない。当たり判定の三角形の頂点でも測る
  const F = map.col.F, nF = map.col.n1 * 9; for (let k = 0; k < nF; k += 3) { const i = (F[k] - bx) / C | 0, j = (F[k + 1] - by) / C | 0; if (i < 0 || j < 0 || i >= nx || j >= ny) continue; const q = j * nx + i, z = F[k + 2]; if (z > A[q] && z < 120) A[q] = z; }
  const V = map.veg, I = V?.I; if (I) for (let i = 0; i < V.M; i++) { const o = i * 8, v = V.V[I[o + 6]]; if (!v) continue; const x = I[o] - bx, y = I[o + 1] - by, z = I[o + 2] + v.real[0] * I[o + 5], r = v.real[1] * I[o + 4]; for (let b = Math.max(0, (y - r) / C | 0); b <= Math.min(ny - 1, (y + r) / C | 0); b++) for (let a = Math.max(0, (x - r) / C | 0); a <= Math.min(nx - 1, (x + r) / C | 0); a++) if (z > A[b * nx + a]) A[b * nx + a] = z; }
  const B = new Float32Array(A.length); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let m = -50; for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) m = Math.max(m, A[b * nx + a]); B[j * nx + i] = m; }
  return (x, y) => { const i = (x - bx) / C, j = (y - by) / C; return i < 0 || j < 0 || i >= nx || j >= ny ? 22 : B[(j | 0) * nx + (i | 0)]; };
}
// 池の水面の高さ。ふだんは映り込み（map.js の mirror）が入れるが、軽い画質では映り込みを用意せず −99 のままなので、水の形から求める（いちばん点の多い高さ）
function level(S) { if (U.uPoolZ.value > -90) return; let o = null; S.traverse(q => { if (q.userData.c?.n === 'site_water') o ||= q;      // 中高のプールにも水面がある
  }); if (!o) throw new Error('池の水面が見つからない'); const p = o.geometry.attributes.position, n = {}; for (let i = 0; i < p.count; i++) { const z = (p.array[i * 4 + 2] * o.scale.z + o.position.z).toFixed(2); n[z] = (n[z] || 0) + 1; } U.uPoolZ.value = +Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]; }
const rest = () => new Promise(r => setTimeout(r, 30));

export async function load({ R, S, map, cam, quality = 'high', base = './data/' }) {
  const t0 = performance.now(), data = await loadDucks(base), tm = {}, clock = async (k, f) => { await rest(); const t = performance.now(), v = f(); tm[k] = +(performance.now() - t).toFixed(1); return v; }; const high = await clock('高さの表', () => heights(map)); await rest();
  // ヨシの株と、水位を測る柱
  level(S); const avoid = []; S.traverse(o => { if (o.isInstancedMesh && /^f_(reed|gauge)/.test(o.name)) { const c = o.userData.c?.inst || [], r = /gauge/.test(o.name) ? .45 : .95; for (const [x, y] of c) if (x > -140 && x < -22 && y > -172 && y < -100) avoid.push([x, y, r]); } });
  const n = quality === 'low' ? 12 : 22, zw = U.uPoolZ.value, water = new Water(R, S, { quality, n }), voice = new Voice(), body = new Bodies(data, { n, quality }), root = body.root; root.name ||= 'ducks'; root.visible = false; S.add(root);
  // 描く計算の用意を先に済ませる（はじめて写るコマで止まらないように）。本番と同じ、線形の値で受ける描画面を差しておく
  { let w = null; await clock('描く用意', () => { const q = R.getRenderTarget(); R.setRenderTarget(window.post ? water.rt : null); try { w = R.compileAsync(root, cam, S); R.compile(water.spray, cam, S); R.setRenderTarget(water.rt); R.compile(water.S, water.cam); } finally { R.setRenderTarget(q); } }); await Promise.race([w, new Promise(r => setTimeout(r, 5000))]).catch(() => { }); }
  const floor = (x, y) => { const q = map.col.floor(x, y, zw + 2.2, 5); return q ? q.z : null; }, out = { trail: (...a) => water.trail(...a), ring: (...a) => water.ring(...a), foam: (...a) => water.foam(...a), drops: (...a) => water.drops(...a), say: (...a) => voice.say(...a) }; let flock = null, key = '', seed = (Date.now() / 1000 | 0) % 9973, last = null, out_ = 0, sp = 0;
  const cast = () => { const s = map.state.season || 'summer', k = s === 'summer' ? 'summer' : 'winter'; if (k === key) return; key = k; for (let i = 0; i < n; i++) { body.hide(i); water.trail(i, 0, 0, 0, -1, 1, 0); water.tr[i].L.length = 0; } flock = me.flock = new Flock({ zw, high, floor, avoid, n: quality === 'low' ? (k === 'summer' ? 7 : 11) : 22, winter: k === 'winter', seed: seed++, out }); };
  const me = { tm, water, voice, body, root, high, edge, get flock() { return flock; }, set flock(v) { flock = v; }, get near() { return flock?.near ?? 1e9; }, seed(v) { seed = v; key = ''; cast(); }, bang(p) { if (flock && root.visible && p) flock.bang(p); },
    update(dt, cam, P) {
      const p = P.p, ds = Math.max(0, -edge(p.x, p.y)), c = cam.position, dc = Math.max(0, -edge(c.x, c.y)); me.d = ds; if (Math.min(ds, dc) > (root.visible ? 165 : 145)) { if (root.visible) { root.visible = false; water.still(); } out_ += dt; if (out_ > 45 && flock) for (const g of flock.G) if (g.st !== 'home') { g.st = 'home'; flock.place(g); for (const d of g.D) flock.show(d, 0); } return; }
      out_ = 0; cast(); root.visible = true; const st = map.state, h = st.hour ?? 12; flock.night = !!U.uNite.value && U.uNite.value > .9 || h < 4.8 || h > (key === 'summer' ? 19.6 : 17.7); flock.wind = U.uWind.value; flock.cam = c;
      if (!(dt > 0)) { body.update(0, cam); return; } const v = last ? Math.hypot(p.x - last[0], p.y - last[1], p.z - last[2]) / dt : 0; last = [p.x, p.y, p.z]; sp += ((v > 60 ? 0 : v) - sp) * Math.min(1, dt * 6);
      water.update(dt); flock.step(dt, { x: p.x, y: p.y, z: p.z + (P.fly ? 0 : .9), v: sp, fly: P.fly, d: ds }); voice.update(cam, me.speed ?? 1);
      for (const d of flock.D) d.st === 'gone' || d.x > 9e3 ? body.hide(d.i) : body.set(d.i, d.pose); body.update(dt, cam);
    },
    draw(cam) { if (root.visible) water.draw(cam, Math.max(0, -edge(cam.position.x, cam.position.y))); },
    dispose() { water.dispose(); voice.dispose(); root.removeFromParent(); }
  };
  cast(); tm['全部'] = Math.round(performance.now() - t0); return me;
}
