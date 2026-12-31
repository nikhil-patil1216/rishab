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
/* a request that gets no answer is stopped, so buttons never stay stuck */
const netFetch = (url, opt = {}) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), String(url).includes('/functions/') ? 120000 : 45000);
  if (opt.signal) opt.signal.addEventListener('abort', () => c.abort());
  return fetch(url, { ...opt, signal: c.signal }).finally(() => clearTimeout(t));
};
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: netFetch } });

/* lookup tables, alive only while one screen is being drawn (without them every row searched the whole stock list) */
let IX = null;
const indexed = fn => { if (IX) return fn(); IX = new Map(); try { return fn(); } finally { IX = null; } };
const ixGet = (name, arr, keyOf) => {
  let m = IX.get(name);
  if (!m) { m = new Map(); for (const x of arr) { const k = keyOf(x), a = m.get(k); a ? a.push(x) : m.set(k, [x]); } IX.set(name, m); }
  return m;
};
const soKey = x => x.so_no + '\u0001' + x.item_no;
const stockOf = x => IX ? ixGet('stock', D.stock, soKey).get(soKey(x)) || [] : D.stock.filter(s => s.so_no === x.so_no && s.item_no === x.item_no);
const picksOf = x => IX ? ixGet('pickKey', D.picks, soKey).get(soKey(x)) || [] : D.picks.filter(p => p.so_no === x.so_no && p.item_no === x.item_no);
const picksFor = id => IX ? ixGet('pickSo', D.picks, p => p.so_id).get(id) || [] : D.picks.filter(p => p.so_id === id);
const soById = id => IX ? (ixGet('so', D.so, o => o.id).get(id) || [])[0] : D.so.find(o => o.id === id);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const mail = u => u.trim().toLowerCase() + '@fgwms.app';

let PT = null, soft = false;
let PR = { hold: [], out: [], err: '' }, prCh;
let D, tab = 'Home', scanner, liveCh, liveTO, myTag, claimed = false;
let ibMode = 'so', stMode = 'so', stockQ = '', soQ = '', pwQ = '', stockAll = false;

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

// this user is already logged in on another device -> the NEW device is refused, the old one stays logged in

let beatT;

let wasSub = false;

// another user's change is patched into local data -> the screen updates without a full reload (FAST)

let repTO;

// repaints the screen without disturbing forms / typing: only panels the user is not working in are replaced

setInterval(() => { if (D && D.me && !document.hidden) refreshSoon(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && D && D.me) refreshSoon(); });
window.addEventListener('focus', () => { if (D && D.me) refreshSoon(); });   // a kicked device notices as soon as someone comes back to it

const inflight = new Set();

/* ---------------- small helpers ---------------- */
const panel = (title, html) => `<section class="panel"><div class="bar">${title}</div><div class="body">${html}</div></section>`;
const cam = id => `<button class="sm" title="Scan" onclick="scan('${id}')">${ico('camera', 14)}</button>`;
const key = x => esc(x.mat ? `${x.mat} • ${x.stkno || ''}` : `${x.so_no || ''}/${x.item_no || ''}`);
// real rack for picking: from the stock table (where putaway was done)
const rackInfo = p => {   // rack names only (no qty)
  const st = stockOf(p).filter(s => s.bal > 0);
  if (!st.length) return p.rack ? esc(p.rack) : badge('Stock not found');
  const put = st.filter(s => s.rack);
  if (!put.length) return badge('Putaway pending');
  return [...new Set(put.map(s => s.rack))].map(r => `<b>${esc(r)}</b>`).join(', ') + (st.length > put.length ? ' ' + badge('Putaway pending') : '');
};
const inPutaway = p => stockOf(p).some(s => s.bal > 0 && !s.rack);
// putaway-area stock can be picked only after an approved 'putpick' request for that pick task
const putDel = (p, st) => D.dels.some(d => d.kind === 'putpick' && d.status === st && (d.row_id != null ? +d.row_id === p.id : String(d.info).startsWith('Putaway pick: ' + p.so_no + '/' + p.item_no + ' (')));
const putNote = (p, q) => putDel(p, 'pending')
  ? `<span class="hint" style="color:#b45309;font-weight:700">📥 ${q} qty is in the Putaway area — approval is pending, picking is possible after approval</span>`
  : `<span class="hint" style="color:#b45309;font-weight:700">📥 ${q} qty is in the Putaway area — send an approval request first, picking is possible only after approval <button class="warn sm" onclick="putAsk(${p.id})">📨 Send approval</button></span>`;
