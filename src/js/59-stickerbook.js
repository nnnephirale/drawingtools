/* ════════════════════════════════════════════════════════════════════
   stickerbook: stamps, and the letters kept for every drawing
   ════════════════════════════════════════════════════════════════════ */
/* Select's "Stamp" keeps the selected clay as a stamp: { id, w, h, thumb, parts: [{ brush, params, seed, strokes }] }, one
   part for each layer it came from, bottom to top, its clay as pieces (58-letter-pieces) about the middle of the whole.
   The Stamp tool presses it down where you click, turned with Q and E.
   What an eraser, Flatten or Roll did to the clay goes along as pieces of its own, so a trimmed edge is exactly the drawn
   one. Those must work on this stamp only, so everything pressed at once shares a group (st.grp, 27-piles).
   The book is one record in this browser (DB 'docs', beside the drawings but in no list), so it's there in every drawing.
   letters holds the pulled and drawn-on versions of characters: { ch: [version] }, by: the letter each was made on. */
const BOOK = 'stickerbook', TURN = 15, TURN_FINE = .5;
let book = { stamps: [], letters: {} }, booking = Promise.resolve(), bookings = 0;
const stm = { item: null, a: 0, k: 100, at: null, shown: true, down: null, g: null, t: 0, scroll: 0 };      // a: degrees clockwise, k: size in %, g: the ghost as last drawn
const readBook = async () => { const r = await DB.get('docs', BOOK); return { stamps: (r && r.stamps) || [], letters: (r && r.letters) || {} }; };
async function loadBook() {
  if (isLab || !DB.ok) return;
  try { await booking; book = await readBook(); fillStrip(); } catch (e) { console.error(e); }
}
// changed here at once, then on disk from what's there by then: another window may have added to it
function editBook(fn) {
  const next = fn(book);
  if (next === book) return;
  book = next; fillStrip();
  if (isLab || !DB.ok) return;
  const n = ++bookings;
  booking = booking.then(async () => {
    const now = fn(await readBook());
    await DB.put('docs', { id: BOOK, ...now });
    if (n === bookings) { book = now; fillStrip(); }
  }).catch(e => { console.error(e); toast("Couldn't save the stamp"); });
}

/* Letters. Every edited letter of the drawing is kept as it's saved. One still being worked on replaces what was kept
   of it a moment ago, so the book gets finished shapes and not each pull on the way. */
function keepLetters() {
  const here = new Set(), found = [];
  for (const L of doc.layers) if (L.text) {
    for (const st of L.strokes) if (st.lt && !st.lt.cut) { here.add(st.lt.i); const v = versionOf(L, st); if (v) found.push(v); }
    for (const ch of Object.keys(L.text.shapes || {})) found.push(...savedShapes(L.text, ch));
  }
  if (!here.size) return;
  const mine = chars;
  editBook(b => {
    let letters = b.letters;
    const set = (ch, list) => { const { [ch]: _, ...rest } = letters; letters = list.length ? { ...rest, [ch]: list } : rest; };
    for (const [ch, list] of Object.entries(b.letters)) { const left = list.filter(o => !here.has(o.by) || found.some(v => v.st.lt.ch === ch && sameVersion(o, v))); if (left.length < list.length) set(ch, left); }
    for (const v of found) {
      const ch = v.st.lt.ch, had = letters[ch] || [];
      if (!(mine[ch] && sameVersion(mine[ch], v)) && !had.some(o => sameVersion(o, v))) set(ch, [...had, { st: v.st, on: v.on, by: v.st.lt.i }]);
    }
    return letters === b.letters ? b : { ...b, letters };
  });
}
const keptOf = ch => book.letters[ch] || [];
// versions deleted in Letters, in order: an undo step knows how many had been (snapshot), and puts the later ones back
const bin = []; let binned = 0;
const outOfBook = v => editBook(b => { const ch = v.st.lt.ch, list = b.letters[ch] || [], left = list.filter(o => !sameVersion(o, v)); return left.length < list.length ? { ...b, letters: { ...b.letters, [ch]: left } } : b; });
const intoBook = v => editBook(b => { const ch = v.st.lt.ch, list = b.letters[ch] || []; return list.some(o => sameVersion(o, v)) ? b : { ...b, letters: { ...b.letters, [ch]: [...list, v] } }; });
function dropKept(v) {
  const o = keptOf(v.st.lt.ch).find(o => sameVersion(o, v));
  if (!o) return;
  bin.length = binned; bin.push(o); binned++; outOfBook(o);
}
function setBin(n) { while (binned > n) intoBook(bin[--binned]); while (binned < n && binned < bin.length) outOfBook(bin[binned++]); }

