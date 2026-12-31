/* Outbound: multi-line SO punch + Pick List module */
(() => {
const T = 'Pick List', blank = () => ({ so: '', item: '', mat: '', descr: '', qty: '' });
const COLS = [['so', 'SO no *'], ['item', 'Item *'], ['mat', 'Material no'], ['descr', 'Description'], ['qty', 'Qty *']];
let rows = [blank(), blank(), blank()], size = '', lists = [], lines = [], extra = {}, err = '', last = 0;
const sel = new Set();
let view = null, editing = false;   // pick list opened with View / Edit
const rackSel = {};
let lineMap = new Map(), sig = '', busy = false;   // so_id -> list_id (fast lookup)
let plt = 'manual', dFrom = '', dTo = '';   // Pick List tab + date filter

PERMS.push(T); NAV[2][1].splice(1, 0, T); TABS[2][1].splice(1, 0, T);
TITLE[T] = T; ICON[T] = '📝'; SVGP[T] = SVGP['Sales Order'];

const plNo = id => 'PL-' + String(id).padStart(2, '0');
const same = (a, b) => String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
const tasks = id => picksFor(id);
const picked = o => tasks(o.id).reduce((a, p) => a + p.picked, 0);
const open = o => tasks(o.id).find(p => p.picked < p.qty);
const listed = id => lineMap.has(id);
window.plOf = id => lineMap.get(id);
window.plOpen = id => { view = id; editing = false; sel.clear(); show(T); };
window.plBack = () => { view = null; editing = false; sel.clear(); show(tab); };
document.head.insertAdjacentHTML('beforeend', `<style>
.pltabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}.pltabs button{margin:0;padding:10px 16px}
.plhead{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px}.plhead h3{margin:0;font-size:22px;color:var(--pri)}
.plact{display:flex;gap:4px;flex-wrap:wrap;align-items:center;min-width:190px}.plact select{max-width:170px}
.pltools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px;font-size:15px}
.pltools input,.pltools button{margin:0;font-size:15px;padding:9px 12px;border-radius:8px}.pltools .plq{flex:1;min-width:220px}
.plgrid{overflow-x:auto;background:var(--card,#fff);border:1px solid #8fa9cb}
.pltable{width:100%;border-collapse:collapse;font-size:14px}
.pltable th,.pltable td{border:1px solid #b8c8de;padding:4px 8px;text-align:left;vertical-align:middle;white-space:nowrap}
.pltable th{background:#dbe7f5;color:#16365f;font-weight:700;padding:7px 8px}
.pltable th.act,.pltable td.act{text-align:center;padding:4px}
.pltable tbody tr:nth-child(even){background:#8894a814}.pltable tbody tr:hover{background:#fdf0b0}
body.dark .pltable th{background:#1f2f45;color:#cfe0f5}body.dark .pltable tbody tr:hover{background:#223653}
.plno{font-weight:800;color:var(--dark)}
.pltable input{width:100%;min-width:90px;margin:0;font-size:13px;padding:4px 7px;border-radius:4px}
.pltable button{margin:0;font-size:13px;font-weight:600;padding:4px 9px;border-radius:4px;white-space:nowrap}
.pltable .del{color:#c62828}
/* same look for every table */
.alv .scroll{border-color:#8fa9cb}.alv table,#sheet table,table#sheet{font-size:14px}
.alv th,.alv td,#sheet th,#sheet td{border:1px solid #b8c8de;padding:4px 8px;vertical-align:middle}
.alv th,#sheet th{background:#dbe7f5;color:#16365f;font-weight:700;padding:7px 8px}
.alv tbody tr:hover td,#sheet tr:hover td{background:#fdf0b0}
.alv th:first-child,.alv td:first-child{display:none}
.alv td button,.alv td select,.alv td input{margin:0 2px 0 0;font-size:13px;padding:4px 9px;border-radius:4px}
.alvbar{background:var(--card);border-color:#8fa9cb}.alvbar .vsel{display:none}
.alvbar .tq,.alvbar .tcol{border-radius:8px;font-size:15px;padding:9px 12px}
body.dark .alv th,body.dark #sheet th{background:#1f2f45;color:#cfe0f5}body.dark .alv tbody tr:hover td,body.dark #sheet tr:hover td{background:#223653}
</style>`);

/* Supabase gives at most 1000 rows per request, so read page by page */
async function readAll(t, key) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await db.from(t).select('*').order(key).range(from, from + 999);
    if (r.error) return r;
    out.push(...r.data);
    if (r.data.length < 1000) return { data: out };
  }
}
async function fetchAll(force) {
  if (!force && Date.now() - last < 5000) return;
  last = Date.now();
  const [a, b, c] = await Promise.all([['pick_lists', 'id'], ['pick_list_lines', 'so_id'], ['so_extra', 'so_id']].map(([t, k]) => readAll(t, k)));
  err = (a.error || b.error || c.error || {}).message || '';
  if (err) return;
  lists = a.data.sort((x, y) => y.id - x.id); lines = b.data; extra = Object.fromEntries(c.data.map(x => [x.so_id, x]));
  lineMap = new Map(lines.map(l => [l.so_id, l.list_id]));
  const now = JSON.stringify([a.data, b.data, c.data]);
  if (now !== sig) { sig = now; softPaint(); }   // repaint only when something changed
}
const ok = r => { if (r.error) toast(r.error.message, 1); return !r.error; };

