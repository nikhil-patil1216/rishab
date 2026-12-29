/* NIRAX EWMS — putaway module */
async function rackAdd() {
  const v = prompt('Rack codes (comma separated), e.g. A-01, A-02, B-01'); if (!v) return;
  const rows = [...new Set(v.split(',').map(x => x.trim().toUpperCase()).filter(Boolean))].map(code => ({ code }));
  const { error } = await db.from('racks').upsert(rows, { onConflict: 'code' });
  if (error) return toast(error.message, 1);
  toast(rows.length + ' rack(s) saved'); load();
}

function screenPutaway(m, pend) {
    const rows = D.stock.filter(s => !s.rack && match(s, pwQ));
    m.innerHTML = panel(`Putaway (${rows.length})`, `
      ${D.me.role === 'superadmin' ? '<div class="btns" style="margin:0 0 8px"><button class="sm" onclick="rackAdd()">➕ Add racks (master)</button><span class="hint" style="margin:6px 0 0">' + (D.racks ? D.racks.length + ' racks in master' : 'Rack master empty — any rack is accepted') + '</span></div>' : ''}
      <input id="spsq" class="search" placeholder="🔍 Search — SO / item / material / stock no" value="${esc(pwQ)}" oninput="setQ(this,'pw')">
      ${table(['Item', 'Pending qty', 'Already in racks', 'Date', 'Putaway qty + rack', 'Del'], rows.map(s => {
        const same = x => s.so_no ? (x.so_no === s.so_no && x.item_no === s.item_no) : (x.mat === s.mat && x.stkno === s.stkno);
        const inRack = D.stock.filter(x => x.id !== s.id && x.rack && x.bal > 0 && same(x)).reduce((a, x) => a + x.bal, 0);
        return [key(s), s.bal, inRack, s.d,
        `<span class="ib"><input id="pq${s.id}" type="number" min="1" max="${s.bal}" value="${s.bal}" style="width:80px" title="Qty to put away" oninput="pwHint(${s.id},${s.bal})"><input id="r${s.id}" placeholder="Rack">${cam('r' + s.id)}<button class="primary sm" onclick="pwSubmit(${s.id},${s.bal})">📥 Putaway</button><span id="pwh${s.id}" class="hint" style="margin:0"></span></span>`,
        delBtn('stock', s.id)]; }))}`);
  }

function pwHint(id, bal) {
  const q = +$('pq' + id).value, h = $('pwh' + id);
  if (h) { h.textContent = q > bal ? `Only ${bal} pending — cannot put away more` : q > 0 && q < bal ? `${bal - q} will stay pending` : ''; h.style.color = q > bal ? 'var(--red)' : ''; }
}

async function pwSubmit(id, bal) {
  const q = +$('pq' + id).value, r = $('r' + id).value.trim();
  if (!(q > 0)) return toast('Enter the putaway qty', 1);
  if (q > bal) return toast(`Putaway qty cannot be more than pending (${bal})`, 1);
  if (!r) return toast('Enter / scan the rack', 1);
  if (!rackOk(r)) return toast(`Rack "${r}" is not in the rack master`, 1);
  if (q < bal && !confirm(`Put away ${q} of ${bal} in rack ${r}? The remaining ${bal - q} will stay pending in Putaway.`)) return;
  const c = await act('w_putaway_q', { p: id, p_rack: r, p_qty: q });
  if (c !== null) toast(q < bal ? `${q} put away — ${bal - q} still pending` : 'Putaway done');
}

function printRacks() {
  if (!D.racks) return toast('Rack master is empty — add racks first', 1);
  printWin('Rack labels', '<div class="g">' + D.racks.map(r => lab(r, '<span style="font-size:18px">' + esc(r) + '</span>', 'RACK')).join('') + '</div>');
}

async function putRev(id) {
  const note = prompt('Reason for reversing this putaway (required):'); if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_putaway_rev', { p: id, p_note: note.trim() }) !== null) toast('Putaway reversed — back in Putaway pending');
}
