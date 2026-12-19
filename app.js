/* ============================================================
   NIRAX EWMS v2 — app.js
   - Real time live data (koi bhi badlav karo, sab ko turant dikhe)
   - Module wise permissions (jitna auth, utna hi dikhe)
   - Stock search
   - Delete option with approval (har jagah)
   - Short close module (entry -> assign -> pick -> wapas putaway)
   - Inbound: SO/Item se YA Material se (scan option)
   - 1 user = 1 device login
   - v5: sidebar + SAP-style icons, user delete
   - v4: Recycle Bin (delete = bin mein safe, restore), confirm dialogs, reason zaroori, Excel backup, unsaved-form warning
   - v3: button permissions, stock edit, partial pick (approval), pick back, pick reverse (approval), SO delete only before assign
   ============================================================ */
const LIBS = { xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', qr: 'https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js' };
const _lp = {};
const lib = k => _lp[k] || (_lp[k] = new Promise((ok, no) => { const e = document.createElement('script'); e.src = LIBS[k]; e.onload = ok; e.onerror = () => { delete _lp[k]; no(new Error('Library load nahi hui — internet check karo')); }; document.head.appendChild(e); }));
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const mail = u => u.trim().toLowerCase() + '@fgwms.app';

let PT = null, soft = false;
let D, tab = 'Home', scanner, liveCh, liveTO, myTag, claimed = false;
let ibMode = 'so', stMode = 'so', stockQ = '', soQ = '', scQ = '', pwQ = '';

const ICON = { Home:'🏠', Inbound:'🚚', Putaway:'📥', Stock:'🗃️', 'Sales Order':'🧾', Assign:'📋', Picking:'🛒', Packing:'📦', 'Short Close':'🔁', Approvals:'✅', 'Recycle Bin':'♻️', Reports:'📊', Users:'👥' };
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
  'Short Close':'<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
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
const PERMS = ['Home','Inbound','Putaway','Stock','Sales Order','Assign','Picking','Packing','Short Close','Approvals','Recycle Bin','Reports'];

const isAdmin = () => ['admin','superadmin'].includes(D.me.role);
const isBoss = () => ['admin','superadmin','store'].includes(D.me.role);
// button level permissions (perms array mein 'Module:Button' ke naam se save hoti hain)
const ACT_PERMS = { 'Stock':['Edit','Delete'], 'Putaway':['Delete'], 'Sales Order':['Delete'], 'Assign':['Delete'],
  'Picking':['Partial','Back','Reverse','Delete'], 'Packing':['Delete'], 'Short Close':['Delete'] };
const canDo = k => D.me.role === 'superadmin' || (D.me.perms || []).includes(k);
const can = t => t === 'Home' ? true : t === 'Users' ? D.me.role === 'superadmin'
  : D.me.role === 'superadmin' || (D.me.perms || []).includes(t);

/* ---------------- login / session / live ---------------- */
async function load() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return loginScreen();
  if (!D) { try { const c = JSON.parse(localStorage.getItem('ewms_c') || 'null');
    if (c && c.uid === session.user.id && c.d && c.d.me && c.d.me.role !== 'pending') { D = c.d; show(tab); } } catch (e) {} }   // pehle purana data turant dikhao
  const { data, error } = await db.rpc('w_data');
  if (error) { toast(error.message, 1); return; }
  D = data;
  if (!D.me) return $('main').innerHTML = panel('User pending', '<p class="hint">Aapka user record nahi mila. Super admin se apna role banwao.</p>');
  if (!D.me.role || D.me.role === 'pending') return $('main').innerHTML = panel('Approval pending', '<p class="hint">Super admin se role lo — tab tak modules nahi dikhenge.</p>');

  if (!Array.isArray(D.sc) || !Array.isArray(D.dels) || !Array.isArray(D.me.perms))
    toast('⚠ Naya database.sql Supabase mein run karo — warna naye features kaam nahi karenge', 1);
  D.sc = Array.isArray(D.sc) ? D.sc : [];
  D.dels = Array.isArray(D.dels) ? D.dels : [];
  D.users = Array.isArray(D.users) ? D.users : [];
  D.stock = Array.isArray(D.stock) ? D.stock : [];
  D.so = Array.isArray(D.so) ? D.so : [];
  D.picks = Array.isArray(D.picks) ? D.picks : [];
  D.log = Array.isArray(D.log) ? D.log : [];
  D.trash = Array.isArray(D.trash) ? D.trash : [];
  if (!Array.isArray(D.me.perms)) D.me.perms = [];
  try { localStorage.setItem('ewms_c', JSON.stringify({ uid: session.user.id, d: { ...D, log: D.log.slice(0, 200) } })); } catch (e) {}

  // 1 user = 1 device: apna device tag register karo (naya login purane device ko kick karta hai)
  myTag = localStorage.getItem('ewms_dev');
  if (!myTag) {
    myTag = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'd' + Date.now() + Math.random().toString(36).slice(2);
    localStorage.setItem('ewms_dev', myTag);
  }
  if (D.me.sess !== myTag && !claimed) { claimed = true; db.rpc('w_online', { p: myTag }).catch(() => {}); }
  else if (D.me.sess && D.me.sess !== myTag) return kick();

  goLive();
  if (soft) { soft = false; softPaint(); } else show(tab);
  const lp = $('livepill'); if (lp) lp.classList.remove('show');
}

