// 地図を歩く・飛ぶ・壊す: 操作とカメラ、季節と天気と時刻、1 コマの流れ（順番は docs/FX_WEB.md）
import { Ground } from './ground.js';
import * as T from '../lib/three.module.min.js';
import { lean } from './lean.js';
import { loadMap } from './map.js';
import { Eye } from './eye.js'; import { Steps } from './steps.js'; import { CMP, U } from './uber.js'; import { LOOKS, pick as kindOf, icon } from './avatar/looks.js';
const $ = q => document.querySelector(q), $$ = q => document.querySelectorAll(q), Q = new URLSearchParams(location.search);
const quality = Q.get('q') || (/Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ? 'low' : 'high');
// 記憶の少ない電話: 小さい絵で開く。開いている間 4 秒ごとに時刻を書き、閉じるか隠れると消す。残っていれば、前は途中で落ちたということなので、次は 1 段軽くする（1: 絵と影を小さく、2: 画面も粗く）
let lite = +Q.get('lite') || 0; if (quality === 'low' && !Q.has('lite') && !Q.has('shot')) try {
  const L = localStorage, t = Date.now(), a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height); if (navigator.deviceMemory <= 3 || /iPhone|iPad|Macintosh/.test(navigator.userAgent) && (b < 740 || b === 896 && devicePixelRatio < 3 || a === 768 || a === 810)) lite = 1;
  const [k, d] = (L.sfcLite || '0,0').split(',').map(Number); if (t - d < 12096e5) lite = Math.max(lite, k); if (t - (+L.sfcUp || 0) < 9e4) { lite = Math.min(2, lite + 1); L.sfcLite = lite + ',' + t; }
  const beat = () => { if (!document.hidden) L.sfcUp = Date.now(); }, off = () => { delete L.sfcUp; }; beat(); setInterval(beat, 4000); addEventListener('pagehide', off); addEventListener('pageshow', beat); document.addEventListener('visibilitychange', () => document.hidden ? off() : beat());
} catch { }
// 葉の縁は透明度で塗る点の数を決める。透明度つきの描画面だと、縁からページの地の色がのぞく
const cx = $('#c').getContext('webgl2', { alpha: false, antialias: lite < 2, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
lean(cx);
const R = new T.WebGLRenderer({ canvas: $('#c'), context: cx, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
R.debug.checkShaderErrors = Q.has('check');      // 誤りの確認は、GPU の側の仕事が全部片づくまで待たされて、画面が止まる。調べるときだけ ?check を付ける
  R.setPixelRatio(Math.min(devicePixelRatio, [1.5, 1.25, 1][lite])); R.shadowMap.enabled = true; R.shadowMap.type = CMP ? T.PCFShadowMap : T.BasicShadowMap; R.toneMapping = T.CustomToneMapping;
  // 露出の値に、室内の見え方の強さ R.look（0〜1）を混ぜて渡す: 露出は 1/1024 きざみに丸め、その下のけたに入れる（全部の材質に値を足さずに済む）
  { let e = 1; R.look = 0; Object.defineProperty(R, 'toneMappingExposure', { get: () => (Math.round(e * 1024) + Math.min(1, Math.max(0, R.look)) * .9) / 1024, set: v => { e = v; } }); }
// Blender 版と同じ見え方にする: AgX に、対比をやや強めた現像
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { vec3 c=AgXToneMapping(color); c=clamp(c,0.,1.); vec3 g=pow(c,vec3(1./2.2)); g=mix(g,g*g*(3.-2.*g),.42); float rl=fract(toneMappingExposure*1024.)/.9; if(rl>.002){ vec3 q=mix(.74*pow(min(g/.74,1.),vec3(1.5)),1.-.26*pow(clamp((1.-g)/.26,0.,1.),vec3(1.25)),step(.74,g)); g=mix(g,q,min(rl,1.)); } float l=dot(g,vec3(.2126,.7152,.0722)); g=mix(vec3(l),g,1.10-.07*min(rl,1.)); g+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.; return pow(clamp(g,0.,1.),vec3(2.2)); }');
T.Object3D.DEFAULT_UP.set(0, 0, 1); const S = new T.Scene(), cam = new T.PerspectiveCamera(62, 1, .12, 80000); cam.up.set(0, 0, 1);
// 軽い画質では、大きい絵を半分の大きさのもの（data/…/s/。tools/web_small.py）に替えて読む
if (quality === 'low') { const get = n => fetch('./data/' + n).then(r => r.ok ? r.json() : []).catch(() => []), L = new Set(await get('small.json')), M = new Set(lite ? await get('tiny.json') : []); T.DefaultLoadingManager.setURLModifier(u => { const n = u.split('/').pop(); return /\/t\/[^/]*$/.test(u) ? u : M.has(n) ? u.slice(0, -n.length) + 't/' + n : L.has(n) ? u.slice(0, -n.length) + 's/' + n : u; }); }
// 鴨が歩くバー: 受信で 7 割まで。残りの組み立ては長く止まるので、止まっていても動く CSS の動きに任せて、ゆっくり端の手前まで歩かせる
const walk = k => { const s = $('#bar')?.style; if (!s) return; if (k >= 1 && !walk.end) { walk.end = 1; s.setProperty('--t', '14s cubic-bezier(.12,.6,.4,1)'); s.setProperty('--p', '97%'); } else if (!walk.end) s.setProperty('--p', (k * 70).toFixed(1) + '%'); };
// 後の段で要る物（遠景・人の体・建物の中）も、構内の形を受け取っている間に並べて取っておく。順に取りにいくと、そのたびに待つ
if (!Q.has('shot')) { let w = Q.get('who'); try { w ||= localStorage.sfcWho; } catch { } w = w?.[0] === 'f' ? 'f' : 'm'; const k = ['summer', null].includes(Q.get('season')) ? 'summer' : 'winter', im = quality === 'low' ? 'image' : 'fetch', get = (as, L, pri = 'low') => { for (const n of L) { const l = document.createElement('link'); l.rel = 'preload'; l.as = as; l.crossOrigin = 'anonymous'; l.fetchPriority = pri; l.href = n === 'goods.webp' ? './data/' + n : T.DefaultLoadingManager.resolveURL('./data/' + n); document.head.append(l); } };
  if (!['season', 'weather', 'hour'].some(k => Q.has(k))) get(im, ['sky_cumulus.jpg'], 'high'); get('fetch', ['far.json', 'far.p.gz']); get(im, ['fa', 'fb', 'near_' + k, 'mid_' + k, 'out_' + k].map(n => `far_${n}.webp`)); if (!Q.has('doll')) { get('fetch', [w === 'f' ? 'skel_f.json' : 'skel.json', 'motion.json', 'motion.bin.gz', w + '.json', w + '.bin.gz'].map(n => 'avatar/' + n)); get(im, ['skin_a', 'skin_n', 'skin_p', 'cloth_n', 'cloth_m', 'gear_a', 'gear_n', 'hair'].map(n => `avatar/${w}_${n}.webp`)); import('./avatar/body.js').catch(() => { }); }
  if (!Q.has('direct')) import('./fx/post.js').catch(() => { }); if (!Q.has('at')) { get('fetch', ['goods.webp', ...['bldg.json', 'inside.json', 'win.json', 'win_f.json', 'far.json', 'win.webp', 'win_d.webp', 'in/lounge.json', 'in/lounge.bin.gz'].map(n => 'fx/' + n)]); for (const m of ['show', 'cut', 'room', 'peek']) import(`./fx/${m}.js`).catch(() => { }); } }
// 人の体は、地図を待たずに読み始める（床と壁は、地図ができてから聞く）。空ができたら、その計算プログラムも裏で作っておく
let col_ = null, cook_ = null, pre = null; if (!Q.has('shot') && !Q.has('doll')) { let w; try { w = localStorage.sfcWho; } catch { } const id = kindOf(Q.get('who') || w), at = { col: { floor: (...a) => col_.floor(...a), push: (...a) => col_.push(...a) } }; pre = { id, p: import('./avatar/avatar.js').then(m => m.Avatar.load(S, at, { quality, who: id, base: './data/' })).then(a => { pre.a = a; cook_?.(a.root); return a; }).catch(() => null) }; }
const map = await loadMap(R, S, { onSky: (f, J) => { cook_ = f; if (pre?.a) f(pre.a.root);      // 塊・家具・窓ごしの室内の塗りも、同じ材質の見本で先に作る
  if (!Q.has('at')) Promise.all(['./fx/cut.js', './fx/peek.js', './uber.js'].map(m => import(m))).then(([c, k, u]) => { const g = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(9), 3)).setAttribute('normal', new T.BufferAttribute(new Int8Array(12), 4, true)), G = new T.Group(), add = (m, d) => { const o = new T.Mesh(g, m); if (d) { o.castShadow = true; o.customDepthMaterial = u.pieceDepth(); } G.add(o); };
    add(c.pieceMat(0, J.mats.length), 1); add(u.uber({ uv: new T.Vector3(0, 0, 1), piece: true, goods: true }), 1); add(k.view({ userData: {} }, {}, quality === 'low')); f(G); }).catch(e => console.info('見本を作れなかった: ' + e.message)); }, quality, lite, state: Q.has('shot') ? null : { season: Q.get('season') || 'summer', weather: Q.get('weather') || 'clear', hour: +(Q.get('hour') || 10.5) }, only: Q.get('only')?.split(','), onProgress: (a, n) => walk(a / Math.max(n, 1.05e7)) });
col_ = map.col; window.map = map; window.S = S; window.cam = cam; window.R = R; window.T = T;
// ?direct = 直接描く
let post = null; if (!Q.has('direct')) try { const { Post } = await import('./fx/post.js'); post = window.post = new Post(R, { quality }); } catch (e) { console.info('現像の段を使わず、直接描く: ' + e.message); }
// down = 爆風で倒れている残りの秒
const keys = {}, P = { p: new T.Vector3(20.4, -10.6, -1.5), v: new T.Vector3(), yaw: Math.PI, pitch: 0, on: false, fly: false, third: true, r: .32, h: 1.72, step: 0, down: 0 }; window.P = P;
const st = { season: Q.get('season') || 'summer', weather: Q.get('weather') || 'clear', hour: +(Q.get('hour') || 10.5) };

// ── 体。写実の体（avatar/）を後から読み、それまでと、読めないときは、カプセルと箱の人形
const doll = new T.Group(); { const M = c => new T.MeshStandardMaterial({ color: c, roughness: .7 }), add = (g, m, x, y, z, p = doll) => { const o = new T.Mesh(g, m); o.position.set(x, y, z);
  o.castShadow = true; p.add(o); return o; }; const suit = M(0x2b3440), skin = M(0xc9a184), red = M(0xc03a2b); const cap = (r, l) => { const g = new T.CapsuleGeometry(r, l, 4, 12); g.rotateX(Math.PI / 2);
  return g; }; add(cap(.17, .34), suit, 0, 0, 1.18); add(new T.SphereGeometry(.12, 20, 14), skin, 0, 0, 1.62); add(new T.BoxGeometry(.13, .26, .34), red, -.19, 0, 1.24);
  doll.limb = [[0, .10, .92, .075, .72], [0, -.10, .92, .075, .72], [0, .24, 1.40, .052, .50], [0, -.24, 1.40, .052, .50]].map(([x, y, z, r, l]) => { const g = new T.Group(); g.position.set(x, y, z);
  add(cap(r, l), suit, 0, 0, -l / 2 - r * .4, g); doll.add(g); return g; }); doll.rotation.order = 'ZYX'; S.add(doll); }
doll.knock = d => { doll.kd = Math.cos(Math.atan2(d[1], d[0]) - doll.rotation.z) > 0 ? 1 : -1; doll.kt = 0; };
doll.update = dt => {
  doll.position.copy(P.p); const v = Math.hypot(P.v.x, P.v.y); if (v > .2 && !P.down) { const w = Math.atan2(P.v.y, P.v.x); let d = w - doll.rotation.z; d = Math.atan2(Math.sin(d), Math.cos(d));
    doll.rotation.z += d * Math.min(1, dt * 10); } P.step += v * dt * (v > 4 ? 1.9 : 2.7); const am = Math.min(.95, v * .20) * (P.on ? 1 : .4);
    doll.limb.forEach((g, i) => { g.rotation.y = Math.sin(P.step * 1 + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI : 0)) * am * (i > 1 ? .8 : 1); });
  const k = P.down ? Math.min(1, (doll.kt = (doll.kt || 0) + dt) / .4) * Math.min(1, P.down / .9) : 0; doll.rotation.y = 1.5 * k * (doll.kd || 1); doll.position.z += .16 * k;
};
let av = doll, loading = false, nth = 0, who; try { who = localStorage.sfcWho; } catch { } who = kindOf(Q.get('who') || who);
  // 人を出す・替える。形の組が同じなら色を替えるだけ、違えば読み込みが終わるまで今の人のまま待つ
  const body = async () => { const n = ++nth, old = av, id = who; if (old !== doll && old.body.wear && old.body.who === id[0]) return old.body.wear(id); loading = old === doll; try { const { Avatar } = await import('./avatar/avatar.js'), q = pre; pre = null; const a = q && (q.id === id ? await q.p : (q.p.then(a => a?.dispose()), null)) || await Avatar.load(S, map, { quality, who: id, base: './data/' }); if (n !== nth) return a.dispose();
  old.visible = false; av = window.avatar = a; if (old !== doll) setTimeout(() => old.dispose(), 900); } catch (e) { console.info('人形のまま動かす: ' + e.message); } if (n === nth) loading = false; };

// ── 操作
const under = window.under = new Ground(map, S);      // 飛んでいるとき、地面の下へもぐらせない
// 飛ぶ・歩くを切り替えても、目の高さを変えない（歩くときの P.p は足もと、飛ぶときは目の位置）。低い天井を頭が突き抜けないようにするため
const foot = () => { const p = P.p, f = map.col.floor(p.x, p.y, p.z, 1.6), r = map.inRoom?.(p); p.z = f ? f.z + .01 : Math.max(p.z - 1.6, r?.fl ?? -1e9); };
const fly = () => { P.fly = !P.fly; P.fly ? P.p.z += 1.6 : foot(); P.v.set(0, 0, 0); P.down = 0; keys.Space = 0; $('#fly').setAttribute('aria-pressed', P.fly); $('#jump').textContent = P.fly ? '上へ' : '跳ぶ'; $('#view').style.visibility = P.fly ? 'hidden' : ''; };
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; const rep = keys[e.code]; keys[e.code] = 1; if (rep) return; if (e.code === 'KeyF' && !ride?.on) fly(); rideKey(e.code);
  if (e.code === 'KeyV') P.third = !P.third; if (e.code === 'Space') e.preventDefault(); hot(e.code); }); addEventListener('keyup', e => { keys[e.code] = 0; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = 0; if (ride) ride.gun = false; });
