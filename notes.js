'use strict';
/* =====================================================================
 * 笔记 / 提问
 * - 选中正文文字 → 浮出"提问 / 备注"按钮，引用这段文字记一条笔记，并在正文里高亮
 * - 每章末尾有"我的疑问与备注"区，可直接写
 * - 右下角"📝 笔记"打开总览：搜索、按章筛选、导出 Markdown / JSON、导入 JSON
 * - 笔记保存在本浏览器的 localStorage；换浏览器或清缓存前请先导出
 * - 每条笔记可"发到 GitHub"：打开预填好的 issue 页面（需在浏览器里登录 GitHub 后手动提交）
 * 笔记内容里的 $...$ 会用 KaTeX 渲染成公式
 * ===================================================================== */
(function () {
  const KEY = 'tactile-map-notes-v1';
  const REPO = 'https://github.com/wangfb13/tactile-map';
  const TYPES = { q: ['❓', '疑问'], n: ['📌', '备注'], ok: ['✅', '已懂'] };
  let notes = [];
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const fmtTime = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

  function load() { try { notes = JSON.parse(localStorage.getItem(KEY) || '[]'); if (!Array.isArray(notes)) notes = []; } catch (e) { notes = []; } }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(notes)); }
    catch (e) { toast('保存失败：浏览器存储不可用或已满。请先"导出"备份。'); }
    refreshAll();
  }
  function sections() { return [...document.querySelectorAll('main > section[id]')]; }
  function secTitle(id) {
    const h = document.querySelector('#' + id + ' h2'); if (!h) return id;
    return h.cloneNode(true).childNodes[0].textContent.replace(/\s+/g, ' ').trim();
  }
  function rich(text) { // 转义 + $公式$ + 换行
    let h = esc(text);
    if (window.katex) h = h.replace(/\$([^$\n]+)\$/g, (m, tex) => { try { return katex.renderToString(tex.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), { throwOnError: false, strict: 'ignore' }); } catch (e) { return m; } });
    return h.replace(/\n/g, '<br>');
  }
  function toast(msg) {
    let t = $('#nt-toast'); if (!t) { t = document.createElement('div'); t.id = 'nt-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ---------------- 样式 ---------------- */
  const css = `
  .nt-box { margin-top:22px; border:1px solid #fde68a; background:#fffdf5; border-radius:10px; padding:12px 16px; }
  .nt-box > .hd { display:flex; align-items:center; gap:8px; font-weight:600; color:#92400e; font-size:14.5px; }
  .nt-box > .hd .cnt { font-weight:400; color:#b45309; font-size:12.5px; }
  .nt-list { margin:8px 0 4px; display:flex; flex-direction:column; gap:8px; }
  .nt-item { background:#fff; border:1px solid #fcecc0; border-radius:8px; padding:8px 12px; font-size:14px; position:relative; }
  .nt-item.done { opacity:.6; }
  .nt-item.flash { animation:ntflash 1.4s ease-out; }
  @keyframes ntflash { from { box-shadow:0 0 0 4px #fbbf24; } to { box-shadow:0 0 0 0 transparent; } }
  .nt-item .q { border-left:3px solid #fbbf24; padding:2px 8px; margin:2px 0 6px; color:#78716c; font-size:13px; background:#fffbeb; cursor:pointer; border-radius:0 4px 4px 0; }
  .nt-item .tx { white-space:normal; word-break:break-word; }
  .nt-item .meta { display:flex; flex-wrap:wrap; gap:4px 10px; align-items:center; margin-top:6px; font-size:12px; color:#a8a29e; }
  .nt-item .meta button { font-size:12px; padding:1px 7px; border-color:#e7e5e4; color:#57534e; }
  .nt-item .meta .tag { font-size:12px; border-radius:999px; padding:0 8px; background:#fef3c7; color:#92400e; }
  .nt-item .meta .tag.ok { background:#dcfce7; color:#166534; } .nt-item .meta .tag.n { background:#e0f2fe; color:#075985; }
  .nt-form { display:flex; flex-direction:column; gap:6px; margin-top:8px; }
  .nt-form .quote { font-size:13px; color:#78716c; background:#fffbeb; border-left:3px solid #fbbf24; padding:2px 8px; border-radius:0 4px 4px 0; display:flex; gap:8px; align-items:flex-start; }
  .nt-form .quote button { margin-left:auto; font-size:11px; padding:0 6px; }
  .nt-form textarea { width:100%; min-height:62px; resize:vertical; font:14px/1.6 inherit; font-family:inherit; border:1px solid #e7d8a8; border-radius:6px; padding:6px 8px; background:#fff; }
  .nt-form textarea:focus { outline:2px solid #fcd34d; border-color:#fbbf24; }
  .nt-form .row2 { display:flex; gap:8px; align-items:center; flex-wrap:wrap; font-size:13px; }
  .nt-form .row2 .sp { margin-left:auto; color:#a8a29e; font-size:12px; }
  .nt-form .tp { display:flex; border:1px solid #e7d8a8; border-radius:6px; overflow:hidden; }
  .nt-form .tp button { border:0; border-radius:0; padding:2px 9px; background:#fff; }
  .nt-form .tp button.on { background:#f59e0b; color:#fff; }
  mark.nq { background:#fef08a; padding:0 1px; border-radius:2px; cursor:pointer; box-shadow:0 1px 0 #f59e0b; }
  mark.nq.done { background:#dcfce7; box-shadow:0 1px 0 #22c55e; }
  #nt-pop { position:absolute; z-index:60; display:none; background:#1f2937; color:#fff; border-radius:8px; padding:3px; box-shadow:0 6px 20px rgba(0,0,0,.25); }
  #nt-pop button { background:transparent; color:#fff; border:0; font-size:13px; padding:4px 10px; border-radius:6px; }
  #nt-pop button:hover { background:#374151; }
  #nt-fab { position:fixed; right:22px; bottom:22px; z-index:55; background:#f59e0b; color:#fff; border:0; border-radius:999px; padding:9px 16px; font-size:14px; box-shadow:0 6px 18px rgba(245,158,11,.4); cursor:pointer; }
  #nt-fab:hover { background:#d97706; }
  #nt-fab .b { background:#fff; color:#b45309; border-radius:999px; padding:0 7px; margin-left:6px; font-size:12px; }
  #nt-drawer { position:fixed; top:0; right:0; bottom:0; width:min(440px, 96vw); background:#fff; z-index:70; box-shadow:-8px 0 30px rgba(0,0,0,.15); transform:translateX(105%); transition:transform .2s; display:flex; flex-direction:column; }
  #nt-drawer.open { transform:none; }
  #nt-drawer .top { padding:14px 16px 10px; border-bottom:1px solid #f1f5f9; }
  #nt-drawer .top h3 { margin:0 0 8px; font-size:16px; display:flex; align-items:center; gap:8px; }
  #nt-drawer .top h3 button { margin-left:auto; }
  #nt-drawer .flt { display:flex; gap:6px; flex-wrap:wrap; align-items:center; font-size:13px; }
  #nt-drawer .flt input[type=search] { flex:1 1 160px; padding:4px 8px; border:1px solid #cbd5e1; border-radius:6px; font:inherit; }
  #nt-drawer .flt select { padding:3px 4px; border:1px solid #cbd5e1; border-radius:6px; font:inherit; font-size:12.5px; }
  #nt-drawer .acts { display:flex; gap:6px; flex-wrap:wrap; margin-top:8px; }
  #nt-drawer .acts button { font-size:12.5px; }
  #nt-drawer .body { flex:1; overflow:auto; padding:10px 16px 30px; }
  #nt-drawer .grp { font-size:12.5px; color:#64748b; margin:12px 0 6px; font-weight:600; cursor:pointer; }
  #nt-drawer .empty { color:#94a3b8; font-size:13.5px; padding:20px 4px; line-height:1.8; }
  #nt-drawer .tip { font-size:12px; color:#94a3b8; padding:8px 16px; border-top:1px solid #f1f5f9; }
  #toc a .nb { margin-left:4px; background:#fef3c7; color:#b45309; border-radius:999px; padding:0 6px; font-size:11px; }
  #nt-toast { position:fixed; left:50%; bottom:80px; transform:translateX(-50%); background:#1f2937; color:#fff; padding:7px 14px; border-radius:8px; font-size:13px; opacity:0; transition:opacity .2s; pointer-events:none; z-index:90; }
  #nt-toast.show { opacity:.95; }
  @media print { .nt-box .nt-form, #nt-fab, #nt-drawer, #nt-pop { display:none !important; } }
  `;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));

  /* ---------------- 单条笔记的 HTML ---------------- */
  function itemHTML(n, withSec) {
    const [ic, lab] = TYPES[n.type] || TYPES.q;
    return `<div class="nt-item ${n.type === 'ok' ? 'done' : ''}" data-id="${n.id}">
      ${withSec ? `<div class="meta" style="margin:0 0 4px">${esc(secTitle(n.sec))}</div>` : ''}
      ${n.quote ? `<div class="q" data-act="goto" title="跳到原文">“${esc(n.quote.length > 160 ? n.quote.slice(0, 160) + '…' : n.quote)}”</div>` : ''}
      <div class="tx">${rich(n.text)}</div>
      <div class="meta">
        <span class="tag ${n.type}">${ic} ${lab}</span>
        <span>${fmtTime(n.updated || n.created)}</span>
        ${n.type === 'q' ? '<button data-act="solve" title="标记为已懂">标记已懂</button>' : ''}
        ${n.type === 'ok' ? '<button data-act="reopen">重新打开</button>' : ''}
        <button data-act="edit">编辑</button>
        <button data-act="issue" title="在 GitHub 上打开预填好的 issue，登录后点提交">发到 GitHub</button>
        <button data-act="del">删除</button>
      </div></div>`;
  }

  /* ---------------- 每章末尾的笔记区 ---------------- */
  function formHTML(sec, n) {
    const t = n ? n.type : 'q';
    return `<div class="nt-form" data-sec="${sec}" ${n ? `data-edit="${n.id}"` : ''}>
      ${n && n.quote ? `<div class="quote"><span>“${esc(n.quote)}”</span></div>` : '<div class="quote" hidden></div>'}
      <textarea placeholder="写下疑问或备注……（Ctrl/⌘+Enter 保存；公式可写成 $\\sigma^2$）">${n ? esc(n.text) : ''}</textarea>
      <div class="row2">
        <div class="tp">${Object.entries(TYPES).map(([k, [ic, lab]]) => `<button type="button" data-t="${k}" class="${k === t ? 'on' : ''}">${ic} ${lab}</button>`).join('')}</div>
        <button type="button" class="primary" data-act="save">${n ? '保存修改' : '添加'}</button>
        ${n ? '<button type="button" data-act="cancel">取消</button>' : ''}
        <span class="sp">保存在本浏览器</span>
      </div></div>`;
  }
  function renderBox(sec) {
    const s = document.getElementById(sec); if (!s) return;
    let box = s.querySelector(':scope > .nt-box');
    if (!box) { box = document.createElement('div'); box.className = 'nt-box'; s.appendChild(box); }
    const mine = notes.filter(n => n.sec === sec).sort((a, b) => a.created - b.created);
    const open = mine.filter(n => n.type === 'q').length;
    const pendingQuote = box._quote; // 正在写的引用（选区创建时）
    const draft = box.querySelector('.nt-form:not([data-edit]) textarea');
    const draftText = draft ? draft.value : '';
    box.innerHTML = `<div class="hd">📝 我的疑问与备注 <span class="cnt">${mine.length ? `${mine.length} 条${open ? `，${open} 个疑问未解决` : ''}` : ''}</span></div>
      <div class="nt-list">${mine.map(n => itemHTML(n)).join('')}</div>${formHTML(sec)}`;
    const ta = box.querySelector('.nt-form:not([data-edit]) textarea'); ta.value = draftText;
    if (pendingQuote) setQuote(box, pendingQuote);
  }
  function setQuote(box, q) {
    box._quote = q || null;
    const el = box.querySelector('.nt-form:not([data-edit]) .quote');
    if (!q) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false; el.innerHTML = `<span>“${esc(q.length > 200 ? q.slice(0, 200) + '…' : q)}”</span><button type="button" data-act="unquote" title="不引用">×</button>`;
  }

  /* ---------------- 正文高亮 ---------------- */
  function skip(node) { return node.parentElement && node.parentElement.closest('.demo, .nt-box, .katex, pre, script, style, mark.nq, h2, nav'); }
  function clearMarks() { document.querySelectorAll('mark.nq').forEach(m => { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); }); }
  function highlight() {
    clearMarks();
    notes.forEach(n => {
      if (!n.quote) return;
      const s = document.getElementById(n.sec); if (!s) return;
      const q = n.quote.trim(); if (q.length < 2) return;
      // 在单个文本节点内找完整引用；跨节点时退而求其次，取引用的前 24 个字符
      const tries = [q, q.slice(0, 24)].filter((v, i, a) => v.length >= 2 && a.indexOf(v) === i);
      for (const t of tries) {
        const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT, { acceptNode: x => (skip(x) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
        let node, done = false;
        while ((node = w.nextNode())) {
          const i = node.data.indexOf(t); if (i < 0) continue;
          const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + t.length);
          const m = document.createElement('mark'); m.className = 'nq' + (n.type === 'ok' ? ' done' : ''); m.dataset.id = n.id; m.title = (TYPES[n.type] || TYPES.q)[1] + '：' + n.text.slice(0, 80);
          r.surroundContents(m); done = true; break;
        }
        if (done) break;
      }
    });
  }

  /* ---------------- 目录角标、悬浮按钮、抽屉 ---------------- */
  function refreshToc() {
    document.querySelectorAll('#toc a').forEach(a => {
      const id = a.getAttribute('href').slice(1); let b = a.querySelector('.nb');
      const c = notes.filter(n => n.sec === id).length;
      if (!c) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement('span'); b.className = 'nb'; a.insertBefore(b, a.querySelector('.lv')); }
      b.textContent = c; b.title = c + ' 条笔记';
    });
  }
  function fab() {
    let f = $('#nt-fab'); if (!f) { f = document.createElement('button'); f.id = 'nt-fab'; f.onclick = () => openDrawer(true); document.body.appendChild(f); }
    const open = notes.filter(n => n.type === 'q').length;
    f.innerHTML = `📝 笔记${notes.length ? `<span class="b">${open ? open + ' 问' : notes.length}</span>` : ''}`;
    f.title = `共 ${notes.length} 条笔记，${open} 个疑问未解决`;
  }
  function drawer() {
    let d = $('#nt-drawer'); if (d) return d;
    d = document.createElement('div'); d.id = 'nt-drawer';
    d.innerHTML = `<div class="top"><h3>📝 全部笔记 <button data-act="close">关闭</button></h3>
      <div class="flt"><input type="search" placeholder="搜索笔记内容或引用"><select data-f="type"><option value="">全部类型</option><option value="q">❓ 疑问</option><option value="n">📌 备注</option><option value="ok">✅ 已懂</option></select></div>
      <div class="acts"><button data-act="md">导出 Markdown</button><button data-act="json">导出 JSON（备份）</button><button data-act="import">导入 JSON</button><button data-act="clear">清空全部</button><input type="file" accept=".json,application/json" hidden></div></div>
      <div class="body"></div>
      <div class="tip">笔记保存在当前浏览器里。换电脑、换浏览器或清除网站数据前，请先导出 JSON 备份；把 JSON 发给别人，对方导入后就能看到你的疑问。</div>`;
    document.body.appendChild(d);
    d.querySelector('input[type=search]').addEventListener('input', renderDrawer);
    d.querySelector('select').addEventListener('change', renderDrawer);
    d.querySelector('input[type=file]').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); });
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) { const g = e.target.closest('.grp'); if (g) { openDrawer(false); jump(g.dataset.sec); } return; }
      const act = b.dataset.act;
      if (act === 'close') return openDrawer(false);
      if (act === 'md') return download('tactile-map-笔记.md', toMarkdown(), 'text/markdown');
      if (act === 'json') return download('tactile-map-笔记.json', JSON.stringify({ app: 'tactile-map-notes', version: 1, exported: new Date().toISOString(), notes }, null, 2), 'application/json');
      if (act === 'import') return d.querySelector('input[type=file]').click();
      if (act === 'clear') { if (notes.length && confirm(`确定删除全部 ${notes.length} 条笔记吗？建议先导出 JSON 备份。`)) { notes = []; save(); } return; }
      itemAction(b, act, true);
    });
    return d;
  }
  function renderDrawer() {
    const d = $('#nt-drawer'); if (!d || !d.classList.contains('open')) return;
    const kw = d.querySelector('input[type=search]').value.trim().toLowerCase(), ty = d.querySelector('select').value;
    const list = notes.filter(n => (!ty || n.type === ty) && (!kw || (n.text + ' ' + (n.quote || '')).toLowerCase().includes(kw)));
    const body = d.querySelector('.body');
    if (!notes.length) { body.innerHTML = `<div class="empty">还没有笔记。<br>① 在正文里<b>选中一段文字</b>，点浮出的"❓ 提问"或"📌 备注"；<br>② 或者在每章末尾的"我的疑问与备注"里直接写。</div>`; return; }
    if (!list.length) { body.innerHTML = '<div class="empty">没有匹配的笔记。</div>'; return; }
    body.innerHTML = sections().map(s => { const m = list.filter(n => n.sec === s.id).sort((a, b) => a.created - b.created); return m.length ? `<div class="grp" data-sec="${s.id}" title="跳到这一章">${esc(secTitle(s.id))} · ${m.length}</div>` + m.map(n => itemHTML(n)).join('') : ''; }).join('');
  }
  function openDrawer(v) { const d = drawer(); d.classList.toggle('open', v); if (v) renderDrawer(); }
  function refreshAll() { sections().forEach(s => renderBox(s.id)); highlight(); refreshToc(); fab(); renderDrawer(); }

  /* ---------------- 导出 / 导入 ---------------- */
  function download(name, content, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast('已导出 ' + name);
  }
  function toMarkdown() {
    let md = `# 触觉地图原理讲解 · 我的笔记\n\n导出时间：${fmtTime(Date.now())}　共 ${notes.length} 条，未解决疑问 ${notes.filter(n => n.type === 'q').length} 个\n`;
    sections().forEach(s => {
      const m = notes.filter(n => n.sec === s.id).sort((a, b) => a.created - b.created); if (!m.length) return;
      md += `\n## ${secTitle(s.id)}\n`;
      m.forEach(n => { md += `\n- ${TYPES[n.type][0]} **${TYPES[n.type][1]}**（${fmtTime(n.updated || n.created)}）\n`; if (n.quote) md += `  > ${n.quote.replace(/\n/g, ' ')}\n`; md += '  ' + n.text.replace(/\n/g, '\n  ') + '\n'; });
    });
    return md;
  }
  function importFile(f) {
    f.text().then(t => {
      let data; try { data = JSON.parse(t); } catch (e) { return toast('导入失败：不是有效的 JSON 文件'); }
      const arr = Array.isArray(data) ? data : data.notes;
      if (!Array.isArray(arr)) return toast('导入失败：文件里没有笔记');
      const have = new Set(notes.map(n => n.id)); let add = 0, same = 0;
      arr.forEach(n => {
        if (!n || typeof n.text !== 'string' || typeof n.sec !== 'string') return;
        const clean = { id: String(n.id || uid()), sec: n.sec, quote: n.quote ? String(n.quote) : '', text: n.text, type: TYPES[n.type] ? n.type : 'q', created: +n.created || Date.now(), updated: +n.updated || +n.created || Date.now() };
        if (have.has(clean.id)) { same++; return; } notes.push(clean); add++;
      });
      save(); toast(`导入 ${add} 条${same ? `，跳过已存在的 ${same} 条` : ''}`);
    });
  }
  function issueURL(n) {
    const title = `[${TYPES[n.type][1]}] ${secTitle(n.sec)}：${n.text.replace(/\s+/g, ' ').slice(0, 50)}`;
    const page = location.protocol.startsWith('http') ? location.href.split('#')[0] + '#' + n.sec : '（本地打开）';
    const body = `**章节**：${secTitle(n.sec)}\n**页面**：${page}\n\n${n.quote ? `> ${n.quote.replace(/\n/g, '\n> ')}\n\n` : ''}${n.text}\n`;
    return `${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  }

  /* ---------------- 交互 ---------------- */
  function jump(sec, id) {
    const target = id ? document.querySelector(`#${sec} .nt-item[data-id="${id}"]`) : document.getElementById(sec);
    if (!target) return; target.scrollIntoView({ behavior: 'smooth', block: id ? 'center' : 'start' });
    if (id) { target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash'); }
  }
  function itemAction(b, act, fromDrawer) {
    const it = b.closest('.nt-item'); if (!it) return; const n = notes.find(x => x.id === it.dataset.id); if (!n) return;
    if (act === 'del') { if (confirm('删除这条笔记？')) { notes = notes.filter(x => x !== n); save(); } return; }
    if (act === 'solve' || act === 'reopen') { n.type = act === 'solve' ? 'ok' : 'q'; n.updated = Date.now(); save(); return; }
    if (act === 'issue') { window.open(issueURL(n), '_blank', 'noopener'); return; }
    if (act === 'goto') {
      if (fromDrawer) openDrawer(false);
      const m = document.querySelector(`mark.nq[data-id="${n.id}"]`);
      if (m) { m.scrollIntoView({ behavior: 'smooth', block: 'center' }); m.animate([{ background: '#f59e0b' }, { background: '#fef08a' }], { duration: 1200 }); }
      else { jump(n.sec, n.id); toast('原文已改动，找不到这段引用'); }
      return;
    }
    if (act === 'edit') {
      if (fromDrawer) { openDrawer(false); jump(n.sec, n.id); setTimeout(() => { const x = document.querySelector(`#${n.sec} .nt-item[data-id="${n.id}"] [data-act=edit]`); if (x) x.click(); }, 400); return; }
      it.innerHTML = formHTML(n.sec, n); const ta = it.querySelector('textarea'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }
  function submitForm(form) {
    const ta = form.querySelector('textarea'), text = ta.value.trim();
    if (!text) { ta.focus(); return toast('先写点内容'); }
    const type = form.querySelector('.tp .on').dataset.t, sec = form.dataset.sec, box = form.closest('.nt-box');
    if (form.dataset.edit) { const n = notes.find(x => x.id === form.dataset.edit); if (n) { n.text = text; n.type = type; n.updated = Date.now(); } }
    else { notes.push({ id: uid(), sec, quote: box._quote || '', text, type, created: Date.now(), updated: Date.now() }); box._quote = null; ta.value = ''; }
    save(); toast('已保存');
  }
  document.addEventListener('click', e => {
    const box = e.target.closest('.nt-box'); if (!box) return;
    const t = e.target.closest('.tp button'); if (t) { t.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); return; }
    const b = e.target.closest('[data-act]'); if (!b) return; const act = b.dataset.act;
    if (act === 'save') return submitForm(b.closest('.nt-form'));
    if (act === 'cancel') return renderBox(b.closest('.nt-form').dataset.sec);
    if (act === 'unquote') return setQuote(box, null);
    itemAction(b, act, false);
  });
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && e.target.matches('.nt-form textarea')) { e.preventDefault(); submitForm(e.target.closest('.nt-form')); }
    if (e.key === 'Escape') { openDrawer(false); hidePop(); }
  });
  document.addEventListener('click', e => { const m = e.target.closest('mark.nq'); if (m) { const n = notes.find(x => x.id === m.dataset.id); if (n) jump(n.sec, n.id); } });

  /* ---------------- 选中文字 → 浮出按钮 ---------------- */
  const pop = document.createElement('div'); pop.id = 'nt-pop';
  pop.innerHTML = '<button data-t="q">❓ 提问</button><button data-t="n">📌 备注</button>';
  document.body.appendChild(pop);
  let selInfo = null;
  function hidePop() { pop.style.display = 'none'; selInfo = null; }
  function checkSelection() {
    const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) return hidePop();
    const r = sel.getRangeAt(0), anc = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
    const sec = anc && anc.closest('main > section[id]');
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (!sec || !text || text.length > 500 || anc.closest('.nt-box, .demo, input, textarea, select')) return hidePop();
    const rect = r.getBoundingClientRect();
    selInfo = { sec: sec.id, text };
    pop.style.display = 'flex';
    const top = window.scrollY + rect.top - pop.offsetHeight - 8, left = window.scrollX + rect.left + rect.width / 2 - pop.offsetWidth / 2;
    pop.style.top = Math.max(window.scrollY + 4, top) + 'px'; pop.style.left = Math.max(8, Math.min(left, document.documentElement.clientWidth - pop.offsetWidth - 8)) + 'px';
  }
  document.addEventListener('mouseup', e => { if (!pop.contains(e.target)) setTimeout(checkSelection, 0); });
  document.addEventListener('keyup', e => { if (e.shiftKey) checkSelection(); });
  document.addEventListener('mousedown', e => { if (!pop.contains(e.target)) hidePop(); });
  pop.addEventListener('mousedown', e => e.preventDefault());
  pop.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !selInfo) return;
    const { sec, text } = selInfo; hidePop(); getSelection().removeAllRanges();
    const box = document.querySelector(`#${sec} > .nt-box`); setQuote(box, text);
    box.querySelectorAll('.nt-form:not([data-edit]) .tp button').forEach(x => x.classList.toggle('on', x.dataset.t === b.dataset.t));
    const ta = box.querySelector('.nt-form:not([data-edit]) textarea');
    ta.placeholder = b.dataset.t === 'q' ? '关于这段话，你的疑问是……（Ctrl/⌘+Enter 保存）' : '关于这段话的备注……（Ctrl/⌘+Enter 保存）';
    box.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => ta.focus({ preventScroll: true }), 350);
  });

  /* ---------------- 启动 ---------------- */
  function init() {
    load(); refreshAll();
    window.addEventListener('storage', e => { if (e.key === KEY) { load(); refreshAll(); } }); // 多个标签页同步
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 0)); else setTimeout(init, 0);
})();
