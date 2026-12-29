/* NIRAX EWMS — inbound module */
function setDirect(on) { directPw = on; show(tab); }

function setMode(w, v) { if (w === 'st') stMode = v; else ibMode = v; show(tab); }

function addRow() {
  const sh = $('sheet'); if (!sh) return;
  const i = ++n, r = sh.insertRow(); r.dataset.n = i;
  const rack = rackCol() ? `<td><input id="x${i}" placeholder="Rack">${cam('x' + i)}<br>${aiBtn('x' + i, 'rack')}</td>` : '';
  r.innerHTML = (tab === 'Stock' ? stMode : ibMode) === 'so'
    ? `<td><input id="s${i}" placeholder="SO no">${cam('s' + i)}<br>${aiBtn('s' + i, 'so')}</td><td><input id="i${i}" placeholder="Item no"><br>${aiBtn('i' + i, 'item')}</td><td><input id="c${i}" type="number" placeholder="Qty"><br>${aiBtn('c' + i, 'qty')}</td>${rack}`
    : `<td><input id="m${i}" placeholder="Material description">${cam('m' + i)}<br>${aiBtn('m' + i, 'mat')}</td><td><input id="t${i}" placeholder="Stock no">${cam('t' + i)}<br>${aiBtn('t' + i, 'stkno')}</td><td><input id="n${i}" type="number" placeholder="Qty"><br>${aiBtn('n' + i, 'qty')}</td>${rack}`;
}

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
