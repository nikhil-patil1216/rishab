/* NIRAX EWMS — users module */
function screenUsers(m, pend) {
    m.innerHTML = panel('New user', `
      <div class="ib"><input id="nu" placeholder="User ID"><input id="np" type="password" placeholder="Password (8+)"><select id="nr">${roles()}</select><button class="primary" onclick="newUser()">➕ Create</button></div>
      <p class="hint">Changing a role sets the default permissions of that role — then use the checkboxes below to give the user more or less access.</p>`)
      + panel('Users & module permissions', D.users.map(userRow).join(''));
  }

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
