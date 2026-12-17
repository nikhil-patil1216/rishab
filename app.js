const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const mail = u => u.trim().toLowerCase() + '@fgwms.app';
let D, tab = 'Home', scanner;
const TABS = { Home:['store','sales','picker','packer'], Inbound:['store'], Putaway:['store'], Stock:['store'], 'Sales Order':['sales'],
  Assign:[], Picking:['picker'], Packing:['packer'], Reports:['store','sales','picker','packer'], Users:[] };
const isAdmin = () => ['admin','superadmin'].includes(D.me.role);
const can = t => t === 'Users' ? D.me.role === 'superadmin' : isAdmin() || TABS[t].includes(D.me.role);

async function load() {
  const { data:{ session } } = await db.auth.getSession();
  if (!session) return $('main').innerHTML = `<div class="panel login"><div class="bar">NIRAX EWMS: Log On</div><div class="body">
    <h3>Extended Warehouse Management</h3><input id="u" placeholder="User ID"><input id="p" type="password" placeholder="Password" onkeydown="if(event.key==='Enter')login()">
    <button class="primary" onclick="login()">Log On</button><p>Account nahi hai? Admin se banwao.</p></div></div>`;
  const { data, error } = await db.rpc('w_data');
  if (error) return alert(error.message);
  D = data;
  $('who').innerHTML = `${esc(D.me?.uid)} (${esc(D.me?.role)}) <button onclick="password()">Password</button><button onclick="logout()">Logout</button>`;
  if (!D.me || D.me.role === 'pending') return $('main').innerHTML = 'Super admin se role lo.';
  show(tab);
}
async function login() {
  const { error } = await db.auth.signInWithPassword({ email:mail($('u').value), password:$('p').value });
  if (error) alert(error.message); else load();
}
async function logout() { await db.auth.signOut(); location.reload(); }
async function password() {
  const p = prompt('Naya password (kam se kam 8 characters)');
  if (!p) return;
  if (p.length < 8) return alert('Password chhota hai');
  const { error } = await db.auth.updateUser({ password:p }); alert(error ? error.message : 'Password badal gaya');
}
async function act(fn, args) {
  const { error } = await db.rpc(fn, args);
  if (error) return alert(error.message);
  await load(); return true;
}
const table = (h, r) => r.length ? `<table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${r.map(c => `<tr>${c.map(x => `<td>${x ?? ''}</td>`).join('')}</tr>`).join('')}</table>` : 'Koi entry nahi.';
const panel = (title, html) => `<div class="panel"><div class="bar">${title}</div><div class="body">${html}</div></div>`;
const cam = id => `<button onclick="scan('${id}')">📷</button>`;
const key = x => esc(x.so_no + '/' + x.item_no);
const state = p => !p.approved ? 'Admin approval pending' : p.picked < p.qty ? (p.picker ? 'Picking pending' : 'Assign pending') : p.packed < p.picked ? 'Packing pending' : 'Packed';
function soStatus(o) {
  const ps = D.picks.filter(p => p.so_id === o.id), got = ps.reduce((a, p) => a + p.qty, 0);
  const s = [...new Set(ps.map(state))].join(', ');
  return !got ? 'Stock nahi' : got < o.need ? `${s} (${o.need - got} short)` : s;
}