// stock picture for one pick task: SO qty, stock found (in racks), and what is locked by other tasks of the same SO/item

const prog = (a, b) => `<span class="pbar" title="${a}/${b}"><i style="width:${b ? Math.min(100, a / b * 100) : 0}%"></i></span><small>${a}/${b}</small>`;
const rackOk = r => !D.racks || !String(r || '').trim() || D.racks.includes(String(r).trim().toUpperCase());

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

// stock position of one SO line (same SO no + Item no)

// an SO can be deleted only while no picker is assigned and nothing is picked
const soLocked = o => D.picks.some(p => p.so_id === o.id && (p.picker || p.picked > 0));
const kindName = d => ({ partial: 'Partial pick', reverse: 'Pick reverse', putpick: 'Putaway pick' }[d.kind] || 'Delete');

/* ---------------- sidebar ---------------- */
const NAV = [['', ['Home']], ['Inbound', ['Inbound', 'Putaway', 'Stock']], ['Outbound', ['Sales Order', 'Assign', 'Picking', 'Packing']], ['Production', ['Production']], ['Control', ['Approvals', 'Recycle Bin', 'Reports', 'Users']]];

try { if (localStorage.getItem('ewms_sbmin') === '1') document.body.classList.add('sb-min'); } catch (e) {}

/* ---------------- screens ---------------- */

/* ---------------- form actions ---------------- */
const roles = sel => ['store', 'sales', 'picker', 'packer', 'admin', 'pending'].map(r => `<option ${r === sel ? 'selected' : ''}>${r}</option>`).join('');

/* ---------------- inbound / stock entry ---------------- */
let directPw = false;
const rackCol = () => tab === 'Stock' || (tab === 'Inbound' && directPw && can('Putaway'));

let n = 0;

/* ---------------- AI photo reading (Supabase Edge Function "ai-read") ---------------- */
const aiBtn = (id, f) => `<button type="button" class="sm" title="Read this box from a photo (AI)" style="margin:3px 2px 0;font-size:11px;padding:1px 7px" onclick="aiField('${id}','${f}')">📤 Photo</button>`;

const overlay = html => {
  const o = document.createElement('div');
  o.style.cssText = 'position:fixed;inset:0;background:#000c;z-index:101;display:flex;align-items:center;justify-content:center;padding:16px';
  o.innerHTML = html; document.body.appendChild(o); return o;
};
// live camera inside the page (works on laptop and phone; needs https or localhost)

// asks: take a photo with the camera, or choose from gallery / files

// shrink the photo (max 1600px JPEG) so the upload is fast and cheap

// one box: choose / take a photo, AI reads only that field

// all boxes: one or many photos, AI fills a full row for every item it finds. Nothing is saved until you press Save.

/* ---------------- actions with confirmation ---------------- */

/* ---------------- picking: submit (full or short) / unassign / reverse ---------------- */
// Submit picks exactly the qty typed (never more than pending, never more than stock). Equal to pending = pick done; less = the rest stays pending.

// live hint while the picker types a qty

// ---- putaway: put away all or only a part of the qty

/* ---------------- stock edit ---------------- */

/* ---------------- delete request (needs approval) ---------------- */

/* ---------------- search (re-render + restore cursor) ---------------- */
// redraw only what is below the Stock / Putaway search box, so the box (and the phone keyboard) stays as it is

/* ---------------- reports ---------------- */
let rep = [];

/* ---------------- excel upload / download ---------------- */

/* ---------------- camera scan ---------------- */

