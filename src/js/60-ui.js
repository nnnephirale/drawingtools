/* ════════════════════════════════════════════════════════════════════
   UI
   ════════════════════════════════════════════════════════════════════ */
/* Where the tools and settings sit (form):
     side     a column of tools on the left edge of the right-hand panel, the chosen tool's settings beside it, Layers and
              Board below them. For the tools that add clay (Clay to Stamp) what matters most, size and colour, is on a bar
              of its own over the board, which goes wherever you drag it by its grip (ui.bar). With the panel closed the
              column and the bar stay, and the other settings open in a popover by the column.
     bottom   a window under 780px, where a column would leave no room to draw: a dock with every setting in a tray on
              top of it; Layers and Board open from the top bar.
   arrange() moves the same nodes between the two, so nothing about a tool or a setting is written twice; what each
   tool's settings are is in 61-tool-settings.js. Files opens at the top left and Export from its button in both. */
const panel = $('#panel'), pbody = $('#pbody'), rail = $('#rail'), dock = $('#dock'), toolbox = $('#toolbox'), keysEl = $('#keys'), setPop = $('#setpop'), filesEl = $('#files');
const pane = n => $(`[data-pane="${n}"]`);
const toastEl = $('#toast');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let toastT = 0, lastInput = 'pointer';
addEventListener('keydown', () => { lastInput = 'key'; }, true);
addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
function toast(msg, action) {
  toastEl.replaceChildren(h('span', null, msg));
  if (action) toastEl.append(h('button', { type: 'button', onclick: () => { action.fn(); toastEl.classList.remove('on'); } }, action.label));
  toastEl.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), action ? 4000 : 1800);
}

/* ── where things sit ── */
const small = matchMedia('(max-width:779px)');
const formNow = () => PHONE || small.matches ? 'bottom' : 'side';
let form = null, sheetOpen = false;      // sheetOpen: Layers or Board is open in the bottom form (the side panel's own state is ui.panel)
const panelOpen = () => formNow() === 'side' ? ui.panel : sheetOpen;
function arrange() {
  const was = form, open = panelOpen();
  form = formNow();
  document.body.dataset.form = form;
  if (was !== form) {      // the same tools, moved
    (form === 'side' ? rail : dock).append(toolbox);
    if (form === 'side') rail.prepend(toolbox);
    toolbox.setAttribute('aria-orientation', form === 'side' ? 'vertical' : 'horizontal');
    for (const t of $$('.thumb')) t._placed = false;      // a marker doesn't travel between the two
    hideTip();
  }
  panel.toggleAttribute('hidden-state', !open); panel.inert = !open;
  placeSettings(form === 'bottom' ? 'tray' : open ? 'panel' : 'pop');
  $('#btnPanel').setAttribute('aria-pressed', String(open));
  for (const [id, tab] of [['#btnLayers', 'layers'], ['#btnBoard', 'board']]) $(id).setAttribute('aria-pressed', String(open && ui.tab === tab));
  document.body.classList.toggle('sheet', form === 'bottom' && (sheetOpen || filesOpen()));
  measure();
  requestAnimationFrame(refreshSegs);
}
small.addEventListener('change', () => { arrange(); renderPanel(); });
// how much of the window the tools cover, at the right and at the bottom (css px): what's placed on the board keeps clear of it
const roomRight = () => form === 'side' ? 24 + toolbox.offsetWidth + (ui.panel ? panel.offsetWidth : 0) : 0;
const roomBelow = () => form === 'side' ? keysEl.classList.contains('on') && ui.bar.y > .7 ? Math.max(12, innerHeight - keysEl.offsetTop) : 12 : Math.max(12, innerHeight - dock.getBoundingClientRect().top);
function measure() {
  const s = document.documentElement.style, tl = $('#tools');
  if (form === 'side') s.setProperty('--strip', toolbox.offsetHeight - tl.offsetHeight + tl.scrollHeight + 'px');      // the column with every tool in it
  s.setProperty('--room-r', roomRight() + 'px'); placeBar(); s.setProperty('--room-b', roomBelow() + 'px');
  fadeTools();
}
/* The bar: where it is, as a share of the room it has to move in (0 to 1 each way), so it holds its place, or its edge, as
   the window, the panel or its own width changes. It starts at the foot, in the middle, and settles back there when let go close by. */
