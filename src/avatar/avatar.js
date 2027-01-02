// 人のアバター: 体（body.js）を、動き（motion.js）で動かす。使い方は Avatar の説明
import * as T from '../../lib/three.module.min.js';
import { loadMotion, Motion, Rig } from './motion.js';
import { clamp, step, damp, cross, sub, add, norm, dot } from './ik.js';
import { U } from '../uber.js';
const FG = ['index', 'middle', 'ring', 'little'], D2 = Math.PI / 180;
// 指の形（度）: 開いた手・力を抜いた手・軽く握った手。4 本の指は [人さし指の側への開き, 節 1〜3 の曲げ（手のひらの面から）]、親指は [開き, 曲げ] を節ごとに 3 つと、指の腹を人さし指へ向けるひねり
const HAND = { index: [[4, 3, 8, 10], [-1, 20, 46, 60], [0, 46, 114, 146]], middle: [[0, 4, 9, 11], [0, 26, 56, 72], [1, 52, 124, 160]], ring: [[-3, 5, 11, 13], [2, 31, 64, 82], [2, 56, 130, 168]], little: [[-9, 6, 12, 14], [4, 35, 68, 86], [3, 58, 130, 168]], thumb: [[36, 12, 26, 10, 24, 10, 15], [22, 15, 6, 16, 0, 20, 30], [16, 26, -14, 36, -38, 40, 45]] };

