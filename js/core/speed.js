/* NIRAX EWMS — smoothness (load this file LAST) */
(() => {
/* draw every screen with lookup tables (see indexed() in app.js) */
const _show = show;
show = t => indexed(() => _show(t));
const _renderPM = renderPM;
renderPM = () => indexed(_renderPM);

/* only one full reload at a time; calls that come meanwhile share ONE more reload after it */
const _load = load;
let running = null, next = null;
load = () => {
  if (!running) return running = _load().finally(() => { running = null; });
  if (!next) {
    const wasSoft = soft;
    next = running.catch(() => {}).then(() => { next = null; soft = wasSoft; return load(); });
  }
  return next;
};

/* many live changes together = one repaint every half second */
repaintSoon = () => {
  if (repTO) return;
  repTO = setTimeout(() => { repTO = null; softPaint(); }, 500);
};

/* search redraws when typing pauses, not on every letter */
const _setQ = setQ;
let qTO;
setQ = (el, which) => { clearTimeout(qTO); qTO = setTimeout(() => { if (el.isConnected) _setQ(el, which); }, 250); };
})();
