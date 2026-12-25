/* ============================================================
   NIRAX EWMS v7 — app.js
   - Real-time live data (any change shows instantly for everyone)
   - Module-wise permissions (users only see what they are allowed to)
   - Stock search
   - Delete with approval (everywhere)
   - Inbound: by SO/Item OR by Material (scan option)
   - v9: Picking capped to stock (short pick keeps the rest pending), Putaway qty (partial putaway), Partial option removed, Back = Unassign
   - v10: mobile card tables, progress bars, table Excel export, rack master (racks table), icons
   - v11: dark mode, dashboard chart, scan->qty cursor, pick list + QR labels, FIFO tip, picker report, notifications, offline queue, putaway reverse, login animation
   - 1 user = 1 device login (v8: second device is refused, first device is never kicked)
   - v7: whole UI in simple English,
         fixed: a new row was being added automatically on live refresh
   ============================================================ */
const LIBS = { xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', qr: 'https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js' };
const _lp = {};
const lib = k => _lp[k] || (_lp[k] = new Promise((ok, no) => { const e = document.createElement('script'); e.src = LIBS[k]; e.onload = ok; e.onerror = () => { delete _lp[k]; no(new Error('Library failed to load — check your internet')); }; document.head.appendChild(e); }));
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const mail = u => u.trim().toLowerCase() + '@fgwms.app';

let PT = null, soft = false;
let PR = { hold: [], out: [], err: '' }, prCh;
let D, tab = 'Home', scanner, liveCh, liveTO, myTag, claimed = false;
let ibMode = 'so', stMode = 'so', stockQ = '', soQ = '', pwQ = '';

const ICON = { Home:'🏠', Inbound:'🚚', Putaway:'📥', Stock:'🗃️', 'Sales Order':'🧾', Assign:'📋', Picking:'🛒', Packing:'📦', Production:'🏭', Approvals:'✅', 'Recycle Bin':'♻️', Reports:'📊', Users:'👥' };
/* SAP-style line icons (inline SVG) */
const SVGP = {
  'Home':'<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  'Inbound':'<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  'Putaway':'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  'Stock':'<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  'Sales Order':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  'Assign':'<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>',
  'Picking':'<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
  'Packing':'<line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  'Production':'<path d="M2 20h20V9l-6 4V9l-6 4V4H2z"/>',
  'Approvals':'<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  'Recycle Bin':'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  'Reports':'<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  'Users':'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  edit:'<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
  camera:'<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  key:'<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
  power:'<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/>',
  user:'<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'
};
const ico = (n, z = 18) => `<svg class="ic" viewBox="0 0 24 24" width="${z}" height="${z}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${SVGP[n] || ''}</svg>`;
const PERMS = ['Home','Inbound','Putaway','Stock','Sales Order','Assign','Picking','Packing','Production','Approvals','Recycle Bin','Reports'];

const isAdmin = () => ['admin','superadmin'].includes(D.me.role);
const isBoss = () => ['admin','superadmin','store'].includes(D.me.role);
// button-level permissions (saved in the perms array as 'Module:Button')
const ACT_PERMS = { 'Stock':['Add','Edit','Delete'], 'Putaway':['Delete'], 'Sales Order':['Delete'], 'Assign':['Delete'],
  'Picking':['Back','Reverse','Delete'], 'Packing':['Delete'] };
const canDo = k => D.me.role === 'superadmin' || (D.me.perms || []).includes(k);
const can = t => t === 'Home' ? true : t === 'Users' ? D.me.role === 'superadmin'
  : D.me.role === 'superadmin' || (D.me.perms || []).includes(t);

/* ---------------- login / session / live ---------------- */
async function load() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return loginScreen();
  if (!D) { try { const c = JSON.parse(localStorage.getItem('ewms_c') || 'null');
    if (c && c.uid === session.user.id && c.d && c.d.me && c.d.me.role !== 'pending') { D = c.d; show(tab); } } catch (e) {} }   // show the old data instantly
  myTag = localStorage.getItem('ewms_dev');
  if (!myTag) {
    myTag = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'd' + Date.now() + Math.random().toString(36).slice(2);
    localStorage.setItem('ewms_dev', myTag);
  }
  const claimP = claimed ? null : db.rpc('w_claim', { p: myTag }).then(r => r, e => ({ error: e }));   // device check runs together with the data load
  const [main, rk] = await Promise.all([db.rpc('w_data'), db.from('racks').select('code').then(r => r, () => ({}))]);
  const { data, error } = main;
  if (error) { toast(error.message, 1); return; }
  D = data;
  if (!D.me) return $('main').innerHTML = panel('User pending', '<p class="hint">Your user record was not found. Ask the super admin to create your role.</p>');
  if (!D.me.role || D.me.role === 'pending') return $('main').innerHTML = panel('Approval pending', '<p class="hint">Ask the super admin for a role — no modules will show until then.</p>');

  if (!Array.isArray(D.sc) || !Array.isArray(D.dels) || !Array.isArray(D.me.perms))
    toast('⚠ Run the new database.sql in Supabase — otherwise the new features will not work', 1);
  D.sc = Array.isArray(D.sc) ? D.sc : [];
  D.dels = Array.isArray(D.dels) ? D.dels : [];
  D.users = Array.isArray(D.users) ? D.users : [];
  D.stock = Array.isArray(D.stock) ? D.stock : [];
  D.so = Array.isArray(D.so) ? D.so : [];
  D.picks = Array.isArray(D.picks) ? D.picks : [];
  D.racks = rk && Array.isArray(rk.data) && rk.data.length ? rk.data.map(r => String(r.code).trim().toUpperCase()) : null;   // null = rack master not set up -> no check
  D.log = Array.isArray(D.log) ? D.log : [];
  D.trash = Array.isArray(D.trash) ? D.trash : [];
  if (!Array.isArray(D.me.perms)) D.me.perms = [];
  try { localStorage.setItem('ewms_c', JSON.stringify({ uid: session.user.id, d: { ...D, log: D.log.slice(0, 200) } })); } catch (e) {}

  // 1 user = 1 device: the FIRST device keeps the login, a second device is refused (nobody gets kicked)
  if (claimP) {
    const r = await claimP;
    if (r.error) toast('⚠ Run the new session SQL in Supabase (w_claim) — device lock is not active', 1);
    else if (r.data === 'busy') return busy();
    else claimed = true;
  }
  startBeat();
  await prodLoad();

  goLive();
  if (soft) { soft = false; softPaint(); } else show(tab);
  const lp = $('livepill'); if (lp) lp.classList.remove('show');
}

async function kick() {
  toast('Your user record was removed — please contact the admin', 1);
  try { await db.auth.signOut({ scope: 'local' }); } catch (e) {}
  setTimeout(() => location.reload(), 900);
}
// this user is already logged in on another device -> the NEW device is refused, the old one stays logged in
async function busy() {
  localStorage.removeItem('ewms_c'); claimed = false;
  try { await db.auth.signOut({ scope: 'local' }); } catch (e) {}   // local only: never touches the other device
  loginScreen('This user ID is already logged in on another device. Log out there first (or wait ~3 minutes after closing it), then try again.');
  toast('Already logged in on another device', 1);
}
let beatT;
function startBeat() {
  if (beatT) return;
  beatT = setInterval(async () => {
    if (!D || !D.me || !claimed || document.hidden) return;
    const r = await db.rpc('w_claim', { p: myTag });
    if (!r.error && r.data === 'busy') { clearInterval(beatT); beatT = null; busy(); }
  }, 30000);
}

function setStatus(ok){ const d=$('dot'),t=$('st'); if(d){ d.className=ok?'':'off'; t.textContent=ok?'Live • Ready':'Offline — reconnecting…'; } }
let wasSub = false;
function goLive() {
  if (liveCh) return;
  const c = db.channel('ewms-live');
  ['users','stock','so','picks','dels','log'].forEach(t =>
    c.on('postgres_changes', { event: '*', schema: 'public', table: t }, x => onChange(t, x)));
  c.subscribe(st => {
    setStatus(st === 'SUBSCRIBED');
    if (st === 'SUBSCRIBED') { if (wasSub && D) load(); wasSub = true; }   // sync data after a reconnect
  });
  liveCh = c;
}
// another user's change is patched into local data -> the screen updates without a full reload (FAST)
function onChange(t, x) {
  if (!D) return;
  if (t === 'users' && x.eventType === 'DELETE' && x.old && x.old.id === D.me.id) return kick();
  if (t === 'users' && x.new && x.new.id === D.me.id) {
    if (x.new.role !== D.me.role || JSON.stringify(x.new.perms) !== JSON.stringify(D.me.perms)) return load();
  }
  const arr = D[t]; if (!Array.isArray(arr)) return;
  const id = (x.new && x.new.id) || (x.old && x.old.id);
  const i = arr.findIndex(r => r.id === id);
  if (x.eventType === 'DELETE') { if (i > -1) arr.splice(i, 1); }
  else if (i > -1) arr[i] = x.new; else arr.unshift(x.new);
  repaintSoon();
}
let repTO;
function repaintSoon() { clearTimeout(repTO); repTO = setTimeout(softPaint, 60); }
// repaints the screen without disturbing forms / typing: only panels the user is not working in are replaced
function softPaint() {
  const cm = $('cam'); if (cm && cm.style.display === 'block') return $('livepill').classList.add('show');
  if (!D || !D.me) return;
  const m = $('main'), act = document.activeElement, aid = act && act.id, sel = act && act.selectionStart != null ? [act.selectionStart, act.selectionEnd] : null;
  PT = document.createElement('div'); show(tab); const nw = PT; PT = null;
  if (m.children.length !== nw.children.length || m.querySelector('.login-wrap')) { m.innerHTML = nw.innerHTML; return; }
  [...m.children].forEach((old, i) => {
    const neu = nw.children[i];
    const filling = old.querySelector('#sheet') && [...old.querySelectorAll('#sheet input')].some(x => x.value);   // entry form has data
    const typing = act && old.contains(act) && !aid;                                                             // input without id (table search etc.)
    const dirty = [...old.querySelectorAll('input')].some(x => x.type !== 'file' && x.type !== 'checkbox' && x.id !== 'ssq' && x.id !== 'spsq' && x.value !== x.defaultValue);   // e.g. picker typed a rack / qty
    if (filling || typing || dirty || old.querySelector('#sheet')) return;
    if (swapList(old, neu)) return;
    if (old.innerHTML !== neu.innerHTML) old.replaceWith(neu);
  });
  if (aid && act !== document.activeElement) { const el = $(aid); if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch (e) {} } }
  const lp = $('livepill'); if (lp) lp.classList.remove('show');
}
function cmdGo(e) {
  if (e.key !== 'Enter' || !D || !D.me) return;
  const q = e.target.value.trim().toLowerCase(), t = Object.keys(ICON).filter(can).find(x => x.toLowerCase() === q) || Object.keys(ICON).filter(can).find(x => x.toLowerCase().includes(q));
  if (t) { e.target.value = ''; show(t); } else toast('No such module found', 1);
}
function tfilter(i) {
  const box = i.closest('.alv'), q = box.querySelector('.tq').value.toUpperCase(), col = +box.querySelector('.tcol').value, rows = box.querySelectorAll('tbody tr'); let n = 0;
  rows.forEach(r => { const ok = !q || (col < 0 ? r.textContent : (r.cells[col + 1] || r).textContent).toUpperCase().includes(q); r.style.display = ok ? '' : 'none'; if (ok) n++; });
  box.querySelector('.cnt').textContent = n + ' / ' + rows.length + ' rows';
}
function tsort(th) {
  const tb = th.closest('table'), body = tb.tBodies[0], idx = th.cellIndex, dir = th.classList.contains('asc') ? -1 : 1;
  tb.querySelectorAll('th').forEach(h => h.classList.remove('asc', 'desc')); th.classList.add(dir > 0 ? 'asc' : 'desc');
  const v = r => r.cells[idx].textContent.trim(), num = x => x !== '' && !isNaN(x.replace(/,/g, ''));
  [...body.rows].sort((p, q) => { const a = v(p), b = v(q); return (num(a) && num(b) ? a.replace(/,/g,'') - b.replace(/,/g,'') : a.localeCompare(b, undefined, { numeric: true })) * dir; })
    .forEach((r, i) => { body.appendChild(r); r.cells[0].textContent = i + 1; });
}

function refreshSoon() {
  clearTimeout(liveTO);
  liveTO = setTimeout(() => { soft = true; load(); }, 300);
}
setInterval(() => { if (D && D.me && !document.hidden) refreshSoon(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && D && D.me) refreshSoon(); });
window.addEventListener('focus', () => { if (D && D.me) refreshSoon(); });   // a kicked device notices as soon as someone comes back to it

async function login() {
  const b = document.querySelector('.lf button.primary');
  if (b) { if (b.disabled) return; b.disabled = true; b.textContent = 'Logging in…'; }
  const { error } = await db.auth.signInWithPassword({ email: mail($('u').value), password: $('p').value });
  if (error) { toast(error.message, 1); if (b) { b.disabled = false; b.textContent = '✔ Log On'; } }
  else { claimed = false; await load(); }
}
async function logout() {
  const tag = myTag || localStorage.getItem('ewms_dev');
  localStorage.removeItem('ewms_c');
  const rel = db.rpc('w_release', { p: tag }).then(() => {}, () => {});   // free this user for other devices (in background)
  loginScreen();                                                          // login screen shows instantly
  await Promise.race([rel, new Promise(r => setTimeout(r, 2500))]);       // wait max 2.5 sec for release
  try { await db.auth.signOut({ scope: 'local' }); } catch (e) {}
}
async function password() {
  const p = prompt('New password (at least 8 characters)');
  if (!p) return;
  if (p.length < 8) return toast('Password is too short — use 8+ characters', 1);
  const { error } = await db.auth.updateUser({ password: p });
  toast(error ? error.message : 'Password changed', !!error);
}
const inflight = new Set();
async function act(fn, args) {
  if (!navigator.onLine) { toast('No internet — check your connection and try again', 1); return null; }
  const k = fn + JSON.stringify(args);
  if (inflight.has(k)) return null;                 // ignore double tap / double click
  inflight.add(k);
  try {
    const { data, error } = await db.rpc(fn, args);
    if (error) { toast(error.message, 1); return null; }
    await load();
    return data ?? true;
  } finally { inflight.delete(k); }
}
function loginScreen(msg) {
  D = null; tab = 'Home'; claimed = false;
  if (beatT) { clearInterval(beatT); beatT = null; }
  if (liveCh) { try { liveCh.unsubscribe(); } catch (e) {} liveCh = null; }
  $('who').innerHTML = ''; $('nav').innerHTML = ''; document.body.classList.add('nologin');
  $('main').innerHTML = `<div class="login-wrap"><div class="login-card">
    <div class="lt">NIRAX EWMS — Log On</div>
    <div class="lh"><img src="logo.png" alt="N"><div><h1>Extended Warehouse Management</h1><p>NIRAX EWMS</p></div></div>
    <div class="lf"><label>Client<input value="100" readonly></label>
    <label>User<input id="u" autocomplete="username"></label>
    <label>Password<input id="p" type="password" autocomplete="current-password" onkeydown="if(event.key==='Enter')login()"></label>
    <button class="primary" style="margin:8px 0 0 90px" onclick="login()">✔ Log On</button>
    ${msg ? `<p class="hint" style="color:var(--red);font-weight:700">${esc(msg)}</p>` : ''}<p class="hint">No account? Ask your admin to create one.</p></div></div></div>`;
}