/* Making one. centred: parts about the middle of their clay, with the size of the whole. */
function centred(parts) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of parts) for (const s of p.strokes) if (!isMask(s)) for (let i = 0; i < s.pts.length; i += 5) {
    const x = s.pts[i], y = s.pts[i + 1], r = s.pts[i + 2]; b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r);
  }
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  for (const p of parts) p.strokes = p.strokes.map(s => ({ ...s, pts: s.pts.map((v, i) => r3(i % 5 === 0 ? v - cx : i % 5 === 1 ? v - cy : v)) }));
  return { id: uid(), w: b[2] - b[0], h: b[3] - b[1], parts };
}
function stampFrom() {
  const parts = [];
  for (const L of doc.layers) if (L.visible && sel.layers.includes(L.id)) {
    const { list } = picked(L, 2.6);
    if (!list.some(p => !isMask(p.st))) continue;
    const k = seenScale(L), params = { ...L.params, size: L.params.size * k, ...(L.params.slab ? { edge: L.params.edge * k } : {}) };
    parts.push({ brush: L.brush, params, seed: L.seed, strokes: list.map(p => asPiece(L, p.st, p.a, { params }, p.d)) });
  }
  return parts.length ? centred(parts) : null;
}
// a kept letter as a stamp, in the material and size of the brush you're on
function letterStamp(v) {
  const brush = ui.brush, params = { ...lastParams[brush] }, { mv, own, ch } = v.st.lt;
  const st = letterStroke({ i: uid(), ch, x: 0, y: 0, s: params.size / .15, ...(mv ? { mv } : {}), ...(own ? { own } : {}) }), L = { brush, params, strokes: [st, ...wearOn(v, st)] }, out = [];
  for (const s of L.strokes) { PIECE.reset(); strokeStamps(s, params, PIECE, doc.w, doc.h, .05); if (PIECE.n) out.push(asPiece(L, s, PIECE.a.slice(0, PIECE.n), { params })); }
  return out.length ? centred([{ brush, params, seed: 1, strokes: out }]) : null;
}
function takeStamp() {
  const s = sel.poly && stampFrom();
  if (!s) return;
  s.thumb = drawStamp(s, 0, 1, 88 / Math.max(s.w, s.h)).cv.toDataURL('image/png');
  editBook(b => b.stamps.some(o => o.id === s.id) ? b : { ...b, stamps: [s, ...b.stamps] });
  inHand({ id: s.id }); setTool('stamp');
  toast('Kept in your stamps');
}

// a stamp turned by deg and f times its size, its middle at (x, y): each part as { brush, params, seed, strokes }
function laidOut(s, deg, f, x, y) {
  const c = Math.cos(deg * Math.PI / 180) * f, n = Math.sin(deg * Math.PI / 180) * f, g = uid();
  return s.parts.map(p => ({ ...p, params: { ...p.params, size: p.params.size * f, ...(p.params.slab ? { edge: p.params.edge * f } : {}) }, strokes: p.strokes.map(t => {
    const pts = t.pts.slice();
    for (let i = 0; i < pts.length; i += 5) { const u = pts[i], v = pts[i + 1]; pts[i] = x + u * c - v * n; pts[i + 1] = y + u * n + v * c; pts[i + 2] *= f; pts[i + 3] *= f; }
    return { ...t, id: uid(), pts, bs: t.bs * f, ...(t.size ? { size: t.size * f } : {}), grp: g + (t.grp ? '/' + t.grp : '') };
  }) }));
}
// drawn by itself at S px to a doc px, on nothing
function drawStamp(s, deg, f, S) {
  const ls = laidOut(s, deg, f, 0, 0), a = deg * Math.PI / 180, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a));
  const pad = Math.max(...ls.map(p => (p.params.size * .24 + 3) * p.params.vol * 1.6)) + 4, w = (s.w * c + s.h * n) * f + pad * 2, hh = (s.w * n + s.h * c) * f + pad * 2, was = doc;
  doc = { ...was, refs: [], active: null, layers: ls.map((p, i) => ({ ...p, id: 'stamp' + i, name: '', visible: true, ops: [] })) };
  try { return { cv: renderCanvas(S, true, false, { x: -w / 2, y: -hh / 2, w, h: hh }, true).cv, w, h: hh }; } finally { doc = was; request(); }
}