/* ---------------- toast ---------------- */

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

/* ---- scan -> jump to qty box ---- */

/* ---- FIFO tip (oldest stock first) ---- */

/* ---- print: pick list / QR labels ---- */

const lab = (q, a, b) => `<div class="l"><div data-qr="${esc(q)}"></div><b>${a}</b><span>${b}</span></div>`;

// so: undefined = all my pending tasks; one SO no or a list = every line of those SOs (before or after picking)

/* ---- notifications ---- */
document.addEventListener('click', () => { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }, { once: true });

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

const _act = act;
act = async function (fn, args) {
  if (!navigator.onLine && QF.includes(fn)) { const q = qGet(); q.push({ fn, args }); qSet(q); toast('📴 Offline — saved on this phone, will sync automatically'); return true; }
  return _act(fn, args);
};
let qBusy = false;

window.addEventListener('online', qSync); setTimeout(() => { qSet(qGet()); qSync(); }, 3000);

/* ---- putaway reverse ---- */

/* ---- extra panels added after the normal screen is drawn (existing screens are untouched) ---- */
const _show = show;
show = function (t) {
  _show(t);
  document.body.dataset.tab = tab;
  try { if (tab !== 'Picking' && PM != null) closePick(); if (tab === 'Picking') pickSwap(); v11Extras(); renderPM(); sapAfter(); } catch (e) { console.error(e); }
};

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

const SEL = new Set();   // SO nos ticked on the Assign screen
let ASG = '';            // picker chosen for merged assign
const inPM = so => Array.isArray(PM) ? PM.includes(so) : so === PM;
const pmName = () => Array.isArray(PM) ? PM.join(', ') : PM;

// one row per SO with live picking status

const pickGroups = () => { const g = {}; D.picks.filter(p => p.approved && p.picker === D.me.id).forEach(p => (g[p.so_no] = g[p.so_no] || []).push(p)); return Object.entries(g).filter(([, a]) => a.some(p => p.picked < p.qty)); };
const fifoRack = p => { const r = D.stock.filter(s => s.so_no === p.so_no && s.item_no === p.item_no && s.bal > 0 && s.rack).sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.id - b.id)[0]; return r ? r.rack : (p.rack || ''); };
const lineMx = p => Math.min(p.qty - p.picked, pickStock(p).found);

// every location holding this SO + Item (oldest first). rack '' = Putaway area (only after approval)
const rkN = r => String(r || '').trim().toUpperCase();

// only the locations needed to cover the pending qty (oldest stock first); take = qty to pick there

const locText = a => [...new Set([...pickPlan(a).values()].flat().map(l => l.rack || 'Putaway area'))].join(', ') || '—';
// checks one location entry; returns an error text or ''

// replaces the picking table with small cards (tap a card = open the picking window); everything else on the screen stays

// Submit Picking = the same w_pick for every line (qty + rack as typed)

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
  bar.innerHTML = '<img src="assets/icon-192.png" alt="N">' + ['Document', 'Edit', 'Goto', 'Settings', 'System', 'Help'].map(n => `<button class="mi" data-dd="${n}" onclick="topMenu(this,'${n}')">${n}</button>`).join('');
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

document.addEventListener('click', e => { if (!e.target.closest('[data-dd]')) ddClose(); });

/* ---- Help > Contact / Support ---- */

/* ---- Putaway-area stock: send for approval, pick only after approval ---- */

document.head.insertAdjacentHTML('beforeend', '<style>.selb{display:inline-flex;align-items:center;gap:5px;font-weight:700;cursor:pointer;padding:2px 0}.selb input{display:inline-block!important;width:18px;height:18px;margin:0}</style>');
/* ---- Production material register: given to store / taken back (separate from main stock) ---- */

const prWhat = r => [r.so_no && `SO ${r.so_no}${r.item_no ? '/' + r.item_no : ''}`, r.mat, r.stkno].filter(Boolean).map(esc).join(' • ');
const prTime = t => esc(new Date(t).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));

