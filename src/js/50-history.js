/* ════════════════════════════════════════════════════════════════════
   history + persistence
   ════════════════════════════════════════════════════════════════════ */
const hist = { undo: [], redo: [] };
const cloneAlt = a => a && Object.fromEntries(Object.entries(a).map(([k, v]) => [k, { ...v }]));
const cloneLayers = ls => ls.map(L => ({ ...L, params: { ...L.params }, alt: cloneAlt(L.alt), strokes: L.strokes.slice(), ops: (L.ops || []).map(o => ({ ...o })) }));
const cloneRefs = rs => (rs || []).map(r => ({ ...r }));
const snapshot = () => ({ w: doc.w, h: doc.h, bg: doc.bg, light: { ...doc.light }, active: doc.active, layers: cloneLayers(doc.layers), refs: cloneRefs(doc.refs), chars, bin: binned });
function commit(snap) {
  hist.undo.push(snap); if (hist.undo.length > 150) hist.undo.shift();
  hist.redo.length = 0; updUndo(); docDirty = true; save();
}
function mutate(fn) { endGlide(); const s = snapshot(); fn(); commit(s); }
let editSnap = null;
const beginEdit = () => { endGlide(); if (!editSnap) editSnap = snapshot(); };
// tilt: the step only tilted a piece, so it's dropped when 3D is left (dropTilts)
const endEdit = tilt => { if (editSnap) { if (tilt === true) editSnap.tilt = true; commit(editSnap); editSnap = null; } };
const beginEditDoc = beginEdit, endEditDoc = endEdit;
/* What a layer's field is built from: its strokes (as objects: an edit always makes a new one, so snapshots
   share the old), moves, brush and the geometry settings. A layer whose key is the same before and after an
   undo keeps its field (and its piles), so undo rebuilds only the layers the step changed. */
const stIds = new WeakMap(); let stN = 0;
const stId = st => { let i = stIds.get(st); if (i === undefined) stIds.set(st, i = ++stN); return i; };
const headKey = L => [L.brush, [...GEOM].map(k => L.params[k]).join(','), (L.ops || []).map(o => JSON.stringify(o)).join(';')].join('|');
const fieldKey = L => headKey(L) + '|' + L.strokes.map(stId).join(',');
const DBUF = new FBuf();
// the doc-px box of every stroke from the first one a and b don't share (an undo's is usually one stroke)
function strokesBox(a, b, P) {
  let i = 0;
  while (i < a.strokes.length && i < b.strokes.length && a.strokes[i] === b.strokes[i]) i++;
  const box = [Infinity, Infinity, -Infinity, -Infinity], minSig = .7 / T.S;
  for (const st of [...a.strokes.slice(i), ...b.strokes.slice(i)]) { DBUF.reset(); strokeStamps(st, P, DBUF, doc.w, doc.h, minSig); stampBox(DBUF, minSig, box); }
  return box;
}
function restore(s) {
  dropSel(); setChars(s.chars); setBin(s.bin);
  const sized = s.w !== doc.w || s.h !== doc.h, was = new Map(doc.layers.map(L => [L.id, L]));
  doc = withLight({ w: s.w, h: s.h, bg: s.bg, light: s.light, active: s.active, layers: cloneLayers(s.layers), refs: cloneRefs(s.refs) });
  if (ui.ref && !refById(ui.ref)) ui.ref = null;
  refDrag = null; ltDrag = null; ltNew = null;
  const changed = [];
  for (const L of doc.layers) {
    const o = was.get(L.id);
    if (!o || sized || fieldKey(o) !== fieldKey(L)) { dirty.add(L.id); changed.push([o, L]); continue; }
    const c = pileMemo.get(o);
    if (c) pileMemo.set(L, { ...c, views: null });   // same field: keep it, and its piles (views are remade on the new layer)
  }
  // only strokes of one layer changed: the next frame may redo just their box (the scene and the screen check
  // that nothing else changed since they were drawn). Two undos before a frame add up when they're the same layer.
  const [o, n] = changed.length === 1 ? changed[0] : [];
  const d = o && headKey(o) === headKey(n) && was.size === doc.layers.length ? { id: n.id, box: strokesBox(o, n, n.params), gen: fieldGen, builds: T.builds } : null;
  const u = undoDamage;
  undoDamage = !d ? null : !u ? d : u.id === d.id ? { ...u, box: [Math.min(u.box[0], d.box[0]), Math.min(u.box[1], d.box[1]), Math.max(u.box[2], d.box[2]), Math.max(u.box[3], d.box[3])] } : null;
  gcTargets();
  if (sized) frameHome();
  if (brushTool() && shapeLayer()) doc.active = null;      // (a brush goes over shapes, not into them: it stays in hand)
  const L = activeLayer();
  if (L) { ui.brush = L.brush; if (brushTool()) ui.tool = L.brush; }
  afterChange();
}
const stepBack = s => { const n = snapshot(); if (s.tilt) n.tilt = true; return n; };
function undo() { if (drawing || held) return; if (corners) { cornerBack(); return; } endGlide(); endEdit(); const s = hist.undo.pop(); if (!s) return; hist.redo.push(stepBack(s)); restore(s); updUndo(); docDirty = true; save(); }
function redo() { if (drawing || held) return; endGlide(); endEdit(); const s = hist.redo.pop(); if (!s) return; hist.undo.push(stepBack(s)); restore(s); updUndo(); docDirty = true; save(); }
function updUndo() { $('#undo').disabled = !hist.undo.length; $('#redo').disabled = !hist.redo.length; }

