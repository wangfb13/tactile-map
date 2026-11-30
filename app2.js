'use strict';
/* =====================================================================
 * 第 4 章：视觉外壳（space carving）与夹爪空间排除
 * vision.py · hull()：体素格 −54…54 mm、步长 1.6 mm；
 *   每张图：背景 → miss，物体 → hit，夹指/暗区（unknown）→ 都不算
 *   solid = (misses ≤ max(1, 0.08N)) & (hits ≥ max(3, 0.15N))
 * 空间排除（bottle_refit / space_fix）：扫描时夹指占据的体素一定是空的，直接删掉
 * ===================================================================== */
function inBottle2D(x, y) { return Math.abs(x) < bottleR(y); }
function demoHull() {
  const P = panel('d-hull'); if (!P) return;
  const wrap = el('div', 'row'); P.body.appendChild(wrap);
  const cv = mkCanvas(wrap, 430, 430), ci = mkCanvas(wrap, 320, 430);
  const s = { N: 24, fingers: true, exclude: false, sel: 3 };
  slider(P.top, '视角数 N', 4, 36, 1, s.N, v => { s.N = v; s.sel = Math.min(s.sel, v - 1); run(); }, v => v.toFixed(0));
  check(P.top, '夹指出现在腕部图像中（遮挡）', s.fingers, v => { s.fingers = v; run(); });
  check(P.top, '夹爪空间排除', s.exclude, v => { s.exclude = v; run(); });
  const STEP = 1.6, coords = []; for (let v = -54; v <= 54 + 1e-9; v += STEP) coords.push(v); const G = coords.length;
  const NP = 220, FOV = 70 * Math.PI / 180, DIST = 110;
  // 腕部相机随手运动：两根夹指在相机坐标里的位置固定（前方 85–125 mm，横向 ±17–25 mm），扫描时正好跨在物体两侧
  const fingersCam = [[86, 122, 9.5, 17], [86, 122, -17, -9.5]];
  function camPose(i) { const a = 2 * Math.PI * i / s.N + 0.3; return { o: [DIST * Math.cos(a), DIST * Math.sin(a)], f: [-Math.cos(a), -Math.sin(a)], r: [Math.sin(a), -Math.cos(a)] }; }
  function toCam(c, p) { const d = [p[0] - c.o[0], p[1] - c.o[1]]; return [d[0] * c.f[0] + d[1] * c.f[1], d[0] * c.r[0] + d[1] * c.r[1]]; }
  // 示意：只有上半圈的视角里夹指跨在瓶颈/瓶盖两侧（真实情况是夹指出现在图像固定区域，挡住的是瓶颈附近）
  const fingerOn = c => s.fingers && c.o[1] > 0;
  function inFinger(fw, lat, c) { return fingerOn(c) && fingersCam.some(([a, b, l0, l1]) => fw >= a && fw <= b && lat >= l0 && lat <= l1); }
  let res = null;
  function run() {
    const hits = new Int16Array(G * G), miss = new Int16Array(G * G), free = new Uint8Array(G * G), imgs = [];
    for (let i = 0; i < s.N; i++) {
      const c = camPose(i), img = new Uint8Array(NP); // 0 背景 1 物体 2 夹指(unknown)
      for (let p = 0; p < NP; p++) {
        const ang = ((p + 0.5) / NP - 0.5) * FOV, dir = [c.f[0] * Math.cos(ang) + c.r[0] * Math.sin(ang), c.f[1] * Math.cos(ang) + c.r[1] * Math.sin(ang)];
        for (let t = 10; t < 260; t += 0.5) { const fw = t * Math.cos(ang), lat = t * Math.sin(ang); if (inFinger(fw, lat, c)) { img[p] = 2; break; } const q = [c.o[0] + dir[0] * t, c.o[1] + dir[1] * t]; if (inBottle2D(q[0], q[1])) { img[p] = 1; break; } }
      }
      imgs.push(img);
      for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) {
        const pc = toCam(c, [coords[a], coords[b]]); if (pc[0] <= 0) continue;
        if (inFinger(pc[0], pc[1], c) && !inBottle2D(coords[a], coords[b])) free[a * G + b] = 1; // 扫描时夹指内部 → 必为空
        const ang = Math.atan2(pc[1], pc[0]), pix = Math.floor((ang / FOV + 0.5) * NP); if (pix < 0 || pix >= NP) continue;
        if (img[pix] === 0) miss[a * G + b]++; else if (img[pix] === 1) hits[a * G + b]++;
      }
    }
    const mMax = Math.max(1, Math.floor(0.08 * s.N)), hMin = Math.max(3, 0.15 * s.N);
    const solid = new Uint8Array(G * G); let tp = 0, fp = 0, fn = 0, ex = 0, edge = 0;
    for (let k = 0; k < G * G; k++) {
      let v = miss[k] <= mMax && hits[k] >= hMin; if (v && s.exclude && free[k]) { v = false; ex++; } solid[k] = v;
      const xx = coords[Math.floor(k / G)], yy = coords[k % G], tr = inBottle2D(xx, yy), near = Math.abs(xx) < Math.max(bottleR(yy - STEP), bottleR(yy), bottleR(yy + STEP)) + STEP; if (v && tr) tp++; else if (v && !near) fp++; else if (v) edge++; else if (tr) fn++;
    }
    res = { solid, free, imgs, tp, fp, fn, ex, edge, mMax, hMin }; draw();
  }
  function draw() {
    const g = cv.g; cv.clear(); const sc = 430 / 118, X = x => 215 + x * sc, Y = y => 215 - y * sc;
    for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) {
      const k = a * G + b, x = coords[a], y = coords[b], tr = inBottle2D(x, y);
      if (res.solid[k]) { g.fillStyle = tr ? 'rgba(37,99,235,.55)' : 'rgba(234,88,12,.85)'; g.fillRect(X(x) - STEP * sc / 2, Y(y) - STEP * sc / 2, STEP * sc + .3, STEP * sc + .3); }
      else if (s.exclude && res.free[k] && Math.hypot(x, y) < 40) { g.fillStyle = 'rgba(124,58,237,.10)'; g.fillRect(X(x) - STEP * sc / 2, Y(y) - STEP * sc / 2, STEP * sc, STEP * sc); }
    }
    g.save(); g.strokeStyle = COL.truth; g.lineWidth = 1.6; g.beginPath(); for (let h = -42; h <= 36; h += .5) g.lineTo(X(bottleR(h)), Y(h)); for (let h = 36; h >= -42; h -= .5) g.lineTo(X(-bottleR(h)), Y(h)); g.closePath(); g.stroke(); g.restore();
    for (let i = 0; i < s.N; i++) { const c = camPose(i); const p = [X(c.o[0] * .48), Y(c.o[1] * .48)]; dot(g, p[0], p[1], i === s.sel ? 6 : 4, i === s.sel ? COL.red : '#64748b'); }
    const c = camPose(s.sel); // 选中相机的视野和夹指
    [-FOV / 2, FOV / 2].forEach(a => { const d = [c.f[0] * Math.cos(a) + c.r[0] * Math.sin(a), c.f[1] * Math.cos(a) + c.r[1] * Math.sin(a)]; line(g, [[X(c.o[0]), Y(c.o[1])], [X(c.o[0] + d[0] * 230), Y(c.o[1] + d[1] * 230)]], 'rgba(220,38,38,.45)', 1, [3, 3]); });
    if (fingerOn(c)) fingersCam.forEach(([a, b, l0, l1]) => { const corner = (fw, lat) => [X(c.o[0] + c.f[0] * fw + c.r[0] * lat), Y(c.o[1] + c.f[1] * fw + c.r[1] * lat)]; const q = [corner(a, l0), corner(b, l0), corner(b, l1), corner(a, l1)]; g.save(); g.fillStyle = 'rgba(30,41,59,.55)'; g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.fill(); g.restore(); });
    text(g, '灰点 = 相机方位（画在内圈，实际在 110 mm 外），点击切换；', 8, 16, '#475569', 'left', '11px sans-serif'); text(g, '红虚线 = 选中相机视野；深色块 = 它的两根夹指', 8, 31, '#475569', 'left', '11px sans-serif');
    const gi = ci.g; ci.clear(); text(gi, `相机 ${s.sel} 的一维"图像"`, 10, 18, COL.ink, 'left', 'bold 12px sans-serif');
    const img = res.imgs[s.sel]; for (let p = 0; p < NP; p++) { gi.fillStyle = ['#86efac', '#94a3b8', '#1e293b'][img[p]]; gi.fillRect(10 + p * 300 / NP, 28, 300 / NP + .5, 26); }
    legend(gi, 14, 78, [['#86efac', '绿幕背景 → miss（这条视线上的体素都不是物体）'], ['#94a3b8', '物体 → hit'], ['#1e293b', '夹指 / 暗区 → unknown，不计票']]);
    const area = v => (v * STEP * STEP).toFixed(0);
    gi.save(); gi.font = '12.5px sans-serif'; gi.fillStyle = COL.ink;
    [`规则：miss ≤ ${res.mMax} 且 hit ≥ ${res.hMin.toFixed(1)} → 实心`, `正确的实心：${area(res.tp)} mm²（蓝）`, `伪体积（离表面 > 1 格）：${area(res.fp)} mm²`, `贴边离散化误差（≤ 1 格）：${area(res.edge)} mm²`, `漏掉的真实体积：${area(res.fn)} mm²`, s.exclude ? `空间排除删掉 ${area(res.ex)} mm²` : '（空间排除未开启）'].forEach((t, i) => gi.fillText(t, 14, 160 + i * 22)); gi.restore();
    text(gi, '仓库实测：药瓶整面到 CAD 平均距离 7.23 → 3.57 mm', 14, 310, '#475569', 'left', '11.5px sans-serif');
    text(gi, '瓶肩–瓶颈最大半径 37.77 → 32.49 mm（CAD 19.82）', 14, 328, '#475569', 'left', '11.5px sans-serif');
    P.out.innerHTML = `<span class="stat">当前：离表面超过一格的伪体积 <b>${area(res.fp)} mm²</b>。</span>三个现象：① 视角太少时外壳偏胖（只能切掉"看得见的空"）；② 打开夹指遮挡后，物体轮廓边缘的视线总被夹指挡住，这些体素永远拿不到 miss，形成<b>伪凸沿</b>（橙色）；③ 打开"夹爪空间排除"，用"夹指自己占据的空间一定是空的"把它们删掉。瓶颈凹陷部分仍删不干净——这正是论文局限里说的"未观测区"。`;
  }
  cv.c.addEventListener('click', e => { const [mx, my] = cv.pos(e); let best = 0, bd = 1e9; for (let i = 0; i < s.N; i++) { const c = camPose(i), d = Math.hypot(215 + c.o[0] * .48 * 430 / 118 - mx, 215 - c.o[1] * .48 * 430 / 118 - my); if (d < bd) { bd = d; best = i; } } s.sel = best; draw(); });
  run();
}