const BAR_HOME = { x: .5, y: 1 };
const barRoom = () => ({ x: 12, y: 62, w: Math.max(1, innerWidth - roomRight() - keysEl.offsetWidth - 12), h: Math.max(1, innerHeight - 20 - keysEl.offsetHeight - 62) });
function placeBar(glide) {
  if (!keysEl.classList.contains('on')) return;
  const r = barRoom(), x = r.x + r.w * ui.bar.x, y = r.y + r.h * ui.bar.y;
  if (glide && !reduceMotion && lastInput === 'pointer') {
    const dx = keysEl.offsetLeft - x, dy = keysEl.offsetTop - y;
    if (Math.hypot(dx, dy) > 1) keysEl.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.16,1,0.3,1)' });
  }
  keysEl.style.left = Math.round(x) + 'px'; keysEl.style.top = Math.round(y) + 'px';
}
const grip = h('button', { type: 'button', class: 'grip', 'data-tip': 'Drag to move', 'aria-label': 'Move the bar', html: '<svg class="i" viewBox="0 0 24 24"><path d="M9.5 6v12M14.5 6v12"/></svg>' });
let gripDrag = null;
function barTo(x, y) { const r = barRoom(); ui.bar = { x: clamp((x - r.x) / r.w, 0, 1), y: clamp((y - r.y) / r.h, 0, 1) }; }
function barDone(home) {
  const r = barRoom();
  if (home || Math.hypot((ui.bar.x - BAR_HOME.x) * r.w, (ui.bar.y - BAR_HOME.y) * r.h) < 28) ui.bar = { ...BAR_HOME };
  placeBar(true); measure(); save();
}
grip.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  closeColor();
  gripDrag = { id: e.pointerId, dx: e.clientX - keysEl.offsetLeft, dy: e.clientY - keysEl.offsetTop, moved: false };
  grip.setPointerCapture(e.pointerId); keysEl.classList.add('held');
});
grip.addEventListener('pointermove', e => { if (gripDrag && gripDrag.id === e.pointerId) { gripDrag.moved = true; barTo(e.clientX - gripDrag.dx, e.clientY - gripDrag.dy); placeBar(); } });
for (const t of ['pointerup', 'pointercancel']) grip.addEventListener(t, e => { if (!gripDrag || gripDrag.id !== e.pointerId) return; const { moved } = gripDrag; gripDrag = null; keysEl.classList.remove('held'); if (moved) barDone(); });
grip.addEventListener('dblclick', () => barDone(true));
grip.addEventListener('keydown', e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d) return;
  e.preventDefault(); e.stopPropagation(); hideTip();
  barTo(keysEl.offsetLeft + d[0] * 40, keysEl.offsetTop + d[1] * 40); measure(); save();
});
// how far the row of tools can still slide each way, on a phone (30-tools fades that end)
function fadeTools() {
  const t = $('#tools'), more = t.scrollWidth - t.clientWidth - t.scrollLeft;
  t.style.setProperty('--fade-l', clamp(t.scrollLeft, 0, 20) + 'px'); t.style.setProperty('--fade-r', clamp(more, 0, 20) + 'px');
}
$('#tools').addEventListener('scroll', fadeTools, { passive: true });
new ResizeObserver(measure).observe(dock);
addEventListener('resize', measure);
function togglePanel(force) {
  const open = force ?? !panelOpen();
  if (form === 'side') ui.panel = open; else sheetOpen = open;
  if (open && small.matches) toggleFiles(false);
  if (setAt === 'panel' && !open) setShown = false;      // the settings go away with the panel; the next tool brings them back beside the column
  const x = keysEl.offsetLeft;
  arrange(); renderSettings(false); save();
  if (keysEl.classList.contains('on') && !reduceMotion && x !== keysEl.offsetLeft) keysEl.animate([{ transform: `translateX(${x - keysEl.offsetLeft}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.16,1,0.3,1)' });      // the bar moves over with the panel
}
// open the panel at Layers or Board; pressing the same button again closes it
function openTab(name, toggle) {
  if (toggle && panelOpen() && ui.tab === name) { togglePanel(false); return; }
  showTab(name); togglePanel(true);
}
const filesOpen = () => filesEl.classList.contains('on');
function toggleFiles(open = !filesOpen()) {
  if (open === filesOpen()) return;
  if (open && small.matches && sheetOpen) togglePanel(false);
  filesEl.classList.toggle('on', open); filesEl.inert = !open;
  $('#btnFiles').setAttribute('aria-expanded', String(open));
  arrange();
}
$('#btnPanel').onclick = () => togglePanel();
$('#btnLayers').onclick = () => openTab('layers', true);
$('#btnBoard').onclick = () => openTab('board', true);
$('#btnFiles').onclick = () => toggleFiles();
$('#closePanel').onclick = () => togglePanel(false);
addEventListener('pointerdown', e => { if (filesOpen() && !e.target.closest('#files, #btnFiles, .toast')) toggleFiles(false); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && filesOpen()) { e.stopImmediatePropagation(); toggleFiles(false); if (filesEl.contains(document.activeElement)) $('#btnFiles').focus(); } }, true);
$$('.tab').forEach(t => t.onclick = () => showTab(t.dataset.tab));
function showTab(name) {
  if (name !== 'board') name = 'layers';
  const changed = ui.tab !== name;
  ui.tab = name;
  $$('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  $$('.pane', pbody).forEach(p => p.classList.toggle('on', p.dataset.pane === name));
  allBtn.classList.toggle('off', name !== 'layers');
  if (changed) { pbody.scrollTop = 0; save(); }
  requestAnimationFrame(refreshSegs);
}
// Esc, once nothing on the board is waiting for it: what's open closes, the nearest thing first
function closeTop() {
  if (setAt === 'pop' && setShown) foldSettings(true);
  else if (setAt === 'tray' && moreOpen) toggleMore(false);
  else togglePanel(false);
}
const docName = $('#docName');
docName.addEventListener('change', () => { if (typeof renameSession === 'function') renameSession(docName.value.trim()); });
docName.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape' && session) docName.value = session.name; docName.blur(); } });

/* ── names for icons ──
   One label for everything with data-tip (and its key): it waits for a moment's rest, then glides from one icon to the
   next. A finger has no hover, so there a press shows it. */
const tipEl = $('#tip');
let tipOn = null, tipT = 0, tipLast = 0, tipTouch = false;
function showTip(el, touch) {
  clearTimeout(tipT);
  const text = el.dataset.tip || el.title;
  if (!text || !el.isConnected) return;
  const warm = tipEl.classList.contains('on') || performance.now() - tipLast < 250;
  tipOn = el;
  tipEl.replaceChildren(h('span', null, text), !touch && el.dataset.key ? h('kbd', null, el.dataset.key) : '');
  const r = el.getBoundingClientRect(), w = tipEl.offsetWidth, hh = tipEl.offsetHeight, D = dock.getBoundingClientRect();
  let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8;
  if (toolbox.contains(el) && form === 'side') { x = rail.getBoundingClientRect().left - w - 8; y = r.top + r.height / 2 - hh / 2; }
  else if (toolbox.contains(el)) y = touch ? D.top - hh - 8 : D.bottom + 5;      // under the dock, so it never covers the tray; under a finger it would be hidden
  else if (touch || y + hh > innerHeight - 8) y = r.top - hh - 8;
  if (!warm) tipEl.style.transition = 'none';
  tipEl.style.transform = `translate(${Math.round(clamp(x, 6, innerWidth - w - 6))}px, ${Math.round(y)}px)`;
  if (!warm) { tipEl.offsetWidth; tipEl.style.transition = ''; }
  tipEl.classList.add('on'); tipTouch = touch;
  if (touch) tipT = setTimeout(hideTip, 1100);
}
function hideTip() { clearTimeout(tipT); if (tipOn) tipLast = performance.now(); tipOn = null; tipEl.classList.remove('on'); }
document.addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return;
  const el = e.target.closest && e.target.closest('[data-tip]');
  if (el === tipOn) return;
  if (!el || e.buttons) { hideTip(); return; }
  clearTimeout(tipT);
  if (tipOn || performance.now() - tipLast < 250) showTip(el); else tipT = setTimeout(() => showTip(el), 420);
});
document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hideTip(); });
document.addEventListener('pointerdown', e => {
  hideTip(); tipLast = 0;
  const el = e.pointerType === 'touch' && e.target.closest('[data-tip], .words button[title]');
  if (el) showTip(el, true);
}, true);
document.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.tip && lastInput === 'key') showTip(e.target); });
document.addEventListener('focusout', () => { if (lastInput === 'key') hideTip(); });

/* ── the tools ── */
const ballCss = L => L && L.params ? presetBall(L.brush, L.params) : '';
function presetBall(brush, pr) {
  if (brush === 'metal') return `radial-gradient(circle at 34% 30%, ${pr.c2} 0 12%, ${pr.c1} 38%, ${pr.c0} 72%, ${pr.c1} 100%)`;
  const c = hexRgb(pr.color), lo = toHex(c.map(v => v * .62)), hi = toHex(mix3(c, [1, 1, 1], .55));
  if (brush === 'clay' && pr.metal > .5) return `linear-gradient(155deg, #fff 8%, ${pr.color} 30%, ${toHex(c.map(v => v * .42))} 58%, ${toHex(mix3(c, [1, 1, 1], .35))} 74%, ${toHex(c.map(v => v * .6))} 100%)`;
  if (brush === 'clay') return `radial-gradient(circle at 36% 30%, ${toHex(mix3(c, [1, 1, 1], .32))} 0 14%, ${pr.color} 50%, ${toHex(c.map(v => v * .55))} 100%)`;
  if (brush === 'stone') {
    // a few dark pits for craters; a hard white glint for glossy stone
    const pit = (x, y, r) => `radial-gradient(circle at ${x}% ${y}%, rgba(0,0,0,${.18 + .3 * pr.pits}) 0 ${r}%, transparent ${r + 2}%)`;
    const pits = pr.pits > .2 ? [pit(62, 58, 10), pit(36, 68, 7), pit(68, 30, 6)].join(',') + ',' : '';
    const glint = pr.gloss > .4 ? `radial-gradient(circle at 34% 30%, #fff 0 6%, transparent 9%),` : '';
    const mid = toHex(mix3(c, [1, 1, 1], pr.gloss > .4 ? .12 : .3));
    return `${glint}${pits}radial-gradient(circle at 34% 30%, ${mid} 0 18%, ${pr.color} 52%, ${toHex(c.map(v => v * .5))} 100%)`;
  }
  return `radial-gradient(circle at 34% 30%, #fff 0 7%, ${hi} 16%, ${pr.color} 46%, ${lo} 100%)`;
}
const oldTool = h('button', { type: 'button', hidden: true }, h('span', { class: 'ball' }));
$('[data-tool="stone"]').after(oldTool);
function updateBalls() {
  if (PHONE) phone.ball();
  for (const b of TOOLS) {
    const el = $('#ball' + NAMES[b]);
    if (!el) continue;
    const L = [...doc.layers].reverse().find(l => l.brush === b && l.id === doc.active) || [...doc.layers].reverse().find(l => l.brush === b);
    el.style.background = ballCss(L || { brush: b, params: lastParams[b] });
  }
  // a drawing with layers of a retired material (Slip, Metal) gets that material back among the tools
  const old = doc.layers.filter(L => !TOOLS.includes(L.brush)), O = old.find(L => L.id === doc.active) || old[old.length - 1];
  if (oldTool.hidden !== !O) { oldTool.hidden = !O; measure(); }
  if (O) {
    const n = NAMES[O.brush];
    oldTool.dataset.tool = O.brush; oldTool.dataset.tip = n; oldTool.setAttribute('aria-label', n); oldTool._id = O.id;
    oldTool.firstChild.style.background = ballCss(O);
  }
}
function updateTools() {
  updateBalls();
  const tools = $('#tools');
  let cur = null;
  $$('button', tools).forEach(b => { const on = b.dataset.tool === ui.tool && !b.hidden; b.setAttribute('aria-pressed', String(on)); if (on) cur = b; });
  // one stop for the Tab key, on the tool in hand; the arrows go through the rest
  const all = $$('button', toolbox);
  if (!toolbox.contains(document.activeElement)) all.forEach(b => { b.tabIndex = b === (cur || all[0]) ? 0 : -1; });
  const th = $('.thumb', tools);
  th.style.opacity = cur ? '' : '0';
  if (cur && cur.offsetWidth) {
    placeThumb(th, cur);
    if (toolSeen !== ui.tool + form) { toolSeen = ui.tool + form; cur.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  board.classList.toggle('lasso', ui.tool === 'lasso' || ui.tool === 'shape'); board.classList.toggle('poly', ui.tool === 'shape' || !!ui.selPoly);
  if ((ui.tool === 'lasso' || ui.tool === 'shape') && setKey !== settingsKey()) renderSettings(false);
  if (PHONE) phone.sync();
}
let toolSeen = '';
/* The marker of what's chosen, one per row, which glides to the next: a soft tile behind a tool, a line under a word.
   It lands without motion the first time, and when the keyboard did it. */
function placeThumb(th, target) {
  const still = !th._placed || lastInput === 'key', tile = th.parentElement.id === 'tools' || th.parentElement.classList.contains('picks'), pad = tile ? 0 : 8;
  if (still) th.style.transition = 'none';
  th.style.width = target.offsetWidth - pad * 2 + 'px';
  th.style.transform = `translate(${target.offsetLeft + pad}px, ${tile ? target.offsetTop : 0}px)`;
  if (still) { th.offsetWidth; th.style.transition = ''; th._placed = true; }
}
function pickTool(b) {
  const t = b.dataset.tool;
  if (small.matches) { toggleFiles(false); if (sheetOpen) togglePanel(false); }
  if (t === 'view') { toggle3D(); return; }
  if (ui.tool === t && setAt !== 'panel' && !ui.ref) { foldSettings(setShown); return; }      // the tool in hand again: its settings fold away, or come back
  if (b === oldTool && !(activeLayer() && activeLayer().brush === t)) { doc.active = b._id; ui.brush = t; }
  setTool(t);
}
$$('#tools button').forEach(b => b.onclick = () => pickTool(b));
$('#undo').onclick = undo;
$('#redo').onclick = redo;
toolbox.addEventListener('keydown', e => {
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], all = $$('button', toolbox).filter(b => !b.hidden && !b.disabled), i = all.indexOf(document.activeElement);
  if (i < 0 || (!d && e.key !== 'Home' && e.key !== 'End')) return;
  e.preventDefault();
  const to = all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + d + all.length) % all.length];
  all.forEach(b => { b.tabIndex = b === to ? 0 : -1; }); to.focus();
});

// 3D again leaves it, for the material you were on
const toggle3D = () => setTool(ui.tool === 'view' ? backTool() : 'view');
function setTool(t) {
  if (t !== ui.tool) { setShown = !PHONE || phone.opensWith(t); also.clear(); }
  if (ui.ref) { ui.ref = null; refCancel(); drawRefFrame(); }
  if (t !== 'lasso') dropSel();
  if (ui.tool === 'stamp' && t !== 'stamp') stampOff();
  if (ui.tool === 'letters' && t !== 'letters') lettersOff();
  if (t === 'letters') { exit3D(); ui.tool = t; lettersOn(); return; }
  if (t === 'view') { ui.tool = 'view'; enter3D(); afterChange(); return; }
  exit3D();
  if (t === 'stamp') { ui.tool = t; stampOn(); fillStrip(); afterChange(); loadBook().then(() => { if (ui.tool === 'stamp' && !stm.item) stampOn(); }); return; }
  if (t === 'shape' || t === 'lasso' || t === 'erase' || MODS[t]) { ui.tool = t; afterChange(); return; }
  // Clay and Stone are what the layer you're on is made of: picking one turns it (a new layer is the
  // Layers tab's New layer)
  let L = activeLayer();
  // (not a layer of stamps or shapes: they keep their look, and what you draw next gets its own layer)
  if (L && (onlyStamps(L) || L.params.slab)) { doc.active = null; L = null; }
  if (L && L.brush !== t && L.strokes.length) { ui.tool = t; turnLayer(L, t); return; }
  ui.tool = t; ui.brush = t;
  if (L && L.brush !== t) { mutate(() => { L.brush = t; L.params = { ...lastParams[t] }; L.name = newLayer(t).name; }); dirty.add(L.id); }
  afterChange();
}
/* Turning a layer to another material. Strokes are kept as drawn and their shapes (GEOM) carry over, so every
   outline stays put; the look and form come from what the layer last was in that material, or else that
   material's current settings. The light it's under stays too. The settings it leaves stay on the layer (L.alt), so turning back is exact. */
function turnLayer(L, b) {
  if (!L || L.brush === b) return;
  mutate(() => {
    const shape = Object.fromEntries([...GEOM, 'light', 'lh', 'lf', ...(L.params.slab ? ['slab', 'vol', 'edge'] : [])].filter(k => k in L.params).map(k => [k, L.params[k]]));
    const back = L.alt && L.alt[b];
    L.alt = { ...(L.alt || {}), [L.brush]: { ...L.params } };
    L.params = { ...DEF[b], ...(back || lastParams[b]), ...shape };
    if (new RegExp(`^${NAMES[L.brush]}( \\d+)?$`).test(L.name)) L.name = newLayer(b).name;
    L.brush = b;
  });
  ui.brush = b;
  if (brushTool()) ui.tool = b;
  afterChange(); request();
}
function setParam(L, k, v) {
  L.params[k] = v;
  lastParams[L.brush][k] = v;
  if (GEOM.has(k)) dirty.add(L.id);
  request();
}
// every layer lit from where the shadows say the light is
function matchLight() {
  const { angle, height, fill } = doc.light, own = { light: angle, lh: height, lf: fill };
  mutate(() => { for (const L of doc.layers) Object.assign(L.params, own); });
  for (const b of TOOLS) Object.assign(lastParams[b], own);
  afterChange(); toast('Brushes lit to match', { label: 'Undo', fn: undo });
}
function afterChange() {
  renderPanel(); updateTools(); updateGuides(); updateEmpty(); drawNodes(); request(); save();
}
function updateEmpty() { $('#empty').classList.toggle('off', doc.layers.some(L => L.strokes.length)); }

const sec = t => h('div', { class: 'sec' }, t);
const hint = html => h('div', { class: 'hint', html });
const fmtNum = (v, step, suf = '') => (step >= 1 ? Math.round(v) : v.toFixed(2)) + suf;
const CHEV = '<svg class="i chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';

function slider(o) {
  // view settings aren't undo steps (hist: false), nor is a look with no layer to change yet (hist: a function)
  const kept = () => typeof o.hist === 'function' ? o.hist() : o.hist !== false;
  const beginEdit = () => { if (kept()) beginEditDoc(); }, endEdit = () => { if (kept()) endEditDoc(o.tilt); };      // (tilt: a step that goes when 3D is left)
  const inp = h('input', { type: 'range', min: o.min, max: o.max, step: o.step, 'aria-label': o.label });
  const b = h('b');
  const row = h('div', { class: 'ctrl' + (o.cls ? ' ' + o.cls : ''), title: o.title || null }, h('span', null, o.label), b, inp);
  const upd = () => {
    const v = o.get();
    inp.value = v; b.textContent = o.fmt ? o.fmt(v) : fmtNum(v, o.step, o.suf);
    const at = clamp((v - o.min) / (o.max - o.min), 0, 1);
    row.style.setProperty('--fill', at * 100 + '%'); row.style.setProperty('--at', at);
  };
  const setAtPoint = e => {
    const r = row.getBoundingClientRect(), inset = row.classList.contains('cbar') ? 12 : 0;      // (a colour's knob stops short of the ends)
    let v = o.min + clamp((e.clientX - r.left - inset) / (r.width - inset * 2), 0, 1) * (o.max - o.min);
    v = +(Math.round(v / o.step) * o.step).toFixed(4);
    if (v !== o.get()) { o.set(v); upd(); }
  };
  let drag = null;
  row.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: e.pointerType !== 'touch' };
    if (drag.on) { beginEdit(); row.setPointerCapture(e.pointerId); row.classList.add('on'); setAtPoint(e); }
  });
  row.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.on) {
      const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
      if (dy > 8 && dy > dx) { drag = null; return; }
      if (dx < 6) return;
      drag.on = true; beginEdit(); row.setPointerCapture(e.pointerId); row.classList.add('on');
    }
    setAtPoint(e);
  });
  row.addEventListener('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.on) { beginEdit(); setAtPoint(e); }
    drag = null; row.classList.remove('on'); endEdit();
  });
  row.addEventListener('pointercancel', () => { drag = null; row.classList.remove('on'); endEdit(); });
  inp.addEventListener('input', () => { beginEdit(); o.set(+inp.value); upd(); });
  inp.addEventListener('change', endEdit);
  row._upd = upd; upd();
  return row;
}
// a choice of a few: plain words on one line, the chosen one marked by the line that glides under it
function seg(options, get, set) {
  const el = h('div', { class: 'words seg segctl', role: 'group' }, h('i', { class: 'thumb' }));
  for (const [v, label, title] of options) {
    const icon = label[0] === '<';
    el.append(h('button', { type: 'button', 'data-v': v, title: icon ? null : title, 'data-tip': icon ? title : null, 'aria-label': icon ? title : null, html: label, onclick: () => { set(v); upd(); } }));
  }
  const upd = () => {
    const cur = String(get());
    let s = null;
    $$('button', el).forEach(b => { const on = b.dataset.v === cur; b.setAttribute('aria-pressed', String(on)); if (on) s = b; });
    const th = $('.thumb', el);
    th.style.opacity = s ? '' : '0';
    if (s && s.offsetWidth) placeThumb(th, s);
  };
  el._upd = upd;
  return el;
}
function refreshSegs() {
  $$('.segctl').forEach(s => s._upd());
  const tab = $(`.tab[data-tab="${ui.tab}"]`);
  if (tab && tab.offsetWidth) placeThumb($('.tabs .thumb'), tab);
  updateTools();
}
/* A rebuild swaps the controls for new ones. When you got to one with the keyboard, its twin takes the focus. */
function keepFocus(box, build) {
  const was = document.activeElement, on = lastInput === 'key' && was !== box && box.contains(was);
  const all = () => $$('button, input, textarea, [tabindex]', box), id = e => [e.tagName, e.type, e.dataset.v || '', e.getAttribute('aria-label') || e.textContent].join('|');
  const name = on && id(was), n = on && all().filter(e => id(e) === name).indexOf(was);
  build();
  if (on && document.activeElement !== was) { const twin = all().filter(e => id(e) === name)[n]; if (twin) twin.focus({ preventScroll: true }); }
}
function refreshControls() { $$('.ctrl, .row.color, .chip').forEach(c => c._upd && c._upd()); if (picking) picking.sync(); refreshSegs(); }
function colorRow(label, get, set, kept = () => true) {
  const beginEdit = () => { if (kept()) beginEditDoc(); }, endEdit = () => { if (kept()) endEditDoc(); };      // (no undo step while there's no layer to change)
  const put = v => { set(v); upd(); };
  const sw = h('button', { type: 'button', class: 'swatch', 'data-tip': label, 'aria-label': label, 'aria-haspopup': 'dialog', onclick: () => pickColor(sw, { label, get, set: put, kept }) });
  const hx = h('input', { type: 'text', class: 'hex', spellcheck: 'false', maxlength: '7', 'aria-label': label + ' hex' });
  const row = h('div', { class: 'row color' }, h('span', { class: 'lab' }, label), sw, hx);
  const upd = () => { const v = get(); hx.value = v.toUpperCase(); sw.style.background = v; };
  // a full hex applies as it's typed, not only once the field lets go of focus
  hx.addEventListener('input', () => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hx.value.trim());
    if (m) { beginEdit(); set('#' + m[1].toUpperCase()); endEdit(); sw.style.background = '#' + m[1]; }
  });
  hx.addEventListener('change', upd);
  hx.addEventListener('keydown', e => { if (e.key === 'Enter') hx.blur(); });
  row._upd = upd; upd();
  return row;
}
/* The colour picker, in the page: hue, saturation and lightness, and a hex field that's ready to type or paste into as
   it opens. A press anywhere else, Enter or Esc closes it, and so does putting the tool down. */
