/* ════════════════════════════════════════════════════════════════════
   tool settings: what the chosen tool needs, wherever it's shown
   ════════════════════════════════════════════════════════════════════ */
/* toolSettings() says what the tool in hand has: key (what changes the drawing most: size, presets, colour), chip (the
   layer it acts on), main (rows of how it works), more (finish, form, light, how a stroke feels) and note. Each setting is
   built in one place, here or in the tool's own file. renderSettings() lays that out. For the tools that add clay the key
   ones are on the bar (#keys, 60-ui), whether the panel is open or not; for the others they come first among the rest:
     panel   beside the column of tools: main, then everything else under it, in a part of the panel that scrolls. The
             tools that add clay share one height for it; the others have less to set, so there it's only as tall as it
             needs and Layers moves up under it. In 3D the look of the picked layers is under the list of them (lookEl)
     pop     the panel is closed: main in a popover by the column, the rest behind More. It folds as you start to draw
     tray    on a phone's dock, the key ones first: main nearest the tools, the rest behind More, growing up from it */
const onBar = () => brushTool() || ui.tool === 'shape' || ui.tool === 'letters' || ui.tool === 'stamp';
const lookEl = h('div', { class: 'look smore at-panel' }), barIn = h('div', { class: 'kin' });
const setEl = h('section', { class: 'set', 'aria-label': 'Tool settings' });
let setAt = null, setShown = true, moreOpen = false, setKey = null, setTool0 = null, setBare = false;      // setBare: the bar is all this tool has
const settingsKey = () => [ui.tool, ui.brush, doc.active, ui.selAll, [...also], !!sel.poly, sel.to ? sel.to.L.id + sel.to.i : '', corners ? Math.min(3, corners.pts.length / 2) : 0].join('|');

function layerChip(prefix, L = activeLayer()) {
  if (!L) return null;
  const ball = h('span', { class: 'ball' }), name = h('span', { class: 'nm' });
  const b = h('button', { type: 'button', class: 'cbtn chip', title: 'The layer this acts on · open Layers', onclick: () => openTab('layers') }, ball, name);
  b._upd = () => { ball.style.background = ballCss(L); name.textContent = (prefix ? prefix + ' ' : '') + L.name; };      // (typing renames its layer)
  b._upd();
  return b;
}

/* ── a material's look ──
   of() gives the layer it belongs to, asked for each time, as a first stroke can make that layer after these were built.
   With no layer yet it's what the next one will be made of. */