export class Avatar {
  // map.col に floor(x, y, z0, dn) があればよい。who: 人の種類（looks.js。1 文字目が形の組）
  static async load(scene, map, { quality = 'high', who = 'm', base = './data/', seed = 1 } = {}) {
    const dir = base + 'avatar/', [skel, data] = await Promise.all([fetch(dir + (who[0] === 'f' ? 'skel_f.json' : 'skel.json')).then(r => { if (!r.ok) throw new Error('骨 ' + r.status); return r.json(); }), loadMotion(dir)]); let body = null; if (typeof location === 'undefined' || !/[?&]capsule/.test(location.search)) try { const { Body } = await import('./body.js'); body = await Body.load({ base: dir, dir, quality, who, skel, map }); } catch (e) { console.info('体の代わりに筒を使う: ' + e.message); }
    return new Avatar(scene, map, body || dummy(skel), skel, data, seed);
  }
  constructor(scene, map, body, skel, data, seed) {
    this.body = body; this.map = map; this.root = body.root; const L = body.bones; this.bones = L instanceof Map ? Object.fromEntries(L) : Array.isArray(L) ? Object.fromEntries(L.map(b => [b.name, b])) : L; this.rig = new Rig(skel, data.J.bones); this.make = () => new Motion(data, this.rig, { floor: (x, y, z, d) => map.col.floor(x, y, z, d), push: map.col.push ? (q, r) => map.col.push(q, r, q.z - r, q.z + r) : null, seed }); this.motion = this.make(); this.B = this.rig.B.map(n => this.bones[n]); this.root.rotation.order = 'ZYX'; scene.add(this.root); this.fade = 1; this.uf = { value: 1 };
    // 指: 節ごとの向きを、手のひらから見た角で決め、作られた形（開いた指）からの回転に直す。u: 指先の向き, n: 手のひらの向き, l: 人さし指の側
    this.fin = []; const K = this.rig.M; for (const s of 'LR') { if (!K['middle3' + s] || !this.bones['hand' + s]) continue; const dir = n => norm(sub(K[n + s].tail, K[n + s].head)), u = norm(sub(K['middle1' + s].head, K['hand' + s].head)), ac = sub(K['index1' + s].head, K['little1' + s].head), d3 = dir('middle3'); let n = norm(cross(ac, u)); if (dot(n, d3) < 0) n = n.map(v => -v); let l = norm(add(ac, u, -dot(ac, u))); l = norm(add(l, n, -dot(l, n)));
      const q = (d, p) => { const c = cross(d, p); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(...d), new T.Vector3(...p), new T.Vector3(...c))); }, face = (b, f, w, o) => { const a = add([0, 0, 0].map((_, i) => u[i] * Math.cos(b)), l, Math.sin(b)), d = add([0, 1, 2].map(i => a[i] * Math.cos(f)), n, Math.sin(f)); let p = add([0, 1, 2].map(i => -a[i] * Math.sin(f)), n, Math.cos(f)); if (w) { const c = cross(d, p), g = dot(c, l) > 0 ? -1 : 1; p = add([0, 1, 2].map(i => p[i] * Math.cos(w)), c, g * Math.sin(w)); } return q(d, p); };
      for (const f of [...FG, 'thumb']) { const j = []; for (let i = 1; i <= 3; i++) { const b = this.bones[f + i + s], d = dir(f + i); if (!b) break; j.push({ b, r: face(Math.atan2(dot(d, l), dot(d, u)), Math.asin(clamp(dot(d, n), -1, 1)), 0).invert() }); } if (j.length === 3) this.fin.push({ j, f, s: s === 'L' ? 0 : 1, face, K: HAND[f] }); } }
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; for (const m of [].concat(o.material)) this.thin(m); } });
  }
  // 近いときは、点の模様で間引いて透かす
  thin(m) {
    if (m.userData.thin) return; m.userData.thin = 1; const u = this.uf, f0 = m.onBeforeCompile, k0 = m.customProgramCacheKey?.bind(m); m.onBeforeCompile = (s, r) => { f0?.call(m, s, r); s.uniforms.uThin = u; s.fragmentShader = 'uniform float uThin;\n' + s.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, 'void main(){ if(uThin<.999){ float d=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(d>uThin) discard; }'); }; m.customProgramCacheKey = () => (k0 ? k0() : '') + 'thin'; m.needsUpdate = true;
  }
  get visible() { return this.root.visible; } set visible(v) { if (v && !this.root.visible) this.back = true; this.root.visible = v; if (!v) U.uBoN.value = 0; }        // 隠れていて、また現れたら、いまの場所と速さから始め直す
  // 1 コマ。P: game.js の状態（p 足元の位置, v 速さ, yaw・pitch 見ている向き, on 地面にいるか, fly, down 倒れている残りの秒, crouch 0〜1, strafe 体を見ている向きに向けたまま動く）
  update(dt, P, cam) {
    if (!(dt > 0)) dt = 1e-4; const still = !!this.back; if (still) { this.back = false; this.motion.first = true; } this.motion.box = this.body.bag !== false ? this.body.kit?.box : null; try { this.motion.update(dt, P); if (!Number.isFinite(this.motion.hip[2] + this.motion.root.x)) throw new Error('姿勢の値がこわれた'); } catch (e) { if (!this.bad) console.error(e); this.bad = (this.bad || 0) + 1; this.motion = this.make(); this.motion.update(dt, P); }        // 動きの計算で誤りが出ても、画面を止めずに、立った姿勢からやり直す
    const M = this.motion; if (M.left > 0 && P.down > 0) { P.down = Math.max(P.down, M.left); if (M.drive && P.on && P.v) { P.v.x = M.drive[0]; P.v.y = M.drive[1]; } }        // 起き上がるまで操作を待たせ、体が立つ所へゲームの位置を寄せる
    const r = M.root, q = M.q; this.root.position.set(r.x, r.y, r.z); this.root.rotation.set(0, 0, r.yaw); for (let i = 0; i < this.B.length; i++) { const b = this.B[i], j = i * 4; if (b) b.quaternion.set(q[j], q[j + 1], q[j + 2], q[j + 3]); } this.B[0].position.set(...M.hip); if (P.seat) P.seat(this);
    for (const e of this.fin) { const c = clamp(M.curl[e.s], 0, 1.25) / .6, k = Math.min(1, Math.floor(c)), A = e.K[k], B = e.K[k + 1], t = c - k, g = i => (A[i] + (B[i] - A[i]) * t) * D2, h = e.f === 'thumb'; let w = Q0.identity(); e.j.forEach((o, i) => { const r = e.face(g(h ? i * 2 : 0), g(h ? i * 2 + 1 : i + 1), h ? g(6) * (.5 + .25 * i) : 0).multiply(o.r); o.b.quaternion.copy(w).invert().multiply(r); w = r; }); }
    for (const s of 'LR') { const e = this.bones['eye' + s]; if (e) e.quaternion.setFromEuler(EU.set(0, M.eyes[1], M.eyes[0], 'ZYX')); }
    const jaw = this.bones.jaw; if (jaw) { this.jaw = (this.jaw || 0) + ((M.act?.n === 'down' ? .16 : .012 + .05 * M.ex * (.5 + .5 * Math.sin(M.br || 0))) - (this.jaw || 0)) * damp(9, dt); jaw.quaternion.setFromAxisAngle(YA, this.jaw); }
    this.root.updateMatrixWorld(true); this.body.update?.(dt, { motion: M, v: M.v, cam, P, still });
    if (cam) { const d = this.near(cam.position), f = step(.42, .95, d); this.uf.value = this.fade = f; const vis = f > .02; if (this.body.mesh) this.body.mesh.visible = vis; } this.cast();
  }
  // 地面や壁に落ちる影のもと。体を丸い棒の集まりにして、太陽から見た平面の上の位置を渡す（描く側は uber.js の bodySh）
  cast() {
    const B = this.bones, D = U.uBoD.value.copy(U.uSunD.value), X = U.uBoX.value, Y = U.uBoY.value, C = U.uBoC.value.setFromMatrixPosition(B.spine.matrixWorld); if (D.z < .03 || this.fade < .3) { U.uBoN.value = 0; return; }
    X.set(-D.y, D.x, 0); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(D, X); let n = 0; const J = k => { const e = B[k].matrixWorld.elements; return [e[12] - C.x, e[13] - C.y, e[14] - C.z]; }, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const rod = (a, b, r) => { U.uBoA.value[n].set(a[0] * X.x + a[1] * X.y, a[0] * Y.x + a[1] * Y.y + a[2] * Y.z, b[0] * X.x + b[1] * X.y, b[0] * Y.x + b[1] * Y.y + b[2] * Y.z); U.uBoR.value[n++] = r; }, nk = J('neck'), hd = J('head'), ch = J('upperChest'), hp = J('hips'), sL = J('upperArmL'), sR = J('upperArmR'), up = mix(nk, hd, 1.9), y = this.root.rotation.z, bk = p => [p[0] - Math.cos(y) * .17, p[1] - Math.sin(y) * .17, p[2]];
    rod(mix(hd, up, .35), mix(hd, up, 1.35), .088); rod(nk, hd, .055); rod(sL, sR, .062); rod(ch, hp, .125); if (B.bag && this.body.bag !== false) rod(bk(mix(ch, hp, .02)), bk(mix(ch, hp, .72)), .125);
    for (const s of 'LR') { const a = s === 'L' ? sL : sR, o = s === 'L' ? sR : sL, e = J('lowerArm' + s), h = J('hand' + s), l = J('upperLeg' + s), k = J('lowerLeg' + s), f = J('foot' + s), t = J('toes' + s); rod(mix(a, o, .2), l, .082); rod(a, e, .05); rod(e, h, .038); rod(h, mix(e, h, 1.5), .034); rod(l, k, .074); rod(k, f, .052); rod(f, mix(f, t, 1.4), .04); } U.uBoN.value = n;
  }
  // カメラから体の中心の線までの長さ
  near(p) { const a = V1.setFromMatrixPosition(this.B[0].matrixWorld), b = V2.setFromMatrixPosition(this.bones.head.matrixWorld), d = V3.subVectors(b, a), t = clamp(V4.subVectors(p, a).dot(d) / Math.max(1e-6, d.lengthSq())); return V4.copy(a).addScaledVector(d, t).distanceTo(p); }
  // 爆風で飛ばされる。dir: 押される向き [x, y, z], power: 0〜1 ほど。動けるようになるまでの秒を返す
  knock(dir, power = 1) { return this.motion.knock(dir, power); }
  wave() { this.motion.wave(); }
  dispose() { this.root.removeFromParent(); this.body.dispose?.(); }
}
const Q0 = new T.Quaternion(), YA = new T.Vector3(0, 1, 0), EU = new T.Euler(), V1 = new T.Vector3(), V2 = new T.Vector3(), V3 = new T.Vector3(), V4 = new T.Vector3();