const cpop = $('#cpop');
let picking = null;
function pickColor(sw, { label, get, set, kept }) {
  if (picking) { const again = picking.sw === sw; closeColor(); if (again) return; }
  let hsl = toHsl(get());
  const hex = () => toHex(fromHsl(hsl));
  const bar = (i, name, max, cls) => { const s = slider({ label: name, cls: 'cbar ' + cls, min: 0, max, step: 1, hist: kept, get: () => Math.round(hsl[i]), set: v => { hsl[i] = v; set(hex()); paint(); } }); s.title = name; return s; };
  const bars = [bar(0, 'Hue', 360, 'hue'), bar(1, 'Saturation', 100, 'sat'), bar(2, 'Lightness', 100, 'lum')];
  const hx = h('input', { type: 'text', class: 'hex', spellcheck: 'false', maxlength: '7', 'aria-label': label + ' hex' });
  const paint = () => {
    const c = (a, b, l) => toHex(fromHsl([a, b, l]));
    cpop.style.setProperty('--c0', c(hsl[0], 0, hsl[2])); cpop.style.setProperty('--c1', c(hsl[0], 100, hsl[2])); cpop.style.setProperty('--c', c(hsl[0], hsl[1], 50));
    if (document.activeElement !== hx || lastInput !== 'key') hx.value = hex();
  };
  const sync = () => { const v = get(); if (v.toUpperCase() !== hex()) hsl = toHsl(v, hsl); bars.forEach(b => b._upd()); paint(); };
  hx.addEventListener('input', () => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hx.value.trim());
    if (!m) return;
    if (kept()) beginEditDoc();
    set('#' + m[1].toUpperCase()); hsl = toHsl('#' + m[1], hsl);
    if (kept()) endEditDoc();
    bars.forEach(b => b._upd()); paint();
  });
  hx.addEventListener('keydown', e => { if (e.key === 'Enter') { e.stopPropagation(); closeColor(true); } });
  cpop.replaceChildren(hx, ...bars); cpop.setAttribute('aria-label', label);
  picking = { sw, sync, tool: ui.tool };
  hx.value = hex(); sync();
  // under the swatch, or over it where there's no room; clear of the bar when it's there
  const r = sw.getBoundingClientRect(), w = cpop.offsetWidth, hh = cpop.offsetHeight, inBar = keysEl.contains(sw), b = inBar ? keysEl.getBoundingClientRect() : r;
  const up = b.bottom + 8 + hh > innerHeight - 8, x = inBar ? r.left + r.width / 2 - w / 2 : r.left - 12, y = up ? b.top - 8 - hh : b.bottom + 8;
  cpop.style.left = clamp(x, 8, innerWidth - w - 8) + 'px'; cpop.style.top = clamp(y, 8, innerHeight - hh - 8) + 'px';
  cpop.style.transformOrigin = `${inBar ? '50%' : '24px'} ${up ? '100%' : '0'}`;
  hideTip(); cpop.classList.add('on'); cpop.inert = false;
  if (!isTouchUI) { hx.focus({ preventScroll: true }); hx.select(); }      // (a finger would get the keyboard over the drawing)
}
function closeColor(back) {
  if (!picking) return;
  const { sw } = picking; picking = null;
  cpop.classList.remove('on');
  if (cpop.contains(document.activeElement)) { document.activeElement.blur(); if (back && sw.isConnected) sw.focus({ preventScroll: true }); }
  cpop.inert = true;
}
addEventListener('pointerdown', e => { if (picking && !cpop.contains(e.target) && !picking.sw.contains(e.target)) closeColor(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && picking) { e.stopImmediatePropagation(); closeColor(true); } }, true);
small.addEventListener('change', () => closeColor());
function toggleRow(label, get, set) {
  const id = 'tg-' + label.toLowerCase().replace(/\W+/g, '-');
  const cb = h('input', { type: 'checkbox', id });
  cb.checked = get();
  cb.onchange = () => { set(cb.checked); save(); };
  return h('div', { class: 'row tog' }, cb, h('label', { for: id }, label));
}
// a disclosure group: open state is remembered per group
function group(key, title, kids, open = true) {
  const isOpen = ui.open[key] ?? open;
  const g = h('div', { class: 'grp' + (isOpen ? '' : ' closed') });
  const head = h('button', { type: 'button', class: 'ghead', 'aria-expanded': String(isOpen), html: CHEV.replace('i chev', 'i') + `<span>${title}</span>` });
  head.onclick = () => {
    const now = g.classList.toggle('closed');
    g.classList.toggle('open', !now);
    head.setAttribute('aria-expanded', String(!now));
    ui.open[key] = !now; save();
    if (!now) requestAnimationFrame(refreshSegs);
  };
  g.append(head, h('div', { class: 'gbody' }, ...kids.flat().filter(Boolean)));
  return g;
}