// many() gives them all where several can be picked (3D): one change goes to each that has the setting.
function look(of, many = () => [of()]) {
  const at = of(), brush = at ? at.brush : ui.brush;
  const lay = () => { const L = of(); return L && L.brush === brush ? L : null; }, P = () => (lay() || { params: lastParams[brush] }).params;
  const setIn = (M, k, v) => { if (k in DEF[M.brush] && !(M.params.slab && ['size', 'vol', 'edge'].includes(k))) setParam(M, k, k === 'edge' && M.brush !== 'clay' ? Math.min(v, 80) : v); };
  const next = () => { save(); if (ui.tool === 'stamp') ghostAt(); };      // (a kept letter is stamped in this look)
  const set = k => v => { const L = lay(); if (L) for (const M of many()) setIn(M, k, v); else { lastParams[brush][k] = v; next(); } updateBalls(); };
  const ps = ([k, label, min, max, step, suf, title]) => slider({ label, title, min, max, step, suf, hist: () => !!lay(), get: () => P()[k] ?? DEF[brush][k], set: set(k) });
  const color = (k, label) => colorRow(label, () => P()[k], set(k), () => !!lay());
  const presets = h('div', { class: 'pballs', role: 'group', 'aria-label': 'Presets' });
  for (const pr of PRESETS[brush]) presets.append(h('button', { type: 'button', class: 'pb', 'data-tip': pr.name, 'aria-label': pr.name, 'data-name': pr.name, 'aria-pressed': String(P().preset === pr.name),
    onclick: () => { applyPreset(brush, pr, lay() && many()); if (!lay()) next(); } }, h('span', { class: 'ball', style: `background:${presetBall(brush, pr)}` })));
  const finish = {
    clay: [['gloss', 'Sheen', 0, 1, .01], ['grain', 'Texture', 0, 1, .01], ['glow', 'Glow', 0, 1, .01], ['metal', 'Metal', 0, 1, .01]],
    stone: [['pits', 'Pits', 0, 1, .01], ['facets', 'Facets', 0, 1, .01], ['grit', 'Grit', 0, 1, .01], ['scale', 'Scale', .3, 3, .01], ['relief', 'Relief', 0, 2, .01], ['gloss', 'Gloss', 0, 1, .01], ['shine', 'Shine', 0, 2, .01]],
    slip: [['gloss', 'Gloss', 0, 1, .01], ['shine', 'Shine', 0, 2, .01], ['brk', 'Break', 0, 1, .01], ['speckle', 'Speckle', 0, 1, .01], ['grain', 'Grain', 0, 1, .01]],
    metal: [['sky', 'Top', 0, 1, .01], ['rim', 'Edge tone', 0, 1, .01], ['contrast', 'Contrast', .4, 2, .01], ['brk', 'Banding', 0, 1, .01], ['shine', 'Shine', 0, 2, .01], ['grain', 'Grain', 0, 1, .01], ['rough', 'Ripple', 0, 1, .01], ['iri', 'Iridescence', 0, 1, .01]],
  }[brush].map(ps);
  const form = [['vol', 'Volume', .2, 2.5, .01], ['edge', 'Edge', 2, brush === 'clay' ? 160 : 80, 1]].map(ps);
  if (brush === 'clay') form.push(ps(['pipe', 'Bulge', 0, 2.5, .01]));
  else if (!doc.light.shadows) form.push(ps(['shadow', 'Shadow', 0, 1, .01]));
  const taper = ps(['taper', 'Taper', .2, 3, .01]);
  taper.hidden = P().end !== 'wedge';
  return {
    size: ps(['size', 'Size', 2, 140, 1]), presets,
    // a retired Metal layer is three colours, which sit together in its finish
    color: brush === 'metal' ? null : color('color', 'Colour'),
    finish: group('finish', 'Finish', brush === 'metal' ? [color('c0', 'Shadow'), color('c1', 'Midtone'), color('c2', 'Highlight'), ...finish] : finish),
    form: group('form', 'Form', form),
    light: group('lamp', 'Light', [...[['light', 'Direction', 0, 360, 1, '°'], ['lh', 'Height', 8, 80, 1, '°'], ...(brush === 'clay' || brush === 'stone' ? [['lf', 'Fill', 0, 1, .01]] : [])].map(ps),
      hint(`Lights the ${many().length > 1 ? 'layers themselves' : NAMES[brush].toLowerCase() + ' itself'}. The shadows it casts are in Board.`)]),
    stroke: group('stroke', 'Stroke', [...[['pressure', 'Pressure', 0, 1, .01], ['speed', 'Speed', 0, 1, .01], ['tilt', 'Tilt', 0, 1, .01]].map(ps),
      hint(isTouchUI ? 'Pressure and tilt come from Apple Pencil.' : 'With a mouse, speed stands in for pressure: slow down to swell, move briskly to thin, pause to pool.')], false),
    // (typed letters have no hand in them, so they leave out what steadies or pools one)
    flow: drawn => group('flow', 'Flow and ends', [...[['merge', 'Melt', 0, 1, .01, '', 'How much strokes melt into each other'], drawn && ['pool', 'Pooling', 0, 2, .01], ['vary', 'Wobble', 0, 1, .01], drawn && ['smooth', 'Smoothing', 0, 1, .01]].filter(Boolean).map(ps),
      picks([['drop', 'Drop ends', 'Round, and fuller where it stops', 'drop'], ['wedge', 'Wedge ends', 'Thins to a point', 'wedge']], () => P().end, v => { const on = !!lay(); if (on) beginEdit(); set('end')(v); if (on) endEdit(); taper.hidden = v !== 'wedge'; }, 'Ends'), taper], false),
  };
}
function applyPreset(brush, pr, Ls) {
  const { name, ...vals } = pr;
  if (ui.ref) selectRef(null);                                      // you picked something to draw with: the picture's frame lets go
  Object.assign(lastParams[brush], vals, { preset: name });         // with no layer yet, what the first stroke's will be made of
  if (Ls) mutate(() => { for (const L of Ls) Object.assign(L.params, vals, { preset: name }); }); else save();
  request(); renderPanel(); updateBalls();
}