/* What's in hand: a stamp ({ id }) or a kept letter ({ v }). */
function inHand(it) { stm.item = it; stm.a = 0; stm.k = 100; stm.g = null; stm.made = null; markStrip(); }
function stampNow() {
  const it = stm.item;
  if (!it) return null;
  if (it.id) return book.stamps.find(s => s.id === it.id) || null;
  const key = JSON.stringify([ui.brush, lastParams[ui.brush]]);
  if (!stm.made || stm.made.key !== key) { stm.made = { key, s: letterStamp(it.v) }; stm.g = null; }
  return stm.made.s;
}
/* The ghost: the stamp under the pointer, as it will land. A turn shows at once by turning the picture, then it's drawn
   again a moment later so the light falls the right way for its new angle. */
const ghost = $('#ghost'), GHOST_WAIT = 170;
function drawGhost() {
  clearTimeout(stm.t); stm.t = 0;
  const s = stampNow();
  if (!s) { stm.g = null; ghost.classList.remove('on'); return; }
  const f = stm.k / 100, px = Math.max(s.w, s.h) * f * 1.3 + 40, S = Math.min((devicePixelRatio || 1) / docPerPx(), 1400 / px);
  const { cv, w, h: hh } = drawStamp(s, stm.a, f, S);
  stm.g = { a: stm.a, k: stm.k, w, h: hh, per: docPerPx() };
  ghost.style.transition = 'none'; ghost.replaceChildren(cv); placeGhost(); ghost.offsetWidth; ghost.style.transition = '';
}
function placeGhost() {
  const g = stm.g, d = docPerPx(), f = stm.k / g.k, cv = ghost.firstChild;
  ghost.style.translate = `${stm.at ? stm.at[0] : 0}px ${stm.at ? stm.at[1] : 0}px`;
  ghost.style.rotate = `${view.r + (stm.a - g.a) * Math.PI / 180}rad`;
  cv.style.width = g.w * f / d + 'px'; cv.style.height = g.h * f / d + 'px';
}
function ghostAt() {
  const on = ui.tool === 'stamp' && !!stm.at && stm.shown && !panDrag && !spaceDown && !gesture && !!stampNow();
  if (on) {
    if (!stm.g) drawGhost(); else placeGhost();
    const r = stm.g.per / docPerPx();
    if (!stm.t && (r > 1.4 || r < .6)) stm.t = setTimeout(drawGhost, GHOST_WAIT);
  }
  ghost.classList.toggle('on', on); board.classList.toggle('nocursor', on);
}
function changeStamp(next) {
  Object.assign(stm, next); stm.shown = true;
  // past half a turn it goes on round the same way: only the number wraps
  if (stm.a > 180 || stm.a <= -180) { const t = stm.a > 180 ? -360 : 360; stm.a += t; if (stm.g) { stm.g.a += t; } }
  ghostAt(); refreshControls();
  clearTimeout(stm.t); stm.t = 0;
  if (stm.g) stm.t = setTimeout(() => { stm.t = 0; if (ui.tool === 'stamp') drawGhost(); }, GHOST_WAIT);
}
const turnStamp = d => changeStamp({ a: stm.a + d });
const sizeStamp = f => changeStamp({ k: clamp(Math.round(stm.k * f), 20, 400) });

