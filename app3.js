'use strict';
/* =====================================================================
 * 第 7、8 章共用：药瓶触觉地图与似然
 * 抓位网格 r∈[−7,7]、h∈[−14,14]，0.5 mm（与 continuous_run.axes_for 的 0.5 mm 一致）。
 * 每格存一张"预期压深图"（16×12 池化格，相当于触觉贴图在该抓位的读数）。
 * 目标抓位为 (0,0)，在瓶身靠近瓶肩处：h 越往上，指面越能摸到瓶肩。
 * ===================================================================== */
const LOC = (() => {
  const R = [], H = []; for (let r = -7; r <= 7 + 1e-9; r += 0.5) R.push(+r.toFixed(2)); for (let h = -14; h <= 14 + 1e-9; h += 0.5) H.push(+h.toFixed(2));
  const NU = 16, NV = 12, D = NU * NV, H0 = 8; // 网格 h=0 对应物体 h=8 mm（瓶肩起点）
  function raw(r, h) { const out = new Float64Array(D); let zmax = -1e9; const z = new Float64Array(D);
    for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const x = r + (u - NU / 2 + 0.5), y = H0 + h + (NV / 2 - v - 0.5), Rr = bottleR(y), k = v * NU + u; z[k] = Math.abs(x) < Rr ? Math.sqrt(Rr * Rr - x * x) : -1e9; if (z[k] > zmax) zmax = z[k]; }
    for (let k = 0; k < D; k++) out[k] = Math.max(0, z[k] - (zmax - 0.5)); return out; }
  function unit(a) { let n = 0; for (const v of a) n += v * v; n = Math.sqrt(n) || 1; return a.map(v => v / n); }
  const bank = []; for (const r of R) for (const h of H) bank.push(unit(raw(r, h)));
  return { R, H, NU, NV, D, H0, raw, unit, bank, nr: R.length, nh: H.length };
})();
// 一次观测：触觉压深 + 噪声 → 单位化；腕部视觉给出 (r, h) 的粗估计
function observe(rng, r, h, o) {
  const d = LOC.raw(r, h).map(v => v > 0 ? v + randn(rng) * o.tn : 0);
  return { d: LOC.unit(d), vr: r + randn(rng) * o.svr, vh: h + randn(rng) * o.svh };
}
// logp(g) = s_touch(g)/T_t − ½((r−r_v)/σ_r)² − ½((h−h_v)/σ_h)²   （label_fix_replay/pp/anchor.py 同形；在线版见 continuous_live.sense）
function logLik(obs, o, mode) {
  const { nr, nh, R, H, bank } = LOC, out = new Float64Array(nr * nh);
  for (let i = 0; i < nr; i++) for (let j = 0; j < nh; j++) {
    const k = i * nh + j; let v = 0;
    if (mode !== 'vision') { const b = bank[k]; let s = 0; for (let q = 0; q < b.length; q++) s += b[q] * obs.d[q]; v += s / o.T; }
    if (mode !== 'touch') v += -0.5 * sq((R[i] - obs.vr) / o.svr) - 0.5 * sq((H[j] - obs.vh) / o.svh);
    out[k] = v;
  }
  return out;
}
function softmax(a) { let m = -1e300; for (const v of a) if (v > m) m = v; const p = a.map(v => Math.exp(v - m)); const s = p.reduce((x, y) => x + y, 0); return p.map(v => v / s); }
function readPost(p, tol) { // 估计 = 最大后验格；置信度 = 估计周围 ±tol 盒子里的概率质量（continuous_run.read）
  const { nr, nh, R, H } = LOC; let bi = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[bi]) bi = k;
  const ei = Math.floor(bi / nh), ej = bi % nh, er = R[ei], eh = H[ej]; let mass = 0;
  for (let i = 0; i < nr; i++) for (let j = 0; j < nh; j++) if (Math.abs(R[i] - er) <= tol + 1e-9 && Math.abs(H[j] - eh) <= tol + 1e-9) mass += p[i * nh + j];
  let mr = 0, mh = 0; for (let k = 0; k < p.length; k++) { mr += p[k] * R[Math.floor(k / nh)]; mh += p[k] * H[k % nh]; }
  let vr = 0, vh = 0; for (let k = 0; k < p.length; k++) { vr += p[k] * sq(R[Math.floor(k / nh)] - mr); vh += p[k] * sq(H[k % nh] - mh); }
  return { r: er, h: eh, conf: Math.min(1, mass), sr: Math.sqrt(vr), sh: Math.sqrt(vh) };
}
function drawPost(g, x, y, w, h, p, marks) {
  const { nr, nh } = LOC; let m = 0; for (const v of p) m = Math.max(m, v);
  heat(g, x, y, w, h, nr, nh, (i, jj) => viridis(Math.sqrt(p[i * nh + (nh - 1 - jj)] / m)));
  const X = r => x + (r + 7.25) / 14.5 * w, Y = hh => y + h - (hh + 14.25) / 28.5 * h;
  (marks || []).forEach(mk => { if (mk.box) { g.save(); g.strokeStyle = '#fff'; g.setLineDash([3, 2]); g.strokeRect(X(mk.r - mk.box), Y(mk.h + mk.box), X(mk.box) - X(-mk.box), Y(-mk.box) - Y(mk.box)); g.restore(); } if (mk.type === 'truth') cross(g, X(mk.r), Y(mk.h), 5, '#22c55e', 2.5); if (mk.type === 'est') dot(g, X(mk.r), Y(mk.h), 4.5, null, '#fff'); if (mk.type === 'goal') { g.save(); g.strokeStyle = '#f472b6'; g.lineWidth = 1.5; g.strokeRect(X(-2), Y(2), X(2) - X(-2), Y(-2) - Y(2)); g.restore(); } });
  return { X, Y };
}

/* =====================================================================
 * 第 7 章：只摸一次，认出抓位
 * ===================================================================== */
