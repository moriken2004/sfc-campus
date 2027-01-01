// 構内の地図を読み込む。ほかの Three.js のゲームからは  const map = await loadMap(renderer, scene); map.set({season:'spring'|'summer'|'autumn'|'winter'|'snow', weather:'clear'|'cloud'|'rain'|'snow'|'fog', hour:0..24});  map.update(dt, camera)
// 座標は z が上、x がほぼ東、y がほぼ北（m）
import * as T from '../lib/three.module.min.js';
import { uber, U, plain } from './uber.js';
import { Sky } from './sky.js';
import { Collider, SPARE } from './collide.js';
import { Far } from './far.js';
import { Veg } from './veg.js';
import { Green } from './green.js';
import { Fall } from './fall.js';
import { Glow } from './glow.js';
import { Crowd } from './crowd.js';

// 読み込みに失敗したら 3 回までやり直す
export const again = async (f, n = 3) => { for (let i = 1; ; i++) try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise(r => setTimeout(r, 250 * i)); } };
const free = t => { t.onUpdate = () => { const i = t.image; if (i?.src !== undefined || i?.close) { t.source.data = { width: i.width, height: i.height }; i.close?.(); } t.onUpdate = null; }; return t; };      // GPU へ送り終えた絵の控えを手放す
let gpu = null; T.TextureLoader.prototype.loadAsync = function (u, p) { return gpu && !slim.on ? lmTex(gpu, u) : again(() => new Promise((ok, no) => this.load(u, ok, p, () => no(new Error('読み込めない: ' + u))))).then(t => slim.on ? free(t) : t); };      // 電話では、開いた絵をためない（記憶が足りなくなる）
export const slim = { on: false };      // 電話では、GPU へ送り終えた絵の控えを手放す
export const gunzip = (url, on) => again(() => gunzip1(url, on));
const gunzip1 = async (url, on) => { const r = await fetch(url, on ? { priority: 'high' } : undefined); if (!r.ok) throw new Error(url + ' ' + r.status); const n = +r.headers.get('content-length') || 0; let got = 0; const st = r.body.pipeThrough(new TransformStream({ transform(c, q) { got += c.length; on && on(got, n); q.enqueue(c); } })); return new Response(st.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(unpack); };
// 並べ替えて小さくしたデータ（*.p.gz）を元へ戻す: 1 高さの地図（左と上からの予測との差） 2 桁ごと 3 12 バイトの部品（先の 3 つは前との差）
export function unpack(b) {
  if (b.byteLength < 20) return b; const [m, k, w, n, len] = new Int32Array(b, 0, 5); if (m !== 0x31515153) return b; const s = new Uint8Array(b, 20), o = new Uint8Array(len), a = new Uint16Array(o.buffer, 0, len >> 1), Z = (i, h) => { const z = s[i] | s[h] << 8; return z >>> 1 ^ -(z & 1); };
  if (k === 1) { const t = w * n; for (let i = 0, y = 0; y < n; y++) for (let x = 0; x < w; x++, i++) a[i] = Z(i, t + i) + (x ? y ? a[i - 1] + a[i - w] - a[i - w - 1] : a[i - 1] : y ? a[i - w] : 0); return o.buffer; }
  let j = 0; if (k === 3) for (; j < 3; j++) { let v = 0; for (let i = 0, p = j; i < n; i++, p += w / 2) { v += Z(2 * j * n + i, (2 * j + 1) * n + i); a[p] = v; } }
  for (j *= 2; j < w; j++) for (let i = 0, p = j, q = j * n; i < n; i++, p += w) o[p] = s[q + i]; o.set(s.subarray(w * n), w * n); return o.buffer;
}
// 小さく詰めた形のデータ（campus.p.gz。tools/web_squeeze.py）を、GPU にそのまま渡せる並びへ戻す
export function unsqueeze(b, J) {
  const [, N, K, w3, w7, len] = new Int32Array(b, 0, 6), s = new Uint8Array(b, 24), out = new ArrayBuffer(len), e0 = 21 * N, big = new Uint32Array(b, 24 + (e0 + K + 3 & ~3)); let e = e0, g = 0;
  for (const c of J.chunks) {
    const n = c.vn, v = c.v, b0 = v * J.stride, P = new Int16Array(out, b0, n * 4), Q = new Int8Array(out, b0 + n * 8, n * 4), M = new Uint16Array(out, b0 + n * 12, n * 2), A = new Uint16Array(out, b0 + n * 16, n * 2), L = new Uint16Array(out, b0 + n * 20, n * 2);
    const col = (j, a, k, o) => { const lo = 2 * j * N + v, hi = lo + N; let x = 0; for (let i = 0; i < n; i++, o += k) { const z = s[lo + i] | s[hi + i] << 8; x += z >>> 1 ^ -(z & 1); a[o] = x; } };
    for (let k = 0; k < 3; k++) col(k, P, 4, k); for (let k = 0; k < 2; k++) { col(3 + k, M, 2, k); col(5 + k, A, 2, k); col(7 + k, L, 2, k); } for (let i = 0; i < n; i++) { P[i * 4 + 3] = w3; Q[i * 4 + 3] = w7; }
    for (let k = 0; k < 3; k++) { const p = (18 + k) * N + v; let x = 0; for (let i = 0; i < n; i++) { x += s[p + i]; Q[i * 4 + k] = x; } }
    const I = c.wide ? new Uint32Array(out, J.ioff + c.i, c.inn) : new Uint16Array(out, J.ioff + c.i, c.inn); let top = 0; for (let i = 0; i < c.inn; i++) { let d = s[e++]; if (d === 255) d = big[g++]; I[i] = top - d; if (!d) top++; }
  } return out;
}
const img = u => again(() => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('読み込めない: ' + u)); i.src = u; }));