// 体ができるまでの代わり: 骨に沿った筒
function dummy(J) {
  const root = new T.Group(), bones = {}, M = (c, r = .75) => new T.MeshStandardMaterial({ color: c, roughness: r }), skin = M(0xc79a7c, .6), top = M(0x46607a), pant = M(0x2c3038), shoe = M(0xd8d4cc), hair = M(0x1a1512, .5), by = Object.fromEntries(J.bones.map(b => [b.n, b])); for (const b of J.bones) { const o = bones[b.n] = new T.Bone(); o.name = b.n; const p = by[b.p]; o.position.set(...(p ? sub(b.head, p.head) : b.head)); (p ? bones[b.p] : root).add(o); }
  const cone = (n, a, b, r0, r1, m, sx = 1) => { const h = by[n].head, d = sub(b, a), l = Math.hypot(...d), P = []; for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; P.push(new T.Vector2(Math.max(1e-4, r0 * Math.sin(t)), -r0 * Math.cos(t))); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; P.push(new T.Vector2(Math.max(1e-4, r1 * Math.cos(t)), l + r1 * Math.sin(t))); } const g = new T.LatheGeometry(P, 20); g.scale(1, 1, sx); const o = new T.Mesh(g, m); o.position.set(...sub(a, h)); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...d).normalize()); bones[n].add(o); return o; }, ball = (n, c, r, m, s = [1, 1, 1]) => { const o = new T.Mesh(new T.SphereGeometry(r, 24, 16), m); o.position.set(...sub(c, by[n].head)); o.scale.set(...s); bones[n].add(o); return o; };
  const H = n => by[n].head, E = n => by[n].tail; ball('hips', [0, 0, H('hips')[2] - .02], .15, pant, [.78, 1.08, .8]); ball('spine', E('spine'), .145, top, [.72, 1, .9]); ball('chest', [-.01, 0, E('chest')[2] - .02], .165, top, [.70, 1, .95]); ball('upperChest', [-.012, 0, E('upperChest')[2] - .10], .175, top, [.62, 1.02, .75]); cone('neck', H('neck'), H('head'), .055, .052, skin); const hd = H('head'); ball('head', [hd[0] + .035, 0, hd[2] + .085], .105, skin, [.92, .76, 1.12]); ball('head', [hd[0] + .012, 0, hd[2] + .112], .108, hair, [1, .82, 1.0]); ball('head', [hd[0] + .135, 0, hd[2] + .055], .016, skin);
  for (const s of 'LR') { cone('shoulder' + s, H('shoulder' + s), H('upperArm' + s), .06, .062, top); cone('upperArm' + s, H('upperArm' + s), H('lowerArm' + s), .056, .043, top); cone('lowerArm' + s, H('lowerArm' + s), H('hand' + s), .043, .029, skin); ball('hand' + s, E('hand' + s), .045, skin, [1, .55, 1]); for (const f of [...FG, 'thumb']) for (let i = 1; i <= 3; i++) cone(f + i + s, H(f + i + s), E(f + i + s), .0095, .0085, skin); cone('upperLeg' + s, H('upperLeg' + s), H('lowerLeg' + s), .085, .058, pant); cone('lowerLeg' + s, H('lowerLeg' + s), H('foot' + s), .056, .042, pant); const a = H('foot' + s), t = H('toes' + s), o = Math.atan2(t[1] - a[1], t[0] - a[0]), c = Math.cos(o), n = Math.sin(o); const hl = [a[0] - .045 * c, a[1] - .045 * n, .036], bl = [t[0], t[1], .030]; cone('foot' + s, hl, bl, .036, .030, shoe, 1.25); cone('toes' + s, bl, [t[0] + .06 * c, t[1] + .06 * n, .026], .030, .025, shoe, 1.35); }
  return { root, bones };
}
