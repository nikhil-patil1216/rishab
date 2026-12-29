/* NIRAX EWMS — picking module */
function pickStock(p) {
  const so = D.so.find(o => o.id === p.so_id);
  const rows = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0);
  const racked = rows.filter(s => s.rack).reduce((a, s) => a + s.bal, 0), inPut = rows.filter(s => !s.rack).reduce((a, s) => a + s.bal, 0);
  const okPut = putDel(p, 'done'), found = racked + (okPut ? inPut : 0);   // putaway stock counts only after the putaway-pick approval
  const lock = [];
  D.picks.filter(x => x.id !== p.id && x.so_no === p.so_no && x.item_no === p.item_no && x.picked < x.qty)
    .forEach(x => lock.push(`Pick task (${x.picker ? uname(x.picker) : 'unassigned'}): ${x.qty - x.picked}`));
  return { soQty: so ? so.need : p.qty, found, racked, inPut, putLocked: okPut ? 0 : inPut, lock: lock.length ? lock.join('<br>') : '—' };
}

function screenPicking(m, pend) {
    const rows = D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id);
    const done = D.picks.filter(p => p.picked > 0 && !p.packed && (p.picker === D.me.id || isBoss()));
    m.innerHTML = panel(`Picking (${rows.length})`,
      table(['SO/Item', 'Rack', 'SO qty', 'Stock found', 'Locked in other tasks', 'Picked', 'Pending', 'Confirm', 'Del'], rows.map(p => {
        const st = pickStock(p), pend = p.qty - p.picked, mx = Math.min(pend, st.found);
        return [key(p), rackInfo(p) + fifoTip(p), st.soQty, st.found + (st.inPut ? ` <small>(${st.inPut} in putaway)</small>` : ''), st.lock, prog(p.picked, p.qty), pend,
        `<span class="ib"><input id="k${p.id}" placeholder="Scan rack">${cam('k' + p.id)}<input id="n${p.id}" type="number" min="1" max="${mx}" placeholder="Qty" value="${mx > 0 ? mx : ''}" style="width:80px" ${mx > 0 ? '' : 'disabled'} oninput="pickHint(${p.id},${pend},${mx})">
          <button id="pb${p.id}" class="primary sm" ${mx > 0 ? '' : 'disabled'} onclick="pickSubmit(${p.id},${pend},${mx})">${mx < pend ? '◐ Submit (short)' : '✔ Submit'}</button>
          <span id="ph${p.id}" class="hint" style="margin:0">${mx <= 0 ? 'No stock — nothing can be picked yet' : mx < pend ? `Stock is only ${st.found} — max ${mx} can be picked, ${pend - mx} stays pending` : ''}</span>
          ${canDo('Picking:Back') ? `<button class="sm" title="Unassign — the task goes back to Assign pending" onclick="pickBack(${p.id})">↩ Unassign</button>` : ''}</span>`,
        delBtn('pick', p.id)]; })))
      + (canDo('Picking:Reverse') ? panel(`Picked — reverse (needs approval) (${done.length})`,
        table(['SO/Item', 'Picked', 'Rack', 'Picker', 'Reverse'], done.map(p => [key(p), p.picked, esc(p.rack || '—'), p.picker ? uname(p.picker) : '—',
          `<button class="danger sm" onclick="pickReverse(${p.id})">⟲ Reverse</button>`])))
        + '<p class="hint" style="padding:0 12px 10px">After a reverse is approved, the entry goes back to <b>Assign pending</b> (stock is locked again).</p>' : '');
  }

async function pickSubmit(id, pending, max) {
  const q = +$('n' + id).value;
  if (!(q > 0)) return toast('Enter the qty', 1);
  if (q > pending) return toast(`Qty cannot be more than pending (${pending})`, 1);
  if (max <= 0 && pickStock(D.picks.find(x => x.id === id) || {}).putLocked > 0) return toast('Stock is in the Putaway area — send an approval request first', 1);
  if (max <= 0) return toast('No stock found for this SO + Item (stock must have the same SO no and Item no) — check the Stock screen', 1);
  if (q > max) return toast(`Only ${max} available in stock — you cannot pick more`, 1);
  if (!rackOk($('k' + id).value)) return toast(`Rack "${$('k' + id).value}" is not in the rack master`, 1);
  const msg = q === pending
    ? `Submit ${q} qty as picked? It will be deducted from the stock balance.`
    : `Submit ${q} of ${pending}? The remaining ${pending - q} will stay pending in your Picking list.`;
  if (!confirm(msg)) return;
  const c = await act('w_pick', { p: id, p_rack: $('k' + id).value, p_qty: q });
  if (c !== null) toast(q < pending ? `${q} picked — ${pending - q} still pending` : `${q} picked — pick done`);
}

