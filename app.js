'use strict';
/* =====================================================================
 * tacsim 原理讲解 · 交互演示
 * 所有演示都是把仓库里的真实算法缩成 2D/小规模后在浏览器里实时计算。
 * 用到的阈值、σ、步长尽量与源码一致，出处写在每个演示的注释里。
 * ===================================================================== */

/* ---------------- 通用工具 ---------------- */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function randn(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sq = x => x * x;
function erf(x) { // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const ndtr = x => 0.5 * (1 + erf(x / Math.SQRT2));
const sigmoid = x => 1 / (1 + Math.exp(-x));

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function mkCanvas(parent, w, h) {
  const c = document.createElement('canvas'), dpr = window.devicePixelRatio || 1;
  c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.maxWidth = '100%'; c.style.height = 'auto';
  const g = c.getContext('2d'); g.scale(dpr, dpr); parent.appendChild(c);
  return { c, g, w, h, clear() { g.clearRect(0, 0, w, h); }, pos(e) { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * w / r.width, (e.clientY - r.top) * h / r.height]; } };
}
function panel(id) {
  const host = document.getElementById(id); if (!host) return null;
  host.classList.add('demo');
  const top = el('div', 'demo-ctrl'), body = el('div', 'demo-body'), out = el('div', 'demo-out');
  host.append(top, body, out); return { host, top, body, out };
}
function slider(box, label, min, max, step, val, fn, fmt) {
  fmt = fmt || (v => v);
  const w = el('label', 'sl', `<span class="lb">${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><span class="val"></span>`);
  const inp = w.querySelector('input'), out = w.querySelector('.val');
  const upd = () => { out.textContent = fmt(+inp.value); fn(+inp.value); };
  inp.addEventListener('input', upd); box.appendChild(w); out.textContent = fmt(val);
  return { get: () => +inp.value, set(v) { inp.value = v; upd(); } };
}
function check(box, label, val, fn) {
  const w = el('label', 'ck', `<input type="checkbox" ${val ? 'checked' : ''}><span>${label}</span>`);
  w.querySelector('input').addEventListener('change', e => fn(e.target.checked)); box.appendChild(w); return w;
}
function btn(box, label, fn, cls) { const b = el('button', cls || '', label); b.addEventListener('click', fn); box.appendChild(b); return b; }
function seg(box, items, val, fn) {
  const w = el('div', 'seg');
  items.forEach(([k, lab]) => { const b = el('button', k === val ? 'on' : '', lab); b.onclick = () => { w.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); fn(k); }; w.appendChild(b); });
  box.appendChild(w); return w;
}
const COL = { truth: '#16a34a', est: '#2563eb', raw: '#ea580c', grey: '#9ca3af', red: '#dc2626', purple: '#7c3aed', ink: '#1f2937', touch: '#dc2626', vis: '#2563eb', post: '#7c3aed' };

const VIR = [[68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142], [31, 158, 137], [53, 183, 121], [109, 205, 89], [180, 222, 44], [253, 231, 37]];
function viridis(t) { t = clamp(t, 0, 1) * (VIR.length - 1); const i = Math.min(VIR.length - 2, Math.floor(t)), f = t - i, a = VIR[i], b = VIR[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
function diverge(t) { t = clamp(t, -1, 1); return t < 0 ? [255 + t * 200, 255 + t * 120, 255 + t * 10] : [255 - t * 10, 255 - t * 160, 255 - t * 190]; }
function heat(g, x, y, w, h, nx, ny, val) { // val(ix,iy)->[r,g,b,(a)]; iy=0 在上
  const oc = document.createElement('canvas'); oc.width = nx; oc.height = ny; const og = oc.getContext('2d'); const im = og.createImageData(nx, ny);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) { const c = val(ix, iy), k = 4 * (iy * nx + ix); im.data[k] = c[0]; im.data[k + 1] = c[1]; im.data[k + 2] = c[2]; im.data[k + 3] = c[3] == null ? 255 : c[3]; }
  og.putImageData(im, 0, 0); g.save(); g.imageSmoothingEnabled = false; g.drawImage(oc, x, y, w, h); g.restore();
}
function niceTicks(a, b, n) { const span = b - a, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0))); const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => s >= step0); const out = []; for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(+v.toFixed(6)); return out; }
function frame(g, box, xr, yr, o) {
  o = o || {}; const { x, y, w, h } = box;
  const X = v => x + (v - xr[0]) / (xr[1] - xr[0]) * w, Y = v => y + h - (v - yr[0]) / (yr[1] - yr[0]) * h;
  g.save(); g.font = '11px sans-serif'; g.fillStyle = '#6b7280'; g.strokeStyle = '#eef0f3'; g.lineWidth = 1;
  if (o.grid !== false) { niceTicks(xr[0], xr[1], o.nx || 6).forEach(v => { g.beginPath(); g.moveTo(X(v), y); g.lineTo(X(v), y + h); g.stroke(); }); niceTicks(yr[0], yr[1], o.ny || 5).forEach(v => { g.beginPath(); g.moveTo(x, Y(v)); g.lineTo(x + w, Y(v)); g.stroke(); }); }
  g.strokeStyle = '#cbd5e1'; g.strokeRect(x, y, w, h);
  g.textAlign = 'center'; niceTicks(xr[0], xr[1], o.nx || 6).forEach(v => g.fillText(v, X(v), y + h + 13));
  g.textAlign = 'right'; niceTicks(yr[0], yr[1], o.ny || 5).forEach(v => g.fillText(v, x - 4, Y(v) + 4));
  if (o.xl) { g.textAlign = 'center'; g.fillText(o.xl, x + w / 2, y + h + 28); }
  if (o.yl) { g.save(); g.translate(x - 34, y + h / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(o.yl, 0, 0); g.restore(); }
  g.restore(); return { X, Y };
}
function line(g, pts, color, width, dash) { if (!pts.length) return; g.save(); g.strokeStyle = color; g.lineWidth = width || 1.5; if (dash) g.setLineDash(dash); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.restore(); }
function dot(g, x, y, r, color, stroke) { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); if (color) { g.fillStyle = color; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); } }
function cross(g, x, y, s, color, w) { g.save(); g.strokeStyle = color; g.lineWidth = w || 2; g.beginPath(); g.moveTo(x - s, y - s); g.lineTo(x + s, y + s); g.moveTo(x - s, y + s); g.lineTo(x + s, y - s); g.stroke(); g.restore(); }
function arrow(g, x1, y1, x2, y2, color, w) { const a = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1); if (L < 1) return; g.save(); g.strokeStyle = g.fillStyle = color; g.lineWidth = w || 1.5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); const s = Math.min(8, L * 0.4); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - s * Math.cos(a - 0.4), y2 - s * Math.sin(a - 0.4)); g.lineTo(x2 - s * Math.cos(a + 0.4), y2 - s * Math.sin(a + 0.4)); g.fill(); g.restore(); }
function text(g, s, x, y, color, align, font) { g.save(); g.fillStyle = color || COL.ink; g.textAlign = align || 'left'; g.font = font || '12px sans-serif'; g.fillText(s, x, y); g.restore(); }
function legend(g, x, y, items) { g.save(); g.font = '12px sans-serif'; items.forEach(([c, s, dash], i) => { g.strokeStyle = c; g.lineWidth = 2.5; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x, y + i * 17 - 4); g.lineTo(x + 20, y + i * 17 - 4); g.stroke(); g.setLineDash([]); g.fillStyle = COL.ink; g.fillText(s, x + 26, y + i * 17); }); g.restore(); }
const f1 = v => v.toFixed(1), f2 = v => v.toFixed(2);