async function layers(base, names, px) {     // 画像を重ねた 1 枚の配列にする
  const a = new Uint8Array(px * px * 4 * names.length), c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < names.length; i++) { if (names[i] === 'flat') { a.fill(127, i * px * px * 4, (i + 1) * px * px * 4); continue; } g.drawImage(await img(`${base}detail_${names[i]}.jpg`), 0, 0, px, px); a.set(g.getImageData(0, 0, px, px).data, i * px * px * 4); }
  const t = new T.DataArrayTexture(a, px, px, names.length); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// only: ['omega', 'site'] のように書くと、その名前で始まる区画だけを読む（試し用に早く開く）
// 地面に積もった花びら（春）と落ち葉（秋）の地図: 木の下とその風下ほど多い。屋根のある所は抜く。uber.js の uSea の所で使う
const LIT = {};
async function litter(sea, veg, base) {
  if (LIT[sea] !== undefined) return LIT[sea]; const sp = sea === 'spring', ok = veg.names.map(n => (sp ? ['sakura'] : ['keyaki', 'nankinhaze', 'momiji', 'sakura', 'yamaboshi', 'shinanoki', 'konara', 'konara_f', 'katsura', 'zoki']).includes(n.replace(/_z$/, ''))), B = { x: -350, y: -425, z: 490, w: 700 }, W = 720, k = W / B.z, H = Math.round(B.w * k), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), I = veg.I, X = x => (x - B.x) * k, Y = y => H - (y - B.y) * k;
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < I.length; i += 8) { if (!ok[I[i + 6] >> 1]) continue; const R = (veg.V[I[i + 6]]?.real?.[1] || 3) * I[i + 5], r = R * (sp ? 2.3 : 1.9) * k, x = X(I[i] + R * .35), y = Y(I[i + 1] - R * .25), g = c.createRadialGradient(x, y, 0, x, y, r), a = sp ? .62 : .42; g.addColorStop(0, `rgba(255,0,0,${a})`); g.addColorStop(.45, `rgba(255,0,0,${a * .7})`); g.addColorStop(1, 'rgba(255,0,0,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); const q = r * 1.9, w = c.createRadialGradient(x, y, 0, x, y, q); w.addColorStop(0, 'rgba(0,255,0,.45)'); w.addColorStop(1, 'rgba(0,255,0,0)'); c.fillStyle = w; c.fillRect(x - q, y - q, 2 * q, 2 * q); }      // 赤 = 地面、緑 = 池に浮く分（風で広く散る）
  c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'; const J = await fetch(base + 'fx/bldg.json').then(r => r.json()).catch(() => ({}));
  for (const L of Object.values(J)) if (Array.isArray(L)) for (const p of L) { if (!p?.c || p.only === 'fall') continue; c.save(); c.translate(X(p.c[0]), Y(p.c[1])); c.rotate(-(p.a || 0) * Math.PI / 180); if (p.R) { c.beginPath(); c.arc(0, 0, p.R * k, 0, 7); c.fill(); } else if (p.h) c.fillRect(-p.h[0] * k, -p.h[1] * k, 2 * p.h[0] * k, 2 * p.h[1] * k); c.restore(); }
  const t = new T.CanvasTexture(cv); t.colorSpace = T.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = T.LinearFilter; return LIT[sea] = t; }

const mark = n => performance.mark(n);      // 読み込みの段の印（tools/linkwait.mjs が読む）
const SEA = { spring: [4, 4, [1.62, 1.10, 1.42], .6], autumn: [11, 26, [1.55, 1.04, 1.32], .4], summer: [7, 25, [1, 1, 1], 0], winter: [1, 25, [1.75, 1.10, 1.55], 1] }, when = s => { const [mo, da] = SEA[s.season] || SEA.winter; return { month: s.month ?? mo, day: s.day ?? da, hour: s.hour ?? 10.5, weather: s.weather ?? 'clear' }; };      // 季節 → 日付・草の色・冬の度合い
export async function loadMap(renderer, scene, { base = './data/', onProgress, quality = 'high', lite = 0, only = null, state = null, onSky = null } = {}) {
  slim.on = quality === 'low'; gpu = renderer;
  const tl = new T.TextureLoader(), js = u => fetch(base + u).then(r => r.ok ? r.json() : null).catch(() => null), sq = gunzip(base + 'campus.p.gz', onProgress), tp = gunzip(base + 'top.p.gz'), jt = js('top.json'), jk = js('sky.json'), gp = tl.loadAsync(base + 'grime.jpg'), sp = js('solid.json'), bp = js('bound.json'), J = await again(async () => (await fetch(base + 'campus.json')).json()), all = { ...J }, dp = layers(base, J.kinds, quality === 'low' ? 256 : 512), lm = light(renderer, base, J.light, lite), sj = await jk, tj = await jt; U.uTopBox.value.set(...tj.box);      // 草は、この枠を見て高さを決める
  const root = new T.Group(); root.name = 'campus'; scene.add(root); const mats = {}, col = new Collider(), FLOOR = { omega: [.8, 3.9], alpha: [2.35, 3.9], mu: [2.2, 3.8], hosp: [-9.95, 4.08], chukou: [1.95, 4], shop: [-12.18, 3.8], post: [-13, 4.2] };
  if (only) J.chunks = J.chunks.filter(c => only.some(k => c.n === k || c.n.startsWith(k + '_'))); const pics = J.chunks.some(c => c.how === 'pic') && tl.loadAsync(base + 'pics.webp').then(t => { t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; U.uPics.value = t; }).catch(() => null); const mesh = {}, solid = c => c.inst ? c.how !== 'net' && c.how !== 'pic' && !/^f_(kaya|yabu|reed|fanbank|fall|sap|manhole|mhole|cover|pit_cover)/.test(c.n) : c.how !== 'water' && c.how !== 'pic';      // 草むら・落ち枝・平らなふたは当たらない
  const mat = (c, inst) => { const b = c.n.split('_')[0], k = `${c.how}|${c.lm}|${inst ? c.n : c.uo.join() + c.us}|`; const f = FLOOR[b] || [2.2, 3.7]; return uber({ uv: new T.Vector3(c.uo[0], c.uo[1], c.us), lm: c.lm >= 0 ? lm.b[c.lm] : null, glass: c.how === 'glass', water: c.how === 'water', clear: c.how === 'clear', net: c.how === 'net', pic: c.how === 'pic', side: c.how === 'net' ? T.DoubleSide : T.FrontSide, floor: new T.Vector4(f[0], f[1], 5.4, 6.5) }); };
  const MT = new Map(J.chunks.map(c => [c, mat(c, c.inst)])), veg = new Veg(renderer, scene, gunzip, base, quality), green = new Green(renderer, scene, gunzip, base, quality), vp = veg.load(), gn = green.load(), dark = c => c.how !== 'water' && c.how !== 'clear' && c.how !== 'pic', fj = new Far(renderer, scene, gunzip, base, quality);
  for (const p of [vp, gn, sq, tp, dp, gp]) p.catch(() => { });      // 失敗は、下で待つ所で知らせる
  const sky = new Sky(renderer, scene, base, sj); const S = sky.sun, px = lite ? 1024 : quality === 'low' ? 2048 : 4096; S.castShadow = true; S.shadow.mapSize.set(px, px); S.shadow.bias = -.0004; S.shadow.normalBias = quality === 'low' ? .22 : .13; S.shadow.radius = 1.5; S.shadow.autoUpdate = false; const D = {}, rt1 = new T.WebGLRenderTarget(1, 1);
  if (state && renderer.extensions.has('KHR_parallel_shader_compile')) { try { await sky.set(when(state)); const g = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(9), 3)).setAttribute('normal', new T.BufferAttribute(new Int8Array(12), 4, true)), L = J.chunks.map(c => { const o = c.inst ? new T.InstancedMesh(g, MT.get(c), 1) : new T.Mesh(g, MT.get(c)); o.castShadow = dark(c); o.receiveShadow = true; return o; }); const c0 = new T.PerspectiveCamera(), all = L => { cook(renderer, scene, rt1, D, c0, L); if (quality !== 'low') cookR(renderer, scene, rt1, c0, L.filter(o => o.material.defines?.WATER === undefined)); }; all(L); onSky?.(root => { const K = []; root.traverse(o => { if (drawn(o)) K.push(o); }); all(K); }, J); } catch (e) { console.info('先に作れなかった: ' + e.message); } }
  mark('形を待つ');      // 待っている間に、届いた絵を 1 枚ずつ GPU へ送る（まとめて送ると、最初のコマが 2 秒ほど止まる）。1 つ前の見回りでもあった絵だけを送る
  let seen = new Set(), sent = new Set(); const post = setInterval(() => { const L = Object.values(U).map(u => u?.value).concat(lm.b, lm.ground).filter(t => t?.isTexture && !t.isRenderTargetTexture && !t.isFramebufferTexture && t.version > 0 && !sent.has(t) && t.image && t.image.complete !== false), t = L.find(t => seen.has(t)); seen = new Set(L); if (t) { sent.add(t); try { renderer.initTexture(t); } catch { } } }, 60);
  let bin, top, det, gr; try { [bin, top, det, gr] = await Promise.all([sq.then(b => unsqueeze(b, all)), tp, dp, gp]); } finally { clearInterval(post); }
  gr.wrapS = gr.wrapT = T.RepeatWrapping; gr.colorSpace = T.NoColorSpace; gr.anisotropy = 4; U.uGrime.value = gr; U.uDet.value = det; const n = J.mats.length, tab = new T.DataTexture(new Float32Array(J.table), 4, n, T.RGBAFormat, T.FloatType); tab.needsUpdate = true; U.uTab.value = tab; const tt = new T.DataTexture(new Uint16Array(top), tj.w, tj.h, T.RedFormat, T.HalfFloatType); tt.minFilter = tt.magFilter = T.LinearFilter; tt.needsUpdate = true; U.uTop.value = tt; U.uGnd.value = lm.ground;
  mark('形が届いた'); col.reserve(J.chunks.reduce((a, c) => a + (solid(c) ? c.inn / 3 * (c.inst ? c.inst.length : 1) : 0), 0) + SPARE + 30000);
  for (const c of J.chunks) {
    const g = new T.BufferGeometry(), b0 = c.v * J.stride, n = c.vn; g.setAttribute('position', new T.BufferAttribute(new Int16Array(bin, b0, n * 4), 4)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(bin, b0 + n * 8, n * 4), 4, true)); g.setAttribute('aMat', new T.BufferAttribute(new Uint16Array(bin, b0 + n * 12, n * 2), 2)); g.setAttribute('aU', new T.BufferAttribute(new Uint16Array(bin, b0 + n * 16, n * 2), 2)); g.setAttribute('aL', new T.BufferAttribute(new Uint16Array(bin, b0 + n * 20, n * 2), 2, true)); g.setIndex(new T.BufferAttribute(c.wide ? new Uint32Array(bin, J.ioff + c.i, c.inn) : new Uint16Array(bin, J.ioff + c.i, c.inn), 1));
    const sc = new T.Vector3(...c.sc), off = new T.Vector3(...c.lo).addScaledVector(sc, 32767), Q = new T.Matrix4().compose(off, new T.Quaternion(), sc); let o; const m = MT.get(c); g.computeBoundingSphere(); g.computeBoundingBox();
    if (c.inst) { o = new T.InstancedMesh(g, m, c.inst.length); const M = new T.Matrix4(), q = new T.Quaternion(), Z = new T.Vector3(0, 0, 1); c.inst.forEach(([x, y, z, r, s], i) => { M.compose(new T.Vector3(x, y, z), q.setFromAxisAngle(Z, r), new T.Vector3(s, s, s)).multiply(Q); o.setMatrixAt(i, M); if (solid(c)) col.add(g, M, c.n, { o, k: i }); }); o.computeBoundingSphere(); }
    else { o = new T.Mesh(g, m); o.position.copy(off); o.scale.copy(sc); o.updateMatrixWorld(true); if (solid(c)) col.add(g, o.matrixWorld, c.n, { o }); }
    o.name = c.n; o.userData.c = c; (mesh[c.n] ||= []).push(o); o.castShadow = dark(c); o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix(); if (c.how === 'clear') o.renderOrder = 5; if (c.how === 'pic') o.renderOrder = -1; root.add(o);
  }
  mark('組み立てた'); await Promise.all([vp, gn, lm.done, pics]); mark('草木と絵が届いた'); veg.trunks(col); for (const P of await sp || []) col.hull(P.map(q => q.map(v => v / 100))); col.build(); col.setBound(await bp || [[-344, -232], [131, -232], [131, 271], [-344, 271]]); mark('当たり判定'); const far = await fj.load(sky, veg); mark('遠景'); const map = { root, sky, col, U, J, mesh, veg, green, scenery: far, state: {}, onset: [], fall: new Fall(scene, quality), glow: new Glow(scene, J, root) };
  map.shadowBox = (cx, cy, R) => { const c = S.shadow.camera; S.target.position.set(cx, cy, 0); S.position.set(cx, cy, 0).addScaledVector(sky.dir, 420); c.left = c.bottom = -R; c.right = c.top = R; c.near = 60; c.far = 900; c.updateProjectionMatrix(); S.target.updateMatrixWorld(); veg.shadowSet(cx, cy, R); S.shadow.needsUpdate = true; };
  map.far = farShadow(renderer, scene, root, veg, sky, quality === 'low' ? 1024 : 4096);
  map.set = async o => {
    const s = Object.assign(map.state, o); const snow = s.season === 'snow', mid = s.season === 'autumn' || s.season === 'spring', win = s.season !== 'summer' && !mid, [, , gr, uw] = SEA[s.season] || SEA.winter; await sky.set(when(s)); U.uWet.value = s.weather === 'rain' ? 1 : snow ? .25 : 0; U.uRain.value = s.weather === 'rain' ? 1 : 0; U.uSnow.value = snow ? 1 : 0; U.uLamp.value = sky.dark ? 1 : 0; U.uNite.value = sky.night ? 1 : sky.q; U.uHaze.value.set(...sky.haze.toArray(), 3.0 / (sky.vis * 1000)); U.uGrass.value.set(...gr); renderer.toneMappingExposure = map.exposure = sky.exposure; U.uPicE.value = map.picE = (sky.night ? .8 : 1) / sky.exposure; map.eye = sky.night ? [.25, snow ? 1.2 : 1.35, snow ? .030 : .011] : sky.dark ? [.3, 1.08] : [.82, 2.4];      // eye.js が露出を動かしてよい範囲
    if (snow && !map.road) try { map.road = 1; const [b, j] = await Promise.all([gunzip(base + 'snow.bin.gz'), fetch(base + 'snow.json').then(r => r.json())]), t = new T.DataTexture(new Uint8Array(b), j.w, j.h); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; map.roadT = t; } catch { map.road = 0; }
    U.uRoad.value = snow && map.roadT || mid && await litter(s.season, veg, base) || U.uRoad.value;
    scene.fog = null; map.focus = null; U.uSnow.value = snow ? 1 : 0; const pi = Math.PI, I = sky.I, kk = sky.scale / I.max; U.uSunD.value.copy(sky.dir); U.uSunC.value.set(S.color.r, S.color.g, S.color.b).multiplyScalar(S.intensity); U.uAmbU.value.set(...I.E_sky).multiplyScalar(kk); { const a = U.uAmbU.value, l = a.x * .2126 + a.y * .7152 + a.z * .0722, k = .75, m = (v, t) => v * (1 - k) + l * t * k; U.uAmbI.value.set(m(a.x, 1.03), m(a.y, 1), m(a.z, .95)); U.uAmbW.value.copy(U.uAmbI.value).divide(new T.Vector3(a.x || 1, a.y || 1, a.z || 1)); } U.uAmbD.value.copy(sky.ground).multiplyScalar(pi); if (snow) { const d = U.uAmbD.value, l = d.x * .33 + d.y * .33 + d.z * .33; d.set(l * 3.5, l * 3.6, l * 3.8); }      // 積もった雪の照り返し（地面の反射率 .15 → .55 前後）
    U.uWind.value = s.weather === 'rain' ? 2.2 : s.weather === 'fog' ? .3 : 1; await veg.set_(mid ? s.season : win ? 'winter' : 'summer'); green.set_(win || s.season === 'spring'); U.uWin.value = uw; U.uLit.value = s.season === 'autumn' ? 1 : 0; map.fall.set(s.weather, sky.dark ? '' : s.season, veg); map.glow.set(sky.dark, s.weather, map.exposure, sky.night); map.far(); await far.season(win || mid, win || s.season === 'spring', sky.vis); map.onset.forEach(f => f(s)); return map;
  };
  map.update = (dt, cam, at) => { U.uTime.value += dt; cam.updateMatrixWorld(); U.uEye.value.copy(cam.position); veg.update(cam); green.update(cam); const p = at || cam.position, R = map.shadowR || 95; if (!map.focus || Math.hypot(p.x - map.focus[0], p.y - map.focus[1]) > R * .28) { const q = R * .25; map.focus = [Math.round(p.x / q) * q, Math.round(p.y / q) * q]; map.shadowBox(...map.focus, R); } U.uSh.value = S.shadow.map?.depthTexture || U.uFsh.value; U.uShM.value.copy(S.shadow.matrix); };
  const wm = J.chunks.find(c => c.n === 'site_water') || J.chunks.find(c => c.how === 'water'), pool = quality !== 'low' ? mirror(renderer, scene, wm && root.children.find(o => o.name === wm.n), green) : null, sz = new T.Vector2();
  { const a = new WeakSet(), b = new WeakSet(), pick = (root, w) => { const L = []; root.traverse(o => { if (drawn(o) && !w.has(o)) { w.add(o); L.push(o); } }); return L; }; map.cook = (cam, root = scene) => { if (pool && !map.cooked) pool.hold = map.cooked = true; return cook(renderer, scene, rt1, D, cam, pick(root, a)); }; map.cook2 = (cam, root = scene) => { if (!pool) return; pool.hold = false; pool.prep(pick(root, b), cam); }; map.fine = lm.fine; map.calm = () => !pool || pool.ready(); }
  // ぬれた地面で折り返す高さ: 足元と、視線の先の床のうち、いちばん多い高さ
  let zw = null, tz = 0; const e0 = new T.Vector3(1e6, 0, 0), wetZ = cam => { const e = cam.position, d = new T.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), l = Math.hypot(d.x, d.y) || 1, z = []; for (const k of [0, 5, 10, 18, 30]) { const q = col.floor(e.x + d.x / l * k, e.y + d.y / l * k, e.z, 30); if (q) z.push(q.z); } if (!z.length) return null; const n = z.map(a => z.filter(b => Math.abs(a - b) < .3).length); return z[n.indexOf(Math.max(...n))]; };
  scene.traverse(o => { if (o.isMesh && o.material?.transparent !== true) { if (/^site_/.test(o.name)) o.renderOrder = 2; else if (o.parent?.name === 'far' || /^far/.test(o.name)) o.renderOrder = 3; } });      // 地面と遠景は、建物・木・物のあとに描く。隠れる所の重い計算を省ける（鴨池で 39 → 30 ms、絵は同じ）
  map.crowd = new Crowd(root, quality === 'low'); const up0 = map.update; map.update = (dt, cam, at) => {
    up0(dt, cam, at); map.crowd.update(cam); map.fall.update(cam, renderer.getDrawingBufferSize(sz).y); if (!pool) return; const wet = map.state.weather === 'rain'; if (wet && ((tz -= dt) <= 0 || e0.distanceTo(cam.position) > 3)) { tz = .12; e0.copy(cam.position); const z = wetZ(cam); zw = z === null || zw === null || Math.abs(z - zw) > .5 ? z : zw + (z - zw) * .5; }
    U.uReflOn.value = pool(cam, wet ? zw : null); U.uReflZ.value = zw ?? -99;
  };
  return map;
}