/* ---------------- small helpers ---------------- */
const panel = (title, html) => `<section class="panel"><div class="bar">${title}</div><div class="body">${html}</div></section>`;
const cam = id => `<button class="sm" title="Scan" onclick="scan('${id}')">${ico('camera', 14)}</button>`;
const key = x => esc(x.mat ? `${x.mat} • ${x.stkno || ''}` : `${x.so_no || ''}/${x.item_no || ''}`);
// real rack for picking: from the stock table (where putaway was done)
const rackInfo = p => {   // rack names only (no qty)
  const st = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0);
  if (!st.length) return p.rack ? esc(p.rack) : badge('Stock not found');
  const put = st.filter(s => s.rack);
  if (!put.length) return badge('Putaway pending');
  return [...new Set(put.map(s => s.rack))].map(r => `<b>${esc(r)}</b>`).join(', ') + (st.length > put.length ? ' ' + badge('Putaway pending') : '');
};
const inPutaway = p => D.stock.some(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0 && !s.rack);
// putaway-area stock can be picked only after an approved 'putpick' request for that pick task
const putDel = (p, st) => D.dels.some(d => d.kind === 'putpick' && d.status === st && (d.row_id != null ? +d.row_id === p.id : String(d.info).startsWith('Putaway pick: ' + p.so_no + '/' + p.item_no + ' (')));
const putNote = (p, q) => putDel(p, 'pending')
  ? `<span class="hint" style="color:#b45309;font-weight:700">📥 ${q} qty is in the Putaway area — approval is pending, picking is possible after approval</span>`
  : `<span class="hint" style="color:#b45309;font-weight:700">📥 ${q} qty is in the Putaway area — send an approval request first, picking is possible only after approval <button class="warn sm" onclick="putAsk(${p.id})">📨 Send approval</button></span>`;
