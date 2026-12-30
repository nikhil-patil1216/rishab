/* NIRAX EWMS — sales module */
function soStatus(o) {
  const ps = D.picks.filter(p => p.so_id === o.id), got = ps.reduce((a, p) => a + p.qty, 0);
  const s = [...new Set(ps.map(state))].join(', ');
  return !got ? 'No stock' : got < o.need ? `${s} (${o.need - got} short)` : s;
}

function soStock(o) {
  const picked = D.picks.filter(p => p.so_id === o.id).reduce((a, p) => a + p.picked, 0);
  const rows = D.stock.filter(s => s.so_no === o.so_no && s.item_no === o.item_no && s.bal > 0);
  const racked = rows.filter(s => s.rack).reduce((a, s) => a + s.bal, 0), bal = rows.reduce((a, s) => a + s.bal, 0);
  const pend = Math.max(0, o.need - picked), canPick = Math.min(pend, bal);
  return { picked, rows, racked, inPut: bal - racked, bal, pend, canPick, short: pend - canPick };
}

function soStockCell(o) {
  const x = soStock(o);
  if (!x.pend) return '<span class="badge b-green">Fully picked</span>';
  const c = !x.short ? 'green' : x.canPick ? 'amber' : 'red';
  return `<span class="badge b-${c}">${x.canPick} of ${x.pend} available${x.short ? `, ${x.short} short` : ''}</span>`;
}

function soView(id) {
  const o = D.so.find(v => v.id === id); if (!o) return;
  const x = soStock(o), tasks = D.picks.filter(p => p.so_id === o.id);
  const line = (a, b) => `<tr><td style="text-align:left;width:auto">${a}</td><td><b>${b}</b></td></tr>`;
  const w = overlay(`<div style="background:#fff;color:#1b2a3d;border-radius:6px;padding:14px;width:460px;max-width:100%;max-height:90vh;overflow:auto">
    <h3 style="margin:0 0 8px">SO ${esc(o.so_no)} / ${esc(o.item_no)}</h3>
    <table><tbody>${line('Order qty', o.need)}${line('Already picked', x.picked)}${line('Pending', x.pend)}
      ${line('Stock in racks', x.racked)}${line('Stock in putaway area', x.inPut)}
      ${line('Picking possible', x.canPick)}${line('Short', x.short)}
      ${line('Qty in pick tasks', tasks.reduce((a, p) => a + p.qty, 0))}</tbody></table>
    <p class="hint">Rack wise stock: ${x.rows.length ? x.rows.map(s => `${s.rack ? esc(s.rack) : 'Putaway area'} = ${s.bal}`).join(', ') : 'No stock'}</p>
    <p class="hint">Pick tasks: ${tasks.length ? tasks.map(p => `${p.picker ? uname(p.picker) : 'unassigned'} ${p.picked}/${p.qty} (${state(p)})`).join(', ') : 'None'}</p>
    <button class="primary">Close</button></div>`);
  w.querySelector('button').onclick = () => w.remove();
}

let soTab = 'create';   // Sales Order screen: 'create' or 'list'
function soScreen(k) {
  soOpen = null;
  if (k === 'list' && can('Pick List')) { soTab = 'create'; return show('Pick List'); }   // same screen as Pick List
  soTab = k; show(tab);
}

let soOpen = null;   // pick list (or SO without list) whose lines are on screen
function soGroup(k) { soOpen = k; show(tab); }

const soPicked = o => D.picks.filter(p => p.so_id === o.id).reduce((a, p) => a + p.picked, 0);

function soGroups() {
  const g = new Map();
  [...D.so].forEach(o => {
    const id = window.plOf ? plOf(o.id) : null, k = id ? 'L' + id : 'S' + o.so_no;
    if (!g.has(k)) g.set(k, { k, id, rows: [] });
    g.get(k).rows.push(o);
  });
  return [...g.values()].sort((a, b) => (b.id || Infinity) - (a.id || Infinity) || 0);
}

const soNos = g => [...new Set(g.rows.map(o => o.so_no))].join(', ');
const soName = g => g.id ? 'PL-' + String(g.id).padStart(2, '0') : 'No pick list';