/* =====================================================================
 * 第 5 章：有符号距离场 (SDF) 与触觉融合
 * surface.py · signed()：(edt(~solid) − edt(solid))·spacing，外正内负，零等值面即表面
 * joint.py · fuse()：|field|<6 的格点，取 8 个最近触点，最近距离 d0<2.8 mm 才融合
 *   W = exp(−½(d/1.1)²) 归一；μ = Σ W·(x−p)·n；taper = clip((2.8−d0)/1.5, 0, 1)
 *   out = field·(1−taper) + μ·taper；sd = spread + 0.05·taper + 1.6·(1−taper)
 * ===================================================================== */
function marching(g, field, nx, ny, X, Y, color, width, dash) {
  g.save(); g.strokeStyle = color; g.lineWidth = width; if (dash) g.setLineDash(dash); g.beginPath();
  const v = (i, j) => field[j * nx + i];
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)], P = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], pts = [];
    for (let e = 0; e < 4; e++) { const a = c[e], b = c[(e + 1) % 4]; if ((a <= 0) !== (b <= 0)) { const t = a / (a - b), p = P[e], q = P[(e + 1) % 4]; pts.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); } }
    for (let k = 0; k + 1 < pts.length; k += 2) { g.moveTo(X(pts[k][0]), Y(pts[k][1])); g.lineTo(X(pts[k + 1][0]), Y(pts[k + 1][1])); }
  }
  g.stroke(); g.restore();
}
function sdfFrom(solid, n) {
  const out = new Float64Array(n * n), bIn = [], bOut = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const s = solid[j * n + i]; let edge = false; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < n && jj < n && solid[jj * n + ii] !== s) edge = true; }); if (edge) (s ? bIn : bOut).push([i, j]); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const s = solid[j * n + i], B = s ? bOut : bIn; let d = 1e9; for (const [a, b] of B) { const q = sq(a - i) + sq(b - j); if (q < d) d = q; } out[j * n + i] = (s ? -1 : 1) * Math.sqrt(d); }
  return out;
}
function demoSDF() {
  const P = panel('d-sdf'); if (!P) return;
  const wrap = el('div', 'row'); P.body.appendChild(wrap); const cv = mkCanvas(wrap, 440, 440), side = el('div', 'side'); wrap.appendChild(side);
  const s = { bulge: 5, lo: 4, hi: 30, view: 'sdf', seed: 1 };
  slider(P.top, '视觉外壳误差 (mm)', 0, 8, 0.5, s.bulge, v => { s.bulge = v; run(); }, f1);
  slider(P.top, '触摸区下沿 h', -42, 36, 1, s.lo, v => { s.lo = v; run(); }, v => v.toFixed(0));
  slider(P.top, '触摸区上沿 h', -42, 36, 1, s.hi, v => { s.hi = v; run(); }, v => v.toFixed(0));
  seg(P.top, [['sdf', '显示：融合后的 SDF'], ['vis', '显示：视觉 SDF'], ['unc', '显示：不确定度']], s.view, v => { s.view = v; draw(); });
  const n = 91, o = -45; // 1 mm 网格，坐标 −45…45
  let vis, fused, unc, src, touches;
  function run() {
    const solid = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = o + i, y = o + j, bump = s.bulge * Math.exp(-0.5 * sq((y - 16) / 6)), tip = y < -42 && y > -42 - s.bulge * 1.6 && Math.abs(x) < (y + 42 + s.bulge * 1.6) * 3; solid[j * n + i] = (Math.abs(x) < bottleR(y) + bump) || tip ? 1 : 0; }
    vis = sdfFrom(solid, n);
    const r = mulberry(s.seed * 97); touches = [];
    for (let y = Math.min(s.lo, s.hi); y <= Math.max(s.lo, s.hi); y += 0.6) { const R = bottleR(y); if (!R) continue; const dR = (bottleR(y + .1) - bottleR(y - .1)) / .2; [-1, 1].forEach(sg => { const nn = [sg, -dR], L = Math.hypot(nn[0], nn[1]); touches.push({ p: [sg * R + randn(r) * 0.1, y], n: [nn[0] / L, nn[1] / L] }); }); }
    fused = Float64Array.from(vis); unc = new Float64Array(n * n).fill(1.6); src = new Uint8Array(n * n);
    if (touches.length) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; if (Math.abs(vis[k]) >= 6) continue; const x = [o + i, o + j];
      const ds = touches.map((t, id) => [Math.hypot(x[0] - t.p[0], x[1] - t.p[1]), id]).sort((a, b) => a[0] - b[0]).slice(0, 8);
      if (ds[0][0] >= 2.8) continue;
      let W = ds.map(([d]) => Math.exp(-0.5 * sq(d / 1.1))); const Sw = W.reduce((a, b) => a + b, 0); W = W.map(w => w / Sw);
      const vals = ds.map(([, id]) => (x[0] - touches[id].p[0]) * touches[id].n[0] + (x[1] - touches[id].p[1]) * touches[id].n[1]);
      const mu = vals.reduce((a, v, q) => a + v * W[q], 0), spread = Math.sqrt(vals.reduce((a, v, q) => a + sq(v - mu) * W[q], 0) + 0.15 * 0.15);
      const taper = clamp((2.8 - ds[0][0]) / 1.5, 0, 1);
      fused[k] = vis[k] * (1 - taper) + mu * taper; unc[k] = spread + taper * 0.05 + (1 - taper) * 1.6; src[k] = 1;
    }
    draw();
  }
  function err(field) { // 零等值面点到真实轮廓的平均距离（逐行扫描近似）
    let tot = 0, cnt = 0, totT = 0, cntT = 0;
    for (let j = 0; j < n; j++) { const y = o + j, R = bottleR(y); for (let i = 0; i < n - 1; i++) { const a = field[j * n + i], b = field[j * n + i + 1]; if ((a <= 0) !== (b <= 0)) { const x = o + i + a / (a - b), e = R ? Math.abs(Math.abs(x) - R) : 10; tot += e; cnt++; if (y >= Math.min(s.lo, s.hi) && y <= Math.max(s.lo, s.hi)) { totT += e; cntT++; } } } }
    return [tot / Math.max(cnt, 1), totT / Math.max(cntT, 1)];
  }
  function draw() {
    const g = cv.g; cv.clear(); const sc = 440 / n, X = i => (i + 0.5) * sc, Y = j => 440 - (j + 0.5) * sc;
    const F = s.view === 'vis' ? vis : fused;
    if (s.view === 'unc') heat(g, 0, 0, 440, 440, n, n, (i, jj) => { const j = n - 1 - jj, k = j * n + i; return Math.abs(vis[k]) < 6 ? viridis(1 - unc[k] / 1.6) : [248, 250, 252]; });
    else heat(g, 0, 0, 440, 440, n, n, (i, jj) => diverge(F[(n - 1 - jj) * n + i] / 10));
    const truthF = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const R = bottleR(o + j); truthF[j * n + i] = R ? Math.abs(o + i) - R : 5; }
    marching(g, truthF, n, n, X, Y, COL.truth, 2); marching(g, vis, n, n, X, Y, COL.raw, 1.6, [5, 4]); marching(g, fused, n, n, X, Y, COL.est, 2);
    touches.forEach(t => dot(g, X(t.p[0] - o), Y(t.p[1] - o), 1.6, '#111'));
    const [ev, evT] = err(vis), [ef, efT] = err(fused);
    side.innerHTML = `<div class="lg"><i style="background:${COL.truth}"></i>真实表面（CAD）</div><div class="lg"><i style="background:${COL.raw}"></i>视觉外壳的零等值面</div><div class="lg"><i style="background:${COL.est}"></i>融合触觉后的零等值面</div><div class="lg"><i style="background:#111"></i>触点（实测压深投回物体）</div>
      <table class="kv"><tr><th></th><th>全表面</th><th>触摸区</th></tr><tr><td>视觉</td><td>${ev.toFixed(2)} mm</td><td>${evT.toFixed(2)} mm</td></tr><tr><td>融合</td><td>${ef.toFixed(2)} mm</td><td>${efT.toFixed(2)} mm</td></tr></table>
      <p>颜色：红 = 物体外（正距离），蓝 = 物体内（负距离）。触点只在 2.8 mm 内改写场，离得越远越退回视觉值（taper）。不确定度视图里亮黄 = 有触觉支持（≈0.15–0.3 mm），暗 = 只有视觉（1.6 mm）。</p>
      <p>仓库实测（药瓶修正版）：触觉支持区到 CAD 1.27 mm，视觉可辨区 3.27 mm。</p>`;
    P.out.innerHTML = `SDF 的好处：表面 = 零等值面，可以随便"加权平均"，最后用 marching tetrahedra（<code>surface.py · mesh()</code>）抽成三角网格。`;
  }
  run();
}