/* one list for every n SO numbers (n blank = everything in one list) */
async function makeLists(ids, n) {
  const g = {};
  D.so.filter(o => ids.includes(o.id) && !listed(o.id)).forEach(o => (g[o.so_no] = g[o.so_no] || []).push(o.id));
  const all = Object.values(g); if (!all.length) return toast('No new lines for a pick list', 1);
  n = n > 0 ? n : all.length;
  for (let i = 0; i < all.length; i += n) {
    const r = await db.from('pick_lists').insert({}).select().single(); if (!ok(r)) return;
    if (!ok(await db.from('pick_list_lines').insert(all.slice(i, i + n).flat().map(so_id => ({ so_id, list_id: r.data.id }))))) {
      await db.from('pick_lists').delete().eq('id', r.data.id); return;   // no empty pick list left behind
    }
    toast(plNo(r.data.id) + ' created');
  }
  sel.clear(); await fetchAll(true);
}

/* every punched SO + Item that is still pending and has no pick list gets one (new line or already saved line) */
async function listPunched(sent) {
  let r = await db.rpc('w_data');                          // fresh SO list straight from the server
  if (r.error) r = await db.rpc('w_data');                 // one retry
  await fetchAll(true);
  if (r.error || err) { toast('SO saved, but the pick list was not made. Open Pick List > SO lines without pick list', 1); return null; }
  D.so = r.data.so || []; D.picks = r.data.picks || D.picks;
  const found = D.so.filter(o => sent.some(x => same(x.so, o.so_no) && same(x.item, o.item_no)));
  const ids = found.filter(o => !listed(o.id) && picked(o) < o.need).map(o => o.id);
  if (ids.length) await makeLists(ids, 0);
  return { found, ids };
}

/* ---- punch ---- */
window.plSet = (i, k, v) => rows[i][k] = v;
window.plRow = () => { rows.push(blank()); softRedraw(); };
window.plSize = v => size = v;
/* Excel paste: each Excel row -> a grid row, each Excel column -> a box, starting at the box pasted into */
window.plPaste = (e, i, j) => {
  const t = e.clipboardData ? e.clipboardData.getData('text') : e.data || '';   // e.data: paste from phone keyboard
  if (!/[\t\r\n]/.test(t)) return;
  e.preventDefault();
  t.replace(/[\r\n]+$/, '').split(/\r\n|\n|\r/).forEach((s, n) => {
    const r = rows[i + n] || (rows[i + n] = blank());
    s.split('\t').forEach((v, k) => { if (COLS[j + k]) r[COLS[j + k][0]] = v.trim(); });
  });
  softRedraw();
};
const punchHtml = () => `<div id="sheet"><div class="scroll"><table><tr><th>#</th>${COLS.map(c => `<th>${c[1]}</th>`).join('')}</tr>${rows.map((r, i) => `<tr><td>${i + 1}</td>${COLS.map(([k], j) => `<td><input value="${esc(r[k])}" oninput="plSet(${i},'${k}',this.value)" onpaste="plPaste(event,${i},${j})" onbeforeinput="plPaste(event,${i},${j})"></td>`).join('')}</tr>`).join('')}</table></div>
  <div class="btns"><button onclick="plRow()">➕ Row</button><button class="primary" onclick="plPunch()">💾 Save SO + pick list</button></div></div>`;
function softRedraw() { const s = $('sheet'); if (s) s.outerHTML = punchHtml(); }
window.plPunch = async () => {
  const use = rows.filter(r => r.so || r.item || r.qty);
  if (!use.length || use.some(r => !r.so.trim() || !r.item.trim() || !(+r.qty > 0))) return toast('Every row needs SO, Item and Qty', 1);
  await fetchAll(true); if (err) return toast('Run pick_list.sql first: ' + err, 1);
  const before = new Set(D.so.map(o => o.id));
  if (await act('w_upload_c', { p: use.map(r => ({ so: r.so.trim(), item: r.item.trim(), qty: +r.qty })) }) === null) return;
  const res = await listPunched(use);
  if (!res) return;
  if (!res.found.length) return toast('Not saved — check SO / Item', 1);
  const made = res.found.filter(o => !before.has(o.id));
  if (made.length) ok(await db.from('so_extra').upsert(made.map(o => { const r = use.find(x => same(x.so, o.so_no) && same(x.item, o.item_no)) || {}; return { so_id: o.id, mat: r.mat || '', descr: r.descr || '' }; })));
  const lost = use.filter(x => !res.found.some(o => same(x.so, o.so_no) && same(x.item, o.item_no)));
  if (lost.length) toast(`${lost.length} line(s) not saved`, 1);
  if (!made.length && !res.ids.length) return toast('These SO / Item lines already exist — see Pick List', 1);
  rows = lost.length ? lost : [blank(), blank(), blank()]; softRedraw();
  await fetchAll(true); show(tab);
};