/* Sessions. Every drawing is a session in IndexedDB: 'meta' holds the list (name, dates, thumbnail),
   'docs' the drawing itself (raw strokes + params, background image as a Blob). localStorage keeps only
   small prefs and which session is open. Strokes are stored raw, so a saved session re-renders with the
   current shaders; RENDERER records which look it was made with, should an old look ever need keeping. */
const KEY = 'slip-metal.v3';
const SESSION_V = 1;      // record / file format
const RENDERER = 3;       // bump when a shader change alters how saved drawings look (3 = stone)
const isLab = /[?&](lab=|test\b)/.test(location.search);   // ?lab= and ?test open the demo and never touch saved sessions or prefs
let session = null;       // meta of the open session: { id, name, created, updated, strokes, thumb }
let sessions = [];        // every session's meta, newest first
let docDirty = false, saveT = 0, thumbT = 0, saving = Promise.resolve();
let prefsReady = false;    // never overwrite stored prefs (or an unmigrated drawing) before boot has read them
const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
function packPts(p, fine) {
  if (fine) return p.map(v => Math.round(v * 1000) / 1000);      // scaled along with a letter: small shapes need the decimals
  const o = new Array(p.length); for (let i = 0; i < p.length; i += 5) { o[i] = r1(p[i]); o[i + 1] = r1(p[i + 1]); o[i + 2] = r3(p[i + 2]); o[i + 3] = Math.round(p[i + 3]); o[i + 4] = Math.round(p[i + 4] * 100) / 100; } return o; }

const DB = {
  ok: false, db: null,
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('slip-metal', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('docs', { keyPath: 'id' }); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
      });
      this.ok = true;
    } catch (e) { this.ok = false; }
    return this.ok;
  },
  req(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error);
    });
  },
  get(s, k) { return this.req(s, 'readonly', o => o.get(k)); },
  all(s) { return this.req(s, 'readonly', o => o.getAll()); },
  put(s, v) { return this.req(s, 'readwrite', o => o.put(v)); },
  del(s, k) { return this.req(s, 'readwrite', o => o.delete(k)); },
};