/* ---------------- 线性代数（稠密 Cholesky，规模 ≤ 200） ---------------- */
function cholesky(A, n) {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
    if (i === j) L[i * n + i] = Math.sqrt(Math.max(s, 1e-12)); else L[i * n + j] = s / L[j * n + j];
  }
  return L;
}
function fwd(L, b, n) { const y = new Float64Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; } return y; }
function bwd(L, y, n) { const x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; } return x; }
/* 加权最小二乘累加器：每一行因子是  Σ_j c_j·x_{i_j} ≈ y ，权重 1/σ²  （即高斯因子 / gtsam.JacobianFactor 的一行） */
class LSQ {
  constructor(n) { this.n = n; this.H = new Float64Array(n * n); this.b = new Float64Array(n); this.count = {}; this.cost = 0; }
  add(name, cols, coef, y, sigma) {
    const w = 1 / (sigma * sigma), H = this.H, n = this.n;
    for (let a = 0; a < cols.length; a++) { this.b[cols[a]] += coef[a] * y * w; for (let c = 0; c < cols.length; c++) H[cols[a] * n + cols[c]] += coef[a] * coef[c] * w; }
    this.count[name] = (this.count[name] || 0) + 1; this.cost += y * y * w;
  }
  solve() { const L = cholesky(this.H, this.n); return bwd(L, fwd(L, this.b, this.n), this.n); }
}

/* ---------------- 共享：药瓶轮廓与 D1 噪声模型 ---------------- */
// 物体坐标：h 沿瓶轴，原点在瓶底上方 42 mm（与 label_fix_replay 的地图约定一致）。数值为示意尺寸。
function bottleR(h) {
  if (h < -42 || h > 36) return 0;
  if (h < 8) return 16;                                         // 瓶身
  if (h < 18) { const t = (h - 8) / 10; return 8 + 8 * (0.5 + 0.5 * Math.cos(Math.PI * t)); } // 瓶肩
  if (h < 24) return 8;                                         // 瓶颈
  return 9.5;                                                   // 瓶盖（24 mm 处有台阶）
}
// runs/noise_bottle/D1_prereg.md：单一强度 L 控制五个分量，所有等级共享同一底层随机序列
function noiseBank(seed, N) { const r = mulberry(seed); const a = []; for (let k = 0; k < N; k++) a.push([randn(r), randn(r), randn(r), randn(r)]); return a; }
function noisyLabels(truth, L, bank, comp) {
  const N = truth.length, c = N - 1, p0 = truth[0]; let wx = 0, wy = 0; const sw = L / Math.sqrt(c);
  return truth.map((p, k) => {
    if (k > 0 && k <= c) { wx += bank[k][2] * sw; wy += bank[k][3] * sw; }
    const s = comp.scale ? 1 + 0.01 * L : 1, t = Math.min(1, k / c), sm = t * t * (3 - 2 * t);
    let x = p0[0] + (p[0] - p0[0]) * s, y = p0[1] + (p[1] - p0[1]) * s;
    if (comp.walk) { x += wx; y += wy; }
    if (comp.drift) y += 0.25 * L * sm;
    if (comp.rand) { x += bank[k][0] * L / 2; y += bank[k][1] * L / 2; }
    return [x, y];
  });
}