/* ---- pick list screen ---- */
window.plOnline = async id => { if (ok(await db.from('pick_lists').update({ mode: 'online' }).eq('id', id))) await fetchAll(true); };
window.plTick = (id, v) => v ? sel.add(id) : sel.delete(id);
window.plMake = async () => { await makeLists([...sel], 0); show(tab); };
window.plMakeAll = async () => { await fetchAll(true); if (!err) await makeLists(D.so.filter(o => !listed(o.id) && picked(o) < o.need).map(o => o.id), 0); show(tab); };

const info = o => {
  const p = open(o), st = stockOf(o).filter(s => s.bal > 0);
  return { p, avail: p ? pickStock(p).found : 0, mat: (extra[o.id] || {}).mat || (st.find(s => s.mat) || {}).mat || '',
    descr: (extra[o.id] || {}).descr || '', locs: [...new Set(st.map(s => s.rack || 'Putaway'))].join(', ') };
};
const HEAD = ['SO', 'Item', 'Material no', 'Description', 'Order qty', 'Picked', 'Available', 'Location', 'Remark', '✔'];
const soMap = () => {
  if (IX && IX.has('soMap')) return IX.get('soMap');
  const m = new Map(D.so.map(o => [o.id, o])); if (IX) IX.set('soMap', m);
  return m;
};
const linesOf = id => IX ? ixGet('lines', lines, l => l.list_id).get(id) || [] : lines.filter(l => l.list_id === id);
const listOrders = (id, so = soMap()) => linesOf(id).map(l => ({ l, o: so.get(l.so_id) })).filter(x => x.o);
/* same open (not completed) pick lists for Sales Order, Assign, Pick List and the sidebar number */
window.plLists = () => {
  const so = soMap(), by = new Map();
  lines.forEach(l => { const o = so.get(l.so_id); if (o) (by.get(l.list_id) || by.set(l.list_id, []).get(l.list_id)).push({ o }); });
  const got = new Map(); D.picks.forEach(p => got.set(p.so_id, (got.get(p.so_id) || 0) + p.picked));
  return lists.filter(L => !isClosed(L) && (by.get(L.id) || []).some(x => (got.get(x.o.id) || 0) < x.o.need)).map(L => ({ id: L.id, soIds: by.get(L.id).map(x => x.o.id) }));
};
/* many saves, ONE reload at the end (reloading after every line made the app hang) */
window.bulk = async (fn, list) => {
  if (busy) return 0;
  if (!navigator.onLine) { toast('No internet — check your connection and try again', 1); return 0; }
  busy = true; let n = 0;
  try {
    for (const args of list) { const r = await db.rpc(fn, args); if (!ok(r)) break; n++; }
    await load();
  } finally { busy = false; }
  return n;
};

