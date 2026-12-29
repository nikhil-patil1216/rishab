/* NIRAX EWMS — production module */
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
