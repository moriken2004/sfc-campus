// 値の変わっていない配列を、描画の命令として送り直さない。three.js は材質を替えるたびに、配列の値を毎回すべて送る（この地図では 1 コマに 3,300 回、1 コマの時間の半分）
// 送った値を、置き場所（WebGLUniformLocation）ごとに覚えておき、同じなら何もしない
export const lean = gl => { for (const k of ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv']) { const f = gl[k];
  gl[k] = function (l, v, ...r) { if (!l) return; if (r.length) { l.v_ = null; return f.call(this, l, v, ...r); } const n = v.length; let o = l.v_, i = 0;
    if (o && o.length === n) { while (i < n && o[i] === v[i]) i++; if (i === n) return; } else o = l.v_ = new Float64Array(n);
    for (; i < n; i++) o[i] = v[i]; f.call(this, l, v); }; } return gl; };
