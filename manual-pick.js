/* Manual Picking module (app.js is unchanged) */
(() => {
const T = 'Manual Picking';
PERMS.push(T); ICON[T] = '📝'; SVGP[T] = SVGP['Sales Order'];
const add = list => { try { const g = list.find(x => x[1] && x[1].includes('Picking')); if (g && !g[1].includes(T)) g[1].splice(g[1].indexOf('Picking') + 1, 0, T); } catch (e) {} };
add(NAV); if (typeof TABS !== 'undefined') add(TABS);
const blank = () => ({ so: '', item: '', qty: '' });
let rows = Array.from({ length: 8 }, blank), picker = '', lists = [], err = '';
const norm = v => String(v || '').trim().toUpperCase().replace(/^0+/, '');
const no = l => 'MPL-' + String(l.id).padStart(5, '0');
const boss = () => ['admin', 'superadmin'].includes(D.me.role);

async function fetchLists() {
  const r = await db.from('manual_picks').select('*').order('id', { ascending: false }).limit(50);
  err = r.error ? r.error.message : ''; lists = r.data || []; paintLists();
}
const grid = () => rows.map((r, i) => `<tr><td>${i + 1}</td>${['so', 'item', 'qty'].map(k =>
  `<td><input data-i="${i}" data-k="${k}" value="${esc(r[k])}" oninput="mpSet(this)" onpaste="mpPaste(event,this)"></td>`).join('')}</tr>`).join('');
function paintLists() {
  const el = $('mpl'); if (!el) return;
  if (err) return el.innerHTML = `<p class="hint">Run manual_pick.sql in Supabase. (${esc(err)})</p>`;
  el.innerHTML = lists.map(l => `<div class="urow"><div class="uhead"><b>${no(l)}</b> Picker: ${esc(l.picker)} ${badge(l.status)}
    <button class="sm" onclick="mpPrint(${l.id})">Print</button>
    ${l.status === 'open' ? `<button class="sm" onclick="mpPhoto(${l.id})">📷 Read photo (AI)</button><button class="sm" onclick="mpReview(${l.id})">Enter manually</button>` : ''}
    ${l.status === 'pending' ? `<button class="sm" onclick="mpReview(${l.id})">View</button>` + (boss() ? `<button class="sm primary" onclick="mpDecide(${l.id},true)">Approve</button><button class="sm danger" onclick="mpDecide(${l.id},false)">Reject</button>` : '') : ''}
    </div><div id="mpr${l.id}"></div></div>`).join('') || '<p class="hint">No pick lists yet.</p>';
}
function paint() {
  const m = PT || $('main');
  m.innerHTML = panel('Manual Picking', `<input placeholder="Picker name" value="${esc(picker)}" oninput="mpName(this.value)">
    <p class="hint">Copy SO, Item, Qty from Excel, click the first SO box and paste.</p>
    <div class="scroll"><table><tr><th>#</th><th>SO</th><th>Item</th><th>Qty</th></tr>${grid()}</table></div>
    <div class="btns"><button onclick="mpRow()">+ Rows</button><button onclick="mpClear()">Clear</button><button class="primary" onclick="mpGen()">Generate pick list</button></div>`)
    + panel('Pick lists', '<div id="mpl"></div>');
}
window.mpName = v => picker = v;
window.mpSet = el => rows[el.dataset.i][el.dataset.k] = el.value;
window.mpRow = () => { for (let i = 0; i < 5; i++) rows.push(blank()); paint(); paintLists(); };
window.mpClear = () => { rows = Array.from({ length: 8 }, blank); paint(); paintLists(); };
window.mpPaste = (e, el) => {
  const t = e.clipboardData.getData('text').replace(/\r/g, '').replace(/\n+$/, '');
  if (!/[\t\n]/.test(t)) return;
  e.preventDefault();
  const keys = ['so', 'item', 'qty'], c = keys.indexOf(el.dataset.k);
  t.split('\n').forEach((line, r) => {
    const i = +el.dataset.i + r; while (!rows[i]) rows.push(blank());
    line.split('\t').forEach((v, j) => { if (keys[c + j]) rows[i][keys[c + j]] = v.trim(); });
  });
  paint(); paintLists();
};
window.mpGen = async () => {
  if (!picker.trim()) return toast('Enter the picker name', 1);
  const want = rows.filter(r => r.so || r.item || r.qty);
  if (!want.length || want.some(r => !r.so || !r.item || !(+String(r.qty).replace(/,/g, '') > 0))) return toast('Every row needs SO, Item and Qty', 1);
  await fetchLists(); if (err) return toast(err, 1);
  const used = {}, lines = [], short = [];   // stock held by unfinished lists stays reserved
  lists.filter(l => l.status !== 'done').forEach(l => l.lines.forEach(x => { if (x.sid) used[x.sid] = (used[x.sid] || 0) + (l.status === 'pending' ? x.picked : x.plan); }));
  want.forEach(r => {
    let left = +String(r.qty).replace(/,/g, '');
    D.stock.filter(s => s.rack && s.bal > 0 && norm(s.so_no) === norm(r.so) && norm(s.item_no) === norm(r.item))
      .sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id).forEach(s => {
        const free = s.bal - (used[s.id] || 0), take = Math.min(left, free); if (take <= 0) return;
        used[s.id] = (used[s.id] || 0) + take; left -= take;
        lines.push({ so: r.so, item: r.item, sid: s.id, rack: s.rack, avail: free, plan: take, picked: 0 });
      });
    if (left > 0) { short.push(`${r.so}/${r.item}: ${left}`); lines.push({ so: r.so, item: r.item, sid: null, rack: 'NO STOCK', avail: 0, plan: left, picked: 0 }); }
  });
  if (!lines.some(x => x.sid)) return toast('No rack stock found for these rows', 1);
  lines.sort((a, b) => a.rack.localeCompare(b.rack, undefined, { numeric: true }));
  const { data, error } = await db.rpc('mp_create', { p_picker: picker.trim(), p_lines: lines });
  if (error) return toast(error.message, 1);
  rows = Array.from({ length: 8 }, blank); paint(); await fetchLists();
  toast(no({ id: data }) + ' created' + (short.length ? ' — short: ' + short.join(', ') : ''));
};
window.mpPrint = id => {
  const l = lists.find(x => x.id === id);
  printWin(no(l), `<h2>Pick list ${no(l)}</h2><p>Picker: <b>${esc(l.picker)}</b> — ${new Date(l.created_at).toLocaleString()}</p>
  <table><tr><th>#</th><th>Location</th><th>SO</th><th>Item</th><th>Available</th><th>To pick</th><th style="width:90px">Picked qty</th><th style="width:50px">✔</th></tr>${l.lines.map((x, i) =>
    `<tr style="height:34px"><td>${i + 1}</td><td><b>${esc(x.rack)}</b></td><td>${esc(x.so)}</td><td>${esc(x.item)}</td><td>${x.avail}</td><td>${x.plan}</td><td></td><td></td></tr>`).join('')}</table>`);
};
window.mpReview = (id, got) => {
  const l = lists.find(x => x.id === id), open = l.status === 'open';
  $('mpr' + id).innerHTML = `<div class="scroll"><table><tr><th>#</th><th>Location</th><th>SO / Item</th><th>To pick</th><th>Picked</th></tr>${l.lines.map((x, i) => {
    const g = got && got.find(r => +r.n === i + 1), v = !open ? x.picked : g && g.ticked ? (g.qty ?? '') : '';
    return `<tr><td>${i + 1}</td><td>${esc(x.rack)}</td><td>${esc(x.so)} / ${esc(x.item)}</td><td>${x.plan}</td><td><input type="number" min="0" id="mpq${id}_${i}" value="${esc(v)}" ${open && x.sid ? '' : 'disabled'}></td></tr>`;
  }).join('')}</table></div>${open ? `<button class="primary" onclick="mpSend(${id})">Send for approval</button><p class="hint">Check every qty against the paper. Blank = not picked.</p>` : ''}`;
};
window.mpPhoto = async id => {
  const f = await getImages(false); if (!f.length) return;
  try {
    toast('Reading photo…');
    const { data, error } = await db.functions.invoke('ai-picklist', { body: { listNo: no({ id }), image: await shrink(f[0], 2000) } });
    if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (x) {} throw new Error(m); }
    if (data.listNo && data.listNo !== no({ id })) throw new Error('This photo is of ' + data.listNo);
    mpReview(id, data.rows);
  } catch (e) { toast('AI read failed: ' + e.message, 1); }
};
window.mpSend = async id => {
  const l = lists.find(x => x.id === id);
  const q = l.lines.map((x, i) => +$(`mpq${id}_${i}`).value || 0);
  if (q.some((v, i) => v < 0 || !Number.isInteger(v) || v > l.lines[i].plan)) return toast('Picked qty must be between 0 and To pick', 1);
  if (!q.some(v => v > 0)) return toast('Enter at least one picked qty', 1);
  const { error } = await db.rpc('mp_submit', { p_id: id, p_qty: q });
  if (error) return toast(error.message, 1);
  toast('Sent for approval'); fetchLists();
};
window.mpDecide = async (id, ok) => {
  if (!confirm(ok ? 'Approve and reduce stock?' : 'Reject and send back to picker?')) return;
  if (await act('mp_decide', { p_id: id, p_ok: ok }) !== null) { toast(ok ? 'Stock reduced' : 'Rejected'); fetchLists(); }
};
const oShow = show;
show = t => { oShow(t); if (tab === T) { paint(); if (!PT) { paintLists(); fetchLists(); } } };
const oSoft = softPaint;
softPaint = () => tab === T ? undefined : oSoft();   // never wipe the sheet while typing
})();