/* ── what each tool has ── */
function toolSettings() {
  const t = ui.tool, L = activeLayer();
  if (t === 'view') return viewSettings(L);
  if (t === 'lasso') return selectSettings();
  if (t === 'shape') return shapeSettings();
  if (t === 'stamp') return stampSettings();
  if (t === 'letters') return lettersSettings();
  if (t === 'erase') return { chip: layerChip('Cuts'), key: [slider({ label: 'Size', min: 4, max: 240, step: 1, hist: false, get: () => ui.eraser, set: v => { ui.eraser = v; save(); } })], main: [],
    note: 'Cuts the clay away from the layer you’re on.' };
  if (MODS[t]) {
    const m = ui.mods[t];
    return { chip: layerChip(t === 'flatten' ? 'Presses' : 'Rolls'), main: [], key: [
      slider({ label: 'Size', min: 8, max: 240, step: 1, hist: false, get: () => m.size, set: v => { m.size = v; save(); } }),
      slider({ label: 'Strength', min: 10, max: 100, step: 5, suf: '%', hist: false, title: 'How much one pass does. Go over it again, or hold still, to press further.', get: () => Math.round(m.k * 100), set: v => { m.k = v / 100; save(); } })],
      note: (t === 'flatten' ? 'Presses the clay down.' : 'Makes the clay rounder and slimmer.') + ' Go over it again, or hold still, to press further.' };
  }
  const K = look(activeLayer);
  const alt = isTouchUI ? '' : '. Hold ⌥ to switch for one stroke';
  const how = picks([['merge', 'Merge', 'Fuses into what it touches' + alt, 'merge'], ['stack', 'Stack', 'Lies on top as its own piece' + alt, 'stack']], () => ui.stack ? 'stack' : 'merge', v => { ui.stack = v === 'stack'; save(); }, 'Where strokes cross');
  return { chip: layerChip(), quietChip: true, key: [K.size, K.presets, K.color], main: [[how]], more: [K.finish, K.form, K.light, K.stroke, K.flow(true)] };
}
// which layers Select or 3D works on, where the list of them isn't in sight
const scopeChip = () => h('button', { type: 'button', class: 'cbtn chip', title: 'The layers this works on · open Layers', onclick: () => openTab('layers') },
  h('span', { class: 'nm' }, allPicked() && doc.layers.length > 1 ? 'All layers' : pickedLayers().length > 1 ? `${pickedLayers().length} layers` : (activeLayer() || { name: 'Layers' }).name));