async function kick() {
  toast('Ye user ID doosre device pe login ho gaya — ek user ek device', 1);
  try { await db.auth.signOut(); } catch (e) {}
  setTimeout(() => location.reload(), 900);
}

function setStatus(ok){ const d=$('dot'),t=$('st'); if(d){ d.className=ok?'':'off'; t.textContent=ok?'Live • Ready':'Offline — reconnecting…'; } }
let wasSub = false;
function goLive() {
  if (liveCh) return;
  const c = db.channel('ewms-live');
  ['users','stock','so','picks','sc','dels','log'].forEach(t =>
    c.on('postgres_changes', { event: '*', schema: 'public', table: t }, x => onChange(t, x)));
  c.subscribe(st => {
    setStatus(st === 'SUBSCRIBED');
    if (st === 'SUBSCRIBED') { if (wasSub && D) load(); wasSub = true; }   // reconnect hone par data sync
  });
  liveCh = c;
}
// doosre user ka change turant local data mein patch -> bina poora reload kiye screen update (FAST)
function onChange(t, x) {
  if (!D) return;
  if (t === 'users' && x.eventType === 'DELETE' && x.old && x.old.id === D.me.id) return kick();
  if (t === 'users' && x.new && x.new.id === D.me.id) {
    if (x.new.sess && x.new.sess !== myTag) return kick();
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
// screen ko bina form/typing bigade repaint karta hai: sirf wahi panels badalte hain jinme user kaam nahi kar raha
function softPaint() {
  const cm = $('cam'); if (cm && cm.style.display === 'block') return $('livepill').classList.add('show');
  if (!D || !D.me) return;
  const m = $('main'), act = document.activeElement, aid = act && act.id, sel = act && act.selectionStart != null ? [act.selectionStart, act.selectionEnd] : null;
  PT = document.createElement('div'); show(tab); const nw = PT; PT = null;
  if (m.children.length !== nw.children.length || m.querySelector('.login-wrap')) { m.innerHTML = nw.innerHTML; return; }
  [...m.children].forEach((old, i) => {
    const neu = nw.children[i];
    const filling = old.querySelector('#sheet') && [...old.querySelectorAll('#sheet input')].some(x => x.value);   // entry form bhari hui
    const typing = act && old.contains(act) && !aid;                                                             // bina id wala input (table search etc.)
    if (filling || typing || old.querySelector('#sheet')) return;
    if (old.innerHTML !== neu.innerHTML) old.replaceWith(neu);
  });
  if (aid && act !== document.activeElement) { const el = $(aid); if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch (e) {} } }
  const lp = $('livepill'); if (lp) lp.classList.remove('show');
}
function cmdGo(e) {
  if (e.key !== 'Enter' || !D || !D.me) return;
  const q = e.target.value.trim().toLowerCase(), t = Object.keys(ICON).filter(can).find(x => x.toLowerCase() === q) || Object.keys(ICON).filter(can).find(x => x.toLowerCase().includes(q));
  if (t) { e.target.value = ''; show(t); } else toast('Aisa module nahi mila', 1);
}
function tfilter(i) {
  const q = i.value.toUpperCase(), box = i.closest('.alv'), rows = box.querySelectorAll('tbody tr'); let n = 0;
  rows.forEach(r => { const ok = !q || r.textContent.toUpperCase().includes(q); r.style.display = ok ? '' : 'none'; if (ok) n++; });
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

async function login() {
  const { error } = await db.auth.signInWithPassword({ email: mail($('u').value), password: $('p').value });
  if (error) toast(error.message, 1); else { claimed = false; load(); }
}
async function logout() { localStorage.removeItem('ewms_c'); await db.auth.signOut(); location.reload(); }
async function password() {
  const p = prompt('Naya password (kam se kam 8 characters)');
  if (!p) return;
  if (p.length < 8) return toast('Password chhota hai — 8+ characters rakho', 1);
  const { error } = await db.auth.updateUser({ password: p });
  toast(error ? error.message : 'Password badal gaya', !!error);
}
const inflight = new Set();
async function act(fn, args) {
  if (!navigator.onLine) { toast('Internet nahi hai — connection check karke dobara try karo', 1); return null; }
  const k = fn + JSON.stringify(args);
  if (inflight.has(k)) return null;                 // double tap / double click ignore
  inflight.add(k);
  try {
    const { data, error } = await db.rpc(fn, args);
    if (error) { toast(error.message, 1); return null; }
    await load();
    return data ?? true;
  } finally { inflight.delete(k); }
}
function loginScreen() {
  D = null; tab = 'Home'; claimed = false;
  if (liveCh) { try { liveCh.unsubscribe(); } catch (e) {} liveCh = null; }
  $('who').innerHTML = ''; $('nav').innerHTML = ''; document.body.classList.add('nologin');
  $('main').innerHTML = `<div class="login-wrap"><div class="login-card">
    <div class="lt">NIRAX EWMS — Log On</div>
    <div class="lh"><img src="logo.png" alt="N"><div><h1>Extended Warehouse Management</h1><p>NIRAX EWMS</p></div></div>
    <div class="lf"><label>Client<input value="100" readonly></label>
    <label>User<input id="u" autocomplete="username"></label>
    <label>Password<input id="p" type="password" autocomplete="current-password" onkeydown="if(event.key==='Enter')login()"></label>
    <button class="primary" style="margin:8px 0 0 90px" onclick="login()">✔ Log On</button>
    <p class="hint">Account nahi hai? Admin se banwao.</p></div></div></div>`;
}

/* ---------------- chhote helpers ---------------- */
const panel = (title, html) => `<section class="panel"><div class="bar">${title}</div><div class="body">${html}</div></section>`;
const cam = id => `<button class="sm" title="Scan" onclick="scan('${id}')">${ico('camera', 14)}</button>`;
const key = x => esc(x.mat ? `${x.mat} • ${x.stkno || ''}` : `${x.so_no || ''}/${x.item_no || ''}`);
// pick ke liye asli rack: stock table se (jahan putaway ho chuka hai wahi rack dikhao)
const rackInfo = p => {
  const st = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0);
  if (!st.length) return p.rack ? esc(p.rack) : badge('Stock nahi mila');
  const put = st.filter(s => s.rack), tot = {};
  if (!put.length) return badge('Putaway pending');
  put.forEach(s => tot[s.rack] = (tot[s.rack] || 0) + s.bal);
  return Object.entries(tot).map(([r, q]) => `<b>${esc(r)}</b> (${q})`).join(', ') + (st.length > put.length ? ' ' + badge('Putaway pending') : '');
};
const delBtn = (t, id) => !canDo(tab + ':Delete') ? '' : `<button class="sm danger" title="Delete request (approval ke saath)" onclick="delReq('${t}',${id})">${ico('trash', 14)}</button>`;
const uname = id => { const u = (D.users || []).find(x => x.id === id); return u ? esc(u.uid) : '—'; };
const fmtT = t => t ? esc(String(t).slice(0, 16).replace('T', ' ')) : '—';
const badge = t => {
  const c = /reject|nahi/i.test(t) ? 'red' : /deleted|packed/i.test(t) ? 'green' : /packing|putaway/i.test(t) ? 'violet'
    : /picking|assign|approval|pending/i.test(t) ? 'amber' : 'blue';
  return `<span class="badge b-${c}">${esc(t)}</span>`;
};
const table = (h, r) => r.length
  ? `<div class="alv"><div class="alvbar"><input class="tq" placeholder="🔍 Table mein search…" oninput="tfilter(this)"><span class="cnt">${r.length} / ${r.length} rows</span></div><div class="scroll"><table><thead><tr><th>#</th>${h.map(x => `<th onclick="tsort(this)">${x}</th>`).join('')}</tr></thead><tbody>${r.map((c, i) => `<tr><td>${i + 1}</td>${c.map(x => `<td>${x ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`
  : '<p class="hint">Koi entry nahi.</p>';
const match = (s, q) => !q || [s.so_no, s.item_no, s.mat, s.stkno, s.rack, s.d].join(' ').toUpperCase().includes(q.trim().toUpperCase());
const state = p => !p.approved ? 'Admin approval pending' : p.picked < p.qty ? (p.picker ? 'Picking pending' : 'Assign pending') : p.packed < p.picked ? 'Packing pending' : 'Packed';
function soStatus(o) {
  const ps = D.picks.filter(p => p.so_id === o.id), got = ps.reduce((a, p) => a + p.qty, 0);
  const s = [...new Set(ps.map(state))].join(', ');
  return !got ? 'Stock nahi' : got < o.need ? `${s} (${o.need - got} short)` : s;
}
// SO tabhi delete ho sakti hai jab kisi picker ko assign na hui ho aur kuch pick na hua ho
const soLocked = o => D.picks.some(p => p.so_id === o.id && (p.picker || p.picked > 0));
const kindName = d => ({ partial: 'Partial pick', reverse: 'Pick reverse' }[d.kind] || 'Delete');
const scState = s => ({ assign: 'Assign pending', picking: 'Picking', picked: 'Putaway pending', done: 'Done' }[s] || s);

/* ---------------- sidebar ---------------- */
const NAV = [['', ['Home']], ['Inbound', ['Inbound', 'Putaway', 'Stock']], ['Outbound', ['Sales Order', 'Assign', 'Picking', 'Packing', 'Short Close']], ['Control', ['Approvals', 'Recycle Bin', 'Reports', 'Users']]];
function navHtml() {
  const c = {
    'Putaway': D.stock.filter(s => !s.rack).length,
    'Assign': D.picks.filter(p => p.picked < p.qty && !p.picker).length,
    'Picking': D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id).length,
    'Packing': D.picks.filter(p => p.packed < p.picked).length,
    'Short Close': D.sc.filter(s => s.status !== 'done').length,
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
    <button title="Password change" onclick="password()">${ico('key', 16)}</button>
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
      ['Short close', D.sc.filter(s => s.status !== 'done').length, '🔁', 'Short Close', 'pink'],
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
      const rows = D.stock.filter(s => match(s, stockQ));
      list = panel(`Stock (${rows.length})`, `
        <input id="ssq" class="search" placeholder="🔍 Search — SO / item / material / stock no / rack / date" value="${esc(stockQ)}" oninput="setQ(this,'stock')">
        ${table(['Item', 'Received', 'Balance', 'Rack', 'Date', 'Edit', 'Del'],
          rows.map(s => [key(s), s.qty, s.bal, s.rack ? esc(s.rack) : badge('Putaway pending'), s.d,
            canDo('Stock:Edit') ? `<button class="sm" title="Stock edit" onclick="stockEdit(${s.id})">${ico('edit', 14)}</button>` : '', delBtn('stock', s.id)]))}`);
    }
    m.innerHTML = panel(stock ? 'Stock add karo (rack ke saath)' : 'Goods receipt (date auto)', `
      <div class="modes">
        <label class="mode"><input type="radio" name="mode" ${mode === 'so' ? 'checked' : ''} onchange="setMode('${stock ? 'st' : 'ib'}','so')">🧾 SO / Item se inbound</label>
        <label class="mode"><input type="radio" name="mode" ${mode === 'mat' ? 'checked' : ''} onchange="setMode('${stock ? 'st' : 'ib'}','mat')">📦 Material se inbound</label>
      </div>
      <div class="scroll"><table id="sheet"><tr>${head}<th>Qty</th>${stock ? '<th>Rack</th>' : ''}</tr></table></div>
      <div class="btns"><button onclick="addRow()">➕ Row</button><button class="primary" onclick="saveSheet()">💾 Save</button></div>
      ${stock ? `<div class="btns"><label class="btn">📂 Excel upload<input type="file" hidden accept=".xlsx,.xls,.csv" onchange="excel(this,'w_receive')"></label>
        <button onclick="fmtInbound()">⬇ Format</button></div>
        <p class="hint">Excel format — SO sheet: SO, Item, Qty, Rack (rack optional) | Material sheet: Material description, Stock no, Qty, Rack.</p>` : ''}`)
      + list;
    addRow();
  }

  else if (tab === 'Putaway') {
    const rows = D.stock.filter(s => !s.rack && match(s, pwQ));
    m.innerHTML = panel(`Putaway (${rows.length})`, `
      <input id="spsq" class="search" placeholder="🔍 Search — SO / item / material / stock no" value="${esc(pwQ)}" oninput="setQ(this,'pw')">
      ${table(['Item', 'Qty', 'Date', 'Rack', 'Del'], rows.map(s => [key(s), s.bal, s.d,
        `<span class="ib"><input id="r${s.id}" placeholder="Rack">${cam('r' + s.id)}<button class="primary sm" onclick="act('w_putaway',{p:${s.id},p_rack:$('r${s.id}').value})">📥 Putaway</button></span>`,
        delBtn('stock', s.id)]))}`);
  }

  else if (tab === 'Sales Order') {
    const rows = D.so.filter(o => !soQ || [o.so_no, o.item_no, o.d].join(' ').toUpperCase().includes(soQ.trim().toUpperCase()));
    m.innerHTML = panel('SO upload / entry', `
      <div class="btns"><label class="btn">📂 Excel upload<input type="file" hidden accept=".xlsx,.xls,.csv" onchange="excel(this,'w_upload')"></label>
        <button onclick="save({Data:[['SO','Item','Virtual qty'],['SO001','ITEM-01','10']]},'so_format')">⬇ Format</button></div>
      <div class="ib"><input id="so" placeholder="SO no">${cam('so')}<input id="it" placeholder="Item no"><input id="q" type="number" placeholder="Virtual qty"><button class="primary" onclick="soAdd()">💾 Save</button></div>`)
      + panel(`Order status (${rows.length})`, `
        <input id="sosq" class="search" placeholder="🔍 Search SO / item" value="${esc(soQ)}" oninput="setQ(this,'so')">
        ${table(['SO/Item', 'Virtual qty', 'Status', 'Date', 'Del'],
          rows.map(o => [key(o), o.need, badge(soStatus(o)), o.d, soLocked(o) ? '<span title="Assign / pick ho chuka hai — delete nahi ho sakta">🔒</span>' : delBtn('so', o.id)]))}`);
  }

  else if (tab === 'Assign') {
    const pickers = D.users.filter(u => u.role !== 'pending');
    const rows = D.picks.filter(p => p.picked < p.qty);
    m.innerHTML = panel(`Picker assign / approve (${rows.length})`,
      table(['SO/Item', 'Qty', 'Rack', 'Status', 'Assigned to', 'Assign karo', 'Del'], rows.map(p => [key(p), p.qty, rackInfo(p), badge(state(p)), p.picker ? `<b>${uname(p.picker)}</b>` : '—',
        `<select onchange="act('w_assign',{p:${p.id},p_user:this.value})"><option value="" disabled selected>${p.approved ? 'Choose picker' : 'Approve + assign'}</option>${pickers.map(u => `<option value="${u.id}" ${u.id === p.picker ? 'selected' : ''}>${esc(u.uid)}</option>`).join('')}</select>`,
        delBtn('pick', p.id)])));
  }

  else if (tab === 'Picking') {
    const rows = D.picks.filter(p => p.approved && p.picked < p.qty && p.picker === D.me.id);
    const done = D.picks.filter(p => p.picked > 0 && !p.packed && (p.picker === D.me.id || isBoss()));
    m.innerHTML = panel(`Picking (${rows.length})`,
      table(['SO/Item', 'Rack (stock)', 'Pending', 'Confirm', 'Del'], rows.map(p => [key(p), rackInfo(p), p.qty - p.picked,
        `<span class="ib"><input id="k${p.id}" placeholder="Rack scan">${cam('k' + p.id)}<input id="n${p.id}" type="number" placeholder="Qty" value="${p.qty - p.picked}" style="width:80px">
          <button class="primary sm" onclick="pickFull(${p.id},${p.qty - p.picked})">✔ Submit</button>
          ${canDo('Picking:Partial') ? `<button class="sm" title="Jitni pick hui utni submit (approval) — baaki wapas Assign pending" onclick="pickPartial(${p.id},${p.qty - p.picked})">◐ Partial</button>` : ''}
          ${canDo('Picking:Back') ? `<button class="sm" title="Task wapas Assign pending mein" onclick="pickBack(${p.id})">↩ Back</button>` : ''}</span>`,
        delBtn('pick', p.id)])))
      + (canDo('Picking:Reverse') ? panel(`Picked — reverse (approval ke saath) (${done.length})`,
        table(['SO/Item', 'Picked', 'Rack', 'Picker', 'Reverse'], done.map(p => [key(p), p.picked, esc(p.rack || '—'), p.picker ? uname(p.picker) : '—',
          `<button class="danger sm" onclick="pickReverse(${p.id})">⟲ Reverse</button>`])))
        + '<p class="hint" style="padding:0 12px 10px">Reverse approve hone par entry wapas <b>Assign pending</b> mein chali jaati hai (stock wapas lock).</p>' : '');
  }

  else if (tab === 'Packing') {
    const rows = D.picks.filter(p => p.packed < p.picked);
    m.innerHTML = panel(`Packing (${rows.length})`,
      table(['SO/Item', 'Qty', 'Packed', 'Del'], rows.map(p => [key(p), p.picked - p.packed,
        `<button class="primary sm" onclick="packIt(${p.id})">📦 Packed</button>`, delBtn('pick', p.id)])));
  }

  else if (tab === 'Short Close') {
    const rows = D.sc.filter(s => !scQ || [s.so_no, s.item_no, s.cust, s.status, s.d].join(' ').toUpperCase().includes(scQ.trim().toUpperCase()));
    const pickers = D.users.filter(u => u.role !== 'pending');
    m.innerHTML = panel('Short close entry (SO + item + customer name)', `
      <div class="ib"><input id="scso" placeholder="SO no">${cam('scso')}<input id="scit" placeholder="Item no">${cam('scit')}<input id="sccu" placeholder="Customer name"><input id="scqn" type="number" placeholder="Qty (khali = auto)"><button class="primary" onclick="scAdd()">✅ Submit</button></div>
      <div class="btns"><label class="btn">📂 Excel upload<input type="file" hidden accept=".xlsx,.xls,.csv" onchange="excel(this,'w_sc_add')"></label>
        <button onclick="save({Data:[['SO','Item','Customer name','Qty (optional)'],['SO001','ITEM-01','ABC Traders','']]},'shortclose_format')">⬇ Format</button></div>
      <p class="hint">Submit ke baad entry <b>auto picking assign ke liye ready</b> ho jaati hai → picker assign karo → pick (rack scan) → wapas putaway (rack scan) → item stock mein wapas aa jaata hai. Qty khali chhodo to SO ka pending qty auto le leta hai.</p>`)
      + panel(`Short close record (${rows.length})`, `
        <input id="scsq" class="search" placeholder="🔍 Search SO / item / customer" value="${esc(scQ)}" oninput="setQ(this,'sc')">
        ${table(['SO/Item', 'Customer', 'Qty', 'Status', 'Picker', 'Pick rack', 'Put rack', 'Date', 'Action', 'Del'],
          rows.map(s => {
            let a = '';
            if (s.status === 'assign' && isBoss())
              a = `<select onchange="act('w_sc_assign',{p:${s.id},p_user:this.value})"><option value="" disabled selected>Assign picker</option>${pickers.map(u => `<option value="${u.id}">${esc(u.uid)}</option>`).join('')}</select>`;
            else if (s.status === 'picking' && (isBoss() || s.picker === D.me.id))
              a = `<span class="ib"><input id="pk${s.id}" placeholder="Rack scan">${cam('pk' + s.id)}<input id="qn${s.id}" type="number" value="${s.qty}" style="width:80px"><button class="primary sm" onclick="scPick(${s.id})">🛒 Pick</button></span>`;
            else if (s.status === 'picked' && isBoss())
              a = `<span class="ib"><input id="pu${s.id}" placeholder="Rack scan">${cam('pu' + s.id)}<button class="primary sm" onclick="act('w_sc_put',{p:${s.id},p_rack:$('pu${s.id}').value})">📥 Putaway</button></span>`;
            return [key(s), esc(s.cust || '—'), s.qty, badge(scState(s.status)), s.picker ? uname(s.picker) : '—',
              s.rack ? esc(s.rack) : '—', s.put_rack ? esc(s.put_rack) : '—', s.d, a || '—', delBtn('sc', s.id)];
          }))}`);
  }

  else if (tab === 'Approvals') {
    const pend = D.dels.filter(d => d.status === 'pending'), done = D.dels.filter(d => d.status !== 'pending');
    m.innerHTML = panel(`Approvals (${pend.length})`, pend.length
      ? table(['Type', 'Entry', 'Note', 'Requested by', 'Date', 'Action'], pend.map(d => [badge(kindName(d)), esc(d.info), esc(d.note || '—'), esc(d.by_uid), fmtT(d.at),
        `<span class="ib"><button class="primary sm" onclick="decide(${d.id},true)">✅ Approve</button><button class="danger sm" onclick="decide(${d.id},false)">❌ Reject</button></span>`]))
      : '<p class="hint">Koi pending request nahi. Delete, Partial pick aur Pick reverse — teeno approve hone ke baad hi apply hote hain.</p>')
      + panel(`Approval history (${done.length})`,
        table(['Type', 'Entry', 'Note', 'By', 'Status', 'Date'],
          done.map(d => [badge(kindName(d)), esc(d.info), esc(d.note || '—'), esc(d.by_uid), badge(d.status === 'done' ? (d.kind && d.kind !== 'delete' ? 'Approved' : 'Deleted') : 'Rejected'), fmtT(d.act_at || d.at)])));
  }

  else if (tab === 'Recycle Bin') {
    m.innerHTML = panel(`Recycle Bin (${D.trash.length})`,
      `<p class="hint" style="margin:0 0 8px">Approve hone ke baad delete hui entries yahan safe rehti hain — ye kabhi apne aap saaf nahi hoti. Galti se delete hui ho to ♻ Restore dabao.</p>`
      + table(['Date', 'Entry', 'Reason', 'Requested by', 'Deleted by', 'Status', 'Restore'], D.trash.map(t => [fmtT(t.at), esc(t.info), esc(t.note || '—'), esc(t.req_by), esc(t.del_by),
        badge(t.restored ? 'Restored' : 'In bin'), t.restored ? fmtT(t.restored_at) : `<button class="primary sm" onclick="restoreBin(${t.id})">♻ Restore</button>`])));
  }

  else if (tab === 'Reports') {
    m.innerHTML = panel('Date wise report', `
      <div class="ib">From <input id="f" type="date" onchange="report()"> To <input id="to" type="date" onchange="report()">
        <select id="ty" onchange="report()"><option>All</option><option>RECEIVED</option><option>PUTAWAY</option><option>SO ENTRY</option><option>ASSIGN</option><option>PICKED</option><option>PACKED</option><option>SHORTCLOSE</option><option>SC ASSIGN</option><option>SC PICK</option><option>SC PUTAWAY</option><option>USER DELETE</option><option>RESTORE</option><option>PICK PARTIAL</option><option>PICK BACK</option><option>PICK REVERSE</option><option>STOCK EDIT</option><option>DEL REQ</option><option>DELETE</option><option>DEL REJECT</option><option>SO STATUS</option></select>
        <button class="primary" onclick="save({Data:rep},'report')">📊 Excel download</button>${isAdmin() ? '<button onclick="backup()">💾 Full backup (Excel)</button>' : ''}</div>
      <div id="out"></div>`);
    report();
  }

  else if (tab === 'Users') {
    m.innerHTML = panel('Naya user', `
      <div class="ib"><input id="nu" placeholder="User ID"><input id="np" type="password" placeholder="Password (8+)"><select id="nr">${roles()}</select><button class="primary" onclick="newUser()">➕ Banao</button></div>
      <p class="hint">Role change karne par us role ki default permissions set ho jaati hain — fir neeche checkbox se user ko jitna chaho do.</p>`)
      + panel('Users & module permissions', D.users.map(userRow).join(''));
  }
}

/* ---------------- form actions ---------------- */
const roles = sel => ['store', 'sales', 'picker', 'packer', 'admin', 'pending'].map(r => `<option ${r === sel ? 'selected' : ''}>${r}</option>`).join('');
function userRow(u) {
  const sa = u.role === 'superadmin', ps = u.perms || [];
  return `<div class="urow"><div class="uhead"><b>${esc(u.uid)}</b>${sa ? badge('superadmin') : `<select onchange="act('w_role',{p:'${u.id}',p_role:this.value})">${roles(u.role)}</select>`}
      ${!sa && u.id !== D.me.id ? `<button class="sm danger" style="margin-left:auto" title="User delete" onclick="userDel('${u.id}','${esc(u.uid)}')">${ico('trash', 14)} Delete user</button>` : ''}</div>
    <div class="chips">${sa ? '<span class="chip on">🔓 Full access</span>' : PERMS.map(t =>
      `<label class="chip ${ps.includes(t) ? 'on' : ''}"><input type="checkbox" ${ps.includes(t) ? 'checked' : ''} onchange="setPerm('${u.id}','${t}',this)">${ico(t, 14)} ${t}</label>`).join('')}</div>
    ${sa ? '' : `<div class="chips"><b style="font-size:12px;color:var(--mut)">Buttons:</b>${Object.entries(ACT_PERMS).flatMap(([mo, a]) => a.map(x => mo + ':' + x)).map(k =>
      `<label class="chip ${ps.includes(k) ? 'on' : ''}"><input type="checkbox" ${ps.includes(k) ? 'checked' : ''} onchange="setPerm('${u.id}','${k}',this)">${k.replace(':', ' → ')}</label>`).join('')}</div>`}</div>`;
}
async function userDel(id, name) {
  const t = prompt(`User "${name}" hamesha ke liye delete hoga aur login band ho jayega.\nConfirm karne ke liye user ID type karo:`);
  if (t === null) return;
  if (t.trim() !== name) return toast('User ID match nahi hui — delete nahi hua', 1);
  if (await act('w_user_del', { p: id }) !== null) toast(`User ${name} delete ho gaya`);
}
function setPerm(id, t, el) {
  const u = D.users.find(x => x.id === id); if (!u) return;
  const s = new Set(u.perms || []);
  el.checked ? s.add(t) : s.delete(t);
  act('w_perms', { p: id, p_perms: [...s] }).then(ok => { if (ok !== null) toast(`${u.uid} — permissions save ho gayi`); });
}
async function newUser() {
  const id = $('nu').value, pw = $('np').value, role = $('nr').value;
  if (!/^[a-z0-9._-]+$/i.test(id) || pw.length < 8) return toast('User ID bina space, password 8+ characters', 1);
  const tmp = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'tmp' } });
  const { data, error } = await tmp.auth.signUp({ email: mail(id), password: pw });
  if (error) return toast(error.message, 1);
  if (await act('w_role', { p: data.user.id, p_role: role }) !== null) toast('User ban gaya — permissions set kar dena');
}

