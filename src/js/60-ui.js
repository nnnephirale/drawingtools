/* ════════════════════════════════════════════════════════════════════
   UI
   ════════════════════════════════════════════════════════════════════ */
/* v2 layout. The dock (bottom centre) holds the tools in the order you reach for them; the context bar right
   above it carries what the chosen tool needs next; the inspector (right) holds everything you tune less often,
   grouped into Brush, Layers, Board and Files, with rarely-touched groups folded. Export lives in its own
   popover off the top bar's one primary button. */
const panel = $('#panel'), pbody = $('#pbody'), ctxEl = $('#ctx');
const pane = n => $(`[data-pane="${n}"]`, pbody);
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
function togglePanel(force) {
  const open = force ?? panel.hasAttribute('hidden-state');
  panel.toggleAttribute('hidden-state', !open);
  $('#btnPanel').setAttribute('aria-pressed', String(open));
  if (open) requestAnimationFrame(refreshSegs);
  save();
}
// open the inspector at a tab (from the dock's context bar, the Files button); pressing it again on that tab closes it
function openTab(name, toggle) {
  if (toggle && !panel.hasAttribute('hidden-state') && ui.tab === name) { togglePanel(false); return; }
  showTab(name); togglePanel(true);
}
$('#btnPanel').onclick = () => togglePanel();
$('#btnFiles').onclick = () => openTab('files', true);
$('#closePanel').onclick = () => togglePanel(false);
$$('.tab').forEach(t => t.onclick = () => showTab(t.dataset.tab));
function showTab(name) {
  if (!pane(name)) name = 'brush';
  const changed = ui.tab !== name;
  ui.tab = name;
  $$('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  $$('.pane', pbody).forEach(p => p.classList.toggle('on', p.dataset.pane === name));
  if (changed) pbody.scrollTop = 0;
  requestAnimationFrame(refreshSegs);
  save();
}
const docName = $('#docName');
docName.addEventListener('change', () => { if (typeof renameSession === 'function') renameSession(docName.value.trim()); });
docName.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape' && session) docName.value = session.name; docName.blur(); } });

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
function updateBalls() {
  for (const b of TOOLS) {
    const el = $('#ball' + NAMES[b]);
    if (!el) continue;
    const L = [...doc.layers].reverse().find(l => l.brush === b && l.id === doc.active) || [...doc.layers].reverse().find(l => l.brush === b);
    el.style.background = ballCss(L || { brush: b, params: lastParams[b] });
  }
  const mb = $('.mhead .ball');
  if (mb) mb.style.background = ballCss(activeLayer() || { brush: ui.brush, params: lastParams[ui.brush] });
}
function updatePill() {
  const tools = $('#tools');
  let cur = null;
  $$('button', tools).forEach(b => { const on = b.dataset.tool === ui.tool; b.setAttribute('aria-pressed', String(on)); if (on) cur = b; });
  const th = $('.thumb', tools);
  th.style.opacity = cur ? '' : '0';
  if (cur && cur.offsetWidth) placeThumb(th, cur);
  board.classList.toggle('lasso', ui.tool === 'lasso'); board.classList.toggle('poly', !!ui.selPoly);
  updateBalls();
  if (ui.tool === 'lasso' && ctxEl._key !== ctxKey()) renderCtx(false);
}
// glide the selection thumb; the very first placement lands without motion
function placeThumb(th, target) {
  const first = !th._placed;
  if (first) th.style.transition = 'none';
  th.style.width = target.offsetWidth + 'px';
  th.style.transform = `translateX(${target.offsetLeft - (th.offsetParent === target.offsetParent ? 0 : 0)}px)`;
  if (first) { th.offsetWidth; th.style.transition = ''; th._placed = true; }
}
$$('#tools button').forEach(b => b.onclick = () => b.dataset.tool === 'view' ? toggle3D() : setTool(b.dataset.tool));
$('#undo').onclick = undo;
$('#redo').onclick = redo;

// 3D again leaves it, for the material you were on
const toggle3D = () => setTool(ui.tool === 'view' ? (activeLayer() || ui).brush : 'view');
function setTool(t) {
  if (ui.ref) { ui.ref = null; refCancel(); drawRefFrame(); }
  if (t !== 'lasso') dropSel();
  if (ui.tool === 'stamp' && t !== 'stamp') stampOff();
  if (ui.tool === 'letters' && t !== 'letters') lettersOff();
  if (t === 'letters') { exit3D(); ui.tool = t; lettersOn(); return; }
  if (t === 'view') { ui.tool = 'view'; enter3D(); afterChange(); return; }
  exit3D();
  if (t === 'stamp') { ui.tool = t; stampOn(); fillStrip(); afterChange(); loadBook().then(() => { if (ui.tool === 'stamp' && !stm.item) stampOn(); }); return; }
  if (t === 'lasso' || t === 'erase' || MODS[t]) { ui.tool = t; afterChange(); return; }
  // the dock's materials are what the layer you're on is made of: picking one turns it (a new layer is the
  // Layers tab's New layer)
  let L = activeLayer();
  // (not a layer of stamps: they keep their look, and what you draw next gets its own layer)
  if (L && onlyStamps(L)) { doc.active = null; L = null; }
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
    const shape = Object.fromEntries([...GEOM, 'light', 'lh', 'lf'].filter(k => k in L.params).map(k => [k, L.params[k]]));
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
  renderPanel(); updatePill(); updateGuides(); updateEmpty(); drawNodes(); request(); save();
}
function updateEmpty() { $('#empty').classList.toggle('off', doc.layers.some(L => L.strokes.length)); }

const sec = t => h('div', { class: 'sec' }, t);
const hint = html => h('div', { class: 'hint', html });
const fmtNum = (v, step, suf = '') => (step >= 1 ? Math.round(v) : v.toFixed(2)) + suf;
const CHEV = '<svg class="i chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';

function slider(o) {
  const beginEdit = o.hist === false ? () => {} : beginEditDoc, endEdit = o.hist === false ? () => {} : endEditDoc;   // view settings aren't undo steps
  const inp = h('input', { type: 'range', min: o.min, max: o.max, step: o.step, 'aria-label': o.label });
  const b = h('b');
  const row = h('div', { class: 'ctrl' + (o.cls ? ' ' + o.cls : ''), title: o.title || null }, h('span', null, o.label), b, inp);
  const upd = () => {
    const v = o.get();
    inp.value = v; b.textContent = o.fmt ? o.fmt(v) : fmtNum(v, o.step, o.suf);
    row.style.setProperty('--fill', clamp((v - o.min) / (o.max - o.min), 0, 1) * 100 + '%');
  };
  const setX = cx => {
    const r = row.getBoundingClientRect();
    let v = o.min + clamp((cx - r.left) / r.width, 0, 1) * (o.max - o.min);
    v = +(Math.round(v / o.step) * o.step).toFixed(4);
    if (v !== o.get()) { o.set(v); upd(); }
  };
  let drag = null;
  row.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: e.pointerType !== 'touch' };
    if (drag.on) { beginEdit(); row.setPointerCapture(e.pointerId); row.classList.add('on'); setX(e.clientX); }
  });
  row.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.on) {
      const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
      if (dy > 8 && dy > dx) { drag = null; return; }
      if (dx < 6) return;
      drag.on = true; beginEdit(); row.setPointerCapture(e.pointerId); row.classList.add('on');
    }
    setX(e.clientX);
  });
  row.addEventListener('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.on) { beginEdit(); setX(e.clientX); }
    drag = null; row.classList.remove('on'); endEdit();
  });
  row.addEventListener('pointercancel', () => { drag = null; row.classList.remove('on'); endEdit(); });
  inp.addEventListener('input', () => { beginEdit(); o.set(+inp.value); upd(); });
  inp.addEventListener('change', endEdit);
  row._upd = upd; upd();
  return row;
}
function seg(options, get, set) {
  const el = h('div', { class: 'seg' }, h('i', { class: 'thumb' }));
  for (const [v, label, title] of options) {
    el.append(h('button', { type: 'button', 'data-v': v, title: title || null, html: label, onclick: () => { set(v); upd(); } }));
  }
  const upd = () => {
    const cur = String(get());
    let s = null;
    $$('button', el).forEach(b => { const on = b.dataset.v === cur; b.setAttribute('aria-pressed', String(on)); if (on) s = b; });
    const th = $('.thumb', el);
    th.style.opacity = s ? '' : '0';
    if (s && s.offsetWidth) placeThumb(th, s);
  };
  el._upd = upd; el.classList.add('segctl');
  return el;
}
function refreshSegs() {
  $$('.segctl').forEach(s => s._upd());
  const tab = $(`.tab[data-tab="${ui.tab}"]`);
  if (tab && tab.offsetWidth) placeThumb($('.tabs .thumb'), tab);
  updatePill();
}
function refreshControls() { $$('.ctrl, .row.color').forEach(c => c._upd && c._upd()); refreshSegs(); }
function colorRow(label, get, set) {
  const ci = h('input', { type: 'color', 'aria-label': label });
  const sw = h('label', { class: 'swatch' }, ci);
  const hx = h('input', { type: 'text', class: 'hex', spellcheck: 'false', maxlength: '7', 'aria-label': label + ' hex' });
  const row = h('div', { class: 'row color' }, h('span', { class: 'lab' }, label), sw, hx);
  const upd = () => { const v = get(); ci.value = v.toLowerCase(); hx.value = v.toUpperCase(); sw.style.background = v; };
  ci.addEventListener('input', () => { beginEdit(); set(ci.value.toUpperCase()); upd(); });
  ci.addEventListener('change', endEdit);
  ci.addEventListener('blur', endEdit);       // a picker dismissed without 'change' must not leave the edit open
  // a full hex applies as it's typed, not only once the field lets go of focus
  hx.addEventListener('input', () => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hx.value.trim());
    if (m) { beginEdit(); set('#' + m[1].toUpperCase()); endEdit(); ci.value = '#' + m[1].toLowerCase(); sw.style.background = '#' + m[1]; }
  });
  hx.addEventListener('change', upd);
  hx.addEventListener('keydown', e => { if (e.key === 'Enter') hx.blur(); });
  row._upd = upd; upd();
  return row;
}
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
const KEYS_HINT = '<kbd>B</kbd> next clay or stone · <kbd>F</kbd> flatten · <kbd>R</kbd> roll · <kbd>E</kbd> erase · <kbd>L</kbd> select · <kbd>A</kbd> letters · <kbd>P</kbd> stamp · <kbd>3</kbd> 3D · <kbd>[</kbd> <kbd>]</kbd> size · hold <kbd>⇧</kbd> for a clean line, arc or circle · <kbd>⌘Z</kbd> undo · <kbd>⇧⌘Z</kbd> redo · hold <kbd>Space</kbd> to pan · <kbd>⌘</kbd>+scroll to zoom · <kbd>T</kbd> turn the board · <kbd>S</kbd> inspector';

