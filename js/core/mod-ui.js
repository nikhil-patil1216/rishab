/* NIRAX EWMS — ui module */
function cmdGo(e) {
  if (e.key !== 'Enter' || !D || !D.me) return;
  const q = e.target.value.trim().toLowerCase(), t = Object.keys(ICON).filter(can).find(x => x.toLowerCase() === q) || Object.keys(ICON).filter(can).find(x => x.toLowerCase().includes(q));
  if (t) { e.target.value = ''; show(t); } else toast('No such module found', 1);
}

function tfilter(i) {
  const box = i.closest('.alv'), q = box.querySelector('.tq').value.toUpperCase(), col = +box.querySelector('.tcol').value, rows = box.querySelectorAll('tbody tr'); let n = 0;
  rows.forEach(r => { const ok = !q || (col < 0 ? r.textContent : (r.cells[col + 1] || r).textContent).toUpperCase().includes(q); r.style.display = ok ? '' : 'none'; if (ok) n++; });
  box.querySelector('.cnt').textContent = n + ' / ' + rows.length + ' rows';
}

function tsort(th) {
  const tb = th.closest('table'), body = tb.tBodies[0], idx = th.cellIndex, dir = th.classList.contains('asc') ? -1 : 1;
  tb.querySelectorAll('th').forEach(h => h.classList.remove('asc', 'desc')); th.classList.add(dir > 0 ? 'asc' : 'desc');
  const v = r => r.cells[idx].textContent.trim(), num = x => x !== '' && !isNaN(x.replace(/,/g, ''));
  [...body.rows].sort((p, q) => { const a = v(p), b = v(q); return (num(a) && num(b) ? a.replace(/,/g,'') - b.replace(/,/g,'') : a.localeCompare(b, undefined, { numeric: true })) * dir; })
    .forEach((r, i) => { body.appendChild(r); r.cells[0].textContent = i + 1; });
}

function navHtml() {
  const c = {
    'Putaway': D.stock.filter(s => !s.rack).length,
    'Assign': window.plLists ? plLists().length : 0,
    'Picking': D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id).length,
    'Packing': D.picks.filter(p => p.packed < p.picked).length,
    'Approvals': D.dels.filter(d => d.status === 'pending').length
  };
  return NAV.map(([g, items]) => {
    const it = items.filter(can);
    return it.length ? (g ? `<div class="ngrp">${g}</div>` : '') + it.map(x =>
      `<button class="${x === tab ? 'on' : ''}" title="${x}" onclick="show('${x}');sbClose()">${ico(x)}<span class="nl">${x}</span>${c[x] ? `<span class="nb">${c[x]}</span>` : ''}</button>`).join('') : '';
  }).join('');
}

function sbToggle() {
  if (window.innerWidth <= 900) document.body.classList.toggle('sb-open');
  else { const m = document.body.classList.toggle('sb-min'); try { localStorage.setItem('ewms_sbmin', m ? '1' : '0'); } catch (e) {} }
}

function sbClose() { document.body.classList.remove('sb-open'); }

