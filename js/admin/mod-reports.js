/* NIRAX EWMS — reports module */
function screenReports(m, pend) {
    m.innerHTML = panel('Date-wise report', `
      <div class="ib">From <input id="f" type="date" onchange="report()"> To <input id="to" type="date" onchange="report()">
        <select id="ty" onchange="report()"><option>All</option><option>RECEIVED</option><option>PUTAWAY</option><option>SO ENTRY</option><option>ASSIGN</option><option>PICKED</option><option>PACKED</option><option>USER DELETE</option><option>RESTORE</option><option>PICK PARTIAL</option><option>PICK BACK</option><option>PICK REVERSE</option><option>STOCK EDIT</option><option>DEL REQ</option><option>DELETE</option><option>DEL REJECT</option><option>SO STATUS</option></select>
        <button class="primary" onclick="save({Data:rep},'report')">📊 Excel download</button>${isAdmin() ? '<button onclick="backup()">💾 Full backup (Excel)</button>' : ''}</div>
      <div id="out"></div>`);
    report();
  }

function backup() {
  if (!confirm('Download a full Excel backup of all data?')) return;
  const pk = (rows, cols) => [cols, ...rows.map(r => cols.map(c => r[c] ?? ''))];
  save({
    'Stock': pk(D.stock, ['id', 'so_no', 'item_no', 'mat', 'stkno', 'qty', 'bal', 'rack', 'd']),
    'Sales Order': pk(D.so, ['id', 'so_no', 'item_no', 'need', 'd']),
    'Picks': pk(D.picks, ['id', 'so_id', 'so_no', 'item_no', 'qty', 'picked', 'packed', 'approved', 'picker', 'rack']),
    'Approvals': pk(D.dels, ['id', 'kind', 'tab', 'info', 'note', 'status', 'by_uid', 'at', 'act_at']),
    'Recycle Bin': pk(D.trash, ['id', 'tab', 'info', 'note', 'req_by', 'del_by', 'at', 'restored']),
    'Log': pk(D.log, ['id', 'd', 'at', 'action', 'so_no', 'item_no', 'qty', 'rack', 'uid'])
  }, 'nirax_backup_' + new Date().toISOString().slice(0, 10));
}

function report() {
  if (!$('f')) return;
  const f = $('f').value, t = $('to').value, ty = $('ty').value;
  const inDate = x => (!f || x.d >= f) && (!t || x.d <= t);
  rep = ty === 'SO STATUS'
    ? [['Date', 'SO', 'Item', 'Virtual qty', 'Status'], ...D.so.filter(inDate).map(o => [o.d, o.so_no, o.item_no, o.need, soStatus(o)])]
    : [['Date', 'Time', 'Action', 'SO', 'Item', 'Qty', 'Rack', 'User'],
       ...D.log.filter(x => inDate(x) && (ty === 'All' || x.action === ty))
         .map(x => [x.d, x.at ? new Date(x.at).toLocaleTimeString('en-IN') : '', x.action, x.so_no, x.item_no, x.qty, x.rack, x.uid])];
  $('out').innerHTML = table(rep[0], rep.slice(1).map(r => r.map(esc)));
}