// stock picture for one pick task: SO qty, stock found (in racks), and what is locked by other tasks of the same SO/item
function pickStock(p) {
  const so = D.so.find(o => o.id === p.so_id);
  const rows = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0);
  const racked = rows.filter(s => s.rack).reduce((a, s) => a + s.bal, 0), inPut = rows.filter(s => !s.rack).reduce((a, s) => a + s.bal, 0);
  const okPut = putDel(p, 'done'), found = racked + (okPut ? inPut : 0);   // putaway stock counts only after the putaway-pick approval
  const lock = [];
  D.picks.filter(x => x.id !== p.id && x.so_no === p.so_no && x.item_no === p.item_no && x.picked < x.qty)
    .forEach(x => lock.push(`Pick task (${x.picker ? uname(x.picker) : 'unassigned'}): ${x.qty - x.picked}`));
  return { soQty: so ? so.need : p.qty, found, racked, inPut, putLocked: okPut ? 0 : inPut, lock: lock.length ? lock.join('<br>') : '—' };
}
const prog = (a, b) => `<span class="pbar" title="${a}/${b}"><i style="width:${b ? Math.min(100, a / b * 100) : 0}%"></i></span><small>${a}/${b}</small>`;
const rackOk = r => !D.racks || !String(r || '').trim() || D.racks.includes(String(r).trim().toUpperCase());
function tExport(b) {
  const t = b.closest('.alv').querySelector('table');
  const rows = [...t.rows].filter(r => r.style.display !== 'none').map(r => [...r.cells].slice(1).map(c => c.textContent.trim()));
  save({ Data: rows }, 'nirax_' + tab.replace(/\s/g, '_') + '_' + new Date().toISOString().slice(0, 10));
}
async function rackAdd() {
  const v = prompt('Rack codes (comma separated), e.g. A-01, A-02, B-01'); if (!v) return;
  const rows = [...new Set(v.split(',').map(x => x.trim().toUpperCase()).filter(Boolean))].map(code => ({ code }));
  const { error } = await db.from('racks').upsert(rows, { onConflict: 'code' });
  if (error) return toast(error.message, 1);
  toast(rows.length + ' rack(s) saved'); load();
}
const delBtn = (t, id) => !canDo(tab + ':Delete') ? '' : `<button class="sm danger" title="Delete request (needs approval)" onclick="delReq('${t}',${id})">${ico('trash', 14)}</button>`;
const uname = id => { const u = (D.users || []).find(x => x.id === id); return u ? esc(u.uid) : '—'; };
const fmtT = t => t ? esc(String(t).slice(0, 16).replace('T', ' ')) : '—';
const badge = t => {
  const c = /reject|not found|no stock/i.test(t) ? 'red' : /deleted|packed/i.test(t) ? 'green' : /packing|putaway/i.test(t) ? 'violet'
    : /picking|assign|approval|pending/i.test(t) ? 'amber' : 'blue';
  return `<span class="badge b-${c}">${esc(t)}</span>`;
};
const table = (h, r) => r.length
  ? `<div class="alv"><div class="alvbar"><select class="vsel"><option>Standard</option></select><button class="ib2" title="Export to Excel" onclick="tExport(this)">💾</button><input class="tq" placeholder="Search" oninput="tfilter(this)"><select class="tcol" onchange="tfilter(this)"><option value="-1">All columns</option>${h.map((x, i) => `<option value="${i}">${String(x).replace(/<[^>]*>/g, '')}</option>`).join('')}</select><span class="cnt">${r.length} / ${r.length} rows</span></div><div class="scroll"><table><thead><tr><th>#</th>${h.map(x => `<th onclick="tsort(this)">${x}</th>`).join('')}</tr></thead><tbody>${r.map((c, i) => `<tr><td>${i + 1}</td>${c.map((x, j) => `<td data-label="${esc(String(h[j] ?? '').replace(/<[^>]*>/g, ''))}">${x ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`
  : '<p class="hint">No entries.</p>';
const match = (s, q) => !q || [s.so_no, s.item_no, s.mat, s.stkno, s.rack, s.d].join(' ').toUpperCase().includes(q.trim().toUpperCase());
const state = p => !p.approved ? 'Admin approval pending' : p.picked < p.qty ? (p.picker ? 'Picking pending' : 'Assign pending') : p.packed < p.picked ? 'Packing pending' : 'Packed';
function soStatus(o) {
  const ps = D.picks.filter(p => p.so_id === o.id), got = ps.reduce((a, p) => a + p.qty, 0);
  const s = [...new Set(ps.map(state))].join(', ');
  return !got ? 'No stock' : got < o.need ? `${s} (${o.need - got} short)` : s;
}
// stock position of one SO line (same SO no + Item no)
function soStock(o) {
  const picked = D.picks.filter(p => p.so_id === o.id).reduce((a, p) => a + p.picked, 0);
  const rows = D.stock.filter(s => s.so_no === o.so_no && s.item_no === o.item_no && s.bal > 0);
  const racked = rows.filter(s => s.rack).reduce((a, s) => a + s.bal, 0), bal = rows.reduce((a, s) => a + s.bal, 0);
  const pend = Math.max(0, o.need - picked), canPick = Math.min(pend, bal);
  return { picked, rows, racked, inPut: bal - racked, bal, pend, canPick, short: pend - canPick };
}
function soStockCell(o) {
  const x = soStock(o);
  if (!x.pend) return '<span class="badge b-green">Fully picked</span>';
  const c = !x.short ? 'green' : x.canPick ? 'amber' : 'red';
  return `<span class="badge b-${c}">${x.canPick} of ${x.pend} available${x.short ? `, ${x.short} short` : ''}</span>`;
}
function soView(id) {
  const o = D.so.find(v => v.id === id); if (!o) return;
  const x = soStock(o), tasks = D.picks.filter(p => p.so_id === o.id);
  const line = (a, b) => `<tr><td style="text-align:left;width:auto">${a}</td><td><b>${b}</b></td></tr>`;
  const w = overlay(`<div style="background:#fff;color:#1b2a3d;border-radius:6px;padding:14px;width:460px;max-width:100%;max-height:90vh;overflow:auto">
    <h3 style="margin:0 0 8px">SO ${esc(o.so_no)} / ${esc(o.item_no)}</h3>
    <table><tbody>${line('Order qty', o.need)}${line('Already picked', x.picked)}${line('Pending', x.pend)}
      ${line('Stock in racks', x.racked)}${line('Stock in putaway area', x.inPut)}
      ${line('Picking possible', x.canPick)}${line('Short', x.short)}
      ${line('Qty in pick tasks', tasks.reduce((a, p) => a + p.qty, 0))}</tbody></table>
    <p class="hint">Rack wise stock: ${x.rows.length ? x.rows.map(s => `${s.rack ? esc(s.rack) : 'Putaway area'} = ${s.bal}`).join(', ') : 'No stock'}</p>
    <p class="hint">Pick tasks: ${tasks.length ? tasks.map(p => `${p.picker ? uname(p.picker) : 'unassigned'} ${p.picked}/${p.qty} (${state(p)})`).join(', ') : 'None'}</p>
    <button class="primary">Close</button></div>`);
  w.querySelector('button').onclick = () => w.remove();
}
function stockExcel() {
  save({ Stock: [['SO', 'Item', 'Material', 'Stock no', 'Received', 'Balance', 'Rack', 'Date'],
    ...D.stock.filter(s => s.bal > 0).map(s => [s.so_no || '', s.item_no || '', s.mat || '', s.stkno || '', s.qty, s.bal, s.rack || 'Putaway pending', s.d])] },
    'nirax_stock_' + new Date().toISOString().slice(0, 10));
}
// an SO can be deleted only while no picker is assigned and nothing is picked
const soLocked = o => D.picks.some(p => p.so_id === o.id && (p.picker || p.picked > 0));
const kindName = d => ({ partial: 'Partial pick', reverse: 'Pick reverse', putpick: 'Putaway pick' }[d.kind] || 'Delete');

/* ---------------- sidebar ---------------- */
const NAV = [['', ['Home']], ['Inbound', ['Inbound', 'Putaway', 'Stock']], ['Outbound', ['Sales Order', 'Assign', 'Picking', 'Packing']], ['Production', ['Production']], ['Control', ['Approvals', 'Recycle Bin', 'Reports', 'Users']]];
function navHtml() {
  const c = {
    'Putaway': D.stock.filter(s => !s.rack).length,
    'Assign': D.picks.filter(p => p.picked < p.qty && !p.picker).length,
    'Picking': D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id).length,
    'Packing': D.picks.filter(p => p.packed < p.picked).length,
    'Approvals': D.dels.filter(d => d.status === 'pending').length
  };
  return NAV.map(([g, items]) => {
    const it = items.filter(can);
    return it.length ? (g ? `<div class="ngrp">${g}</div>` : '') + it.map(x =>
      `<button class="${x === tab ? 'on' : ''}" title="${x}" onclick="show('${x}');sbClose()">${ico(x)}<span class="nl">${x}</span>${c[x] ? `<span class="nb">${c[x]}</span>` : ''}</button>`).join('') : '';
  }).join('');
}
function sbToggle() {
  if (window.innerWidth <= 900) document.body.classList.toggle('sb-open');
  else { const m = document.body.classList.toggle('sb-min'); try { localStorage.setItem('ewms_sbmin', m ? '1' : '0'); } catch (e) {} }
}
function sbClose() { document.body.classList.remove('sb-open'); }
try { if (localStorage.getItem('ewms_sbmin') === '1') document.body.classList.add('sb-min'); } catch (e) {}

/* ---------------- screens ---------------- */
function show(t) {
  tab = can(t) ? t : 'Home';
  document.body.classList.remove('nologin');
  $('nav').innerHTML = navHtml();
  $('who').innerHTML = `<span class="uchip">${ico('user', 14)} ${esc(D.me.uid)} <b>${esc(D.me.role)}</b></span>
    <button title="Dark / Light" onclick="toggleDark()">🌓</button>
    <button title="Change password" onclick="password()">${ico('key', 16)}</button>
    <button title="Logout" onclick="logout()">${ico('power', 16)}</button>`;
  $('cmdl').innerHTML = Object.keys(ICON).filter(can).map(x => `<option value="${x}">`).join(''); $('sb').textContent = D.me.uid + ' • ' + D.me.role;
  const m = PT || $('main'), pend = D.stock.filter(s => !s.rack);

  if (tab === 'Home') {
    const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
    const tiles = [
      ['Total stock', sum(D.stock, s => s.bal), '🗃️', 'Stock', 'blue'],
      ['Putaway pending', pend.length, '📥', 'Putaway', 'violet'],
      ['SO lines', D.so.length, '🧾', 'Sales Order', 'teal'],
      ['Picking pending', D.picks.filter(p => p.picked < p.qty).length, '🛒', 'Picking', 'amber'],
      ['Packing pending', D.picks.filter(p => p.packed < p.picked).length, '📦', 'Packing', 'orange'],
      ['Approvals', D.dels.filter(d => d.status === 'pending').length, '✅', 'Approvals', 'red']
    ].filter(x => can(x[3]));
    m.innerHTML = `<div class="tiles">${tiles.map(([n, v, i, t, c]) =>
      `<button class="tile t-${c}" onclick="show('${t}')"><span class="ti">${ico(t, 24)}</span><span class="tn">${n}</span><b>${v}</b></button>`).join('')}</div>`;
  }

  else if (tab === 'Inbound' || tab === 'Stock') {
    const stock = tab === 'Stock', mode = stock ? stMode : ibMode;
    const head = mode === 'so' ? '<th>SO no</th><th>Item no</th>' : '<th>Material description</th><th>Stock no</th>';
    let list = '';
    if (stock) {
      // rows with balance 0 are removed from this list automatically (data stays safe for history / pick reverse)
      const live = D.stock.filter(s => s.bal > 0);
      // dispatch qty = qty of this SO/item that is already picked (shown once, on the first stock row of that SO/item)
      const picked = {}, dq = new Map();
      D.picks.forEach(p => { if (p.picked > 0) { const k = p.so_no + '\u0001' + p.item_no; picked[k] = (picked[k] || 0) + p.picked; } });
      live.forEach(s => { const k = s.so_no + '\u0001' + s.item_no; if (s.so_no && picked[k]) { dq.set(s.id, picked[k]); delete picked[k]; } });
      // stock status: where is this stock right now?
      const stStatus = s => {
        if (!s.rack) return badge('In Putaway');
        const ps = s.so_no ? D.picks.filter(p => p.so_no === s.so_no && p.item_no === s.item_no) : [];
        if (ps.some(p => p.picked < p.qty)) return badge(ps.some(p => p.picked < p.qty && p.picker) ? 'In Picking' : 'Picking — assign pending');
        if (ps.some(p => p.packed < p.picked)) return badge('Picked — packing pending');
        if (ps.length) return badge('Packed');
        if (s.so_no && D.so.some(o => o.so_no === s.so_no && o.item_no === s.item_no)) return badge('SO punched — order pending');
        return badge('In stock');
      };
      const rows = live.filter(s => match(s, stockQ));
      list = panel(`Stock (${rows.length})`, `
        <div class="btns" style="margin:0 0 8px"><button class="primary" onclick="stockExcel()">⬇ Download stock (Excel)</button></div>
        <input id="ssq" class="search" placeholder="🔍 Search — SO / item / material / stock no / rack / date" value="${esc(stockQ)}" oninput="setQ(this,'stock')">
        ${table(['Item', 'Received', 'Balance', 'Dispatch qty', 'Status', 'Rack', 'Date', 'Edit', 'Del'],
          rows.map(s => [key(s), s.qty, s.bal, dq.get(s.id) || 0, stStatus(s), s.rack ? esc(s.rack) : badge('Putaway pending'), s.d,
            canDo('Stock:Edit') ? `<button class="sm" title="Edit stock" onclick="stockEdit(${s.id})">${ico('edit', 14)}</button>` : '', delBtn('stock', s.id)]))}`);
    }
    m.innerHTML = (stock && !canDo('Stock:Add') ? '' : panel(stock ? 'Add stock (with rack)' : 'Goods receipt (date is automatic)', `
      <div class="modes">
        <label class="mode"><input type="radio" name="mode" ${mode === 'so' ? 'checked' : ''} onchange="setMode('${stock ? 'st' : 'ib'}','so')">🧾 Inbound by SO / Item</label>
        <label class="mode"><input type="radio" name="mode" ${mode === 'mat' ? 'checked' : ''} onchange="setMode('${stock ? 'st' : 'ib'}','mat')">📦 Inbound by Material</label>
        ${!stock && can('Putaway') ? `<label class="mode"><input type="checkbox" ${directPw ? 'checked' : ''} onchange="setDirect(this.checked)">⚡ Direct Putaway (rack now)</label>` : ''}
      </div>
      <div class="scroll"><table id="sheet"><tr>${head}<th>Qty</th>${rackCol() ? '<th>Rack</th>' : ''}</tr></table></div>
      <div class="btns"><button onclick="addRow()">➕ Row</button><button class="primary" onclick="saveSheet()">💾 Save</button>
        <button title="Upload or take one or many photos — AI fills all boxes" onclick="aiAll()">🤖 AI upload (all fields)</button></div>
      <p class="hint">📤 Photo under a box reads only that box. 🤖 AI upload reads everything from one or many photos. Always check the filled values before Save.</p>
      ${stock ? `<div class="btns"><label class="btn">📂 Excel upload<input type="file" hidden accept=".xlsx,.xls,.csv" onchange="excel(this,'w_receive')"></label>
        <button onclick="fmtInbound()">⬇ Format</button></div>
        <p class="hint">Excel format — SO sheet: SO, Item, Qty, Rack (optional) | Material sheet: Material description, Stock no, Qty, Rack (optional).</p>` : ''}`))
      + list;
    if (!PT && $('sheet')) addRow();   // only on a real screen render — NOT on the background live repaint (that was adding extra rows)
  }

  else if (tab === 'Putaway') {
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

  else if (tab === 'Sales Order') {
    const rows = D.so.filter(o => !soQ || [o.so_no, o.item_no, o.d].join(' ').toUpperCase().includes(soQ.trim().toUpperCase()));
    m.innerHTML = panel('SO upload / entry', `
      <div class="btns"><label class="btn">📂 Excel upload<input type="file" hidden accept=".xlsx,.xls,.csv" onchange="excel(this,'w_upload')"></label>
        <button onclick="save({Data:[['SO','Item','Virtual qty'],['SO001','ITEM-01','10']]},'so_format')">⬇ Format</button></div>
      <div class="ib"><input id="so" placeholder="SO no">${cam('so')}<input id="it" placeholder="Item no"><input id="q" type="number" placeholder="Virtual qty"><button class="primary" onclick="soAdd()">💾 Save</button></div>`)
      + panel(`Order status (${rows.length})`, `
        <input id="sosq" class="search" placeholder="🔍 Search SO / item" value="${esc(soQ)}" oninput="setQ(this,'so')">
        ${table(['SO/Item', 'Virtual qty', 'Picked qty', 'Stock', 'Status', 'Date', 'View', 'Del'],
          rows.map(o => [key(o), o.need, prog(D.picks.filter(p => p.so_id === o.id).reduce((a, p) => a + p.picked, 0), o.need), soStockCell(o), badge(soStatus(o)), o.d, `<button class="sm" onclick="soView(${o.id})">View</button>`, soLocked(o) ? '<span title="Already assigned / picked — cannot be deleted">🔒</span>' : delBtn('so', o.id)]))}`);
  }

  else if (tab === 'Assign') {
    const pickers = D.users.filter(u => u.role !== 'pending');
    const rows = D.picks.filter(p => p.picked < p.qty);
    m.innerHTML = pickRecord() + panel(`Assign / approve picker (${rows.length})`,
      table(['SO/Item', 'Qty', 'Picked', 'Pending', 'Rack', 'Status', 'Assigned to', 'Assign', 'Unassign', 'Del'], rows.map(p => [key(p), p.qty, p.picked, p.qty - p.picked, rackInfo(p), badge(state(p)) + (!p.approved && inPutaway(p) ? ' ' + badge('Putaway stock — approval needed') : ''), p.picker ? `<b>${uname(p.picker)}</b>` : '—',
        `<select onchange="act('w_assign',{p:${p.id},p_user:this.value})"><option value="" disabled selected>${p.approved ? 'Choose picker' : 'Approve + assign'}</option>${pickers.map(u => `<option value="${u.id}" ${u.id === p.picker ? 'selected' : ''}>${esc(u.uid)}</option>`).join('')}</select>`,
        p.picker && isBoss() ? `<button class="sm warn" title="Remove the picker — task goes back to Assign pending" onclick="pickBack(${p.id})">↩ Unassign</button>` : '—',
        delBtn('pick', p.id)])));
  }

  else if (tab === 'Picking') {
    const rows = D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id);
    const done = D.picks.filter(p => p.picked > 0 && !p.packed && (p.picker === D.me.id || isBoss()));
    m.innerHTML = panel(`Picking (${rows.length})`,
      table(['SO/Item', 'Rack', 'SO qty', 'Stock found', 'Locked in other tasks', 'Picked', 'Pending', 'Confirm', 'Del'], rows.map(p => {
        const st = pickStock(p), pend = p.qty - p.picked, mx = Math.min(pend, st.found);
        return [key(p), rackInfo(p) + fifoTip(p), st.soQty, st.found + (st.inPut ? ` <small>(${st.inPut} in putaway)</small>` : ''), st.lock, prog(p.picked, p.qty), pend,
        `<span class="ib"><input id="k${p.id}" placeholder="Scan rack">${cam('k' + p.id)}<input id="n${p.id}" type="number" min="1" max="${mx}" placeholder="Qty" value="${mx > 0 ? mx : ''}" style="width:80px" ${mx > 0 ? '' : 'disabled'} oninput="pickHint(${p.id},${pend},${mx})">
          <button id="pb${p.id}" class="primary sm" ${mx > 0 ? '' : 'disabled'} onclick="pickSubmit(${p.id},${pend},${mx})">${mx < pend ? '◐ Submit (short)' : '✔ Submit'}</button>
          <span id="ph${p.id}" class="hint" style="margin:0">${mx <= 0 ? 'No stock — nothing can be picked yet' : mx < pend ? `Stock is only ${st.found} — max ${mx} can be picked, ${pend - mx} stays pending` : ''}</span>
          ${canDo('Picking:Back') ? `<button class="sm" title="Unassign — the task goes back to Assign pending" onclick="pickBack(${p.id})">↩ Unassign</button>` : ''}</span>`,
        delBtn('pick', p.id)]; })))
      + (canDo('Picking:Reverse') ? panel(`Picked — reverse (needs approval) (${done.length})`,
        table(['SO/Item', 'Picked', 'Rack', 'Picker', 'Reverse'], done.map(p => [key(p), p.picked, esc(p.rack || '—'), p.picker ? uname(p.picker) : '—',
          `<button class="danger sm" onclick="pickReverse(${p.id})">⟲ Reverse</button>`])))
        + '<p class="hint" style="padding:0 12px 10px">After a reverse is approved, the entry goes back to <b>Assign pending</b> (stock is locked again).</p>' : '');
  }

  else if (tab === 'Packing') {
    const rows = D.picks.filter(p => p.packed < p.picked);
    m.innerHTML = panel(`Packing (${rows.length})`,
      table(['SO/Item', 'Qty', 'Packed', 'Del'], rows.map(p => [key(p), p.picked - p.packed,
        `<button class="primary sm" onclick="packIt(${p.id})">📦 Packed</button>`, delBtn('pick', p.id)])));
  }


  else if (tab === 'Production') prodScreen(m);

  else if (tab === 'Approvals') {
    const pend = D.dels.filter(d => d.status === 'pending'), done = D.dels.filter(d => d.status !== 'pending');
    m.innerHTML = panel(`Approvals (${pend.length})`, pend.length
      ? table(['Type', 'Entry', 'Note', 'Requested by', 'Date', 'Action'], pend.map(d => [badge(kindName(d)), esc(d.info), esc(d.note || '—'), esc(d.by_uid), fmtT(d.at),
        `<span class="ib"><button class="primary sm" onclick="decide(${d.id},true)">✅ Approve</button><button class="danger sm" onclick="decide(${d.id},false)">❌ Reject</button></span>`]))
      : '<p class="hint">No pending requests. Delete and Pick reverse are applied only after approval.</p>')
      + panel(`Approval history (${done.length})`,
        table(['Type', 'Entry', 'Note', 'By', 'Status', 'Date'],
          done.map(d => [badge(kindName(d)), esc(d.info), esc(d.note || '—'), esc(d.by_uid), badge(d.status === 'done' ? (d.kind && d.kind !== 'delete' ? 'Approved' : 'Deleted') : 'Rejected'), fmtT(d.act_at || d.at)])));
  }

  else if (tab === 'Recycle Bin') {
    m.innerHTML = panel(`Recycle Bin (${D.trash.length})`,
      `<p class="hint" style="margin:0 0 8px">Entries deleted after approval are kept here safely and are never cleared automatically. If something was deleted by mistake, press ♻ Restore.</p>`
      + table(['Date', 'Entry', 'Reason', 'Requested by', 'Deleted by', 'Status', 'Restore'], D.trash.map(t => [fmtT(t.at), esc(t.info), esc(t.note || '—'), esc(t.req_by), esc(t.del_by),
        badge(t.restored ? 'Restored' : 'In bin'), t.restored ? fmtT(t.restored_at) : `<button class="primary sm" onclick="restoreBin(${t.id})">♻ Restore</button>`])));
  }

  else if (tab === 'Reports') {
    m.innerHTML = panel('Date-wise report', `
      <div class="ib">From <input id="f" type="date" onchange="report()"> To <input id="to" type="date" onchange="report()">
        <select id="ty" onchange="report()"><option>All</option><option>RECEIVED</option><option>PUTAWAY</option><option>SO ENTRY</option><option>ASSIGN</option><option>PICKED</option><option>PACKED</option><option>USER DELETE</option><option>RESTORE</option><option>PICK PARTIAL</option><option>PICK BACK</option><option>PICK REVERSE</option><option>STOCK EDIT</option><option>DEL REQ</option><option>DELETE</option><option>DEL REJECT</option><option>SO STATUS</option></select>
        <button class="primary" onclick="save({Data:rep},'report')">📊 Excel download</button>${isAdmin() ? '<button onclick="backup()">💾 Full backup (Excel)</button>' : ''}</div>
      <div id="out"></div>`);
    report();
  }

  else if (tab === 'Users') {
    m.innerHTML = panel('New user', `
      <div class="ib"><input id="nu" placeholder="User ID"><input id="np" type="password" placeholder="Password (8+)"><select id="nr">${roles()}</select><button class="primary" onclick="newUser()">➕ Create</button></div>
      <p class="hint">Changing a role sets the default permissions of that role — then use the checkboxes below to give the user more or less access.</p>`)
      + panel('Users & module permissions', D.users.map(userRow).join(''));
  }
}

/* ---------------- form actions ---------------- */
const roles = sel => ['store', 'sales', 'picker', 'packer', 'admin', 'pending'].map(r => `<option ${r === sel ? 'selected' : ''}>${r}</option>`).join('');
function userRow(u) {
  const sa = u.role === 'superadmin', ps = u.perms || [];
  return `<div class="urow"><div class="uhead"><b>${esc(u.uid)}</b>${sa ? badge('superadmin') : `<select onchange="act('w_role',{p:'${u.id}',p_role:this.value})">${roles(u.role)}</select>`}
      ${!sa && u.id !== D.me.id ? `<button class="sm danger" style="margin-left:auto" title="Delete user" onclick="userDel('${u.id}','${esc(u.uid)}')">${ico('trash', 14)} Delete user</button>` : ''}</div>
    <div class="chips">${sa ? '<span class="chip on">🔓 Full access</span>' : PERMS.map(t =>
      `<label class="chip ${ps.includes(t) ? 'on' : ''}"><input type="checkbox" ${ps.includes(t) ? 'checked' : ''} onchange="setPerm('${u.id}','${t}',this)">${ico(t, 14)} ${t}</label>`).join('')}</div>
    ${sa ? '' : `<div class="chips"><b style="font-size:12px;color:var(--mut)">Buttons:</b>${Object.entries(ACT_PERMS).flatMap(([mo, a]) => a.map(x => mo + ':' + x)).map(k =>
      `<label class="chip ${ps.includes(k) ? 'on' : ''}"><input type="checkbox" ${ps.includes(k) ? 'checked' : ''} onchange="setPerm('${u.id}','${k}',this)">${k.replace(':', ' → ')}</label>`).join('')}</div>`}</div>`;
}
async function userDel(id, name) {
  const t = prompt(`User "${name}" will be deleted permanently and their login will be blocked.\nTo confirm, type the user ID:`);
  if (t === null) return;
  if (t.trim() !== name) return toast('User ID does not match — user not deleted', 1);
  if (await act('w_user_del', { p: id }) !== null) toast(`User ${name} deleted`);
}
function setPerm(id, t, el) {
  const u = D.users.find(x => x.id === id); if (!u) return;
  const s = new Set(u.perms || []);
  el.checked ? s.add(t) : s.delete(t);
  act('w_perms', { p: id, p_perms: [...s] }).then(ok => { if (ok !== null) toast(`${u.uid} — permissions saved`); });
}
async function newUser() {
  const id = $('nu').value, pw = $('np').value, role = $('nr').value;
  if (!/^[a-z0-9._-]+$/i.test(id) || pw.length < 8) return toast('User ID must have no spaces and password must be 8+ characters', 1);
  const tmp = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'tmp' } });
  const { data, error } = await tmp.auth.signUp({ email: mail(id), password: pw });
  if (error) return toast(error.message, 1);
  if (await act('w_role', { p: data.user.id, p_role: role }) !== null) toast('User created — remember to set permissions');
}

