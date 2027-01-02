/* ════════════════════════════════════════════════════════════════════
   the phone: its screens, its bar and its sets (phone.html only)
   ════════════════════════════════════════════════════════════════════ */
/* phone.html runs the same engine as index.html, with this on top of it. Three screens (phScr, body[data-scr]):
     wall   every drawing, cut out and centred on its own paper, in sets. The page opens here; New is one press
     draw   the canvas and a bar of six: material, Draw, Fill, Erase, Stamp, Mirror. The one in hand is a dark pill with its
            name, and pressing it again opens its settings in the dock's tray. Flatten, Roll and Select are in Draw's tray
     done   the piece by itself: save it, spin it, start a variation or the next one, and put it in a set
   The tray is the dock's own (61-tool-settings): phone.settings() picks what goes in it, by phTray. A drawing's set is kept
   on its record (meta.set); the list of sets, and the mirror last used, in localStorage (PH_KEY).
   The other files reach this one only through `phone`, and only when PHONE. */
const PH_KEY = 'slip-metal.phone';
const phOwn = { sets: ['Sigils', 'Icons', 'Shapes'], set: null, sym: 'x', seen: false };
if (!isLab) try { Object.assign(phOwn, JSON.parse(localStorage.getItem(PH_KEY) || '{}')); } catch (e) {}
const phKeepOwn = () => { if (!isLab) try { localStorage.setItem(PH_KEY, JSON.stringify(phOwn)); } catch (e) {} };
let phScr = 'wall', phTray = 'tool', phKeep = false, phView = null;      // phTray: whose settings the tray has (tool, material, mirror) · phKeep: a change made in the tray, which stays open
const phIcon = d => `<svg class="i" viewBox="0 0 24 24">${d}</svg>`;
const phToolIcon = t => $(`#tools [data-tool="${t}"]`).innerHTML;
const PH_X = phIcon('<path d="M7 7l10 10M17 7L7 17"/>'), PH_PLUS = phIcon('<path d="M12 6v12M6 12h12"/>');
const phSlow = () => !reduceMotion && lastInput === 'pointer';

/* ── screens ── */
const wallEl = $('#wall'), doneEl = $('#done'), donePanel = $('#donePanel'), phTheme = $('meta[name="theme-color"]');
function phShow(s) {
  phScr = s; document.body.dataset.scr = s;
  wallEl.inert = s !== 'wall'; doneEl.inert = s !== 'done'; $('.chrome:not(.done)').inert = s !== 'draw';
  phTone();
}
function phTone() { const c = phScr === 'wall' || doc.bg === 'none' ? '#fbfbfb' : doc.bg; if (phTheme.content !== c) phTheme.content = c; }
// the browser's Back (and a swipe from the edge) returns to the wall instead of leaving the page
const phPushed = () => !!(history.state && history.state.ph);
function phEnter(s) { if (phScr === 'wall' && !phPushed()) history.pushState({ ph: 1 }, ''); phShow(s); }
addEventListener('popstate', () => { if (phPushed()) { if (phScr === 'wall' && session) phShow('draw'); } else if (phScr !== 'wall') phToWall(); });
const phFrame = () => new Promise(r => requestAnimationFrame(r));
async function phLeave3D() {
  if (!three.on) return;
  setTool(backTool());
  for (let t = performance.now(); three.on && performance.now() - t < 1200;) await phFrame();
}
async function phToWall() {
  if (phScr === 'wall') return;
  phFold(); if (sheetOpen) togglePanel(false);
  if (ui.tool === 'lasso' || ui.tool === 'stamp') setTool(ui.brush);
  phShow('wall'); $('#wallTop').classList.remove('away'); phone.wall();
  if (phPushed()) history.back();
  await phLeave3D();
  await flush(); phone.wall();
}
// (an empty one is never on the wall: the next New takes it up again)
const phBare = m => session && m.id === session.id ? !strokeCount(doc) && !refsOf().length : !m.strokes && !m.pics && ('pics' in m || !m.thumb);
const phMeta = (m, patch) => { Object.assign(m, patch); if (DB.ok && !isLab) saving = saving.then(() => DB.put('meta', { ...m })).catch(e => console.error(e)); };
async function phNew() {
  await phLeave3D();
  await guarded(async () => {
    await flush();
    const e = sessions.find(phBare), d = phone.blank();
    if (e) { session = e; e.name = e.name || nextName(); setDocument(d); docDirty = true; await saveNow(); }
    else if (DB.ok && !isLab) await startSession(d); else setDocument(d);
    if (session) phMeta(session, { set: phOwn.set || undefined });
    setTool(ui.brush); savePrefs();
  });
  phView = null; phEnter('draw');
}
async function phCopy(id) {
  await phLeave3D();
  await guarded(async () => {
    await flush();
    const m = sessions.find(s => s.id === id), rec = await DB.get('docs', id);
    if (!m || !rec) return;
    const p = startSession(await docFromRecord(rec)); session.set = m.set; await p;
  });
  phView = null; phEnter('draw'); toast('A copy to change');
}
async function phDelete(id) {
  await phLeave3D();
  if (phScr !== 'wall') { phShow('wall'); if (phPushed()) history.back(); }
  await deleteSession(id);
}
// the picture on a tile grows into the drawing it is
async function phOpen(m, tile) {
  const img = tile && $('img', tile), from = m.cut && img && img.naturalWidth ? img.getBoundingClientRect() : null;
  await openSession(m.id);
  if (!session || session.id !== m.id) return;
  phView = null;
  if (ui.tool === 'lasso' || ui.tool === 'stamp') setTool(ui.brush);
  phEnter('draw');
  if (!from || !phSlow()) return;
  const k = Math.min(from.width / img.naturalWidth, from.height / img.naturalHeight), w = img.naturalWidth * k, hh = img.naturalHeight * k;
  const x = from.left + (from.width - w) / 2, y = from.top + (from.height - hh) / 2, c = m.cut, q = cssW / doc.w * view.z, [cx, cy] = untransformedCentre();
  const X = cx + view.x + (c[0] - doc.w / 2) * q, Y = cy + view.y + (c[1] - doc.h / 2) * q, s = c[2] * q / w;
  const fly = h('img', { class: 'pfly', src: img.src, alt: '', style: `width:${w}px;height:${hh}px` });
  document.body.append(fly); board.style.opacity = '0';
  const a = fly.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: `translate(${X}px,${Y}px) scale(${s})` }], { duration: 420, easing: 'cubic-bezier(0.16,1,0.3,1)', fill: 'forwards' });
  await a.finished.catch(() => {});
  board.style.opacity = ''; await phFrame(); fly.remove();
}