const cv = R.domElement; let drag = 0, tap = null, nolock = !cv.requestPointerLock; const turn = (dx, dy) => { P.yaw -= dx * .0024; P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch - dy * .0024));
  }, ndc = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2]; };
let nF = 0;      // 描いたコマの数
cv.addEventListener('pointerdown', e => {
  const m = e.pointerType === 'mouse'; if (m && document.pointerLockElement === cv) { if (e.button === 0) press(0, 0); else if (e.button === 2 && ride?.arms) ride.gun = true; return; }                                     // 視点をつかんでいる間のクリックで発動
  // 指では、たたいた所へ。マウスも、演出を選んであれば、押した所へ発動し、引くと見回す（選んでいなければ、視点をつかむ）。光線は押さえたまま動かすとなぞる
  const at = !m || nolock || !!kind; if (!at) cv.requestPointerLock?.()?.catch?.(() => { nolock = true; }); if (at) { const q = tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, n: nF };
    if (kind === 'beam') setTimeout(() => { if (tap === q) { tap = null; press(...ndc(e)); } }, 200); }
  // 視点をつかむ要求のあとに呼ぶと InvalidStateError になり、続きが飛ぶ
  drag = e.pointerId; cv._x = e.clientX; cv._y = e.clientY; if (at) cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointerup', e => { drag = 0; if (hold) release(); else if (tap && tap.id === e.pointerId && (e.timeStamp - tap.t < 400 || nF - tap.n < 6 /* 押している間に画面が止まっただけ */)) { press(...ndc(e));
  if (kind === 'beam') setTimeout(release, 800); else release(); } tap = null; }); cv.addEventListener('pointercancel', () => { drag = 0; tap = null; release(); });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== cv) release(); side(); });