window.plRemark = async (so_id, v) => { if (ok(await db.from('pick_list_lines').update({ remark: v }).eq('so_id', so_id))) fetchAll(true); };
window.plRemove = async so_id => { if (confirm('Remove this line from the pick list?') && ok(await db.from('pick_list_lines').delete().eq('so_id', so_id))) { await fetchAll(true); show(tab); } };
window.plDelete = async id => { if (confirm(`Delete ${plNo(id)}? SO lines go back to pending.`) && ok(await db.from('pick_lists').delete().eq('id', id))) { if (view === id) view = null; await fetchAll(true); show(tab); } };
window.plAssign = async (id, user) => {
  const n = await bulk('w_assign', listOrders(id).map(x => open(x.o)).filter(p => p && p.picker !== user).map(p => ({ p: p.id, p_user: user })));
  toast(n + ' line(s) assigned'); ok(await db.from('pick_lists').update({ mode: 'online' }).eq('id', id)); await fetchAll(true); show(tab);
};
/* same as the Picking screen: send the real rack name, oldest stock first, then confirm the balance went down */
const balOf = p => D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no).reduce((a, s) => a + s.bal, 0);
async function pickFrom(p, q, rack) {
  const locs = pickLocs(p).filter(l => !rack || l.rack === rkN(rack)), before = balOf(p);
  let left = q;
  for (const l of locs) {
    const take = Math.min(left, l.bal); if (take <= 0) continue;
    if (await act('w_pick', { p: p.id, p_rack: l.rack, p_qty: take }) === null) return false;
    left -= take;
    if (!left) break;
  }
  if (left === q) { toast('No stock location found for this line', 1); return false; }
  const cut = before - balOf(p);
  if (cut !== q - left) { toast(`Stock not updated correctly: picked ${q - left}, balance reduced by ${cut}. Check the Stock screen.`, 1); return false; }
  return true;
}
window.plPick = async id => {
  const jobs = listOrders(id).filter(x => sel.has(x.o.id)).map(x => info(x.o)).filter(x => x.p && x.avail > 0);
  if (!jobs.length) return toast('Tick lines that have available stock', 1);
  if (!confirm(`Manual pick ${jobs.length} line(s)? Stock will be deducted.`)) return;
  if (busy) return;
  if (!navigator.onLine) return toast('No internet — check your connection and try again', 1);
  busy = true;
  const used = {}, expect = new Map();   // qty taken per rack / per SO + Item
  const before = new Map(jobs.map(({ p }) => [soKey(p), balOf(p)]));
  let n = 0;
  try {
    for (const { p, avail } of jobs) {
      const q = Math.min(p.qty - p.picked, avail);
      if ((!p.approved || p.picker !== D.me.id) && !ok(await db.rpc('w_assign', { p: p.id, p_user: D.me.id }))) break;
      let left = q, failed = false;
      for (const l of pickLocs(p)) {
        const u = soKey(p) + '|' + l.rack, take = Math.min(left, l.bal - (used[u] || 0));
        if (take <= 0) continue;
        if (!ok(await db.rpc('w_pick', { p: p.id, p_rack: l.rack, p_qty: take }))) { failed = true; break; }
        used[u] = (used[u] || 0) + take; left -= take;
        if (!left) break;
      }
      if (left < q) expect.set(soKey(p), { p, q: ((expect.get(soKey(p)) || {}).q || 0) + q - left });
      if (failed) break;
      if (left === q) { toast('No stock location found for this line', 1); break; }
      n++; sel.delete(p.so_id);
      if (q - left < p.qty - p.picked && !ok(await db.rpc('w_pick_back', { p: p.id }))) break;   // balance goes back to pending, not to Picking
    }
    await load();
    for (const [k, { p, q }] of expect) if (before.get(k) - balOf(p) !== q) toast(`Stock check: SO ${p.so_no} / ${p.item_no} picked ${q}, balance reduced by ${before.get(k) - balOf(p)}. Check the Stock screen.`, 1);
  } finally { busy = false; }
  toast(n + ' line(s) picked'); show(tab);
};
const need = a => a.reduce((n, x) => n + +x.o.need, 0), got = a => a.reduce((n, x) => n + picked(x.o), 0);
const isDone = a => a.length > 0 && a.every(x => picked(x.o) >= x.o.need);
const pickers = a => [...new Set(a.flatMap(x => tasks(x.o.id)).filter(p => p.picker).map(p => uname(p.picker)))].join(', ');
const isManual = L => L.mode === 'manual';
/* partial pick: request with reason -> admin approval -> list closes short and moves to history */
const isClosed = L => L.partial_status === 'approved';
window.plClosed = id => lists.some(L => L.id === id && isClosed(L));
const partBadge = L => !L.partial_status ? '' : `<br>${badge({ pending: 'Partial — approval pending', approved: 'Partial completed', rejected: 'Partial rejected' }[L.partial_status])}<br><small>Reason: ${esc(L.partial_reason || '')}</small>`;
const partBtns = (L, a) => isDone(a) || isClosed(L) ? '' : L.partial_status !== 'pending' ? `<button class="sm warn" onclick="plPartial(${L.id})">½ Partial</button>`
  : isBoss() ? `<button class="sm primary" onclick="plPartialOk(${L.id},true)">✔ Approve</button><button class="sm danger" onclick="plPartialOk(${L.id},false)">✖ Reject</button>` : '';
