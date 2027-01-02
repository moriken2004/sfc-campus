// 乗り手の姿勢。体の骨を、座る所・握る所・踏む所から決め直す（前 x、左 y、上 z。原点は乗り物の足元）
import { rot, inv, mul, frame, qy, qz, sub, add, norm, dot, cross, clamp } from '../avatar/ik.js';
const R = (q, v) => rot(q, 0, v), len = v => Math.hypot(...v);
// 付け根 a から先 t へ、長さ l1・l2 の 2 本で届かせる。p = ひじ・ひざの向き
const two = (a, t, l1, l2, p) => { let d = sub(t, a), l = clamp(len(d), Math.abs(l1 - l2) + .01, (l1 + l2) * .998); d = norm(d); const c = clamp((l1 * l1 + l * l - l2 * l2) / (2 * l1 * l), -1, 1), s = Math.sqrt(1 - c * c), h = norm(add(p, d, -dot(p, d))); const k = add(add(a, d, l1 * c), h, l1 * s); return [k, add(a, d, l)]; };
export function sit(av, o) {
  const M = av.rig.M, B = av.bones, G = {}, X = {}, H = n => M[n].head, lean = o.lean || 0; const aim = (n, c, to, pr, pn) => { const d0 = norm(sub(H(c), H(n))); G[n] = mul(frame(sub(to, X[n]), pn), inv(frame(d0, pr))); };
  for (const n of av.rig.B) { if (!B[n]) continue; const p = M[n].p, s = n.endsWith('R') ? -1 : 1, S = s > 0 ? 'L' : 'R'; X[n] = G[p] ? add(X[p], R(G[p], sub(H(n), H(p)))) : [...o.hip];
    if (n === 'hips') G[n] = mul(qz(o.twist || 0), qy(lean * .45)); else if (/^(spine|chest|upperChest)$/.test(n)) G[n] = mul(qz((o.twist || 0) * .5), qy(lean * ({ spine: .75, chest: .95, upperChest: 1.1 })[n])); else if (n === 'neck') G[n] = mul(qz((o.look || 0) * .4), qy(lean * .6)); else if (n === 'head') G[n] = mul(qz(o.look || 0), qy((o.nod || 0) + lean * .15));
    else if (n.startsWith('upperLeg')) { const t = o.foot[s > 0 ? 0 : 1], k = 'lowerLeg' + S, f = 'foot' + S, [e, w] = two(X[n], t, len(sub(H(k), H(n))), len(sub(H(f), H(k))), [1, s * (o.knee ?? .15), .4]); aim(n, k, e, [1, 0, 0], sub(e, add(X[n], sub(w, X[n]), .5))); o['e' + n] = e; o['w' + n] = w; o['h' + k] = sub(e, add(X[n], sub(w, X[n]), .5)); }
    else if (n.startsWith('lowerLeg')) aim(n, 'foot' + S, o['wupperLeg' + S], [1, 0, 0], o['h' + n]); else if (n.startsWith('foot')) { G[n] = qy(o.toe?.[s > 0 ? 0 : 1] || 0); if (o.line) { const d = sub(H('toes' + S), H(n)); G[n] = mul(G[n], qz(-Math.atan2(d[1], d[0]))); } }      // line = 足先をまっすぐ前へ
    else if (n.startsWith('upperArm')) { const t = o.hand[s > 0 ? 0 : 1], k = 'lowerArm' + S, f = 'hand' + S, [e, w] = two(X[n], t, len(sub(H(k), H(n))), len(sub(H(f), H(k))), [-.25, s * (o.elbow ?? .7), -.8]), h = sub(e, add(X[n], sub(w, X[n]), .5)); aim(n, k, e, [-1, 0, 0], h); o['w' + n] = w; o['h' + k] = h; }
    else if (n.startsWith('lowerArm')) aim(n, 'hand' + S, o['wupperArm' + S], [-1, 0, 0], o['h' + n]); else if (n.startsWith('hand')) G[n] = G[p]; else G[n] = G[p];
    const q = G[p] ? mul(inv(G[p]), G[n]) : G[n]; B[n].quaternion.set(q[0], q[1], q[2], q[3]); if (n === 'hips') B[n].position.set(...o.hip); }
  av.motion.curl[0] = av.motion.curl[1] = o.grip ?? .85; }