cv.addEventListener('pointermove', e => { let dx = 0, dy = 0; if (document.pointerLockElement === cv) { dx = e.movementX; dy = e.movementY; } else if (drag === e.pointerId) { dx = e.clientX - cv._x;
  dy = e.clientY - cv._y; cv._x = e.clientX; cv._y = e.clientY; if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 9) tap = null; if (hold) { hold.at = ndc(e); return; } } turn(dx, dy); });
addEventListener('pointerup', e => { if (e.button === 2 && ride) ride.gun = false; }); addEventListener('contextmenu', e => { if (ride?.arms) e.preventDefault(); }); addEventListener('keyup', e => { if ((e.code === 'KeyF' || e.code === 'KeyG') && ride) ride.gun = false; });
// ── 乗り物（ride/）。選んだときに初めて読みこむ
let ride = null, rideGet = null; const rideReady = () => rideGet ||= import('./ride/index.js').then(({ Ride }) => ride = window.ride = new Ride({ R, S, map, cam, P, keys, quality, view, under, post, pad: () => pv, getShow: () => show, getReady: ready, surf: (x, y, z) => { const q = feet.under(x, y, z); return U.uSnow.value > .3 && q[0] !== 'metal' && feet.sky(x, y, z) ? ['snow', q[1]] : q; }, knock: (d, p) => av.knock?.(d, p), onchange: rideUI })).catch(e => { rideGet = null; throw e; });
const rideUI = () => { const on = !!ride?.on, s = on ? ride.sp : null, B = document.body.classList; B.toggle('ride', on); B.toggle('near', !on && !!ride?.near()); $('#exit').textContent = on ? '降りる' : '乗る'; B.toggle('arms', on && !!s.arms); B.toggle('air', on && !!s.air); $('#jump').textContent = on ? s.air ? '上へ' : s.walk ? '跳ぶ' : '止める' : P.fly ? '上へ' : '跳ぶ'; $('#fly').setAttribute('aria-pressed', P.fly); $('#view').style.visibility = P.fly && !on ? 'hidden' : ''; $$('[data-ride]').forEach(b => b.setAttribute('aria-pressed', on && b.dataset.ride === ride.k)); nvSet(ride?.nv || 0); side(); };
const nvSet = v => { if (ride) ride.nv = v; if (post) post.nv = v; B_.toggle('nv', v > 0); B_.toggle('nv2', v > 1); $('#nv').setAttribute('aria-pressed', v > 0); }, B_ = document.body.classList;
const mount = async k => { bar.classList.add('wait'); try { await rideReady(); if (ride.on && ride.k === k) ride.off(); else if (ride.k === k && ride.near()) ride.toggle(); else await ride.get(k); if (ride.on) cars(false); } catch (e) { console.error(e); } finally { bar.classList.remove('wait'); } };
const rideKey = c => { if (!ride) return; if (c === 'KeyE') ride.toggle(); if (!ride.on) return; if (c === 'KeyH') ride.horn(); if (ride.arms) { if (c === 'KeyN') nvSet((ride.nv + 1) % 3); if (c === 'KeyF' || c === 'KeyG') ride.gun = true; } };
const pad = $('#pad'); let pv = [0, 0];
  if (pad) { const mv = e => { const b = pad.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1, l = Math.max(1, Math.hypot(x, y));
  pv = [x / l, -y / l]; pad.firstElementChild.style.transform = `translate(${pv[0] * 34}px,${-pv[1] * 34}px)`; }; pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); mv(e); });
  pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) mv(e); }); pad.addEventListener('pointerup', () => { pv = [0, 0]; pad.firstElementChild.style.transform = ''; });
  // 飛んでいる間の「上へ」は、押している間だけ上がる
  const J = $('#jump'), up = () => { keys.Space = 0; }; J.addEventListener('pointerdown', () => { keys.Space = 1; if (!P.fly && !ride?.on) setTimeout(up, 120); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) J.addEventListener(k, () => (P.fly || ride?.on) && up());
  const held = (q, a, b) => { const e = $(q); e.addEventListener('pointerdown', a); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) e.addEventListener(k, b); }; held('#down', () => { keys.KeyC = 1; }, () => { keys.KeyC = 0; }); held('#gun', () => { if (ride) ride.gun = true; }, () => { if (ride) ride.gun = false; }); $('#gun2').addEventListener('pointerdown', () => ride?.fire()); $('#nv').addEventListener('click', () => nvSet((ride.nv + 1) % 3)); $('#exit').addEventListener('click', () => ride?.toggle()); $('#horn').addEventListener('pointerdown', () => ride?.horn());
  $('#fly').addEventListener('click', () => fly()); $('#view').addEventListener('click', () => { P.third = !P.third; }); }