function pickHint(id, pending, max) {
  const q = +$('n' + id).value, h = $('ph' + id), b = $('pb' + id);
  const over = q > max, short = q > 0 && q < pending;
  if (h) h.textContent = over ? `Only ${max} available — cannot pick more` : short ? `Short ${pending - q} — stays pending` : '';
  if (h) h.style.color = over ? 'var(--red)' : '';
  if (b) { b.textContent = short ? '◐ Submit (short)' : '✔ Submit'; b.disabled = over || !(q > 0); }
}

async function pickBack(id) {
  if (!confirm('Unassign this task? It goes back to Assign pending (the remaining picking will be done later).')) return;
  if (await act('w_pick_back', { p: id }) !== null) toast('Task unassigned — back in Assign pending');
}

async function pickReverse(id) {
  const note = prompt('Enter the reason for reversing this pick (required):');
  if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_req', { p: { kind: 'reverse', tab: 'pick', id, note } }) !== null)
    toast('Reverse request sent for approval — after approval it goes back to Assign pending');
}

function printPick(so) {
  const list = so === undefined ? null : [].concat(so);
  const rows = D.picks.filter(p => list ? list.includes(p.so_no) : p.approved && p.picker === D.me.id && p.picked < p.qty);
  if (!rows.length) return toast('No picking tasks', 1);
  const who = [...new Set(rows.filter(p => p.picker).map(p => uname(p.picker)))].join(', ') || 'Not assigned';
  const plan = pickPlan(rows);
  const lines = rows.map(p => {
    const st = pickStock(p), locs = plan.get(p.id), from = {};
    D.log.filter(l => String(l.action).toUpperCase() === 'PICKED' && l.so_no === p.so_no && l.item_no === p.item_no)
      .forEach(l => { const k = l.rack || 'Putaway area'; from[k] = (from[k] || 0) + (+l.qty || 0); });
    return { p, st, sort: (locs[0] && locs[0].rack) || Object.keys(from)[0] || '~',
      go: locs.map(l => `${esc(l.rack || 'Putaway area')} (${l.take})`).join('<br>'),
      done: p.picked ? Object.entries(from).map(([k, q]) => `${esc(k)} (${q})`).join('<br>') || esc(p.rack || '—') : '' };
  }).sort((a, b) => String(a.sort).localeCompare(String(b.sort), undefined, { numeric: true }));
  const sum = f => lines.reduce((n, x) => n + f(x), 0);
  printWin('Pick list', `<style>@page{size:A4 landscape;margin:8mm}body{font-size:11px}td,th{padding:4px}</style><h3>Pick list — ${who} — ${new Date().toLocaleString()}</h3><p>SO: ${esc([...new Set(rows.map(p => p.so_no))].join(', '))}</p>
  <table><tr><th>#</th><th>Rack to pick (qty)</th><th>SO No</th><th>Item / Material</th><th>Order qty</th><th>Pick task qty</th><th>Stock available</th><th>Picked qty</th><th>Picked from rack</th><th>Picked by</th><th>Remaining</th><th>✔</th></tr>${lines.map(({ p, st, go, done }, i) =>
    `<tr><td>${i + 1}</td><td>${go || '—'}</td><td>${esc(p.so_no)}</td><td>${esc(p.item_no)}</td><td>${st.soQty}</td><td>${p.qty}</td><td>${st.found}</td><td>${p.picked}</td><td>${done || '—'}</td><td>${p.picked ? uname(p.picker) : '—'}</td><td>${p.qty - p.picked}</td><td></td></tr>`).join('')}
  <tr><th colspan="5">Total</th><th>${sum(x => x.p.qty)}</th><th></th><th>${sum(x => x.p.picked)}</th><th></th><th></th><th>${sum(x => x.p.qty - x.p.picked)}</th><th></th></tr></table>`);
}

function pmToggle(id, head) { head.parentElement.classList.toggle('open') ? PMO.add(id) : PMO.delete(id); }

function openMine() { PM = pickGroups().map(([so]) => so); renderPM(); }