window.plPartial = async id => {
  const a = listOrders(id);
  if (!got(a)) return toast('Pick some qty first, then use Partial pick', 1);
  const why = prompt(`Partial pick ${plNo(id)}: ${got(a)} of ${need(a)} picked. Enter the reason (required):`);
  if (why === null) return;
  if (!why.trim()) return toast('Reason is required', 1);
  if (!ok(await db.from('pick_lists').update({ partial_status: 'pending', partial_reason: why.trim(), partial_by: uname(D.me.id), partial_at: new Date().toISOString() }).eq('id', id))) return;
  toast('Sent for admin approval'); await fetchAll(true); show(tab);
};
window.plPartialOk = async (id, yes) => {
  if (!isBoss()) return toast('Only admin can approve', 1);
  const a = listOrders(id);
  if (!confirm(yes ? `Approve partial pick ${plNo(id)}? Pending qty ${need(a) - got(a)} will not be picked in this list.` : `Reject partial pick ${plNo(id)}?`)) return;
  const r = await db.from('pick_lists').update({ partial_status: yes ? 'approved' : 'rejected', partial_ok_by: uname(D.me.id), partial_ok_at: new Date().toISOString() }).eq('id', id).eq('partial_status', 'pending');
  if (!ok(r)) return;
  if (yes) await bulk('w_pick_back', a.flatMap(x => tasks(x.o.id)).filter(p => p.picker && p.picked < p.qty).map(p => ({ p: p.id })));   // remove pending qty from the picker
  await fetchAll(true); show(tab);
};
window.plPrint = id => {
  const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print', 1);
  const L = lists.find(x => x.id === id) || {}, a = listOrders(id);
  const cols = ['#', 'SO no', 'Item', 'Material no', 'Description', 'Location', 'Order qty', 'Picked', '✔'];
  const body = a.map(({ o }, i) => {
    const x = info(o), loc = x.locs || [...new Set(tasks(o.id).map(p => p.rack).filter(Boolean))].join(', ');
    return `<tr>${[i + 1, esc(o.so_no), esc(o.item_no), esc(x.mat), esc(x.descr), `<b>${esc(loc)}</b>`, o.need, picked(o) || '', '<span class="box"></span>'].map(v => `<td>${v}</td>`).join('')}</tr>`;
  }).join('');
  w.document.write(`<meta charset="utf-8"><title>${plNo(id)}</title><style>
@page{margin:10mm}body{font:12px Arial;color:#111;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.hd{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #1f4e8c;padding-bottom:8px}
h1{margin:0;font-size:22px;color:#1f4e8c}.no{font-size:24px;font-weight:700}
.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.meta div{border:1px solid #9fb4cf;border-radius:4px;padding:6px 8px}
.meta small{display:block;color:#666;text-transform:uppercase;font-size:9px}.meta b{font-size:14px}
table{border-collapse:collapse;width:100%}th{background:#1f4e8c;color:#fff;text-align:left}td,th{border:1px solid #9fb4cf;padding:6px}
tbody tr:nth-child(even){background:#eef3fa}tfoot td{font-weight:700}.box{display:inline-block;width:13px;height:13px;border:1.5px solid #111}
.sg{display:flex;justify-content:space-between;margin-top:45px}.sg span{border-top:1px solid #111;width:28%;text-align:center;padding-top:5px}
</style><div class="hd"><h1>NIRAX EWMS — PICK LIST</h1><span class="no">${plNo(id)}</span></div>
<div class="meta"><div><small>Picker name</small><b>${pickers(a) || '________________'}</b></div><div><small>Picking type</small><b>${isManual(L) ? 'Manual' : 'Online'}</b></div>
<div><small>Date</small><b>${new Date(L.created_at || Date.now()).toLocaleDateString('en-IN')}</b></div><div><small>Lines / Total qty</small><b>${a.length} / ${need(a)}</b></div></div>
<table><thead><tr>${cols.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody><tfoot><tr><td colspan="6">Total</td><td>${need(a)}</td><td>${got(a) || ''}</td><td></td></tr></tfoot></table>
<div class="sg"><span>Picker sign</span><span>Checked by</span><span>Supervisor</span></div>`);
  w.document.close(); w.print();
};

/* ---- row actions ---- */
window.plView = (id, edit) => { view = id; editing = !!edit; sel.clear(); show(tab); };
window.plListRemark = async (id, v) => { if (ok(await db.from('pick_lists').update({ remark: v }).eq('id', id))) { await fetchAll(true); show(tab); } };
window.plMode = async (id, mode) => {
  if (!ok(await db.from('pick_lists').update({ mode }).eq('id', id))) return;
  view = id; editing = false; await fetchAll(true); show(tab);
};
window.plAdd = async (list_id, so_id) => { if (ok(await db.from('pick_list_lines').insert({ list_id, so_id: +so_id }))) { await fetchAll(true); show(tab); } };
window.plRackSet = (so_id, v) => { rackSel[so_id] = v; show(tab); };
const rackBal = o => {
  const m = {};
  D.stock.filter(s => s.so_no === o.so_no && s.item_no === o.item_no && s.bal > 0 && s.rack).forEach(s => m[s.rack] = (m[s.rack] || 0) + s.bal);
  return m;
};
/* manual pick of one line: stock is deducted from the chosen location */
window.plPickOne = async so_id => {
  const o = D.so.find(v => v.id === so_id), x = o && info(o); if (!x || !x.p) return;
  const p = x.p, rack = rackSel[so_id] || '', q = +$('plq' + so_id).value;
  const max = Math.min(p.qty - p.picked, x.avail, rack ? rackBal(o)[rack] || 0 : x.avail);
  if (!(q > 0) || q > max) return toast(`Enter a qty between 1 and ${max}`, 1);
  if (!confirm(`Pick ${q} qty from ${rack || 'auto location'}? Stock will be deducted.`)) return;
  if ((!p.approved || p.picker !== D.me.id) && await act('w_assign', { p: p.id, p_user: D.me.id }) === null) return;
  if (!await pickFrom(p, q, rack)) return;
  if (q < p.qty - p.picked) await act('w_pick_back', { p: p.id });
  delete rackSel[so_id]; toast(q + ' qty picked'); show(tab);
};