// ── 人の動き
const C2 = p => map.col.floor(p.x, p.y, p.z + .5, 200);
export function step(dt) {
  const go = P.down > 0 ? 0 : 1; if (!go) P.down = Math.max(0, P.down - dt);
  const f = ((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + pv[1]) * go, s = ((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + pv[0]) * go, run = keys.ShiftLeft || keys.ShiftRight || Math.hypot(...pv) > .92,
    c = Math.cos(P.yaw), n = Math.sin(P.yaw), l = Math.max(1, Math.hypot(f, s)); let wx = (c * f + n * s) / l, wy = (n * f - c * s) / l;
  if (P.fly) { const k = (run ? 42 : 14) * dt, u = Math.sin(P.pitch) * f; P.p.x += wx * k * Math.cos(P.pitch); P.p.y += wy * k * Math.cos(P.pitch); P.p.z += (u + (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0)) * k;
    under.keep(P.p); return; }
  const sp = run ? 6.4 : 2.6, a = go ? P.on ? 14 : 3 : P.on ? 4.5 : .15; P.v.x += (wx * sp - P.v.x) * Math.min(1, a * dt); P.v.y += (wy * sp - P.v.y) * Math.min(1, a * dt); P.v.z -= (go ? 12.5 : 9.8) * dt;
    if (keys.Space && P.on && go) { P.v.z = 5.0; P.on = false; }
  const rz = map.inRoom?.(P.p); if (rz && !rz.on && !map.col.floor(P.p.x, P.p.y, P.p.z + .46, 5)) { P.v.set(0, 0, 0); P.air = 0; return; }      // 室内の床がまだ置かれていない間は、落とさずに待つ
  const sub = Math.max(1, Math.ceil(P.v.length() * dt / .12)), h = dt / sub, C = map.col; for (let i = 0; i < sub; i++) {
    const x0 = P.p.x, y0 = P.p.y, z0 = P.p.z + P.v.z * h; let ok = false;
    for (const w of [P.r, .2, .08]) {                       // 狭いくぼみで両側から押されて壁の向こうへ出そうなときは、体を細くしてやり直す
      P.p.set(x0 + P.v.x * h, y0 + P.v.y * h, z0); C.keep(P.p, P.r); let top = false;
      for (const k of [.62, 1.05, P.h - P.r]) { const q = new T.Vector3(P.p.x, P.p.y, z0 + k), b = q.clone(); if (C.push(q, w, z0 + .40, z0 + P.h)) { P.p.x += q.x - b.x; P.p.y += q.y - b.y;
        if (k > 1.2 && q.z < b.z - .002) top = true; } }
      const dx = P.p.x - x0, dy = P.p.y - y0, l = Math.hypot(dx, dy); ok = true;
        if (l > 1e-4) for (const k of [.75, 1.3]) { const t = C.ray({ x: x0, y: y0, z: z0 + k }, { x: dx / l, y: dy / l, z: 1e-6 }, l + .02); if (t && !t.tree && Math.abs(t.n[2]) < .5) { ok = false; break; } }
      if (ok) { if (top) P.v.z = Math.min(P.v.z, 0); break; }
    }
    if (!ok) { P.p.x = x0; P.p.y = y0; P.v.x *= .2; P.v.y *= .2; }
    let g = null; for (const [ox, oy] of [[0, 0], [.17, 0], [-.17, 0], [0, .17], [0, -.17]]) { const q = C.floor(P.p.x + ox, P.p.y + oy, z0 + .46, 4); if (q && (!g || q.z > g.z)) g = q; }
      if (!g && rz?.on && !C.floor(P.p.x, P.p.y, z0 + .46, 200)) g = { z: rz.fl };      // 室内で、下に何も無い所（壁の中や、床の張られていない隅）では、その区画の床の高さで受け止める
      if (g && P.v.z <= .01 && P.p.z <= g.z + (P.on ? .34 : .02)) { P.p.z += (g.z - P.p.z) * (P.p.z < g.z ? Math.min(1, h * 18 + .12) : 1); if (P.p.z < g.z - .5) P.p.z = g.z; P.v.z = 0; P.on = true;
      } else P.on = false;
  }
  // 足の下に床が無くなったら、最後に立っていた所へ戻す
  if (P.on) { P.air = 0; if ((P.t = (P.t || 0) + dt) > .5) { P.t = 0; (P.ok2 ||= P.p.clone()).copy(P.ok ||= P.p.clone()); P.ok.copy(P.p);
    } } else if ((P.air = (P.air || 0) + dt) > 1.2 && (P.p.z < -45 || !C2(P.p))) { P.p.copy(P.ok2 || { x: 8, y: -12, z: 0 }); P.v.set(0, 0, 0); P.air = 0; }
}

// ── カメラ。揺れ（show.shake）は、向きを決めたあとに足す
const view = new T.Vector3(), eye = new T.Vector3();
export function look(dt) {
  view.set(Math.cos(P.pitch) * Math.cos(P.yaw), Math.cos(P.pitch) * Math.sin(P.yaw), Math.sin(P.pitch)); eye.copy(P.p); eye.z += P.fly ? 0 : 1.60; const on = P.third && !P.fly;
    if (on) { const o = new T.Vector3(eye.x + Math.sin(P.yaw) * .35, eye.y - Math.cos(P.yaw) * .35, eye.z + .12), b = view.clone().negate(), h = map.col.ray(o, b, 3.6);
    cam.position.copy(o).addScaledVector(b, Math.max(.25, (h ? h.t : 3.6) - .18)); } else cam.position.copy(eye); cam.lookAt(cam.position.x + view.x, cam.position.y + view.y, cam.position.z + view.z);
  const k = show?.shake; if (k?.on) { cam.position.x += k.p[0]; cam.position.y += k.p[1]; cam.position.z += k.p[2]; cam.rotateX(k.r[0]); cam.rotateY(k.r[1]); cam.rotateZ(k.r[2]); } cam.updateMatrixWorld();
  av.visible = on && !loading; if (on) av.update(dt, P, cam);
}

// 頁の拡大を止める（iPhone は viewport の指定だけでは止まらない）。ボタンの連打は touch-action で止め、それ以外の所の 2 度たたきはここで止める。それでも拡大されたら、指を離したときに等倍へ戻す
{ const no = e => { if (e.cancelable) e.preventDefault(); }, o = { passive: false }; let at = 0; for (const k of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(k, no, o);
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) no(e); }, o);
  document.addEventListener('touchend', e => { const n = e.timeStamp; if (n - at < 400 && !e.target.closest?.('button,a,summary,input')) no(e); at = n; if (!e.touches.length) back(); }, o);
  const m = $('meta[name=viewport]'), v = m.content, V = window.visualViewport; let w = 0; const back = () => { if (w || !V || V.scale < 1.01) return; w = 1; m.content = v.replace('maximum-scale=1', 'minimum-scale=1,maximum-scale=1.001'); scrollTo(0, 0); setTimeout(() => { m.content = v; w = 0; }, 60); };
  V?.addEventListener('resize', () => setTimeout(back, 350)); }