/* ---------------- inbound / stock entry ---------------- */
let directPw = false;
const rackCol = () => tab === 'Stock' || (tab === 'Inbound' && directPw && can('Putaway'));
function setDirect(on) { directPw = on; show(tab); }
function setMode(w, v) { if (w === 'st') stMode = v; else ibMode = v; show(tab); }
let n = 0;
function addRow() {
  const sh = $('sheet'); if (!sh) return;
  const i = ++n, r = sh.insertRow(); r.dataset.n = i;
  const rack = rackCol() ? `<td><input id="x${i}" placeholder="Rack">${cam('x' + i)}<br>${aiBtn('x' + i, 'rack')}</td>` : '';
  r.innerHTML = (tab === 'Stock' ? stMode : ibMode) === 'so'
    ? `<td><input id="s${i}" placeholder="SO no">${cam('s' + i)}<br>${aiBtn('s' + i, 'so')}</td><td><input id="i${i}" placeholder="Item no"><br>${aiBtn('i' + i, 'item')}</td><td><input id="c${i}" type="number" placeholder="Qty"><br>${aiBtn('c' + i, 'qty')}</td>${rack}`
    : `<td><input id="m${i}" placeholder="Material description">${cam('m' + i)}<br>${aiBtn('m' + i, 'mat')}</td><td><input id="t${i}" placeholder="Stock no">${cam('t' + i)}<br>${aiBtn('t' + i, 'stkno')}</td><td><input id="n${i}" type="number" placeholder="Qty"><br>${aiBtn('n' + i, 'qty')}</td>${rack}`;
}

/* ---------------- AI photo reading (Supabase Edge Function "ai-read") ---------------- */
const aiBtn = (id, f) => `<button type="button" class="sm" title="Read this box from a photo (AI)" style="margin:3px 2px 0;font-size:11px;padding:1px 7px" onclick="aiField('${id}','${f}')">📤 Photo</button>`;
function pickImages(multi, camera) {   // file chooser (gallery / files); camera=true asks phones to open the camera app
  return new Promise(res => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*'; i.multiple = !!multi; i.style.display = 'none';
    if (camera) i.setAttribute('capture', 'environment');
    i.onchange = () => { res([...i.files]); i.remove(); };
    i.oncancel = () => { res([]); i.remove(); };
    document.body.appendChild(i); i.click();
  });
}
const overlay = html => {
  const o = document.createElement('div');
  o.style.cssText = 'position:fixed;inset:0;background:#000c;z-index:101;display:flex;align-items:center;justify-content:center;padding:16px';
  o.innerHTML = html; document.body.appendChild(o); return o;
};
// live camera inside the page (works on laptop and phone; needs https or localhost)
async function takePhotos(multi) {
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return pickImages(multi, true);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false }); }
  catch (e) { toast('Camera is not available (' + (e.name || 'blocked') + ') — please choose a photo instead', 1); return pickImages(multi, true); }
  return new Promise(res => {
    const files = [];
    const o = overlay(`<div style="background:#fff;border-radius:6px;padding:10px;max-width:520px;width:100%;text-align:center">
      <video id="aiVid" autoplay playsinline muted style="width:100%;max-height:60vh;background:#000;border-radius:4px"></video>
      <div class="btns" style="justify-content:center"><button class="primary" id="aiSnap">📸 Capture</button>${multi ? '<button id="aiOk">✔ Done (0)</button>' : ''}<button class="danger" id="aiX">✖ Cancel</button></div>
      <p class="hint">${multi ? 'Take one photo per label / document, then press Done.' : 'Point the camera at the text and press Capture.'}</p></div>`);
    const v = o.querySelector('#aiVid'); v.srcObject = stream;
    const close = out => { stream.getTracks().forEach(t => t.stop()); o.remove(); res(out); };
    o.querySelector('#aiX').onclick = () => close([]);
    if (multi) o.querySelector('#aiOk').onclick = () => close(files);
    o.querySelector('#aiSnap').onclick = () => {
      if (!v.videoWidth) return;
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      c.toBlob(b => {
        if (!b) return;
        files.push(new File([b], 'camera-' + Date.now() + '.jpg', { type: 'image/jpeg' }));
        if (!multi) return close(files);
        o.querySelector('#aiOk').textContent = `✔ Done (${files.length})`;
      }, 'image/jpeg', 0.9);
    };
  });
}
// asks: take a photo with the camera, or choose from gallery / files
function getImages(multi) {
  return new Promise(res => {
    const o = overlay(`<div style="background:#fff;border-radius:6px;padding:16px;width:280px;max-width:100%;text-align:center">
      <div style="font-weight:700;margin-bottom:8px">Add photo</div>
      <button class="primary block" id="aiCam">📷 Take photo with camera</button>
      <button class="block" id="aiGal">🖼️ Choose from gallery / files</button>
      <button class="block" id="aiNo">Cancel</button></div>`);
    o.querySelector('#aiCam').onclick = async () => { o.remove(); res(await takePhotos(multi)); };
    o.querySelector('#aiGal').onclick = async () => { o.remove(); res(await pickImages(multi)); };
    o.querySelector('#aiNo').onclick = () => { o.remove(); res([]); };
  });
}
// shrink the photo (max 1600px JPEG) so the upload is fast and cheap
function shrink(file, max = 1600) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok({ media_type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('This file is not a readable image')); };
    img.src = url;
  });
}
async function aiRead(body) {
  if (!navigator.onLine) throw new Error('No internet — check your connection and try again');
  const { data, error } = await db.functions.invoke('ai-read', { body });
  if (error) {
    let m = error.message;
    try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (e) {}
    throw new Error(m);
  }
  if (data && data.error) throw new Error(data.error);
  return data || {};
}
// one box: choose / take a photo, AI reads only that field
async function aiField(id, f) {
  const files = await getImages(false); if (!files.length) return;
  try {
    toast('Reading photo…');
    const r = await aiRead({ mode: 'field', field: f, image: await shrink(files[0]) });
    const v = String(r.value || '').trim(), el = $(id);
    if (!v) return toast('Nothing readable found in the photo for this box', 1);
    if (el) { el.value = v; toast('Filled: ' + v); }
  } catch (e) { toast(e.message, 1); }
}
function freeRow() {   // first empty row of the entry sheet (adds one if all rows are used)
  const rows = [...$('sheet').rows].slice(1);
  const r = rows.find(x => ![...x.querySelectorAll('input')].some(y => y.value));
  if (r) return r.dataset.n;
  addRow(); return n;
}
// all boxes: one or many photos, AI fills a full row for every item it finds. Nothing is saved until you press Save.
async function aiAll() {
  const files = await getImages(true); if (!files.length) return;
  const mode = tab === 'Stock' ? stMode : ibMode;
  let filled = 0, skipped = 0, failed = 0;
  for (let k = 0; k < files.length; k++) {
    toast(`Reading photo ${k + 1} of ${files.length}…`);
    try {
      const r = await aiRead({ mode: 'all', image: await shrink(files[k]) });
      for (const x of (r.rows || [])) {
        if (!(mode === 'so' ? x.so : x.mat)) { skipped++; continue; }
        const i = freeRow(), set = (p, v) => { const el = $(p + i); if (el && v) el.value = v; };
        if (mode === 'so') { set('s', x.so); set('i', x.item); set('c', x.qty); }
        else { set('m', x.mat); set('t', x.stkno); set('n', x.qty); }
        set('x', x.rack); filled++;
      }
    } catch (e) { failed++; toast(`Photo ${k + 1}: ${e.message}`, 1); }
  }
  if (filled) toast(`${filled} row(s) filled from ${files.length} photo(s) — please check them, then press Save` + (skipped ? ` (${skipped} skipped: no ${mode === 'so' ? 'SO no' : 'material'} found — try the other inbound type)` : ''));
  else if (!failed) toast(`Nothing usable found${skipped ? ` — ${skipped} item(s) had no ${mode === 'so' ? 'SO no' : 'material'}; try the other inbound type` : ''}`, 1);
}
async function saveSheet() {
  const mode = tab === 'Stock' ? stMode : ibMode;
  const p = [...$('sheet').rows].slice(1).map(r => +r.dataset.n)
    .filter(i => mode === 'so' ? $('s' + i).value.trim() : $('m' + i).value.trim())
    .map(i => mode === 'so'
      ? { so: $('s' + i).value.trim(), item: $('i' + i).value.trim(), qty: +$('c' + i).value, rack: ($('x' + i) || {}).value || '' }
      : { mat: $('m' + i).value.trim(), stkno: $('t' + i).value.trim(), qty: +$('n' + i).value, rack: ($('x' + i) || {}).value || '' });
  if (!p.length) return toast('Fill at least one complete row', 1);
  if (tab === 'Inbound' && rackCol() && p.some(x => !x.rack.trim())) return toast('Direct Putaway: enter / scan the rack in every row', 1);
  const bad = p.find(x => !rackOk(x.rack));
  if (bad) return toast(`Rack "${bad.rack}" is not in the rack master`, 1);
  const big = p.find(x => x.qty >= 5000);
  if (big && !confirm(`Qty ${big.qty} is very large — are you sure?`)) return;
  const c = await act('w_receive_c', { p });
  if (c !== null) c > 0 ? toast(c + ' entries saved') : toast('Nothing saved — qty must be greater than 0', 1);
}
async function soAdd() {
  if (!$('so').value.trim() || !$('it').value.trim()) return toast('Enter SO no and Item no', 1);
  const c = await act('w_upload_c', { p: [{ so: $('so').value.trim(), item: $('it').value.trim(), qty: +$('q').value || 0 }] });
  if (c !== null) c > 0 ? toast(c + ' SO line saved') : toast('Not saved — check the qty or a duplicate entry', 1);
}