function detail(L) {
  const a = listOrders(L.id), done = isDone(a) || isClosed(L), manual = isManual(L);
  const free = D.so.filter(o => !listed(o.id) && picked(o) < o.need);
  const users = D.users.filter(u => u.role !== 'pending');
  const head = ['SO / Item', 'Material', 'Order qty', 'Picked', 'Available', 'Location', 'Remark', 'Action'];
  const body = a.map(({ o, l }) => {
    const x = info(o), p = x.p, left = p ? p.qty - p.picked : 0, racks = rackBal(o), rack = racks[rackSel[o.id]] ? rackSel[o.id] : (rackSel[o.id] = '');
    const max = Math.min(left, x.avail, rack ? racks[rack] : x.avail);
    let act = picked(o) >= o.need ? badge('Picked') : !p || x.avail <= 0 ? badge('No stock') : '';
    if (manual && p && x.avail > 0) act = `<input type="checkbox" title="Select for bulk manual pick" ${sel.has(o.id) ? 'checked' : ''} onchange="plTick(${o.id},this.checked)">
      <select onchange="plRackSet(${o.id},this.value)"><option value="">Auto location</option>${Object.entries(racks).map(([r, n]) => `<option value="${esc(r)}" ${r === rack ? 'selected' : ''}>${esc(r)} (${n})</option>`).join('')}</select>
      <input id="plq${o.id}" type="number" min="1" max="${max}" value="${max}" style="width:70px"> <button class="sm primary" onclick="plPickOne(${o.id})">➖ Pick</button>`;
    if (!picked(o)) act += ` <button class="sm danger" onclick="plRemove(${o.id})">✖ Remove</button>`;
    else if (manual) act += tasks(o.id).filter(t => t.picked > 0 && !t.packed).map(t => ` <button class="sm danger" title="Needs approval" onclick="pickReverse(${t.id})">🗑 Delete pick (${t.picked})</button>`).join('');
    if (isClosed(L)) act = badge(picked(o) >= o.need ? 'Picked' : 'Partial completed');
    return [`<b>${esc(o.so_no)}</b> / ${esc(o.item_no)}`, `${esc(x.mat)}${x.descr ? `<br><small>${esc(x.descr)}</small>` : ''}`, o.need, picked(o), x.avail, esc(x.locs),
      `<input value="${esc(l.remark || '')}" onchange="plRemark(${o.id},this.value)">`, `<div class="plact">${act}</div>`];
  });
  const info_ = `<div class="pst"><div><small>SO no</small><b>${esc([...new Set(a.map(x => x.o.so_no))].join(', ')) || '—'}</b></div><div><small>Lines</small><b>${a.length}</b></div><div><small>Picked / Qty</small><b>${got(a)} / ${need(a)}</b></div><div><small>Picker</small><b>${pickers(a) || '—'}</b></div></div>`;
  const acts = `${manual && !done ? `<button class="primary" onclick="plPick(${L.id})">Manual pick ticked</button><button onclick="plMode(${L.id},'online')">Switch to online</button>` : ''}
    ${!manual && !done ? `<button class="primary" onclick="plMode(${L.id},'manual')">✋ Manual pick</button>` : ''}
    ${editing && !done ? `<select onchange="plAssign(${L.id},this.value)"><option value="" selected disabled>Assign to picker (online)</option>${users.map(u => `<option value="${u.id}">${esc(u.uid)}</option>`).join('')}</select>
    <select onchange="plAdd(${L.id},this.value)"><option value="" selected disabled>Add SO line (${free.length})</option>${free.map(o => `<option value="${o.id}">${esc(o.so_no)} / ${esc(o.item_no)} — ${o.need}</option>`).join('')}</select>` : ''}
    <button onclick="plPrint(${L.id})">🖨 Print</button>`;
  return `<div class="plhead"><button onclick="plBack()">← Back to pick lists</button><h3>${plNo(L.id)}</h3>${badge(manual ? 'Manual' : 'Online')} ${isClosed(L) ? '' : badge(done ? 'Picked' : 'Pending')}${partBadge(L)}</div>`
    + panel(editing ? 'Edit pick list' : 'Pick list details', info_ + `<div class="btns">${acts}</div>`)
    + panel(`Lines (${a.length})`, table(head, body));
}