// ── 壊す: 種類を選び、狙って押す。部品（fx/）は、初めて選んだときに読み込む
let show = null, kind = '', mode = 'implode', hold = null, getting = null, inner = null, innerP = null; const bar = $('#fx');
const indoor = () => inner ||= import('./fx/show.js').then(({ Show }) => { const s = window.show0 = new Show({ renderer: R, scene: S, map, cam, P, post, quality, knock: (d, p) => av.knock?.(d, p) }); innerP = s.inner(); return s; });      // 建物の中を見せる部品（始めの画面が出ている間に読む）
const ready = soft => { if (!soft && window.show0) show0.hurry = true; return getting ||= (async () => { bar.classList.add('wait'); try { const s = await indoor(); await s.load(); show = window.show = s; s.hurry = false; show.onspeed = side; show.onwait = v => bar.classList.toggle('wait', v);/*カモ*/ { const f = show.fire; show.fire = function (k, h, ...a) { if (ducks) ducks.bang(h?.p); return f.call(this, k, h, ...a); }; }/*カモここまで*/
  side(); } finally { bar.classList.remove('wait'); } return show; })().catch(e => { getting = inner = null; if (window.show0?.peek) show0.peek.early = false; console.error(e); throw e; }); };
// 当たり判定の木は幹だけなので、葉の茂った所（卵形とみなす）に当たるかを別に調べる
const crown = (o, d, m) => {
  const V = map.veg, I = V?.I; if (!I) return null; const hh = d.x * d.x + d.y * d.y; let b = m, r = null; for (let i = 0; i < V.M; i++) {
    const k = i * 8, x = I[k] - o.x, y = I[k + 1] - o.y, v = V.V[I[k + 6]]; if (!v || I[k + 5] <= 0) continue; const A = v.real[1] * I[k + 4] * .85, c = x * d.y - y * d.x;
      if (c * c > A * A * hh || x * d.x + y * d.y < -A) continue; const H = v.real[0] * I[k + 5], z0 = v.cb * I[k + 5] * .8, C = (H - z0) / 2, w = A / C, z = (I[k + 2] + z0 + C - o.z) * w, dz = d.z * w,
      a = hh + dz * dz, e = x * d.x + y * d.y + z * dz, q = e * e - a * (x * x + y * y + z * z - A * A); if (q <= 0) continue;
    const s = Math.sqrt(q), t = (e - s) / a + Math.min(1.2, s / a * .6); if (t > 1 && t < b) { b = t; r = { t, n: [0, 0, 1], i: -1, tree: true }; }
  } return r;
};
// 画面の (x, y)（-1〜1。まん中が 0）から見た先。leaf = 木の葉にも当てる
const aim = (x = 0, y = 0, leaf = false) => { const o = cam.position, d = x || y ? new T.Vector3(x, y, .5).unproject(cam).sub(o).normalize() : view.clone(), g = map.col.ray(o, d, 900),
  h = leaf && crown(o, d, g ? g.t : 900) || g;
  return { o: o.toArray(), d: d.toArray(), t: h ? h.t : 0, n: h ? h.n : [0, 0, 1], i: h ? h.i : -1, tree: !!h?.tree, sky: !h, p: o.clone().addScaledVector(d, h ? h.t : 90).toArray() }; };
let early = 0;      // 用意ができる前のタップの数。撃つのは最後の 1 回だけ
const LEAF = /^(blast|shell|fire)$/, press = async (x, y) => { if (!kind) { if (ride?.arms) ride.fire(); return; } show?.sound?.wake?.(); const k = kind, h = aim(x, y, LEAF.test(k)); if (k === 'beam') hold = { at: [x, y] }; const q = hold, z = show ? 0 : ++early;
  await ready(); if (z && z !== early) return; boom = 7000; show.sound?.wake?.(); if (k === 'beam') { if (hold !== q) return; q.run = await show.fire(k, h, { mode }); if (hold !== q) q.run?.stop?.(); } else await show.fire(k, h, { mode });
  }, release = () => { if (hold) { hold.run?.stop?.(); hold = null; } };
const pick = (k, m) => { if ($('#kind').hidden) open(true); if (m) mode = m; else if (k === kind && kind === 'collapse') mode = { implode: 'topple', topple: 'quake', quake: 'implode' }[mode]; else kind = k === kind ? '' : k;
  if (kind) ready().then(s => s.sound?.wake?.()).catch(() => { }); side(); };