function pickLocs(p) {
  const rows = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0)
    .sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id);
  const okPut = putDel(p, 'done'), m = new Map();
  rows.forEach(s => { const k = rkN(s.rack); if (!k && !okPut) return;
    if (!m.has(k)) m.set(k, { rack: k, bal: 0, key: p.id + '_' + (k.replace(/[^A-Z0-9]/g, c => '_' + c.charCodeAt(0)) || '_P') });
    m.get(k).bal += s.bal; });
  return [...m.values()].sort((a, b) => !a.rack - !b.rack);   // racks first, Putaway area last
}

function pickPlan(tasks) {
  const used = {}, plan = new Map();
  tasks.forEach(p => { let left = p.qty - p.picked; const a = [];
    for (const l of pickLocs(p)) {
      if (left <= 0) break;
      const u = [p.so_no, p.item_no, l.rack].join('|'), take = Math.min(left, l.bal - (used[u] || 0));
      if (take <= 0) continue;
      used[u] = (used[u] || 0) + take; left -= take; a.push({ ...l, take });
    }
    plan.set(p.id, a); });
  return plan;
}

function locErr(p, l, q, scan) {
  if (!l) return 'This location has no stock now — refresh';
  if (l.rack && !rkN(scan)) return `Scan / enter rack ${l.rack}`;
  if (l.rack && rkN(scan) !== l.rack) return `Wrong location "${scan}" — pick only from ${l.rack}`;
  if (q > l.bal) return `${l.rack || 'Putaway area'}: only ${l.bal} available`;
  return '';
}

async function pickLoc(id, key) {
  const p = D.picks.find(x => x.id === id); if (!p) return;
  const l = pickLocs(p).find(x => x.key === key), q = +($('n' + key) || {}).value, pend = p.qty - p.picked;
  if (!(q > 0)) return toast('Enter the qty', 1);
  if (q > pend) return toast(`Qty cannot be more than pending (${pend})`, 1);
  const err = locErr(p, l, q, ($('k' + key) || {}).value || ''); if (err) return toast(err, 1);
  if (!confirm(`Pick ${q} from ${l.rack || 'Putaway area'}?` + (q < pend ? ` ${pend - q} will stay pending.` : ''))) return;
  if (await act('w_pick', { p: id, p_rack: l.rack, p_qty: q }) !== null) {
    ['n', 'k'].forEach(x => { const e = $(x + key); if (e) e.value = e.defaultValue; });
    renderPM(); toast(q < pend ? `${q} picked — ${pend - q} still pending` : `${q} picked — pick done`);
  }
}

function pickSwap() {
  const m = PT || $('main'), sec = m.querySelector('section.panel'); if (!sec) return;
  const G = pickGroups(); let need = 0, got = 0, avail = 0;
  G.forEach(([, a]) => a.forEach(p => { need += p.qty; got += p.picked; avail += lineMx(p); }));
  const cards = G.map(([so, a]) => {
    const open = a.filter(p => p.picked < p.qty), n = a.reduce((x, p) => x + p.qty, 0), g = a.reduce((x, p) => x + p.picked, 0);
    const stt = open.every(p => lineMx(p) <= 0) ? (open.some(p => pickStock(p).putLocked > 0) ? 'Putaway — approval needed' : 'No stock') : open.some(p => lineMx(p) < p.qty - p.picked) ? 'Short stock — pending' : 'Ready';
    const o = D.so.find(x => x.so_no === so);
    const pendN = n - g, can = open.reduce((x, p) => x + lineMx(p), 0);
    return `<div class="pc2" data-so="${esc(so)}" onclick="openPick(this.dataset.so)"><div class="pc2h"><span><small>SO No</small><br><b>${esc(so)}</b></span>${badge(stt)}</div><div class="pc2c"><small>Location</small> <b>${esc(locText(open))}</b></div><div class="pc2c"><small>Items</small> <b>${a.slice(0, 3).map(p => esc(p.item_no)).join(', ')}${a.length > 3 ? ' +' + (a.length - 3) + ' more' : ''}</b></div>
      <div class="pcg"><div><small>Items</small><b>${a.length}</b></div><div><small>Required</small><b>${n}</b></div><div><small>Picked</small><b>${g}</b></div><div><small>Pending</small><b>${pendN}</b></div><div><small>Can pick now</small><b>${can}</b></div></div>${prog(g, n)}</div>`;
  }).join('');
  const all = G.flatMap(([, a]) => a), open = all.filter(p => p.picked < p.qty);
  const merged = G.length < 2 ? '' : `<div class="pc2" onclick="openMine()"><div class="pc2h"><span><small>Merged picking</small><br><b>${G.length} SO</b></span>${badge('Picking pending')}</div><div class="pc2c"><small>SO No</small> <b>${G.map(([so]) => esc(so)).join(', ')}</b></div><div class="pc2c"><small>Location</small> <b>${esc(locText(open))}</b></div>
    <div class="pcg"><div><small>Lines</small><b>${all.length}</b></div><div><small>Required</small><b>${need}</b></div><div><small>Picked</small><b>${got}</b></div><div><small>Pending</small><b>${need - got}</b></div><div><small>Can pick now</small><b>${avail}</b></div></div>${prog(got, need)}</div>`;
  const d = document.createElement('div');
  d.innerHTML = panel(`Picking (${G.length})`, `<div class="pst"><div><small>Status</small><b>${G.length ? 'In Process' : '—'}</b></div><div><small>Open orders</small><b>${G.length}</b></div><div><small>Required qty</small><b>${need}</b></div><div><small>Stock available</small><b>${avail}</b></div><div><small>Picked</small><b>${got}${need ? ' (' + Math.round(got / need * 100) + '%)' : ''}</b></div></div>` + (cards ? `<div class="pcs">${merged || cards}</div>` : '<p class="hint">No picking tasks.</p>'));
  sec.replaceWith(d.firstElementChild);
}