/* Pressing it down. A mouse stamps as it's pressed; a finger or the Pencil shows it while down and stamps on lifting. */
function stampHover(e) {
  const p = [e.clientX, e.clientY];
  if (!stm.shown && stm.at && Math.hypot(p[0] - stm.at[0], p[1] - stm.at[1]) < 4) return;      // just pressed: out of the way until you move
  stm.at = p; stm.shown = true; ghostAt();
}
function stampDown(e) {
  if (!stampNow()) { toast(book.stamps.length ? 'Pick a stamp first' : 'Select something first, then press Stamp'); return; }
  stm.at = [e.clientX, e.clientY]; stm.shown = true;
  if (e.pointerType === 'mouse') { pressStamp(); return; }
  stm.down = e.pointerId; ghostAt();
}
function stampUp(e) {
  stm.down = null;
  if (e.type === 'pointercancel') { stm.at = null; ghostAt(); return; }
  stm.at = [e.clientX, e.clientY]; pressStamp();
}
function stampCancel() { if (stm.down === null) return; stm.down = null; stm.at = null; ghostAt(); }
function stampOff() { clearTimeout(stm.t); stm.t = 0; stm.down = null; stm.at = null; ghost.classList.remove('on'); board.classList.remove('nocursor'); }

/* Where it goes: into layers of stamps that already have its look, so a page of stickers isn't a page of layers, as
   long as nothing lying higher is in the way; otherwise onto new layers on top. Never into a layer you drew: picking
   another colour or material for that would change the stamps with it. */
const onlyStamps = L => L.strokes.some(s => s.grp) && L.strokes.every(s => s.grp || isMask(s));
const LOOK = P => Object.keys(P).filter(k => k !== 'preset' && (k === 'merge' || !GEOM.has(k)));
function takesPart(L, p) {
  if (!L.visible || L.place || L.text || L.brush !== p.brush || !onlyStamps(L)) return false;
  return Math.abs(L.params.size / p.params.size - 1) < .02 && LOOK({ ...L.params, ...p.params }).every(k => L.params[k] === p.params[k]);
}
function underSomething(i, p) {
  const box = [Infinity, Infinity, -Infinity, -Infinity], pad = p.params.size * .4;
  for (const s of p.strokes) for (let k = 0; k < s.pts.length; k += 5) { const x = s.pts[k], y = s.pts[k + 1], r = s.pts[k + 2] + pad; box[0] = Math.min(box[0], x - r); box[1] = Math.min(box[1], y - r); box[2] = Math.max(box[2], x + r); box[3] = Math.max(box[3], y + r); }
  if (doc.refs.some(r => r.pic && r.visible && r.z > i && r.x < box[2] && r.x + r.w > box[0] && r.y < box[3] && r.y + r.h > box[1])) return true;
  return doc.layers.some((L, j) => {
    if (j <= i || !L.visible || !L.strokes.length) return false;
    if (L.place) return true;
    return p.strokes.some(s => { if (isMask(s)) return false; for (let k = 0; k < s.pts.length; k += 5) if (strokeAt(L, s.pts[k], s.pts[k + 1], s.pts[k + 2] + pad) >= 0) return true; return false; });
  });
}
function homesFor(parts) {
  const out = [];
  let top = doc.layers.length;
  for (let j = parts.length - 1; j >= 0; j--) {
    let i = top - 1;
    while (i >= 0 && !takesPart(doc.layers[i], parts[j])) i--;
    if (i < 0 || underSomething(i, parts[j])) return null;
    out[j] = doc.layers[i]; top = i;
  }
  return out;
}
function pressStamp() {
  const s = stampNow();
  if (!s || drawing) return;
  const parts = laidOut(s, stm.a, stm.k / 100, ...screenToDoc(...stm.at)), homes = homesFor(parts);
  mutate(() => parts.forEach((p, j) => {
    // (its thickness follows the layer's Size from here on)
    if (homes) {
      const L = homes[j], n = viewsOf(L).length, clean = !dirty.has(L.id);
      L.strokes.push(...p.strokes.map(t => isMask(t) ? t : { ...t, bs: L.params.size }));
      if (clean) for (const V of viewsOf(L).slice(n)) dirty.add(V.id); else dirty.add(L.id);
      for (const V of viewsOf(L)) fieldOf(V);
      return;
    }
    const L = newLayer(p.brush, p.params);
    L.seed = p.seed; L.strokes = p.strokes; doc.layers.push(L); dirty.add(L.id);
    if (!activeLayer()) { doc.active = L.id; ui.brush = L.brush; }
  }));
  stm.shown = false; ghostAt();
  $('#empty').classList.add('off');
  renderLayers(); request();
}