/* ---------------- actions with confirmation ---------------- */
async function decide(id, ok) {
  if (!confirm(ok ? 'Approve this request? Delete / Reverse will be applied immediately.' : 'Reject this request?')) return;
  if (await act('w_del_act', { p: id, p_ok: ok }) !== null) toast(ok ? 'Approved' : 'Rejected');
}
async function packIt(id) {
  if (!confirm('Mark as packed? (Pick reverse is not possible after packing)')) return;
  await act('w_pack', { p: id });
}
async function restoreBin(id) {
  if (!confirm('Restore this entry from the Recycle Bin?')) return;
  if (await act('w_restore', { p: id }) !== null) toast('Entry restored');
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

/* ---------------- picking: submit (full or short) / unassign / reverse ---------------- */
// Submit picks exactly the qty typed (never more than pending, never more than stock). Equal to pending = pick done; less = the rest stays pending.
async function pickSubmit(id, pending, max) {
  const q = +$('n' + id).value;
  if (!(q > 0)) return toast('Enter the qty', 1);
  if (q > pending) return toast(`Qty cannot be more than pending (${pending})`, 1);
  if (max <= 0 && pickStock(D.picks.find(x => x.id === id) || {}).putLocked > 0) return toast('Stock is in the Putaway area — send an approval request first', 1);
  if (max <= 0) return toast('No stock found for this SO + Item (stock must have the same SO no and Item no) — check the Stock screen', 1);
  if (q > max) return toast(`Only ${max} available in stock — you cannot pick more`, 1);
  if (!rackOk($('k' + id).value)) return toast(`Rack "${$('k' + id).value}" is not in the rack master`, 1);
  const msg = q === pending
    ? `Submit ${q} qty as picked? It will be deducted from the stock balance.`
    : `Submit ${q} of ${pending}? The remaining ${pending - q} will stay pending in your Picking list.`;
  if (!confirm(msg)) return;
  const c = await act('w_pick', { p: id, p_rack: $('k' + id).value, p_qty: q });
  if (c !== null) toast(q < pending ? `${q} picked — ${pending - q} still pending` : `${q} picked — pick done`);
}
// live hint while the picker types a qty
function pickHint(id, pending, max) {
  const q = +$('n' + id).value, h = $('ph' + id), b = $('pb' + id);
  const over = q > max, short = q > 0 && q < pending;
  if (h) h.textContent = over ? `Only ${max} available — cannot pick more` : short ? `Short ${pending - q} — stays pending` : '';
  if (h) h.style.color = over ? 'var(--red)' : '';
  if (b) { b.textContent = short ? '◐ Submit (short)' : '✔ Submit'; b.disabled = over || !(q > 0); }
}
async function pickBack(id) {
  if (!confirm('Unassign this task? It goes back to Assign pending (the remaining picking will be done later).')) return;
  if (await act('w_pick_back', { p: id }) !== null) toast('Task unassigned — back in Assign pending');
}
// ---- putaway: put away all or only a part of the qty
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
async function pickReverse(id) {
  const note = prompt('Enter the reason for reversing this pick (required):');
  if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_req', { p: { kind: 'reverse', tab: 'pick', id, note } }) !== null)
    toast('Reverse request sent for approval — after approval it goes back to Assign pending');
}

/* ---------------- stock edit ---------------- */
async function stockEdit(id) {
  const s = D.stock.find(x => x.id === id); if (!s) return;
  const q = prompt(`Received qty (currently ${s.qty}, balance ${s.bal}):`, s.qty); if (q === null) return;
  if (!(+q >= 0) || q.trim() === '') return toast('Enter a valid qty', 1);
  const r = prompt('Rack (leave blank = Putaway pending):', s.rack || ''); if (r === null) return;
  const note = prompt('Reason for the edit (required):'); if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_stock_edit', { p: { id, qty: +q, rack: r.trim(), note } }) !== null) toast('Stock updated');
}

/* ---------------- delete request (needs approval) ---------------- */
async function delReq(t, id) {
  const note = prompt('Delete request — enter a reason (required):');
  if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_del_req', { p: { tab: t, id, note } }) !== null) toast('Delete request sent — it will be deleted after admin approval');
}

/* ---------------- search (re-render + restore cursor) ---------------- */
// redraw only what is below the Stock / Putaway search box, so the box (and the phone keyboard) stays as it is
function swapList(oldP, newP) {
  const a = oldP.querySelector('#ssq, #spsq'), b = newP.querySelector('#ssq, #spsq');
  if (!a || !b) return false;
  const x = oldP.querySelector('.scroll'), left = x ? x.scrollLeft : 0;
  while (a.nextSibling) a.nextSibling.remove();
  while (b.nextSibling) a.parentNode.appendChild(b.nextSibling);
  oldP.querySelector('.bar').textContent = newP.querySelector('.bar').textContent;
  const y = oldP.querySelector('.scroll'); if (y) y.scrollLeft = left;
  return true;
}
function setQ(el, which) {
  const v = el.value;
  if (which === 'stock') stockQ = v; else if (which === 'so') soQ = v; else pwQ = v;
  if (which !== 'so') {
    PT = document.createElement('div'); show(tab); const nw = PT; PT = null;
    const np = [...nw.children].find(c => c.querySelector('#' + el.id));
    if (np) swapList(el.closest('.panel'), np);
    return;
  }
  show(tab);
  const e = $(el.id);
  if (e) { e.focus(); try { e.setSelectionRange(v.length, v.length); } catch (err) {} }
}

/* ---------------- reports ---------------- */
let rep = [];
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

/* ---------------- excel upload / download ---------------- */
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

/* ---------------- camera scan ---------------- */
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

/* ---------------- toast ---------------- */
function toast(msg, bad) {
  const w = $('toasts'); if (!w) return alert(msg);
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.textContent = msg;
  w.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateY(8px)'; }, 3200);
  setTimeout(() => t.remove(), 3600);
}

window.addEventListener('beforeunload', e => {          // do not close / refresh the page with a filled entry form
  const sh = $('sheet');
  if (sh && [...sh.querySelectorAll('input')].some(x => x.value)) { e.preventDefault(); e.returnValue = ''; }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
load();
/* ---------------- v10 look: progress bars + mobile card tables (injected, index.html needs no change) ---------------- */
(function () {
  const st = document.createElement('style');
  st.textContent = `.pbar{width:80px;height:7px;background:#dbe4f0;border-radius:4px;overflow:hidden;display:inline-block;vertical-align:middle;margin-right:6px}.pbar i{display:block;height:100%;background:var(--green)}
@media(max-width:640px){
 button,input,select{min-height:40px;font-size:14px}.sm{padding:8px 12px;font-size:13px}
 body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv .scroll{max-height:none;border:0;background:none;overflow:visible}
 body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv table,body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv tbody,body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv tr,body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv td{display:block;width:100%}body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv thead{display:none}
 body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv tbody tr{background:#fff;border:1px solid var(--line);border-left:5px solid var(--pri);border-radius:6px;margin:0 0 10px;padding:4px 0;box-shadow:0 1px 4px #1f4e8c18}
 body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv td{display:flex;justify-content:space-between;align-items:center;gap:10px;white-space:normal;border:0;padding:6px 12px;text-align:right;background:none!important}
 body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv td:before{content:attr(data-label);font-weight:700;color:var(--mut);font-size:11.5px;text-align:left;flex:0 0 38%}
 body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv td:first-child{display:none}body:not([data-tab=Stock]):not([data-tab=Putaway]) .alv .ib{justify-content:flex-end}
 body[data-tab=Stock] .alv .scroll,body[data-tab=Putaway] .alv .scroll{overflow:auto;-webkit-overflow-scrolling:touch}
 body[data-tab=Putaway] .alv .ib{flex-wrap:nowrap}
}`;
  document.head.appendChild(st);
})();


/* ================= v11 ================= */
(function () {
  const st = document.createElement('style');
  st.textContent = `
/* ---- dark mode ---- */
body.dark{--bg:#0e1622;--card:#16212f;--line:#2a3a50;--txt:#e4ebf5;--mut:#93a5bd;--dark:#9ec5f0;background:linear-gradient(#0b121c,#0e1622)}
body.dark input,body.dark select,body.dark button:not(.primary):not(.danger),body.dark .btn{background:#1c2a3c;color:var(--txt);border-color:#3b4f6b}
body.dark .panel>.bar,body.dark .alvbar{background:#1b2a3d;color:#bcd6f5}
body.dark th{background:#1f2f45;color:#cfe0f5}body.dark td{border-color:#26364c}
body.dark tbody tr:nth-child(even) td{background:#192536}body.dark tbody tr:hover td{background:#223653}
body.dark .scroll,body.dark .tile,body.dark .urow,body.dark .alv td{background:#16212f}
body.dark aside{background:#121c2a}body.dark nav button:hover{background:#1e2f45}body.dark nav button.on{background:#1f3a5e}
body.dark footer{background:#121c2a}body.dark .mode,body.dark .chip{background:#1c2a3c;color:var(--txt)}
body.dark .login-card,body.dark .lh{background:#16212f}body.dark .lf input{background:#26354a;color:#fff}
body.dark .b-blue,body.dark .b-green,body.dark .b-amber,body.dark .b-red,body.dark .b-violet{filter:brightness(.92)}
/* ---- login animation ---- */
body.nologin{background:linear-gradient(120deg,#16406e,#2f6db5,#0d9488,#1f4e8c);background-size:300% 300%;animation:bgmove 14s ease infinite}
.login-wrap{position:relative;overflow:hidden}
.login-wrap:before,.login-wrap:after{content:"";position:absolute;border-radius:50%;background:#ffffff1f;filter:blur(2px);animation:floaty 9s ease-in-out infinite}
.login-wrap:before{width:260px;height:260px;left:8%;top:12%}.login-wrap:after{width:180px;height:180px;right:10%;bottom:10%;animation-delay:-4s}
.login-card{position:relative;z-index:1;animation:cardin .7s cubic-bezier(.2,.8,.2,1) both}
.lh img{animation:pulse 2.6s ease-in-out infinite}.lt{background-size:200% 100%;animation:shine 4s linear infinite;background-image:linear-gradient(90deg,#3f78bd,#4f8fd8,#3f78bd)}
.lf label{animation:cardin .6s .25s both}.lf button{animation:cardin .6s .45s both}
@keyframes bgmove{0%{background-position:0 50%}50%{background-position:100% 50%}100%{background-position:0 50%}}
@keyframes floaty{0%,100%{transform:translate(0,0)}50%{transform:translate(30px,-28px)}}
@keyframes cardin{from{opacity:0;transform:translateY(26px) scale(.97)}to{opacity:1;transform:none}}
@keyframes pulse{0%,100%{box-shadow:0 0 0 0 #3f78bd66}50%{box-shadow:0 0 0 10px #3f78bd00}}
@keyframes shine{to{background-position:-200% 0}}
.tiles .tile{transition:transform .15s,box-shadow .15s}.tiles .tile:hover{transform:translateY(-3px);box-shadow:0 8px 20px #1f4e8c33}
button.primary:active,button.danger:active{transform:scale(.97)}
/* ---- chart ---- */
.ch{display:flex;gap:14px;align-items:flex-end;height:150px;padding-top:6px}.chd{flex:1;text-align:center;font-size:11px;color:var(--mut)}
.chb{display:flex;gap:3px;align-items:flex-end;height:120px;justify-content:center}.chb i{width:14px;border-radius:3px 3px 0 0;display:block;animation:grow .7s ease both;transform-origin:bottom;position:relative}
@keyframes grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.lg{display:flex;gap:14px;margin-top:8px;font-size:12px}.lg span:before{content:"";display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;background:var(--c)}
#qpill{display:none;position:fixed;left:14px;bottom:40px;z-index:98;background:#d97706;color:#fff;border-radius:4px;padding:6px 12px;font-weight:700}`;
  document.head.appendChild(st);
  if (localStorage.getItem('ewms_dark') === '1') document.body.classList.add('dark');
  const qp = document.createElement('div'); qp.id = 'qpill'; document.body.appendChild(qp);
})();

function toggleDark() {
  const on = document.body.classList.toggle('dark');
  try { localStorage.setItem('ewms_dark', on ? '1' : '0'); } catch (e) {}
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = on ? '#16212f' : '#2f5f9e';
}

/* ---- scan -> jump to qty box ---- */
function scanNext(id) {
  const map = [[/^k(\d+(?:_\w+)?)$/, 'n'], [/^r(\d+)$/, 'pq'], [/^pk(\d+)$/, 'qn']];
  for (const [re, nx] of map) { const m = re.exec(id); if (m) { const e = $(nx + m[1]); if (e) { e.focus(); try { e.select(); } catch (x) {} } return; } }
}

/* ---- FIFO tip (oldest stock first) ---- */
function fifoTip(p) {
  const r = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0 && s.rack).sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id)[0];
  return r ? `<br><small title="Oldest stock — pick this first">⏱ FIFO: <b>${esc(r.rack)}</b> (${esc(r.d || '')})</small>` : '';
}

/* ---- print: pick list / QR labels ---- */
function printWin(title, html) {
  const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print', 1);
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${title}</title><style>body{font:13px Arial;margin:14px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #444;padding:6px;text-align:left}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.l{border:1px solid #000;padding:6px;text-align:center;page-break-inside:avoid;display:flex;flex-direction:column;align-items:center}.l b{display:block}@media print{button{display:none}}</style>${html}<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"><\/script><script>document.querySelectorAll('[data-qr]').forEach(function(e){new QRCode(e,{text:e.dataset.qr,width:90,height:90})});setTimeout(function(){print()},900)<\/script>`);
  w.document.close();
}
const lab = (q, a, b) => `<div class="l"><div data-qr="${esc(q)}"></div><b>${a}</b><span>${b}</span></div>`;
function printStock() {
  const rows = D.stock.filter(s => s.bal > 0 && match(s, stockQ));
  if (!rows.length) return toast('No stock to print', 1);
  printWin('Stock labels', '<div class="g">' + rows.map(s => lab((s.so_no ? s.so_no + '/' + s.item_no : s.mat + '/' + s.stkno) + '/' + s.bal, key(s), (s.rack ? esc(s.rack) : 'Putaway') + ' • Qty ' + s.bal)).join('') + '</div>');
}
function printRacks() {
  if (!D.racks) return toast('Rack master is empty — add racks first', 1);
  printWin('Rack labels', '<div class="g">' + D.racks.map(r => lab(r, '<span style="font-size:18px">' + esc(r) + '</span>', 'RACK')).join('') + '</div>');
}
// so: undefined = all my pending tasks; one SO no or a list = every line of those SOs (before or after picking)
function printPick(so) {
  const list = so === undefined ? null : [].concat(so);
  const rows = D.picks.filter(p => list ? list.includes(p.so_no) : p.approved && p.picker === D.me.id && p.picked < p.qty);
  if (!rows.length) return toast('No picking tasks', 1);
  const who = [...new Set(rows.filter(p => p.picker).map(p => uname(p.picker)))].join(', ') || 'Not assigned';
  const plan = pickPlan(rows);
  const lines = rows.map(p => {
    const st = pickStock(p), locs = plan.get(p.id), from = {};
    D.log.filter(l => String(l.action).toUpperCase() === 'PICKED' && l.so_no === p.so_no && l.item_no === p.item_no)
      .forEach(l => { const k = l.rack || 'Putaway area'; from[k] = (from[k] || 0) + (+l.qty || 0); });
    return { p, st, sort: (locs[0] && locs[0].rack) || Object.keys(from)[0] || '~',
      go: locs.map(l => `${esc(l.rack || 'Putaway area')} (${l.take})`).join('<br>'),
      done: p.picked ? Object.entries(from).map(([k, q]) => `${esc(k)} (${q})`).join('<br>') || esc(p.rack || '—') : '' };
  }).sort((a, b) => String(a.sort).localeCompare(String(b.sort), undefined, { numeric: true }));
  const sum = f => lines.reduce((n, x) => n + f(x), 0);
  printWin('Pick list', `<style>@page{size:A4 landscape;margin:8mm}body{font-size:11px}td,th{padding:4px}</style><h3>Pick list — ${who} — ${new Date().toLocaleString()}</h3><p>SO: ${esc([...new Set(rows.map(p => p.so_no))].join(', '))}</p>
  <table><tr><th>#</th><th>Rack to pick (qty)</th><th>SO No</th><th>Item / Material</th><th>Order qty</th><th>Pick task qty</th><th>Stock available</th><th>Picked qty</th><th>Picked from rack</th><th>Picked by</th><th>Remaining</th><th>✔</th></tr>${lines.map(({ p, st, go, done }, i) =>
    `<tr><td>${i + 1}</td><td>${go || '—'}</td><td>${esc(p.so_no)}</td><td>${esc(p.item_no)}</td><td>${st.soQty}</td><td>${p.qty}</td><td>${st.found}</td><td>${p.picked}</td><td>${done || '—'}</td><td>${p.picked ? uname(p.picker) : '—'}</td><td>${p.qty - p.picked}</td><td></td></tr>`).join('')}
  <tr><th colspan="5">Total</th><th>${sum(x => x.p.qty)}</th><th></th><th>${sum(x => x.p.picked)}</th><th></th><th></th><th>${sum(x => x.p.qty - x.p.picked)}</th><th></th></tr></table>`);
}

/* ---- notifications ---- */
document.addEventListener('click', () => { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }, { once: true });
function ping(msg) {
  toast('🔔 ' + msg);
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
  try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); setTimeout(() => { o.stop(); a.close(); }, 180); } catch (e) {}
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('NIRAX EWMS', { body: msg, icon: 'icon-192.png' }); } catch (e) {}
}
const _onChange = onChange;
onChange = function (t, x) {
  try {
    if (D && D.me) {
      if (t === 'picks' && x.eventType !== 'DELETE' && x.new && x.new.picker === D.me.id) {
        const old = D.picks.find(r => r.id === x.new.id);
        if (!old || old.picker !== D.me.id) ping('New pick task: ' + x.new.so_no + '/' + x.new.item_no);
      }
      if (t === 'dels' && x.eventType === 'INSERT' && x.new && x.new.status === 'pending' && can('Approvals') && x.new.by_uid !== D.me.uid) ping('New approval request');
    }
  } catch (e) {}
  return _onChange(t, x);
};