// background images are canvases in memory and PNG Blobs on disk; encode each canvas once
const blobOf = new WeakMap();
const canvasBlob = cv => { let p = blobOf.get(cv); if (!p) { p = new Promise(r => cv.toBlob(r, 'image/png')); blobOf.set(cv, p); } return p; };
async function blobCanvas(b) {
  const img = await createImageBitmap(b);
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').drawImage(img, 0, 0); if (img.close) img.close();
  blobOf.set(cv, Promise.resolve(b));
  return cv;
}
async function docRecord(d, id) {
  const layers = d.layers.map(L => ({ id: L.id, brush: L.brush, name: L.name, visible: L.visible, seed: L.seed, params: { ...L.params }, alt: cloneAlt(L.alt), ...(L.text ? { text: L.text } : {}), ...(L.place ? { place: L.place } : {}),
    strokes: L.strokes.map(s => ({ ...s, pts: packPts(s.pts, s.of || s.shape === 'piece') })),
    ops: (L.ops || []).map(o => ({ ...o, poly: o.poly && o.poly.map(r1), dx: r1(o.dx || 0), dy: r1(o.dy || 0) })) }));
  const refs = await Promise.all((d.refs || []).map(async ({ img, ...r }) => ({ ...r, img: await canvasBlob(img) })));
  return { id, v: SESSION_V, renderer: RENDERER, w: d.w, h: d.h, bg: d.bg, light: d.light, active: d.active, layers, refs };
}
async function docFromRecord(r) {
  const d = withLight({ w: r.w, h: r.h, bg: r.bg, light: r.light, active: r.active,
    layers: (r.layers || []).map(L => leveled(evenLayer({ ...L, params: { ...DEF[L.brush], ...ownLight(L, r.light) } }))),      // tilts used to be kept
    refs: (await Promise.all((r.refs || []).map(async x => ({ ...x, img: x.img ? await blobCanvas(x.img).catch(() => null) : null })))).filter(x => x.img) });
  // an image used to be the board itself, filling the drawing's home with its average colour past the edges: now it's a layer
  const was = r.bgImage && await blobCanvas(r.bgImage).catch(() => null);
  if (was) { d.refs.unshift(newPic(was, { x: 0, y: 0, w: r.w, h: r.h }, 'Image')); d.bg = toHex(avgOfImage(was)); }
  if (!d.layers.some(L => L.id === d.active)) d.active = d.layers.length ? d.layers[d.layers.length - 1].id : null;
  return d;
}
const strokeCount = d => d.layers.reduce((n, L) => n + L.strokes.length, 0);
function newMeta(name) { const t = Date.now(); return { id: uid(), name, created: t, updated: t, strokes: 0, thumb: null }; }
function nextName() {
  let n = 0;
  for (const s of sessions) { const m = /^Session (\d+)$/.exec(s.name); if (m) n = Math.max(n, +m[1]); }
  return `Session ${Math.max(n, sessions.length) + 1}`;
}
async function listSessions() { sessions = (await DB.all('meta')).sort((a, b) => b.updated - a.updated); adopt(); }
// the open session's meta is the very object in the list, so a rename or save shows up without a reload
function adopt() { if (session) sessions = sessions.map(m => m.id === session.id ? session : m); }