function show(t) {
  tab = can(t) ? t : 'Home';
  document.body.classList.remove('nologin');
  $('nav').innerHTML = navHtml();
  $('who').innerHTML = `<span class="uchip">${ico('user', 14)} ${esc(D.me.uid)} <b>${esc(D.me.role)}</b></span>
    <button title="Dark / Light" onclick="toggleDark()">🌓</button>
    <button title="Change password" onclick="password()">${ico('key', 16)}</button>
    <button title="Logout" onclick="logout()">${ico('power', 16)}</button>`;
  $('cmdl').innerHTML = Object.keys(ICON).filter(can).map(x => `<option value="${x}">`).join(''); $('sb').textContent = D.me.uid + ' • ' + D.me.role;
  const m = PT || $('main'), pend = D.stock.filter(s => !s.rack);

  if (tab === 'Home') { screenHome(m, pend); }

  else if (tab === 'Inbound' || tab === 'Stock') {
    const stock = tab === 'Stock', mode = stock ? stMode : ibMode;
    const head = mode === 'so' ? '<th>SO no</th><th>Item no</th>' : '<th>Material description</th><th>Stock no</th>';
    let list = '';
    if (stock) {
      // rows with balance 0 are removed from this list automatically (data stays safe for history / pick reverse)
      const live = D.stock.filter(s => s.bal > 0);
      // dispatch qty = qty of this SO/item that is already picked (shown once, on the first stock row of that SO/item)
      const picked = {}, dq = new Map();
      D.picks.forEach(p => { if (p.picked > 0) { const k = p.so_no + '\u0001' + p.item_no; picked[k] = (picked[k] || 0) + p.picked; } });
      live.forEach(s => { const k = s.so_no + '\u0001' + s.item_no; if (s.so_no && picked[k]) { dq.set(s.id, picked[k]); delete picked[k]; } });
      // stock status: where is this stock right now?
      const stStatus = s => {
        if (!s.rack) return badge('In Putaway');
        const ps = s.so_no ? picksOf(s) : [];
        if (ps.some(p => p.picked < p.qty)) return badge(ps.some(p => p.picked < p.qty && p.picker) ? 'In Picking' : 'Picking — assign pending');
        if (ps.some(p => p.packed < p.picked)) return badge('Picked — packing pending');
        if (ps.length) return badge('Packed');
        if (s.so_no && (IX ? ixGet('soKey', D.so, soKey).has(soKey(s)) : D.so.some(o => o.so_no === s.so_no && o.item_no === s.item_no))) return badge('SO punched — order pending');
        return badge('In stock');
      };
      const rows = live.filter(s => match(s, stockQ));
      list = panel(`Stock (${rows.length})`, `
        <div class="btns" style="margin:0 0 8px"><button class="primary" onclick="stockExcel()">⬇ Download stock (Excel)</button></div>
        <input id="ssq" class="search" placeholder="🔍 Search — SO / item / material / stock no / rack / date" value="${esc(stockQ)}" oninput="setQ(this,'stock')">
        ${table(['Item', 'Received', 'Balance', 'Dispatch qty', 'Status', 'Rack', 'Date', 'Edit', 'Del'],
          rows.slice(0, stockAll ? rows.length : 500).map(s => [key(s), s.qty, s.bal, dq.get(s.id) || 0, stStatus(s), s.rack ? esc(s.rack) : badge('Putaway pending'), s.d,
            canDo('Stock:Edit') ? `<button class="sm" title="Edit stock" onclick="stockEdit(${s.id})">${ico('edit', 14)}</button>` : '', delBtn('stock', s.id)]))}
        ${!stockAll && rows.length > 500 ? `<p class="hint">Showing first 500 of ${rows.length} rows. Use the search box above to find any row. <button class="sm" onclick="stockAll = true; show(tab)">Show all</button></p>` : ''}`);
    }
    m.innerHTML = (stock && !canDo('Stock:Add') ? '' : panel(stock ? 'Add stock (with rack)' : 'Goods receipt (date is automatic)', `
      <div class="modes">
        <label class="mode"><input type="radio" name="mode" ${mode === 'so' ? 'checked' : ''} onchange="setMode('${stock ? 'st' : 'ib'}','so')">🧾 Inbound by SO / Item</label>
        <label class="mode"><input type="radio" name="mode" ${mode === 'mat' ? 'checked' : ''} onchange="setMode('${stock ? 'st' : 'ib'}','mat')">📦 Inbound by Material</label>
        ${!stock && can('Putaway') ? `<label class="mode"><input type="checkbox" ${directPw ? 'checked' : ''} onchange="setDirect(this.checked)">⚡ Direct Putaway (rack now)</label>` : ''}
      </div>
      <div class="scroll"><table id="sheet"><tr>${head}<th>Qty</th>${rackCol() ? '<th>Rack</th>' : ''}</tr></table></div>
      <div class="btns"><button onclick="addRow()">➕ Row</button><button class="primary" onclick="saveSheet()">💾 Save</button>
        <button title="Upload or take one or many photos — AI fills all boxes" onclick="aiAll()">🤖 AI upload (all fields)</button></div>
      <p class="hint">📤 Photo under a box reads only that box. 🤖 AI upload reads everything from one or many photos. Always check the filled values before Save.</p>
      ${stock ? `<div class="btns"><label class="btn">📂 Excel upload<input type="file" hidden accept=".xlsx,.xls,.csv" onchange="excel(this,'w_receive')"></label>
        <button onclick="fmtInbound()">⬇ Format</button></div>
        <p class="hint">Excel format — SO sheet: SO, Item, Qty, Rack (optional) | Material sheet: Material description, Stock no, Qty, Rack (optional).</p>` : ''}`))
      + list;
    if (!PT && $('sheet')) addRow();   // only on a real screen render — NOT on the background live repaint (that was adding extra rows)
  }

  else if (tab === 'Putaway') { screenPutaway(m, pend); }

  else if (tab === 'Sales Order') { screenSalesOrder(m, pend); }

  else if (tab === 'Assign') { screenAssign(m, pend); }

  else if (tab === 'Picking') { screenPicking(m, pend); }

  else if (tab === 'Packing') { screenPacking(m, pend); }


  else if (tab === 'Production') prodScreen(m);

  else if (tab === 'Approvals') { screenApprovals(m, pend); }

  else if (tab === 'Recycle Bin') { screenRecycleBin(m, pend); }

  else if (tab === 'Reports') { screenReports(m, pend); }

  else if (tab === 'Users') { screenUsers(m, pend); }
}

