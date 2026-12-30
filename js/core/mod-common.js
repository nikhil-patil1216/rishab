/* NIRAX EWMS — common module */
function tExport(b) {
  const t = b.closest('.alv').querySelector('table');
  const rows = [...t.rows].filter(r => r.style.display !== 'none').map(r => [...r.cells].slice(1).map(c => c.textContent.trim()));
  save({ Data: rows }, 'nirax_' + tab.replace(/\s/g, '_') + '_' + new Date().toISOString().slice(0, 10));
}

async function delReq(t, id) {
  const note = prompt('Delete request — enter a reason (required):');
  if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_del_req', { p: { tab: t, id, note } }) !== null) toast('Delete request sent — it will be deleted after admin approval');
}

async function excel(input, fn) {
  try { await lib('xlsx'); } catch (e) { return toast(e.message, 1); }
  const wb = XLSX.read(await input.files[0].arrayBuffer());
  const p = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false }).map(row => {
    const get = re => { const k = Object.keys(row).find(k => re.test(k.replace(/\s+/g, ' ').trim())); return k ? String(row[k]).trim() : ''; };
    return {
      so: get(/^(sales ?ord|so\b)/i), item: get(/^item/i),
      mat: get(/^material|^mat\b|^desc/i), stkno: get(/^stock ?no|^stk\b|^batch|^serial/i),
      qty: Math.round(+get(fn === 'w_upload' ? /^virtual|^qty/i : /^qty/i).replace(/,/g, '')) || 0,
      rack: get(/^rack|^bin/i)
    };
  });
  let rows;
  if (fn === 'w_upload') rows = p.filter(r => r.so).map(r => ({ so: r.so, item: r.item, qty: r.qty }));
  else rows = p.map(r => r.mat ? { mat: r.mat, stkno: r.stkno, qty: r.qty, rack: r.rack } : { so: r.so, item: r.item, qty: r.qty, rack: r.rack }).filter(r => r.mat || r.so);
  if (!rows.length) return toast('No matching columns found — download the Format file and fill it in the same format', 1);
  const rpc = { w_receive: 'w_receive_c', w_upload: 'w_upload_c' }[fn] || fn;
  const c = await act(rpc, { p: rows });
  if (c !== null) c > 0 ? toast(c + ' lines processed') : toast('No lines were processed (check duplicates / qty)', 1);
  input.value = '';
  return c === null ? null : rows;
}

async function save(sheets, name) {
  try { await lib('xlsx'); } catch (e) { return toast(e.message, 1); }
  const wb = XLSX.utils.book_new();
  Object.entries(sheets).forEach(([sn, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sn));
  XLSX.writeFile(wb, name + '.xlsx');
}

function fmtInbound() {
  save({
    'SO-Item': [['SO', 'Item', 'Qty', 'Rack (optional)'], ['SO001', 'ITEM-01', '10', 'A-01']],
    'Material': [['Material description', 'Stock no', 'Qty', 'Rack (optional)'], ['Hex bolt M6 x 20mm', 'STK-001', '10', 'A-02']]
  }, 'inbound_format');
}

function printWin(title, html) {
  const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print', 1);
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font:13px Arial;margin:14px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #444;padding:6px;text-align:left}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.l{border:1px solid #000;padding:6px;text-align:center;page-break-inside:avoid;display:flex;flex-direction:column;align-items:center}.l b{display:block}@media print{button{display:none}}</style>${html}<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"><\/script><script>document.querySelectorAll('[data-qr]').forEach(function(e){new QRCode(e,{text:e.dataset.qr,width:90,height:90})});setTimeout(function(){print()},900)<\/script>`);
  w.document.close();
}