/* ---- offline queue (pick / putaway / pack are saved and synced when internet returns) ---- */
const QK = 'ewms_q', QF = ['w_pick', 'w_putaway_q', 'w_pack'];
const qGet = () => { try { return JSON.parse(localStorage.getItem(QK) || '[]'); } catch (e) { return []; } };
function qSet(a) { try { localStorage.setItem(QK, JSON.stringify(a)); } catch (e) {} const p = $('qpill'); if (p) { p.style.display = a.length ? 'block' : 'none'; p.textContent = '📴 ' + a.length + ' offline entries waiting to sync'; } }
const _act = act;
act = async function (fn, args) {
  if (!navigator.onLine && QF.includes(fn)) { const q = qGet(); q.push({ fn, args }); qSet(q); toast('📴 Offline — saved on this phone, will sync automatically'); return true; }
  return _act(fn, args);
};
let qBusy = false;
async function qSync() {
  const q = qGet(); if (!navigator.onLine || qBusy || !q.length) return; qBusy = true;
  let ok = 0; const rest = [];
  for (const it of q) {
    const { error } = await db.rpc(it.fn, it.args);
    if (!error) ok++; else if (/fetch|network/i.test(error.message)) rest.push(it); else toast('Offline entry rejected: ' + error.message, 1);
  }
  qSet(rest); qBusy = false; if (ok) toast(ok + ' offline entries synced'); load();
}
window.addEventListener('online', qSync); setTimeout(() => { qSet(qGet()); qSync(); }, 3000);

/* ---- putaway reverse ---- */
async function putRev(id) {
  const note = prompt('Reason for reversing this putaway (required):'); if (note === null) return;
  if (!note.trim()) return toast('Reason is required', 1);
  if (await act('w_putaway_rev', { p: id, p_note: note.trim() }) !== null) toast('Putaway reversed — back in Putaway pending');
}

/* ---- extra panels added after the normal screen is drawn (existing screens are untouched) ---- */
const _show = show;
show = function (t) {
  _show(t);
  document.body.dataset.tab = tab;
  try { if (tab !== 'Picking' && PM != null) closePick(); if (tab === 'Picking') pickSwap(); v11Extras(); renderPM(); sapAfter(); } catch (e) { console.error(e); }
};
function v11Extras() {
  const m = PT || $('main'); if (!m || !D || !D.me) return;
  const btn = (f, l) => `<button class="sm" onclick="${f}()">${l}</button>`;
  if (tab === 'Home') {
    const loc = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    const days = [...Array(7)].map((_, i) => new Date(loc - (6 - i) * 864e5).toISOString().slice(0, 10));
    const A = [['RECEIVED', '#2f6db5'], ['PICKED', '#d97706'], ['PACKED', '#188038']];
    const cnt = days.map(d => A.map(([a]) => D.log.filter(l => l.d === d && String(l.action).toUpperCase() === a).length));
    const mx = Math.max(1, ...cnt.flat());
    m.insertAdjacentHTML('beforeend', panel('📈 Last 7 days activity', `<div class="ch">${days.map((d, i) => `<div class="chd"><div class="chb">${cnt[i].map((v, j) => `<i title="${A[j][0]}: ${v}" style="height:${Math.max(2, v / mx * 100)}%;background:${A[j][1]}"></i>`).join('')}</div>${d.slice(5)}</div>`).join('')}</div>
      <div class="lg">${A.map(([a, c]) => `<span style="--c:${c}">${a}</span>`).join('')}</div>`));
  }
  if (tab === 'Stock') m.insertAdjacentHTML('afterbegin', `<div class="btns" style="margin:0 0 10px">${btn('printStock', '🏷 Print QR labels')}${D.me.role === 'superadmin' ? btn('printRacks', '🏷 Rack labels') : ''}</div>`);
  if (tab === 'Picking') m.insertAdjacentHTML('afterbegin', `<div class="btns" style="margin:0 0 10px">${btn('printPick', '🖨 Print pick list')}</div>`);
  if (tab === 'Putaway' && isBoss()) {
    const rows = D.stock.filter(s => s.rack && s.bal > 0 && s.bal === s.qty && !(s.so_no && D.picks.some(p => p.so_no === s.so_no && p.item_no === s.item_no && p.picked > 0)));
    m.insertAdjacentHTML('beforeend', panel(`Putaway reverse (${rows.length})`, table(['Item', 'Qty', 'Rack', 'Date', 'Reverse'],
      rows.map(s => [key(s), s.bal, esc(s.rack), s.d, `<button class="danger sm" onclick="putRev(${s.id})">⟲ Reverse</button>`])) + '<p class="hint">Only stock that is not picked yet can be reversed — it goes back to Putaway pending.</p>'));
  }
  if (tab === 'Reports') {
    const loc = new Date(Date.now() - new Date().getTimezoneOffset() * 60000), today = loc.toISOString().slice(0, 10), wk = new Date(loc - 6 * 864e5).toISOString().slice(0, 10);
    const U = {}; D.log.forEach(l => { if (!l.uid || !l.d || l.d < wk) return; const a = String(l.action).toUpperCase(), u = U[l.uid] = U[l.uid] || { pt: 0, p: 0, w: 0, k: 0 };
      if (a === 'PICKED') { u.p += +l.qty || 0; if (l.d === today) u.pt += +l.qty || 0; } else if (a === 'PUTAWAY') u.w += +l.qty || 0; else if (a === 'PACKED') u.k += +l.qty || 0; });
    m.insertAdjacentHTML('beforeend', panel('👥 Picker / user productivity (last 7 days)', table(['User', 'Picked today', 'Picked (7d)', 'Putaway (7d)', 'Packed (7d)'],
      Object.entries(U).sort((a, b) => b[1].p - a[1].p).map(([u, v]) => [esc(u), v.pt, v.p, v.w, v.k]))));
  }
}


/* ================= v12: Picking cards + picking window (same w_pick logic) ================= */
(function () {
  const vp = document.querySelector('meta[name=viewport]'); if (vp) vp.content = 'width=device-width,initial-scale=1,minimum-scale=1,viewport-fit=cover';   // phone must not zoom out
  const st = document.createElement('style');
  st.textContent = `
html,body{max-width:100%;overflow-x:hidden}main,.panel,.body{min-width:0;max-width:100%}
@media(max-width:640px){input,select{font-size:16px!important}}
.pst{display:flex;flex-wrap:wrap;gap:8px 26px;margin-bottom:10px}.pst div{display:flex;flex-direction:column}.pst small{color:var(--mut)}.pst b{font-size:22px;color:var(--dark)}
.pcs{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}
.pc2{border:1px solid var(--line);border-left:5px solid var(--pri);border-radius:4px;background:#fff;padding:8px 11px;cursor:pointer;transition:transform .12s,box-shadow .12s}
.pc2:hover{transform:translateY(-2px);box-shadow:0 5px 14px #1f4e8c2e}.pc2:active{transform:scale(.98)}
.pc2h{display:flex;justify-content:space-between;align-items:center;gap:6px;color:var(--dark);font-size:14px}.pc2c{color:var(--mut);font-size:12px}.pc2m{font-size:12px;margin:3px 0 5px}
#pm{position:fixed;inset:0;background:#0007;z-index:97;display:flex;align-items:center;justify-content:center;padding:14px;animation:cardin .25s both}
.pmw{background:#f5f8fd;border:2px solid #3f78bd;border-radius:4px;width:100%;max-width:980px;max-height:94vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 14px 40px #0006}
.pmt{background:linear-gradient(#3f78bd,#2d5f9f);color:#fff;font-weight:700;padding:8px 12px;display:flex;justify-content:space-between;align-items:center}
.pmt button{margin:0;padding:2px 9px;background:#d9534f;color:#fff;border-color:#a61f1f;min-height:0}
.pmb{overflow:auto;padding:10px 14px;flex:1}.pmf{display:flex;gap:8px;justify-content:flex-end;padding:9px 12px;border-top:1px solid var(--line);background:#e8eff8}
.pmh{display:flex;justify-content:space-between;gap:14px;align-items:flex-end;flex-wrap:wrap;margin-bottom:6px}.pmh b{font-size:15px;color:var(--dark)}.pmh .pbar{width:240px;height:10px}
.pmsec{margin:10px -14px 6px;padding:6px 14px;font-weight:700;color:var(--dark);background:linear-gradient(#f3f7fc,#dfe9f6);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.pl{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;border:1px solid var(--line);border-left:5px solid var(--pri);background:#fff;border-radius:4px;padding:9px 12px;margin:7px 0}
.pn{width:26px;height:26px;border-radius:50%;background:#1f5ea8;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:700;flex:0 0 auto}
.pr{color:var(--pri);min-width:54px}.pi{flex:1;min-width:130px;display:flex;flex-direction:column}.pi small{color:var(--mut)}.pq{font-size:15px}.pq b{font-size:20px}
.pl .ib input{margin:0 2px}.pl .warn{background:linear-gradient(#f59e0b,#d97706);color:#fff;border-color:#b45309}.pl .hint{flex-basis:100%;margin:0}
.psoh{cursor:pointer}.psoa{font-style:normal;color:var(--pri)}.pso.open .psoa{transform:rotate(90deg)}.psob{display:none;margin:-3px 0 10px 26px}.pso.open .psob{display:block}
.pmt2{width:100%;border-collapse:collapse}.pmt2 th,.pmt2 td{border:1px solid #dbe4f0;padding:6px 9px;text-align:left}.pmt2 th{background:#e6eef9}.pmw .sc2{overflow-x:auto}
@media(max-width:640px){#pm{padding:0}.pmw{max-height:100%;height:100%;border-radius:0;border:0}.pmh .pbar{width:100%}.pi{flex-basis:60%}.pl .ib{width:100%}.pcs{grid-template-columns:1fr}.pmf button{flex:1}}
.pc2c small{text-transform:uppercase;font-size:10.5px;letter-spacing:.4px}.pc2c b{color:var(--txt);font-size:13px}.pc2h small{text-transform:uppercase;font-size:10.5px;color:var(--mut);letter-spacing:.4px}.pmh{gap:30px;justify-content:flex-start}.pmh .pf b{font-size:17px;color:var(--dark)}
.pcg{display:grid;grid-template-columns:repeat(auto-fit,minmax(56px,1fr));gap:6px;margin:7px 0}.pcg div,.pf{display:flex;flex-direction:column}.pcg small,.pf small{color:var(--mut);font-size:10.5px;text-transform:uppercase;letter-spacing:.4px}.pcg b{font-size:16px}.pf b{font-size:15px}.pl .ib{align-items:flex-end}.pl .warn,.alv .warn{background:linear-gradient(#f59e0b,#d97706);color:#fff;border-color:#b45309}.pcs{grid-template-columns:repeat(auto-fill,minmax(270px,1fr))}
@media(max-width:640px){.psob{margin-left:8px}}
body.dark .pmw,body.dark .pc2,body.dark .pl{background:#16212f}body.dark .pmf,body.dark .pmt2 th{background:#1b2a3d}body.dark .pmt2 td{background:#16212f}`;
  document.head.appendChild(st);
})();

let PM = null;   // one SO no, or an array of SO nos (merged picking)
const PMO = new Set();   // pick task ids whose rack list is open
function pmToggle(id, head) { head.parentElement.classList.toggle('open') ? PMO.add(id) : PMO.delete(id); }
const SEL = new Set();   // SO nos ticked on the Assign screen
let ASG = '';            // picker chosen for merged assign
const inPM = so => Array.isArray(PM) ? PM.includes(so) : so === PM;
const pmName = () => Array.isArray(PM) ? PM.join(', ') : PM;
function selSO(el) { el.checked ? SEL.add(el.dataset.so) : SEL.delete(el.dataset.so); selPaint(); }
function selAll(on) { document.querySelectorAll('.sosel').forEach(e => { if (e.closest('tr').style.display === 'none') return; e.checked = on; on ? SEL.add(e.dataset.so) : SEL.delete(e.dataset.so); }); selPaint(); }
function selPaint() { document.querySelectorAll('.selN').forEach(e => e.textContent = SEL.size); }
function printSel() { if (!SEL.size) return toast('Tick at least one SO', 1); printPick([...SEL]); }
function openMine() { PM = pickGroups().map(([so]) => so); renderPM(); }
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
// one row per SO with live picking status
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
const pickGroups = () => { const g = {}; D.picks.filter(p => p.approved && p.picker === D.me.id).forEach(p => (g[p.so_no] = g[p.so_no] || []).push(p)); return Object.entries(g).filter(([, a]) => a.some(p => p.picked < p.qty)); };
const fifoRack = p => { const r = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0 && s.rack).sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id)[0]; return r ? r.rack : (p.rack || ''); };
const lineMx = p => Math.min(p.qty - p.picked, pickStock(p).found);

// every location holding this SO + Item (oldest first). rack '' = Putaway area (only after approval)
const rkN = r => String(r || '').trim().toUpperCase();
function pickLocs(p) {
  const rows = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0)
    .sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id);
  const okPut = putDel(p, 'done'), m = new Map();
  rows.forEach(s => { const k = rkN(s.rack); if (!k && !okPut) return;
    if (!m.has(k)) m.set(k, { rack: k, bal: 0, key: p.id + '_' + (k.replace(/[^A-Z0-9]/g, c => '_' + c.charCodeAt(0)) || '_P') });
    m.get(k).bal += s.bal; });
  return [...m.values()].sort((a, b) => !a.rack - !b.rack);   // racks first, Putaway area last
}
// only the locations needed to cover the pending qty (oldest stock first); take = qty to pick there
function pickPlan(tasks) {
  const used = {}, plan = new Map();
  tasks.forEach(p => { let left = p.qty - p.picked; const a = [];
    for (const l of pickLocs(p)) {
      if (left <= 0) break;
      const u = [p.so_no, p.item_no, l.rack].join('|'), take = Math.min(left, l.bal - (used[u] || 0));
      if (take <= 0) continue;
      used[u] = (used[u] || 0) + take; left -= take; a.push({ ...l, take });
    }
    plan.set(p.id, a); });
  return plan;
}
const locText = a => [...new Set([...pickPlan(a).values()].flat().map(l => l.rack || 'Putaway area'))].join(', ') || '—';
// checks one location entry; returns an error text or ''
function locErr(p, l, q, scan) {
  if (!l) return 'This location has no stock now — refresh';
  if (l.rack && !rkN(scan)) return `Scan / enter rack ${l.rack}`;
  if (l.rack && rkN(scan) !== l.rack) return `Wrong location "${scan}" — pick only from ${l.rack}`;
  if (q > l.bal) return `${l.rack || 'Putaway area'}: only ${l.bal} available`;
  return '';
}
async function pickLoc(id, key) {
  const p = D.picks.find(x => x.id === id); if (!p) return;
  const l = pickLocs(p).find(x => x.key === key), q = +($('n' + key) || {}).value, pend = p.qty - p.picked;
  if (!(q > 0)) return toast('Enter the qty', 1);
  if (q > pend) return toast(`Qty cannot be more than pending (${pend})`, 1);
  const err = locErr(p, l, q, ($('k' + key) || {}).value || ''); if (err) return toast(err, 1);
  if (!confirm(`Pick ${q} from ${l.rack || 'Putaway area'}?` + (q < pend ? ` ${pend - q} will stay pending.` : ''))) return;
  if (await act('w_pick', { p: id, p_rack: l.rack, p_qty: q }) !== null) {
    ['n', 'k'].forEach(x => { const e = $(x + key); if (e) e.value = e.defaultValue; });
    renderPM(); toast(q < pend ? `${q} picked — ${pend - q} still pending` : `${q} picked — pick done`);
  }
}

