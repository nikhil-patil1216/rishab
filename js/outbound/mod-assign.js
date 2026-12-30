/* NIRAX EWMS — assign module: pick list wise */
let asgOpen = null;   // pick list (or SO without list) whose lines are on screen
function asgShow(k) { asgOpen = asgOpen === k ? null : k; show(tab); }

/* open pick tasks grouped by pick list; SO without a pick list stay grouped by SO */
function asgGroups() {
  const g = new Map();
  (window.plLists ? plLists() : []).forEach(L => g.set('L' + L.id, { k: 'L' + L.id, id: L.id, a: [] }));   // every open pick list, even with no stock
  D.picks.filter(p => p.picked < p.qty && !(window.plClosed && plClosed(plOf(p.so_id)))).forEach(p => {
    const id = window.plOf ? plOf(p.so_id) : null, k = id ? 'L' + id : 'S' + p.so_no;
    if (!g.has(k)) g.set(k, { k, id, a: [] });
    g.get(k).a.push(p);
  });
  return [...g.values()].sort((x, y) => (y.id || 0) - (x.id || 0));
}
const asgName = g => g.id ? 'PL-' + String(g.id).padStart(2, '0') : 'No pick list';

async function asgList(k, user) {
  const g = asgGroups().find(x => x.k === k); if (!g) return;
  const jobs = g.a.filter(p => p.picker !== user);
  if (!jobs.length) return toast('Already assigned to this picker', 1);
  const moved = jobs.filter(p => p.picker).length;
  if (!confirm(`Assign ${asgName(g)} (${jobs.length} line(s)) to ${uname(user)}?` + (moved ? ` ${moved} line(s) will move from another picker.` : ''))) return show(tab);
  const n = await bulk('w_assign', jobs.map(p => ({ p: p.id, p_user: user })));
  if (n && g.id) await plOnline(g.id);
  if (n) toast(n + ' line(s) assigned');
}

async function asgBack(k) {
  const g = asgGroups().find(x => x.k === k); if (!g) return;
  const jobs = g.a.filter(p => p.picker);
  if (!confirm(`Unassign ${asgName(g)} (${jobs.length} line(s))?`)) return;
  const n = await bulk('w_pick_back', jobs.map(p => ({ p: p.id })));
  if (n) toast(n + ' line(s) unassigned');
}

function screenAssign(m, pend) {
  const pickers = D.users.filter(u => u.role !== 'pending'), groups = asgGroups(), cur = groups.find(g => g.k === asgOpen);
  const sum = (a, f) => a.reduce((n, p) => n + p[f], 0);
  const rows = groups.map(g => {
    const q = sum(g.a, 'qty'), got = sum(g.a, 'picked'), who = [...new Set(g.a.filter(p => p.picker).map(p => uname(p.picker)))];
    const free = g.a.filter(p => !p.picker).length;
    return [`<b>${asgName(g)}</b>`, esc([...new Set(g.id ? D.so.filter(o => plOf(o.id) === g.id).map(o => o.so_no) : g.a.map(p => p.so_no))].join(', ')), g.a.length, q, got, q - got,
      esc(who.join(', ')) || '—', badge(!g.a.length ? 'No stock' : free ? 'Assign pending' : got ? 'Picking in progress' : 'Picking pending'),
      !g.a.length ? '—' : `<select onchange="asgList(this.dataset.k,this.value)" data-k="${esc(g.k)}"><option value="" disabled selected>Choose picker</option>${pickers.map(u => `<option value="${u.id}">${esc(u.uid)}</option>`).join('')}</select>`,
      `<button class="sm" data-k="${esc(g.k)}" onclick="asgShow(this.dataset.k)">📄 Lines</button>${g.id ? ` <button class="sm" onclick="plPrint(${g.id})">🖨 Print</button>` : ''}${who.length && isBoss() ? ` <button class="sm warn" data-k="${esc(g.k)}" onclick="asgBack(this.dataset.k)">↩ Unassign</button>` : ''}`];
  });
  const lines = () => panel(`${asgName(cur)} — lines (${cur.a.length})`,
    table(['SO/Item', 'Qty', 'Picked', 'Pending', 'Rack', 'Status', 'Assigned to', 'Unassign', 'Del'], cur.a.map(p => [key(p), p.qty, p.picked, p.qty - p.picked, rackInfo(p),
      badge(state(p)) + (!p.approved && inPutaway(p) ? ' ' + badge('Putaway stock — approval needed') : ''), p.picker ? `<b>${uname(p.picker)}</b>` : '—',
      p.picker && isBoss() ? `<button class="sm warn" onclick="pickBack(${p.id})">↩ Unassign</button>` : '—', delBtn('pick', p.id)])));
  m.innerHTML = panel(`Assign picker — open pick lists (${groups.filter(g => g.id).length})${groups.some(g => !g.id) ? ` + ${groups.filter(g => !g.id).length} SO without pick list` : ''}`,
    table(['Pick list', 'SO no', 'Lines', 'Qty', 'Picked', 'Pending', 'Assigned to', 'Status', 'Assign', 'Action'], rows))
    + (cur ? lines() : '');
}