function show(t) {
  tab = can(t) ? t : 'Home';
  $('nav').innerHTML = Object.keys(TABS).filter(can).map(x => `<button class="${x === tab ? 'on' : ''}" onclick="show('${x}')">${x}</button>`).join('');
  const m = $('main'), pend = D.stock.filter(s => !s.rack);
  if (tab === 'Home') {
    const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
    m.innerHTML = `<div class="tiles">${[['Total stock', sum(D.stock, s => s.bal)], ['Putaway pending', pend.length], ['SO lines', D.so.length],
      ['Picking pending', D.picks.filter(p => p.picked < p.qty).length], ['Packing pending', D.picks.filter(p => p.packed < p.picked).length]]
      .map(([n, v]) => `<div class="tile">${n}<b>${v}</b></div>`).join('')}</div>`;
  } else if (tab === 'Inbound' || tab === 'Stock') {
    const stock = tab === 'Stock';
    m.innerHTML = panel(stock ? 'Stock add karo (rack ke saath)' : 'Goods receipt (date auto)', `<table id="sheet"><tr><th>SO no</th><th>Item no</th><th>Qty</th>${stock ? '<th>Rack</th>' : ''}</tr></table>
      <button onclick="addRow()">+ Row</button><button class="primary" onclick="saveSheet()">Save</button>
      ${stock ? '<p>Excel: <input type="file" accept=".xlsx,.xls,.csv" onchange="excel(this,\'w_receive\')"><button onclick="save([[\'SO\',\'Item\',\'Qty\',\'Rack\']],\'stock_format\')">Format</button></p>' : ''}`)
      + (stock ? panel('Stock', table(['SO/Item','Received','Balance','Rack','Date'], D.stock.map(s => [key(s), s.qty, s.bal, esc(s.rack || 'Putaway pending'), s.d]))) : '');
    addRow();
  } else if (tab === 'Putaway') {
    m.innerHTML = panel('Putaway', table(['SO/Item','Qty','Date','Rack'], pend.map(s => [key(s), s.bal, s.d,
      `<input id="r${s.id}" placeholder="Rack">${cam('r' + s.id)}<button onclick="act('w_putaway',{p:${s.id},p_rack:$('r${s.id}').value})">Putaway</button>`])));
  } else if (tab === 'Sales Order') {
    m.innerHTML = panel('SO upload', `<input type="file" accept=".xlsx,.xls,.csv" onchange="excel(this,'w_upload')"><p><input id="so" placeholder="SO no"><input id="it" placeholder="Item no"><input id="q" type="number" placeholder="Virtual qty">
      <button class="primary" onclick="act('w_upload',{p:[{so:$('so').value,item:$('it').value,qty:+$('q').value}]})">Save</button></p>`)
      + panel('Order status', `<input placeholder="SO search" oninput="find(this.value)">` + table(['SO/Item','Virtual qty','Status','Date'], D.so.map(o => [key(o), o.need, soStatus(o), o.d])));
  } else if (tab === 'Assign') {
    const pickers = D.users.filter(u => u.role === 'picker');
    m.innerHTML = panel('Picker assign / approve', table(['SO/Item','Qty','Rack','Status','Picker'], D.picks.filter(p => p.picked < p.qty).map(p => [key(p), p.qty - p.picked, esc(p.rack || 'Putaway mein'), state(p),
      `<select onchange="act('w_assign',{p:${p.id},p_user:this.value})"><option value="" disabled selected>${p.approved ? 'Choose' : 'Approve + assign'}</option>${pickers.map(u => `<option value="${u.id}" ${u.id === p.picker ? 'selected' : ''}>${esc(u.uid)}</option>`).join('')}</select>`])));
  } else if (tab === 'Picking') {
    m.innerHTML = panel('Picking', table(['SO/Item','Rack','Pending','Confirm'], D.picks.filter(p => p.approved && p.picked < p.qty && (isAdmin() || p.picker === D.me.id)).map(p => [key(p), esc(p.rack || 'Putaway area'), p.qty - p.picked,
      `<input id="k${p.id}" placeholder="Rack scan">${cam('k' + p.id)}<input id="n${p.id}" type="number" placeholder="Pick qty" style="width:90px"><button onclick="act('w_pick',{p:${p.id},p_rack:$('k${p.id}').value,p_qty:+$('n${p.id}').value})">Submit</button>`])));
  } else if (tab === 'Packing') {
    m.innerHTML = panel('Packing', table(['SO/Item','Qty',''], D.picks.filter(p => p.packed < p.picked).map(p => [key(p), p.picked - p.packed, `<button onclick="act('w_pack',{p:${p.id}})">Packed</button>`])));
  } else if (tab === 'Reports') {
    m.innerHTML = panel('Date wise report', `From <input id="f" type="date" onchange="report()"> To <input id="to" type="date" onchange="report()">
      <select id="ty" onchange="report()"><option>All</option><option>RECEIVED</option><option>PUTAWAY</option><option>SO ENTRY</option><option>PICKED</option><option>PACKED</option><option>SO STATUS</option></select>
      <button class="primary" onclick="save(rep,'report')">Excel download</button><div id="out"></div>`);
    report();
  } else if (tab === 'Users') {
    m.innerHTML = panel('Naya user', `<input id="nu" placeholder="User ID"><input id="np" type="password" placeholder="Password (8+)"><select id="nr">${roles()}</select><button class="primary" onclick="newUser()">Banao</button>`)
      + panel('Users', table(['User','Role'], D.users.map(u => [esc(u.uid), u.role === 'superadmin' ? u.role : `<select onchange="act('w_role',{p:'${u.id}',p_role:this.value})">${roles(u.role)}</select>`])));
  }
}
const roles = sel => ['store','sales','picker','packer','admin','pending'].map(r => `<option ${r === sel ? 'selected' : ''}>${r}</option>`).join('');
const find = v => document.querySelectorAll('.panel:last-child tr').forEach((r, i) => r.hidden = i > 0 && !r.cells[0].textContent.includes(v.trim().toUpperCase()));
let rep = [], n = 0;
function report() {
  const f = $('f').value, t = $('to').value, ty = $('ty').value, inDate = x => (!f || x.d >= f) && (!t || x.d <= t);
  rep = ty === 'SO STATUS' ? [['Date','SO','Item','Virtual qty','Status'], ...D.so.filter(inDate).map(o => [o.d, o.so_no, o.item_no, o.need, soStatus(o)])]
    : [['Date','Time','Action','SO','Item','Qty','Rack','User'], ...D.log.filter(x => inDate(x) && (ty === 'All' || x.action === ty)).map(x => [x.d, new Date(x.at).toLocaleTimeString('en-IN'), x.action, x.so_no, x.item_no, x.qty, x.rack, x.uid])];
  $('out').innerHTML = table(rep[0], rep.slice(1).map(r => r.map(esc)));
}
function addRow() {
  const i = ++n, r = $('sheet').insertRow();
  r.innerHTML = `<td><input id="s${i}">${cam('s' + i)}</td><td><input id="i${i}"></td><td><input id="c${i}" type="number" style="width:80px"></td>${tab === 'Stock' ? `<td><input id="x${i}">${cam('x' + i)}</td>` : ''}`;
  r.dataset.n = i;
}
async function saveSheet() {
  const p = [...$('sheet').rows].slice(1).map(r => r.dataset.n).filter(i => $('s' + i).value).map(i => ({ so:$('s' + i).value, item:$('i' + i).value, qty:+$('c' + i).value, rack:$('x' + i)?.value || '' }));
  if (p.length && await act('w_receive', { p })) alert(p.length + ' entry save ho gayi');
}
async function excel(input, fn) {
  const wb = XLSX.read(await input.files[0].arrayBuffer());
  const p = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval:'', raw:false }).map(row => {
    const get = re => { const k = Object.keys(row).find(k => re.test(k.replace(/\s+/g, ' ').trim())); return k ? String(row[k]).trim() : ''; };
    return { so:get(/^(sales ?ord|so\b)/i), item:get(/^item/i), rack:get(/^rack/i), qty:Math.round(+get(fn === 'w_upload' ? /^virtual/i : /^qty/i).replace(/,/g, '')) };
  }).filter(r => r.so);
  if (!p.length) return alert('SO column nahi mila. Headings pehli row mein rakho.');
  if (await act(fn, { p })) alert(p.length + ' lines process ho gayi (duplicate SO/item skip hote hain)');
}
function save(rows, name) {
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Data'); XLSX.writeFile(wb, name + '.xlsx');
}
async function newUser() {
  const id = $('nu').value, pw = $('np').value, role = $('nr').value;
  if (!/^[a-z0-9._-]+$/i.test(id) || pw.length < 8) return alert('User ID bina space, password 8+ characters');
  const tmp = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth:{ persistSession:false, autoRefreshToken:false, storageKey:'tmp' } });
  const { data, error } = await tmp.auth.signUp({ email:mail(id), password:pw });
  if (error) return alert(error.message);
  if (await act('w_role', { p:data.user.id, p_role:role })) alert('User ban gaya');
}
async function scan(id) {
  $('cam').style.display = 'block'; scanner = new Html5Qrcode('reader');
  try {
    await scanner.start({ facingMode:'environment' }, { fps:10, qrbox:250 }, async text => {
      if (!scanner) return;
      await stopScan();
      // label: SO/ITEM ya SO|ITEM|QTY
      const [a, b, c] = text.split(/[\/|]/);
      $(id).value = a;
      if (id[0] === 's') { const i = id.slice(1); if (b) $('i' + i).value = b; if (c) $('c' + i).value = c; }
    });
  } catch (e) { alert('Camera nahi khula: ' + e); stopScan(); }
}
async function stopScan() {
  $('cam').style.display = 'none'; const s = scanner; scanner = null;
  if (s) try { await s.stop(); s.clear(); } catch (e) {}
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
load();
