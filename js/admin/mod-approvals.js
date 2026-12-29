/* NIRAX EWMS — approvals module */
function screenRecycleBin(m, pend) {
    m.innerHTML = panel(`Recycle Bin (${D.trash.length})`,
      `<p class="hint" style="margin:0 0 8px">Entries deleted after approval are kept here safely and are never cleared automatically. If something was deleted by mistake, press ♻ Restore.</p>`
      + table(['Date', 'Entry', 'Reason', 'Requested by', 'Deleted by', 'Status', 'Restore'], D.trash.map(t => [fmtT(t.at), esc(t.info), esc(t.note || '—'), esc(t.req_by), esc(t.del_by),
        badge(t.restored ? 'Restored' : 'In bin'), t.restored ? fmtT(t.restored_at) : `<button class="primary sm" onclick="restoreBin(${t.id})">♻ Restore</button>`])));
  }

function screenApprovals(m) {
    const pend = D.dels.filter(d => d.status === 'pending'), done = D.dels.filter(d => d.status !== 'pending');
    m.innerHTML = panel(`Approvals (${pend.length})`, pend.length
      ? table(['Type', 'Entry', 'Note', 'Requested by', 'Date', 'Action'], pend.map(d => [badge(kindName(d)), esc(d.info), esc(d.note || '—'), esc(d.by_uid), fmtT(d.at),
        `<span class="ib"><button class="primary sm" onclick="decide(${d.id},true)">✅ Approve</button><button class="danger sm" onclick="decide(${d.id},false)">❌ Reject</button></span>`]))
      : '<p class="hint">No pending requests. Delete and Pick reverse are applied only after approval.</p>')
      + panel(`Approval history (${done.length})`,
        table(['Type', 'Entry', 'Note', 'By', 'Status', 'Date'],
          done.map(d => [badge(kindName(d)), esc(d.info), esc(d.note || '—'), esc(d.by_uid), badge(d.status === 'done' ? (d.kind && d.kind !== 'delete' ? 'Approved' : 'Deleted') : 'Rejected'), fmtT(d.act_at || d.at)])));
  }

async function decide(id, ok) {
  if (!confirm(ok ? 'Approve this request? Delete / Reverse will be applied immediately.' : 'Reject this request?')) return;
  if (await act('w_del_act', { p: id, p_ok: ok }) !== null) toast(ok ? 'Approved' : 'Rejected');
}

async function restoreBin(id) {
  if (!confirm('Restore this entry from the Recycle Bin?')) return;
  if (await act('w_restore', { p: id }) !== null) toast('Entry restored');
}