// 絵を、画面を止めずに開けるか: 透明な所の色が残り、上下も返せるかを、2×2 の絵を GPU に送って確かめる（できないブラウザでは、ふつうの <img> で読む）
let bmp = null; const canBmp = R => bmp ||= (async () => { try { const c = new OffscreenCanvas(1, 2), g = c.getContext('2d'), d = new ImageData(1, 2); d.data.set([200, 100, 50, 3, 10, 220, 90, 255]); void g;
  const b = await createImageBitmap(d, { premultiplyAlpha: 'none', imageOrientation: 'flipY', colorSpaceConversion: 'none' }), gl = R.getContext(), t = gl.createTexture(), f = gl.createFramebuffer(), o = new Uint8Array(8); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.readPixels(0, 0, 1, 2, gl.RGBA, gl.UNSIGNED_BYTE, o); gl.deleteFramebuffer(f); gl.deleteTexture(t); R.resetState(); return [10, 220, 90, 255, 200, 100, 50, 3].every((v, i) => Math.abs(v - o[i]) < 2); } catch { return false; } })();
const lmTex = async (R, url, one) => { if (slim.on && !one || !await canBmp(R)) return again(() => new Promise((ok, no) => new T.TextureLoader().load(url, ok, undefined, () => no(new Error('読み込めない: ' + url))))).then(free); const r = await again(() => fetch(T.DefaultLoadingManager.resolveURL(url)).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.blob(); })); const t = new T.Texture(await createImageBitmap(r, { premultiplyAlpha: 'none', imageOrientation: 'flipY', colorSpaceConversion: 'none' })); t.flipY = false; t.needsUpdate = true; return free(t); };
// 焼いた光の地図（無ければ、空が全部見える・灯りなし）。始めるときは小さい絵（t/）を使い、あとで fine() が元の絵に替える（見る人の近くから 1 枚ずつ）
function light(R, base, names, lite) {
  const put = async (n, t, dir, turn) => { const q = await lmTex(R, base + dir + `lm_${n}.webp`, !!turn); await turn?.(); if (turn) t.dispose(); t.source = q.source; t.flipY = q.flipY; free(t); t.needsUpdate = true; };
  const all = ['ground', ...names].map(n => { const t = new T.Texture(); t.colorSpace = T.NoColorSpace; t.premultiplyAlpha = false; t.anisotropy = 4; return [n, t]; }), ok = new Set(), done = Promise.all(all.map(([n, t]) => put(n, t, 't/').then(() => ok.add(n), () => { t.image = new ImageData(new Uint8ClampedArray([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; })));
  const fine = async (near, turn) => { if (lite) return; for (const [n, t] of all.filter(q => ok.has(q[0])).sort((a, b) => near(a[0]) - near(b[0]))) await put(n, t, '', turn).catch(() => { }); }; const [ground, ...b] = all.map(q => q[1]); return { ground, b, done, fine };
}


const tw = new WeakMap(), twin = m => { let t = tw.get(m); if (Array.isArray(m)) { if (!t || t.length !== m.length || t.some((q, i) => tw.get(m[i]) !== q)) tw.set(m, t = m.map(twin)); } else if (!t) tw.set(m, t = Object.create(m, { id: { value: 1e6 + m.id } })); return t; };
// 描く前に、計算プログラムを裏でまとめて作ってもらう: 画面用・池の映り込み用・影用。描きながら 1 つずつ作ると、そのたびに 1 秒近く止まる
const list = L => ({ traverse: f => L.forEach(f), traverseVisible() { } });
const drawn = o => (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material;
function cook(R, scene, rt, D, cam, L) {
  if (!L.length) return []; const out = progs(R, R.compile(list(L), cam, scene));
  const C = L.filter(o => o.isMesh && o.castShadow), m = C.map(o => o.material), old = R.getRenderTarget(), turn = { [T.FrontSide]: T.BackSide, [T.BackSide]: T.FrontSide, [T.DoubleSide]: T.DoubleSide };      // 影は、three.js と同じ決まりで、裏の面を描く材質に替えて作る
  C.forEach(o => { const a = [o.material].flat()[0], s = a.shadowSide ?? turn[a.side], at = a.alphaToCoverage ? .5 : a.alphaTest, c = o.customDepthMaterial; if (c) { c.side = s; c.alphaMap = a.alphaMap ?? null; c.alphaTest = at; c.map = a.map ?? null; o.material = c; } else o.material = D[s + '|' + (at > 0) + '|' + !!a.map] ||= new T.MeshDepthMaterial({ side: s, alphaTest: at, map: a.map ?? null }); });
  R.setRenderTarget(rt); try { out.push(...progs(R, R.compile(list(C), cam, scene))); } finally { C.forEach((o, i) => { o.material = m[i]; }); R.setRenderTarget(old); } return out;
}
const progs = (R, M) => [...new Set([...M].map(m => R.properties?.get(m)?.currentProgram).filter(Boolean))];
// 池の映り込み用。描く先の色の形式が違うので、別の計算プログラムになる
function cookR(R, scene, rt, cam, L) { if (!L.length) return []; const old = R.getRenderTarget(), m = L.map(o => o.material); L.forEach(o => { o.material = twin(o.material); }); R.setRenderTarget(rt); try { return progs(R, R.compile(list(L), cam, scene)); } finally { L.forEach((o, i) => { o.material = m[i]; }); R.setRenderTarget(old); } }


// 構内全体の影: 太陽の側から、棟・地面・遠い木を 1 度だけ描いておく（太陽が動いたときだけ描き直す）
function farShadow(R, scene, root, veg, sky, px) {
  const rt = new T.WebGLRenderTarget(px, px, { depthBuffer: true }), dt = rt.depthTexture = new T.DepthTexture(px, px, T.UnsignedIntType); dt.compareFunction = T.LessEqualCompare; dt.minFilter = dt.magFilter = T.LinearFilter; plain(dt); const cam = new T.OrthographicCamera(), m = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide }), bias = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1); cam.up.set(0, 0, 1);
  const r0 = new T.WebGLRenderTarget(1, 1, { depthBuffer: true }), d0 = r0.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType); d0.compareFunction = T.LessEqualCompare; plain(d0); R.initRenderTarget(r0);      // 描いている間に差しておく、空の影の地図。null のままだと、木を描く命令が型の違いで捨てられる（GL の誤り 1282）
  return () => {
    const d = sky.dir, b = U.uTopBox.value, c = new T.Vector3(b.x + b.z / 2 + 5, b.y + b.w / 2, 0), w = 130 + b.w / 2; cam.left = cam.bottom = -w; cam.right = cam.top = w; cam.near = 50; cam.far = 1500; cam.position.copy(c).addScaledVector(d, 760); if (Math.abs(d.z) > .999) cam.up.set(0, 1, 0); else cam.up.set(0, 0, 1); cam.lookAt(c); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uFshM.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const vis = scene.children.map(o => o.visible), on = R.shadowMap.enabled, ac = R.autoClear, tg = R.getRenderTarget(), old = scene.overrideMaterial; R.shadowMap.enabled = false; scene.children.forEach(o => { o.visible = o === root; }); scene.overrideMaterial = m; R.autoClear = true; U.uFsh.value = d0; R.setRenderTarget(rt); R.render(scene, cam); scene.overrideMaterial = old; R.autoClear = false; scene.children.forEach(o => { o.visible = false; });
    const s = new T.Scene(); veg.farD.material.uniforms.uFrom.value.copy(d); s.add(veg.farD); veg.sort(c); R.render(s, cam); s.remove(veg.farD); veg.dirty = true; scene.children.forEach((o, i) => { o.visible = vis[i]; }); R.setRenderTarget(tg); R.shadowMap.enabled = on; R.autoClear = ac; U.uFsh.value = dt;
  };
}