/* ---------------- inbound / stock entry ---------------- */
function setMode(w, v) { if (w === 'st') stMode = v; else ibMode = v; show(tab); }
let n = 0;
function addRow() {
  const i = ++n, r = $('sheet').insertRow(); r.dataset.n = i;
  const rack = tab === 'Stock' ? `<td><input id="x${i}" placeholder="Rack">${cam('x' + i)}</td>` : '';
  r.innerHTML = (tab === 'Stock' ? stMode : ibMode) === 'so'
    ? `<td><input id="s${i}" placeholder="SO no">${cam('s' + i)}</td><td><input id="i${i}" placeholder="Item no"></td><td><input id="c${i}" type="number" placeholder="Qty"></td>${rack}`
    : `<td><input id="m${i}" placeholder="Material description">${cam('m' + i)}</td><td><input id="t${i}" placeholder="Stock no">${cam('t' + i)}</td><td><input id="n${i}" type="number" placeholder="Qty"></td>${rack}`;
}
async function saveSheet() {
  const mode = tab === 'Stock' ? stMode : ibMode;
  const p = [...$('sheet').rows].slice(1).map(r => +r.dataset.n)
    .filter(i => mode === 'so' ? $('s' + i).value.trim() : $('m' + i).value.trim())
    .map(i => mode === 'so'
      ? { so: $('s' + i).value.trim(), item: $('i' + i).value.trim(), qty: +$('c' + i).value, rack: ($('x' + i) || {}).value || '' }
      : { mat: $('m' + i).value.trim(), stkno: $('t' + i).value.trim(), qty: +$('n' + i).value, rack: ($('x' + i) || {}).value || '' });
  if (!p.length) return toast('Kam se kam ek poora row bharo', 1);
  const big = p.find(x => x.qty >= 5000);
  if (big && !confirm(`Qty ${big.qty} bahut badi hai — pakka sahi hai?`)) return;
  const c = await act('w_receive', { p });
  if (c !== null) c > 0 ? toast(c + ' entry save ho gayi') : toast('Kuch save nahi hua — qty 0 se zyada rakho', 1);
}
async function soAdd() {
  if (!$('so').value.trim() || !$('it').value.trim()) return toast('SO no aur Item no likho', 1);
  const c = await act('w_upload', { p: [{ so: $('so').value.trim(), item: $('it').value.trim(), qty: +$('q').value || 0 }] });
  if (c !== null) c > 0 ? toast(c + ' SO line save ho gayi') : toast('Save nahi hua — qty ya duplicate check karo', 1);
}