function savePrefs() {
  if (isLab || !prefsReady) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 4, cur: session ? session.id : null, last: lastParams,
      ui: { tool: ui.tool === 'view' || ui.tool === 'stamp' ? ui.brush : ui.tool, brush: ui.brush, depth: ui.depth, spinEase: ui.spinEase, spinAt: ui.spinAt, selAll: ui.selAll, selPoly: ui.selPoly, stack: ui.stack, snap: ui.snap, shape: ui.shape, previewShadows: ui.previewShadows, sym: ui.sym, eraser: ui.eraser, mods: ui.mods, open: ui.open, tab: ui.tab, exp: ui.exp, panel: ui.panel, bar: ui.bar } }));
  } catch (e) {}
}
function save() {
  if (isLab) return;
  clearTimeout(saveT);
  saveT = setTimeout(saveNow, 600);
}
// writes are chained so a session switch never interleaves with a save of the one being left
function saveNow() {
  clearTimeout(saveT); saveT = 0;
  savePrefs();
  if (!docDirty || !session || !DB.ok) return saving;
  docDirty = false;
  keepLetters();
  const s = session, d = doc;
  saving = saving.then(async () => {
    const rec = await docRecord(d, s.id);
    s.updated = Date.now(); s.strokes = strokeCount(d); s.pics = (d.refs || []).length;
    if (PHONE) s.bg = d.bg; else delete s.cut;      // (the phone's picture of it, which this page doesn't keep up)
    await DB.put('docs', rec); await DB.put('meta', { ...s });
    if (s === session) { sessions = [s, ...sessions.filter(m => m.id !== s.id)]; clearTimeout(thumbT); thumbT = setTimeout(saveThumb, PHONE ? 20000 : 1500); }      // (on a phone it would land in the next stroke: leaving the drawing makes it, or a long rest)
  }).catch(e => { console.error(e); docDirty = true; toast("Couldn't save this session"); });
  return saving;
}
async function saveThumb() {
  clearTimeout(thumbT); thumbT = 0;
  if (!session || !DB.ok) return;
  if (drawing || exporting) { thumbT = setTimeout(saveThumb, 1000); return; }
  const s = session;
  try {
    if (PHONE) { const c = phone.cut(); s.thumb = c && await new Promise(r => c.cv.toBlob(r, 'image/png')); s.cut = c ? c.at : undefined; }
    else {
      const r = thumbRect(), { cv } = renderCanvas(Math.min(1, 360 / Math.max(r.w, r.h)), false, false, r);
      s.thumb = await new Promise(r => cv.toBlob(r, 'image/png'));
    }
    await (saving = saving.then(() => DB.put('meta', { ...s })));
    renderSessions();
  } catch (e) { console.error(e); }
  finally { request(); }
}
// before leaving a session: write what's pending and give it a fresh thumbnail
async function flush() {
  saveNow(); await saving;
  if (thumbT) await saveThumb();
}
// a board opens on the material of the layer it was left on; one with no layer yet opens on OPEN_BRUSH
function adoptBrush() {
  if (activeLayer() && onlyStamps(activeLayer())) doc.active = null;      // (you draw beside stamps, not into them)
  const L = activeLayer();
  ui.brush = L ? L.brush : PHONE && TOOLS.includes(ui.brush) ? ui.brush : OPEN_BRUSH;
  if (brushTool() && L) ui.tool = toolOf(L);
  else if (brushTool() || (!L && (ui.tool === 'erase' || MODS[ui.tool]))) ui.tool = ui.brush;
}
function setDocument(d) {
  doc = withLight(d);
  hist.undo.length = 0; hist.redo.length = 0; updUndo();
  gcTargets();
  for (const L of doc.layers) dirty.add(L.id);
  frameHome();
  adoptBrush();
  afterChange();
}
let switching = false;
async function guarded(fn) { if (drawing || switching) return; switching = true; try { await fn(); } finally { switching = false; } }
const openSession = id => guarded(async () => {
  if (session && session.id === id) return;
  await flush();
  const [meta, rec] = await Promise.all([DB.get('meta', id), DB.get('docs', id)]);
  if (!meta || !rec) { toast("That session couldn't be opened"); return; }
  session = meta; adopt();
  setDocument(await docFromRecord(rec));
  savePrefs();
});
async function startSession(d, name) {
  session = newMeta(name || nextName());
  sessions = [session, ...sessions];
  setDocument(d);
  docDirty = true; await saveNow();
  thumbT = setTimeout(saveThumb, 300);
}
const newSession = () => guarded(async () => {
  await flush();
  await startSession({ ...(([w, h]) => ({ w, h }))(winDocSize()), bg: doc.bg, light: { ...LIGHT_DEF }, layers: [], active: null });
  toast(`${session.name} started`);
});
const deleteSession = id => guarded(async () => {
  const meta = sessions.find(s => s.id === id);
  if (!meta) return;
  await flush();
  const rec = await DB.get('docs', id);
  await DB.del('meta', id); await DB.del('docs', id);
  sessions = sessions.filter(s => s.id !== id);
  if (session && session.id === id) {
    session = null;
    if (sessions.length) { const next = sessions[0]; session = next; setDocument(await docFromRecord(await DB.get('docs', next.id))); savePrefs(); }
    else await startSession({ ...(([w, h]) => ({ w, h }))(winDocSize()), bg: doc.bg, light: { ...LIGHT_DEF }, layers: [], active: null });
  }
  renderSessions();
  toast(PHONE ? 'Deleted' : `${meta.name} deleted`, { label: 'Undo', fn: async () => {
    await DB.put('docs', rec); await DB.put('meta', meta);
    await listSessions(); renderSessions();
  } });
});
function renameSession(name) {
  name = name.trim();
  if (!session || !name || name === session.name) return;
  session.name = name;
  if (DB.ok) saving = saving.then(() => DB.put('meta', { ...session }));
  renderSessions();
}