const SYM_ICONS = {
  off: 'Off',
  x: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v18" stroke-dasharray="2 2.5"/><path d="M8 8l-3 4 3 4M16 8l3 4-3 4"/></svg>',
  y: '<svg class="i" viewBox="0 0 24 24"><path d="M3 12h18" stroke-dasharray="2 2.5"/><path d="M8 8l4-3 4 3M8 16l4 3 4-3"/></svg>',
  xy: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v18M3 12h18" stroke-dasharray="2 2.5"/><circle cx="7.5" cy="7.5" r="1.3"/><circle cx="16.5" cy="7.5" r="1.3"/><circle cx="7.5" cy="16.5" r="1.3"/><circle cx="16.5" cy="16.5" r="1.3"/></svg>',
  r6: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.2"/><path d="M12 4v4M12 16v4M5.1 8l3.4 2M15.5 14l3.4 2M5.1 16l3.4-2M15.5 10l3.4-2"/></svg>',
};
const KEYS_HINT = '<kbd>B</kbd> next clay or stone · <kbd>U</kbd> relief drawing · <kbd>A</kbd> letters · <kbd>P</kbd> stamp · <kbd>F</kbd> flatten · <kbd>R</kbd> roll · <kbd>E</kbd> erase · <kbd>L</kbd> select · <kbd>3</kbd> 3D · in both, <kbd>⇧</kbd> and a press to pick several layers · <kbd>[</kbd> <kbd>]</kbd> size · <kbd>Q</kbd> <kbd>E</kbd> turn a stamp · hold <kbd>⇧</kbd> for a clean line, arc or circle, or a straight side · hold <kbd>⌥</kbd> to swap Merge and Stack, or to cut a hole · <kbd>⏎</kbd> close a polygon · <kbd>⌫</kbd> take one back, or delete the selection · <kbd>⌘Z</kbd> undo · <kbd>⇧⌘Z</kbd> redo · hold <kbd>Space</kbd> to pan · <kbd>⌘</kbd>+scroll, <kbd>+</kbd> <kbd>−</kbd> to zoom · <kbd>0</kbd> fit · <kbd>1</kbd> 100% · <kbd>T</kbd> <kbd>⇧T</kbd> turn the board · <kbd>S</kbd> panel · <kbd>Esc</kbd> let go, then close';