/* ---------------- short close ---------------- */
async function scAdd() {
  if (!$('scso').value.trim() || !$('scit').value.trim()) return toast('SO no aur Item no likho', 1);
  const c = await act('w_sc_add', { p: [{ so: $('scso').value.trim(), item: $('scit').value.trim(), cust: $('sccu').value.trim(), qty: +$('scqn').value || 0 }] });
  if (c !== null) toast('Short close entry ready — picking assign karo');
}
async function scPick(id) {
  const c = await act('w_sc_pick', { p: id, p_rack: $('pk' + id).value, p_qty: +$('qn' + id).value });
  if (c !== null) toast('Short close pick ho gaya — qty Stock mein (Putaway pending) dikh rahi hai, ab putaway karo');
}

/* ---------------- confirm wale actions ---------------- */
async function decide(id, ok) {
  if (!confirm(ok ? 'Approve karun? Delete / Partial / Reverse turant apply ho jayega.' : 'Ye request reject karun?')) return;
  if (await act('w_del_act', { p: id, p_ok: ok }) !== null) toast(ok ? 'Approve ho gaya' : 'Reject ho gaya');
}
async function packIt(id) {
  if (!confirm('Packed mark karun? (Packing ke baad pick reverse nahi hoga)')) return;
  await act('w_pack', { p: id });
}
async function restoreBin(id) {
  if (!confirm('Ye entry Recycle Bin se wapas restore karun?')) return;
  if (await act('w_restore', { p: id }) !== null) toast('Entry restore ho gayi');
}
function backup() {
  if (!confirm('Poore data ka Excel backup download karun?')) return;
  const pk = (rows, cols) => [cols, ...rows.map(r => cols.map(c => r[c] ?? ''))];
  save({
    'Stock': pk(D.stock, ['id', 'so_no', 'item_no', 'mat', 'stkno', 'qty', 'bal', 'rack', 'd']),
    'Sales Order': pk(D.so, ['id', 'so_no', 'item_no', 'need', 'd']),
    'Picks': pk(D.picks, ['id', 'so_id', 'so_no', 'item_no', 'qty', 'picked', 'packed', 'approved', 'picker', 'rack']),
    'Short Close': pk(D.sc, ['id', 'so_no', 'item_no', 'cust', 'qty', 'picked', 'status', 'rack', 'put_rack', 'picker', 'd']),
    'Approvals': pk(D.dels, ['id', 'kind', 'tab', 'info', 'note', 'status', 'by_uid', 'at', 'act_at']),
    'Recycle Bin': pk(D.trash, ['id', 'tab', 'info', 'note', 'req_by', 'del_by', 'at', 'restored']),
    'Log': pk(D.log, ['id', 'd', 'at', 'action', 'so_no', 'item_no', 'qty', 'rack', 'uid'])
  }, 'nirax_backup_' + new Date().toISOString().slice(0, 10));
}