function openPick(so) { PM = so; renderPM(); }

function closePick() { PM = null; PMO.clear(); const e = $('pm'); if (e) e.remove(); document.body.style.overflow = ''; }

function renderPM() {
  if (PM == null || !D || !D.me) return;
  let el = $('pm'); if (!el) { el = document.createElement('div'); el.id = 'pm'; el.onclick = e => { if (e.target === el) closePick(); }; document.body.appendChild(el); document.body.style.overflow = 'hidden'; }
  const saved = {}; el.querySelectorAll('input').forEach(i => { if (i.id && i.value !== i.defaultValue) saved[i.id] = i.value; });
  const all = D.picks.filter(p => inPM(p.so_no) && p.approved && p.picker === D.me.id), open = all.filter(p => p.picked < p.qty);
  if (!open.length) { closePick(); toast('All picked for ' + pmName() + ' ✔ — now in Packing'); return; }
  const need = all.reduce((a, p) => a + p.qty, 0), got = all.reduce((a, p) => a + p.picked, 0), multi = Array.isArray(PM);
  // one row per SO + Item; click it to see every rack holding that stock. Suggested qty (oldest first) is pre-filled.
  const plan = pickPlan(open);
  // walking order by first suggested rack; SO rows with nothing to pick go last
  const at = p => { const l = plan.get(p.id)[0]; return l ? [l.rack ? 0 : 1, l.rack] : [2, '']; };
  const lines = [...open].sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1].localeCompare(at(b)[1], undefined, { numeric: true })).map((p, i) => {
    const st = pickStock(p), pend = p.qty - p.picked, locs = pickLocs(p), isOpen = PMO.has(p.id) || open.length === 1;
    const racks = locs.map(l => {
      const mx = Math.min(pend, l.bal), sug = plan.get(p.id).find(x => x.key === l.key), rk = l.rack || 'Putaway area';
      return `<div class="pl rk">
        <div class="pf pi"><small>Rack</small><b class="pr">📍 ${esc(rk)}</b></div>
        <div class="pf"><small>Qty in rack</small><b>${l.bal}</b></div>
        <span class="ib">${l.rack ? `<label class="pf"><small>Scan rack</small><input id="k${l.key}" placeholder="${esc(l.rack)}" style="width:100px"></label>${cam('k' + l.key)}` : ''}
        <label class="pf"><small>Qty to pick</small><input id="n${l.key}" type="number" min="1" max="${mx}" value="${sug ? sug.take : ''}" style="width:84px" oninput="if (+this.value > ${mx}) this.value = ${mx}; pickHint('${l.key}',${pend},${mx})"></label>
        <button id="pb${l.key}" class="primary sm" onclick="pickLoc(${p.id},'${l.key}')">✔ Pick</button></span>
        <span id="ph${l.key}" class="hint"></span></div>`;
    }).join('');
    const count = locs.filter(l => l.rack).length;
    return `<div class="pso${isOpen ? ' open' : ''}">
      <div class="pl psoh" onclick="pmToggle(${p.id},this)"><span class="pn">${i + 1}</span>
        <div class="pf"><small>SO No</small><b>${esc(p.so_no)}</b></div>
        <div class="pf pi"><small>Item / Material</small><b>${esc(p.item_no)}</b></div>
        <div class="pf"><small>To pick</small><b>${pend}</b></div>
        <div class="pf"><small>Stock</small><b>${locs.reduce((a, l) => a + l.bal, 0)}</b></div>
        <div class="pf"><small>Racks</small><b>${count}</b></div><i class="psoa">▶</i></div>
      <div class="psob">${racks || `<p class="hint">${st.putLocked ? '' : 'No stock in any location for this SO + Item'}</p>`}${st.putLocked ? putNote(p, st.putLocked) : ''}</div></div>`;
  }).join('');
  const rows = all.map(p => { const pend = p.qty - p.picked, f = pickStock(p).found, mx = Math.min(pend, f);
    return `<tr>${multi ? `<td>${esc(p.so_no)}</td>` : ''}<td>${esc(p.item_no)}</td><td>${p.qty}</td><td>${pend > 0 ? f : '—'}</td><td>${p.picked}</td><td>${badge(pend <= 0 ? 'Done' : mx <= 0 ? (pickStock(p).putLocked ? 'Putaway — approval needed' : 'No stock') : mx < pend ? 'Short stock — pending' : 'Ready')}</td></tr>`; }).join('');
  const title = multi ? `Merged Picking — ${PM.length} SO` : `Picking — SO ${esc(PM)}`;
  const info = multi ? `<div class="pf"><small>SO Nos</small><b>${esc(pmName())}</b></div>`
    : `<div class="pf"><small>SO No</small><b>${esc(PM)}</b></div>`;
  el.innerHTML = `<div class="pmw"><div class="pmt"><span>${title}</span><button onclick="closePick()">✖</button></div><div class="pmb">
    <div class="pmh">${info}<div>${prog(got, need)} ${need ? Math.round(got / need * 100) : 0}%</div></div>
    <div class="pmsec">🚶 Click an SO row to see all its racks</div>${lines}
    <div class="pmsec">📦 Materials</div><div class="sc2"><table class="pmt2"><tr>${multi ? '<th>SO No</th>' : ''}<th>Item</th><th>Need</th><th>Stock found</th><th>Picked</th><th>Status</th></tr>${rows}</table></div></div>
    <div class="pmf"><button onclick="closePick()">Close</button><button onclick="printPick(PM)">📄 Pick List</button><button class="primary" onclick="pickAll()">✔ Submit Picking</button></div></div>`;
  Object.keys(saved).forEach(id => { const e = $(id); if (e) e.value = saved[id]; });
}

