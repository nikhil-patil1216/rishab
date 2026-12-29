/* NIRAX EWMS — packing module */
function screenPacking(m, pend) {
    const rows = D.picks.filter(p => p.packed < p.picked);
    m.innerHTML = panel(`Packing (${rows.length})`,
      table(['SO/Item', 'Qty', 'Packed', 'Del'], rows.map(p => [key(p), p.picked - p.packed,
        `<button class="primary sm" onclick="packIt(${p.id})">📦 Packed</button>`, delBtn('pick', p.id)])));
  }

async function packIt(id) {
  if (!confirm('Mark as packed? (Pick reverse is not possible after packing)')) return;
  await act('w_pack', { p: id });
}