function setQ(el, which) {
  const v = el.value;
  if (which === 'stock') stockQ = v; else if (which === 'so') soQ = v; else pwQ = v;
  if (which !== 'so') {
    PT = document.createElement('div'); show(tab); const nw = PT; PT = null;
    const np = [...nw.children].find(c => c.querySelector('#' + el.id));
    if (np) swapList(el.closest('.panel'), np);
    return;
  }
  show(tab);
  const e = $(el.id);
  if (e) { e.focus(); try { e.setSelectionRange(v.length, v.length); } catch (err) {} }
}

function toast(msg, bad) {
  const w = $('toasts'); if (!w) return alert(msg);
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.textContent = msg;
  w.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateY(8px)'; }, 3200);
  setTimeout(() => t.remove(), 3600);
}

function toggleDark() {
  const on = document.body.classList.toggle('dark');
  try { localStorage.setItem('ewms_dark', on ? '1' : '0'); } catch (e) {}
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = on ? '#16212f' : '#2f5f9e';
}

function v11Extras() {
  const m = PT || $('main'); if (!m || !D || !D.me) return;
  const btn = (f, l) => `<button class="sm" onclick="${f}()">${l}</button>`;
  if (tab === 'Home') {
    const loc = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    const days = [...Array(7)].map((_, i) => new Date(loc - (6 - i) * 864e5).toISOString().slice(0, 10));
    const A = [['RECEIVED', '#2f6db5'], ['PICKED', '#d97706'], ['PACKED', '#188038']];
    const cnt = days.map(d => A.map(([a]) => D.log.filter(l => l.d === d && String(l.action).toUpperCase() === a).length));
    const mx = Math.max(1, ...cnt.flat());
    m.insertAdjacentHTML('beforeend', panel('📈 Last 7 days activity', `<div class="ch">${days.map((d, i) => `<div class="chd"><div class="chb">${cnt[i].map((v, j) => `<i title="${A[j][0]}: ${v}" style="height:${Math.max(2, v / mx * 100)}%;background:${A[j][1]}"></i>`).join('')}</div>${d.slice(5)}</div>`).join('')}</div>
      <div class="lg">${A.map(([a, c]) => `<span style="--c:${c}">${a}</span>`).join('')}</div>`));
  }
  if (tab === 'Stock') m.insertAdjacentHTML('afterbegin', `<div class="btns" style="margin:0 0 10px">${btn('printStock', '🏷 Print QR labels')}${D.me.role === 'superadmin' ? btn('printRacks', '🏷 Rack labels') : ''}</div>`);
  if (tab === 'Picking') m.insertAdjacentHTML('afterbegin', `<div class="btns" style="margin:0 0 10px">${btn('printPick', '🖨 Print pick list')}</div>`);
  if (tab === 'Putaway' && isBoss()) {
    const rows = D.stock.filter(s => s.rack && s.bal > 0 && s.bal === s.qty && !(s.so_no && D.picks.some(p => p.so_no === s.so_no && p.item_no === s.item_no && p.picked > 0)));
    m.insertAdjacentHTML('beforeend', panel(`Putaway reverse (${rows.length})`, table(['Item', 'Qty', 'Rack', 'Date', 'Reverse'],
      rows.map(s => [key(s), s.bal, esc(s.rack), s.d, `<button class="danger sm" onclick="putRev(${s.id})">⟲ Reverse</button>`])) + '<p class="hint">Only stock that is not picked yet can be reversed — it goes back to Putaway pending.</p>'));
  }
  if (tab === 'Reports') {
    const loc = new Date(Date.now() - new Date().getTimezoneOffset() * 60000), today = loc.toISOString().slice(0, 10), wk = new Date(loc - 6 * 864e5).toISOString().slice(0, 10);
    const U = {}; D.log.forEach(l => { if (!l.uid || !l.d || l.d < wk) return; const a = String(l.action).toUpperCase(), u = U[l.uid] = U[l.uid] || { pt: 0, p: 0, w: 0, k: 0 };
      if (a === 'PICKED') { u.p += +l.qty || 0; if (l.d === today) u.pt += +l.qty || 0; } else if (a === 'PUTAWAY') u.w += +l.qty || 0; else if (a === 'PACKED') u.k += +l.qty || 0; });
    m.insertAdjacentHTML('beforeend', panel('👥 Picker / user productivity (last 7 days)', table(['User', 'Picked today', 'Picked (7d)', 'Putaway (7d)', 'Packed (7d)'],
      Object.entries(U).sort((a, b) => b[1].p - a[1].p).map(([u, v]) => [esc(u), v.pt, v.p, v.w, v.k]))));
  }
}