async function pickAll() {
  const lines = D.picks.filter(p => inPM(p.so_no) && p.approved && p.picker === D.me.id && p.picked < p.qty), jobs = [], used = {};
  for (const p of lines) {
    let sum = 0;
    for (const l of pickLocs(p)) {
      const e = $('n' + l.key), q = e ? +e.value : 0; if (!(q > 0)) continue;
      // a pre-filled qty alone is not a pick: the rack must be scanned (Putaway area: its SO row must be open)
      if (l.rack ? !rkN(($('k' + l.key) || {}).value) : !e.closest('.pso.open')) continue;
      const u = [p.so_no, p.item_no, l.rack].join('\u0001'); used[u] = (used[u] || 0) + q; sum += q;
      const err = locErr(p, l, used[u], ($('k' + l.key) || {}).value || '');
      if (err) return toast(`${p.so_no} / ${p.item_no}: ${err}`, 1);
      jobs.push({ id: p.id, rk: l.rack, q });
    }
    if (sum > p.qty - p.picked) return toast(`${p.item_no}: total qty ${sum} is more than pending (${p.qty - p.picked})`, 1);
  }
  if (!jobs.length) return toast('Nothing to submit — open an SO row, scan the rack and enter the qty', 1);
  if (!confirm(`Submit picking for ${jobs.length} location line(s)? It will be deducted from stock.`)) return;
  let n = 0; for (const j of jobs) { if (await act('w_pick', { p: j.id, p_rack: j.rk, p_qty: j.q }) === null) break; n++; }
  if (n) toast(n + ' line(s) picked');
}

async function putAsk(id) {
  const p = D.picks.find(x => x.id === id); if (!p) return;
  if (putDel(p, 'pending')) return toast('Approval request is already pending', 1);
  const note = prompt('Sending an approval request to pick stock from the Putaway area — reason (optional):'); if (note === null) return;
  if (await act('w_req', { p: { kind: 'putpick', id, note: note.trim() } }) !== null)
    toast('Approval request sent — you can pick after it is approved');
}