function selectSettings() {
  const pick = [], act = (label, title, fn, more) => h('button', { type: 'button', class: 'cbtn act', title, onclick: fn, ...more }, label);
  if (sel.poly && sel.to) {
    const show = on => () => board.classList.toggle('goal', on);
    pick.push(act(`Add to ${sel.to.ch}`, 'Makes it part of that letter: it moves, grows and is kept with it', addToLetter, { onpointerenter: show(true), onpointerleave: show(false), onfocus: show(true), onblur: show(false) }));
  }
  if (sel.poly) pick.push(act('Stamp', 'Keeps the selection as a stamp, to press down again anywhere, in any drawing', takeStamp), useAsField(), act('Delete', 'Delete the selection (⌫)', () => deleteSel()));
  else if (corners && corners.pts.length >= 6) pick.push(closeButton());
  else pick.push(h('span', { class: 'chint' }, ui.selPoly ? (isTouchUI ? 'Tap corner to corner' : 'Click corner to corner') : isTouchUI ? 'Circle to select · tap for everything' : 'Circle to select · click for everything'));
  return { chip: setAt === 'panel' ? null : scopeChip(), main: [[
    picks([['lasso', 'Lasso', 'Draw round it', 'lasso'], ['poly', 'Polygonal', `${isTouchUI ? 'Tap' : 'Click'} corner to corner round it`, 'around']], () => ui.selPoly ? 'poly' : 'lasso', v => { ui.selPoly = v === 'poly'; dropSel(); renderSettings(false); save(); }, 'How you select'), ...pick]] };
}
const closeButton = () => h('button', { type: 'button', class: 'cbtn act', title: 'Closes the shape (Enter, or click the first corner)', onclick: closeCorners }, 'Close');
function viewSettings(L) {
  const row = [], hand = three.hand, Ls = pickedLayers(), n = Ls.length;
  if (hand === 'move' && L) {
    const back = h('button', { type: 'button', class: 'cbtn', hidden: !Ls.some(isPlaced), title: 'Back where it was drawn', onclick: () => layFlat(...pickedLayers()) }, 'Put back');
    for (const [label, i, max, s, title] of [['X', 0, SLIDE_MAX, 1, 'Left or right'], ['Y', 1, SLIDE_MAX, -1, 'Down or up'], ['Z', 2, PLACE_MAX, 1, 'Behind the drawing or in front of it']]) {
      const at = () => (L.place && L.place['xyz'[i]]) || 0;
      // the numbers are the layer you're on; the others picked move as far
      row.push(slider({ label, cls: 'axis', min: -max, max, step: 5, title, get: () => Math.round(at() * s) + 0, set: v => { const d = [0, 0, 0]; d[i] = v * s - at(); shiftPieces(placesOf(pickedLayers()), d); back.hidden = !pickedLayers().some(isPlaced); request(); } }));
    }
    row.push(back);
  } else if (hand === 'tilt' && L) {
    const level = h('button', { type: 'button', class: 'cbtn', hidden: !doc.layers.some(isTilted), title: 'Levels every piece. Leaving 3D does it too', onclick: levelAll }, 'Level');
    ['Tips it back or towards you', 'Turns it left or right', 'Spins it like a wheel'].forEach((title, i) => {
      const at = () => L.place ? tiltsOf(L.place.q)[i] : 0;
      row.push(slider({ label: 'XYZ'[i], cls: 'axis', min: -180, max: 180, step: 1, suf: '°', tilt: true, title, get: () => Math.round(at()) + 0, set: v => { tiltPieces(placesOf(pickedLayers()), i, v - at()); level.hidden = !doc.layers.some(isTilted); request(); } }));
    });
    row.push(level);
  } else if (hand === 'turn') row.push(reduceMotion ? null : picks([['steady', 'Steady', 'The same speed all the way round', 'steady'], ['ease', 'Ease', 'Slow while it faces you, quick past the sides', 'ease']], () => ui.spinEase ? 'ease' : 'steady', v => { ui.spinEase = v === 'ease'; request(); save(); }, 'How it turns'));
  const lean = hand === 'turn' && h('button', { type: 'button', class: 'cbtn', title: 'Straight on', onclick: () => { ui.spinAt = 0; renderSettings(false); request(); save(); } }, 'Level');
  if (lean) lean.hidden = !Math.round(ui.spinAt / D2R);
  // the look of what's picked, to tune it by the relief it makes: everything when it's one material, else only what they share
  const K = L && look(activeLayer, pickedLayers), same = Ls.every(M => M.brush === (L && L.brush)), slabs = Ls.filter(M => M.params.slab).length, line = (...c) => h('div', { class: 'srow' }, ...c);
  const more = K ? [sec(`Look of ${n > 1 ? n + ' layers' : L.name}`), same ? line(K.presets) : null, Ls.every(M => M.brush !== 'metal') ? line(K.color) : null,
    slabs === n ? line(...shapeSliders(activeLayer, pickedLayers)) : slabs ? null : line(K.size), same ? K.finish : null, slabs || !same ? null : K.form, K.light,
    slabs || !same ? null : K.stroke, slabs || !same ? null : K.flow(!Ls.some(M => M.text)), same ? null : hint('These are different materials, so only what they share is here.')] : [];
  return { chip: setAt === 'panel' || hand === 'turn' ? null : scopeChip(),
    main: [[picks(HANDS, () => three.hand, setHand, 'What a drag does')], row,
      lean ? [slider({ label: 'Angle', cls: 'axis', min: -80, max: 80, step: 1, suf: '°', hist: false, title: 'Tips the turntable back or towards you', get: () => { const v = Math.round(ui.spinAt / D2R) + 0; lean.hidden = !v; return v; }, set: v => { ui.spinAt = v * D2R; request(); save(); } }), lean] : [],
      [slider({ label: 'Depth', min: .3, max: 1.2, step: .05, suf: '×', hist: false, title: 'How deep the drawing is, here and in the models', get: () => ui.depth, set: v => { ui.depth = v; request(); save(); } })]],
    more,
    noteInMore: true, note: h('div', { class: 'hint', html: isTouchUI
      ? 'Drag a layer to tilt it, or drag beside it to turn the whole drawing, all the way round. Pinch to zoom, two fingers to move the view. Fit returns to the starting angle. A tilt is only for looking: leaving 3D levels it.'
      : 'Drag a layer to tilt it; drag beside it, or scroll, to turn the whole drawing. Right-drag or <kbd>Space</kbd>-drag to move, <kbd>⌘</kbd>+scroll to zoom, <kbd>0</kbd> for the starting angle. A tilt is only for looking: leaving 3D levels it.' }) };
}