/* ---- tabs + date-wise report ---- */
const PL_TABS = [['manual', 'Manual open picking'], ['online', 'Online open picking'], ['history', 'All picking history']];
const tabOk = k => !(window.umHidden && window.umHidden('Pick List:' + PL_TABS.find(x => x[0] === k)[1]));
const ymd = t => t ? new Date(t).toLocaleDateString('en-CA') : '';
const inDate = d => (!dFrom && !dTo) || (!!d && (!dFrom || d >= dFrom) && (!dTo || d <= dTo));
const finished = x => isDone(x.a) || isClosed(x.L);
const inTab = (x, k) => x.a.length > 0 && (k === 'history' ? finished(x) : !finished(x) && isManual(x.L) === (k === 'manual'));   // history = completed only
const lineKey = o => JSON.stringify([o.so_no, o.item_no]);
const pickLog = () => D.log.filter(x => String(x.action).toUpperCase() === 'PICKED');
/* tab's pick lists for the chosen dates: history goes by completion date (last pick), open tabs by created date */
const listsIn = k => {
  const last = {}; if (k === 'history') pickLog().forEach(x => { const key = lineKey(x); if (x.d && (!last[key] || x.d > last[key])) last[key] = x.d; });
  const so = soMap();
  return lists.map(L => {
    const a = listOrders(L.id, so), done = a.map(x => last[lineKey(x.o)]).filter(Boolean).sort().pop();
    return { L, a, day: k !== 'history' ? ymd(L.created_at) : isClosed(L) ? ymd(L.partial_ok_at) : done || ymd(L.created_at) };
  }).filter(x => inTab(x, k) && inDate(x.day));
};
let plQ = '';
/* hide cards that do not match, without redrawing (keeps the cursor in the search box) */
window.plFind = v => { plQ = v; const q = v.trim().toUpperCase(); document.querySelectorAll('.plcard').forEach(c => c.style.display = c.textContent.toUpperCase().includes(q) ? '' : 'none'); };
window.plTab = k => { plt = k; view = null; sel.clear(); show(tab); };
window.plDate = (k, v) => { if (k === 'from') dFrom = v; else dTo = v; show(tab); };
window.plDateClear = () => { dFrom = dTo = ''; show(tab); };
window.plReport = () => {
  const hist = plt === 'history', shown = listsIn(plt);
  const head = ['Pick list', 'Created date', ...(hist ? ['Completed date'] : []), 'Type', 'Status', 'SO', 'Item', 'Material no', 'Description', 'Order qty', 'Picked', 'Pending', 'Picker', 'Location', 'Remark', 'Partial reason', 'Approved by'];
  const body = shown.flatMap(({ L, a, day }) => a.map(({ o, l }) => {
    const x = info(o);
    return [plNo(L.id), ymd(L.created_at), ...(hist ? [day] : []), isManual(L) ? 'Manual' : 'Online', isClosed(L) ? 'Partial completed' : isDone(a) ? 'Completed' : 'Open', o.so_no, o.item_no, x.mat, x.descr,
      +o.need, picked(o), Math.max(0, o.need - picked(o)), pickers([{ o }]), x.locs, l.remark || '', L.partial_reason || '', isClosed(L) ? L.partial_ok_by || '' : ''];
  }));
  const keys = new Set(shown.flatMap(x => x.a.map(y => lineKey(y.o))));
  const log = pickLog().filter(x => hist ? keys.has(lineKey(x)) : inDate(x.d))
    .map(x => [x.d, x.at ? new Date(x.at).toLocaleTimeString('en-IN') : '', x.so_no, x.item_no, x.qty, x.rack, x.uid]);
  if (!body.length && !log.length) return toast('No data for these dates', 1);
  save({ 'Pick lists': [head, ...body], 'Picked log': [['Pick date', 'Time', 'SO', 'Item', 'Qty', 'Rack', 'User'], ...log] },
    'pick_report_' + plt + '_' + (dFrom || 'start') + '_' + (dTo || ymd(Date.now())));
};