// 映り込み: 水面で折り返したカメラから、棟・木・空を描いておく。池が見えて近いときは池の面、雨の日のほかの場所ではぬれた地面の面。返す値: 0 なし 1 池 2 ぬれた地面
function mirror(R, scene, mesh, green) {
  let zp = null, box = null; if (mesh) { const p = mesh.geometry.attributes.position, zs = {}; for (let i = 0; i < p.count; i++) { const z = (p.array[i * 4 + 2] * mesh.scale.z + mesh.position.z).toFixed(2); zs[z] = (zs[z] || 0) + 1; } zp = +Object.entries(zs).sort((a, b) => b[1] - a[1])[0][0]; U.uPoolZ.value = zp; box = new T.Box3(); const w = new T.Vector3(); for (let i = 0; i < p.count; i++) { w.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld); if (Math.abs(w.z - zp) < .03) box.expandByPoint(w); } }
  const rt = new T.WebGLRenderTarget(64, 64, { type: T.HalfFloatType, samples: 0 }), v = new T.PerspectiveCamera(), F = new T.Frustum(), M = new T.Matrix4(), B = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), c = new T.Vector3(), q = new T.Vector4(), pl = new T.Plane(), sz = new T.Vector2(), one = new T.DataTexture(new Uint8Array(4), 1, 1); one.needsUpdate = true; U.uRefl.value = rt.texture;
  // 映り込みは、本番と色の形式がちがう。同じ材質を交互に使うと、three.js が毎コマすべての材質の設定を作り直す（274 種類 × 2 回、6〜14 ms）。元の値をそのまま受け継ぐ双子（番号だけ別）を使う
  const sw = [];
  // 池がほかの物に隠れて 1 点も写っていない間は、映り込みを描かない。写っているかは、本番で池を描くときに GPU に数えてもらい、数コマ後に答えを受け取る
  const gl = R.getContext(), e1 = new T.Vector3(), d1 = new T.Vector3(), d2 = new T.Vector3(); let seen = 3, ask = null, on = false, wait = 0, still = 0, cur = null;
  // 聞くのは池の水面だけ（正門の段々の水盤も同じ形に入っているので、水面と同じ高さの三角形を抜き出し、2 cm 上に、色も奥行きも書かない板として置く）
  const pr = mesh && (() => { const g = mesh.geometry, p = g.attributes.position, L = [], w = new T.Vector3(); for (let i = 0; i < g.index.count; i += 3) { const q = []; for (let k = 0; k < 3; k++) { w.fromBufferAttribute(p, g.index.getX(i + k)).applyMatrix4(mesh.matrixWorld); if (Math.abs(w.z - zp) < .03) q.push(w.x, w.y, zp + .02); } if (q.length === 9) L.push(...q); }
    const o = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(L, 3)), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide })); o.name = 'pool_ask'; o.renderOrder = 1; o.visible = false; scene.add(o);
    o.onBeforeRender = (r, s, k) => { if (ask || k !== cur) return; ask = gl.createQuery(); wait = 4; on = true; gl.beginQuery(gl.ANY_SAMPLES_PASSED, ask); }; o.onAfterRender = () => { if (on) { on = false; gl.endQuery(gl.ANY_SAMPLES_PASSED); } }; return o; })();
  const look = cam => {      // 続けて 3 回「写っていない」なら休む。1 回でも写れば、すぐに描く。止まっているときは、1 秒に 1 回だけ聞く
    cur = cam; wait--; cam.getWorldDirection(d2); if (e1.distanceTo(cam.position) > .05 || d1.dot(d2) < .9999) { if (still > 3) wait = Math.min(wait, 3); still = 0; e1.copy(cam.position); d1.copy(d2); }
    pr.visible = !ask && wait <= 0; if (!ask || wait > 0 || !gl.getQueryParameter(ask, gl.QUERY_RESULT_AVAILABLE)) return; seen = gl.getQueryParameter(ask, gl.QUERY_RESULT) ? 3 : Math.max(0, seen - 1); gl.deleteQuery(ask); ask = null; wait = ++still > 3 ? 60 : 3; };
  const away = () => [mesh, pr, green.root, scene.getObjectByName('far'), scene.getObjectByName('fall')].filter(Boolean);
  const draw = (cam, z, lift) => {
    const e = cam.position; R.getDrawingBufferSize(sz); const w = Math.round(sz.x * .5), h = Math.round(sz.y * .5); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    const d = c.set(0, 0, -1).transformDirection(cam.matrixWorld), up = new T.Vector3(0, 1, 0).transformDirection(cam.matrixWorld); v.position.set(e.x, e.y, 2 * z - e.z); v.up.set(up.x, up.y, -up.z).negate(); v.lookAt(e.x + d.x, e.y + d.y, 2 * z - e.z - d.z); v.near = cam.near; v.far = cam.far; v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix); U.uReflM.value.copy(B).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // 折り返す面より下を切り落とす（斜めの手前の面）
    pl.setComponents(0, 0, 1, -(z + lift)).applyMatrix4(v.matrixWorldInverse); const P = v.projectionMatrix.elements; q.set((Math.sign(pl.normal.x) + P[8]) / P[0], (Math.sign(pl.normal.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); const k = 2 / (pl.normal.x * q.x + pl.normal.y * q.y + pl.normal.z * q.z + pl.constant * q.w); P[2] = pl.normal.x * k; P[6] = pl.normal.y * k; P[10] = pl.normal.z * k + 1; P[14] = pl.constant * k; v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    const hid = away(), vis = hid.map(o => o.visible), old = R.getRenderTarget(), au = R.shadowMap.autoUpdate, sn = R.shadowMap.needsUpdate; hid.forEach(o => { o.visible = false; }); R.shadowMap.autoUpdate = false; U.uReflOn.value = 0; U.uRefl.value = one; const hd = U.uHard.value; U.uHard.value = 1; scene.traverseVisible(o => { if (o.isMesh && o.material) { sw.push(o, o.material); o.material = twin(o.material); } }); R.setRenderTarget(rt); R.clear(); try { R.render(scene, v); } finally { for (let i = 0; i < sw.length; i += 2) sw[i].material = sw[i + 1]; sw.length = 0; } U.uHard.value = hd; U.uRefl.value = rt.texture; R.setRenderTarget(old); hid.forEach((o, i) => { o.visible = vis[i]; }); R.shadowMap.autoUpdate = au; R.shadowMap.needsUpdate = sn;
  };
  const sun = scene.getObjectByProperty('isDirectionalLight', true);
  const prep = (L, cam) => { const no = new Set(away()), K = L.filter(o => { for (let p = o; p; p = p.parent) if (no.has(p)) return false; return true; }); pend.push(...cookR(R, scene, rt, cam, K)); t0 = performance.now(); };
  let pend = [], t0 = 0; const ready = () => { if (me.hold) return false; if (pend.length && (pend = pend.filter(p => p.program && !p.isReady())).length && performance.now() - t0 > 30000) pend = []; return !pend.length; };      // 計算プログラムができるまでは、映り込みなしで描く（待つと画面が止まる）
  const me = Object.assign((cam, zw) => {
    if (sun?.castShadow && R.shadowMap.enabled && !sun.shadow.map) return 0;      // 最初のコマは、影の地図がまだない（ないまま描くと、影を受ける物の命令がすべて捨てられる）
    if (!ready()) return 0; const e = cam.position; if (box && e.z > zp + .05) { const l = box.distanceToPoint(e); if (l < (zw === null ? 420 : 40)) { F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (F.intersectsBox(box)) { look(cam); if (seen > 0) { draw(cam, zp, -.02); return 1; } } else seen = 3; } }
    if (zw !== null && e.z > zw + .2 && e.z < zw + 40) { draw(cam, zw, .02); return 2; } return 0;
  }, { prep, ready, hold: false }); return me;
}