/* Everything beside the board, from what the drawing and the tool are now. */
function renderPanel() {
  renderSettings();
  keepFocus(pbody, () => { renderLayersPane(); renderBoardPane(); });
  renderSessions();
  showTab(ui.tab);
}
function renderLayersPane() {
  const lp = pane('layers');
  lp.replaceChildren(h('div', { class: 'layers', id: 'layers' }),
    picksMany() && doc.layers.length > 1 ? hint(`${ui.tool === 'view' ? '3D' : 'Select'} works on the marked layers. ${isTouchUI ? 'Tap a ball to add one or let it go.' : '<kbd>⇧</kbd> and a press adds one or lets it go' + (ui.tool === 'view' ? ', on the board too.' : '.')}`) : '', lookEl,
    h('div', { class: 'btnrow', style: 'margin-top:6px' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => { mutate(() => { const nl = newLayer(ui.brush); doc.layers.push(nl); doc.active = nl.id; }); if (!brushTool()) ui.tool = ui.brush; afterChange(); } }, 'New layer'),
      h('button', { type: 'button', class: 'btn', title: 'A picture as a layer: part of the drawing, and of its exports', onclick: () => $('#file').click() }, 'Image')),
    hint('Press a name twice to rename it. ' + (isTouchUI ? 'Hold a row, then drag it up or down to move it. Swipe it to duplicate it.' : 'Drag a row up or down to move it, sideways to duplicate it.') + (refsOf().length ? ' Press a picture to move or resize it.' : '')),
    group('clear', 'Clear', [h('div', { class: 'btnrow' },
      h('button', { type: 'button', class: 'btn quiet', onclick: clearLayer }, 'Clear layer'),
      h('button', { type: 'button', class: 'btn quiet', onclick: clearAll }, 'Clear all'))], false));
  renderLayers();
}