function demoLocalize() {
  const P = panel('d-loc'); if (!P) return;
  const wrap = el('div', 'row'); P.body.appendChild(wrap); const cv = mkCanvas(wrap, 560, 470), side = el('div', 'side'); wrap.appendChild(side);
  const s = { r: 2, h: -3, T: 0.06, svr: 2.5, svh: 3.5, tn: 0.02, mode: 'fusion', seed: 3 };
  seg(P.top, [['touch', '只用触觉'], ['vision', '只用视觉'], ['fusion', '触觉 + 视觉']], s.mode, v => { s.mode = v; draw(); });
  slider(P.top, '真实 r (mm)', -6, 6, 0.5, s.r, v => { s.r = v; draw(); }, f1);
  slider(P.top, '真实 h (mm)', -12, 12, 0.5, s.h, v => { s.h = v; draw(); }, f1);
  slider(P.top, '触觉温度 T<sub>t</sub>', 0.01, 0.3, 0.005, s.T, v => { s.T = v; draw(); }, v => v.toFixed(3));
  slider(P.top, '视觉 σ<sub>h</sub> (mm)', 1, 8, 0.5, s.svh, v => { s.svh = v; draw(); }, f1);
  btn(P.top, '再摸一次（新噪声）', () => { s.seed++; draw(); });
  function draw() {
    const rng = mulberry(s.seed * 7 + 1), obs = observe(rng, s.r, s.h, s), p = softmax(logLik(obs, s, s.mode)), e = readPost(p, 2);
    const g = cv.g; cv.clear(); text(g, '后验 p(r, h | 观测)', 10, 16, COL.ink, 'left', 'bold 12px sans-serif');
    drawPost(g, 10, 26, 218, 428, p, [{ type: 'goal' }, { type: 'truth', r: s.r, h: s.h }, { type: 'est', r: e.r, h: e.h, box: 2 }]);
    text(g, 'r →', 200, 466, '#64748b', 'left', '11px sans-serif'); text(g, 'h ↑', 232, 40, '#64748b', 'left', '11px sans-serif');
    // 药瓶轮廓 + 指面
    const ox = 330, oy = 250, sc = 4.4, X = x => ox + x * sc, Y = h => oy - (h + LOC.H0) * sc, Yb = h => oy - h * sc;
    text(g, '药瓶与指面（侧视）', 260, 16, COL.ink, 'left', 'bold 12px sans-serif');
    g.save(); g.fillStyle = '#eef2f7'; g.strokeStyle = '#94a3b8'; g.beginPath(); for (let h = -42; h <= 36; h += .5) g.lineTo(X(bottleR(h)), Yb(h)); for (let h = 36; h >= -42; h -= .5) g.lineTo(X(-bottleR(h)), Yb(h)); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.save(); g.strokeStyle = 'rgba(244,114,182,.9)'; g.setLineDash([3, 2]); g.strokeRect(X(-7), Y(14), 14 * sc, 28 * sc); g.restore();
    [[s.r, s.h, COL.truth], [e.r, e.h, COL.est]].forEach(([r, h, c]) => { g.save(); g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(X(r - 8), Y(h + 6), 16 * sc, 12 * sc); g.restore(); });
    text(g, '绿 = 真实指面  蓝 = 估计  粉虚线 = 搜索网格', 260, 456, '#64748b', 'left', '11px sans-serif');
    // 压深图：观测 vs 估计处的地图
    const k = LOC.R.indexOf(e.r) * LOC.nh + LOC.H.indexOf(e.h), pred = LOC.bank[k];
    const mx = Math.max(...obs.d, ...pred) || 1;
    text(g, '实测压深', 452, 52, COL.ink, 'left', '11px sans-serif'); heat(g, 452, 58, 96, 72, LOC.NU, LOC.NV, (i, j) => viridis(obs.d[j * LOC.NU + i] / mx));
    text(g, '地图在估计处的预期', 452, 150, COL.ink, 'left', '11px sans-serif'); heat(g, 452, 156, 96, 72, LOC.NU, LOC.NV, (i, j) => viridis(pred[j * LOC.NU + i] / mx));
    let cs = 0; for (let q = 0; q < LOC.D; q++) cs += pred[q] * obs.d[q]; text(g, `余弦 = ${cs.toFixed(3)}`, 452, 246, COL.ink, 'left', '11px sans-serif');
    const shape = e.sh >= 2 && e.sh / Math.max(e.sr, 1e-9) >= 2.5 ? 'band（条带）' : (e.sh <= 2 && e.sr <= 2 ? 'compact（紧凑）' : 'broad（宽）');
    const ok = Math.abs(e.r - s.r) <= 2 && Math.abs(e.h - s.h) <= 2;
    side.innerHTML = `<table class="kv"><tr><td>估计 (r, h)</td><td><b>(${e.r}, ${e.h})</b></td></tr><tr><td>误差</td><td>${(e.r - s.r).toFixed(1)}, ${(e.h - s.h).toFixed(1)} mm ${ok ? '✓ 在 ±2 mm 内' : '✗'}</td></tr>
      <tr><td>后验标准差 r / h</td><td>${e.sr.toFixed(2)} / ${e.sh.toFixed(2)} mm</td></tr><tr><td>形状</td><td>${shape}</td></tr>
      <tr><td>置信度（±2 mm 盒内质量）</td><td><b>${(e.conf * 100).toFixed(0)}%</b> ${e.conf < 0.5 ? '→ 低于 0.50，不动' : ''}</td></tr></table>
      <p class="small">（网格原点 = 瓶肩起点）把真实 h 拖到 −10：指面只摸到光滑瓶身，"只用触觉"出现竖直条带（h 不可分辨）；拖到 0 以上碰到瓶肩，触觉自己就能定 h。"只用视觉"在两个方向都偏宽。融合后两者相乘。</p>
      <p class="small">仓库实测（48 个新放置首抓，全维达标）：药瓶 仅触觉 11、仅视觉 17、融合 <b>32</b>；插销 12 / 3 / <b>27</b>。</p>`;
    P.out.innerHTML = `触觉匹配是在<b>表面展开图</b>上平移比对（0.5 mm 步长）：查询的每个像素按覆盖率加权、两指等权，与贴图的压深和法向做内积（<code>continuous_surface.py · Charts.match</code>）。视觉是遮掉手指后的轮廓配准，再用建图时已知的动作做岭回归映射成抓位偏移（<code>continuous_visual.py</code>）。`;
  }
  draw();
}

/* =====================================================================
 * 第 8 章：递推滤波 + 七成步长（recursive_live.py / damped_live.py）
 * predict：后验按已下达的修正平移，再用 σ = hypot(0.7, 0.5) 的高斯核扩散（逐格积分，ndtr 差）
 * update：先验 × 新似然
 * action：clip(0.70 × 残差, ±step_limit[3, 6])；停止区 |r|,|h| ≤ 1.5；最多 5 次；置信 < 0.5 停
 * ===================================================================== */
