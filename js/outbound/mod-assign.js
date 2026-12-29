/* NIRAX EWMS — assign module */
function screenAssign(m, pend) {
    const pickers = D.users.filter(u => u.role !== 'pending');
    const rows = D.picks.filter(p => p.picked < p.qty);
    m.innerHTML = pickRecord() + panel(`Assign / approve picker (${rows.length})`,
      table(['SO/Item', 'Qty', 'Picked', 'Pending', 'Rack', 'Status', 'Assigned to', 'Assign', 'Unassign', 'Del'], rows.map(p => [key(p), p.qty, p.picked, p.qty - p.picked, rackInfo(p), badge(state(p)) + (!p.approved && inPutaway(p) ? ' ' + badge('Putaway stock — approval needed') : ''), p.picker ? `<b>${uname(p.picker)}</b>` : '—',
        `<select onchange="act('w_assign',{p:${p.id},p_user:this.value})"><option value="" disabled selected>${p.approved ? 'Choose picker' : 'Approve + assign'}</option>${pickers.map(u => `<option value="${u.id}" ${u.id === p.picker ? 'selected' : ''}>${esc(u.uid)}</option>`).join('')}</select>`,
        p.picker && isBoss() ? `<button class="sm warn" title="Remove the picker — task goes back to Assign pending" onclick="pickBack(${p.id})">↩ Unassign</button>` : '—',
        delBtn('pick', p.id)])));
  }

function selSO(el) { el.checked ? SEL.add(el.dataset.so) : SEL.delete(el.dataset.so); selPaint(); }

function selAll(on) { document.querySelectorAll('.sosel').forEach(e => { if (e.closest('tr').style.display === 'none') return; e.checked = on; on ? SEL.add(e.dataset.so) : SEL.delete(e.dataset.so); }); selPaint(); }

function selPaint() { document.querySelectorAll('.selN').forEach(e => e.textContent = SEL.size); }

function printSel() { if (!SEL.size) return toast('Tick at least one SO', 1); printPick([...SEL]); }

async function mergeAssign() {
  if (!SEL.size) return toast('Tick at least one SO', 1);
  if (!ASG) return toast('Choose a picker', 1);
  const jobs = D.picks.filter(p => SEL.has(p.so_no) && p.picked < p.qty && p.picker !== ASG);
  if (!jobs.length) return toast('Nothing new to assign for the selected SO', 1);
  const moved = jobs.filter(p => p.picker).length;
  if (!confirm(`Assign ${SEL.size} SO (${jobs.length} line(s)) to ${(D.users.find(u => u.id === ASG) || {}).uid}?` + (moved ? ` ${moved} line(s) will move from another picker.` : ''))) return;
  let n = 0; for (const p of jobs) { if (await act('w_assign', { p: p.id, p_user: ASG }) === null) break; n++; }
  if (n) toast(n + ' line(s) assigned');
}

function pickRecord() {
  const g = {}; D.picks.forEach(p => (g[p.so_no] = g[p.so_no] || []).push(p));
  const list = Object.entries(g).filter(([, a]) => a.some(p => p.packed < p.qty));
  const alive = new Set(list.map(([so]) => so)); [...SEL].forEach(so => { if (!alive.has(so)) SEL.delete(so); });
  const sum = (a, f) => a.reduce((n, p) => n + p[f], 0);
  const tools = `<div class="btns" style="margin:0 0 10px"><button class="sm" onclick="selAll(true)">☑ Select all</button><button class="sm" onclick="selAll(false)">Clear</button>
    <select onchange="ASG=this.value"><option value="">Choose picker</option>${D.users.filter(u => u.role !== 'pending').map(u => `<option value="${u.id}" ${u.id === ASG ? 'selected' : ''}>${esc(u.uid)}</option>`).join('')}</select>
    <button class="sm primary" onclick="mergeAssign()">🧺 Merge & Assign (<span class="selN">${SEL.size}</span>)</button><button class="sm" onclick="printSel()">🖨 Pick list</button></div>`;
  return panel(`Picking Record — live status (${list.length})`, tools + table(['Select', 'SO No', 'Picker', 'Lines', 'Qty', 'Picked', 'Remaining', 'Status'], list.map(([so, a]) => {
    const q = sum(a, 'qty'), k = sum(a, 'picked');
    const st = k >= q ? 'Picked — packing pending' : a.some(p => p.picked < p.qty && !p.picker) ? 'Assign pending' : k ? 'Picking in progress' : 'Picking pending';
    return [`<input type="checkbox" class="sosel" data-so="${esc(so)}" ${SEL.has(so) ? 'checked' : ''} onchange="selSO(this)">`, esc(so),
      [...new Set(a.filter(p => p.picker).map(p => uname(p.picker)))].join(', ') || '—', a.length, q, prog(k, q), q - k, badge(st)];
  })));
}