const side = () => { $$('[data-fx]').forEach(b => b.setAttribute('aria-pressed', b.dataset.fx === kind)); $$('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode));
  $('#mode').hidden = kind !== 'collapse'; $('#side').hidden = !kind && !show?.any; $('#dot').hidden = !kind || document.pointerLockElement !== cv; cv.style.cursor = kind ? 'crosshair' : '';
  $$('[data-s]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.s === (show ? show.speed : 1))); $('#snd').classList.toggle('off', !!show?.sound?.mute);
  $('#keys').textContent = ride?.on && !kind ? ride.sp.air ? 'WASD 移動　Space 上へ　C 下へ　Shift 速く　クリック ロケット　F 機関砲　N 暗視　V 視点　E 降りる' : ride.sp.walk ? 'WASD 移動　Shift 走る　Space 跳ぶ・噴射　クリック 電磁砲　F 機関砲　N 暗視　V 視点　E 降りる' : ride.sp.arms ? 'WASD 移動　Space 止まる　クリック 主砲　F 機銃　N 暗視　V 視点　E 降りる' : 'WASD 移動　Space ブレーキ　Shift 速く　H 鳴らす　V 視点　E 降りる' : kind ? 'クリック 発動　ドラッグ 見回す　Q 遅く　P 止める　T もう一度　R 戻す' : (ride?.near() ? 'E 乗る　' : '') + 'WASD 移動　Shift 走る　Space 跳ぶ　V 視点　F 飛ぶ　1–8 壊す'; };
const speed = v => ready().then(s => { s.speed = v; side(); }).catch(() => { }), KS = [1, .5, .25, .1]; let last = 1;
const hot = c => { const m = /^(?:Digit|Numpad)([1-8])$/.exec(c); if (m) pick($$('[data-fx]')[m[1] - 1].dataset.fx); if (!show) return; if (c === 'KeyQ') speed(KS[(KS.indexOf(show.speed) + 1) % 4]);
  if (c === 'KeyP') { if (show.speed) last = show.speed; speed(show.speed ? 0 : last); } if (c === 'KeyT') show.again(); if (c === 'KeyR') show.reset(); if (c === 'KeyM') $('#snd').click(); };
$$('[data-fx]').forEach(b => b.addEventListener('click', () => { pick(b.dataset.fx); b.blur(); })); $$('[data-m]').forEach(b => b.addEventListener('click', () => { pick(kind, b.dataset.m); b.blur(); }));
  $$('[data-s]').forEach(b => b.addEventListener('click', () => { speed(+b.dataset.s); b.blur(); }));
$('#again').addEventListener('click', e => { show?.again(); e.currentTarget.blur(); }); $('#undo').addEventListener('click', e => { show?.reset(); e.currentTarget.blur(); });
  $('#snd').addEventListener('click', e => { if (show?.sound) show.sound.mute = !show.sound.mute; e.currentTarget.blur(); side(); });
// 録画: 画面（と音）を、そのまま動画のファイルに保存する
let rec = null; $('#rec').addEventListener('click', e => {
  const b = e.currentTarget; b.blur(); if (rec) { rec.stop(); return; } const s = cv.captureStream(60), a = show?.sound?.stream?.(); a?.getAudioTracks().forEach(t => s.addTrack(t));
    const ty = ['video/mp4;codecs=avc1.640034,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t)), L = []; if (!ty) return;
  rec = new MediaRecorder(s, { mimeType: ty, videoBitsPerSecond: 28e6 }); rec.ondataavailable = q => { if (q.data.size) L.push(q.data); };
    rec.onstop = () => { const l = document.createElement('a'), d = new Date(), z = v => String(v).padStart(2, '0'); l.href = URL.createObjectURL(new Blob(L, { type: ty.split(';')[0] }));
    l.download = `SFC_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.${/mp4/.test(ty) ? 'mp4' : 'webm'}`; l.click();
    setTimeout(() => URL.revokeObjectURL(l.href), 6e4); s.getVideoTracks().forEach(t => t.stop()); rec = null; b.setAttribute('aria-pressed', false); }; rec.start(500); b.setAttribute('aria-pressed', true);
});

// ── 季節・天気・時刻
// 描く大きさは、画面に出ている枠（canvas）の実際の大きさに合わせる。innerHeight は、アドレスバーの出し入れや回転の直後に枠とずれることがあり、それで決めると絵が縦に伸びる
let sw = 0, sh = 0; function size() { const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight; if (w === sw && h === sh) return; sw = w; sh = h; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
{ const late = () => { size(); setTimeout(size, 120); setTimeout(size, 600); }; for (const [o, k] of [[window, 'resize'], [window, 'orientationchange'], [window, 'pageshow'], [window.visualViewport, 'resize']]) o?.addEventListener(k, late); if (window.ResizeObserver) new ResizeObserver(size).observe(cv); size(); }
const people = () => { $('#who').innerHTML = Object.keys(LOOKS).map((k, i) => `<button data-w="${k}" aria-label="${k[0] === 'f' ? '女子学生' : '男子学生'} ${i % 3 + 1}" aria-pressed="${k === who}">${icon(k, st.season !== 'summer')}</button>`).join(''); };
$('#who').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (!b || b.dataset.w === who) return; who = b.dataset.w; try { localStorage.sfcWho = who; } catch { } people(); body(); });
async function apply() { await map.set(st); people(); $$('[data-k]').forEach(b => b.setAttribute('aria-pressed', String(st[b.dataset.k]) === b.dataset.v)); $('#hour').value = st.hour;
  $('#ht').textContent = `${Math.floor(st.hour)}:${String(Math.round(st.hour % 1 * 60)).padStart(2, '0')}`; $('#sky').textContent = [$('[data-k=season][aria-pressed=true]')?.textContent, $('[data-k=weather][aria-pressed=true]')?.textContent, $('#ht').textContent].join('　'); }
  $('#sky').addEventListener('click', e => e.currentTarget.setAttribute('aria-expanded', $('#ui').classList.toggle('on')));
$$('[data-k]').forEach(b => b.addEventListener('click', () => { st[b.dataset.k] = b.dataset.v; if (st.season === 'summer' && st.weather === 'snow') st.weather = 'clear'; apply(); b.blur(); }));
  $('#hour').addEventListener('input', e => { st.hour = +e.target.value; clearTimeout(window._h); window._h = setTimeout(apply, 60); });
// 演出の板は、始めは畳んでおく
const cars = v => { $('#cars').hidden = !v; $('#shut').hidden = !v; $('#open').hidden = $('#ropen').hidden = v; if (v) rideReady().catch(() => { }); }; $('#ropen').addEventListener('click', () => cars(true)); $$('[data-ride]').forEach(b => b.addEventListener('click', () => { b.blur(); mount(b.dataset.ride); }));
const open = v => { $('#cars').hidden = true; $('#kind').hidden = $('#shut').hidden = !v; $('#open').hidden = $('#ropen').hidden = v; $('#open').setAttribute('aria-expanded', v); if (!v && kind) { kind = ''; side(); } }; $('#open').addEventListener('click', () => open(true)); $('#shut').addEventListener('click', () => open(false)); if (Q.has('fx') || Q.has('shot')) open(true);
await apply(); side();
// 始めの画面: 始まる場所を描くのに要る物（人の体、建物の中、カモ、ぐるりの景色）を、この画面に隠れている間に描き終えてから「はじめる」を出す。待つのは長くて 9 秒（?wait=秒 で変えられる）
let calm = false, idle = false /* 隠れている間は描かない */; const settle = async () => {
  await shown; idle = true; const end = performance.now() + (Q.has('wait') ? +Q.get('wait') : 9) * 1000, over = () => performance.now() > end, Z = t => new Promise(r => setTimeout(r, t)), till = async f => { while (!over() && !f()) await Z(40); }, fr = () => new Promise(r => requestAnimationFrame(r)), y = P.yaw;
  const tw = window.settled = {}; let t = performance.now(); const T_ = k => { const n = performance.now(); tw[k] = Math.round(n - t); t = n; };
  try { await till(() => !loading); T_('人'); feet.make(); let ok = 0; indoor().then(() => innerP).catch(() => { }).then(() => { ok = 1; }); await till(() => ok); T_('室内'); calm = true; await till(() => ducks !== 0); T_('カモ');
    await till(() => map.calm()); T_('映り込み'); map.cook2(cam); await till(() => map.calm()); if (!over() && window.show0?.both) { await Promise.race([show0.both(S).catch(() => { }), Z(Math.max(0, end - performance.now()))]); T_('計算プログラム'); } idle = false; for (let i = 1; i <= 6 && !over(); i++) { P.yaw = y + i * Math.PI / 3; await fr(); } P.yaw = y; T_('ぐるり');
    const g = []; let a = await fr(); while (!over()) { const b = await fr(); g.push(b - a); a = b; const l = g.slice(-4), M = Math.max(...l); if (l.length > 3 && (M < 70 || M < Math.min(...l) * 1.5)) break; } T_('落ち着き');
    // 画面の細かさも、ここで決めておく（始めてから変えると、変えるたびに止まる）。落としても速くならなければ、元のまま
    // 隠れている間は、コマの間隔では GPU の重さが分からない。描き終わるまで待って計り、細かさ 1 と 0.5 の時間から、1 コマ 34 ms に収まる細かさを決める
    const gl = R.getContext(), px = new Uint8Array(4), one = () => { const t = performance.now(); draw(1 / 60, 0); R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    const take = async () => { one(); await fr(); const l = []; for (let i = 0; i < 2; i++) { l.push(one()); await fr(); } return Math.min(...l); }, put = f => { fine = f; R.setPixelRatio(PR * f); rest = 1500; paceWas = null; };
    const m = await take(); tw.コマ = [Math.round(m)];
    if (m > 38 && fine > .5) { const f0 = fine; put(f0 * .5); const k = await take(), b = (m - k) / .75; tw.コマ.push(Math.round(k)); if (b < m * .2) { put(f0); paceHold = 8000; } else put(Math.max(.5, f0 * Math.sqrt(Math.min(1, Math.max(0, (34 - m + b) / b))))); await fr(); }
    tw.細かさ = +fine.toFixed(2); T_('細かさを決める'); } finally { calm = true; idle = false; P.yaw = y; } };
// 光の地図は、小さい絵で始めて、「はじめる」が出たあとで元の細かさに替える。近い棟から 1 枚ずつ、演出の合間に
const sharp = () => { const at = {}; for (const o of Object.values(map.mesh).flat()) { const n = map.J.light[o.userData.c.lm]; if (n && !o.isInstancedMesh) at[n] = Math.min(at[n] ?? 1e9, Math.hypot(o.position.x - P.p.x, o.position.y - P.p.y)); }
  return map.fine(n => n === 'ground' ? -1 : at[n] ?? 1e8, async () => { do await new Promise(r => setTimeout(r, 300)); while (boom > 0 || getting && !show); }).then(() => { window.sharpAt = Math.round(performance.now()); }).catch(() => { }); };
{ const L = $('#load'), go = () => { L.classList.add('out'); if (warmT > 0) warmT = 6;      // 始めた直後の数秒は、演出の用意と重ねない
    setTimeout(() => L.remove(), 700); }; if (Q.has('shot') || Q.has('at') || Q.has('go')) L.remove(); else setTimeout(() => settle().catch(e => console.info('用意の途中で始める: ' + e.message)).then(() => { $('#bar').hidden = true; const b = $('#go'); b.hidden = false; b.focus({ preventScroll: true }); b.addEventListener('click', go, { once: true }); }).finally(sharp)); }
  Object.assign(window, { apply, st, step, look, foot, keys, aimAt: aim, pick, fx: async (k, h, o = {}) => (await ready()).fire(k, h || aim(0, 0, LEAF.test(k)), { mode, ...o }), getShow: () => ready() });
if (Q.get('at')) { const [e, t] = Q.get('at').split('>').map(s => s.split(',').map(Number)); P.fly = true; P.p.set(...e); const d = [t[0] - e[0], t[1] - e[1], t[2] - e[2]]; P.yaw = Math.atan2(d[1], d[0]);
  P.pitch = Math.atan2(d[2], Math.hypot(d[0], d[1])); cam.fov = +(Q.get('fov') || 40); cam.updateProjectionMatrix(); }
/*カモ*/
// ── 鴨池のカモ（duck/）。人の体を読み終えたあと、池から 130 m ほどに近づいたら読みこむ。遠いあいだは、0.5 秒に 1 回、距離を見るだけ
let boom = 0;      // 演出の残り時間（ミリ秒）。この間は、重いときに画面を先に粗くしておく
let ducks = null, duckT = 0; const duck = (dt, real) => { if (ducks) { ducks.speed = show ? show.speed : 1; ducks.update(dt, cam, P); return; } if (ducks !== null || (duckT -= real) > 0) return; duckT = .5; if (!Q.has('shot') && loading) return;
  if (Math.min(...[P.p, cam.position].map(p => Math.hypot(Math.max(-135 - p.x, 0, p.x + 26), Math.max(-168 - p.y, 0, p.y + 104)))) > 130) return; ducks = 0; import('./duck/index.js').then(m => m.load({ R, S, map, cam, quality })).then(d => { ducks = window.ducks = d; }).catch(e => console.info('カモを出さない: ' + e.message)); };
/*カモここまで*/
// ── 1 コマ: 時間の速さ → 人とカメラ → 剛体・煙・草木 → 影の地図 → 描く
const eyeA = window.eyeA = new Eye(R, { fast: Q.has('shot') });
$('#c').addEventListener('webglcontextlost', () => { if (quality === 'low' && !document.hidden) try { localStorage.sfcLite = Math.min(2, lite + 1) + ',' + Date.now(); } catch { } });
$('#c').addEventListener('webglcontextrestored', () => location.reload());      // 空からの環境光と遠くの木は、GPU の中にしか無いので、戻っても消えたまま
const feet = window.feet = new Steps(map, S);      // 足音
// 乗っている人の体と、画面の数字・照準
const PR_ = { p: P.p, v: new T.Vector3(), yaw: 0, pitch: 0, on: true, fly: false, down: 0, third: true, r: .32, h: 1.72 }, body_ = dt => { const see = !!ride.sp.seat && !loading && av !== doll && P.third; av.visible = see; if (see) { PR_.yaw = ride.yaw; PR_.seat = ride.rider(av); av.update(dt, PR_, cam); } };
const hv = new T.Vector3(); let hudT = 0; const hud = () => { if (!ride?.on) return; if (ride.arms) { const a = ride.sight(), g = $('#pip'); hv.set(...a.p).project(cam); const ok = hv.z < 1 && Math.abs(hv.x) < 1.2 && Math.abs(hv.y) < 1.2; g.style.opacity = ok ? 1 : 0; if (ok) g.style.transform = `translate(${(hv.x * .5 + .5) * sw}px,${(.5 - hv.y * .5) * sh}px)`; $('#cool').style.transform = `scaleX(${1 - Math.min(1, ride.cool / (ride.k === 'tank' ? 3.4 : .7))})`; } if ((hudT = (hudT + 1) % 6)) return; $('#kmh').textContent = Math.round(Math.hypot(ride.v.x, ride.v.y) * 3.6); $('#alt').textContent = ride.sp.air ? Math.max(0, Math.round(ride.agl)) + ' m' : ''; };
const sim = dt => { const s = show ? show.tick(dt) : dt; if (ride?.on) { ride.step(dt); if (ride.on) { ride.look(dt); body_(dt); } else look(dt); } else { step(P.down ? s : dt); ride?.rest(dt); look(P.down ? s : dt); } if (hold?.run) hold.run.aim(aim(...hold.at)); if (show) show.update(s, dt); if (!ride?.on) feet.update(P.down ? s : dt, P, av === doll ? null : av, cam); hud();/*カモ*/ duck(s, dt);/*カモここまで*/ return s; };
// 手前の描く限り(near)を、まわりの空き具合で 3 段に切り替える。12 cm のまま遠くを見ると、奥行きの細かさが足りず、ほとんど重なった 2 枚の面（壁と窓の裏など）が 1 コマごとに入れ替わってちらつく
// 少しずつ変えると、変えること自体でちらつくので、段にする。撮影の道具からは window.nearLock で止められる
const NEAR = [.12, .3, 1], nTri = new T.Triangle(), nP = new T.Vector3(), nAt = new T.Vector3(1e9, 0, 0); let nLv = 0;
const nearFit = () => {
  const p = cam.position; if (window.nearLock) return; if (nAt.distanceToSquared(p) > 1e-6) { nAt.copy(p); const r = 4, C = map.col, F = C.F; let m = r; C.near(p.x - r, p.y - r, p.x + r, p.y + r, i => { const o = i * 9; if (F[o] > 9e6 || Math.min(F[o + 2], F[o + 5], F[o + 8]) > p.z + m || Math.max(F[o + 2], F[o + 5], F[o + 8]) < p.z - m) return; nTri.a.fromArray(F, o); nTri.b.fromArray(F, o + 3); nTri.c.fromArray(F, o + 6); m = Math.min(m, nTri.closestPointToPoint(p, nP).distanceTo(p)); });
    if (ride?.on && !P.third) m = Math.min(m, .3); else if (P.third) m = Math.min(m, Math.max(0, Math.hypot(p.x - P.p.x, p.y - P.p.y, Math.max(0, p.z - P.p.z - 1.7, P.p.z - p.z)) - .5)); const w = m * .5; while (nLv && w < NEAR[nLv]) nLv--; while (nLv < 2 && w > NEAR[nLv + 1] * 1.3) nLv++; }
  if (cam.near !== NEAR[nLv]) { cam.near = NEAR[nLv]; cam.updateProjectionMatrix(); } };
// 最初のコマを描く前に、景色の計算プログラムを裏でまとめて作ってもらう（描きながら 1 つずつ作ると、10 秒以上止まる）。shown = 最初の 2 コマが出た
let shown_, shown = new Promise(r => { shown_ = r; }); const first = async () => {
  if (Q.has('shot') || !R.compile || !R.extensions.has('KHR_parallel_shader_compile')) return; const t = performance.now(), Z = ms => new Promise(r => setTimeout(r, ms)); const ok = async L => { for (const p of L) while (p.program && !p.isReady() && performance.now() - t < 20000) await Z(16); }, need = [], add = () => need.push(...map.cook(cam));
  nearFit(); map.update(0, cam, P.p); performance.mark('整えた'); add(); while (loading && performance.now() - t < 12000) await Z(30); performance.mark('人の体'); duck(0, 9); if (post) { const q = R.getRenderTarget(), m0 = post.q.material, rt = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType }); for (const [k, m] of Object.entries(post.m)) { R.setRenderTarget(k === 'last' ? null : rt); post.q.material = m; R.compile(post.qs, post.qc); need.push(R.properties.get(m).currentProgram); } post.q.material = m0; R.setRenderTarget(q); } { const q = R.getRenderTarget(); R.setRenderTarget(eyeA.rt); R.compile(eyeA.qs, eyeA.cam); need.push(R.properties.get(eyeA.qs.children[0].material).currentProgram); R.setRenderTarget(q); } add(); await ok(need.filter(Boolean)); performance.mark('計算プログラム'); await ok(map.cook(cam)); performance.mark('描き始め');      // 人の体も、描く前に
  window.firstMs = Math.round(performance.now() - t); };
// 閃光の間は、目の慣れの計測を休む
const draw = (dt, s) => { nearFit();/*カモ*/ if (ducks) ducks.draw(cam);/*カモここまで*/ eyeA.take(); map.update(s, cam, P.p); ride?.shade?.draw(); eyeA.before(dt, map); if (post?.nv) post.nvG = map.sky?.night || st.hour < 6 || st.hour > 18 ? post.nv > 1 ? .12 : .13 : post.nv > 1 ? .5 : .9; if (post) try { post.render(S, cam, s); } catch (e) { console.error(e); post = null; R.setRenderTarget(null); R.render(S, cam);
  } else R.render(S, cam); if (!(post?.nv || post?.glare > .04 || post?.grade?.w > .01)) eyeA.after(dt); };
// 間に合わないときだけ画面の細かさを落とす。落としても 1 割も速くならなければ（描く物の数で決まっている）、元に戻してしばらく触らない。落としたあとは、ときどき 1 段細かくしてみて、遅くならなければそのままにする
// 録画中は、動画の大きさが途中で変わらないように動かさない（撮影の道具からは loop を通らないので、働かない）
const PR = R.getPixelRatio(); let fine = 1, ma = 16, rest = 2500, paceWas = null, paceHold = 0, paceBack = 8000;
const pace = ms => { if (ms > 1000 || rec) return; if (boom > 0) { boom = hold?.run ? 7000 : boom - ms; if (boom <= 0) { paceHold = 0; rest = 0; } }
  ma += (Math.min(ms, 150) - ma) * .06; rest -= ms; paceHold -= ms; if (boom > 0 && fine > .51 && ms > 24 && (fine > .76 ? ma > 20 : rest <= 0 && ma > 32)) { paceWas = null; fine = Math.max(.5, Math.min(.75, fine * .8)); rest = 500; R.setPixelRatio(PR * fine); return; } if (rest > 0) return; const hot = getting && !show;      // 演出の用意の間は、遅いのが一時のことなので、細かさを上げ下げして試さない（作り直すたびに止まる）
  const set = (f, w) => { paceWas = w ? [fine, ma] : null; fine = f; rest = 1200; R.setPixelRatio(PR * fine); };
  if (paceWas && !hot) { const [f, m] = paceWas; paceWas = null; if (fine < f && ma > m * .9) { paceHold = 12000; return set(f); } if (fine > f && ma > 24 && ma > m * 1.12) { paceHold = paceBack; paceBack = Math.min(paceBack * 2, 120000); return set(f); } if (fine > f) paceBack = 8000; }
  if (ma > 36 && fine > .5 && paceHold <= 0) { set(fine * .8, !hot); if (hot) paceHold = 5000; } else if (!hot && fine < 1 && boom <= 0 && (ma < 21 || (paceHold <= 0 && ma < 34))) { paceHold = Math.max(paceHold, 3000); set(Math.min(1, fine * 1.25), 1); } };
let warmT = 3, warmX = 8; const early_ = real => { if (warmT <= 0 || Q.has('shot') || Q.has('at')) return; if (!inner) indoor().catch(() => { inner = null; }); if (loading || $('#load') && (!calm || quality === 'low' || $('#film').open) || !window.show0?.peek?.pic && (warmX -= real) > 0 /* 室内の用意が先 */ || (warmT -= real) > 0) return; ready(1).catch(() => { }); };      // 演出の部品と描画プログラムは、選ばれる前から裏で用意しておく（選んでからだと、スマホで数秒止まる）
let t0 = performance.now(), fr = 0, ft = t0; const loop = now => { nF++; const dt = Math.min(.05, Math.max(0, (now - t0) / 1000)); pace(now - t0); early_(dt); t0 = now; { const s = sim(dt); if (!idle) draw(dt, s); }
  if (++fr >= 30) { const f = 30000 / (now - ft); ft = now; fr = 0; window.FPS = f; const e = $('#fps'); if (e) e.textContent = `${f.toFixed(0)} fps`; } requestAnimationFrame(loop); };
window.sim1 = sim; window.draw1 = draw; window.nearFit_ = nearFit; window.frame = (dt = 1 / 60, n = 1) => { let s = 0; for (let i = 0; i < n; i++) s += sim(dt); draw(dt, s); }; if ($('#load') && !Q.has('shot') && !Q.has('at')) indoor().catch(() => { inner = null; }); if (!Q.has('shot') && !Q.has('doll') || Q.has('who')) body(); first().catch(e => console.info('先に作れなかった: ' + e.message)).then(() => { requestAnimationFrame(n => { t0 = n; loop(n); requestAnimationFrame(() => requestAnimationFrame(() => { map.cook2(cam); shown_(); })); }); });
