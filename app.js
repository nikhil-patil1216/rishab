const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let me, tab, scanner;

const TABS = { Receive:['store'], Putaway:['store'], SO:['sales'], Assign:[], Picking:['picker'], Packing:['packer'],
  Reports:['store','sales','picker','packer'], Users:[] };
const can = t => me.role === 'admin' || TABS[t].includes(me.role);

async function start() {
  const { data:{ session } } = await db.auth.getSession();
  if (!session) {
    $('main').innerHTML = `<div class="box"><input id="em" type="email" placeholder="Email"><input id="pw" type="password" placeholder="Password">
      <button onclick="auth('signInWithPassword')">Login</button><button onclick="auth('signUp')">Naya account</button></div>`;
    return;
  }
  me = (await db.from('profiles').select().eq('id', session.user.id).single()).data;
  $('who').innerHTML = `${esc(me.email)} (${esc(me.role)}) <button onclick="logout()">Logout</button>`;
  if (me.role === 'pending') return $('main').innerHTML = '<div class="box">Admin se role approve karwao, phir page refresh karo.</div>';
  $('nav').innerHTML = Object.keys(TABS).filter(can).map(t => `<button onclick="show('${t}')">${t}</button>`).join('');
  show(Object.keys(TABS).find(can));
}
async function auth(fn) {
  const { error } = await db.auth[fn]({ email:$('em').value, password:$('pw').value });
  if (error) alert(error.message); else location.reload();
}
async function logout() { await db.auth.signOut(); location.reload(); }

async function rpc(fn, args) {
  const { error } = await db.rpc(fn, args);
  if (error) { alert(error.message); return false; }
  return true;
}
async function all(table, filter = q => q) {
  const { data, error } = await filter(db.from(table).select()).order(table === 'profiles' ? 'email' : 'id', { ascending:false }).limit(1000);
  if (error) alert(error.message);
  return data || [];
}
const table = (heads, rows) => rows.length
  ? `<table><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`
  : 'Abhi koi entry nahi hai.';
const field = (id, label, type = 'text') => `<input id="${id}" type="${type}" placeholder="${label}">`;
const cam = id => `<button onclick="scan('${id}')">📷 Scan</button>`;

async function scan(id) {
  $('cam').style.display = 'block';
  scanner = new Html5Qrcode('reader');
  try {
    await scanner.start({ facingMode:'environment' }, { fps:10, qrbox:250 }, async text => {
      await stopScan();
      // label format: MATERIAL|NAME|QTY (ya sirf material code)
      const [a, b, c] = text.split('|');
      $(id).value = a; $(id).dataset.scanned = 1;
      if (id === 'mat') { if (b) $('name').value = b; if (c) $('qty').value = c; }
    });
  } catch (e) { alert('Camera nahi khula: ' + e); stopScan(); }
}
async function stopScan() {
  $('cam').style.display = 'none';
  const s = scanner; scanner = null;
  if (s) try { await s.stop(); s.clear(); } catch (e) {}
}

