/* NIRAX EWMS — stock module */
function stockExcel() {
  save({ Stock: [['SO', 'Item', 'Material', 'Stock no', 'Received', 'Balance', 'Rack', 'Date'],
    ...D.stock.filter(s => s.bal > 0).map(s => [s.so_no || '', s.item_no || '', s.mat || '', s.stkno || '', s.qty, s.bal, s.rack || 'Putaway pending', s.d])] },
    'nirax_stock_' + new Date().toISOString().slice(0, 10));
}

async function stockEdit(id) {
  const s = D.stock.find(x => x.id === id); if (!s) return;
  const q = prompt(`Received qty (currently ${s.qty}, balance ${s.bal}):`, s.qty); if (q === null) return;
  if (!(+q >= 0) || q.trim() === '') return toast('Enter a valid qty', 1);
  const r = prompt('Rack (leave blank = Putaway pending):', s.rack || ''); if (r === null) return;
  const note = prompt('Reason for the edit (required):'); if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_stock_edit', { p: { id, qty: +q, rack: r.trim(), note } }) !== null) toast('Stock updated');
}

function fifoTip(p) {
  const r = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0 && s.rack).sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id)[0];
  return r ? `<br><small title="Oldest stock — pick this first">⏱ FIFO: <b>${esc(r.rack)}</b> (${esc(r.d || '')})</small>` : '';
}

function printStock() {
  const rows = D.stock.filter(s => s.bal > 0 && match(s, stockQ));
  if (!rows.length) return toast('No stock to print', 1);
  printWin('Stock labels', '<div class="g">' + rows.map(s => lab((s.so_no ? s.so_no + '/' + s.item_no : s.mat + '/' + s.stkno) + '/' + s.bal, key(s), (s.rack ? esc(s.rack) : 'Putaway') + ' • Qty ' + s.bal)).join('') + '</div>');
}
