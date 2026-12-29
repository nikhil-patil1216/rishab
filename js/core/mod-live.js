/* NIRAX EWMS — live module */
function setStatus(ok){ const d=$('dot'),t=$('st'); if(d){ d.className=ok?'':'off'; t.textContent=ok?'Live • Ready':'Offline — reconnecting…'; } }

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

function repaintSoon() { clearTimeout(repTO); repTO = setTimeout(softPaint, 60); }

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

function refreshSoon() {
  clearTimeout(liveTO);
  liveTO = setTimeout(() => { soft = true; load(); }, 300);
}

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

function ping(msg) {
  toast('🔔 ' + msg);
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
  try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); setTimeout(() => { o.stop(); a.close(); }, 180); } catch (e) {}
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('NIRAX EWMS', { body: msg, icon: 'assets/icon-192.png' }); } catch (e) {}
}

function qSet(a) { try { localStorage.setItem(QK, JSON.stringify(a)); } catch (e) {} const p = $('qpill'); if (p) { p.style.display = a.length ? 'block' : 'none'; p.textContent = '📴 ' + a.length + ' offline entries waiting to sync'; } }

async function qSync() {
  const q = qGet(); if (!navigator.onLine || qBusy || !q.length) return; qBusy = true;
  let ok = 0; const rest = [];
  for (const it of q) {
    const { error } = await db.rpc(it.fn, it.args);
    if (!error) ok++; else if (/fetch|network/i.test(error.message)) rest.push(it); else toast('Offline entry rejected: ' + error.message, 1);
  }
  qSet(rest); qBusy = false; if (ok) toast(ok + ' offline entries synced'); load();
}