/* ---------------- picking: full / partial / back / reverse ---------------- */
async function pickFull(id, pending) {
  const q = +$('n' + id).value;
  if (!(q > 0)) return toast('Qty likho', 1);
  if (q !== pending) return toast(`Full submit ke liye qty ${pending} chahiye — kam pick hui to ◐ Partial dabao`, 1);
  if (!confirm(`${q} qty pick submit karun? Stock balance se kat jayegi.`)) return;
  await act('w_pick', { p: id, p_rack: $('k' + id).value, p_qty: q });
}
async function pickPartial(id, pending) {
  const q = +$('n' + id).value;
  if (!(q > 0 && q < pending)) return toast(`Partial qty 1 se ${pending - 1} ke beech rakho`, 1);
  const note = prompt(`${q} qty submit hogi (approval ke baad), baaki ${pending - q} wapas Assign pending mein jayegi.\nNote (optional):`);
  if (note === null) return;
  if (await act('w_req', { p: { kind: 'partial', tab: 'pick', id, qty: q, rack: $('k' + id).value.trim(), note } }) !== null)
    toast('Partial pick approval ke liye bheji');
}
async function pickBack(id) {
  if (!confirm('Ye task wapas Assign pending mein bhej doon? (baaki picking baad mein hogi)')) return;
  if (await act('w_pick_back', { p: id }) !== null) toast('Task wapas Assign pending mein gaya');
}
async function pickReverse(id) {
  const note = prompt('Pick reverse karne ka reason likho (zaroori):');
  if (note === null) return;
  if (!note.trim()) return toast('Reason likhna zaroori hai', 1);
  if (await act('w_req', { p: { kind: 'reverse', tab: 'pick', id, note } }) !== null)
    toast('Reverse request approval ke liye bheji — approve hone par Assign pending mein jayegi');
}