/* =====================================================================
 * 第 0 章：本体感知噪声如何变成接触误差
 * ===================================================================== */
function demoNoise() {
  const P = panel('d-noise'); if (!P) return;
  const cv = mkCanvas(P.body, 760, 330); let L = 6, seed = 5; const comp = { rand: true, walk: true, drift: true, scale: true };
  slider(P.top, '噪声强度 L (mm)', 0, 10, 0.5, L, v => { L = v; draw(); }, f1);
  [['rand', '逐帧随机 σ=L/2'], ['walk', '随机游走 (抓取时 σ=L)'], ['drift', '+Y 漂移 0.25L'], ['scale', '尺度 ×(1+0.01L)']].forEach(([k, lab]) => check(P.top, lab, true, v => { comp[k] = v; draw(); }));
  btn(P.top, '换一组随机数', () => { seed++; draw(); });
  const N = 189; const truth = []; for (let k = 0; k < N; k++) { const t = k / (N - 1); truth.push([10 + 225 * (1 - Math.pow(1 - t, 1.7)), 42 * sq(1 - t) + 5 * Math.sin(Math.PI * t)]); }
  function draw() {
    const g = cv.g; cv.clear(); const bank = noiseBank(seed * 7919, N); const lab = noisyLabels(truth, L, bank, comp);
    const exec = lab.map(p => [truth[0][0] + p[0] - lab[0][0], truth[0][1] + p[1] - lab[0][1]]);
    const F = frame(g, { x: 50, y: 14, w: 680, h: 270 }, [0, 270], [-45, 75], { xl: '接近方向 x (mm)', yl: 'y (mm)' });
    const P2 = p => [F.X(p[0]), F.Y(p[1])];
    const bc = truth[N - 1]; g.save(); g.fillStyle = '#f1f5f9'; g.strokeStyle = '#94a3b8'; g.beginPath(); g.ellipse(F.X(bc[0]), F.Y(bc[1]), (F.X(16) - F.X(0)), (F.Y(0) - F.Y(16)), 0, 0, 7); g.fill(); g.stroke(); g.restore();
    text(g, '药瓶（俯视）', F.X(bc[0]), F.Y(bc[1] + 24), '#64748b', 'center');
    line(g, lab.map(P2), COL.raw, 1.2); line(g, truth.map(P2), COL.truth, 2.2); line(g, exec.map(P2), COL.est, 1.8, [6, 4]);
    const e = exec[N - 1], d = [e[0] - bc[0], e[1] - bc[1]];
    [bc, e].forEach((p, i) => { g.save(); g.fillStyle = i ? COL.est : COL.truth; g.globalAlpha = 0.8; g.fillRect(F.X(p[0]) - 3, F.Y(p[1] + 20), 6, F.Y(p[1] + 16) - F.Y(p[1] + 20)); g.fillRect(F.X(p[0]) - 3, F.Y(p[1] - 16), 6, F.Y(p[1] - 20) - F.Y(p[1] - 16)); g.restore(); });
    legend(g, 70, 36, [[COL.truth, '真实轨迹（干净标签）'], [COL.raw, '记录到的带噪位姿标签'], [COL.est, '按带噪标签的相对动作执行', [6, 4]]]);
    let rms = 0; for (let k = 0; k < N; k++) rms += sq(lab[k][0] - truth[k][0]) + sq(lab[k][1] - truth[k][1]); rms = Math.sqrt(rms / N);
    P.out.innerHTML = `闭合时刻手相对药瓶的偏差 <b>${Math.hypot(d[0], d[1]).toFixed(1)} mm</b>（x ${d[0].toFixed(1)}，y ${d[1].toFixed(1)}）· 整段标签误差 RMS ${rms.toFixed(1)} mm。
      仓库实测：药瓶任务 L=4 时 12/12 成功，L=5 时骤降到 1/12；L=6 时 11/12 能抓起但只有 1/12 正确入筐——多数失败是"抓住了但位置不对"。`;
  }
  draw();
}

/* =====================================================================
 * 第 1 章：工具箱 —— 高斯相乘、温度、加权最小二乘
 * ===================================================================== */
