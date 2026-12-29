/* NIRAX EWMS — auth module */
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

async function busy() {
  localStorage.removeItem('ewms_c'); claimed = false;
  try { await db.auth.signOut({ scope: 'local' }); } catch (e) {}   // local only: never touches the other device
  loginScreen('This user ID is already logged in on another device. Log out there first (or wait ~3 minutes after closing it), then try again.');
  toast('Already logged in on another device', 1);
}

function startBeat() {
  if (beatT) return;
  beatT = setInterval(async () => {
    if (!D || !D.me || !claimed || document.hidden) return;
    const r = await db.rpc('w_claim', { p: myTag });
    if (!r.error && r.data === 'busy') { clearInterval(beatT); beatT = null; busy(); }
  }, 30000);
}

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

function loginScreen(msg) {
  D = null; tab = 'Home'; claimed = false;
  if (beatT) { clearInterval(beatT); beatT = null; }
  if (liveCh) { try { liveCh.unsubscribe(); } catch (e) {} liveCh = null; }
  $('who').innerHTML = ''; $('nav').innerHTML = ''; document.body.classList.add('nologin');
  $('main').innerHTML = `<div class="login-wrap"><div class="login-card">
    <div class="lt">NIRAX EWMS — Log On</div>
    <div class="lh"><img src="assets/logo.png" alt="N"><div><h1>Extended Warehouse Management</h1><p>NIRAX EWMS</p></div></div>
    <div class="lf"><label>Client<input value="100" readonly></label>
    <label>User<input id="u" autocomplete="username"></label>
    <label>Password<input id="p" type="password" autocomplete="current-password" onkeydown="if(event.key==='Enter')login()"></label>
    <button class="primary" style="margin:8px 0 0 90px" onclick="login()">✔ Log On</button>
    ${msg ? `<p class="hint" style="color:var(--red);font-weight:700">${esc(msg)}</p>` : ''}<p class="hint">No account? Ask your admin to create one.</p></div></div></div>`;
}