function pendCounts() {
  return { 'Putaway': D.stock.filter(s => !s.rack).length, 'Assign': window.plLists ? plLists().length : 0,
    'Picking': D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id).length, 'Packing': D.picks.filter(p => p.packed < p.picked).length,
    'Approvals': D.dels.filter(d => d.status === 'pending').length };
}

function ddClose() { const d = $('dd'); if (d) d.remove(); }

function ddOpen(anchor, key, items) {
  const was = $('dd') && $('dd').dataset.k === key; ddClose(); if (was) return;
  const d = document.createElement('div'); d.id = 'dd'; d.dataset.k = key;
  items.forEach(([label, fn, n]) => { const b = document.createElement('button'); b.innerHTML = `<span>${label}</span>${n ? `<span class="nb">${n}</span>` : ''}`; b.onclick = () => { ddClose(); fn(); }; d.appendChild(b); });
  document.body.appendChild(d); const rc = anchor.getBoundingClientRect();
  d.style.left = Math.max(2, Math.min(rc.left, innerWidth - d.offsetWidth - 4)) + 'px'; d.style.top = rc.bottom + 'px';
}

function tabDD(el, i) { const c = pendCounts(), vis = TABS[i][1].filter(can); ddOpen(el, 'g' + i, vis.map(x => [ico(x, 16) + ' ' + x, () => show(x), c[x]])); }

function topMenu(el, n) {
  if (!D || !D.me) return;
  const M = {
    Document: [['Refresh', () => load()], ['Print', () => window.print()], ...(isBoss() ? [['Backup (Excel)', () => backup()]] : [])],
    Edit: [['Search', () => tabFind()]],
    Goto: Object.keys(ICON).filter(can).map(x => [x, () => show(x)]),
    Settings: [['Dark / Light mode', () => toggleDark()], ['Change password', () => password()]],
    System: [['Log off', () => logout()]],
    Help: [['Contact / Support', () => helpContact()], ['About NIRAX EWMS', () => toast('NIRAX EWMS • Client 100 • Warehouse Management')]]
  };
  ddOpen(el, n, M[n] || []);
}

function tabBack() { tabHist.pop(); const p = tabHist.pop(); show(p || 'Home'); }

function tabCancel() { if (PM != null) closePick(); else show('Home'); }

function tabFind() { const q = document.querySelector('#main .tq, #main .search') || $('cmd'); if (q) { q.scrollIntoView({ block: 'center' }); q.focus(); } }

function sapAfter() {
  if (!D || !D.me) return;
  const m = PT || $('main'); if (!m) return;
  if (!PT && tabHist[tabHist.length - 1] !== tab) { tabHist.push(tab); if (tabHist.length > 30) tabHist.shift(); }
  m.insertAdjacentHTML('afterbegin', `<h2 class="ptitle">${esc(TITLE[tab] || tab)}</h2>`);
  const el = $('tabs'), c = pendCounts();
  el.innerHTML = TABS.map(([g, items], i) => {
    const vis = (items || [g]).filter(can); if (!vis.length) return '';
    const direct = vis.length === 1, n = vis.reduce((a, x) => a + (c[x] || 0), 0);
    return `<button class="tb${vis.includes(tab) ? ' on' : ''}" data-dd="g${i}" onclick="${direct ? `show('${vis[0]}')` : `tabDD(this,${i})`}">${ico(TGI[g], 16)}<span>${g}</span>${direct ? '' : '<i class="car">▾</i>'}${n ? `<em>${n}</em>` : ''}</button>`;
  }).join('');
}

function helpContact() {
  const o = overlay(`<div style="background:#fff;color:#1b2a3d;border:2px solid #3f78bd;border-radius:4px;width:340px;max-width:100%;overflow:hidden;text-align:left">
    <div style="background:linear-gradient(#3f78bd,#2d5f9f);color:#fff;font-weight:700;padding:8px 12px">Help — Contact / Support</div>
    <div style="padding:14px 16px;line-height:2">
      <div>📧 <a href="mailto:nikhil121603@gmail.com">nikhil121603@gmail.com</a></div>
      <div>📞 <a href="tel:+918975697144">8975697144</a></div>
    </div>
    <div style="padding:8px 12px;text-align:right;background:#e8eff8;border-top:1px solid #c9d6e6"><button id="hcX">Close</button></div></div>`);
  o.querySelector('#hcX').onclick = () => o.remove();
  o.onclick = e => { if (e.target === o) o.remove(); };
}