function transition(axis, inc, sd) { // 与 recursive_live.transition 相同：源格 → 目标格的逐格积分
  const n = axis.length, pitch = axis[1] - axis[0], K = new Float64Array(n * n);
  for (let a = 0; a < n; a++) { let tot = 0; for (let b = 0; b < n; b++) { const lo = (axis[b] - (axis[a] + inc) - pitch / 2) / sd, hi = lo + pitch / sd; const v = Math.max(0, ndtr(hi) - ndtr(lo)); K[a * n + b] = v; tot += v; } for (let b = 0; b < n; b++) K[a * n + b] /= tot || 1; }
  return K;
}
function predictPost(p, cmd, sd) {
  const { nr, nh, R, H } = LOC, Kr = transition(R, cmd[0], sd), Kh = transition(H, cmd[1], sd), t = new Float64Array(nr * nh), o = new Float64Array(nr * nh);
  for (let i = 0; i < nr; i++) for (let b = 0; b < nh; b++) { let v = 0; for (let j = 0; j < nh; j++) v += p[i * nh + j] * Kh[j * nh + b]; t[i * nh + b] = v; }
  for (let a = 0; a < nr; a++) for (let j = 0; j < nh; j++) { let v = 0; for (let i = 0; i < nr; i++) v += t[i * nh + j] * Kr[i * nr + a]; o[a * nh + j] = v; }
  return o;
}
function runTrial(rng, init, cfg, o, keep) {
  let tr = init.slice(), post = null; const steps = []; let moves = 0, reason = '';
  for (let it = 0; it <= 5; it++) {
    const obs = observe(rng, clamp(tr[0], -7, 7), clamp(tr[1], -14, 14), o), lik = softmax(logLik(obs, o, 'fusion'));
    if (cfg.recursive && post) { const pr = predictPost(post, steps[steps.length - 1].cmd, Math.hypot(0.7, 0.5)); const q = pr.map((v, k) => v * lik[k]); const S = q.reduce((a, b) => a + b, 0); post = q.map(v => v / S); } else post = lik;
    const e = readPost(post, 2), rec = { tr: tr.slice(), e, post: keep ? post.slice() : null, cmd: null };
    steps.push(rec);
    if (e.conf < 0.5) { reason = '置信度低于 0.50'; break; }
    if (Math.abs(e.r) <= cfg.stop && Math.abs(e.h) <= cfg.stop) { reason = '估计已进入停止区'; break; }
    if (moves >= 5) { reason = '用完 5 次'; break; }
    const cmd = [clamp(-cfg.gain * e.r, -3, 3), clamp(-cfg.gain * e.h, -6, 6)]; rec.cmd = cmd; moves++;
    tr = [tr[0] + cmd[0] + randn(rng) * o.exec, tr[1] + cmd[1] + randn(rng) * o.exec];
  }
  return { steps, moves, reason, final: tr, ok: Math.abs(tr[0]) <= 2 && Math.abs(tr[1]) <= 2 };
}
const STRATS = [['单帧定位 + 全步长', { recursive: false, gain: 1, stop: 2 }], ['递推 + 全步长', { recursive: true, gain: 1, stop: 2 }], ['递推 + 七成步长 + 内缩停止区（仓库最终版）', { recursive: true, gain: 0.7, stop: 1.5 }]];
function demoRecover() {
  const P = panel('d-rec'); if (!P) return;
  const s = { exec: 0.7, svh: 3.5, strat: 2, seed: 11 }, o = () => ({ T: 0.06, svr: 2.5, svh: s.svh, tn: 0.02, exec: s.exec });
  seg(P.top, STRATS.map(([n], i) => [i, n]), s.strat, v => { s.strat = v; one(); });
  slider(P.top, '执行误差 σ (mm)', 0, 2, 0.1, s.exec, v => { s.exec = v; one(); }, f1);
  slider(P.top, '视觉 σ<sub>h</sub> (mm)', 1, 8, 0.5, s.svh, v => { s.svh = v; one(); }, f1);
  btn(P.top, '换一个起点', () => { s.seed++; one(); }); const mcBtn = btn(P.top, '三种策略各跑 120 次（配对）', () => mc(), 'primary');
  const cv = mkCanvas(P.body, 800, 330), tab = el('div', 'mc'); P.body.appendChild(tab);
  function one() {
    const rng = mulberry(s.seed * 17), init = [rng() * 10 - 5, rng() * 18 - 9], res = runTrial(rng, init, STRATS[s.strat][1], o(), true);
    const g = cv.g; cv.clear(); const W = 118, H = 232;
    res.steps.forEach((st, i) => {
      const x = 8 + i * (W + 14); text(g, i === 0 ? '首次接触' : `第 ${i} 次修正后`, x, 16, COL.ink, 'left', 'bold 11px sans-serif');
      const M = drawPost(g, x, 24, W, H, st.post, [{ type: 'goal' }, { type: 'truth', r: st.tr[0], h: st.tr[1] }, { type: 'est', r: st.e.r, h: st.e.h }]);
      if (st.cmd) arrow(g, M.X(st.tr[0]), M.Y(st.tr[1]), M.X(st.tr[0] + st.cmd[0]), M.Y(st.tr[1] + st.cmd[1]), '#f97316', 2);
      text(g, `真 (${st.tr[0].toFixed(1)}, ${st.tr[1].toFixed(1)})`, x, 274, COL.truth, 'left', '11px sans-serif');
      text(g, `估 (${st.e.r}, ${st.e.h}) 置信 ${(st.e.conf * 100).toFixed(0)}%`, x, 290, COL.est, 'left', '11px sans-serif');
      if (st.cmd) text(g, `指令 (${st.cmd[0].toFixed(1)}, ${st.cmd[1].toFixed(1)})`, x, 306, '#f97316', 'left', '11px sans-serif');
    });
    text(g, `结束原因：${res.reason}。最终真实抓位 (${res.final[0].toFixed(1)}, ${res.final[1].toFixed(1)}) → ${res.ok ? '✓ 在任务容差 ±2 mm 内' : '✗ 不在容差内'}`, 8, 326, res.ok ? COL.truth : COL.red, 'left', 'bold 12px sans-serif');
    P.out.innerHTML = `粉框 = 目标区域 ±2 mm；绿叉 = 真实抓位；白圈 = 后验最大值；橙箭头 = 下达的修正。递推时，上一步的后验先按指令平移、再被执行误差"晕开"，然后和新一次触摸相乘——多次触摸的视觉噪声被平均掉，所以光滑方向（h）越修越准。`;
  }
  function mc() {
    mcBtn.disabled = true; const N = 120, rows = STRATS.map(() => ({ ok: 0, moves: 0, low: 0 })); let i = 0;
    const tick = () => {
      const end = Math.min(N, i + 6);
      for (; i < end; i++) { const base = mulberry(9000 + i), init = [base() * 10 - 5, base() * 18 - 9]; STRATS.forEach(([, cfg], k) => { const r = runTrial(mulberry(5000 + i), init, cfg, o(), false); rows[k].ok += r.ok; rows[k].moves += r.moves; rows[k].low += r.reason.startsWith('置信'); }); }
      tab.innerHTML = `<table><tr><th>策略</th><th>修回 ±2 mm</th><th>平均移动次数</th><th>因低置信停下</th></tr>` + rows.map((r, k) => `<tr><td>${STRATS[k][0]}</td><td><b>${r.ok}/${i}</b>（${(100 * r.ok / i).toFixed(0)}%）</td><td>${(r.moves / i).toFixed(2)}</td><td>${r.low}</td></tr>`).join('') + `</table><p class="small">${i < N ? '计算中…' : '同一组 120 个起点、同一串随机数（配对比较）。'}仓库实测：插销 110/144、药瓶 125/144 修回 ±2 mm；仅视觉 20/144、58/144。</p>`;
      if (i < N) setTimeout(tick, 0); else mcBtn.disabled = false;
    };
    tick();
  }
  one();
}