/* ---------------- stock edit ---------------- */
async function stockEdit(id) {
  const s = D.stock.find(x => x.id === id); if (!s) return;
  const q = prompt(`Received qty (abhi ${s.qty}, balance ${s.bal}):`, s.qty); if (q === null) return;
  if (!(+q >= 0) || q.trim() === '') return toast('Qty sahi likho', 1);
  const r = prompt('Rack (khali chhodo = Putaway pending):', s.rack || ''); if (r === null) return;
  const note = prompt('Edit ka reason (zaroori):'); if (note === null) return;
  if (!note.trim()) return toast('Reason likhna zaroori hai', 1);
  if (await act('w_stock_edit', { p: { id, qty: +q, rack: r.trim(), note } }) !== null) toast('Stock edit ho gaya');
}

/* ---------------- delete request (approval ke saath) ---------------- */
async function delReq(t, id) {
  const note = prompt('Delete request — reason likho (zaroori):');
  if (note === null) return;
  if (!note.trim()) return toast('Reason likhna zaroori hai', 1);
  if (await act('w_del_req', { p: { tab: t, id, note } }) !== null) toast('Delete request bheji — admin approval ke baad delete hoga');
}

/* ---------------- search (re-render + cursor wapas) ---------------- */
function setQ(el, which) {
  const v = el.value;
  if (which === 'stock') stockQ = v; else if (which === 'so') soQ = v; else if (which === 'sc') scQ = v; else pwQ = v;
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
      cust: get(/^cust|^party|^client/i),
      qty: Math.round(+get(fn === 'w_upload' ? /^virtual|^qty/i : /^qty/i).replace(/,/g, '')) || 0,
      rack: get(/^rack|^bin/i)
    };
  });
  let rows;
  if (fn === 'w_upload') rows = p.filter(r => r.so).map(r => ({ so: r.so, item: r.item, qty: r.qty }));
  else if (fn === 'w_sc_add') rows = p.filter(r => r.so && r.item).map(r => ({ so: r.so, item: r.item, cust: r.cust, qty: r.qty }));
  else rows = p.map(r => r.mat ? { mat: r.mat, stkno: r.stkno, qty: r.qty, rack: r.rack } : { so: r.so, item: r.item, qty: r.qty, rack: r.rack }).filter(r => r.mat || r.so);
  if (!rows.length) return toast('Column nahi mila — Format file download karke usi format mein bharo', 1);
  const c = await act(fn, { p: rows });
  if (c !== null) c > 0 ? toast(c + ' lines process ho gayi') : toast('Koi line process nahi hui (duplicate / qty check karo)', 1);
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
      $(id).value = a;
    });
  } catch (e) { toast('Camera nahi khula: ' + e, 1); stopScan(); }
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

window.addEventListener('beforeunload', e => {          // bhari hui entry form ke saath page band/refresh na ho
  const sh = $('sheet');
  if (sh && [...sh.querySelectorAll('input')].some(x => x.value)) { e.preventDefault(); e.returnValue = ''; }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
load();