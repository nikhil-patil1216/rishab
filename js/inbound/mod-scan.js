/* NIRAX EWMS — scan module */
async function scan(id) {
  try { await lib('qr'); } catch (e) { return toast(e.message, 1); }
  $('cam').style.display = 'block'; scanner = new Html5Qrcode('reader');
  try {
    await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 250 }, async text => {
      if (!scanner) return;
      await stopScan();
      const parts = String(text).split(/[\/|]/), a = parts[0] ?? text, b = parts[1], c = parts[2], i = id.slice(1);
      if (id[0] === 's' && /^\d+$/.test(i)) { if (b) $('i' + i).value = b; if (c) $('c' + i).value = c; }      // SO/Item/Qty
      else if (id[0] === 'm' && /^\d+$/.test(i)) { if (b) $('t' + i).value = b; if (c) $('n' + i).value = c; } // Material/StockNo/Qty
      else if (id === 'scso' && b) $('scit').value = b;                                                       // SO/Item
      $(id).value = a; scanNext(id);
    });
  } catch (e) { toast('Could not open the camera: ' + e, 1); stopScan(); }
}

async function stopScan() {
  $('cam').style.display = 'none'; const s = scanner; scanner = null;
  if (s) try { await s.stop(); s.clear(); } catch (e) {}
}

function scanNext(id) {
  const map = [[/^k(\d+(?:_\w+)?)$/, 'n'], [/^r(\d+)$/, 'pq'], [/^pk(\d+)$/, 'qn']];
  for (const [re, nx] of map) { const m = re.exec(id); if (m) { const e = $(nx + m[1]); if (e) { e.focus(); try { e.select(); } catch (x) {} } return; } }
}