// Board: the paper you draw on, what guides the hand on it, and the light over it
function renderBoardPane() {
  const cp = pane('board'); cp.replaceChildren();
  const bgs = h('div', { class: 'bgs' });
  for (const [name, val] of BGS) {
    bgs.append(h('button', { type: 'button', 'data-tip': name, 'aria-label': name, class: val === 'none' ? 'clr' : null, style: val === 'none' ? null : `background:${val}`,
      'aria-pressed': String(doc.bg === val), onclick: () => { mutate(() => { doc.bg = val; }); afterChange(); } }));
  }
  cp.append(...[
    sec('Paper'), bgs,
    doc.bg !== 'none' ? colorRow('Colour', () => doc.bg, v => { doc.bg = v; markBgs(); request(); }) : null,
    doc.bg !== 'none' || refsOf().some(r => r.pic) ? seg([['plain', 'Plain'], ['paper', 'Paper']], () => doc.light.paper,
      v => { mutate(() => { doc.light.paper = v; }); request(); }) : null].filter(Boolean));
  cp.append(group('mirror', 'Mirror and snap', [
    seg(Object.keys(SYM_ICONS).map(k => [k, SYM_ICONS[k], { off: 'No mirror', x: 'Left / right', y: 'Top / bottom', xy: 'Four quarters', r6: 'Six-way radial' }[k]]),
      () => ui.sym, v => { ui.sym = v; updateGuides(); save(); }),
    isTouchUI ? toggleRow('Hold to snap', () => ui.snap, v => ui.snap = v) : null,
    hint(`${isTouchUI ? 'Hold still at the end of a stroke' : 'Hold <kbd>⇧</kbd> as you finish a stroke'}: a rough line, arc or circle becomes a clean one. Keep ${isTouchUI ? 'holding' : 'the button down'} and move to adjust it.`)]));
  // the board's light: casts every layer's shadows and lights the paper (a layer's own light is with its material)
  const lset = k => v => { doc.light[k] = v; request(); };
  cp.append(group('light', 'Shadows', [
    toggleRow('Shadows', () => doc.light.shadows, v => { mutate(() => { doc.light.shadows = v; }); afterChange(); }),
    ...(!doc.light.shadows ? [] : [
    slider({ label: 'Direction', min: 0, max: 360, step: 1, suf: '°', get: () => doc.light.angle, set: lset('angle') }),
    slider({ label: 'Height', min: 8, max: 80, step: 1, suf: '°', get: () => doc.light.height, set: lset('height') }),
    slider({ label: 'Softness', min: 0, max: 1, step: .01, get: () => doc.light.soft, set: lset('soft') }),
    slider({ label: 'Fill', min: 0, max: 1, step: .01, get: () => doc.light.fill, set: lset('fill') }),
    h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn', onclick: matchLight }, 'Light brushes to match')),
    toggleRow('Shadows while drawing', () => ui.previewShadows, v => { ui.previewShadows = v; request(); }),
    hint('Off keeps drawing smooth on a slower device. Exports always include the shadows.')])]));
  cp.append(group('refs', 'References', [
    h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn', onclick: pickRef }, 'Add a reference')),
    hint('A picture to draw from, which only you see: it’s never in an export. It’s listed with the layers.')]));
  cp.append(group('keys', 'Keys', [hint(isTouchUI
    ? 'Two-finger tap to undo, three-finger tap to redo. Pinch to zoom. Once a Pencil touches the screen, fingers only navigate.'
    : KEYS_HINT)], false));
}
const thumbURL = new WeakMap();
const urlOf = b => { let u = thumbURL.get(b); if (!u) { u = URL.createObjectURL(b); thumbURL.set(b, u); } return u; };
function when(t) {
  const d = Date.now() - t;
  if (d < 6e4) return 'Just now';
  if (d < 36e5) return Math.round(d / 6e4) + ' min ago';
  const dt = new Date(t), hm = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (dt.toDateString() === new Date().toDateString()) return 'Today ' + hm;
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + hm;
}
// Files: every drawing as an image-first card; the open one's name is the title in the top bar
function renderSessions() {
  if (document.activeElement !== docName) docName.value = session ? session.name : 'Untitled';
  docName.disabled = !session;
  if (PHONE) { phone.wall(); return; }
  const sp = pane('files');
  if (!sp) return;
  sp.replaceChildren();
  if (isLab || !DB.ok || !session) { sp.append(hint('Drawings need browser storage, which is turned off here.')); return; }
  const grid = h('div', { class: 'sess' });
  for (const m of sessions) {
    grid.append(h('div', { class: 'scard', role: 'button', tabindex: '0', 'aria-current': String(m.id === session.id),
        onclick: () => openSession(m.id), onkeydown: e => { if (e.key === 'Enter') openSession(m.id); } },
      h('div', { class: 'sthumb' }, m.thumb ? h('img', { src: urlOf(m.thumb), alt: '' }) : null),
      h('div', { class: 'smeta' }, h('span', { class: 'nm' }, m.name), h('small', null, when(m.updated))),
      h('button', { type: 'button', class: 'sdel', 'data-tip': 'Delete', 'aria-label': `Delete ${m.name}`, html: ICON.del, onclick: e => { e.stopPropagation(); deleteSession(m.id); } })));
  }
  sp.append(h('div', { class: 'btnrow', style: 'padding-top:4px' }, h('button', { type: 'button', class: 'btn primary', onclick: newSession }, 'New drawing')),
    sec('Drawings'), grid,
    group('backup', 'Backup', [
      h('div', { class: 'btnrow' },
        h('button', { type: 'button', class: 'btn', onclick: saveSessionFile }, 'Save to Files'),
        h('button', { type: 'button', class: 'btn', onclick: () => $('#sessFile').click() }, 'Open file')),
      hint('Drawings save as you go and stay on this device. Saving to Files keeps a copy outside the app.')], false));
}
$('#sessFile').onchange = e => { if (e.target.files[0]) openSessionFile(e.target.files[0]); e.target.value = ''; };
/* Export: a popover off the top bar's primary button, growing from it. A picture of the drawing first (the
   usual reason to be here), then the model files. In 3D, the picture is of the view as it stands. */