/* ── sets ── */
const phAllSets = () => { const s = [...phOwn.sets]; for (const m of sessions) if (m.set && !s.includes(m.set)) s.push(m.set); return s; };
/* The sets as chips, for the wall (one picks what's shown, and All is the first) and for one drawing (one puts it there, again takes
   it out). On the wall the chosen one pressed again can be renamed or taken away. */
function phChips(get, set, wall) {
  const box = h('div', { class: 'chips', role: 'group', 'aria-label': 'Sets' });
  const field = (val, done, drop) => {
    const inp = h('input', { type: 'text', 'aria-label': 'Name of the set', placeholder: 'New set', autocomplete: 'off', enterkeyhint: 'done', maxlength: '24' });
    inp.value = val; let over = false;
    const end = ok => { if (over) return; over = true; const v = inp.value.trim(); if (ok && v && v !== val) done(v); else fill(); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') end(false); });
    inp.addEventListener('blur', () => end(true));
    const f = h('span', { class: 'field' }, inp, drop ? h('button', { type: 'button', 'aria-label': `Remove ${val}`, html: PH_X, onpointerdown: e => e.preventDefault(), onclick: () => { over = true; drop(); } }) : h('span', { style: 'width:11px' }));
    return [f, inp];
  };
  const edit = (at, ...a) => { const [f, inp] = field(...a); at.replaceWith(f); inp.focus(); inp.select(); f.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  function fill() {
    const cur = get(), chip = (v, label) => { const on = (cur || null) === v, b = h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => {
      if (on && wall && v) { edit(b, v, n => phRename(v, n), () => phRename(v, null)); return; }
      set(on && !wall ? null : v); fill();
    } }, label); return b; };
    const x = box.scrollLeft;
    box.replaceChildren(...(wall ? [chip(null, 'All')] : []), ...phAllSets().map(s => chip(s, s)),
      h('button', { type: 'button', class: 'plus', 'aria-label': 'New set', html: PH_PLUS, onclick: e => edit(e.currentTarget, '', n => { if (!phOwn.sets.includes(n)) phOwn.sets.push(n); phKeepOwn(); set(n); fill(); }) }));
    box.scrollLeft = x;
  }
  fill(); return box;
}
// rename a set everywhere, or (to null) let it go: its drawings stay, in All
function phRename(was, now) {
  const mine = sessions.filter(m => m.set === was), sets = [...phOwn.sets], i = sets.indexOf(was), at = phOwn.set;
  phOwn.sets = [...new Set(now ? i < 0 ? [...sets, now] : sets.map(s => s === was ? now : s) : sets.filter(s => s !== was))];
  phOwn.set = now; phKeepOwn();
  for (const m of mine) phMeta(m, { set: now || undefined });
  phTop(); phone.wall();
  if (!now) toast(`${was} removed`, { label: 'Undo', fn: () => { phOwn.sets = sets; phOwn.set = at; phKeepOwn(); for (const m of mine) phMeta(m, { set: was }); phTop(); phone.wall(); } });
}

