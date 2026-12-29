/* NIRAX EWMS — home module */
function screenHome(m, pend) {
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