function demoGauss() {
  const P = panel('d-gauss'); if (!P) return;
  const cv = mkCanvas(P.body, 760, 250); const s = { mt: 3, st: 1.2, mv: -1, sv: 3.5, multi: true };
  slider(P.top, '触觉峰位 μ<sub>t</sub>', -10, 10, 0.5, s.mt, v => { s.mt = v; draw(); }, f1);
  slider(P.top, '触觉宽度 σ<sub>t</sub>', 0.4, 6, 0.1, s.st, v => { s.st = v; draw(); }, f1);
  slider(P.top, '视觉估计 μ<sub>v</sub>', -10, 10, 0.5, s.mv, v => { s.mv = v; draw(); }, f1);
  slider(P.top, '视觉宽度 σ<sub>v</sub>', 0.4, 8, 0.1, s.sv, v => { s.sv = v; draw(); }, f1);
  check(P.top, '光滑区多对一（触觉有三个等高峰）', s.multi, v => { s.multi = v; draw(); });
  const xs = []; for (let x = -16; x <= 16; x += 0.05) xs.push(x);
  function draw() {
    const g = cv.g; cv.clear();
    const lt = xs.map(x => (s.multi ? [-8, 0, 8] : [0]).reduce((a, o) => a + Math.exp(-0.5 * sq((x - s.mt - o) / s.st)), 0));
    const lv = xs.map(x => Math.exp(-0.5 * sq((x - s.mv) / s.sv)));
    const po = lt.map((v, i) => v * lv[i]);
    const nm = a => { const m = Math.max(...a) || 1; return a.map(v => v / m); };
    const F = frame(g, { x: 46, y: 12, w: 690, h: 196 }, [-16, 16], [0, 1.05], { xl: '抓位 h (mm)', yl: '相对概率' });
    const toP = a => nm(a).map((v, i) => [F.X(xs[i]), F.Y(v)]);
    g.save(); g.fillStyle = 'rgba(124,58,237,.15)'; g.beginPath(); toP(po).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.lineTo(F.X(16), F.Y(0)); g.lineTo(F.X(-16), F.Y(0)); g.fill(); g.restore();
    line(g, toP(lt), COL.touch, 1.8); line(g, toP(lv), COL.vis, 1.8); line(g, toP(po), COL.post, 2.5);
    legend(g, 60, 30, [[COL.touch, '触觉似然 p(z_t | h)'], [COL.vis, '视觉似然 p(z_v | h)'], [COL.post, '后验 ∝ 两者相乘']]);
    let msg;
    if (!s.multi) { const v = 1 / (1 / sq(s.st) + 1 / sq(s.sv)), m = v * (s.mt / sq(s.st) + s.mv / sq(s.sv)); msg = `单峰时有解析解：σ² = 1/(1/σ<sub>t</sub>² + 1/σ<sub>v</sub>²) → σ = <b>${Math.sqrt(v).toFixed(2)}</b> mm，μ = <b>${m.toFixed(2)}</b> mm。融合后一定比两者中更窄的那个还窄。`; }
    else { let bi = 0; po.forEach((v, i) => { if (v > po[bi]) bi = i; }); msg = `触觉在光滑瓶身上"多对一"：三个位置摸起来一样。视觉虽然粗（σ<sub>v</sub>=${s.sv.toFixed(1)}），却足以选出正确的峰 → 后验最大值在 h = <b>${xs[bi].toFixed(1)}</b> mm。这就是论文里"触觉定横向、视觉补轴向"的一维版本。`; }
    P.out.innerHTML = msg;
  }
  draw();
}
function demoTemp() {
  const P = panel('d-temp'); if (!P) return;
  const cv = mkCanvas(P.body, 760, 220); let lT = Math.log10(0.06);
  slider(P.top, '温度 T（对数刻度）', -2.5, 0, 0.05, lT, v => { lT = v; draw(); }, v => Math.pow(10, v).toFixed(3));
  const xs = [], sc = []; for (let x = -15; x <= 15; x += 0.5) { xs.push(x); sc.push(0.55 + 0.35 * Math.exp(-0.5 * sq((x - 2) / 3)) + 0.06 * Math.sin(1.7 * x) + 0.05 * Math.exp(-0.5 * sq((x + 9) / 1.5))); }
  function draw() {
    const T = Math.pow(10, lT), g = cv.g; cv.clear();
    const z = sc.map(v => v / T), m = Math.max(...z), e = z.map(v => Math.exp(v - m)), S = e.reduce((a, b) => a + b, 0), p = e.map(v => v / S);
    const order = p.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]); let acc = 0; const inHdr = new Set(); for (const [v, i] of order) { if (acc >= 0.9) break; acc += v; inHdr.add(i); }
    const F = frame(g, { x: 46, y: 12, w: 690, h: 170 }, [-15.5, 15.5], [0, 1], { xl: '格点 (mm)', yl: '' });
    const pm = Math.max(...p);
    xs.forEach((x, i) => { g.fillStyle = inHdr.has(i) ? 'rgba(124,58,237,.75)' : 'rgba(148,163,184,.6)'; const y = F.Y(p[i] / pm); g.fillRect(F.X(x) - 4, y, 8, F.Y(0) - y); });
    line(g, xs.map((x, i) => [F.X(x), F.Y(sc[i])]), COL.raw, 2);
    legend(g, 60, 30, [[COL.raw, '匹配分数 s（如余弦相似度）'], ['rgba(124,58,237,.75)', 'softmax(s/T)，紫色为 90% 最高密度区']]);
    P.out.innerHTML = `p<sub>i</sub> = exp(s<sub>i</sub>/T) / Σ exp(s<sub>j</sub>/T)。T = ${T.toFixed(3)} 时 90% 区间含 <b>${inHdr.size}</b> 个格点（${(inHdr.size * 0.5).toFixed(1)} mm）。
      T 太小 → 过度自信（真值常落在区间外）；T 太大 → 什么都不敢说。仓库用<b>留一放置</b>挑 T：让"真值落入 90% 区间的比例"最接近 90%（<code>localization.py · temperature()</code>）。`;
  }
  draw();
}
function demoLS() {
  const P = panel('d-ls'); if (!P) return;
  const cv = mkCanvas(P.body, 760, 150); const tab = el('div', 'jtab'); P.body.appendChild(tab);
  const s = { so: 0.5, sa: 0.5, end: true, seed: 2 };
  slider(P.top, '里程计 σ<sub>odo</sub>', 0.1, 3, 0.1, s.so, v => { s.so = v; draw(); }, f1);
  slider(P.top, '绝对观测 σ<sub>abs</sub>', 0.1, 3, 0.1, s.sa, v => { s.sa = v; draw(); }, f1);
  check(P.top, '末端有一次"触觉锚点"', s.end, v => { s.end = v; draw(); });
  btn(P.top, '换随机数', () => { s.seed++; draw(); });
  function draw() {
    const r = mulberry(s.seed * 31), n = 6, xt = [0, 4, 8, 12, 16, 20];
    const z = []; for (let i = 0; i < n - 1; i++) z.push(4 + 0.6 + randn(r) * 0.3); // 每步有 0.6 的系统偏差（漂移）
    const a0 = xt[0] + randn(r) * 0.2, a5 = xt[5] + randn(r) * 0.2;
    const Q = new LSQ(n), rows = [];
    Q.add('起点', [0], [1], a0, 0.2); rows.push(['起点先验', { 0: 1 }, a0, 0.2]);
    for (let i = 0; i < n - 1; i++) { Q.add('运动', [i, i + 1], [-1, 1], z[i], s.so); rows.push([`运动 ${i}→${i + 1}`, { [i]: -1, [i + 1]: 1 }, z[i], s.so]); }
    if (s.end) { Q.add('锚点', [5], [1], a5, s.sa); rows.push(['末端锚点', { 5: 1 }, a5, s.sa]); }
    const x = Q.solve(); const dr = [a0]; z.forEach(v => dr.push(dr[dr.length - 1] + v));
    const g = cv.g; cv.clear(); const F = frame(g, { x: 30, y: 10, w: 710, h: 100 }, [-7, 25], [0, 3], { grid: false, xl: '位置 (mm)', ny: 1 });
    [[xt, COL.truth, 2.5, '真值'], [dr, COL.raw, 1.7, '只积分里程计'], [Array.from(x), COL.est, 1.5, '加权最小二乘']].forEach(([arr, c, yy, lab]) => { arr.forEach((v, i) => { dot(g, F.X(v), F.Y(yy), 5, c); text(g, 'x' + i, F.X(v), F.Y(yy) - 8, c, 'center', '10px sans-serif'); }); text(g, lab, F.X(-6.8), F.Y(yy) + 4, c); });
    let h = '<table><tr><th>因子（=J 的一行）</th>' + [0, 1, 2, 3, 4, 5].map(i => `<th>x${i}</th>`).join('') + '<th>观测 y</th><th>σ</th><th>残差/σ</th></tr>';
    rows.forEach(([nm, c, y, sg]) => { let pred = 0; for (const k in c) pred += c[k] * x[k]; h += `<tr><td>${nm}</td>` + [0, 1, 2, 3, 4, 5].map(i => c[i] ? `<td class="${c[i] > 0 ? 'pos' : 'neg'}">${c[i] > 0 ? '+1' : '−1'}</td>` : '<td></td>').join('') + `<td>${y.toFixed(2)}</td><td>${sg}</td><td>${((pred - y) / sg).toFixed(2)}</td></tr>`; });
    tab.innerHTML = h + '</table>';
    const e = Math.abs(x[5] - xt[5]), e0 = Math.abs(dr[5] - xt[5]);
    P.out.innerHTML = `末端误差：只积分 <b>${e0.toFixed(2)}</b> mm → 最小二乘 <b>${e.toFixed(2)}</b> mm。求解的是 min Σ((Jx−y)/σ)²，正规方程 (JᵀWJ)x = JᵀWy。
      把 σ<sub>abs</sub> 调大，锚点的话语权变小；把 σ<sub>odo</sub> 调大，里程计的话语权变小。建图（第 6 章）和示教修正（第 10 章）都是这张表变大了而已。`;
  }
  draw();
}