function screen() {
  if (err) return panel(T, `<p class="hint">Run pick_list.sql in Supabase. (${esc(err)})</p>`);
  const cur = lists.find(L => L.id === view);
  if (cur) return detail(cur);   // one pick list = its own screen
  const free = D.so.filter(o => !listed(o.id) && picked(o) < o.need);
  const tabs = PL_TABS.filter(([k]) => tabOk(k));
  if (plt !== 'free' && !tabs.some(([k]) => k === plt)) plt = tabs.length ? tabs[0][0] : 'free';
  const bar = `<div class="pltabs">${tabs.map(([k, n]) => `<button class="${k === plt ? 'primary' : ''}" onclick="plTab('${k}')">${n} (${listsIn(k).length})</button>`).join('')}<button class="${plt === 'free' ? 'primary' : ''}" onclick="plTab('free')">SO lines without pick list (${free.length})</button></div>`;
  if (plt === 'free') return window.umHidden && umHidden('Pick List:SO lines without pick list') ? bar : bar + panel(`SO lines without pick list (${free.length})`, table(['✔', 'SO', 'Item', 'Order qty'], free.map(o => [`<input type="checkbox" ${sel.has(o.id) ? 'checked' : ''} onchange="plTick(${o.id},this.checked)">`, esc(o.so_no), esc(o.item_no), o.need]))
    + (free.length ? `<div class="btns"><button class="primary" onclick="plMakeAll()">Make pick list for all</button><button onclick="plMake()">Make pick list from ticked</button></div>` : ''));
  const card = ({ L, a, day }) => {
    const n = need(a), g = got(a), over = isDone(a) || isClosed(L);
    const sos = [...new Set(a.map(x => x.o.so_no))];
    const act = html => `<td class="act">${html || '—'}</td>`;
    return `<tr class="plcard">
      <td class="plno">${plNo(L.id)}</td>
      <td>${L.created_at ? new Date(L.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
      ${plt === 'history' ? `<td>${day}</td>` : ''}
      <td title="${esc(sos.join(', '))}">${esc(sos.slice(0, 2).join(', '))}${sos.length > 2 ? ` <b>+${sos.length - 2}</b>` : ''}<span hidden>${esc(sos.join(' '))}</span></td>
      <td><b>${g}</b> / ${n}</td>
      <td>${isManual(L) ? 'Manual' : 'Online'}</td>
      <td title="${esc(L.partial_reason || '')}">${L.partial_status ? badge({ pending: 'Partial approval pending', approved: 'Partial completed', rejected: 'Partial rejected' }[L.partial_status]) : badge(isDone(a) ? 'Picked' : 'Pending')}</td>
      <td>${esc(pickers(a)) || '—'}</td>
      <td><input value="${esc(L.remark || '')}" placeholder="Remark" onchange="plListRemark(${L.id},this.value)"></td>
      ${act(over ? '' : `<button class="primary" onclick="plMode(${L.id},'manual')">✋ Pick</button>`)}
      ${act(partBtns(L, a))}
      ${act(`<button title="View" onclick="plView(${L.id})">👁</button>`)}
      ${act(`<button title="Edit" onclick="plView(${L.id},true)">✏</button>`)}
      ${act(`<button title="Print" onclick="plPrint(${L.id})">🖨</button>`)}
      ${act(g ? '' : `<button class="del" title="Delete" onclick="plDelete(${L.id})">🗑</button>`)}</tr>`;
  };
  const cols = ['Pick list', 'Date', ...(plt === 'history' ? ['Completed'] : []), 'SO no', 'Picked', 'Type', 'Status', 'Picker', 'Remark'], actions = ['Manual pick', 'Partial', 'View', 'Edit', 'Print', 'Delete'];
  const shown = listsIn(plt), title = PL_TABS.find(x => x[0] === plt)[1];
  const dates = `<div class="pltools"><input id="ssq" class="plq search" placeholder="🔍 Search PL no, SO no, picker" value="${esc(plQ)}" oninput="plFind(this.value)">
    From <input id="plfrom" type="date" value="${dFrom}" onchange="plDate('from',this.value)"> To <input id="plto" type="date" value="${dTo}" onchange="plDate('to',this.value)">
    <button onclick="plDateClear()">Clear dates</button> <button onclick="plReport()">📊 Date report (Excel)</button></div>`;
  const total = `<p class="hint"><b>Open pick lists: ${plLists().length}</b> (Manual ${listsIn('manual').length} + Online ${listsIn('online').length}${dFrom || dTo ? ', selected dates' : ''})</p>`;
  return bar + total + panel(`${title} (${shown.length})`, dates + (shown.length ? `<div class="plgrid"><table class="pltable"><thead><tr>${cols.map(h => `<th>${h}</th>`).join('')}${actions.map(h => `<th class="act">${h}</th>`).join('')}</tr></thead><tbody>${shown.map(card).join('')}</tbody></table></div>` : '<p class="hint">No pick lists here.</p>'));
  
}

const oExcel = excel;
excel = async (input, fn) => {
  if (fn !== 'w_upload') return oExcel(input, fn);
  const sent = await oExcel(input, fn);
  if (sent) await listPunched(sent);
};
let syncTO;
const sync = () => { clearTimeout(syncTO); syncTO = setTimeout(() => { if (D && D.me) fetchAll(true); }, 400); };
db.channel('pick-list-live')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'pick_lists' }, sync)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'pick_list_lines' }, sync)
  .subscribe();

const oShow = show;
show = t => {
  oShow(t); if (!D || !D.me) return;
  const m = PT || $('main'), title = m.querySelector('.ptitle');
  if (tab === T) m.innerHTML = (title ? title.outerHTML : '') + screen();
    if (plQ) plFind(plQ);
  if (tab === 'Sales Order') { const old = m.querySelector('#sopunch'); if (old) old.outerHTML = punchHtml(); }
  if (!PT) fetchAll();
};
})();