const expBtn = $('#btnExport'), expMenu = $('#expMenu');
function renderExport() {
  const done = fn => () => { closeExport(); fn(); };
  const kids = ui.tool === 'view'
    ? [sec('Picture'), h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn primary', onclick: done(() => export3DPNG()) }, 'PNG of this view'))]
    : [sec('Picture'),
      seg([['1', '1×'], ['2', '2×'], ['3', '3×'], ['4', '4×']], () => ui.exp.scale, v => { ui.exp.scale = +v; save(); }),
      toggleRow('Transparent background', () => ui.exp.transparent, v => ui.exp.transparent = v),
      toggleRow('Crop to the drawing', () => ui.exp.crop, v => ui.exp.crop = v),
      h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn primary', onclick: done(exportPNG) }, 'Export PNG'))];
  kids.push(sec('Model'),
    h('div', { class: 'btnrow' },
      h('button', { type: 'button', class: 'btn', onclick: done(() => exportModel('stl')) }, 'STL'),
      h('button', { type: 'button', class: 'btn', onclick: done(() => exportModel('glb')) }, 'GLB')),
    hint('STL is a closed 120 mm tile for 3D printing. GLB keeps the colours and has no base, for Blender or any 3D viewer.'));
  expMenu.replaceChildren(...kids);
  requestAnimationFrame(() => $$('.segctl', expMenu).forEach(s => s._upd()));
}
function openExport() { renderExport(); expMenu.classList.add('on'); expBtn.setAttribute('aria-expanded', 'true'); }
function closeExport() { expMenu.classList.remove('on'); expBtn.setAttribute('aria-expanded', 'false'); }
expBtn.onclick = () => expMenu.classList.contains('on') ? closeExport() : openExport();
addEventListener('pointerdown', e => { if (expMenu.classList.contains('on') && !e.target.closest('.expwrap')) closeExport(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && expMenu.classList.contains('on')) { e.stopImmediatePropagation(); closeExport(); } }, true);
const imgAvg = new WeakMap();
// a picture's average colour (sRGB 0–1): what the page takes beyond a photo, and its tone for the glass
function avgOfImage(cv) {
  if (imgAvg.has(cv)) return imgAvg.get(cv);
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const x = c.getContext('2d'); x.drawImage(cv, 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data, sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k] / 255 / 64;
  imgAvg.set(cv, sum); return sum;
}
// what lies behind the panel and the drawing's name: the paper, or an image layer that fills the drawing's home
function behindRgb() {
  const r = [...groundPics()].reverse().find(r => r.opacity > .5 && boxIn(homeBox(), [r.x, r.y, r.x + r.w, r.y + r.h], 2));
  return r ? avgOfImage(r.img) : pageRgb();
}
// the colour of open paper, which the page and the 3D ground take; null when clear
const pageRgb = () => doc.bg === 'none' ? null : hexRgb(doc.bg);
let pageKey = '';
function paintPage() {
  const c = pageRgb(), on = behindRgb(), key = [c || 'clear', on].join();
  if (key === pageKey) return;
  pageKey = key;
  document.body.classList.toggle('clear', !c);
  document.body.classList.toggle('ondark', !!on && .2126 * on[0] + .7152 * on[1] + .0722 * on[2] < .5);    // everything on the board turns light on dark: the words on the paper itself, and the glass
  document.body.style.background = c ? `rgb(${c.map(v => Math.round(v * 255)).join(',')})` : '';
}
function markBgs() { $$('.bgs button').forEach((b, i) => b.setAttribute('aria-pressed', String(BGS[i][1] === doc.bg))); paintPage(); }

function renderLayers() {
  const box = $('#layers'), many = picksMany();
  if (!box) return;
  box.classList.toggle('many', many);
  allBtn.hidden = !many || doc.layers.length < 2; allBtn.setAttribute('aria-pressed', String(allPicked()));
  box.replaceChildren();
  if (setKey !== null && setKey !== settingsKey()) renderSettings(false);      // a first stroke just made the layer the settings are for
  if (!doc.layers.length && !refsOf().length) { box.append(hint('No layers yet. Your first stroke makes one.')); return; }
  const items = stackItems(), btn = (icon, title, fn) => h('button', { type: 'button', 'data-tip': title, 'aria-label': title, html: icon, onclick: e => { e.stopPropagation(); fn(); } });
  for (let i = items.length - 1; i >= 0; i--) {
    const L = items[i];
    if (L.kind === 'ref') { box.append(...refRow(L, btn)); continue; }
    const row = h('div', { class: 'lrow' + (L.visible ? '' : ' hid') + (isPicked(L) ? '' : ' out'), 'aria-current': String(isPicked(L)), role: 'button', tabindex: '0',
      'data-id': L.id, oncontextmenu: e => { if (many && e.ctrlKey) { e.preventDefault(); ctrlPick = performance.now(); togglePick(L); } },      // (on a Mac, Control and a press is this; the click some browsers send after it is let go by)
      onclick: e => {
        if (performance.now() - (e.currentTarget._swiped || 0) < 400) return;      // the click that ends a swipe
        if (e.ctrlKey && performance.now() - ctrlPick < 400) return;
        if (many && (addKey(e) || e.target.closest('.ball'))) { lastTap = { id: null, t: 0 }; togglePick(L); return; }
        // a second tap on the name renames; our own timing, since iPad Safari doesn't reliably fire dblclick
        const now = performance.now(), again = lastTap.id === L.id && now - lastTap.t < 450 && e.target.closest('.nm');
        lastTap = again ? { id: null, t: 0 } : { id: L.id, t: now };
        if (again) renameLayer(L.id); else selectLayer(L.id);
      } },
      h('span', { class: 'ball', style: `background:${ballCss(L)}`, 'data-tip': many && doc.layers.length > 1 ? isPicked(L) ? 'Let it go' : 'Add it' : null }),
      h('span', { class: 'nm' }, L.name),
      h('small', null, L.strokes.length ? String(L.strokes.length) : 'empty'),
      h('span', { class: 'acts' },
        btn(ICON.dup, 'Duplicate (or swipe the row)', () => duplicateLayer(L.id)),
        btn(L.visible ? ICON.eye : ICON.eyeOff, L.visible ? 'Hide' : 'Show', () => { mutate(() => { L.visible = !L.visible; }); renderLayers(); request(); }),
        btn(ICON.del, 'Delete layer', () => deleteLayer(L.id))));
    dragRow(row, L.id); swipeRow(row, L.id);
    box.append(row);
  }
}
// an image's or a reference's row: its picture for a ball, and while it's picked (its frame on the board) its opacity under it
function refRow(r, btn) {
  const on = ui.ref === r.id;
  const row = h('div', { class: 'lrow ref' + (r.visible ? '' : ' hid'), 'aria-current': String(on), role: 'button', tabindex: '0', 'data-id': r.id,
      title: on ? 'Drag it on the board to move it, a corner to resize it' : 'Move or resize it on the board',
      onclick: () => selectRef(on ? null : r.id) },
    h('img', { class: 'thumb', src: refThumb(r.img), alt: '' }),
    h('span', { class: 'nm' }, r.name),
    h('small', null, Math.round(r.opacity * 100) + '%'),
    h('span', { class: 'acts' },
      btn(r.visible ? ICON.eye : ICON.eyeOff, r.visible ? 'Hide' : 'Show', () => { mutate(() => { r.visible = !r.visible; }); renderLayers(); request(); }),
      btn(ICON.del, r.pic ? 'Delete image' : 'Delete reference', () => deleteRef(r.id))));
  dragRow(row, r.id);
  if (!on) return [row];
  const op = slider({ label: 'Opacity', min: 0, max: 1, step: .01, get: () => r.opacity,
    set: v => { r.opacity = v; $('small', row).textContent = Math.round(v * 100) + '%'; request(); } });
  op.classList.add('refop');
  return [row, op];
}
// a sideways swipe past 56px duplicates; anything more vertical stays a scroll, anything shorter springs back
/* Rows slide to where fn leaves them instead of jumping there. */
function glideRows(fn) {
  const tops = () => new Map([...document.querySelectorAll('#layers > .lrow')].map(r => [r.dataset.id, r]));
  const was = new Map([...tops()].map(([id, r]) => [id, r.getBoundingClientRect().top]));
  fn();
  if (reduceMotion) return;
  for (const [id, r] of tops()) {
    const d = was.has(id) ? was.get(id) - r.getBoundingClientRect().top : 0, op = r.nextElementSibling;
    if (Math.abs(d) < 1) continue;
    for (const el of op && op.classList.contains('refop') ? [r, op] : [r]) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
}
/* Drag a row up or down to move it in the stack: a mouse lifts it as it moves, a finger or Pencil by holding first, so the
   list still scrolls. The others make room, the board follows as each one is passed, and letting go is one undo step. */
function dragRow(row, id) {
  let g = null;
  // from the keyboard, ⌥↑ and ⌥↓ move the row in focus
  row.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!d || !e.altKey || e.target !== row) return;
    e.preventDefault(); e.stopPropagation(); moveItem(id, d);
    const again = document.querySelector(`#layers > .lrow[data-id="${id}"]`); if (again) again.focus();
  });
  const lift = () => {
    const box = row.parentElement, rows = [...box.querySelectorAll(':scope > .lrow')];
    if (rows.length < 2 || !row.isConnected || row.classList.contains('swiping')) { g = null; return; }
    endGlide();
    // each row with what hangs under it (a picture's opacity), top to bottom
    g.parts = rows.map(r => { const op = r.nextElementSibling, els = op && op.classList.contains('refop') ? [r, op] : [r], last = els.at(-1);
      return { els, id: r.dataset.id, top: r.offsetTop, h: last.offsetTop + last.offsetHeight - r.offsetTop }; });
    g.from = g.to = rows.indexOf(row); g.me = g.parts[g.from]; g.on = true; g.snap = snapshot(); g.items = stackItems();
    g.scroll = row.closest('.pbody'); g.y0 = g.y + g.scroll.scrollTop;
    for (const el of g.me.els) el.classList.add('lift');
    try { row.setPointerCapture(g.id); } catch (_) {}
    g.raf = requestAnimationFrame(crawl);
  };
  // near an end of a long list, it scrolls by itself
  const crawl = now => {
    if (!g || !g.on) return;
    if (!row.isConnected) return;
    const R = g.scroll.getBoundingClientRect(), v = Math.min(0, g.y - R.top - 32) + Math.max(0, g.y - R.bottom + 32);
    const dt = Math.min(50, now - (g.t || now)); g.t = now;
    if (v) { g.scroll.scrollTop += Math.max(-1, Math.min(1, v / 32)) * dt * .6; place(); }
    g.raf = requestAnimationFrame(crawl);
  };
  const place = () => {
    const { parts, me, from } = g, first = parts[0], last = parts.at(-1), gap = parts[1].top - first.top - first.h;
    const d = Math.max(first.top - me.top, Math.min(last.top + last.h - me.top - me.h, g.y + g.scroll.scrollTop - g.y0));
    for (const el of me.els) el.style.transform = `translateY(${d}px)`;
    // past the middle of a neighbour, it takes that place
    let to = from;
    while (to < parts.length - 1 && me.top + d + me.h > parts[to + 1].top + parts[to + 1].h / 2) to++;
    if (to === from) while (to > 0 && me.top + d < parts[to - 1].top + parts[to - 1].h / 2) to--;
    if (to === g.to) return;
    g.to = to;
    parts.forEach((p, i) => { if (p === me) return;
      const by = i > from && i <= to ? -(me.h + gap) : i < from && i >= to ? me.h + gap : 0;
      for (const el of p.els) el.style.transform = by ? `translateY(${by}px)` : ''; });
    restack(to);
  };
  const restack = to => {
    const n = g.items.length, items = g.items.slice(), [it] = items.splice(n - 1 - g.from, 1);      // (the list reads top down, the stack bottom up)
    items.splice(n - 1 - to, 0, it); setStack(items); request();
  };
  row.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary || e.target.closest('input')) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, hold: 0 };
    if (e.pointerType !== 'mouse') g.hold = setTimeout(() => { if (g && !g.on) lift(); }, 280);
    // on the window: a quick flick is off the row before its first move
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  const off = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
  const move = e => {
    if (!g) { off(); return; }
    if (e.pointerId !== g.id) return;
    if (!g.on) {
      if (!e.buttons) { clearTimeout(g.hold); g = null; return; }      // let go off the row
      const dx = Math.abs(e.clientX - g.x), dy = Math.abs(e.clientY - g.y);
      if (g.hold) { if (Math.max(dx, dy) > 8) { clearTimeout(g.hold); g = null; } return; }
      if (dx >= 10 && dx > dy) { g = null; return; }      // a swipe
      if (dy < 6 || dy <= dx) return;
      lift(); if (!g) return;
    }
    g.y = e.clientY; if (row.isConnected) place();
  };
  const end = e => {
    if (!g) { off(); return; }
    if (e.pointerId !== g.id) return;
    off();
    const t = g; clearTimeout(t.hold);
    if (!t.on) { g = null; return; }
    cancelAnimationFrame(t.raf); row._swiped = performance.now();
    if (e.type !== 'pointerup' && t.to !== t.from) restack(t.to = t.from);
    g = null;
    glideRows(() => { if (t.to !== t.from) commit(t.snap); renderLayers(); });
    request();
  };
  row.addEventListener('touchmove', e => { if (g && g.on && e.cancelable) e.preventDefault(); }, { passive: false });
  row.addEventListener('contextmenu', e => { if (g && g.hold) e.preventDefault(); });
  row.addEventListener('click', e => { if (performance.now() - (row._swiped || 0) < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
}
function swipeRow(row, id) {
  let s = null;
  row.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('input')) return;
    s = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, dx: 0 };
  });
  row.addEventListener('pointermove', e => {
    if (!s || e.pointerId !== s.id) return;
    if (row.classList.contains('lift')) { s = null; return; }
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      s.on = true; row.classList.add('swiping');
      try { row.setPointerCapture(e.pointerId); } catch (_) {}
    }
    s.dx = dx;
    const d = Math.sign(dx) * Math.min(Math.abs(dx), 56 + Math.max(0, Math.abs(dx) - 56) * .25);   // gives way past the mark
    row.style.transform = `translateX(${d}px)`;
    row.classList.toggle('sw-r', dx > 0); row.classList.toggle('sw-l', dx < 0);
    row.classList.toggle('armed', Math.abs(dx) >= 56);
  });
  const end = e => {
    if (!s || e.pointerId !== s.id) return;
    const t = s; s = null;
    if (!t.on) return;
    row._swiped = performance.now();
    row.classList.remove('swiping', 'sw-r', 'sw-l', 'armed'); row.style.transform = '';
    if (Math.abs(t.dx) >= 56 && e.type === 'pointerup') duplicateLayer(id);
  };
  row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
}
/* The copy sits right above its layer and comes up selected with the lasso, so the next drag moves it
   (and only it) off its twin. */