// a brush's presets as balls of the material, the one in use ringed; a picked one sets the active layer
function presetBalls(brush, L) {
  const box = h('div', { class: 'pballs' });
  for (const pr of PRESETS[brush]) {
    box.append(h('button', { type: 'button', class: 'pb', title: pr.name, 'data-name': pr.name, onclick: () => applyPreset(brush, pr) },
      h('span', { class: 'ball', style: `background:${presetBall(brush, pr)}` })));
  }
  return box;
}
function applyPreset(brush, pr) {
  const L = activeLayer(), { name, ...vals } = pr;
  if (ui.ref) selectRef(null);                                      // you picked something to draw with: the picture's frame lets go
  Object.assign(lastParams[brush], vals, { preset: name });         // with no layer yet, what the first stroke's will be made of
  if (L) mutate(() => Object.assign(L.params, vals, { preset: name })); else save();
  request(); renderPanel(); updateBalls();
}

/* The context bar: what the chosen tool needs next, right above the dock. Rebuilt on every panel render; it
   only animates (a short fade and width glide) when the tool itself changed by pointer, never on a key press. */
const ctxKey = () => [ui.tool, ui.brush, doc.active, !!sel.poly, sel.to ? sel.to.L.id + sel.to.i : '', corners ? Math.min(3, corners.pts.length / 2) : 0].join('|');
function layerChip(prefix) {
  const L = activeLayer();
  if (!L) return null;
  return h('button', { type: 'button', class: 'cbtn', title: 'The layer this acts on · open Layers', onclick: () => openTab('layers') },
    h('span', { class: 'ball', style: `background:${ballCss(L)}` }), h('span', { class: 'nm' }, (prefix ? prefix + ' ' : '') + L.name), h('span', { html: CHEV }));
}
function renderCtx(anim) {
  const L = activeLayer(), t = ui.tool, items = [];
  if (t === 'view') {
    const hands = seg(HANDS, () => three.hand, v => { three.hand = v; renderCtx(false); request(); });
    if (three.hand !== 'turn') items.push(hands,
      ...(L && three.hand === 'move' ? [['X', 'x', SLIDE_MAX, 1, 'Left or right'], ['Y', 'y', SLIDE_MAX, -1, 'Down or up'], ['Z', 'z', PLACE_MAX, 1, 'Behind the drawing or in front of it']].map(([label, k, max, s, title]) =>
        slider({ label, cls: 'axis', min: -max, max, step: 5, title, get: () => Math.round(((L.place && L.place[k]) || 0) * s) + 0, set: v => { setPlace(L, { ...(L.place || newPlace(L)), [k]: v * s }); request(); } })) : []),
      three.hand === 'tilt' ? (doc.layers.some(isTilted) ? h('button', { type: 'button', class: 'cbtn', title: 'Levels every piece. Leaving 3D does it too', onclick: levelAll }, 'Level') : h('span', { class: 'chint' }, 'Drag a piece to tilt it'))
      : L && L.place ? h('button', { type: 'button', class: 'cbtn', title: 'Puts this layer back where it was drawn', onclick: () => layFlat(L) }, 'Put back') : null,
      h('span', { class: 'csep' }), layerChip());
    else items.push(hands, h('span', { class: 'csep' }),
      reduceMotion ? null : seg([['steady', 'Steady', 'The same speed all the way round'], ['ease', 'Ease', 'Slow while it faces you, quick past the sides']], () => ui.spinEase ? 'ease' : 'steady', v => { ui.spinEase = v === 'ease'; request(); save(); }),
      slider({ label: 'Depth', min: .3, max: 1.2, step: .05, suf: '×', hist: false, get: () => ui.depth, set: v => { ui.depth = v; request(); save(); } }),
      h('span', { class: 'csep' }),
      h('button', { type: 'button', class: 'cbtn', title: 'For 3D printing, 120 mm on its longer side: a closed tile, or the pieces themselves once some have been moved', onclick: () => exportModel('stl') }, 'STL'),
      h('button', { type: 'button', class: 'cbtn', title: 'Keeps the colours, for Blender or any 3D viewer', onclick: () => exportModel('glb') }, 'GLB'));
  } else if (t === 'lasso') {
    const s = seg([['all', 'All layers'], ['layer', 'This layer']], () => ui.selAll ? 'all' : 'layer', v => { ui.selAll = v === 'all'; dropSel(); save(); });
    items.push(seg([['lasso', 'Lasso', 'Draw round it'], ['poly', 'Polygon', 'Click corner to corner round it']], () => ui.selPoly ? 'poly' : 'lasso', v => { ui.selPoly = v === 'poly'; dropSel(); renderCtx(false); save(); }), s);
    if (sel.poly && sel.to) {
      const show = on => () => board.classList.toggle('goal', on);
      items.push(h('button', { type: 'button', class: 'cbtn act', title: 'Makes it part of that letter: it moves, grows and is kept with it', onclick: addToLetter, onpointerenter: show(true), onpointerleave: show(false), onfocus: show(true), onblur: show(false) }, `Add to ${sel.to.ch}`));
    }
    if (sel.poly) items.push(h('button', { type: 'button', class: 'cbtn act', title: 'Keeps the selection as a stamp, to press down again anywhere, in any drawing', onclick: takeStamp }, 'Stamp'), useAsField(), h('button', { type: 'button', class: 'cbtn act', title: 'Delete the selection (⌫)', onclick: () => deleteSel(),
      html: '<svg class="i" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>Delete' }));
    else if (corners && corners.pts.length >= 6) items.push(h('button', { type: 'button', class: 'cbtn act', title: 'Closes the shape (Enter, or click the first corner)', onclick: closeCorners }, 'Close'));
    else if (ui.selPoly) items.push(h('span', { class: 'chint' }, isTouchUI ? 'Tap corner to corner' : 'Click corner to corner'));
    else items.push(h('span', { class: 'chint' }, isTouchUI ? 'Circle to select · tap for everything' : 'Circle to select · click for everything'));
  } else if (t === 'stamp') {
    items.push(...stampCtx());
  } else if (t === 'letters') {
    items.push(...lettersCtx());
  } else if (t === 'erase') {
    items.push(slider({ label: 'Size', min: 4, max: 240, step: 1, hist: false, get: () => ui.eraser, set: v => { ui.eraser = v; save(); } }),
      h('span', { class: 'csep' }), layerChip('Cuts'));
  } else if (MODS[t]) {
    const m = ui.mods[t];
    items.push(
      slider({ label: 'Size', min: 8, max: 240, step: 1, hist: false, get: () => m.size, set: v => { m.size = v; save(); } }),
      slider({ label: 'Strength', min: 10, max: 100, step: 5, suf: '%', hist: false, title: 'How much one pass does. Go over it again, or hold still, to press further.',
        get: () => Math.round(m.k * 100), set: v => { m.k = v / 100; save(); } }),
      h('span', { class: 'csep' }), layerChip(t === 'flatten' ? 'Presses' : 'Rolls'));
  } else {
    const brush = L ? L.brush : ui.brush, P = L ? L.params : lastParams[brush];
    const ci = h('input', { type: 'color', 'aria-label': 'Colour' });
    const sw = h('label', { class: 'swatch', title: 'Any colour' }, ci);
    const colKey = brush === 'metal' ? 'c1' : 'color';
    sw.style.background = P[colKey]; ci.value = String(P[colKey]).toLowerCase();
    ci.addEventListener('input', () => { const v = ci.value.toUpperCase(); if (L) { beginEdit(); setParam(L, colKey, v); } else { lastParams[brush][colKey] = v; save(); } sw.style.background = ci.value; updateBalls(); refreshControls(); });
    ci.addEventListener('change', endEdit); ci.addEventListener('blur', endEdit);
    const how = seg([['merge', 'Merge', 'Fuses into what it touches'], ['stack', 'Stack', 'Lies on top as its own piece']], () => ui.stack ? 'stack' : 'merge',
      v => { ui.stack = v === 'stack'; save(); });
    how.title = 'Hold ⌥ while drawing to switch for one stroke';
    items.push(presetBalls(brush, L), sw, h('span', { class: 'csep' }), how, h('span', { class: 'csep' }),
      slider({ label: 'Size', min: 2, max: 140, step: 1, get: () => (activeLayer() ? activeLayer().params : lastParams[brush]).size,
        set: v => { const A = activeLayer(); if (A) setParam(A, 'size', v); else lastParams[brush].size = v; } }),
      h('button', { type: 'button', class: 'cbtn', title: 'Finish, form and stroke feel', onclick: () => openTab('brush'),
        html: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>Adjust' }));
  }
  const key = ctxKey(), toolChanged = ctxEl._tool !== undefined && ctxEl._tool !== t;   // never on first paint
  const w0 = ctxEl.offsetWidth;
  const typing = document.activeElement === ltField;
  const inner = h('div', { class: 'ctxin' }, ...items.filter(Boolean));
  const kept = ltKeep; ltKeep = true;
  ctxEl.replaceChildren(inner);
  ctxEl.classList.toggle('empty', !items.length);
  ctxEl._key = key; ctxEl._tool = t;
  if (typing && t === 'letters') ltField.focus({ preventScroll: true });
  ltKeep = kept;
  requestAnimationFrame(() => $$('.segctl', ctxEl).forEach(s => s._upd()));
  markPresets();
  if (anim !== false && toolChanged && lastInput === 'pointer' && !reduceMotion && w0) {
    const w1 = ctxEl.offsetWidth;
    if (w1 !== w0) ctxEl.animate([{ width: w0 + 'px' }, { width: w1 + 'px' }], { duration: 280, easing: 'cubic-bezier(0.16,1,0.3,1)' });
    inner.animate([{ opacity: 0, transform: 'translateY(3px)', filter: 'blur(2px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 220, easing: 'cubic-bezier(0.23,1,0.32,1)' });
  }
}

function renderPanel() {
  const L = activeLayer();
  const brush = L ? L.brush : ui.brush;
  const P = L ? L.params : lastParams[brush];
  const set = (k) => v => { if (L) setParam(L, k, v); else { lastParams[brush][k] = v; } updateBalls(); };
  const ps = d => slider({ label: d[1], min: d[2], max: d[3], step: d[4], suf: d[5], get: () => (L ? L.params : lastParams[brush])[d[0]] ?? DEF[brush][d[0]], set: set(d[0]) });

  // Brush: the active layer's material first (what you came to tune), how the stroke behaves folded below
  const bp = pane('brush'); bp.replaceChildren();
  if (ui.tool === 'view') bp.append(group('view', '3D view', [hint(isTouchUI
    ? 'Drag a layer to tilt it, or drag beside it to turn the whole drawing, all the way round. Pinch to zoom, two fingers to move the view. Fit returns to the starting angle. A tilt is only for looking: leaving 3D levels it. Move slides a layer, and Turntable turns the drawing on its own.'
    : 'Drag a layer to tilt it; drag beside it, or scroll, to turn the whole drawing · right-drag or <kbd>Space</kbd>-drag to move · <kbd>⌘</kbd>+scroll to zoom · <kbd>0</kbd> starting angle. A tilt is only for looking: leaving 3D levels it. <b>Move</b> slides a layer, and <b>Turntable</b> turns the drawing on its own.')]));
  bp.append(h('div', { class: 'mhead' }, h('span', { class: 'ball', style: `background:${ballCss(L || { brush, params: P })}` }),
    h('div', { class: 't' }, h('b', null, P.preset || NAMES[brush]), h('small', null, `${NAMES[brush]}${L ? ' · ' + L.name : ''}`))));
  let finish;
  if (brush === 'metal') {
    finish = [colorRow('Shadow', () => P.c0, set('c0')), colorRow('Midtone', () => P.c1, set('c1')), colorRow('Highlight', () => P.c2, set('c2')),
      ...[['sky', 'Top', 0, 1, .01], ['rim', 'Edge tone', 0, 1, .01], ['contrast', 'Contrast', .4, 2, .01], ['brk', 'Banding', 0, 1, .01],
        ['shine', 'Shine', 0, 2, .01], ['grain', 'Grain', 0, 1, .01], ['rough', 'Ripple', 0, 1, .01], ['iri', 'Iridescence', 0, 1, .01]].map(ps)];
  } else if (brush === 'stone') {
    finish = [colorRow('Colour', () => P.color, set('color')),
      ...[['pits', 'Pits', 0, 1, .01], ['facets', 'Facets', 0, 1, .01], ['grit', 'Grit', 0, 1, .01], ['scale', 'Scale', .3, 3, .01], ['relief', 'Relief', 0, 2, .01],
        ['gloss', 'Gloss', 0, 1, .01], ['shine', 'Shine', 0, 2, .01]].map(ps)];
  } else if (brush === 'clay') {
    finish = [colorRow('Colour', () => P.color, set('color')), ...[['gloss', 'Sheen', 0, 1, .01], ['grain', 'Texture', 0, 1, .01], ['glow', 'Glow', 0, 1, .01], ['metal', 'Metal', 0, 1, .01]].map(ps)];
  } else {
    finish = [colorRow('Colour', () => P.color, set('color')),
      ...[['gloss', 'Gloss', 0, 1, .01], ['shine', 'Shine', 0, 2, .01], ['brk', 'Break', 0, 1, .01], ['speckle', 'Speckle', 0, 1, .01], ['grain', 'Grain', 0, 1, .01]].map(ps)];
  }
  if (!TOOLS.includes(brush)) finish.unshift(h('div', { class: 'mats' }, ...PRESETS[brush].map(pr => h('button', { type: 'button', class: 'mat', 'data-name': pr.name, onclick: () => applyPreset(brush, pr) },
    h('span', { class: 'ball', style: `background:${presetBall(brush, pr)}` }), h('span', null, pr.name)))));
  bp.append(group('finish', 'Colour and finish', finish));
  const form = [...[['vol', 'Volume', .2, 2.5, .01], ['edge', 'Edge', 2, brush === 'clay' ? 160 : 80, 1]].map(ps), ...(brush === 'clay' ? [ps(['pipe', 'Bulge', 0, 2.5, .01])] : [])];
  if (brush !== 'clay' && !doc.light.shadows) form.push(ps(['shadow', 'Shadow', 0, 1, .01]));
  bp.append(group('form', 'Form', form));
  bp.append(group('lamp', 'Light', [...[['light', 'Direction', 0, 360, 1, '°'], ['lh', 'Height', 8, 80, 1, '°'],
    ...(brush === 'clay' || brush === 'stone' ? [['lf', 'Fill', 0, 1, .01]] : [])].map(ps),
    hint(`Lights the ${NAMES[brush].toLowerCase()} itself. The shadows it casts are in <b>Board → Shadows</b>.`)]));
  bp.append(group('stroke', 'Stroke', [
    ...[['size', 'Size', 2, 140, 1], ['pressure', 'Pressure', 0, 1, .01], ['speed', 'Speed', 0, 1, .01], ['tilt', 'Tilt', 0, 1, .01]].map(ps),
    hint(isTouchUI ? 'Pressure and tilt come from Apple Pencil.' : 'With a mouse, speed stands in for pressure: slow down to swell, move briskly to thin, pause to pool.')], false));
  const taper = ps(['taper', 'Taper', .2, 3, .01]);
  taper.hidden = P.end !== 'wedge';
  bp.append(group('flow', 'Flow and ends', [
    ...[['merge', 'Merge', 0, 1, .01], ['pool', 'Pooling', 0, 2, .01], ['vary', 'Wobble', 0, 1, .01], ['smooth', 'Smoothing', 0, 1, .01]].map(ps),
    seg([['drop', 'Drop ends'], ['wedge', 'Wedge ends']], () => (L ? L.params : lastParams[brush]).end, v => { beginEdit(); set('end')(v); endEdit(); taper.hidden = v !== 'wedge'; }),
    taper], false));
  bp.append(group('mirror', 'Mirror and snap', [
    seg(Object.keys(SYM_ICONS).map(k => [k, SYM_ICONS[k], { off: 'No mirror', x: 'Left / right', y: 'Top / bottom', xy: 'Four quarters', r6: 'Six-way radial' }[k]]),
      () => ui.sym, v => { ui.sym = v; updateGuides(); save(); }),
    isTouchUI ? toggleRow('Hold to snap', () => ui.snap, v => ui.snap = v) : null,
    hint(`${isTouchUI ? 'Hold still at the end of a stroke' : 'Hold <kbd>⇧</kbd> as you finish a stroke'}: a rough line, arc or circle becomes a clean one. Keep ${isTouchUI ? 'holding' : 'the button down'} and move to adjust it.`)], false));

  // Layers
  const lp = pane('layers'); lp.replaceChildren();
  lp.append(h('div', { class: 'layers', id: 'layers' }),
    h('div', { class: 'btnrow', style: 'margin-top:6px' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => { mutate(() => { const nl = newLayer(ui.brush); doc.layers.push(nl); doc.active = nl.id; }); if (!brushTool()) ui.tool = ui.brush; afterChange(); } }, 'New layer'),
      h('button', { type: 'button', class: 'btn', title: 'Part of the drawing, and of its exports', onclick: () => $('#file').click() }, 'Image'),
      h('button', { type: 'button', class: 'btn', title: 'A picture to draw from, which only you see', onclick: pickRef }, 'Reference')),
    hint('Tap a name twice to rename it. Swipe a row to duplicate it. An image is part of the drawing; a reference is only for you to draw from, never in an export. Tap either to move or resize it.'),
    group('clear', 'Clear', [h('div', { class: 'btnrow' },
      h('button', { type: 'button', class: 'btn quiet', onclick: clearLayer }, 'Clear layer'),
      h('button', { type: 'button', class: 'btn quiet', onclick: clearAll }, 'Clear all'))], false));

  // Board: the paper you draw on and the light over it
  const cp = pane('board'); cp.replaceChildren();
  const bgs = h('div', { class: 'bgs' });
  for (const [name, val] of BGS) {
    bgs.append(h('button', { type: 'button', title: name, class: val === 'none' ? 'clr' : null, style: val === 'none' ? null : `background:${val}`,
      'aria-pressed': String(doc.bg === val), onclick: () => { mutate(() => { doc.bg = val; }); afterChange(); } }));
  }
  cp.append(
    sec('Paper'), bgs,
    doc.bg !== 'none' ? colorRow('Colour', () => doc.bg, v => { doc.bg = v; markBgs(); request(); }) : null,
    doc.bg !== 'none' || refsOf().some(r => r.pic) ? seg([['plain', 'Plain'], ['paper', 'Paper']], () => doc.light.paper,
      v => { mutate(() => { doc.light.paper = v; }); request(); }) : null);
  // the board's light: casts every layer's shadows and lights the paper (a layer's own light is in Brush)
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
  cp.append(group('keys', 'Keys', [hint(isTouchUI
    ? 'Two-finger tap to undo, three-finger tap to redo. Pinch to zoom. Once a Pencil touches the screen, fingers only navigate.'
    : KEYS_HINT)], false));
  renderLayers();
  renderSessions();
  renderCtx();
  showTab(ui.tab);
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
      h('button', { type: 'button', class: 'sdel', title: 'Delete drawing', html: ICON.del, onclick: e => { e.stopPropagation(); deleteSession(m.id); } })));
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
function markPresets() {
  const L = activeLayer(), P = L ? L.params : lastParams[ui.brush];
  $$('.mat, .pb').forEach(b => b.setAttribute('aria-pressed', String(P.preset === b.dataset.name)));
}

/* Export: a popover off the top bar's primary button, growing from it. A picture of the drawing first (the
   usual reason to be here), then the model files. In 3D, the picture is of the view as it stands. */
const expBtn = $('#btnExport'), expMenu = $('#expMenu');
function renderExport() {
  const done = fn => () => { closeExport(); fn(); };
  const kids = ui.tool === 'view'
    ? [sec('Picture'), h('div', { class: 'btnrow' }, h('button', { type: 'button', class: 'btn primary', onclick: done(export3DPNG) }, 'PNG of this view'))]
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
  document.body.classList.toggle('ondark', !!on && .2126 * on[0] + .7152 * on[1] + .0722 * on[2] < .5);    // the name and hints sit on the paper itself
  document.body.style.background = c ? `rgb(${c.map(v => Math.round(v * 255)).join(',')})` : '';
}
// light or dark glass from what sits behind the panel: with no edges that's always the board's tone
// (its colour, or a photo's average)
function updateGlass() {
  paintPage();
  const c = behindRgb(), boardLum = c ? .2126 * c[0] + .7152 * c[1] + .0722 * c[2] : .95;
  panel.classList.toggle('dark', boardLum < .5);
}
function markBgs() { $$('.bgs button').forEach((b, i) => b.setAttribute('aria-pressed', String(BGS[i][1] === doc.bg))); updateGlass(); }

function renderLayers() {
  const box = $('#layers');
  if (!box) return;
  box.replaceChildren();
  if (!doc.layers.length && !refsOf().length) { box.append(hint('No layers yet. Your first stroke makes one.')); return; }
  const items = stackItems(), btn = (icon, title, fn) => h('button', { type: 'button', title, html: icon, onclick: e => { e.stopPropagation(); fn(); } });
  for (let i = items.length - 1; i >= 0; i--) {
    const L = items[i];
    if (L.kind === 'ref') { box.append(...refRow(L, i, items.length, btn)); continue; }
    const row = h('div', { class: 'lrow' + (L.visible ? '' : ' hid'), 'aria-current': String(L.id === doc.active), role: 'button', tabindex: '0',
      'data-id': L.id, onclick: e => {
        if (performance.now() - (e.currentTarget._swiped || 0) < 400) return;      // the click that ends a swipe
        // a second tap on the name renames; our own timing, since iPad Safari doesn't reliably fire dblclick
        const now = performance.now(), again = lastTap.id === L.id && now - lastTap.t < 450 && e.target.closest('.nm');
        lastTap = again ? { id: null, t: 0 } : { id: L.id, t: now };
        if (again) renameLayer(L.id); else selectLayer(L.id);
      } },
      h('span', { class: 'ball', style: `background:${ballCss(L)}` }),
      h('span', { class: 'nm' }, L.name),
      h('small', null, L.strokes.length ? String(L.strokes.length) : 'empty'),
      h('span', { class: 'acts' },
        btn(ICON.dup, 'Duplicate (or swipe the row)', () => duplicateLayer(L.id)),
        btn(L.visible ? ICON.eye : ICON.eyeOff, L.visible ? 'Hide' : 'Show', () => { mutate(() => { L.visible = !L.visible; }); renderLayers(); request(); }),
        i < items.length - 1 ? btn(ICON.up, 'Move up', () => moveItem(L.id, 1)) : null,
        i > 0 ? btn(ICON.down, 'Move down', () => moveItem(L.id, -1)) : null,
        btn(ICON.del, 'Delete layer', () => deleteLayer(L.id))));
    swipeRow(row, L.id);
    box.append(row);
  }
}
// an image's or a reference's row: its picture for a ball, and while it's picked (its frame on the board) its opacity under it
function refRow(r, i, n, btn) {
  const on = ui.ref === r.id;
  const row = h('div', { class: 'lrow ref' + (r.visible ? '' : ' hid'), 'aria-current': String(on), role: 'button', tabindex: '0', 'data-id': r.id,
      title: on ? 'Drag it on the board to move it, a corner to resize it' : 'Move or resize it on the board',
      onclick: () => selectRef(on ? null : r.id) },
    h('img', { class: 'thumb', src: refThumb(r.img), alt: '' }),
    h('span', { class: 'nm' }, r.name),
    h('small', null, Math.round(r.opacity * 100) + '%'),
    h('span', { class: 'acts' },
      btn(r.visible ? ICON.eye : ICON.eyeOff, r.visible ? 'Hide' : 'Show', () => { mutate(() => { r.visible = !r.visible; }); renderLayers(); request(); }),
      i < n - 1 ? btn(ICON.up, 'Move up', () => moveItem(r.id, 1)) : null,
      i > 0 ? btn(ICON.down, 'Move down', () => moveItem(r.id, -1)) : null,
      btn(ICON.del, r.pic ? 'Delete image' : 'Delete reference', () => deleteRef(r.id))));
  if (!on) return [row];
  const op = slider({ label: 'Opacity', min: 0, max: 1, step: .01, get: () => r.opacity,
    set: v => { r.opacity = v; $('small', row).textContent = Math.round(v * 100) + '%'; request(); } });
  op.classList.add('refop');
  return [row, op];
}
// a sideways swipe past 56px duplicates; anything more vertical stays a scroll, anything shorter springs back
function swipeRow(row, id) {
  let s = null;
  row.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('input')) return;
    s = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, dx: 0 };
  });
  row.addEventListener('pointermove', e => {
    if (!s || e.pointerId !== s.id) return;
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
function selectLayer(id) {
  if (ui.ref) { ui.ref = null; drawRefFrame(); }
  if (!ui.selAll && id !== doc.active) dropSel();
  doc.active = id;
  const L = activeLayer();
  ui.brush = L.brush;
  if (brushTool()) ui.tool = L.brush;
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
  updateGlass();
  const cx = doc.w / 2, cy = doc.h / 2, R = Math.hypot(doc.w, doc.h);
  const lines = [];
  if (ui.sym === 'x' || ui.sym === 'xy') lines.push([cx, cy - 4 * R, cx, cy + 4 * R]);
  if (ui.sym === 'y' || ui.sym === 'xy') lines.push([cx - 4 * R, cy, cx + 4 * R, cy]);
  if (ui.sym === 'r6') for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + Math.PI / 6; lines.push([cx - Math.cos(a) * R * 4, cy - Math.sin(a) * R * 4, cx + Math.cos(a) * R * 4, cy + Math.sin(a) * R * 4]); }
  g.innerHTML = lines.map(l => `<line x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}"/>`).join('');
}