/* The book in the settings: your stamps, newest first, then your letters. */
const strip = h('div', { class: 'stbook', role: 'group', 'aria-label': 'Stamps' });
strip.addEventListener('scroll', () => { if (strip.isConnected) stm.scroll = strip.scrollLeft; });
const lettersKept = () => [...new Set([...Object.keys(chars), ...Object.keys(book.letters)])].sort().flatMap(ch => {
  const all = [...(chars[ch] ? [chars[ch]] : []), ...keptOf(ch)];
  return all.filter((v, i) => !all.slice(0, i).some(o => sameVersion(o, v)));
});
const isHeld = it => !!stm.item && (it.id ? it.id === stm.item.id : !!stm.item.v && it.v.st.lt.ch === stm.item.v.st.lt.ch && sameVersion(it.v, stm.item.v));
function fillStrip() {
  if (ui.tool !== 'stamp') return;
  const cell = (it, title, pic, x) => { const b = h('button', { type: 'button', class: 'st', 'data-tip': title, 'aria-label': title, 'aria-pressed': String(isHeld(it)), onclick: () => { if (isHeld(it)) return; inHand(it); renderSettings(false); } }, ...pic); b._it = it; return h('span', { class: 'v' }, b, x); };
  const stamps = book.stamps.map((s, i) => cell({ id: s.id }, `Stamp ${book.stamps.length - i}`, [h('img', { src: s.thumb, alt: '', draggable: 'false' })],
    h('button', { type: 'button', class: 'x', title: 'Delete this stamp', 'aria-label': 'Delete this stamp', html: '<svg viewBox="0 0 8 8" aria-hidden="true"><path stroke-width="1.3" d="M1.5 1.5l5 5M6.5 1.5l-5 5"/></svg>', onclick: () => deleteStamp(s) })));
  const letters = lettersKept().map(v => { const c = cell({ v }, `Your ${v.st.lt.ch}, in the brush you're on`, [], null); c.firstChild.innerHTML = versionThumb(v.st.lt.ch, v); return c; });
  strip.replaceChildren(...stamps, ...(stamps.length && letters.length ? [h('span', { class: 'csep' })] : []), ...letters);
  if (!!strip.childElementCount !== strip.isConnected) renderSettings(false);
  strip.scrollLeft = stm.scroll;
}
function markStrip() { $$('.st', strip).forEach(b => b.setAttribute('aria-pressed', String(isHeld(b._it)))); }
function deleteStamp(s) {
  const i = book.stamps.findIndex(o => o.id === s.id);
  editBook(b => ({ ...b, stamps: b.stamps.filter(o => o.id !== s.id) }));
  if (stm.item && stm.item.id === s.id) { const n = book.stamps[Math.min(i, book.stamps.length - 1)]; inHand(n ? { id: n.id } : null); }
  toast('Stamp deleted', { label: 'Undo', fn: () => { editBook(b => b.stamps.some(o => o.id === s.id) ? b : { ...b, stamps: [...b.stamps.slice(0, i), s, ...b.stamps.slice(i)] }); inHand({ id: s.id }); } });
}
function stampOn() {
  if (!stampNow()) { const v = !book.stamps.length && lettersKept()[0]; inHand(book.stamps.length ? { id: book.stamps[0].id } : v ? { v } : null); }
}
function stampSettings() {
  if (!book.stamps.length && !lettersKept().length) return { main: [[h('span', { class: 'chint' }, 'No stamps yet. Select something, then press Stamp'), h('button', { type: 'button', class: 'cbtn', onclick: () => setTool('lasso') }, 'Select')]] };
  requestAnimationFrame(() => { strip.scrollLeft = stm.scroll; });
  const K = stm.item && stm.item.v ? look(() => null) : null;      // a stamp keeps its look; a kept letter takes the brush's
  return { key: [
    slider({ label: 'Size', min: 20, max: 400, step: 1, suf: '%', hist: false, get: () => stm.k, set: v => changeStamp({ k: v }) }),
    slider({ label: 'Angle', min: -180, max: 180, step: TURN_FINE, hist: false, fmt: v => +v.toFixed(1) + '°', title: 'Q and E turn it 15°, with ⇧ half a degree', get: () => stm.a, set: v => changeStamp({ a: v }) }), ...(K ? [K.presets, K.color] : [])],
    main: [[strip, isTouchUI ? null : h('span', { class: 'chint keys', html: '<kbd>Q</kbd> <kbd>E</kbd> turn' })]],
    more: K ? [K.finish, K.form, K.light] : [] };
}