function duplicateLayer(id) {
  const L = layerById(id);
  if (!L) return;
  let nl;
  mutate(() => {
    nl = { ...L, id: uid(), name: L.name + ' copy', params: { ...L.params }, strokes: L.strokes.slice(), ops: (L.ops || []).map(o => ({ ...o })) };
    doc.layers.splice(doc.layers.indexOf(L) + 1, 0, nl); doc.active = nl.id;
  });
  dirty.add(nl.id);
  setTool('lasso');
  if (nl.visible && nl.strokes.length) selectAll([nl]);
  toast(nl.strokes.length ? `${nl.name} · drag to move it` : nl.name, { label: 'Undo', fn: undo });
}
let lastTap = { id: null, t: 0 };
function renameLayer(id) {
  const L = layerById(id), row = $(`.lrow[data-id="${id}"]`);
  if (!L || !row) return;
  const inp = h('input', { type: 'text', class: 'lname', spellcheck: 'false', 'aria-label': 'Layer name' });
  inp.value = L.name;
  let done = false;
  const finish = keep => {
    if (done) return; done = true;
    const v = inp.value.trim();
    if (keep && v && v !== L.name) mutate(() => { L.name = v; });
    renderLayers();
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
  inp.addEventListener('click', e => e.stopPropagation());
  $('.nm', row).replaceWith(inp);
  inp.focus(); inp.select();
}
/* Which layers Select and 3D work on. One always stays, since it's the layer you're on. */
function setPicked(Ls, on) {
  if (ui.ref) { ui.ref = null; drawRefFrame(); }
  if (ui.tool === 'lasso') { ui.selAll = Ls.length === doc.layers.length && Ls.length > 1; dropSel(); }
  also.clear(); for (const L of Ls) also.add(L.id);
  doc.active = on.id; ui.brush = on.brush;
  afterChange();
}
let ctrlPick = 0;
const pickOnly = L => setPicked([L], L);
function togglePick(L) {
  const now = pickedLayers(), had = now.includes(L), next = had ? now.filter(l => l !== L) : [...now, L];
  if (next.length) setPicked(next, !had ? L : next.find(l => l.id === doc.active) || next[next.length - 1]);
}
// All, and pressed again back to the one you're on
function pickAll() {
  const L = activeLayer() || doc.layers[doc.layers.length - 1];
  allPicked() ? pickOnly(L) : setPicked(doc.layers, L);
}
const allBtn = h('button', { type: 'button', class: 'cbtn all', hidden: true, 'data-tip': 'Every layer', onclick: pickAll }, 'All');
$('.phead .tabs').after(allBtn);
function selectLayer(id) {
  if (picksMany()) { pickOnly(layerById(id)); return; }
  if (ui.ref) { ui.ref = null; drawRefFrame(); }
  doc.active = id;
  const L = activeLayer();
  ui.brush = L.brush;
  if (brushTool() || ui.tool === 'shape') ui.tool = toolOf(L);
  afterChange();
}
function moveLayer(i, d) {
  mutate(() => { const ls = doc.layers; [ls[i], ls[i + d]] = [ls[i + d], ls[i]]; });
  renderLayers(); request();
}
function deleteLayer(id) {
  const L = layerById(id);
  mutate(() => {
    doc.layers = doc.layers.filter(l => l.id !== id);
    if (doc.active === id) doc.active = doc.layers.length ? doc.layers[doc.layers.length - 1].id : null;
  });
  gcTargets(); afterChange();
  toast(`${L.name} deleted`, { label: 'Undo', fn: undo });
}
function clearLayer() {
  const L = activeLayer();
  if (!L || !L.strokes.length) return;
  mutate(() => { L.strokes = []; delete L.text; });
  dirty.add(L.id); afterChange();
  toast(`${L.name} cleared`, { label: 'Undo', fn: undo });
}
function clearAll() {
  if (!doc.layers.some(L => L.strokes.length)) return;
  mutate(() => { const nl = newLayer(ui.brush); nl.name = NAMES[ui.brush]; doc.layers = [nl]; doc.active = nl.id; });
  gcTargets(); afterChange();
  toast('Canvas cleared', { label: 'Undo', fn: undo });
}
function updateGuides() {
  const g = $('#guides');
  g.setAttribute('viewBox', `0 0 ${doc.w} ${doc.h}`);
  $('#selg').setAttribute('viewBox', `0 0 ${doc.w} ${doc.h}`);
  drawRefFrame();
  paintPage();
  const cx = doc.w / 2, cy = doc.h / 2, R = Math.hypot(doc.w, doc.h);
  const lines = [];
  if (ui.sym === 'x' || ui.sym === 'xy') lines.push([cx, cy - 4 * R, cx, cy + 4 * R]);
  if (ui.sym === 'y' || ui.sym === 'xy') lines.push([cx - 4 * R, cy, cx + 4 * R, cy]);
  if (ui.sym === 'r6') for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + Math.PI / 6; lines.push([cx - Math.cos(a) * R * 4, cy - Math.sin(a) * R * 4, cx + Math.cos(a) * R * 4, cy + Math.sin(a) * R * 4]); }
  g.innerHTML = lines.map(l => `<line x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}"/>`).join('');
}