// replaces the picking table with small cards (tap a card = open the picking window); everything else on the screen stays
function pickSwap() {
  const m = PT || $('main'), sec = m.querySelector('section.panel'); if (!sec) return;
  const G = pickGroups(); let need = 0, got = 0, avail = 0;
  G.forEach(([, a]) => a.forEach(p => { need += p.qty; got += p.picked; avail += lineMx(p); }));
  const cards = G.map(([so, a]) => {
    const open = a.filter(p => p.picked < p.qty), n = a.reduce((x, p) => x + p.qty, 0), g = a.reduce((x, p) => x + p.picked, 0);
    const stt = open.every(p => lineMx(p) <= 0) ? (open.some(p => pickStock(p).putLocked > 0) ? 'Putaway — approval needed' : 'No stock') : open.some(p => lineMx(p) < p.qty - p.picked) ? 'Short stock — pending' : 'Ready';
    const o = D.so.find(x => x.so_no === so);
    const pendN = n - g, can = open.reduce((x, p) => x + lineMx(p), 0);
    return `<div class="pc2" data-so="${esc(so)}" onclick="openPick(this.dataset.so)"><div class="pc2h"><span><small>SO No</small><br><b>${esc(so)}</b></span>${badge(stt)}</div><div class="pc2c"><small>Location</small> <b>${esc(locText(open))}</b></div><div class="pc2c"><small>Items</small> <b>${a.slice(0, 3).map(p => esc(p.item_no)).join(', ')}${a.length > 3 ? ' +' + (a.length - 3) + ' more' : ''}</b></div>
      <div class="pcg"><div><small>Items</small><b>${a.length}</b></div><div><small>Required</small><b>${n}</b></div><div><small>Picked</small><b>${g}</b></div><div><small>Pending</small><b>${pendN}</b></div><div><small>Can pick now</small><b>${can}</b></div></div>${prog(g, n)}</div>`;
  }).join('');
  const all = G.flatMap(([, a]) => a), open = all.filter(p => p.picked < p.qty);
  const merged = G.length < 2 ? '' : `<div class="pc2" onclick="openMine()"><div class="pc2h"><span><small>Merged picking</small><br><b>${G.length} SO</b></span>${badge('Picking pending')}</div><div class="pc2c"><small>SO No</small> <b>${G.map(([so]) => esc(so)).join(', ')}</b></div><div class="pc2c"><small>Location</small> <b>${esc(locText(open))}</b></div>
    <div class="pcg"><div><small>Lines</small><b>${all.length}</b></div><div><small>Required</small><b>${need}</b></div><div><small>Picked</small><b>${got}</b></div><div><small>Pending</small><b>${need - got}</b></div><div><small>Can pick now</small><b>${avail}</b></div></div>${prog(got, need)}</div>`;
  const d = document.createElement('div');
  d.innerHTML = panel(`Picking (${G.length})`, `<div class="pst"><div><small>Status</small><b>${G.length ? 'In Process' : '—'}</b></div><div><small>Open orders</small><b>${G.length}</b></div><div><small>Required qty</small><b>${need}</b></div><div><small>Stock available</small><b>${avail}</b></div><div><small>Picked</small><b>${got}${need ? ' (' + Math.round(got / need * 100) + '%)' : ''}</b></div></div>` + (cards ? `<div class="pcs">${merged || cards}</div>` : '<p class="hint">No picking tasks.</p>'));
  sec.replaceWith(d.firstElementChild);
}
function openPick(so) { PM = so; renderPM(); }
function closePick() { PM = null; PMO.clear(); const e = $('pm'); if (e) e.remove(); document.body.style.overflow = ''; }
function renderPM() {
  if (PM == null || !D || !D.me) return;
  let el = $('pm'); if (!el) { el = document.createElement('div'); el.id = 'pm'; el.onclick = e => { if (e.target === el) closePick(); }; document.body.appendChild(el); document.body.style.overflow = 'hidden'; }
  const saved = {}; el.querySelectorAll('input').forEach(i => { if (i.id && i.value !== i.defaultValue) saved[i.id] = i.value; });
  const all = D.picks.filter(p => inPM(p.so_no) && p.approved && p.picker === D.me.id), open = all.filter(p => p.picked < p.qty);
  if (!open.length) { closePick(); toast('All picked for ' + pmName() + ' ✔ — now in Packing'); return; }
  const need = all.reduce((a, p) => a + p.qty, 0), got = all.reduce((a, p) => a + p.picked, 0), multi = Array.isArray(PM);
  // one row per SO + Item; click it to see every rack holding that stock. Suggested qty (oldest first) is pre-filled.
  const plan = pickPlan(open);
  // walking order by first suggested rack; SO rows with nothing to pick go last
  const at = p => { const l = plan.get(p.id)[0]; return l ? [l.rack ? 0 : 1, l.rack] : [2, '']; };
  const lines = [...open].sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1].localeCompare(at(b)[1], undefined, { numeric: true })).map((p, i) => {
    const st = pickStock(p), pend = p.qty - p.picked, locs = pickLocs(p), isOpen = PMO.has(p.id) || open.length === 1;
    const racks = locs.map(l => {
      const mx = Math.min(pend, l.bal), sug = plan.get(p.id).find(x => x.key === l.key), rk = l.rack || 'Putaway area';
      return `<div class="pl rk">
        <div class="pf pi"><small>Rack</small><b class="pr">📍 ${esc(rk)}</b></div>
        <div class="pf"><small>Qty in rack</small><b>${l.bal}</b></div>
        <span class="ib">${l.rack ? `<label class="pf"><small>Scan rack</small><input id="k${l.key}" placeholder="${esc(l.rack)}" style="width:100px"></label>${cam('k' + l.key)}` : ''}
        <label class="pf"><small>Qty to pick</small><input id="n${l.key}" type="number" min="1" max="${mx}" value="${sug ? sug.take : ''}" style="width:84px" oninput="if (+this.value > ${mx}) this.value = ${mx}; pickHint('${l.key}',${pend},${mx})"></label>
        <button id="pb${l.key}" class="primary sm" onclick="pickLoc(${p.id},'${l.key}')">✔ Pick</button></span>
        <span id="ph${l.key}" class="hint"></span></div>`;
    }).join('');
    const count = locs.filter(l => l.rack).length;
    return `<div class="pso${isOpen ? ' open' : ''}">
      <div class="pl psoh" onclick="pmToggle(${p.id},this)"><span class="pn">${i + 1}</span>
        <div class="pf"><small>SO No</small><b>${esc(p.so_no)}</b></div>
        <div class="pf pi"><small>Item / Material</small><b>${esc(p.item_no)}</b></div>
        <div class="pf"><small>To pick</small><b>${pend}</b></div>
        <div class="pf"><small>Stock</small><b>${locs.reduce((a, l) => a + l.bal, 0)}</b></div>
        <div class="pf"><small>Racks</small><b>${count}</b></div><i class="psoa">▶</i></div>
      <div class="psob">${racks || `<p class="hint">${st.putLocked ? '' : 'No stock in any location for this SO + Item'}</p>`}${st.putLocked ? putNote(p, st.putLocked) : ''}</div></div>`;
  }).join('');
  const rows = all.map(p => { const pend = p.qty - p.picked, f = pickStock(p).found, mx = Math.min(pend, f);
    return `<tr>${multi ? `<td>${esc(p.so_no)}</td>` : ''}<td>${esc(p.item_no)}</td><td>${p.qty}</td><td>${pend > 0 ? f : '—'}</td><td>${p.picked}</td><td>${badge(pend <= 0 ? 'Done' : mx <= 0 ? (pickStock(p).putLocked ? 'Putaway — approval needed' : 'No stock') : mx < pend ? 'Short stock — pending' : 'Ready')}</td></tr>`; }).join('');
  const title = multi ? `Merged Picking — ${PM.length} SO` : `Picking — SO ${esc(PM)}`;
  const info = multi ? `<div class="pf"><small>SO Nos</small><b>${esc(pmName())}</b></div>`
    : `<div class="pf"><small>SO No</small><b>${esc(PM)}</b></div>`;
  el.innerHTML = `<div class="pmw"><div class="pmt"><span>${title}</span><button onclick="closePick()">✖</button></div><div class="pmb">
    <div class="pmh">${info}<div>${prog(got, need)} ${need ? Math.round(got / need * 100) : 0}%</div></div>
    <div class="pmsec">🚶 Click an SO row to see all its racks</div>${lines}
    <div class="pmsec">📦 Materials</div><div class="sc2"><table class="pmt2"><tr>${multi ? '<th>SO No</th>' : ''}<th>Item</th><th>Need</th><th>Stock found</th><th>Picked</th><th>Status</th></tr>${rows}</table></div></div>
    <div class="pmf"><button onclick="closePick()">Close</button><button onclick="printPick(PM)">📄 Pick List</button><button class="primary" onclick="pickAll()">✔ Submit Picking</button></div></div>`;
  Object.keys(saved).forEach(id => { const e = $(id); if (e) e.value = saved[id]; });
}
// Submit Picking = the same w_pick for every line (qty + rack as typed)
async function pickAll() {
  const lines = D.picks.filter(p => inPM(p.so_no) && p.approved && p.picker === D.me.id && p.picked < p.qty), jobs = [], used = {};
  for (const p of lines) {
    let sum = 0;
    for (const l of pickLocs(p)) {
      const e = $('n' + l.key), q = e ? +e.value : 0; if (!(q > 0)) continue;
      // a pre-filled qty alone is not a pick: the rack must be scanned (Putaway area: its SO row must be open)
      if (l.rack ? !rkN(($('k' + l.key) || {}).value) : !e.closest('.pso.open')) continue;
      const u = [p.so_no, p.item_no, l.rack].join('\u0001'); used[u] = (used[u] || 0) + q; sum += q;
      const err = locErr(p, l, used[u], ($('k' + l.key) || {}).value || '');
      if (err) return toast(`${p.so_no} / ${p.item_no}: ${err}`, 1);
      jobs.push({ id: p.id, rk: l.rack, q });
    }
    if (sum > p.qty - p.picked) return toast(`${p.item_no}: total qty ${sum} is more than pending (${p.qty - p.picked})`, 1);
  }
  if (!jobs.length) return toast('Nothing to submit — open an SO row, scan the rack and enter the qty', 1);
  if (!confirm(`Submit picking for ${jobs.length} location line(s)? It will be deducted from stock.`)) return;
  let n = 0; for (const j of jobs) { if (await act('w_pick', { p: j.id, p_rack: j.rk, p_qty: j.q }) === null) break; n++; }
  if (n) toast(n + ' line(s) picked');
}


/* ================= v13: SAP-style UI (menu bar, toolbar, tabs, titles, ALV, tiles) — no logic change ================= */
(function () {
  const st = document.createElement('style');
  st.textContent = `
aside,#menuBtn,#scrim{display:none!important}
body:not(.nologin):not(.dark){background:#e6edf6}
body.nologin #sapmenu,body.nologin #tabs,body.nologin .tbx{display:none}
body:not(.nologin) header .brand,body:not(.nologin) #menuBtn{display:none}
body:not(.nologin) header{top:26px;height:40px;background:linear-gradient(#fbfdff,#e4edf8);color:var(--txt);border-bottom:1px solid #b7c8de}
body:not(.nologin) .uchip{background:#fff;border-color:#9fb4cf;color:var(--txt)}
body:not(.nologin) #who button{background:#fff;border-color:#9fb4cf;color:#1f4e8c}
#sapmenu{position:sticky;top:0;z-index:8;height:26px;display:flex;align-items:center;gap:2px;padding:0 8px;background:#fff;border-bottom:1px solid #d7e0ec;font-size:13px}
#sapmenu img{width:20px;height:20px;margin-right:10px;object-fit:contain}
#sapmenu button{border:0;background:none;padding:2px 11px;margin:0;font-weight:400;min-height:0;border-radius:2px}#sapmenu button:hover{background:#dbeafe;filter:none}
.tbx{display:flex;align-items:center;gap:6px;margin:0 6px}
.tc{width:26px;height:26px;min-height:0!important;border-radius:50%;border:0;margin:0;padding:0;color:#fff;font-weight:700;font-size:14px;line-height:26px;text-align:center;box-shadow:0 1px 2px #0004}
.tc.g{background:#188038}.tc.o{background:#f0a30a}.tc.r{background:#e0692a}.tc.s{background:none;color:#2f5f9e;box-shadow:none;font-size:17px;border-radius:3px}
.tsep{width:1px;height:22px;background:#b7c8de;margin:0 4px}
body:not(.nologin) .cmd{flex:0 1 420px;max-width:420px}
#cmd{border-color:#8fa9cb;border-radius:2px}
#tabs{position:sticky;top:66px;z-index:7;display:flex;overflow-x:auto;background:linear-gradient(#eaf1fb,#c9daef);border-bottom:2px solid #8fa9cb;padding:0 4px}
#tabs .tb{display:flex;align-items:center;gap:7px;margin:0;border:0;border-radius:0;border-bottom:3px solid transparent;background:none;padding:9px 16px;font-weight:700;color:#1f3a5e;white-space:nowrap;min-height:0;font-size:14px}
#tabs .tb:hover{background:#ffffff77;filter:none}#tabs .tb.on{background:linear-gradient(#fff6d6,#f6e2a0);border-bottom-color:#2f6db5}
#tabs .tb .ic{color:#2f6db5}#tabs .car{font-style:normal;font-size:11px;opacity:.7}
#tabs em,#dd .nb{background:#d97706;color:#fff;border-radius:9px;font-style:normal;font-size:10.5px;padding:0 6px;line-height:17px}
#dd{position:fixed;z-index:120;background:#fff;border:1px solid #8fa9cb;box-shadow:0 6px 18px #0004;min-width:190px;animation:cardin .15s both}
#dd button{display:flex;justify-content:space-between;align-items:center;gap:16px;width:100%;margin:0;border:0;border-radius:0;background:#fff;text-align:left;padding:8px 14px;font-weight:400;min-height:0}#dd button:hover{background:#dbeafe;filter:none}
.ptitle{margin:-10px -10px 10px;padding:7px 14px;font:italic 700 18px Arial,sans-serif;color:#000;background:linear-gradient(#fff,#eef3fa);border-bottom:1px solid #d7e0ec}
.panel{border:1px solid #9fb4cf;border-radius:3px}
.panel>.bar{font-style:italic;font-weight:700;color:#14304f;background:linear-gradient(#fff,#e1ebf7);border-bottom:1px solid #c3d2e5}
.panel>.bar:before{content:"▣";color:var(--pri);margin-right:9px;font-style:normal}
th{background:linear-gradient(#eef4fb,#c9d9ee);color:#14304f;border-color:#9fb4cf}
.scroll{border:1px solid #8fa9cb}
.alvbar{flex-wrap:wrap;padding:9px 10px;background:#f0f4f9;border:1px solid #cfd9e6;border-bottom:0}
.alvbar .vsel,.alvbar .tcol{border-radius:16px;font-weight:700;padding:6px 12px;border-color:#8fa9cb}.alvbar .tcol{font-weight:400}
.alvbar .tq{flex:1;max-width:none;min-width:110px;border-color:#8fa9cb}.ib2{background:none;border:0;font-size:17px;padding:2px 6px;margin:0}
.tiles .tile{align-items:center;text-align:center;background:#dde5f0;border:1px solid #c7d3e3;border-radius:2px;padding:18px 10px;gap:4px}
.tiles .tile .ti{display:none}.tiles .tile b{order:-1;margin:0;font-size:32px;color:#1f5ea8}
.tiles .tile .tn{font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#5b6b80;font-weight:700}
.tiles .t-amber b{color:#d97706}.tiles .t-orange b{color:#ea580c}.tiles .t-red b{color:#c62828}.tiles .t-violet b{color:#6d28d9}.tiles .t-teal b{color:#0d9488}.tiles .t-pink b{color:#db2777}
body.dark #sapmenu,body.dark #tabs,body.dark:not(.nologin) header{background:#121c2a;color:var(--txt);border-color:#2a3a50}
body.dark #tabs .tb{color:#cfe0f5}body.dark #tabs .tb.on{background:#1f3a5e}body.dark #dd,body.dark #dd button{background:#16212f;color:var(--txt)}
body.dark .ptitle,body.dark .panel>.bar{background:#1b2a3d;color:#e4ebf5}body.dark .tiles .tile{background:#1a2738;border-color:#2a3a50}
@media(max-width:640px){#sapmenu .mi{display:none}#sapmenu:after{content:"NIRAX EWMS";font-weight:700;color:#1f4e8c}.tbx.tcl,.tbx .opt{display:none}#tabs .tb{padding:9px 11px}.ptitle{font-size:16px}}`;
  document.head.appendChild(st);
  const hd = document.querySelector('header'), cmd = hd.querySelector('.cmd');
  const bar = document.createElement('div'); bar.id = 'sapmenu';
  bar.innerHTML = '<img src="icon-192.png" alt="N">' + ['Document', 'Edit', 'Goto', 'Settings', 'System', 'Help'].map(n => `<button class="mi" data-dd="${n}" onclick="topMenu(this,'${n}')">${n}</button>`).join('');
  document.body.insertBefore(bar, hd);
  const tabs = document.createElement('div'); tabs.id = 'tabs'; hd.after(tabs);
  const l = document.createElement('div'); l.className = 'tbx tcl'; l.innerHTML = '<button class="tc g" title="Execute command" onclick="cmdGo({key:\'Enter\',target:$(\'cmd\')})">✔</button>';
  hd.insertBefore(l, cmd);
  const r = document.createElement('div'); r.className = 'tbx';
  r.innerHTML = '<button class="tc g" title="Back" onclick="tabBack()">←</button><button class="tc o" title="Home" onclick="show(\'Home\')">↑</button><button class="tc r" title="Close / cancel" onclick="tabCancel()">✖</button><span class="tsep opt"></span><button class="tc s opt" title="Print" onclick="window.print()">🖨</button><button class="tc s opt" title="Find" onclick="tabFind()">🔍</button>';
  hd.insertBefore(r, hd.querySelector('#who'));
})();

