/* User management + button permissions (app.js is unchanged) */
(() => {
const on = f => `[onclick^="${f}("]`;
// [label, selectors, grant?]  grant = permission app.js already checks (saved in perms); others can be switched off per user
const oc = (f, end) => `[onclick^="${f}("][onclick$="${end}"]`;
const scanBtn = ['Camera scan', on('scan')];
const entry = [['Add row', on('addRow')], ['Save entry', on('saveSheet')], ['AI upload (all fields)', on('aiAll')], ['Photo per box (AI)', on('aiField')],
  ['Inbound by SO / Item', `label:has(input[onchange^="setMode("][onchange$="'so')"])`], ['Inbound by Material', `label:has(input[onchange^="setMode("][onchange$="'mat')"])`], scanBtn];
const BTN = {
  'Home': [['Export table', on('tExport')]],
  'Inbound': [...entry, ['Direct putaway', 'label:has(input[onchange^="setDirect"])']],
  'Putaway': [['Putaway', on('pwSubmit')], ['Reverse putaway', on('putRev')], scanBtn, ['Delete', '', 1]],
  'Stock': [['Add', '', 1], ...entry, ['Excel upload', 'label:has(input[onchange*="w_receive"])'], ['Format download', on('fmtInbound')],
    ['Edit', '', 1], ['Delete', '', 1], ['Excel download', on('stockExcel')], ['Print QR labels', on('printStock')]],
  'Sales Order': [['Excel upload', 'label:has(input[onchange*="w_upload"])'], ['Format download', '[onclick*="so_format"]'], ['Add row', on('plRow')], ['Save SO + pick list', on('plPunch')],
    ['Show lines', 'button[data-k]'], ['View', on('soView')], ['Open pick list', on('plOpen')], ['Delete', '', 1]],
  'Assign': [['Assign picker (per line)', 'select[onchange*="w_assign"]'], ['Unassign', on('pickBack')], ['Tick SO', 'input.sosel'], ['Select all', oc('selAll', 'true)')], ['Clear selection', oc('selAll', 'false)')],
    ['Choose picker (merge)', 'select[onchange^="ASG"]'], ['Merge & assign', on('mergeAssign')], ['Print pick list', on('printSel')], ['Delete', '', 1]],
  'Picking': [['Open SO pick window', on('openPick')], ['Open merged picking', on('openMine')], ['Submit picking (all)', on('pickAll')], ['Pick (single location)', `${on('pickLoc')},${on('pickSubmit')}`],
    scanBtn, ['Print pick list', on('printPick')], ['Putaway-area approval', on('putAsk')], ['Back', '', 1], ['Reverse', '', 1], ['Delete', '', 1]],
  'Pick List': [['Manual open picking', `[onclick="plTab('manual')"]`], ['Online open picking', `[onclick="plTab('online')"]`], ['All picking history', `[onclick="plTab('history')"]`], ['SO lines without pick list', `[onclick="plTab('free')"]`],
    ['View', 'td [onclick^="plView("]:not([onclick*="true"])'], ['Edit', 'td [onclick^="plView("][onclick$="true)"]'],
    ['Manual pick', oc('plMode', "'manual')")], ['Switch to online', oc('plMode', "'online')")],
    ['Tick line', 'input[title="Select for bulk manual pick"]'], ['Manual pick ticked', on('plPick')], ['Select location', 'select[onchange^="plRackSet("]'], ['Pick (single line)', `${on('plPickOne')},input[id^="plq"]`],
    ['Assign picker', 'select[onchange^="plAssign("]'], ['Add SO line', 'select[onchange^="plAdd("]'], ['Make pick list', on('plMake')],
    ['List remark', 'input[onchange^="plListRemark("]'], ['Line remark', 'input[onchange^="plRemark("]'],
    ['Remove line', on('plRemove')], ['Delete pick (reverse)', on('pickReverse')], ['Delete pick list', on('plDelete')],
    ['Print', on('plPrint')], ['Date filter', '#plfrom,#plto,' + on('plDateClear')], ['Date report (Excel)', on('plReport')]],
  'Packing': [['Packed', on('packIt')], ['Delete', '', 1]],
  'Production': [['Save material', on('prodIn')], ['Give back', on('prodOut')], scanBtn],
  'Approvals': [['Approve', oc('decide', 'true)')], ['Reject', oc('decide', 'false)')]],
  'Recycle Bin': [['Restore', on('restoreBin')]],
  'Reports': [['Report type', '#ty'], ['Excel download', '[onclick*="\'report\'"]'], ['Full backup', on('backup')]]
};
/* earlier combined switches -> the separate ones, so buttons that were off stay off */
const OLD = { 'Inbound:AI photo upload': ['Inbound:AI upload (all fields)', 'Inbound:Photo per box (AI)'], 'Sales Order:Save SO': ['Sales Order:Add row', 'Sales Order:Save SO + pick list'],
  'Picking:Open pick window': ['Picking:Open SO pick window', 'Picking:Open merged picking'], 'Picking:Submit picking': ['Picking:Submit picking (all)', 'Picking:Pick (single location)'],
  'Approvals:Approve / Reject': ['Approvals:Approve', 'Approvals:Reject'] };
Object.keys(BTN).forEach(m => { if (m !== 'Home' && !BTN[m].some(b => b[0] === 'Export table')) BTN[m].push(['Export table', on('tExport')]); });
const GROUPS = [['System', ['Home', 'Reports', 'Recycle Bin', 'Approvals']], ['Inbound', ['Inbound', 'Putaway', 'Stock']], ['Outbound', ['Sales Order', 'Pick List', 'Assign', 'Picking', 'Packing']], ['Production', ['Production']]];
const ROLE = { superadmin: 'Super Admin', admin: 'Admin', store: 'Store', sales: 'Sales', picker: 'Picker', packer: 'Packer', pending: 'Pending' };
let prof = {}, q = '', err = '', last = 0;

window.umHidden = k => !!D && !!D.me && D.me.role !== 'superadmin' && ((prof[D.me.id] || {}).hidden || []).includes(k);

/* hide switched-off buttons with CSS, so re-renders and popups are covered too */
const style = document.head.appendChild(document.createElement('style'));
function applyHidden() {
  if (!D || !D.me) return;
  const off = D.me.role === 'superadmin' ? [] : (prof[D.me.id] || {}).hidden || [];
  style.textContent = css + off.map(k => {
    const [m, label] = k.split(':'), b = (BTN[m] || []).find(x => x[0] === label);
    return b && b[1] ? b[1].split(',').map(s => `body[data-tab="${m}"] ${s}{display:none!important}`).join('') : '';
  }).join('');
}
async function fetchProf(force) {
  if (!D || !D.me || (!force && Date.now() - last < 30000)) return;
  last = Date.now();
  const r = await db.from('user_profile').select('*');
  err = r.error ? r.error.message : '';
  if (!r.error) prof = Object.fromEntries(r.data.map(x => [x.id, { ...x, hidden: (x.hidden || []).flatMap(k => OLD[k] || k) }]));
  applyHidden(); if (tab === 'Users') draw(); else if (tab === 'Pick List') softPaint();
}

/* ---- users screen ---- */
const mods = u => u.role === 'superadmin' ? 'ALL' : PERMS.filter(t => (u.perms || []).includes(t)).length + '/' + PERMS.length;
function btnCount(u) {
  let all = 0, yes = 0;
  const h = (prof[u.id] || {}).hidden || [];
  Object.entries(BTN).forEach(([m, a]) => a.forEach(([l, , grant]) => { all++; const k = m + ':' + l; if (u.role === 'superadmin' || (grant ? (u.perms || []).includes(k) : !h.includes(k))) yes++; }));
  return yes + '/' + all;
}
function screen() {
  const cnt = {}; D.users.forEach(u => cnt[u.role] = (cnt[u.role] || 0) + 1);
  const rows = D.users.map((u, i) => `<tr><td>${i + 1}</td><td><b>${esc((prof[u.id] || {}).full_name || u.uid)}</b></td><td>${esc(u.uid)}</td><td><span class="badge b-amber">${ROLE[u.role] || esc(u.role)}</span></td><td><span class="badge b-blue">${mods(u)}</span></td><td><span class="badge b-green">${btnCount(u)}</span></td>
    <td>${u.role === 'superadmin' ? '🔒 Locked' : `<button class="sm" title="Edit" onclick="umEdit('${u.id}')">${ico('edit', 14)} Edit</button>${u.id !== D.me.id ? `<button class="sm danger" title="Delete" onclick="userDel('${u.id}','${esc(u.uid)}')">${ico('trash', 14)}</button>` : ''}`}</td></tr>`).join('');
  return `<section class="panel"><div class="bar">User Management <button class="sm um-add" onclick="umEdit()">➕ Add User</button></div><div class="body">
    ${err ? `<p class="um-err">Run user_admin.sql in Supabase. (${esc(err)})</p>` : ''}
    <div class="um-stats">${Object.entries(cnt).map(([r, n]) => `<div><b>${n}</b><small>${ROLE[r] || esc(r)}</small></div>`).join('')}</div></div></section>`
    + panel(`All Users (${D.users.length})`, `<div class="scroll"><table><tr><th>#</th><th>Name</th><th>Username</th><th>Role</th><th>Modules</th><th>Buttons</th><th>Actions</th></tr>${rows}</table></div>`);
}
function draw() {
  const m = PT || $('main'); if (!m || D.me.role !== 'superadmin') return;
  const title = m.querySelector('.ptitle');
  m.innerHTML = (title ? title.outerHTML : '') + screen();
}

/* ---- add / edit window ---- */
const box = (cls, val, label, checked) => `<label class="um-box"><input type="checkbox" class="${cls}" value="${esc(val)}" ${checked ? 'checked' : ''}> <span>${label}</span></label>`;
window.umEdit = id => {
  const u = id ? D.users.find(x => x.id === id) : null, p = (u && prof[u.id]) || {}, ps = (u && u.perms) || [], h = p.hidden || [];
  umClose();
  document.body.insertAdjacentHTML('beforeend', `<div id="um"><div class="um-win"><div class="um-head">${u ? 'Edit User — ' + esc(u.uid) : 'Add User'}<button onclick="umClose()">✖</button></div>
  <div class="um-body">
    <div class="um-fields">
      <label>Full name<input id="um-name" value="${esc(p.full_name || '')}"></label>
      <label>User ID<input id="um-uid" value="${esc(u ? u.uid : '')}" ${u ? 'readonly' : ''}></label>
      <label>Role<select id="um-role">${['store', 'sales', 'picker', 'packer', 'admin', 'pending'].map(r => `<option value="${r}" ${r === (u ? u.role : 'picker') ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select></label>
      <label>${u ? 'New password (blank = keep current)' : 'Password (8+)'}<input id="um-pw" type="password" autocomplete="new-password"></label>
    </div>
    <div class="um-sec">Module visibility (which screens the user sees)</div>
    <label class="um-all"><input type="checkbox" onchange="umAll('.um-mod',this.checked)"> ALL MODULES</label>
    ${GROUPS.map(([g, list]) => `<div class="um-grp">${g}</div><div class="um-grid">${list.map(t => t === 'Home' ? '<label class="um-box"><input type="checkbox" checked disabled> <span>Home (always)</span></label>' : box('um-mod', t, t, ps.includes(t))).join('')}</div>`).join('')}
    <div class="um-sec">Button access (every button of every module — tick the module above too)</div>
    <input class="um-search" placeholder="🔍 Search button — delete, upload, approve…" oninput="umFind(this.value)">
    <label class="um-all"><input type="checkbox" onchange="umAll('.um-btn',this.checked);umAll('.um-gchk',this.checked)"> ALL BUTTONS</label>
    ${Object.entries(BTN).map(([m, a]) => `<div class="um-set" data-m="${m}"><label class="um-grp"><input type="checkbox" class="um-gchk" onchange="this.closest('.um-set').querySelectorAll('.um-btn').forEach(x=>x.checked=this.checked)"> ${m === 'Home' ? 'Home / Dashboard' : m}</label><div class="um-grid">${a.map(([l, , grant]) => box('um-btn', m + ':' + l, l === 'Print pick list' ? 'Print picking slip' : l, grant ? ps.includes(m + ':' + l) : !h.includes(m + ':' + l))).join('')}</div></div>`).join('')}
  </div>
  <div class="um-foot"><button onclick="umClose()">Cancel</button><button class="primary" id="um-save" onclick="umSave('${id || ''}')">💾 Save</button></div></div></div>`);
};
window.umClose = () => { const e = $('um'); if (e) e.remove(); };
window.umAll = (sel, v) => document.querySelectorAll('#um ' + sel).forEach(x => x.checked = v);
window.umFind = v => {
  v = v.trim().toLowerCase();
  document.querySelectorAll('#um .um-set').forEach(s => {
    let n = 0;
    s.querySelectorAll('.um-box').forEach(b => { const ok = (s.dataset.m + ' ' + b.textContent).toLowerCase().includes(v); b.style.display = ok ? '' : 'none'; if (ok) n++; });
    s.style.display = n ? '' : 'none';
  });
};
window.umSave = async id => {
  let u = id ? D.users.find(x => x.id === id) : null;
  const uid = $('um-uid').value.trim(), pw = $('um-pw').value, role = $('um-role').value, name = $('um-name').value;
  if (!u && !/^[a-z0-9._-]+$/i.test(uid)) return toast('User ID must have no spaces', 1);
  if ((!u || pw) && pw.length < 8) return toast('Password must be 8+ characters', 1);
  if (err) return toast('Run user_admin.sql in Supabase first', 1);
  const grants = Object.entries(BTN).flatMap(([m, a]) => a.filter(b => b[2]).map(b => m + ':' + b[0]));
  const perms = [...document.querySelectorAll('#um .um-mod:checked')].map(x => x.value), hidden = [];
  document.querySelectorAll('#um .um-btn').forEach(x => { if (grants.includes(x.value)) { if (x.checked) perms.push(x.value); } else if (!x.checked) hidden.push(x.value); });
  const btn = $('um-save'); btn.disabled = true;
  const fail = m => { btn.disabled = false; if (m) toast(m, 1); };
  let target = id;
  if (!u) {
    const tmp = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'tmp' } });
    const { data, error } = await tmp.auth.signUp({ email: mail(uid), password: pw });
    if (error) return fail(error.message);
    target = data.user.id;
  }
  if ((!u || u.role !== role) && await act('w_role', { p: target, p_role: role }) === null) return fail();
  if (await act('w_perms', { p: target, p_perms: perms }) === null) return fail();
  const r = await db.rpc('admin_user_save', { p_id: target, p_name: name, p_hidden: hidden, p_password: u && pw ? pw : null });
  if (r.error) return fail(r.error.message);
  umClose(); toast('User saved'); await fetchProf(true);
};

const css = `.um-add{float:right;margin:-3px 0}.um-err{color:var(--red);font-weight:700}
.um-stats{display:flex;gap:10px;flex-wrap:wrap}.um-stats div{border:1px solid var(--line);border-radius:4px;padding:10px 20px;text-align:center;min-width:100px}
.um-stats b{display:block;font-size:24px;color:var(--pri)}.um-stats small{color:var(--mut);text-transform:uppercase;letter-spacing:1px}
#um{position:fixed;inset:0;background:#0009;z-index:97;display:flex;align-items:center;justify-content:center;padding:10px}
.um-win{background:var(--card);color:var(--txt);width:100%;max-width:1000px;max-height:100%;display:flex;flex-direction:column;border-radius:4px;overflow:hidden}
.um-head{background:#2d5f9f;color:#fff;font-weight:700;padding:6px 12px;display:flex;justify-content:space-between;align-items:center}
.um-body{overflow:auto;padding:12px}.um-foot{border-top:1px solid var(--line);padding:8px 12px;text-align:right}
.um-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:8px}.um-fields label{font-weight:600}.um-fields input,.um-fields select{display:block;width:100%;margin:3px 0 0}
.um-sec{margin:14px -12px 8px;padding:7px 12px;font-weight:700;background:#7ea3d133}
.um-all{display:block;border:1px solid var(--pri);border-radius:3px;padding:8px 12px;font-weight:700;color:var(--pri);margin:6px 0}
.um-grp{display:block;margin:10px 0 5px;font-weight:700;text-transform:uppercase;font-size:11.5px;color:var(--mut);letter-spacing:1px}
.um-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px}
.um-box{display:flex;gap:8px;align-items:center;border:1px solid var(--line);border-radius:3px;padding:7px 10px;cursor:pointer}
.um-search{width:100%;max-width:400px}`;
style.textContent = css;

const oShow = show;
show = t => { oShow(t); if (!D || !D.me) return; if (tab === 'Users') draw(); applyHidden(); if (!PT) fetchProf(); };
})();