/* ── the wall ── */
const phTiles = new Map();      // a tile is made once and only its picture changes, so the wall never flickers
const phAuto = n => /^Session \d+$/.test(n || '');
const phDark = bg => { if (!/^#/.test(bg || '')) return false; const c = hexRgb(bg); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] < .5; };
const phPaper = m => m.bg && m.bg !== 'none' ? m.bg : '';
function phTop() { $('#wallTop').replaceChildren(phChips(() => phOwn.set, s => { phOwn.set = s; phKeepOwn(); $('#wallScroll').scrollTop = 0; phone.wall(); }, true)); }
function phTile(m) {
  let t = phTiles.get(m.id);
  if (!t) {
    let hold = 0, held = false, at = null;
    const stop = () => { clearTimeout(hold); hold = 0; };
    t = h('button', { type: 'button', class: 'wtile', onclick: () => { if (held) { held = false; return; } phOpen(t._m, t); },
      oncontextmenu: e => { e.preventDefault(); if (!held) { stop(); phSheet(t._m); } },
      onpointerdown: e => { held = false; at = [e.clientX, e.clientY]; stop(); hold = setTimeout(() => { held = true; phSheet(t._m); }, 440); },
      onpointermove: e => { if (hold && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 8) stop(); }, onpointerup: stop, onpointercancel: stop, onpointerleave: stop });
    phTiles.set(m.id, t);
  }
  t._m = m;
  const src = m.thumb ? urlOf(m.thumb) : '', nm = phAuto(m.name) ? '' : m.name, key = [src, nm, m.bg, !!m.cut].join('|');
  if (t._key === key) return t;
  t._key = key;
  t.classList.toggle('whole', !m.cut); t.classList.toggle('dark', phDark(m.bg)); t.style.background = m.cut ? phPaper(m) : '';
  t.setAttribute('aria-label', m.name);
  t.replaceChildren(...[src && h('img', { src, alt: '', draggable: 'false' }), nm && h('span', { class: 'nm' }, nm)].filter(Boolean));
  return t;
}
phone.wall = () => {
  if (phScr !== 'wall') return;
  const grid = $('#wallGrid'), foot = $('#wallFoot');
  if (isLab || !DB.ok) { grid.replaceChildren(h('p', { class: 'wnone' }, 'Drawings need browser storage, which is turned off here.')); return; }
  const all = sessions.filter(m => !phBare(m)), list = phOwn.set ? all.filter(m => m.set === phOwn.set) : all;
  for (const id of phTiles.keys()) if (!sessions.some(m => m.id === id)) phTiles.delete(id);
  const want = list.length ? list.map(phTile) : [h('p', { class: 'wnone' }, phOwn.set ? `Nothing in ${phOwn.set} yet` : 'Nothing drawn yet')];
  if (want.length !== grid.children.length || want.some((t, i) => t !== grid.children[i])) grid.replaceChildren(...want);
  foot.hidden = !all.length && !sessions.length;
  if (!foot.firstChild) foot.append(h('button', { type: 'button', onclick: saveAllFile }, 'Back up all'), h('button', { type: 'button', onclick: () => $('#sessFile').click() }, 'Open a backup'));
};
{
  let y0 = 0;
  const sc = $('#wallScroll'), top = $('#wallTop');
  sc.addEventListener('scroll', () => {
    const y = sc.scrollTop;
    if (y < 24) { top.classList.remove('away'); y0 = y; } else if (y > y0 + 12) { top.classList.add('away'); y0 = y; } else if (y < y0 - 12) { top.classList.remove('away'); y0 = y; }
  }, { passive: true });
}
$('#wallNew').onclick = phNew;
// every drawing in one file, which Open a backup (here or on a computer) adds back
async function saveAllFile() {
  await flush(); const all = [];
  for (const m of sessions) if (!phBare(m)) { const rec = await DB.get('docs', m.id); if (rec) all.push({ ...await fileRecord(rec, m), set: m.set, updated: m.updated, thumb: m.thumb && await dataOf(m.thumb), cut: m.cut }); }
  if (!all.length) { toast('Nothing to back up yet'); return; }
  await deliverFile(new Blob([JSON.stringify({ app: 'slip-metal', all })], { type: 'application/json' }), `slip-metal-${stamp().slice(0, 8)}.json`, 'application/json', `Backed up ${all.length}`);
}

/* ── hold a tile ── */
const phSheetEl = $('#sheet'), phVeil = $('#sheetVeil');
const phName = (inp, m) => { const v = inp.value.trim(); if (v === (phAuto(m.name) ? '' : m.name)) return; phMeta(m, { name: v || nextName() }); renderSessions(); };
function phSheet(m) {
  const inp = h('input', { class: 'dname', type: 'text', placeholder: 'Name it', 'aria-label': 'Name', spellcheck: 'false', autocomplete: 'off', enterkeyhint: 'done' });
  inp.value = phAuto(m.name) ? '' : m.name;
  inp.addEventListener('change', () => phName(inp, m)); inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
  phSheetEl.replaceChildren(h('div', { class: 'pic1', style: phPaper(m) ? `background:${phPaper(m)}` : null }, m.thumb ? h('img', { src: urlOf(m.thumb), alt: '' }) : null), inp,
    phChips(() => m.set, s => { phMeta(m, { set: s || undefined }); phTop(); phone.wall(); }),
    h('div', { class: 'acts4' }, phAct(PH_ICONS.copy, 'Variation', () => { phSheetOff(); phCopy(m.id); }), phAct(ICON.del, 'Delete', () => { phSheetOff(); phDelete(m.id); })));
  phSheetEl.classList.add('on'); phVeil.classList.add('on'); phSheetEl.inert = false; wallEl.inert = true;
}
function phSheetOff() { if (phSheetEl.contains(document.activeElement)) document.activeElement.blur(); phSheetEl.classList.remove('on'); phVeil.classList.remove('on'); phSheetEl.inert = true; wallEl.inert = phScr !== 'wall'; }
phVeil.addEventListener('pointerdown', () => { phVeil._down = true; });
phVeil.addEventListener('click', () => { if (phVeil._down) phSheetOff(); phVeil._down = false; });      // (lifting the finger that held the tile lands here too)
addEventListener('keydown', e => { if (e.key === 'Escape' && phSheetEl.classList.contains('on')) { e.stopImmediatePropagation(); phSheetOff(); } }, true);
const phAct = (icon, label, fn, more) => h('button', { type: 'button', onclick: fn, ...more, html: `${icon}<span>${label}</span>` });
const PH_ICONS = {
  draw: phIcon('<path d="M3.8 16.5C6 8 9.3 5.5 10.8 8.3c1.7 3.2-2.2 8.7.6 9.2 3 .5 3.6-6.5 8.8-8.5"/>'),
  fill: phIcon('<path fill="currentColor" fill-opacity=".28" d="M7.2 6.1c3-2.2 6.3.3 9 .6 3.2.4 4.6 3.4 3.4 6.3-.9 2.2-3 2.3-4.3 4-1.5 2-4 3-6.6 1.9-3.3-1.4-2.6-4-3.7-6.3-1-2.2.3-5.1 2.2-6.5z"/>'),
  paper: phIcon('<rect x="4.5" y="4.5" width="15" height="15" rx="3.5"/><circle cx="12" cy="12" r="3.4"/>'),
  cut: phIcon('<path stroke-dasharray="2.2 2.8" d="M8 4.5h8a3.5 3.5 0 013.5 3.5v8a3.5 3.5 0 01-3.5 3.5H8A3.5 3.5 0 014.5 16V8A3.5 3.5 0 018 4.5z"/><circle cx="12" cy="12" r="3.4"/>'),
  spin: phIcon('<path d="M12 4.5c2 0 3.5 3.4 3.5 7.5s-1.5 7.5-3.5 7.5-3.5-3.4-3.5-7.5 1.5-7.5 3.5-7.5z"/><path d="M8 9.3C5.3 9.9 3.5 11 3.5 12.2c0 1.9 3.8 3.3 8.5 3.3s8.5-1.4 8.5-3.3c0-1.2-1.8-2.3-4.5-2.9"/>'),
  copy: ICON.dup,
};

/* ── the bar ── */
const phBtn = (cls, label, icon, fn) => h('button', { type: 'button', class: cls, 'aria-label': label, 'aria-pressed': 'false', onclick: fn });
const phBall = h('span', { class: 'ball' });
const phMat = h('button', { type: 'button', class: 'mat', 'aria-label': 'Material and colour', 'aria-expanded': 'false', onclick: () => phOpenTray('material') }, phBall);
const phMir = phBtn('mir', 'Mirror', null, () => { if (ui.sym === 'off' && !(setShown && phTray === 'mirror')) phSym(phOwn.sym); phOpenTray('mirror'); });
const PH_TOOLS = { draw: ['Draw', PH_ICONS.draw], fill: ['Fill', PH_ICONS.fill], erase: ['Erase', phToolIcon('erase')], stamp: ['Stamp', phToolIcon('stamp')] };
const PH_SUB = ['flatten', 'roll', 'lasso'];      // kept in Draw's tray; one in hand shows in Draw's place
const phTool = () => brushTool() || PH_SUB.includes(ui.tool) ? 'draw' : ui.tool === 'shape' ? 'fill' : ui.tool in PH_TOOLS ? ui.tool : null;
const phBtns = Object.fromEntries(Object.keys(PH_TOOLS).map(k => [k, phBtn('tl', PH_TOOLS[k][0], null, () => {
  if (sheetOpen) togglePanel(false);
  if (phTool() === k && !ui.ref) phOpenTray('tool'); else setTool(k === 'draw' ? ui.brush : k === 'fill' ? 'shape' : k);
})]));
const phPill = h('i', { class: 'pill' }), phBar = h('div', { class: 'pbar', role: 'toolbar', 'aria-label': 'Tools' }, phPill, phMat, ...Object.values(phBtns), phMir);
const phFit = h('button', { type: 'button', class: 'pfit off', onclick: () => fitView() }, 'Fit');
dock.append(h('div', { class: 'pfloat' }, $('.past', toolbox), phFit), phBar);
new MutationObserver(() => phFit.classList.toggle('off', zq('fit').getAttribute('aria-pressed') !== 'false')).observe(zq('fit'), { attributes: true, attributeFilter: ['aria-pressed'] });
let phSeen = '';
phone.sync = () => {
  phTone(); phone.ball();
  const cur = phTool(), sub = PH_SUB.includes(ui.tool) ? ui.tool : null, open = setShown && !dock.classList.contains('folded');
  const key = [cur, sub].join(), moved = key !== phSeen, kids = [...phBar.children].slice(1), was = moved && phSeen && phSlow() ? kids.map(b => b.offsetLeft) : null;
  if (moved) {
    phSeen = key;
    for (const k in phBtns) {
      const [name, icon] = k === 'draw' && sub ? [TOOL_NAMES[sub], phToolIcon(sub)] : PH_TOOLS[k];
      phBtns[k].innerHTML = `${icon}<span class="lb">${name}</span>${ICON.up.replace('class="i', 'class="i cv')}`;
      phBtns[k].setAttribute('aria-label', name); phBtns[k].setAttribute('aria-pressed', String(k === cur));
    }
  }
  for (const k in phBtns) phBtns[k].setAttribute('aria-expanded', String(k === cur && open && phTray === 'tool'));
  phMat.setAttribute('aria-expanded', String(open && phTray === 'material')); phMir.setAttribute('aria-expanded', String(open && phTray === 'mirror'));
  const sym = ui.sym === 'off' ? phOwn.sym : ui.sym;
  if (phMir._sym !== sym) { phMir._sym = sym; phMir.innerHTML = SYM_ICONS[sym]; }
  phMir.setAttribute('aria-pressed', String(ui.sym !== 'off'));
  const b = phBtns[cur];
  phPill.style.opacity = b ? '' : '0';
  if (!b || !b.offsetWidth) return;
  if (!was) phPill.style.transition = 'none';
  phPill.style.width = b.offsetWidth + 'px'; phPill.style.transform = `translateX(${b.offsetLeft}px)`;
  if (!was) { phPill.offsetWidth; phPill.style.transition = ''; return; }
  kids.forEach((k, i) => { const d = was[i] - k.offsetLeft; if (Math.abs(d) > .5) k.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(0.16,1,0.3,1)' }); });
};
new ResizeObserver(() => { phSeen = ''; phone.sync(); }).observe(phBar);

/* ── the tray ── */
// the layer the material belongs to, or none yet (stamps and reliefs keep their look: what's drawn next has its own)
const phLayer = () => { if (ui.tool === 'shape') return fillLayer() || shapeLayer(); const L = activeLayer(); return L && !onlyStamps(L) && !L.params.slab ? L : null; };
phone.ball = () => { const L = phLayer(); phBall.style.background = ballCss(L || { brush: ui.brush, params: lastParams[ui.brush] }); };
phone.opensWith = t => { if (phKeep) return true; phTray = 'tool'; return t === 'stamp' || t === 'lasso'; };
function phGlide(h0, h1, done) {
  if (!phSlow() || h0 === h1) { if (done) done(); return; }
  setEl.getAnimations().forEach(a => a.cancel());
  const a = setEl.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 300, easing: 'cubic-bezier(0.16,1,0.3,1)' });
  if (done) a.onfinish = done;
}
function phOpenTray(w) {
  const open = setShown && !sheetOpen;
  if (sheetOpen) togglePanel(false);
  if (open && phTray === w) { phFold(true); return; }
  const h0 = open ? setEl.offsetHeight : 0;
  phTray = w; moreOpen = false; setShown = true; renderSettings(false); phGlide(h0, setEl.offsetHeight); phone.sync();
}
function phFold(slow) {
  if (!setShown) return;
  const end = () => { foldSettings(true); phTray = 'tool'; phone.sync(); };
  closeColor();
  if (slow) { setShown = false; phone.sync(); phGlide(setEl.offsetHeight, 0, end); } else end();
}
const phChange = fn => { phKeep = true; try { fn(); } finally { phKeep = false; } phone.sync(); };
function phSym(v) { ui.sym = v; if (v !== 'off') { phOwn.sym = v; phKeepOwn(); } updateGuides(); save(); phone.sync(); }
// a curl, repeated the way each mirror repeats it
{
  const c = [3.5, -14, 14, -14, 14, -4, 5, -2.5], pic = (fs, ax) => `<svg class="pic" viewBox="0 0 64 40" aria-hidden="true">${ax.map(d => `<path class="hl" stroke-dasharray="1.5 3" opacity=".55" d="${d}"/>`).join('')}${fs.map(f => {
    const p = []; for (let i = 0; i < 8; i += 2) { const [x, y] = f(c[i], c[i + 1]); p.push(`${(32 + x).toFixed(1)} ${(20 + y).toFixed(1)}`); }
    return `<path fill="none" stroke="currentColor" stroke-width="2.6" d="M${p[0]}C${p[1]} ${p[2]} ${p[3]}"/>`; }).join('')}</svg>`;
  const I = (x, y) => [x, y], X = (x, y) => [-x, y], Y = (x, y) => [x, -y], XY = (x, y) => [-x, -y], up = 'M32 1V39', across = 'M10 20H54';
  Object.assign(PIC, { symoff: pic([I], []), symx: pic([I, X], [up]), symy: pic([I, Y], [across]), symxy: pic([I, X, Y, XY], [up, across]),
    symr6: pic([0, 1, 2, 3, 4, 5].map(i => (x, y) => { const a = i * Math.PI / 3, k = .95; return [(x * Math.cos(a) - y * Math.sin(a)) * k, (x * Math.sin(a) + y * Math.cos(a)) * k]; }), []),
    tdraw: PH_ICONS.draw, tflatten: phToolIcon('flatten'), troll: phToolIcon('roll'), tlasso: phToolIcon('lasso') });
}
const phSubs = () => picks([['draw', 'Draw', null, 'tdraw'], ['flatten', 'Flatten', null, 'tflatten'], ['roll', 'Roll', null, 'troll'], ['lasso', 'Select', null, 'tlasso']],
  () => brushTool() ? 'draw' : ui.tool, v => phChange(() => setTool(v === 'draw' ? ui.brush : v)), 'Tool');
phone.settings = s => {
  if (phTray === 'mirror') return { main: [[picks([['off', 'Off', null, 'symoff'], ['x', 'Sides', null, 'symx'], ['y', 'Top', null, 'symy'], ['xy', 'Four', null, 'symxy'], ['r6', 'Six', null, 'symr6']], () => ui.sym, phSym, 'Mirror')]] };
  if (phTray === 'material') {
    const L = phLayer(), K = look(phLayer), brush = L ? L.brush : ui.brush;
    return { main: [[K.presets], [picks(TOOLS.map(b => [b, NAMES[b], null, presetBall(b, brush === b && L ? L.params : lastParams[b])]), () => brush, b => phChange(() => {
      if (b === brush) return;
      const M = phLayer();
      if (brushTool()) setTool(b); else if (M) turnLayer(M, b); else { if (ui.tool === 'shape') doc.active = null; ui.brush = b; afterChange(); }
    }), 'Material'), K.color, strokeCount(doc) ? h('button', { type: 'button', class: 'cbtn pnl', onclick: () => phChange(() => { mutate(() => { const n = newLayer(ui.brush); doc.layers.push(n); doc.active = n.id; }); if (!brushTool() && ui.tool !== 'shape') setTool(ui.brush); afterChange(); toast('What you draw next is its own layer'); }) }, 'New layer') : null]], more: [K.finish, L && L.params.slab ? null : K.form] };
  }
  const chip = doc.layers.length > 1 ? s.chip : null;
  if (brushTool()) { const K = look(activeLayer); return { ...s, key: [s.key[0]], main: [...s.main, [phSubs()]], more: [K.stroke, K.flow(true)] }; }
  if (MODS[ui.tool]) return { ...s, chip: null, main: [[phSubs()]], note: null };
  if (ui.tool === 'lasso') return { ...s, chip, main: [...s.main.map(r => r.filter(e => e && !$('.chfield', e))), [phSubs()]] };      // (Use as makes a letter, which this page leaves out)
  if (ui.tool === 'shape') return { ...s, key: [s.key[0]], more: fillLayer() ? [] : s.more.slice(0, 1) };
  return { ...s, chip };
};
// what's open steps aside as you draw; a tool that goes on using its settings gets them back
stage.addEventListener('pointerdown', () => {
  if (phScr !== 'draw') return;
  if (sheetOpen && !ui.ref) togglePanel(false);
  const stays = ui.tool === 'stamp' || ui.tool === 'lasso' || (ui.tool === 'shape' && ui.shape.poly);
  if (!setShown) return;
  if (!stays) phFold(); else if (phTray !== 'tool') { phTray = 'tool'; renderSettings(false); phone.sync(); }
}, true);

/* ── the top of the drawing screen ── */
for (const id of ['#btnFiles', '#btnLayers']) $(id).removeAttribute('data-tip');
$('#btnFiles').setAttribute('aria-label', 'All drawings'); $('#btnFiles').onclick = phToWall;
$('#btnLayers').onclick = () => { phFold(); openTab('layers', true); };
$('.topright').append(h('button', { type: 'button', class: 'pdone', onclick: phToDone }, 'Done'));

/* ── done ── */
// where the drawing can show, clear of the bars (window px)
function phArea() {
  const done = phScr === 'done', top = (done ? $('.dtop') : $('.topbar')).getBoundingClientRect().bottom + 12, low = (done ? donePanel : phBar).getBoundingClientRect().top - 12;
  const side = done && innerHeight < 480 && donePanel.getBoundingClientRect().left;      // (on its side, the panel is beside the piece)
  return side ? [24, top, side - 16, innerHeight - 24] : [24, top, innerWidth - 24, Math.max(top + 80, low)];
}
phone.fitPose = () => {
  const b = boxOr(shownBox(), picsBox()), home = { z: 1, x: 0, y: 0 };
  if (!cssW || !b) return home;
  const a = phArea(), k = cssW / doc.w, sw = stage.clientWidth, sh = stage.clientHeight, px = (x, y) => [sw / 2 + (x - doc.w / 2) * k, sh / 2 + (y - doc.h / 2) * k];
  if (phScr !== 'done' && boxIn([...px(b[0], b[1]), ...px(b[2], b[3])], [0, 0, sw, sh], 1)) return home;      // drawn here: as it was drawn
  const z = Math.min(phScr === 'done' ? 3 : 1, (a[2] - a[0]) / ((b[2] - b[0]) * k), (a[3] - a[1]) / ((b[3] - b[1]) * k));
  return { z, x: (a[0] + a[2] - sw) / 2 - ((b[0] + b[2]) / 2 - doc.w / 2) * k * z, y: (a[1] + a[3] - sh) / 2 - ((b[1] + b[3]) / 2 - doc.h / 2) * k * z };
};
phone.pose3D = (b, k) => { const a = phArea(); return { zoom: Math.min(3, .8 * Math.min((a[2] - a[0]) / (b[2] - b[0]), (a[3] - a[1]) / (b[3] - b[1])) / k), panX: (a[0] + a[2] - innerWidth) / 2, panY: (a[1] + a[3] - innerHeight) / 2 }; };
phone.frameRect = () => { const r = inkRect(), g = Math.max(r.w, r.h) * .06; return rectOf(growBox(boxOf(r), g)); };
function phToDone() {
  if (drawing) return;
  if (!strokeCount(doc) && !refsOf().length) { phToWall(); return; }
  phFold(); if (sheetOpen) togglePanel(false);
  if (ui.tool === 'lasso' || ui.tool === 'stamp') setTool(ui.brush);
  phView = { ...view }; phDone(); phShow('done');
  document.documentElement.style.setProperty('--dpanel', innerHeight - donePanel.getBoundingClientRect().top + 'px');
  fitView();
}
async function phBackToDraw() {
  await phLeave3D();
  phShow('draw');
  eased(() => { Object.assign(view, phView || fitPose()); view.zw = view.z; applyView(); });
}
const phSpun = () => ui.tool === 'view';
function phDone() {
  const name = $('#doneName'); name.value = session && !phAuto(session.name) ? session.name : ''; name.hidden = !session;
  const spin = phAct(PH_ICONS.spin, 'Spin', () => { if (phSpun()) setTool(backTool()); else { setTool('view'); setHand('turn'); } spin.setAttribute('aria-pressed', String(phSpun())); }, { 'aria-pressed': String(phSpun()) });
  donePanel.replaceChildren(...[session && phChips(() => session.set, s => phMeta(session, { set: s || undefined })),
    h('div', { class: 'acts4' }, phAct(PH_ICONS.paper, 'Picture', () => phSave(false)), phAct(PH_ICONS.cut, 'Cut-out', () => phSave(true)), spin,
      session && phAct(PH_ICONS.copy, 'Variation', () => phCopy(session.id)), session && phAct(ICON.del, 'Delete', () => phDelete(session.id))),
    h('button', { type: 'button', class: 'dnext', onclick: phNew }, 'Next drawing')].filter(Boolean));
}
// Picture is the drawing on its paper with some air round it; Cut-out is just the drawing, on nothing
async function phSave(cut) {
  if (phSpun()) { await export3DPNG({ bg: cut ? null : pageRgb(), trim: true }); return; }
  const was = ui.exp; ui.exp = { scale: 3, transparent: cut, crop: cut };
  try { await exportPNG(); } finally { ui.exp = was; }
}
$('#doneBack').onclick = phBackToDraw;
$('#doneWall').onclick = phToWall;
$('#doneName').addEventListener('change', e => { if (session) { phName(e.target, session); } });
$('#doneName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

/* ── what the other files ask for ── */
phone.blank = () => { const [w, hh] = winDocSize(); return { w, h: hh, bg: doc && doc.bg || BGS[0][1], light: { ...LIGHT_DEF }, layers: [], active: null, refs: [] }; };
phone.firstRun = () => { ui.tool = ui.brush = OPEN_BRUSH; };
// the drawing's picture for the wall: cut out, trimmed to what shows, and where that is (doc px)
phone.cut = () => {
  if (!hasInk() && !picsBox()) return null;
  const r = inkRect(), S = Math.min(2, 560 / Math.max(r.w, r.h)), { cv } = renderCanvas(S, true, false, r), w = cv.width, hh = cv.height, d = phShade(cv).getContext('2d').getImageData(0, 0, w, hh).data;
  const t = phTrim(d, w, hh, 40);
  if (!t) return null;
  const out = document.createElement('canvas'); out.width = t[2]; out.height = t[3]; out.getContext('2d').drawImage(cv, -t[0], -t[1]);
  return { cv: out, at: [r.x + t[0] * r.w / w, r.y + t[1] * r.h / hh, t[2] * r.w / w, t[3] * r.h / hh] };
};
// a cut-out's shadow is see-through black worked out in linear light, which a page lays down too dark: this is how dark it looks on paper
function phShade(cv) {
  const x = cv.getContext('2d'), id = x.getImageData(0, 0, cv.width, cv.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i + 3] < 255 && d[i] + d[i + 1] + d[i + 2] < 72) d[i + 3] = 255 * (1 - Math.pow(1 - d[i + 3] / 255, 1 / 2.2));
  x.putImageData(id, 0, 0); return cv;
}
function phTrim(d, w, hh, min) {
  let x0 = w, y0 = hh, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < hh; y++) for (let x = 0; x < w; x++, i += 4) if (d[i] > min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
phone.start = () => {
  if (phPushed()) history.replaceState(null, '');
  if (!phOwn.seen) { ui.shape.how = 'join'; phOwn.seen = true; phKeepOwn(); save(); }      // Fill joins what you've drawn, unless told otherwise
  setShown = false; showSettings(); measure(); phTop();
  if (isLab || !DB.ok || !sessions.some(m => !phBare(m))) phEnter('draw'); else { phShow('wall'); phone.wall(); }
  phone.sync();
};
