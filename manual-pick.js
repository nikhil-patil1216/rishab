/* Manual Picking module (app.js is unchanged) */
(() => {
const T = 'Manual Picking';
PERMS.push(T); ICON[T] = '📝'; SVGP[T] = SVGP['Sales Order'];
const add = list => { try { const g = list.find(x => x[1] && x[1].includes('Picking')); if (g && !g[1].includes(T)) g[1].splice(g[1].indexOf('Picking') + 1, 0, T); } catch (e) {} };
add(NAV); if (typeof TABS !== 'undefined') add(TABS);
const blank = () => ({ so: '', item: '', qty: '' });
let rows = Array.from({ length: 8 }, blank), picker = '', lists = [], err = '', dels = {}, derr = '';
const norm = v => String(v || '').trim().toUpperCase().replace(/^0+/, '');
const no = l => 'MPL-' + String(l.id).padStart(5, '0');
const boss = () => ['admin', 'superadmin'].includes(D.me.role);

async function fetchLists() {
  const r = await db.from('manual_picks').select('*').order('id', { ascending: false }).limit(1000);
  const d = await db.from('manual_pick_del').select('*');
  err = r.error ? r.error.message : ''; derr = d.error ? d.error.message : '';
  dels = {}; (d.data || []).forEach(x => dels[x.pick_id] = x);
  lists = (r.data || []).filter(l => !(dels[l.id] && dels[l.id].approved));   // approved delete = hidden, stock not reserved
  paintLists(); paintLoc(); paintAp();
}
const qnum = v => Math.max(0, +String(v).replace(/,/g, '') || 0);
// one FIFO calculation, used by both the live Rack column and Generate
function alloc() {
  const used = {};   // stock held by unfinished lists stays reserved
  lists.filter(l => l.status !== 'done').forEach(l => l.lines.forEach(x => { if (x.sid) used[x.sid] = (used[x.sid] || 0) + (l.status === 'pending' ? x.picked : x.plan); }));
  return rows.map(r => {
    if (!norm(r.so) || !norm(r.item)) return null;
    const all = D.stock.filter(s => s.bal > 0 && norm(s.so_no) === norm(r.so) && norm(s.item_no) === norm(r.item));
    let left = qnum(r.qty);
    const locs = [];
    all.filter(s => s.rack).sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id).forEach(s => {
      const free = s.bal - (used[s.id] || 0); if (free <= 0) return;
      const take = Math.min(left, free);
      used[s.id] = (used[s.id] || 0) + take; left -= take;
      locs.push({ sid: s.id, rack: s.rack, free, take });
    });
    return { locs, short: left, found: all.length, held: all.some(s => s.rack && used[s.id]), put: all.filter(s => !s.rack).reduce((a, s) => a + +s.bal, 0) };
  });
}
function locHtml(a) {
  if (!a) return '<span class="hint">—</span>';
  const red = t => `<b style="color:var(--red)">${t}</b>`;
  if (!a.found) return red('No stock');
  const racks = {};
  a.locs.forEach(x => { const g = racks[x.rack] || (racks[x.rack] = { free: 0, take: 0 }); g.free += +x.free; g.take += x.take; });
  const out = Object.entries(racks).map(([rack, g]) => `<div><b>${esc(rack)}</b> : ${g.free} available${g.take ? ` → <b style="color:var(--green)">pick ${g.take}</b>` : ''}</div>`);
  if (out.length > 1) out.push(`<div>Total available: <b>${a.locs.reduce((n, x) => n + +x.free, 0)}</b></div>`);
  if (!out.length) out.push(red(a.held ? 'Stock reserved in other rows / pick lists' : 'No rack stock'));
  else if (a.short) out.push(`<div>${red('Short: ' + a.short)}</div>`);
  if (a.put) out.push(`<div class="hint">Putaway pending: ${a.put}</div>`);
  return out.join('');
}
function paintLoc() {
  alloc().forEach((a, i) => { const el = $('mpk' + i); if (el) el.innerHTML = locHtml(a); });
}
const grid = () => { const al = alloc(); return rows.map((r, i) => `<tr><td>${i + 1}</td>${['so', 'item', 'qty'].map(k =>
  `<td><input data-i="${i}" data-k="${k}" value="${esc(r[k])}" oninput="mpSet(this)" onpaste="mpPaste(event,this)" style="width:${k === 'so' ? 120 : 75}px"></td>`).join('')}<td id="mpk${i}" style="white-space:normal;min-width:190px">${locHtml(al[i])}</td><td><button class="sm danger" title="Delete row" onclick="mpDel(${i})">✕</button></td></tr>`).join(''); };
// assigned / picked (approved) / pending for one line; lists approved before v2 have no "got"
function nums(l, x) {
  const old = l.status === 'done' && x.got === undefined;
  const got = old ? +x.picked || 0 : +x.got || 0, all = old ? +x.plan : +x.plan + got;
  return { all, got, pend: all - got, now: l.status === 'pending' ? +x.picked || 0 : 0 };
}
const sum = l => l.lines.reduce((t, x) => { const n = nums(l, x); for (const k in n) t[k] = (t[k] || 0) + n[k]; return t; }, { all: 0, got: 0, pend: 0, now: 0 });
const STAT = { open: ['Picking pending', 'amber'], pending: ['Waiting approval', 'violet'], done: ['Completed', 'green'] };
const tag = (t, c) => `<span class="badge b-${c}">${t}</span>`;
const flt = { q: '', from: '', to: '' };
const COLS = 9;
function row(l, i) {
  const t = sum(l), d = dels[l.id], at = new Date(l.created_at);
  const st = l.status === 'open' && t.got > 0 ? ['Partly picked', 'blue'] : STAT[l.status] || [esc(l.status), 'blue'];
  const btn = (label, fn, cls = '', title = '') => `<button class="sm ${cls}" title="${title}" onclick="${fn}">${label}</button>`;
  let b = btn('👁 View', `mpView(${l.id})`) + btn('🖨 Print', `mpPrint(${l.id})`);
  if (!d) {
    if (l.status === 'open') b += btn('📷 Photo', `mpPhoto(${l.id})`, 'primary', 'Read photo (AI)') + btn('✍ Manual', `mpReview(${l.id})`, '', 'Enter manually');
    if (l.status !== 'pending') b += btn('🗑 Delete', `mpDelReq(${l.id})`);
  }
  return `<tr><td>${i + 1}</td><td><b>${no(l)}</b></td><td>${at.toLocaleDateString('en-GB')}<br><small>${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></td><td>${esc(l.picker)}</td>
    <td class="mpn">${t.all}</td><td class="mpn" style="color:var(--green)">${t.got}</td><td class="mpn" style="color:${t.pend ? '#d97706' : 'inherit'}">${t.pend}</td>
    <td>${tag(st[0], st[1])}${l.status === 'pending' ? `<br><small>To approve: <b>${t.now}</b></small>` : ''}${d ? `<br><small class="mpwarn" title="${esc(d.note)}">Delete requested: ${esc(d.note)}</small>` : ''}</td>
    <td class="mpa">${b}</td></tr><tr class="mpd"><td colspan="${COLS}"><div id="mpr${l.id}"></div></td></tr>`;
}
function paintRows() {
  const el = $('mplb'); if (!el) return;
  const q = flt.q.trim().toLowerCase();
  const found = lists.filter(l => {
    const day = new Date(l.created_at).toLocaleDateString('en-CA');   // local yyyy-mm-dd
    if ((flt.from && day < flt.from) || (flt.to && day > flt.to)) return false;
    return !q || [no(l), l.picker, ...l.lines.map(x => x.so)].join(' ').toLowerCase().includes(q);
  });
  $('mpcnt').textContent = `${found.length} / ${lists.length} lists`;
  el.innerHTML = found.map(row).join('') || `<tr><td colspan="${COLS}">No pick lists found.</td></tr>`;
}
function paintLists() {
  const el = $('mpl'); if (!el) return;
  if (err) return el.innerHTML = `<p class="hint">Run manual_pick.sql in Supabase. (${esc(err)})</p>`;
  el.innerHTML = (derr ? `<p class="mpwarn">Run manual_pick_v2.sql in Supabase. (${esc(derr)})</p>` : '') +
    `<div class="alvbar" style="flex-wrap:wrap"><input class="tq" placeholder="🔍 List no, picker or SO" value="${esc(flt.q)}" oninput="mpFind('q',this.value)">
    <label>From <input type="date" id="mpf" value="${flt.from}" onchange="mpFind('from',this.value)"></label>
    <label>To <input type="date" id="mpt" value="${flt.to}" onchange="mpFind('to',this.value)"></label>
    <button class="sm" onclick="mpFindClear()">Clear</button><span class="cnt" id="mpcnt"></span></div>
    <div class="scroll"><table><thead><tr><th>#</th><th>List no</th><th>Date</th><th>Picker</th><th>Assigned</th><th>Picked</th><th>Pending</th><th>Status</th><th>Options</th></tr></thead><tbody id="mplb"></tbody></table></div>`;
  paintRows();
}
window.mpFind = (k, v) => { flt[k] = v; paintRows(); };
window.mpFindClear = () => { flt.q = flt.from = flt.to = ''; paintLists(); };
document.head.insertAdjacentHTML('beforeend', `<style>
.mpn{font-weight:700;text-align:right}.mpa button{margin:1px}
tr.mpd:has(> td > div:empty){display:none}tr.mpd>td:first-child{width:auto;text-align:left;color:inherit;padding:8px}
.mpwarn{color:var(--red);font-weight:700}
</style>`);
function paint() {
  const m = PT || $('main');
  m.innerHTML = panel('Manual Picking', `<input placeholder="Picker name" value="${esc(picker)}" oninput="mpName(this.value)">
    <p class="hint">Copy SO, Item, Qty from Excel, click the first SO box and paste.</p>
    <div class="scroll"><table><tr><th>#</th><th>SO</th><th>Item</th><th>Qty</th><th>Rack / Available</th><th></th></tr>${grid()}</table></div>
    <div class="btns"><button onclick="mpRow()">+ Rows</button><button onclick="mpClear()">Clear</button><button class="primary" onclick="mpGen()">Generate pick list</button></div>`)
    + panel('Pick lists', '<div id="mpl"></div>');
}
window.mpName = v => picker = v;
window.mpSet = el => { rows[el.dataset.i][el.dataset.k] = el.value; paintLoc(); };
window.mpDel = i => { rows.splice(i, 1); if (!rows.length) rows.push(blank()); paint(); paintLists(); };
window.mpRow = () => { for (let i = 0; i < 5; i++) rows.push(blank()); paint(); paintLists(); };
window.mpClear = () => { rows = Array.from({ length: 8 }, blank); paint(); paintLists(); };
window.mpPaste = (e, el) => {
  const t = e.clipboardData.getData('text').replace(/\r/g, '').replace(/\n+$/, '');
  if (!/[\t\n]/.test(t)) return;
  e.preventDefault();
  const keys = ['so', 'item', 'qty'], c = keys.indexOf(el.dataset.k);
  const data = t.split('\n').map(l => l.split('\t').map(v => v.trim()));
  const skip = Math.min(...data.filter(l => l.some(v => v)).map(l => l.findIndex(v => v)));   // blank columns copied from the left of Excel
  data.forEach((line, r) => {
    const i = +el.dataset.i + r; while (!rows[i]) rows.push(blank());
    line.slice(Number.isFinite(skip) ? skip : 0).forEach((v, j) => { if (keys[c + j]) rows[i][keys[c + j]] = v; });
  });
  paint(); paintLists();
};
window.mpGen = async () => {
  if (!picker.trim()) return toast('Enter the picker name', 1);
  const want = rows.filter(r => r.so || r.item || r.qty);
  if (!want.length || want.some(r => !r.so || !r.item || !(+String(r.qty).replace(/,/g, '') > 0))) return toast('Every row needs SO, Item and Qty', 1);
  await fetchLists(); if (err) return toast(err, 1);
  const lines = [], short = [];
  alloc().forEach((a, i) => {
    const r = rows[i]; if (!a) return;
    a.locs.forEach(x => { if (x.take > 0) lines.push({ so: r.so, item: r.item, sid: x.sid, rack: x.rack, avail: x.free, plan: x.take, picked: 0 }); });
    if (a.short > 0) { short.push(`${r.so}/${r.item}: ${a.short}`); lines.push({ so: r.so, item: r.item, sid: null, rack: 'NO STOCK', avail: 0, plan: a.short, picked: 0 }); }
  });
  if (!lines.some(x => x.sid)) return toast('No rack stock found for these rows', 1);
  lines.sort((a, b) => a.rack.localeCompare(b.rack, undefined, { numeric: true }));
  const { data, error } = await db.rpc('mp_create', { p_picker: picker.trim(), p_lines: lines });
  if (error) return toast(error.message, 1);
  rows = Array.from({ length: 8 }, blank); paint(); await fetchLists();
  toast(no({ id: data }) + ' created' + (short.length ? ' — short: ' + short.join(', ') : ''));
};
window.mpPrint = id => {
  const l = lists.find(x => x.id === id), t = sum(l);
  printWin(no(l), `<style>h2{margin:0;padding:10px 14px;background:#1f4e8c;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .m{display:flex;justify-content:space-between;border:1px solid #444;border-top:0;padding:8px 14px;margin-bottom:10px}
  th{background:#dbe6f4;-webkit-print-color-adjust:exact;print-color-adjust:exact}td{font-size:14px}.f{display:flex;justify-content:space-between;margin-top:45px}</style>
  <h2>Pick list ${no(l)}</h2><div class="m"><span>Picker: <b>${esc(l.picker)}</b></span><span>${new Date(l.created_at).toLocaleString()}</span><span>To pick: <b>${l.status === 'done' ? 0 : t.pend}</b></span></div>
  <table><tr><th>#</th><th>Location</th><th>SO</th><th>Item</th><th>Available</th><th>To pick</th><th style="width:90px">Picked qty</th><th style="width:50px">✔</th></tr>${l.lines.map((x, i) => {
    const done = l.status === 'done' || !+x.plan;
    return `<tr style="height:34px"><td>${i + 1}</td><td><b>${esc(x.rack)}</b></td><td>${esc(x.so)}</td><td>${esc(x.item)}</td><td>${x.avail}</td><td>${done ? 'DONE' : x.plan}</td><td></td><td></td></tr>`;
  }).join('')}</table><div class="f"><span>Picker sign: ______________</span><span>Checked by: ______________</span></div>`);
};
window.mpView = id => {
  const box = $('mpr' + id); if (box.dataset.v) { box.dataset.v = ''; box.innerHTML = ''; return; }
  const l = lists.find(x => x.id === id); box.dataset.v = 1;
  box.innerHTML = `<div class="scroll"><table><tr><th>#</th><th>Location</th><th>SO / Item</th><th>Assigned</th><th>Picked</th><th>Pending</th>${l.status === 'pending' ? '<th>To approve</th>' : ''}</tr>${l.lines.map((x, i) => {
    const n = nums(l, x);
    return `<tr><td>${i + 1}</td><td><b>${esc(x.rack)}</b></td><td>${esc(x.so)} / ${esc(x.item)}</td><td>${n.all}</td><td>${n.got}</td><td>${n.pend}</td>${l.status === 'pending' ? `<td><b>${n.now}</b></td>` : ''}</tr>`;
  }).join('')}</table></div>`;
};
window.mpReview = (id, got) => {
  const l = lists.find(x => x.id === id), box = $('mpr' + id); box.dataset.v = '';
  box.innerHTML = `<div class="scroll"><table><tr><th>#</th><th>Location</th><th>SO / Item</th><th>To pick</th><th>Picked now</th></tr>${l.lines.map((x, i) => {
    const can = x.sid && +x.plan > 0, g = got && got.find(r => +r.n === i + 1), v = can && g && g.ticked ? (g.qty ?? '') : '';
    return `<tr><td>${i + 1}</td><td>${esc(x.rack)}</td><td>${esc(x.so)} / ${esc(x.item)}</td><td>${x.plan}</td><td><input type="number" min="0" id="mpq${id}_${i}" value="${esc(v)}" ${can ? '' : 'disabled'}></td></tr>`;
  }).join('')}</table></div><button class="primary" onclick="mpSend(${id})">Send for approval</button><p class="hint">Check every qty against the paper. Blank or 0 = not picked, its stock stays and it remains pending.</p>`;
};
window.mpDelReq = async id => {
  const note = prompt('Delete request — enter a reason (required):');
  if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  const { error } = await db.rpc('mp_del_req', { p_id: id, p_note: note });
  if (error) return toast(error.message, 1);
  toast('Delete request sent for approval'); fetchLists();
};
window.mpDelDecide = async (id, ok) => {
  if (!confirm(ok ? 'Delete this pick list? Stock already reduced will not come back.' : 'Reject the delete request?')) return;
  const { error } = await db.rpc('mp_del_decide', { p_id: id, p_ok: ok });
  if (error) return toast(error.message, 1);
  toast(ok ? 'Pick list deleted' : 'Delete request rejected'); fetchLists();
};
window.mpPhoto = async id => {
  const f = await getImages(false); if (!f.length) return;
  try {
    toast('Reading photo…');
    const { data, error } = await db.functions.invoke('ai-picklist', { body: { listNo: no({ id }), image: await shrink(f[0], 2000) } });
    if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (x) {} throw new Error(m); }
    if (data.listNo && data.listNo !== no({ id })) throw new Error('This photo is of ' + data.listNo);
    mpReview(id, data.rows);
  } catch (e) { toast('AI read failed: ' + e.message, 1); }
};
window.mpSend = async id => {
  const l = lists.find(x => x.id === id);
  const q = l.lines.map((x, i) => +$(`mpq${id}_${i}`).value || 0);
  if (q.some((v, i) => v < 0 || !Number.isInteger(v) || v > l.lines[i].plan)) return toast('Picked qty must be between 0 and To pick', 1);
  if (!q.some(v => v > 0)) return toast('Enter at least one picked qty', 1);
  const { error } = await db.rpc('mp_submit', { p_id: id, p_qty: q });
  if (error) return toast(error.message, 1);
  toast('Sent for approval'); fetchLists();
};
window.mpDecide = async (id, ok) => {
  if (!confirm(ok ? 'Approve and reduce stock?' : 'Reject and send back to picker?')) return;
  if (await act(ok ? 'mp_approve' : 'mp_decide', ok ? { p_id: id } : { p_id: id, p_ok: false }) !== null) { toast(ok ? 'Picked qty removed from stock' : 'Rejected'); fetchLists(); }
};
// manual pick requests are approved inside the Approvals module
const waiting = () => D && D.me && boss() ? lists.filter(l => l.status === 'pending' || dels[l.id]) : [];
function apHtml() {
  const rows = waiting().map(l => {
    const d = dels[l.id];
    const info = d ? `Delete request: ${esc(d.note)}${d.by_name ? ' (' + esc(d.by_name) + ')' : ''}`
      : l.lines.filter(x => +x.picked > 0).map(x => `${esc(x.so)}/${esc(x.item)} @ <b>${esc(x.rack)}</b>: <b>${x.picked}</b> of ${x.plan}`).join('<br>');
    const fn = d ? 'mpDelDecide' : 'mpDecide';
    return `<tr><td>${d ? tag('Delete', 'red') : tag('Picked qty', 'amber')}</td><td><b>${no(l)}</b></td><td>${esc(l.picker)}</td><td>${info}</td>
      <td><button class="sm primary" onclick="${fn}(${l.id},true)">✅ Approve</button><button class="sm danger" onclick="${fn}(${l.id},false)">❌ Reject</button></td></tr>`;
  });
  return rows.length ? `<div class="scroll"><table><tr><th>Type</th><th>List no</th><th>Picker</th><th>Details</th><th>Action</th></tr>${rows.join('')}</table></div>` : '<p class="hint">No pending manual pick requests.</p>';
}
function paintAp() {
  const el = $('mpap'); if (!el) return;
  el.innerHTML = apHtml(); $('mpapn').textContent = waiting().length;
}
let last = 0;
async function refresh() {   // keeps the Approvals list and its badge current
  if (!D || !D.me || !boss() || Date.now() - last < 15000) return;
  last = Date.now();
  const before = waiting().length; await fetchLists();
  if (waiting().length !== before && tab !== T) oSoft();
}
const oCounts = pendCounts;
pendCounts = () => { const c = oCounts(); c.Approvals += waiting().length; return c; };
const oShow = show;
show = t => {
  oShow(t);
  if (tab === T) { paint(); if (!PT) { paintLists(); fetchLists(); } return; }
  if (tab === 'Approvals' && D && D.me && boss()) {
    const first = (PT || $('main')).querySelector('section');
    if (first) first.insertAdjacentHTML('beforebegin', panel(`Manual Picking approvals (<span id="mpapn">${waiting().length}</span>)`, `<div id="mpap">${apHtml()}</div>`));
    if (!PT) fetchLists();
  }
  if (!PT) refresh();
};
const oSoft = softPaint;
softPaint = () => { refresh(); return tab === T ? paintLoc() : oSoft(); };   // never wipe the sheet while typing; only refresh the Rack column
})();