/* =====================================================================
 * 第 2 章：坐标系与抓位参数 (r, h, θ, φ)
 * ===================================================================== */
function matMul(A, B) { const C = []; for (let i = 0; i < 4; i++) { C.push([]); for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += A[i][k] * B[k][j]; C[i].push(s); } } return C; }
function matInv(T) { const R = [[T[0][0], T[1][0], T[2][0]], [T[0][1], T[1][1], T[2][1]], [T[0][2], T[1][2], T[2][2]]]; const t = [0, 1, 2].map(i => -(R[i][0] * T[0][3] + R[i][1] * T[1][3] + R[i][2] * T[2][3])); return [[...R[0], t[0]], [...R[1], t[1]], [...R[2], t[2]], [0, 0, 0, 1]]; }
function Ry(d) { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]]; }
function Rz(d) { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]; }
function Tr(x, y, z) { return [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]]; }
// core.py · grasp(q, frame):  R = Ry(θ)Rz(φ)，t = Ry(θ)·[r, h, 0]
function graspT(r, h, th, ph) { const A = Ry(th), R = matMul(A, Rz(ph)); const t = [A[0][0] * r + A[0][1] * h, A[1][0] * r + A[1][1] * h, A[2][0] * r + A[2][1] * h]; R[0][3] = t[0]; R[1][3] = t[1]; R[2][3] = t[2]; return R; }
function rotAngle(T) { return Math.acos(clamp((T[0][0] + T[1][1] + T[2][2] - 1) / 2, -1, 1)) * 180 / Math.PI; }
function matHTML(T, cap) { return `<div class="mat"><div class="cap">${cap}</div><table>` + T.slice(0, 3).map(r => '<tr>' + r.map((v, j) => `<td class="${j === 3 ? 't' : ''}">${Math.abs(v) < 5e-4 ? '0' : v.toFixed(j === 3 ? 1 : 3)}</td>`).join('') + '</tr>').join('') + '<tr><td>0</td><td>0</td><td>0</td><td>1</td></tr></table></div>'; }
function demoFrames() {
  const P = panel('d-frames'); if (!P) return;
  const wrap = el('div', 'row'); P.body.appendChild(wrap);
  const cf = mkCanvas(wrap, 330, 360), ct = mkCanvas(wrap, 300, 360); const mats = el('div', 'mats'); P.body.appendChild(mats);
  const q = { r: 2.5, h: -6, th: 30, ph: 0 };
  slider(P.top, 'r 横向 (mm)', -8, 8, 0.5, q.r, v => { q.r = v; draw(); }, f1);
  slider(P.top, 'h 沿瓶轴 (mm)', -34, 30, 0.5, q.h, v => { q.h = v; draw(); }, f1);
  slider(P.top, 'θ 绕轴方位 (°)', 0, 180, 5, q.th, v => { q.th = v; draw(); }, v => v.toFixed(0));
  slider(P.top, 'φ 指面转角 (°)', -12, 12, 1, q.ph, v => { q.ph = v; draw(); }, v => v.toFixed(0));
  function draw() {
    // 正视图：沿闭合方向 z 看，横轴是手的 x（r 方向），纵轴是 h
    let g = cf.g; cf.clear(); const s = 4.2, ox = 165, oy = 190; const X = x => ox + x * s, Y = h => oy - h * s;
    g.save(); g.fillStyle = '#eef2f7'; g.strokeStyle = '#94a3b8'; g.beginPath(); for (let h = -42; h <= 36; h += 0.5) g.lineTo(X(bottleR(h)), Y(h)); for (let h = 36; h >= -42; h -= 0.5) g.lineTo(X(-bottleR(h)), Y(h)); g.closePath(); g.fill(); g.stroke(); g.restore();
    line(g, [[X(0), Y(-44)], [X(0), Y(40)]], '#cbd5e1', 1, [4, 3]); text(g, 'O（原点：瓶底上方 42 mm）', X(-38), Y(0) + 4, '#64748b', 'left', '10px sans-serif'); dot(g, X(0), Y(0), 3, '#64748b');
    arrow(g, X(0), Y(0), X(0), Y(12), '#64748b', 1.3); text(g, 'h', X(1), Y(12), '#64748b');
    g.save(); g.translate(X(q.r), Y(q.h)); g.rotate(-q.ph * Math.PI / 180); g.fillStyle = 'rgba(37,99,235,.25)'; g.strokeStyle = COL.est; g.lineWidth = 2; g.fillRect(-8 * s, -6 * s, 16 * s, 12 * s); g.strokeRect(-8 * s, -6 * s, 16 * s, 12 * s);
    arrow(g, 0, 0, 14 * s, 0, COL.red, 2); text(g, 'x_H', 14 * s, -4, COL.red); arrow(g, 0, 0, 0, -10 * s, COL.truth, 2); text(g, 'y_H', 4, -10 * s, COL.truth); g.restore();
    text(g, '正视图（沿闭合方向看）', 8, 16, COL.ink, 'left', 'bold 12px sans-serif'); text(g, '蓝框 = 指面，中心 = 手坐标原点 H', 8, 352, '#64748b', 'left', '11px sans-serif');
    // 俯视图：沿 −y 看，横轴物体 x，纵轴物体 z
    g = ct.g; ct.clear(); const s2 = 5, cx = 150, cy = 185, R = bottleR(q.h), Xo = x => cx + x * s2, Zo = z => cy + z * s2;
    g.save(); g.fillStyle = '#eef2f7'; g.strokeStyle = '#94a3b8'; g.beginPath(); g.arc(cx, cy, R * s2, 0, 7); g.fill(); g.stroke(); g.restore();
    const T = graspT(q.r, q.h, q.th, q.ph), o = [T[0][3], T[2][3]], xh = [T[0][0], T[2][0]], zh = [T[0][2], T[2][2]];
    const half = Math.abs(q.r) < R ? Math.sqrt(R * R - q.r * q.r) : 0;
    [-1, 1].forEach(sd => { const c = [o[0] + zh[0] * sd * (half + 1.5), o[1] + zh[1] * sd * (half + 1.5)]; g.save(); g.translate(Xo(c[0]), Zo(c[1])); g.rotate(Math.atan2(xh[1], xh[0])); g.fillStyle = 'rgba(37,99,235,.35)'; g.strokeStyle = COL.est; g.fillRect(-8 * s2, -1.5 * s2, 16 * s2, 3 * s2); g.strokeRect(-8 * s2, -1.5 * s2, 16 * s2, 3 * s2); g.restore(); });
    dot(g, Xo(o[0]), Zo(o[1]), 3.5, COL.ink); arrow(g, Xo(o[0]), Zo(o[1]), Xo(o[0] + xh[0] * 12), Zo(o[1] + xh[1] * 12), COL.red, 2); arrow(g, Xo(o[0]), Zo(o[1]), Xo(o[0] + zh[0] * 12), Zo(o[1] + zh[1] * 12), COL.purple, 2); text(g, 'z_H 闭合', Xo(o[0] + zh[0] * 13), Zo(o[1] + zh[1] * 13), COL.purple, 'left', '11px sans-serif');
    text(g, `俯视图（h = ${q.h} mm 截面，R = ${R.toFixed(1)}）`, 8, 16, COL.ink, 'left', 'bold 12px sans-serif');
    text(g, half ? `两指间距 ≈ 2√(R²−r²) = ${(2 * half).toFixed(1)} mm` : '|r| ≥ R：手指碰不到物体', 8, 352, '#64748b', 'left', '11px sans-serif');
    // 矩阵：当前、目标、Δ_H、Δ_TCP
    const Tg = graspT(0, 0, q.th, 0), dH = matMul(matInv(T), Tg), X_ = Tr(120, 0, 0), dT = matMul(matMul(X_, dH), matInv(X_));
    mats.innerHTML = matHTML(T, 'T<sub>OH,now</sub> = grasp(r,h,θ,φ)') + matHTML(Tg, 'T<sub>OH,goal</sub>（目标 r=h=φ=0）') + matHTML(dH, 'Δ<sub>H</sub> = T<sub>now</sub><sup>−1</sup>T<sub>goal</sub>') + matHTML(dT, 'Δ<sub>TCP</sub> = X Δ<sub>H</sub> X<sup>−1</sup>');
    const tH = Math.hypot(dH[0][3], dH[1][3], dH[2][3]), tT = Math.hypot(dT[0][3], dT[1][3], dT[2][3]);
    P.out.innerHTML = `手坐标系里要走 <b>${tH.toFixed(1)} mm</b>、转 <b>${rotAngle(dH).toFixed(1)}°</b>；换到 TCP（示例：H 在 TCP 前方 120 mm）要走 <b>${tT.toFixed(1)} mm</b>。
      试试把 φ 拨到 ±10°：手原地转一点点，TCP 却要平移约 120·sin φ 毫米——这就是为什么修正必须先在 H 里算，再用固定变换 X 换到 TCP。`;
  }
  draw();
}