const TABS = [['Home', null], ['Inbound', ['Inbound', 'Putaway']], ['Outbound', ['Sales Order', 'Assign', 'Picking', 'Packing']], ['Stock', ['Stock']], ['Production', ['Production']], ['Reports & Logs', ['Reports', 'Recycle Bin']], ['Admin', ['Approvals', 'Users']]];
const TGI = { 'Home': 'Home', 'Inbound': 'Inbound', 'Outbound': 'Packing', 'Stock': 'Stock', 'Production': 'Production', 'Reports & Logs': 'Reports', 'Admin': 'Users' };
const TITLE = { 'Home': 'Dashboard', 'Inbound': 'Goods Receipt (Inbound)', 'Putaway': 'Putaway Confirmation', 'Stock': 'Stock Overview', 'Sales Order': 'Create Sales Order', 'Assign': 'Assign Picker', 'Picking': 'Pick & Confirm', 'Packing': 'Packing', 'Production': 'Production Material Register', 'Approvals': 'Approval Worklist', 'Recycle Bin': 'Recycle Bin', 'Reports': 'Reports & Logs', 'Users': 'Users & Permissions' };
const tabHist = [];
function pendCounts() {
  return { 'Putaway': D.stock.filter(s => !s.rack).length, 'Assign': D.picks.filter(p => p.picked < p.qty && !p.picker).length,
    'Picking': D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id).length, 'Packing': D.picks.filter(p => p.packed < p.picked).length,
    'Approvals': D.dels.filter(d => d.status === 'pending').length };
}
function ddClose() { const d = $('dd'); if (d) d.remove(); }
function ddOpen(anchor, key, items) {
  const was = $('dd') && $('dd').dataset.k === key; ddClose(); if (was) return;
  const d = document.createElement('div'); d.id = 'dd'; d.dataset.k = key;
  items.forEach(([label, fn, n]) => { const b = document.createElement('button'); b.innerHTML = `<span>${label}</span>${n ? `<span class="nb">${n}</span>` : ''}`; b.onclick = () => { ddClose(); fn(); }; d.appendChild(b); });
  document.body.appendChild(d); const rc = anchor.getBoundingClientRect();
  d.style.left = Math.max(2, Math.min(rc.left, innerWidth - d.offsetWidth - 4)) + 'px'; d.style.top = rc.bottom + 'px';
}
document.addEventListener('click', e => { if (!e.target.closest('[data-dd]')) ddClose(); });
function tabDD(el, i) { const c = pendCounts(), vis = TABS[i][1].filter(can); ddOpen(el, 'g' + i, vis.map(x => [ico(x, 16) + ' ' + x, () => show(x), c[x]])); }
function topMenu(el, n) {
  if (!D || !D.me) return;
  const M = {
    Document: [['Refresh', () => load()], ['Print', () => window.print()], ...(isBoss() ? [['Backup (Excel)', () => backup()]] : [])],
    Edit: [['Search', () => tabFind()]],
    Goto: Object.keys(ICON).filter(can).map(x => [x, () => show(x)]),
    Settings: [['Dark / Light mode', () => toggleDark()], ['Change password', () => password()]],
    System: [['Log off', () => logout()]],
    Help: [['Contact / Support', () => helpContact()], ['About NIRAX EWMS', () => toast('NIRAX EWMS • Client 100 • Warehouse Management')]]
  };
  ddOpen(el, n, M[n] || []);
}
function tabBack() { tabHist.pop(); const p = tabHist.pop(); show(p || 'Home'); }
function tabCancel() { if (PM != null) closePick(); else show('Home'); }
function tabFind() { const q = document.querySelector('#main .tq, #main .search') || $('cmd'); if (q) { q.scrollIntoView({ block: 'center' }); q.focus(); } }
function sapAfter() {
  if (!D || !D.me) return;
  const m = PT || $('main'); if (!m) return;
  if (!PT && tabHist[tabHist.length - 1] !== tab) { tabHist.push(tab); if (tabHist.length > 30) tabHist.shift(); }
  m.insertAdjacentHTML('afterbegin', `<h2 class="ptitle">${esc(TITLE[tab] || tab)}</h2>`);
  const el = $('tabs'), c = pendCounts();
  el.innerHTML = TABS.map(([g, items], i) => {
    const vis = (items || [g]).filter(can); if (!vis.length) return '';
    const direct = vis.length === 1, n = vis.reduce((a, x) => a + (c[x] || 0), 0);
    return `<button class="tb${vis.includes(tab) ? ' on' : ''}" data-dd="g${i}" onclick="${direct ? `show('${vis[0]}')` : `tabDD(this,${i})`}">${ico(TGI[g], 16)}<span>${g}</span>${direct ? '' : '<i class="car">▾</i>'}${n ? `<em>${n}</em>` : ''}</button>`;
  }).join('');
}
/* ---- Help > Contact / Support ---- */
function helpContact() {
  const o = overlay(`<div style="background:#fff;color:#1b2a3d;border:2px solid #3f78bd;border-radius:4px;width:340px;max-width:100%;overflow:hidden;text-align:left">
    <div style="background:linear-gradient(#3f78bd,#2d5f9f);color:#fff;font-weight:700;padding:8px 12px">Help — Contact / Support</div>
    <div style="padding:14px 16px;line-height:2">
      <div>📧 <a href="mailto:nikhil121603@gmail.com">nikhil121603@gmail.com</a></div>
      <div>📞 <a href="tel:+918975697144">8975697144</a></div>
    </div>
    <div style="padding:8px 12px;text-align:right;background:#e8eff8;border-top:1px solid #c9d6e6"><button id="hcX">Close</button></div></div>`);
  o.querySelector('#hcX').onclick = () => o.remove();
  o.onclick = e => { if (e.target === o) o.remove(); };
}


/* ---- Putaway-area stock: send for approval, pick only after approval ---- */
async function putAsk(id) {
  const p = D.picks.find(x => x.id === id); if (!p) return;
  if (putDel(p, 'pending')) return toast('Approval request is already pending', 1);
  const note = prompt('Sending an approval request to pick stock from the Putaway area — reason (optional):'); if (note === null) return;
  if (await act('w_req', { p: { kind: 'putpick', id, note: note.trim() } }) !== null)
    toast('Approval request sent — you can pick after it is approved');
}
document.head.insertAdjacentHTML('beforeend', '<style>.selb{display:inline-flex;align-items:center;gap:5px;font-weight:700;cursor:pointer;padding:2px 0}.selb input{display:inline-block!important;width:18px;height:18px;margin:0}</style>');
/* ---- Production material register: given to store / taken back (separate from main stock) ---- */
async function prodLoad() {
  if (!can('Production')) return;
  const from = () => db.from('prod_hold').select('*').order('id', { ascending: false });
  try {
    const [open, all, out] = await Promise.all([from().gt('bal', 0), from().limit(1000),
      db.from('prod_issue').select('*, prod_hold(so_no,item_no,mat,stkno)').order('id', { ascending: false }).limit(1000)]);
    const e = open.error || all.error || out.error;
    if (e) { PR.err = e.message; return; }
    PR = { hold: [...new Map([...all.data, ...open.data].map(r => [r.id, r])).values()], out: out.data, err: '' };
    if (!prCh) {   // own channel, so the main live updates are not affected
      prCh = db.channel('ewms-prod');
      ['prod_hold', 'prod_issue'].forEach(t => prCh.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => { if (D) refreshSoon(); }));
      prCh.subscribe();
    }
  } catch (e) { PR.err = e.message || String(e); }
}
const prWhat = r => [r.so_no && `SO ${r.so_no}${r.item_no ? '/' + r.item_no : ''}`, r.mat, r.stkno].filter(Boolean).map(esc).join(' • ');
const prTime = t => esc(new Date(t).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
function prodScreen(m) {
  if (PR.err) { m.innerHTML = panel('Production', `<p class="hint">Could not load: ${esc(PR.err)}. Run production.sql in Supabase, then refresh.</p>`); return; }
  const open = PR.hold.filter(h => h.bal > 0).sort((a, b) => a.id - b.id);
  const names = [...new Set([...PR.hold.map(h => h.given_by), ...PR.out.map(o => o.taken_by)])];
  const hist = [...PR.hold.map(h => ({ at: h.at, type: 'Given to store', what: prWhat(h), qty: h.qty, who: h.given_by, note: h.note, uid: h.uid })),
    ...PR.out.map(o => ({ at: o.at, type: 'Taken back', what: prWhat(o.prod_hold || {}), qty: o.qty, who: o.taken_by, note: o.note, uid: o.uid }))]
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  m.innerHTML = panel('Material given to store (date & time are automatic)', `
      <datalist id="prnames">${names.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="ib"><input id="prso" placeholder="SO no">${cam('prso')}<input id="pritem" placeholder="Item no"><input id="prmat" placeholder="Material">${cam('prmat')}<input id="prstk" placeholder="Stock no">
      <input id="prqty" type="number" min="0" placeholder="Qty"><input id="prby" list="prnames" placeholder="Given by (name)"><input id="prrack" placeholder="Kept at (rack)"><input id="prnote" placeholder="Note"><button class="primary" onclick="prodIn()">💾 Save</button></div>
      <p class="hint">Enter SO no or Material, the qty and the name of the person who gave it.</p>`)
    + panel(`In store now (${open.length})`, table(['SO / Material', 'Given on', 'Given by', 'Given qty', 'Taken back', 'Balance', 'Rack', 'Note', 'Take back'],
      open.map(h => [prWhat(h), prTime(h.at), esc(h.given_by), h.qty, h.qty - h.bal, h.bal, esc(h.rack || '—'), esc(h.note || '—'),
        `<span class="ib"><input id="prq${h.id}" type="number" min="0" max="${h.bal}" placeholder="Qty" style="width:80px"><input id="prw${h.id}" list="prnames" placeholder="Taken by (name)"><input id="prn${h.id}" placeholder="Note"><button class="primary sm" onclick="prodOut(${h.id},${h.bal})">📤 Give back</button></span>`])))
    + panel(`History (${hist.length})`, table(['Date & time', 'Type', 'SO / Material', 'Qty', 'Person', 'Note', 'Entry by'],
      hist.map(r => [prTime(r.at), badge(r.type), r.what, r.qty, esc(r.who), esc(r.note || '—'), esc(r.uid || '—')])));
}
async function prodIn() {
  const v = k => $('pr' + k).value.trim();
  const p = { so: v('so'), item: v('item'), mat: v('mat'), stkno: v('stk'), qty: +v('qty'), by: v('by'), rack: v('rack'), note: v('note') };
  if (!p.so && !p.mat) return toast('Enter SO no or Material', 1);
  if (!(p.qty > 0)) return toast('Enter the qty', 1);
  if (!p.by) return toast('Enter who gave the material', 1);
  if (await act('w_prod_in', { p }) !== null) toast('Saved — material is now in the store');
}
async function prodOut(id, bal) {
  const q = +$('prq' + id).value, who = $('prw' + id).value.trim();
  if (!(q > 0)) return toast('Enter the qty', 1);
  if (q > bal) return toast(`Only ${bal} left in store`, 1);
  if (!who) return toast('Enter who is taking the material', 1);
  if (!confirm(`Give ${q} of ${bal} to ${who}?`)) return;
  if (await act('w_prod_out', { p_id: id, p_qty: q, p_by: who, p_note: $('prn' + id).value.trim() }) !== null) toast(`${q} given to ${who}`);
}