/* =====================================================================
 * 第 9 章：该不该动 —— 成功率图（Laplace 二项 GP）与 U2 决策规则
 * 只有 S_move − p_stay > 0.10 才启动修正（docs/dropper_noise/U_prereg.md）
 * ===================================================================== */
function laplaceGP(X, y, ell, sf2) { // Rasmussen & Williams 算法 3.1（logistic 似然）
  const n = X.length, K = new Float64Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) K[i * n + j] = sf2 * Math.exp(-0.5 * (sq(X[i][0] - X[j][0]) + sq(X[i][1] - X[j][1])) / (ell * ell));
  let f = new Float64Array(n), L, sW, pi;
  for (let it = 0; it < 20; it++) {
    pi = f.map(sigmoid); const W = pi.map(p => p * (1 - p)); sW = W.map(Math.sqrt);
    const B = new Float64Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) B[i * n + j] = (i === j ? 1 : 0) + sW[i] * K[i * n + j] * sW[j];
    L = cholesky(B, n); const b = f.map((v, i) => W[i] * v + (y[i] - pi[i]));
    const Kb = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += K[i * n + j] * b[j]; Kb[i] = sW[i] * s; }
    const t = bwd(L, fwd(L, Kb, n), n), a = b.map((v, i) => v - sW[i] * t[i]);
    const fn = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += K[i * n + j] * a[j]; fn[i] = s; }
    let d = 0; for (let i = 0; i < n; i++) d = Math.max(d, Math.abs(fn[i] - f[i])); f = fn; if (d < 1e-6) break;
  }
  pi = f.map(sigmoid); sW = pi.map(p => Math.sqrt(p * (1 - p)));
  const B = new Float64Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) B[i * n + j] = (i === j ? 1 : 0) + sW[i] * K[i * n + j] * sW[j]; L = cholesky(B, n);
  return x => { const k = X.map(xi => sf2 * Math.exp(-0.5 * (sq(xi[0] - x[0]) + sq(xi[1] - x[1])) / (ell * ell))); let m = 0; for (let i = 0; i < n; i++) m += k[i] * (y[i] - pi[i]); const v = fwd(L, k.map((kv, i) => sW[i] * kv), n); let vv = 0; for (const q of v) vv += q * q; const va = Math.max(1e-9, sf2 - vv); return sigmoid(m / Math.sqrt(1 + Math.PI * va / 8)); };
}
function demoDecide() {
  const P = panel('d-dec'); if (!P) return;
  const wrap = el('div', 'row'); P.body.appendChild(wrap); const cv = mkCanvas(wrap, 560, 420), side = el('div', 'side'); wrap.appendChild(side);
  const s = { ell: 2, smove: 0.576, margin: 0.1, cr: 3, ch: 5, spread: 1.2, truth: false, seed: 2, n: 70 };
  seg(P.top, [[1, '核宽 1 mm'], [2, '2 mm'], [4, '4 mm'], [8, '8 mm']], s.ell, v => { s.ell = v; fit(); });
  slider(P.top, '当前抓位 r', -8, 8, 0.5, s.cr, v => { s.cr = v; draw(); }, f1);
  slider(P.top, '当前抓位 h', -12, 12, 0.5, s.ch, v => { s.ch = v; draw(); }, f1);
  slider(P.top, '定位不确定度 σ (mm)', 0.3, 4, 0.1, s.spread, v => { s.spread = v; draw(); }, f1);
  slider(P.top, 'S<sub>move</sub>（修正后的成功率）', 0.3, 0.95, 0.01, s.smove, v => { s.smove = v; draw(); }, f2);
  slider(P.top, '训练样本数', 15, 120, 5, s.n, v => { s.n = v; fit(); }, v => v.toFixed(0));
  check(P.top, '叠加真实成功率等高线', s.truth, v => { s.truth = v; draw(); }); btn(P.top, '重新采样', () => { s.seed++; fit(); });
  const pTrue = (r, h) => sigmoid(2.4 - sq((r - 0.5) / 2.6) - sq((h + 1) / 4.2));
  const gr = [], gh = []; for (let r = -8; r <= 8 + 1e-9; r += 0.5) gr.push(r); for (let h = -12; h <= 12 + 1e-9; h += 0.5) gh.push(h);
  let pts, map;
  function fit() {
    const rng = mulberry(s.seed * 19); pts = [];
    for (let i = 0; i < s.n; i++) { const r = clamp(1.5 + randn(rng) * 3.2, -8, 8), h = clamp(3 + randn(rng) * 5, -12, 12); pts.push([r, h, rng() < pTrue(r, h) ? 1 : 0]); }
    const pred = laplaceGP(pts.map(p => [p[0], p[1]]), pts.map(p => p[2]), s.ell, 2.0);
    map = new Float64Array(gr.length * gh.length); for (let i = 0; i < gr.length; i++) for (let j = 0; j < gh.length; j++) map[i * gh.length + j] = pred([gr[i], gh[j]]);
    draw();
  }
  function draw() {
    const g = cv.g; cv.clear(); const x0 = 40, y0 = 14, W = 240, H = 360, nr = gr.length, nh = gh.length;
    const X = r => x0 + (r + 8.25) / 16.5 * W, Y = h => y0 + H - (h + 12.25) / 24.5 * H;
    heat(g, x0, y0, W, H, nr, nh, (i, jj) => viridis(map[i * nh + (nh - 1 - jj)]));
    if (s.truth) { const tf = new Float64Array(nr * nh); for (let i = 0; i < nr; i++) for (let j = 0; j < nh; j++) tf[j * nr + i] = pTrue(gr[i], gh[j]) - 0.5; marching(g, tf, nr, nh, i => X(gr[0] + i * 0.5), j => Y(gh[0] + j * 0.5), '#fff', 1.5, [4, 3]); }
    pts.forEach(([r, h, y]) => dot(g, X(r), Y(h), 2.8, y ? '#22c55e' : '#ef4444', '#fff'));
    let ps = 0, wsum = 0; for (let i = 0; i < nr; i++) for (let j = 0; j < nh; j++) { const w = Math.exp(-0.5 * (sq((gr[i] - s.cr) / s.spread) + sq((gh[j] - s.ch) / s.spread))); ps += w * map[i * nh + j]; wsum += w; } ps /= wsum;
    g.save(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.ellipse(X(s.cr), Y(s.ch), 2 * s.spread * W / 16.5, 2 * s.spread * H / 24.5, 0, 0, 7); g.stroke(); g.restore(); cross(g, X(s.cr), Y(s.ch), 5, '#fff');
    text(g, '"不动"成功率图 p_stay(r, h)', x0, y0 + H + 22, COL.ink, 'left', 'bold 12px sans-serif'); text(g, '点 = 训练回合（绿成功 红失败）；白圈 = 当前抓位后验 2σ', x0, y0 + H + 40, '#64748b', 'left', '11px sans-serif');
    for (let k = 0; k <= 10; k++) { const c = viridis(k / 10); g.fillStyle = `rgb(${c})`; g.fillRect(x0 + W + 18, y0 + H - (k + 1) * H / 11, 14, H / 11 + 1); text(g, (k / 10).toFixed(1), x0 + W + 36, y0 + H - k * H / 11 - 4, '#64748b', 'left', '10px sans-serif'); }
    const gain = s.smove - ps, move = gain > s.margin;
    side.innerHTML = `<table class="kv"><tr><td>p_stay = ∫ p_stay(g)·post(g) dg</td><td><b>${ps.toFixed(3)}</b></td></tr><tr><td>S_move</td><td>${s.smove.toFixed(3)}</td></tr><tr><td>增益 S_move − p_stay</td><td><b>${gain.toFixed(3)}</b></td></tr>
      <tr><td>决策（余量 0.10）</td><td class="${move ? 'neg' : 'pos'}"><b>${move ? '移动：启动 ContactPolicy' : '不动：不发任何指令，直接交还'}</b></td></tr></table>
      <p class="small">GP 用 logistic 链接 + Laplace 近似：先用牛顿法找后验众数 f̂，再在 f̂ 处用高斯近似，预测时用 probit 近似 σ(μ/√(1+πσ²/8))。零均值意味着<b>远离数据的地方回到 0.5</b>（看四个角）。</p>
      <p class="small">核宽选择：仓库在训练放置内部再留一放置，从 1/2/4/8 mm 里挑平均对数损失最小的，平局取更宽的（四折都选了 8 mm）。</p>
      <p class="small"><b>L=0 的教训</b>：干净示教下"不动"本来 35/48 成功，但图只给出约 0.44，被低估 → 77% 的起点选择了移动，修坏 25 次。少样本、远场回 0.5，都会让 p_stay 偏低。</p>`;
    P.out.innerHTML = `核心思想：动不动，比的是两种条件下的<b>预期成功率</b>，而不是"离目标点有多远"。介入本身有成本（滴管里轻触会打断胶头的挤压状态），所以要留余量。`;
  }
  fit();
}

/* =====================================================================
 * 第 10 章：示教轨迹修正 —— 物体坐标中的逐帧位姿图（label_fix_replay/pp/graph.py）
 * 未知量：每帧手位姿修正 + 每 12 帧一个"运动偏置节点"（线性插值）
 * 因子：相邻运动 (Δp − dp − bias)/σ_dp，σ_dp = max(0.7, 0.5·L·√2)
 *       偏置先验 b0/q 与随机游走 Δb/(√Δk·q)，q = 0.035·σ_dp
 *       视觉配准（各向异性：视线方向 σ_range 远大于横向 σ_uv）
 *       闭合锚点（触觉+视觉在地图上定位，σ = 1, 1, σ_n）
 *       （真实代码另有：指面不穿透 hinge、绕轴 yaw 规范；最后用 SLSQP 把穿透帧投影到可行域）
 * ===================================================================== */
function demoTraj() {
  const P = panel('d-traj'); if (!P) return;
  const wrap = el('div', 'row'); P.body.appendChild(wrap); const cv = mkCanvas(wrap, 470, 380), ce = mkCanvas(wrap, 320, 380);
  const s = { L: 10, seed: 6, motion: true, vis: true, anchor: true };
  slider(P.top, '示教噪声 L (mm)', 0, 10, 1, s.L, v => { s.L = v; run(); }, v => v.toFixed(0));
  check(P.top, '相邻运动 + 偏置节点', true, v => { s.motion = v; run(); }); check(P.top, '逐帧视觉配准', true, v => { s.vis = v; run(); }); check(P.top, '闭合锚点（触觉）', true, v => { s.anchor = v; run(); });
  btn(P.top, '换一条示教', () => { s.seed++; run(); });
  const c = 60, N = c + 1, truth = []; for (let k = 0; k < N; k++) { const t = k / c; truth.push([25 + 140 * sq(1 - t) * (1 + 0.3 * t), 40 * sq(1 - t) - 6 * Math.sin(Math.PI * t)]); }
  const K = []; for (let k = 0; k < 50; k += 6) K.push(k); for (let k = 50; k <= c; k++) K.push(k);
  function run() {
    const L = s.L, bank = noiseBank(s.seed * 4219, N), lab = noisyLabels(truth, L, bank, { rand: true, walk: true, drift: true, scale: true }), rng = mulberry(s.seed * 77);
    const dp = []; for (let k = 0; k < c; k++) dp.push([lab[k + 1][0] - lab[k][0], lab[k + 1][1] - lab[k][1]]);
    const vis = K.map(k => { const p = truth[k], rg = Math.hypot(p[0], p[1]) + 40, px = 0.8, fx = 200, size = fx * 80 / rg; const su = Math.max(1, rg * px / fx), sr = Math.hypot(rg * Math.SQRT2 * Math.hypot(px, 0.5) / size, 0.012 * rg); const los = [p[0] / Math.hypot(p[0], p[1]), p[1] / Math.hypot(p[0], p[1])], lat = [-los[1], los[0]]; const a = randn(rng) * sr, b = randn(rng) * su; return { k, z: [p[0] + los[0] * a + lat[0] * b, p[1] + los[1] * a + lat[1] * b], los, lat, sr, su }; });
    const sn = 1.5, anc = [truth[c][0] + randn(rng) * 1.0, truth[c][1] + randn(rng) * sn];
    const sdp = Math.max(0.7, 0.5 * L * Math.SQRT2), q = 0.035 * sdp, knots = []; for (let k = 0; k < c; k += 12) knots.push(k); if (knots[knots.length - 1] !== c - 1) knots.push(c - 1);
    const nb = knots.length, nv = 2 * N + 2 * nb, Q = new LSQ(nv), P_ = (k, d) => 2 * k + d, B_ = (i, d) => 2 * N + 2 * i + d;
    for (let k = 0; k < N; k++) for (let d = 0; d < 2; d++) Q.add('弱先验', [P_(k, d)], [1], lab[k][d], 1e4);
    if (s.motion) {
      for (let k = 0; k < c; k++) { let li = 0; while (li < nb - 2 && knots[li + 1] <= k) li++; const al = (k - knots[li]) / (knots[li + 1] - knots[li]); for (let d = 0; d < 2; d++) Q.add('相邻运动', [P_(k + 1, d), P_(k, d), B_(li, d), B_(li + 1, d)], [1, -1, -(1 - al), -al], dp[k][d], sdp); }
      for (let d = 0; d < 2; d++) Q.add('偏置先验', [B_(0, d)], [1], 0, q);
      for (let i = 0; i < nb - 1; i++) for (let d = 0; d < 2; d++) Q.add('偏置游走', [B_(i + 1, d), B_(i, d)], [1, -1], 0, Math.sqrt(knots[i + 1] - knots[i]) * q);
    } else for (let i = 0; i < nb; i++) for (let d = 0; d < 2; d++) Q.add('偏置先验', [B_(i, d)], [1], 0, 1);
    if (s.vis) vis.forEach(v => { [[v.los, v.sr], [v.lat, v.su]].forEach(([u, sg]) => Q.add('视觉配准', [P_(v.k, 0), P_(v.k, 1)], [u[0], u[1]], u[0] * v.z[0] + u[1] * v.z[1], sg)); });
    if (s.anchor) { Q.add('闭合锚点', [P_(c, 0)], [1], anc[0], 1.0); Q.add('闭合锚点', [P_(c, 1)], [1], anc[1], sn); }
    const x = Q.solve(); let fix = []; for (let k = 0; k < N; k++) fix.push([x[P_(k, 0)], x[P_(k, 1)]]);
    if (!s.motion) { // 无运动因子（graph.py 的 no_motion 变体）：未观测帧在观测帧之间线性插值
      const obs = s.vis ? K.slice() : []; if (s.anchor && !obs.includes(c)) obs.push(c);
      if (obs.length) fix = fix.map((p, k) => { if (obs.includes(k)) return p; let a = obs.filter(o => o < k).pop(), b = obs.find(o => o > k); if (a == null) return fix[b]; if (b == null) return fix[a]; const t = (k - a) / (b - a); return [fix[a][0] + t * (fix[b][0] - fix[a][0]), fix[a][1] + t * (fix[b][1] - fix[a][1])]; });
    }
    const err = A => A.map((p, k) => Math.hypot(p[0] - truth[k][0], p[1] - truth[k][1]));
    const eR = err(lab), eF = err(fix), rmsA = e => Math.sqrt(e.slice(0, c).reduce((a, v) => a + v * v, 0) / c);
    const relC = A => Math.hypot(A[c][0] - A[0][0] - (truth[c][0] - truth[0][0]), A[c][1] - A[0][1] - (truth[c][1] - truth[0][1]));
    // 左：俯视轨迹
    let g = cv.g; cv.clear(); const F = frame(g, { x: 46, y: 12, w: 410, h: 320 }, [-25, 195], [-45, 75], { xl: '物体坐标 x (mm)', yl: 'y (mm)' });
    g.save(); g.fillStyle = '#eef2f7'; g.strokeStyle = '#94a3b8'; g.beginPath(); g.ellipse(F.X(0), F.Y(0), F.X(16) - F.X(0), F.Y(0) - F.Y(16), 0, 0, 7); g.fill(); g.stroke(); g.restore();
    if (s.vis) vis.forEach(v => { g.save(); g.translate(F.X(v.z[0]), F.Y(v.z[1])); g.rotate(-Math.atan2(v.los[1], v.los[0])); g.strokeStyle = 'rgba(124,58,237,.5)'; g.beginPath(); g.ellipse(0, 0, Math.max(1, v.sr * (F.X(1) - F.X(0))), Math.max(1, v.su * (F.X(1) - F.X(0))), 0, 0, 7); g.stroke(); g.restore(); dot(g, F.X(v.z[0]), F.Y(v.z[1]), 1.8, COL.purple); });
    const PP = p => [F.X(p[0]), F.Y(p[1])]; line(g, lab.map(PP), COL.raw, 1.4); line(g, truth.map(PP), COL.truth, 2.4); line(g, fix.map(PP), COL.est, 1.8);
    if (s.anchor) { cross(g, F.X(anc[0]), F.Y(anc[1]), 5, '#db2777', 2.5); }
    legend(g, 250, 30, [[COL.truth, '干净示教'], [COL.raw, '带噪标签'], [COL.est, '修正后'], [COL.purple, '视觉配准 + 误差椭圆']]);
    // 右：逐帧误差
    g = ce.g; ce.clear(); const ymax = Math.max(4, ...eR, ...eF) * 1.05; const G2 = frame(g, { x: 44, y: 12, w: 264, h: 200 }, [0, c], [0, ymax], { xl: '帧（闭合 = 60）', yl: '位置误差 (mm)' });
    line(g, eR.map((v, k) => [G2.X(k), G2.Y(v)]), COL.raw, 1.6); line(g, eF.map((v, k) => [G2.X(k), G2.Y(v)]), COL.est, 2);
    g.save(); g.font = '12px sans-serif'; g.fillStyle = COL.ink;
    [[`接近段 RMS：${rmsA(eR).toFixed(2)} → ${rmsA(eF).toFixed(2)} mm`], [`闭合帧误差：${eR[c].toFixed(2)} → ${eF[c].toFixed(2)} mm`], [`从真实起点执行相对动作后`], [`的闭合误差：${relC(lab).toFixed(2)} → ${relC(fix).toFixed(2)} mm`], [`σ_dp = ${sdp.toFixed(2)} mm，偏置节点 ${nb} 个`]].forEach(([t], i) => g.fillText(t, 14, 256 + i * 20)); g.restore();
    P.out.innerHTML = `三类信息各管一段：<b>视觉配准</b>给绝对位置，但远处沿视线方向很不准（紫色长椭圆）；<b>相邻运动</b>短时间很准，但带缓慢漂移——偏置节点就是专门吸收这个漂移的；<b>闭合锚点</b>是全程最准的一个点。注意右下第三行：回放时必须从真实起手位姿出发，第 0 帧的绝对配准误差会原样留在相对动作里——这正是 P1″ "瓶系标签接近 1 mm，下发后闭合仍差 4–5 mm"的原因。`;
  }
  run();
}
function demoJaw() {
  const P = panel('d-jaw'); if (!P) return;
  const cv = mkCanvas(P.body, 760, 260); const s = { F: 2.0, seed: 1, out: 0.15 };
  slider(P.top, '目标夹持力 F (N)', 0.5, 4, 0.1, s.F, v => { s.F = v; draw(); }, f1);
  slider(P.top, '离群点比例', 0, 0.4, 0.05, s.out, v => { s.out = v; draw(); }, f2);
  btn(P.top, '重新采样', () => { s.seed++; draw(); });
  function draw() {
    const rng = mulberry(s.seed * 23), b0t = -1.2, b1t = -1.9, pts = []; // 指令开度 − 受力后实测间距 = b0 + b1·F
    for (let i = 0; i < 80; i++) { const F = 0.4 + rng() * 3.6; let y = b0t + b1t * F + randn(rng) * 0.25; if (rng() < s.out) y += (rng() < 0.5 ? -1 : 1) * (1.5 + rng() * 2.5); pts.push([F, y]); }
    const fitL = loss => { let b = [0, -1]; for (let it = 0; it < 50; it++) { let a00 = 0, a01 = 0, a11 = 0, r0 = 0, r1 = 0; pts.forEach(([F, y]) => { const r = b[0] + b[1] * F - y, w = loss === 'l2' ? 1 : 1 / Math.sqrt(1 + sq(r / 0.3)); a00 += w; a01 += w * F; a11 += w * F * F; r0 += w * y; r1 += w * F * y; }); const det = a00 * a11 - a01 * a01; b = [(a11 * r0 - a01 * r1) / det, (a00 * r1 - a01 * r0) / det]; b[1] = Math.min(b[1], 0); } return b; };
    const bl2 = fitL('l2'), bs = fitL('soft');
    const g = cv.g; cv.clear(); const F = frame(g, { x: 50, y: 12, w: 400, h: 200 }, [0, 4.2], [-12, 2], { xl: '平均单指法向力 F (N)', yl: '指令 − 实测间距 (mm)' });
    pts.forEach(([x, y]) => dot(g, F.X(x), F.Y(y), 2.6, 'rgba(100,116,139,.7)'));
    line(g, [[F.X(0), F.Y(bl2[0])], [F.X(4.2), F.Y(bl2[0] + bl2[1] * 4.2)]], COL.raw, 1.6, [5, 4]); line(g, [[F.X(0), F.Y(bs[0])], [F.X(4.2), F.Y(bs[0] + bs[1] * 4.2)]], COL.est, 2.2);
    legend(g, 270, 32, [[COL.raw, '普通最小二乘', [5, 4]], [COL.est, 'soft-L1 稳健拟合（仓库用法）']]);
    const width = 30.84, ind = [0.31, 0.22], cmd = width + ind[0] + ind[1] + bs[0] + bs[1] * s.F;
    g.save(); g.font = '12.5px sans-serif'; g.fillStyle = COL.ink;
    ['开度指令 = 地图宽度 + 两侧压深 + b₀ + b₁·F', `= ${width} + ${ind[0]} + ${ind[1]} + (${bs[0].toFixed(2)}) + (${bs[1].toFixed(2)})×${s.F.toFixed(1)}`, `= ${cmd.toFixed(2)} mm`, '', '地图宽度：沿闭合线与重建网格求交', '压深：两侧接触区压深第 95 百分位', 'F：本条稳定夹持段双指平均力的中位数', 'b₀, b₁：只用干净示教 001–020 拟合'].forEach((t, i) => g.fillText(t, 470, 32 + i * 21)); g.restore();
    P.out.innerHTML = `为什么不直接用"物体有多宽"当开度指令？因为电爪受力后会被撑开：仓库里成功示教的指令等效 25.56 mm，受力后实测间距却是 30.85 mm。所以要拟合"指令 − 实测间距"随力变化的顺应性（<code>pp/force_cal.py</code>，soft-L1 损失，f_scale = 0.3，斜率约束 ≤ 0），再按目标力反推指令。`;
  }
  draw();
}

/* =====================================================================
 * 第 11 章：ForcePolicy —— 为什么"只看触觉历史"学不会主动松手（示意模型）
 * ===================================================================== */
function demoForce() {
  const P = panel('d-force'); if (!P) return;
  const cv = mkCanvas(P.body, 780, 290); const s = { shift: 0, show: { ideal: true, h6: true, s1: true, v2: true } };
  slider(P.top, '主策略给出阶段切换的时刻偏移（帧）', -15, 15, 1, s.shift, v => { s.shift = v; draw(); }, v => (v > 0 ? '+' : '') + v);
  [['ideal', '跟踪示教力'], ['h6', '只看触觉历史 (H6)'], ['s1', '意图条件，训练无时刻错开 (S1)'], ['v2', '意图条件 + 时刻错开']].forEach(([k, lab]) => check(P.top, lab, true, v => { s.show[k] = v; draw(); }));
  const TBL = [3.38, 1.79, 1.84, 3.60], BND = [60, 120, 180], NAMES = ['A1 挤压排气', 'A2 松开吸液', 'A3 拿稳提起', 'A4 挤压排液'];
  const stageAt = (t, sh) => t < BND[0] + sh ? 0 : t < BND[1] + sh ? 1 : t < BND[2] + sh ? 2 : 3;
  function sim(kind) {
    const r = mulberry({ ideal: 3, h6: 11, s1: 29, v2: 47 }[kind]), f = [TBL[0]];
    for (let t = 0; t < 239; t++) {
      const cur = f[t], prev = f[Math.max(0, t - 3)], trend = (cur - prev) / 3, intent = TBL[stageAt(t, s.shift)]; let u;
      if (kind === 'ideal') u = TBL[stageAt(t + 6, 0)];
      else if (kind === 'h6') u = cur + 2 * trend;                                             // 只能外推历史
      else if (kind === 's1') { const gate = sigmoid((Math.abs(trend) - 0.12) / 0.01); u = cur + 2 * trend + gate * (intent - cur); } // 只在"力已经在变"时才听意图
      else u = 0.85 * intent + 0.15 * (cur + 2 * trend);                                         // 意图主导，触觉做细调
      f.push(clamp(cur + (u - cur) / 4 + randn(r) * 0.015, 0, 4.2));
    }
    return f;
  }
  function draw() {
    const g = cv.g; cv.clear(); const F = frame(g, { x: 46, y: 26, w: 560, h: 220 }, [0, 240], [0, 4.2], { xl: '帧', yl: '指尖法向力 (N)' });
    for (let k = 0; k < 4; k++) { const a = k ? BND[k - 1] + s.shift : 0, b = k < 3 ? BND[k] + s.shift : 240; g.fillStyle = ['rgba(219,234,254,.5)', 'rgba(220,252,231,.5)', 'rgba(254,249,195,.5)', 'rgba(254,226,226,.5)'][k]; g.fillRect(F.X(a), 26, F.X(b) - F.X(a), 220); text(g, NAMES[k], F.X(a) + 3, 20, '#475569', 'left', '11px sans-serif'); }
    const C = { ideal: COL.truth, h6: COL.red, s1: COL.raw, v2: COL.est }, res = {};
    Object.keys(C).forEach(k => { if (!s.show[k]) return; const f = sim(k); res[k] = f; line(g, f.map((v, t) => [F.X(t), F.Y(v)]), C[k], k === 'ideal' ? 3 : 1.8, k === 'ideal' ? [6, 4] : null); });
    legend(g, 620, 40, [[COL.truth, '跟踪示教力', [6, 4]], [COL.red, 'H6 只看历史'], [COL.raw, 'S1 无时刻错开'], [COL.est, '意图条件 + 错开']]);
    const asp = f => { const t0 = BND[0] + s.shift; return f.slice(t0, t0 + 25).some(v => v < 2.2); };
    g.save(); g.font = '12px sans-serif'; Object.entries(res).forEach(([k, f], i) => { const ok = asp(f); g.fillStyle = ok ? COL.truth : COL.red; g.fillText(`${{ ideal: '示教力', h6: 'H6', s1: 'S1', v2: '意图+错开' }[k]}：${ok ? '松开 → 吸液 ✓' : '一直夹紧 → 吸不进 ✗'}`, 620, 130 + i * 20); }); g.restore();
    P.out.innerHTML = `这是一个<b>示意模型</b>（公式写在源码注释里），用来复现仓库观察到的机制，不是训练好的网络。闭环里，"该松手了"这件事在发生之前，触觉历史上没有任何征兆；只看历史的模型只能延续当前的力（仓库 H6：2/12）。如果训练数据里"阶段切换"总和"触觉变化"同时出现，模型会偷懒去看触觉变化而不看意图（模仿者问题），闭环里同样卡住（S1：0/12）。训练时把切换时刻随机提前或推迟，逼它真正依赖意图（修正后 12/12）。拖动上面的偏移：降力的时刻跟着意图移动。`;
  }
  draw();
}

/* ---------------- 启动 ---------------- */
function renderMath() {
  if (!window.katex) return;
  document.querySelectorAll('.m, .M').forEach(e => { if (e.dataset.done) return; try { katex.render(e.textContent, e, { displayMode: e.classList.contains('M'), throwOnError: false, strict: 'ignore' }); e.dataset.done = 1; } catch (err) { /* 保留原文 */ } });
}
function initAll() {
  renderMath();
  [demoNoise, demoGauss, demoTemp, demoLS, demoFrames, demoTactile, demoHull, demoSDF, demoGraph, demoLocalize, demoRecover, demoDecide, demoTraj, demoJaw, demoForce].forEach(f => { try { f(); } catch (e) { console.error(f.name, e); const d = document.createElement('pre'); d.className = 'err'; d.textContent = f.name + ' 出错：' + e.message; document.body.appendChild(d); } });
  // 目录高亮
  const links = [...document.querySelectorAll('#toc a')], secs = links.map(a => document.querySelector(a.getAttribute('href')));
  const onScroll = () => { let cur = 0; secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top < 140) cur = i; }); links.forEach((a, i) => a.classList.toggle('cur', i === cur)); };
  document.addEventListener('scroll', onScroll, { passive: true }); onScroll();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll); else initAll();