function soGroupRow(g) {
  const need = g.rows.reduce((a, o) => a + +o.need, 0), got = g.rows.reduce((a, o) => a + soPicked(o), 0);
  const x = g.rows.map(soStock), pend = x.reduce((a, v) => a + v.pend, 0), can_ = x.reduce((a, v) => a + v.canPick, 0);
  const stock = !pend ? '<span class="badge b-green">Fully picked</span>'
    : `<span class="badge b-${can_ === pend ? 'green' : can_ ? 'amber' : 'red'}">${can_} of ${pend} available</span>`;
  const free = g.rows.filter(o => !soLocked(o)).length;
  const del = !free ? '<span title="Already assigned / picked — cannot be deleted">🔒</span>'
    : !canDo(tab + ':Delete') ? '' : `<button class="sm danger" title="Delete request (needs approval)" data-k="${esc(g.k)}" onclick="soDelGroup(this.dataset.k)">${ico('trash', 14)} Delete</button>`;
  return [`<b>${soName(g)}</b>`, esc(soNos(g)), g.rows.length, need, prog(got, need), stock,
    badge(!pend ? 'Picked' : got ? 'Partly picked — pending' : 'Pending'), g.rows[0].d,
    `<button class="sm" data-k="${esc(g.k)}" onclick="soGroup(this.dataset.k)">👁 View</button> ${del}`];
}

/* one reason, one delete request per line that is still free */
async function soDelGroup(k) {
  const g = soGroups().find(x => x.k === k); if (!g) return;
  const free = g.rows.filter(o => !soLocked(o)), locked = g.rows.length - free.length;
  const note = prompt(`Delete request for ${free.length} line(s) of SO ${soNos(g)}${locked ? ` (${locked} assigned / picked line(s) will stay)` : ''} — enter a reason (required):`);
  if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  const n = await bulk('w_del_req', free.map(o => ({ p: { tab: 'so', id: o.id, note } })));
  if (n) toast(n + ' delete request(s) sent — deleted after admin approval');
}

function screenSalesOrder(m, pend) {
    const q = soQ.trim().toUpperCase(), all = soGroups(), cur = all.find(g => g.k === soOpen);
    const openIds = new Set((window.plLists ? plLists() : []).map(L => L.id)), shown = all.filter(g => g.id ? openIds.has(g.id) : g.rows.some(o => soPicked(o) < o.need));   // completed lists are in Pick List history
    const groups = shown.filter(g => !q || [soName(g), ...g.rows.flatMap(o => [o.so_no, o.item_no, o.d])].join(' ').toUpperCase().includes(q));
    const lines = () => panel(`${soName(cur)} — SO ${esc(soNos(cur))} (${cur.rows.length} lines) <button class="sm" onclick="soGroup(null)">← Back</button>`,
      table(['SO/Item', 'Virtual qty', 'Picked qty', 'Stock', 'Status', 'Date', 'View', 'Del'],
        cur.rows.map(o => [key(o), o.need, prog(soPicked(o), o.need), soStockCell(o), badge(soStatus(o)), o.d, `<button class="sm" onclick="soView(${o.id})">View</button>`, soLocked(o) ? '<span title="Already assigned / picked — cannot be deleted">🔒</span>' : delBtn('so', o.id)])));
    const tabs = `<div class="pltabs">${[['create', 'Create Sales Order'], ['list', `Pick list (${openIds.size})`]].map(([k, n]) => `<button class="${k === soTab ? 'primary' : ''}" onclick="soScreen('${k}')">${n}</button>`).join('')}</div>`;
    if (soTab === 'create') return void (m.innerHTML = tabs + panel('Create Sales Order', `
      <div class="btns"><label class="btn">📂 Excel upload<input type="file" hidden accept=".xlsx,.xls,.csv" onchange="excel(this,'w_upload')"></label>
        <button onclick="save({Data:[['SO','Item','Virtual qty'],['SO001','ITEM-01','10']]},'so_format')">⬇ Format</button></div>
      <div id="sopunch"></div>`));
    m.innerHTML = tabs + (cur ? lines() : panel(`Open pick lists (${openIds.size})${shown.some(g => !g.id) ? ` + ${shown.filter(g => !g.id).length} SO without pick list` : ''}`, `
        <input id="sosq" class="search" placeholder="🔍 Search pick list / SO / item" value="${esc(soQ)}" oninput="setQ(this,'so')">
        ${table(['Pick list', 'SO no', 'Lines', 'Qty', 'Picked', 'Stock', 'Status', 'Date', 'Action'], groups.map(soGroupRow))}`));
  }