/* ── laying them out ── */
function placeSettings(at) {
  if (setAt === at) return;
  setAt = at; moreOpen = false;
  setShown = at !== 'pop';
  const kept = ltKeep, typing = document.activeElement === ltField; ltKeep = true;      // moving the field isn't the end of typing in it
  if (at === 'panel') $('#setslot').append(setEl); else if (at === 'pop') setPop.append(setEl); else dock.prepend(setEl);
  setEl.className = 'set at-' + at;
  if (typing) ltField.focus({ preventScroll: true });
  ltKeep = kept;
}
const acted = new Set();
function renderSettings(anim) {
  const t = ui.tool, changed = setTool0 !== null && setTool0 !== t, h0 = setEl.offsetHeight;
  if (changed) { moreOpen = false; if (setAt === 'pop' && brushTool()) setShown = false; }      // what these need first is on the bar
  if (picking && picking.tool !== t) closeColor();
  const typing = document.activeElement === ltField, kept = ltKeep; ltKeep = true;      // the words' field moves into the new rows with its focus
  const was = panel.classList.contains('hug') && setAt === 'panel', slot = $('#setslot'), hs = slot.offsetHeight;
  const s = PHONE ? phone.settings(toolSettings()) : toolSettings(), bar = setAt !== 'tray' && onBar(), full = setAt === 'panel', more = (s.more || []).filter(Boolean), key = (s.key || []).filter(Boolean), rows = s.main.map(r => r.filter(Boolean)).filter(r => r.length);
  if (!bar && key.length) rows.unshift(key);
  setBare = !rows.length && !more.length;
  if (!rows.length) rows.push([]);
  const scroller = $('.sbody', setEl), top = !changed && scroller ? scroller.scrollTop : 0;
  const main = h('div', { class: 'smain' }, ...rows.map(r => h('div', { class: 'srow' }, ...r)));
  const note = s.note && (s.note.nodeType ? s.note : hint(s.note)), under = full && t === 'view';
  lookEl.replaceChildren(...(under ? [...more, note] : [])); lookEl.hidden = !under;
  if (note && s.noteInMore && !full) more.push(note);
  const last = main.lastChild;
  if (setAt === 'tray' && s.chip && !s.quietChip) last.append(s.chip);
  if (!full && more.length && !(setAt === 'pop' && moreOpen)) last.append(h('button', { type: 'button', class: 'cbtn morebtn', 'aria-expanded': String(moreOpen), onclick: () => toggleMore() }, 'More', h('span', { html: ICON.up })));
  const rest = full || moreOpen ? h('div', { class: 'smore' }, ...(under ? [] : more)) : null;
  const head = setAt === 'tray' ? null : h('div', { class: 'shead' }, h('b', null, TOOL_NAMES[t] || NAMES[t]), brushTool() ? h('small', null, (activeLayer() || { params: lastParams[ui.brush] }).params.preset) : null, s.chip);
  keepFocus(setEl, () => setEl.replaceChildren(...(setAt === 'tray' ? [main, rest && h('div', { class: 'sbody' }, rest)] : [head, h('div', { class: 'sbody' }, main, rest, under || (!full && s.noteInMore) ? null : note)]).filter(Boolean)));
  keepFocus(barIn, () => barIn.replaceChildren(...(bar ? [...key, setAt === 'pop' && !setBare ? tuneButton() : null].filter(Boolean) : [])));
  if (!grip.isConnected) keysEl.append(grip, barIn);
  keysEl.classList.toggle('on', bar && key.length > 0); keysEl.inert = !keysEl.classList.contains('on');
  panel.classList.toggle('hug', full && !onBar());
  measure();
  if (typing && t === 'letters') ltField.focus({ preventScroll: true });
  ltKeep = kept;
  $$('.sbody > :empty', setEl).forEach(e => e.remove());
  const body = $('.sbody', setEl);
  if (body) body.scrollTop = top;
  setKey = settingsKey(); setTool0 = t;
  // the first time a tool is picked, its first choice acts itself out
  const first = changed && !acted.has(t) && $('.picks button[aria-pressed="true"]', setEl);
  if (first) { acted.add(t); play(first); }
  showSettings();
  requestAnimationFrame(() => [...$$('.segctl', setEl), ...$$('.segctl', lookEl)].forEach(x => x._upd()));
  // Layers glides up under a tool with little to set, and back down
  if (full && changed && was !== panel.classList.contains('hug') && lastInput === 'pointer' && !reduceMotion && hs) slot.animate([{ flex: `0 0 ${hs}px` }, { flex: `0 0 ${slot.offsetHeight}px` }], { duration: 360, easing: 'cubic-bezier(0.16,1,0.3,1)' });
  if (anim !== false && changed && lastInput === 'pointer' && !reduceMotion && setShown) glideSettings(h0);
}
// the tray grows or settles from its foot, on the dock; what's in it only fades. Never on a key press
function glideSettings(h0) {
  for (const e of setEl.children) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  const h1 = setEl.offsetHeight;
  if (setAt === 'tray' && h0 && h0 !== h1) setEl.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 280, easing: 'cubic-bezier(0.16,1,0.3,1)' });
}
function toggleMore(on = !moreOpen) {
  const h0 = setEl.offsetHeight;
  moreOpen = on; renderSettings(false);
  if (lastInput === 'pointer' && !reduceMotion && setAt === 'tray' && h0 !== setEl.offsetHeight) setEl.animate([{ height: h0 + 'px' }, { height: setEl.offsetHeight + 'px' }], { duration: 280, easing: 'cubic-bezier(0.16,1,0.3,1)' });
}
// folded, the tray leaves just the dock, and the popover just the column
function foldSettings(fold) { setShown = !fold; showSettings(); }
function showSettings() {
  const on = setAt === 'panel' || setShown;
  dock.classList.toggle('folded', setAt === 'tray' && !on);
  setEl.inert = setAt === 'tray' && !on;
  const pop = setAt === 'pop' && on && !setBare, tune = $('.tune', keysEl);
  if (tune) tune.setAttribute('aria-expanded', String(pop));
  setPop.classList.toggle('on', pop); setPop.inert = !pop;
  if (tipOn && toolbox.contains(tipOn)) { if (pop) hideTip(); else if (tipTouch) showTip(tipOn, true); }      // the popover has the tool's name in it; over the tray it follows the new height
  if (setAt !== 'pop') return;
  const b = $(`#tools [data-tool="${ui.tool}"]:not([hidden])`) || toolbox;
  setPop.style.top = Math.max(62, Math.min(innerHeight - 12 - setPop.offsetHeight, b.getBoundingClientRect().top - 6)) + 'px';
}
// with the panel closed, the finer settings are one press away, at the end of the bar
const tuneButton = () => h('button', { type: 'button', class: 'tune', 'data-tip': 'More settings', 'aria-label': 'More settings', 'aria-expanded': 'false', html: ICON.tune,
  onclick: () => { const on = !setShown; if (on) { moreOpen = true; renderSettings(false); } foldSettings(!on); } });
const TOOL_NAMES = { shape: 'Relief drawing', letters: 'Letters', stamp: 'Stamp', flatten: 'Flatten', roll: 'Roll', erase: 'Erase', lasso: 'Select', view: '3D' };
// beside the column, the settings step aside as a stroke starts; tools that go on using them while you work keep them
stage.addEventListener('pointerdown', () => { if (setAt === 'pop' && setShown && (brushTool() || ui.tool === 'erase' || MODS[ui.tool] || (ui.tool === 'shape' && !ui.shape.poly))) foldSettings(true); }, true);