/* =====================================================================
 * 第 6 章：因子图联合优化（简化为 2D 平移）
 * joint.py · run()：每轮把所有因子线性化成 gtsam.JacobianFactor，解一次线性最小二乘，
 *   再更新位姿和表面，最多 24 轮；本演示保留同样的 σ、阻尼和步长截断。
 *   reference_command σ=0.8 · motion σ=0.8×1.35 · damping σ=1.6 · touch_surface σ=1.15 · overlap σ=1.25
 *   步长 × min(1, 2/(1+it))，平移截断 1.2 mm，最大更新 < 0.04 mm 停止
 * ===================================================================== */
function demoGraph() {
  const P = panel('d-graph'); if (!P) return;
  const wrap = el('div', 'row'); P.body.appendChild(wrap); const cv = mkCanvas(wrap, 440, 440), side = el('div', 'side'); wrap.appendChild(side);
  const s = { drift: 0.6, noise: 0.1, seed: 4, f: { ref: true, motion: true, damp: true, touch: true, overlap: true } };
  slider(P.top, '执行漂移 σ / 次 (mm)', 0, 2, 0.05, s.drift, v => { s.drift = v; reset(); }, f2);
  slider(P.top, '触觉测距噪声 (mm)', 0.02, 1, 0.02, s.noise, v => { s.noise = v; reset(); }, f2);
  [['ref', '指令先验'], ['motion', '相邻运动'], ['damp', '阻尼'], ['touch', '触觉→表面'], ['overlap', '重叠触碰配准']].forEach(([k, lab]) => check(P.top, lab, true, v => { s.f[k] = v; reset(); }));
  btn(P.top, '迭代一步', () => step(), 'primary'); btn(P.top, '跑到收敛', () => { for (let i = 0; i < 24 && !st.done; i++) step(); }); btn(P.top, '换一组随机数', () => { s.seed++; reset(); });
  const R = 16, N = 24; let st;
  function reset() {
    const r = mulberry(s.seed * 131), off = [randn(r) * 0.8, randn(r) * 0.8]; let w = [0, 0]; const c = [], p = [], m = [], u = [];
    for (let i = 0; i < N; i++) {
      const a = 2 * Math.PI * i / N; c.push([22 * Math.cos(a), 22 * Math.sin(a)]); w = [w[0] + randn(r) * s.drift, w[1] + randn(r) * s.drift];
      p.push([c[i][0] + off[0] + w[0], c[i][1] + off[1] + w[1]]); m.push([-Math.cos(a), -Math.sin(a)]);
      // 手沿指令方向 m 闭合，触觉+开度给出"手原点到表面"的距离 u（真实几何 + 噪声）
      const B = p[i][0] * m[i][0] + p[i][1] * m[i][1], C = p[i][0] ** 2 + p[i][1] ** 2 - R * R, disc = B * B - C; u.push((disc > 0 ? -B - Math.sqrt(disc) : 6) + randn(r) * s.noise);
    }
    const ov = []; for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1]) < 6.1) { const d = [p[i][0] - p[j][0], p[i][1] - p[j][1]], nn = [(m[i][0] + m[j][0]) / 2, (m[i][1] + m[j][1]) / 2], L = Math.hypot(nn[0], nn[1]); ov.push({ i, j, u: [nn[0] / L, nn[1] / L], z: (d[0] * nn[0] + d[1] * nn[1]) / L + randn(r) * 0.1 }); } }
    st = { c, p, m, u, ov, off, est: c.map(q => q.slice()), o: [0, 0], it: 0, done: false, log: [], counts: {} }; draw();
  }
  function step() {
    if (st.done) return;
    const nv = 2 + 2 * N, Q = new LSQ(nv), E = st.est, o = st.o; // 未知量：δo(2) + 每次抓取的 δp(2)
    for (let d = 0; d < 2; d++) Q.add('t0', [d], [1], -o[d], 0.8);
    for (let i = 0; i < N; i++) for (let d = 0; d < 2; d++) {
      const pi = 2 + 2 * i + d;
      if (s.f.ref) Q.add('reference_command', [pi, d], [1, -1], st.c[i][d] + o[d] - E[i][d], 0.8);
      if (s.f.motion && i > 0) Q.add('motion', [pi, pi - 2], [1, -1], (st.c[i][d] - st.c[i - 1][d]) - (E[i][d] - E[i - 1][d]), 0.8 * 1.35);
      if (s.f.damp) Q.add('damping', [pi], [1], 0, 1.6);
    }
    if (s.f.touch) for (let i = 0; i < N; i++) { // sdf(p + u·m) = |q| − R ≈ 0；雅可比 = ∇sdf = q/|q|
      const q = [E[i][0] + st.u[i] * st.m[i][0], E[i][1] + st.u[i] * st.m[i][1]], L = Math.hypot(q[0], q[1]), gr = [q[0] / L, q[1] / L];
      Q.add('touch_surface', [2 + 2 * i, 3 + 2 * i], gr, -(L - R), 1.15);
    }
    if (s.f.overlap) st.ov.forEach(({ i, j, u, z }) => { const cur = (E[i][0] - E[j][0]) * u[0] + (E[i][1] - E[j][1]) * u[1]; Q.add('overlap', [2 + 2 * i, 3 + 2 * i, 2 + 2 * j, 3 + 2 * j], [u[0], u[1], -u[0], -u[1]], z - cur, 1.25); });
    const dx = Q.solve(), damp = Math.min(1, 2 / (1 + st.it)); let mx = 0;
    st.o = [o[0] + dx[0], o[1] + dx[1]];
    for (let i = 0; i < N; i++) { let d = [dx[2 + 2 * i] * damp, dx[3 + 2 * i] * damp]; const L = Math.hypot(d[0], d[1]); if (L > 1.2) d = [d[0] * 1.2 / L, d[1] * 1.2 / L]; E[i][0] += d[0]; E[i][1] += d[1]; mx = Math.max(mx, Math.hypot(d[0], d[1])); }
    st.it++; st.counts = Q.count; st.log.push(mx); if ((st.it > 1 && mx < 0.04) || st.it >= 24) st.done = true; draw();
  }
  function mean(A) { let x = 0, y = 0; for (let i = 0; i < N; i++) { x += A[i][0] - st.c[i][0]; y += A[i][1] - st.c[i][1]; } return [x / N, y / N]; }
  function rms(A) { let t = 0; for (let i = 0; i < N; i++) t += sq(A[i][0] - st.p[i][0]) + sq(A[i][1] - st.p[i][1]); return Math.sqrt(t / N); }
  function draw() {
    const g = cv.g; cv.clear(); const sc = 7.5, X = x => 220 + x * sc, Y = y => 220 - y * sc;
    g.save(); g.fillStyle = '#eef2f7'; g.strokeStyle = '#94a3b8'; g.beginPath(); g.arc(220, 220, R * sc, 0, 7); g.fill(); g.stroke(); g.restore();
    if (s.f.overlap) st.ov.forEach(({ i, j }) => line(g, [[X(st.est[i][0]), Y(st.est[i][1])], [X(st.est[j][0]), Y(st.est[j][1])]], 'rgba(124,58,237,.35)', 3));
    for (let i = 0; i < N; i++) {
      const c = st.c[i], p = st.p[i], e = st.est[i];
      dot(g, X(c[0]), Y(c[1]), 3, '#cbd5e1'); line(g, [[X(e[0]), Y(e[1])], [X(p[0]), Y(p[1])]], 'rgba(220,38,38,.6)', 1);
      dot(g, X(p[0]), Y(p[1]), 4, COL.truth); dot(g, X(e[0]), Y(e[1]), 4, null, COL.est);
      const q = [e[0] + st.u[i] * st.m[i][0], e[1] + st.u[i] * st.m[i][1]]; line(g, [[X(e[0]), Y(e[1])], [X(q[0]), Y(q[1])]], 'rgba(37,99,235,.35)', 1); dot(g, X(q[0]), Y(q[1]), 1.8, '#111');
    }
    legend(g, 10, 18, [['#cbd5e1', '指令位置（动作给的）'], [COL.truth, '真实手位置'], [COL.est, '当前估计（空心）'], ['#111', '估计的接触点（应落在圆上）']]);
    const cnt = Object.entries(st.counts).map(([k, v]) => `${k}: ${v}`).join('<br>');
    side.innerHTML = `<table class="kv"><tr><td>迭代</td><td><b>${st.it}</b>${st.done ? '（已收敛/到上限）' : ''}</td></tr><tr><td>本轮最大平移更新</td><td>${st.log.length ? st.log[st.log.length - 1].toFixed(3) : '—'} mm</td></tr>
      <tr><td>只信指令的误差 RMS</td><td>${rms(st.c).toFixed(2)} mm</td></tr><tr><td>当前估计误差 RMS</td><td><b>${rms(st.est).toFixed(2)}</b> mm</td></tr><tr><td>所有抓取的平均偏移（相对指令）</td><td>估计 (${mean(st.est)[0].toFixed(2)}, ${mean(st.est)[1].toFixed(2)})，真值 (${mean(st.p)[0].toFixed(2)}, ${mean(st.p)[1].toFixed(2)})</td></tr></table>
      <p class="small">本轮各类因子的行数：<br>${cnt || '（还没迭代）'}</p>
      <p class="small">每一轮：线性化 → 拼成一张稀疏的 JᵀWJ → 一次求解 → 乘阻尼 min(1, 2/(1+it)) 并截断到 1.2 mm。真实代码还在第 3/9/17 轮用修正后的相机位姿重算视觉外壳，并在每轮之后重做 SDF 融合（第 5 章）——位姿和表面交替更新。</p>`;
    P.out.innerHTML = `试试：关掉"触觉→表面"，只剩指令和运动 → 误差停在漂移水平；打开后接触点被拉回圆上，手的位置随之被纠正。再把漂移调到 0，看阻尼因子如何让估计"不乱动"。插销的真实结果：14 轮收敛，优化平移量中位数 0.29 mm、P90 1.04 mm。`;
  }
  reset();
}