async function show(t) {
  tab = t; const m = $('main');
  if (t === 'Receive') {
    m.innerHTML = `<div class="box">${field('mat','Material code')}${cam('mat')}${field('name','Material name')}${field('qty','Qty','number')}
      ${field('date','Date (khali = aaj)','date')}<button onclick="receive()">Pending putaway mein bhejo</button></div>`;
  } else if (t === 'Putaway') {
    const d = await all('stock', q => q.eq('status','PENDING_PUTAWAY'));
    m.innerHTML = `<div class="box">${table(['Material','Name','Qty','Date','Rack'], d.map(s => [esc(s.material), esc(s.name), s.qty, s.received_date,
      `${field('r'+s.id,'Rack')}${cam('r'+s.id)}<button onclick="putaway(${s.id})">Putaway</button>`]))}</div>`;
  } else if (t === 'SO') {
    const d = await all('so_lines');
    m.innerHTML = `<div class="box">Excel upload <input type="file" accept=".xlsx,.xls,.csv" onchange="excel(this)"><button onclick="template()">Template</button></div>
      <div class="box">${['so_no:SO no','item_no:Item no','material:Material','description:Description','order_qty:Order qty','virtual_qty:Virtual qty']
      .map(x => field(...x.split(':'))).join('')}<button onclick="addSO()">Save</button></div>
      <div class="box">${table(['SO/Item','Material','Description','Order','Picked','Pending','Virtual','Rack'],
      d.map(l => [esc(l.so_item), esc(l.material), esc(l.description), l.order_qty, l.picked, l.pending, l.virtual_qty, l.allocated > 0 ? 'Picking mein' : 'Stock nahi']))}</div>`;
  } else if (t === 'Assign') {
    const [d, users] = [await all('picks', q => q.in('status',['PENDING','ASSIGNED'])), await all('profiles', q => q.eq('role','picker'))];
    m.innerHTML = `<div class="box">${table(['SO/Item','Material','Rack','Qty','Picker'], d.map(p => [esc(p.so_item), esc(p.material), esc(p.rack), p.qty,
      `<select onchange="act('assign_pick',{p_id:${p.id},p_user:this.value})"><option value="" disabled selected>Choose</option>
      ${users.map(u => `<option value="${u.id}" ${u.id === p.picker ? 'selected' : ''}>${esc(u.email)}</option>`).join('')}</select>`]))}</div>`;
  } else if (t === 'Picking') {
    const d = await all('picks', q => me.role === 'admin' ? q.eq('status','ASSIGNED') : q.eq('status','ASSIGNED').eq('picker', me.id));
    m.innerHTML = `<div class="box">${table(['SO/Item','Material','Rack','Qty','Confirm'], d.map(p => [esc(p.so_item), esc(p.material), esc(p.rack), p.qty,
      `${field('r'+p.id,'Rack scan')}${cam('r'+p.id)}<button onclick="pick(${p.id})">Picked, submit</button>`]))}</div>`;
  } else if (t === 'Packing') {
    const d = await all('picks', q => q.eq('status','PICKED'));
    m.innerHTML = `<div class="box">${table(['SO/Item','Material','Qty','Picker',''], d.map(p => [esc(p.so_item), esc(p.material), p.qty, esc(p.picker_email),
      `<button onclick="act('pack_done',{p_id:${p.id}})">Packed</button>`]))}</div>`;
  } else if (t === 'Users') {
    const d = await all('profiles');
    m.innerHTML = `<div class="box">${table(['Email','Role'], d.map(u => [esc(u.email),
      `<select onchange="act('set_role',{p_user:'${u.id}',p_role:this.value})">${['pending','admin','store','sales','picker','packer']
      .map(r => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select>`]))}</div>`;
  } else {
    m.innerHTML = `<div class="box">Excel download: ${[['stock','Stock / Putaway'],['so_lines','SO pending'],['picks','Picking / Packing'],['logs','Full history']]
      .map(([k,n]) => `<button onclick="report('${k}')">${n}</button>`).join('')}</div>`;
  }
}
async function act(fn, args) { if (await rpc(fn, args)) show(tab); }
function receive() {
  if (!$('mat').value || !(+$('qty').value > 0)) return alert('Material aur qty daalo');
  act('receive', { p_material:$('mat').value, p_name:$('name').value, p_qty:+$('qty').value,
    p_date:$('date').value || null, p_mode:$('mat').dataset.scanned ? 'SCAN' : 'MANUAL' });
}
const putaway = id => act('putaway', { p_id:id, p_rack:$('r'+id).value });
const pick = id => act('pick_done', { p_id:id, p_rack:$('r'+id).value });

const COLS = ['so_no','item_no','material','description','order_qty','virtual_qty'];
function addSO() {
  const row = Object.fromEntries(COLS.map(c => [c, $(c).value.trim()]));
  if (!row.so_no || !row.item_no || !row.material || !(+row.order_qty > 0)) return alert('SO, item, material, qty zaroori hai');
  act('upload_so', { p_rows:[row] });
}
async function excel(input) {
  const wb = XLSX.read(await input.files[0].arrayBuffer());
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval:'', raw:false });
  const bad = rows.findIndex(r => !r.so_no || !r.item_no || !r.material || !(Number(r.order_qty) > 0));
  if (!rows.length || bad >= 0) return alert(rows.length ? 'Excel row ' + (bad + 2) + ' galat hai' : 'Excel khali hai');
  if (await rpc('upload_so', { p_rows:rows })) { alert(rows.length + ' lines upload ho gayi'); show('SO'); }
}
function save(rows, name) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Data');
  XLSX.writeFile(wb, name + '.xlsx');
}
const template = () => save([COLS], 'SO_template');
async function report(t) {
  const d = await all(t);
  if (!d.length) return alert('Data nahi hai');
  save([Object.keys(d[0]), ...d.map(Object.values)], t + '_report');
}
start();