// a session file: the same record as on disk, with its pictures inlined, for the Files app
const dataOf = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
const blobOfUrl = async u => (await fetch(u)).blob();
async function fileRecord(rec, m) {
  const refs = await Promise.all((rec.refs || []).map(async x => ({ ...x, img: await dataOf(x.img) })));
  const out = { app: 'slip-metal', ...rec, refs, name: m.name, created: m.created };
  delete out.id;
  return out;
}
// a phone's backup, every drawing in one file: each is added beside what's here, and none is opened
async function addAll(all) {
  const has = new Set(sessions.map(m => m.created + '|' + m.strokes)); let n = 0;
  for (const { app, name, created, updated, set, thumb, cut, ...rec } of all) {
    if (!Array.isArray(rec.layers) || has.has(created + '|' + strokeCount(rec))) continue;      // (already here)
    const m = { ...newMeta(name || nextName()), created, updated: updated || created, strokes: strokeCount(rec), pics: (rec.refs || []).length, bg: rec.bg, set, cut, thumb: thumb ? await blobOfUrl(thumb) : null };
    await DB.put('docs', { ...rec, id: m.id, refs: await Promise.all((rec.refs || []).map(async x => ({ ...x, img: await blobOfUrl(x.img) }))) });
    await DB.put('meta', m); n++;
  }
  await listSessions(); renderSessions();
  toast(n ? `${n} drawing${n > 1 ? 's' : ''} added` : 'Everything in it is already here');
}
async function saveSessionFile() {
  if (!session) return;
  await flush();
  const out = await fileRecord(await docRecord(doc, session.id), session);
  const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  const slug = session.name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'session';
  await deliverFile(blob, `${slug}.json`, 'application/json', `Saved ${session.name}`);
}
const openSessionFile = file => guarded(async () => {
  let rec;
  try {
    const d = JSON.parse(await file.text());
    if (d.app === 'slip-metal' && Array.isArray(d.all)) { await flush(); await addAll(d.all); return; }
    if (d.app !== 'slip-metal' || !Array.isArray(d.layers)) throw new Error('not a session');
    rec = { ...d, bgImage: d.bgImage ? await blobOfUrl(d.bgImage) : null,
      refs: await Promise.all((Array.isArray(d.refs) ? d.refs : []).map(async x => ({ ...x, img: await blobOfUrl(x.img).catch(() => null) }))) };
  } catch (e) { toast("That file isn't a saved session"); return; }
  await flush();
  const taken = new Set(sessions.map(s => s.name));
  let name = rec.name || file.name.replace(/\.json$/i, ''), k = 2;
  while (taken.has(name)) name = `${rec.name} ${k++}`;
  await startSession(await docFromRecord(rec), name);
  toast(`Opened ${name}`);
});

function loadPrefs() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!d) return {};
  if (d.last) for (const b of BRUSHES) Object.assign(lastParams[b], d.last[b] || {});
  // v1 prefs predate the shared brush defaults: carry them over once
  if (d.v === 1) for (const b of BRUSHES) for (const k of GEOM) if (k !== 'taper') lastParams[b][k] = DEF[b][k];
  // Stone still at its first Volume and Edge takes the new ones, once
  const sp = lastParams.stone;
  if (!(d.v >= 3) && sp.vol === 1.75 && sp.edge === 11) { sp.vol = DEF.stone.vol; sp.edge = DEF.stone.edge; }
  // saved before brushes had their own light, when the board's did it: start from the new defaults, once
  if (!(d.v >= 4)) for (const b of BRUSHES) lastParams[b].light = DEF[b].light;
  const mods = ui.mods;
  if (d.ui) { delete d.ui.canvas3d; delete d.ui.layout; }
  if (d.ui) Object.assign(ui, d.ui, { exp: { ...ui.exp, ...(d.ui.exp || {}) }, spin: ui.spin });      // (older ones saved the turntable's switch, which is gone)
  ui.mods = { flatten: { ...mods.flatten, ...(d.ui?.mods?.flatten || {}) }, roll: { ...mods.roll, ...(d.ui?.mods?.roll || {}) } };
  ui.shape = { ...SHAPE_DEF, ...(ui.shape || {}) };
  ui.open = { ...(ui.open || {}) };
  if (!BRUSHES.includes(ui.brush)) ui.brush = OPEN_BRUSH;
  if (!['layers', 'board'].includes(ui.tab)) ui.tab = 'layers';      // (Brush and Files were tabs once)
  ui.panel = ui.panel !== false;
  ui.spinAt = clamp(+ui.spinAt || 0, -TILT, TILT);
  ui.bar = { x: clamp(+(ui.bar?.x ?? .5), 0, 1) || 0, y: clamp(+(ui.bar?.y ?? 1), 0, 1) || 0 };
  ui.depth = clamp(+ui.depth || 1, .3, 1.2);
  if (ui.tool !== 'shape' && ui.tool !== 'erase' && !MODS[ui.tool] && !BRUSHES.includes(ui.tool)) ui.tool = ui.brush;
  // v1 kept the one drawing in localStorage; it becomes the first session
  const legacy = d.v === 1 && Array.isArray(d.layers) ? { w: d.w, h: d.h, bg: d.bg, active: d.active, layers: d.layers } : null;
  return { cur: d.cur, legacy };
}