/* =====================================================================
 * 第 3 章：触觉读数 —— 压深、掩码、法向、曲率、1 N 力窗
 * surface.py · native()：深度取窗内中位数；掩码 d > 0.04 mm（USB 0.01）；
 * 法向 n ∝ (∂d/∂x, ∂d/∂y, 1)；曲率 = ∂n_x/∂x + ∂n_y/∂y；力窗 |F−1| ≤ 0.15 N
 * ===================================================================== */
function demoTactile() {
  const P = panel('d-tactile'); if (!P) return;
  const NX = 64, NY = 48, PITCH = 0.25; // 16 mm × 12 mm 指面（真实为 96×128 像素）
  const cv = mkCanvas(P.body, 780, 250);
  const s = { shape: 'bottle', r: 3, h: 2, delta: 0.3 };
  seg(P.top, [['bottle', '药瓶（可调 r, h）'], ['flat', '平面'], ['ball', '标定球 Ø12']], s.shape, v => { s.shape = v; draw(); });
  slider(P.top, 'r (mm)', -8, 8, 0.25, s.r, v => { s.r = v; draw(); }, f2);
  slider(P.top, 'h (mm)', -20, 30, 0.5, s.h, v => { s.h = v; draw(); }, f1);
  const sd = slider(P.top, '压入量 δ (mm)', 0.02, 1.2, 0.01, s.delta, v => { s.delta = v; draw(); }, f2);
  btn(P.top, '力控到 1.00 N', () => { let lo = 0.005, hi = 2; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (compute(m).F < 1) lo = m; else hi = m; } sd.set(+((lo + hi) / 2).toFixed(3)); }, 'primary');
  function surf(x, y) { // 物体表面朝向指面的高度 s(x,y)，指面坐标 mm
    if (s.shape === 'flat') return 0;
    if (s.shape === 'ball') { const q = 36 - sq(x - s.r) - sq(y); return q > 0 ? Math.sqrt(q) - 6 : -99; }
    const R = bottleR(s.h + y), xx = x + s.r; return Math.abs(xx) < R ? Math.sqrt(R * R - xx * xx) - 16 : -99;
  }
  function compute(delta) {
    const S = new Float64Array(NX * NY); let zmax = -1e9;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const v = surf((i - NX / 2 + 0.5) * PITCH, (NY / 2 - j - 0.5) * PITCH); S[j * NX + i] = v; if (v > zmax) zmax = v; }
    const d = new Float64Array(NX * NY); let V = 0; for (let k = 0; k < d.length; k++) { d[k] = Math.max(0, S[k] - (zmax - delta)); V += d[k] * PITCH * PITCH; }
    return { d, F: 0.08 * V }; // 示意刚度：0.08 N / mm³
  }
  function blur(a) { const o = new Float64Array(a.length), w = [0.25, 0.5, 0.25]; const t = new Float64Array(a.length); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { let v = 0; for (let k = -1; k <= 1; k++) v += w[k + 1] * a[j * NX + clamp(i + k, 0, NX - 1)]; t[j * NX + i] = v; } for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { let v = 0; for (let k = -1; k <= 1; k++) v += w[k + 1] * t[clamp(j + k, 0, NY - 1) * NX + i]; o[j * NX + i] = v; } return o; }
  function draw() {
    const { d, F } = compute(s.delta), ds = blur(d), nx = new Float64Array(d.length), ny = new Float64Array(d.length), cu = new Float64Array(d.length);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const gx = (ds[j * NX + clamp(i + 1, 0, NX - 1)] - ds[j * NX + clamp(i - 1, 0, NX - 1)]) / (2 * PITCH), gy = (ds[clamp(j - 1, 0, NY - 1) * NX + i] - ds[clamp(j + 1, 0, NY - 1) * NX + i]) / (2 * PITCH), L = Math.hypot(gx, gy, 1); nx[j * NX + i] = gx / L; ny[j * NX + i] = gy / L; }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) cu[j * NX + i] = (nx[j * NX + clamp(i + 1, 0, NX - 1)] - nx[j * NX + clamp(i - 1, 0, NX - 1)]) / (2 * PITCH) + (ny[clamp(j - 1, 0, NY - 1) * NX + i] - ny[clamp(j + 1, 0, NY - 1) * NX + i]) / (2 * PITCH);
    const cub = blur(cu); let dmax = 0, area = 0; d.forEach(v => { dmax = Math.max(dmax, v); if (v > 0.04) area++; });
    const g = cv.g; cv.clear(); const W = 192, H = 144, y0 = 26;
    text(g, '① 压深 d（掩码轮廓 d>0.04）', 10, 16, COL.ink, 'left', 'bold 12px sans-serif');
    heat(g, 10, y0, W, H, NX, NY, (i, j) => viridis(d[j * NX + i] / Math.max(dmax, 1e-6)));
    g.save(); g.fillStyle = '#fff'; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const m = d[j * NX + i] > 0.04, mr = i < NX - 1 && d[j * NX + i + 1] > 0.04, md = j < NY - 1 && d[(j + 1) * NX + i] > 0.04; if (m !== mr && i < NX - 1) g.fillRect(10 + (i + 1) * 3 - 0.5, y0 + j * 3, 1, 3); if (m !== md && j < NY - 1) g.fillRect(10 + i * 3, y0 + (j + 1) * 3 - 0.5, 3, 1); } g.restore();
    text(g, '② 法向 n 的切向分量（×90 放大）', 212, 16, COL.ink, 'left', 'bold 12px sans-serif');
    g.fillStyle = '#f8fafc'; g.fillRect(212, y0, W, H);
    for (let j = 2; j < NY; j += 4) for (let i = 2; i < NX; i += 4) { if (d[j * NX + i] <= 0.04) continue; const k = j * NX + i, cx = 212 + i * 3 + 1.5, cy = y0 + j * 3 + 1.5; dot(g, cx, cy, 1, '#7c3aed'); arrow(g, cx, cy, cx + nx[k] * 90, cy - ny[k] * 90, '#7c3aed', 1.2); }
    text(g, '③ 曲率 ∇·n（红凸 蓝凹）', 414, 16, COL.ink, 'left', 'bold 12px sans-serif');
    let cm = 1e-6; cub.forEach((v, k) => { if (d[k] > 0.04) cm = Math.max(cm, Math.abs(v)); });
    heat(g, 414, y0, W, H, NX, NY, (i, j) => d[j * NX + i] > 0.04 ? diverge(-cub[j * NX + i] / cm) : [245, 245, 245]);
    text(g, '④ 描述子（4×4 池化+单位化）', 616, 16, COL.ink, 'left', 'bold 12px sans-serif');
    const pn = [], PX = NX / 4, PY = NY / 4; let nrm = 0; for (let j = 0; j < PY; j++) for (let i = 0; i < PX; i++) { let v = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) v += d[(j * 4 + b) * NX + i * 4 + a]; pn.push(v / 16); nrm += sq(v / 16); }
    nrm = Math.sqrt(nrm) || 1; const pm = Math.max(...pn) || 1; heat(g, 616, y0, 156, 117, PX, PY, (i, j) => viridis(pn[j * PX + i] / pm));
    text(g, `‖·‖ 归一后与力大小无关`, 616, y0 + 135, '#64748b', 'left', '11px sans-serif');
    const ok = Math.abs(F - 1) <= 0.15;
    text(g, `F = ${F.toFixed(2)} N  ${ok ? '✓ 在 1.00±0.15 N 力窗内，可以取窗' : '✗ 不在力窗内，不取窗'}`, 10, 196, ok ? COL.truth : COL.red, 'left', 'bold 13px sans-serif');
    text(g, `最大压深 ${dmax.toFixed(3)} mm · 接触面积 ${(area * PITCH * PITCH).toFixed(1)} mm²`, 10, 216, '#475569');
    P.out.innerHTML = `观察：在瓶身（h&lt;8）改变 h，压深图几乎不变——<b>光滑区触觉只知道横向 r</b>；拖到瓶肩 / 瓶盖台阶（h≈8–24），图像随 h 剧烈变化。改变 r 时接触条带左右平移，所以触觉对 r 很敏感。`;
  }
  draw();
}
