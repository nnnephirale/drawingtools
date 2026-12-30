/* ════════════════════════════════════════════════════════════════════
   letter pieces: selected clay added to a letter
   ════════════════════════════════════════════════════════════════════ */
/* With clay selected and a word in the drawing, Select offers "Add to A": the clay becomes part of that letter, as if
   it had been drawn on it (st.of), so it moves, scales and is versioned with it. A stroke taken whole from the word's
   own layer stays the stroke it was. Anything else (part of a stroke, part of another letter, clay from another layer)
   is kept as its stamps, exactly as they stood: st.shape 'piece', whose pts are x, y, radius, then the length of line
   the stamp stands for, or the weight of a single dab; st.bs is the brush size they were taken at, so Size still works. */
const DAB = .45;       // a stamp heavier than this (of one full body) is a dab, lighter is one of a line's
function pieceStamps(st, P, out, minSig) {
  const mask = isMask(st), A = mask ? ERASE_A : mergeA(P.merge), k = (mask ? st.size : P.size) / st.bs, p = st.pts, sigK = 1 / Math.sqrt(2 * Math.log(A));
  for (let i = 0; i < p.length; i += 5) {
    const x = p[i], y = p[i + 1], r = Math.max(.05, p[i + 2] * k), len = p[i + 3], sg = Math.max(r * sigK, minSig);
    if (!len) { out.p(x, y, sg, A * p[i + 4], r); continue; }
    // made thinner than it was, a line's stamps would come apart: fill in towards the one before
    const run = i && p[i - 2] ? Math.hypot(x - p[i - 5], y - p[i - 4]) : 0, n = run && run < len * 1.6 ? Math.max(1, Math.ceil(run / Math.max(.3, .85 * sg))) : 1;
    for (let j = 0; j < n; j++) out.p(lerp(x, p[i - 5], j / n) || x, lerp(y, p[i - 4], j / n) || y, sg, A * len / n / (SQ2PI * sg), r);
  }
}
// stamps a (x, y, sigma, weight, r, …) of stroke st in layer L, as a stroke of layer to
function asPiece(L, st, a, to, d) {
  if (st.fill) return shapePiece(L, st, d || [0, 0], to);
  const mask = isMask(st), A = mask ? ERASE_A : mergeA(L.params.merge), k = seenScale(L) / seenScale(to), pts = [];
  for (let i = 0; i < a.length; i += 5) {
    const [x, y] = L === to ? [a[i], a[i + 1]] : onto(to, ...seen(L, a[i], a[i + 1])), w = a[i + 3] / A, line = Math.abs(w) < DAB;
    pts.push(x, y, a[i + 4] * k, line ? w * SQ2PI * a[i + 2] * k : 0, line ? 0 : w);
  }
  const n = { id: uid(), seed: Math.random() * 1000, sym: 'off', erase: !!st.erase, hasP: false, hasT: false, shape: 'piece', pts };
  for (const key of ['mod', 'k', 'stack', 'lv', 'grp']) if (st[key]) n[key] = st[key];
  if (mask) n.size = st.size * k;
  n.bs = mask ? n.size : to.params.size;      // (radii are in the new layer's px at the size it has now)
  return n;
}

// what the selection holds of a layer, stroke by stroke: its stamps there now, whether that's all of it, how far it went.
// wide: how far past its radius a mask's stamp is still taken (its soft edge)
function picked(L, wide = 1) {
  const op = sel.ops.get(L.id), live = liveOp(L, op), j = live ? L.ops.length - 1 : -1, poly = live ? null : mapPts(sel.poly, (x, y) => onto(L, x, y)), out = [];
  const moves = L.ops && L.ops.length ? L.ops : null, tree = opTree(), ways = new Set(), b = [Infinity, Infinity, -Infinity, -Infinity];
  L.strokes.forEach((st, i) => {
    if (isMask(st)) return;
    PIECE.reset(); strokeStamps(st, L.params, PIECE, doc.w, doc.h, .7 / (T.S || 1));
    const was = PIECE.a.slice(0, PIECE.n), lab = moves ? placeStamps(L, i, PIECE, 0, tree) : null, a = PIECE.a, got = [];
    let whole = true, d = null;
    const all = st.fill && !live && mostIn(poly, a, 0, PIECE.n);
    for (let k = 0, q = 0; k < PIECE.n; k += 5, q++) {
      if (lab && lab[q] === -2 || !(live ? lab[q] === j : st.fill ? all : inPoly(poly, a[k], a[k + 1]))) { whole = false; continue; }
      const dx = a[k] - was[k], dy = a[k + 1] - was[k + 1];
      if (!d) d = [dx, dy]; else if (Math.hypot(dx - d[0], dy - d[1]) > .01) whole = false;
      got.push(a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4]);
      ways.add(lab ? lab.way[q] : 0);
      const r = a[k + 4]; b[0] = Math.min(b[0], a[k] - r); b[1] = Math.min(b[1], a[k + 1] - r); b[2] = Math.max(b[2], a[k] + r); b[3] = Math.max(b[3], a[k + 1] + r);
    }
    if (got.length) out.push({ L, st, i, a: got, whole, d });
  });
  // the masks on that clay, wherever the lasso went: whatever of them reaches it, carried as far as it was
  if (out.length) L.strokes.forEach((st, i) => {
    if (!isMask(st) || (st.grp && !out.some(p => inGroup(p.st.grp, st.grp)))) return;
    PIECE.reset(); strokeStamps(st, L.params, PIECE, doc.w, doc.h, .7 / (T.S || 1));
    const a = PIECE.a, got = [], seenAt = new Set();
    for (const w of ways) {
      const [dx, dy] = moves ? carriedBy(moves, tree.ways[w], i) : [0, 0], at = dx + ',' + dy;
      if (seenAt.has(at)) continue; seenAt.add(at);
      if (st.fill) { out.push({ L, st, i, a: PIECE.a.slice(0, PIECE.n), whole: false, d: [dx, dy] }); continue; }
      for (let k = 0; k < PIECE.n; k += 5) {
        const x = a[k] + dx, y = a[k + 1] + dy, r = a[k + 4], e = r * wide;
        if (x + e > b[0] && x - e < b[2] && y + e > b[1] && y - e < b[3]) got.push(x, y, a[k + 2], a[k + 3], r);
      }
    }
    if (got.length) out.push({ L, st, i, a: got, whole: false, d: null });
  });
  out.sort((p, q) => p.i - q.i);
  return { list: out, moved: !!live && Math.hypot(op.dx, op.dy) > .01, op: live ? op : null };
}
/* What would go, and to which letter: the one the clay overlaps most, or else the nearest. A loose circle round a
   piece lying on a word also catches bits of its letters; those stay, unless the selection has been moved or holds
   nothing else. Clay that is only letters is offered to another letter once it lies on it. */
function letterPlan() {
  if (!sel.poly || !doc.layers.some(L => L.visible && L.text && L.strokes.some(s => s.lt))) return null;
  const from = sel.layers.map(layerById).filter(L => L && !L.params.slab).map(L => ({ L, ...picked(L) })), all = from.flatMap(f => f.list);
  const loose = all.some(p => !isMask(p.st) && !letterId(p.st)), moved = from.some(f => f.moved);
  for (const f of from) if (loose && !moved) { f.list = f.list.filter(p => !letterId(p.st)); if (f.list.every(p => isMask(p.st))) f.list = []; }
  const clay = from.flatMap(f => f.list).filter(p => !isMask(p.st)), P = [];
  if (!clay.length) return null;
  for (const p of clay) for (let i = 0, lx = 1e9, ly = 1e9; i < p.a.length; i += 5) {
    const r = p.a[i + 4]; if (Math.hypot(p.a[i] - lx, p.a[i + 1] - ly) < Math.max(2, r * .5)) continue;
    lx = p.a[i]; ly = p.a[i + 1]; P.push(...seen(p.L, lx, ly), r * seenScale(p.L));
  }
  let best = null;
  for (const L of doc.layers) if (L.visible && L.text) L.strokes.forEach((st, i) => {
    if (!st.lt || all.some(p => p.st === st && p.whole && p.L === L) || clay.every(p => p.L === L && letterId(p.st) === st.lt.i)) return;
    let near = Infinity, over = 0;
    for (const [x, y, r] of placedPts(L, i)) for (let k = 0; k < P.length; k += 3) { const d = Math.hypot(P[k] - x, P[k + 1] - y) - r - P[k + 2]; if (d < near) near = d; if (d < 0) over++; }
    if (!isFinite(near) || (!loose && !over)) return;
    if (!best || over > best.over || (over === best.over && near < best.near)) best = { L, i: st.lt.i, st, ch: st.lt.ch, over, near };
  });
  return best && { ...best, from, moved };
}
// a letter's strokes: itself, or, for one with a drawn shape, what's on it
const clayOf = (L, st) => st.lt.own ? L.strokes.filter(o => o.of === st.lt.i && !isMask(o)) : [st];
function placedPts(L, i) {
  const k = seenScale(L), out = [];
  for (const s of clayOf(L, L.strokes[i])) { const p = thinStamps(L, L.strokes.indexOf(s), PIECE); for (let j = 0; j < p.length; j += 4) out.push([...seen(L, p[j], p[j + 1]), p[j + 2] * k]); }
  return out;
}
// an eraser's cut, made in the stamps themselves: a stamp it reaches into draws back to the biggest
// round that fits beside the cut, so a trimmed edge stays trimmed, and one with no room left goes
function cutWith(a, e) {
  const out = [];
  for (let i = 0; i < a.length; i += 5) {
    let [x, y, sg, w, r] = a.slice(i, i + 5), gone = false;
    const r0 = r;
    for (let n = 0; n < 9 && !gone; n++) {
      let deep = r * .02, m = -1, far = 0;
      for (let j = 0; j < e.length; j += 5) { const d = Math.hypot(x - e[j], y - e[j + 1]), over = e[j + 4] + r - d; if (over > deep) { deep = over; m = j; far = d; } }
      if (m < 0) break;
      if (far < .001 || deep / 2 > r * .95 || n === 8 && deep > r0 * .15) { gone = true; break; }
      x += (x - e[m]) / far * deep / 2; y += (y - e[m + 1]) / far * deep / 2; r -= deep / 2;
    }
    const k = r / r0;
    if (!gone && k > .1) out.push(x, y, sg * k, k < 1 && w < 1 ? w / k : w, r);
  }
  return out;
}
function addToLetter() {
  const plan = letterPlan();
  if (!plan) return;
  const { L: to, i: id, ch } = plan;
  mutate(() => {
    const add = [];
    for (const f of plan.from) {
      const { L, list, moved, op } = f;
      if (!list.length) continue;
      const own = p => L === to && p.whole && !p.st.lt && (!p.st.sym || p.st.sym === 'off');
      // nothing cut or moved, all in the word's own layer: they only change hands, in their place
      if (!moved && !(L.ops && L.ops.length) && list.every(p => own(p) || isMask(p.st) && L === to)) {
        const go = new Set(list.filter(p => own(p) || !letterId(p.st)).map(p => p.st));      // (its cuts go with it)
        L.strokes = L.strokes.map(s => go.has(s) ? { ...s, of: id } : s);
        continue;
      }
      let out = [];
      for (const p of list) {
        if (p.st.erase) { for (const o of out) if (inGroup(o.st.grp, p.st.grp)) { const a = cutWith(o.a, p.a); if (a.length < o.a.length || a.some((v, i) => v !== o.a[i])) { o.a = a; o.cut = true; } } continue; }
        out.push({ ...p });
      }
      for (const o of out) if (o.a.length) add.push(own(o) && !o.cut ? { ...carry(o.st, 0, 0, ...o.d) } : asPiece(L, o.st, o.a, to));
      // what went leaves its old place: whole strokes for good, the rest by a cut that touches only them
      const gone = new Set(list.filter(p => p.whole && !p.st.lt).map(p => p.st)), part = list.filter(p => !gone.has(p.st)).map(p => p.st.id);
      let ops = (L.ops || []).slice();
      if (op) ops.pop();
      if (part.length) ops.push(op ? { ...op, del: true } : { at: L.strokes.length, poly: mapPts(sel.poly, (x, y) => onto(L, x, y)), dx: 0, dy: 0, del: true, only: part });
      L.ops = ops.map(o => ({ ...o, at: o.at - L.strokes.slice(0, o.at).filter(s => gone.has(s)).length })).filter(o => o.at > 0);
      L.strokes = L.strokes.filter(s => !gone.has(s));
      dirty.add(L.id);
      if (L !== to) settleMoves(L);
    }
    settleMoves(to);
    to.strokes = [...to.strokes, ...add.map(s => ({ ...s, of: id }))];
    dropPref(to, id); dirty.add(to.id);
    // a layer that gave everything it had goes
    doc.layers = doc.layers.filter(L => L === to || !plan.from.some(f => f.L === L && f.list.length) || L.strokes.some(s => !isMask(s)) || (L.text && L.text.str));
    doc.active = to.id; ui.brush = to.brush;
  });
  dropSel(); gcTargets(); afterChange();
  toast(`Added to ${ch}`, { label: 'Undo', fn: undo });
}

/* Use as. Selected clay becomes how a character is typed: chars = { ch: version }, a version (57-letters) whose letter
   lays no rope of its own (lt.own) and whose clay is all on it. It's stood on the baseline at the height that character
   has, and each of its strokes is as thick as the word's rope, whatever size it was drawn at (evenOut). Kept in this
   browser for every drawing, and in each drawing that uses it by the letters themselves; undo takes it back. */
const CHARS = 'slip-metal.chars';
let chars = {};
try { if (!isLab) chars = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(CHARS) || '{}') || {}).map(([c, v]) => [c, evenVersion(v)])); } catch (_) {}
// a drawn character's strokes at the rope's thickness: st.bs is the width most of the stroke has. One that is only a
// dab has no width along it, so it goes by the others'. Thin places stay thin; a slow stretch swells a little at most;
// and a pool, where the pen was held, stays as big against the letter as it was drawn (from the rope's own
// width to half as much again), or making the line thicker would blow it up into a ball. u: px of the drawing to a hundredth of its height
function evenOut(on, u) {
  const wide = list => {
    const r = [];
    for (const s of list) if (s.shape === 'piece' && !isMask(s)) for (let i = 0; i < s.pts.length; i += 5) if (s.pts[i + 3] > 0) r.push([s.pts[i + 2], s.pts[i + 3]]);
    r.sort((a, b) => a[0] - b[0]);
    let left = r.reduce((n, v) => n + v[1], 0) / 2;
    for (const [w, l] of r) if ((left -= l) <= 0) return w * 2;
    return 0;
  };
  const all = wide(on);
  return on.map(s => { const w = s.shape === 'piece' && !isMask(s) && (wide([s]) || all); if (!w) return s;
    const pts = s.pts.slice(), rope = w / 2, k = u || s.bs / 15;
    for (let i = 0; i < pts.length; i += 5) {
      if (pts[i + 3]) { pts[i + 2] = Math.min(pts[i + 2], rope * 1.12); continue; }
      const big = clamp(pts[i + 2] / k / 7.5, 1.08, 1.5), wf = pts[i + 4];
      pts[i + 2] = r3(Math.min(pts[i + 2] / rope, big) * rope);
      if (wf > 1) pts[i + 4] = r3(1 + (wf - 1) * clamp((big - 1.1) / 1.5, 0, 1));
    }
    return { ...s, pts, bs: w };
  });
}
// drawn characters made before that kept the thickness they were drawn at
function evenVersion(v) { return v && v.st.lt.own && v.st.lt.own.even !== 2 ? { st: { ...v.st, lt: { ...v.st.lt, own: { ...v.st.lt.own, even: 2 } } }, on: evenOut(v.on, v.st.lt.own.even && v.st.lt.s / 100) } : v; }
function evenLayer(L) {
  if (!L.text) return L;
  const swap = new Map();
  for (const st of L.strokes) if (st.lt && st.lt.own && st.lt.own.even !== 2) { const on = L.strokes.filter(s => s.of === st.lt.i), v = evenVersion({ st, on }); swap.set(st, v.st); on.forEach((s, i) => swap.set(s, v.on[i])); }
  const each = (o, f) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)])), { shapes, pref } = L.text;
  return { ...L, strokes: L.strokes.map(s => swap.get(s) || s), text: { ...L.text, ...(shapes ? { shapes: each(shapes, v => [].concat(v).map(evenVersion)) } : {}), ...(pref ? { pref: each(pref, evenVersion) } : {}) } };
}
function setChars(c) {
  if (!c || c === chars) return;
  chars = c;
  if (isLab) return;
  try { localStorage.setItem(CHARS, JSON.stringify(c)); } catch (_) { toast('No room to keep that shape for other drawings'); }
}
function shapeFrom(ch) {
  let on = [];
  const from = sel.layers.map(layerById).filter(L => L && L.visible && !L.params.slab).map(L => ({ L, list: picked(L).list })).filter(f => f.list.some(p => !isMask(p.st)));
  const to = { params: { size: 100, merge: 0 } }, b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { L, list } of from) {
    let out = [];
    for (const p of list) {      // cuts are made in the clay itself, so they keep their fit when its thickness is evened out
      if (p.st.erase) { for (const o of out) if (inGroup(o.st.grp, p.st.grp)) o.a = cutWith(o.a, p.a); } else out.push({ ...p });
    }
    for (const o of out) if (o.a.length) on.push(asPiece(L, o.st, o.a, to));
  }
  for (const s of on) {
    delete s.grp;
    s.pts = s.pts.map(r3);
    if (!isMask(s)) for (let i = 0; i < s.pts.length; i += 5) { const x = s.pts[i], y = s.pts[i + 1]; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }      // the line down its middle, as glyphs are measured
  }
  if (!on.length) return null;
  const g = glyphOf(ch), ys = g ? g.paths.flatMap(p => p.Y) : [-100, 0], y0 = Math.min(...ys), y1 = Math.max(...ys), w = Math.max(1, b[2] - b[0]), hh = Math.max(1, b[3] - b[1]);
  const flat = y1 - y0 < 25, u = flat ? w / Math.max(15, g.maxx - g.minx) : hh / (y1 - y0);      // a dash or a dot goes by its width
  const y = flat ? (b[1] + b[3]) / 2 - (y0 + y1) / 2 * u : b[3] - y1 * u, half = hh / u / 2;
  const own = { maxx: w / u, even: 2, y0: flat ? (y0 + y1) / 2 - half : y0, y1: flat ? (y0 + y1) / 2 + half : y1 }, id = uid();
  on = evenOut(on, u).map(s => ({ ...s, of: id }));
  return { st: letterStroke({ i: id, ch, x: b[0], y, s: u * 100, own }), on };
}
function useAs(ch) {
  const v = sel.poly && shapeFrom(ch);
  if (!v) return;
  let n = 0;
  mutate(() => {
    const was = chars[ch];
    setChars({ ...chars, [ch]: v });
    // the ones already typed take it too, but not one that was edited by hand
    for (const L of doc.layers) if (L.text) {
      const ids = L.strokes.filter(s => s.lt && s.lt.ch === ch && !s.lt.cut).filter(s => { const w = versionOf(L, s); return !w || (was && sameVersion(w, was)); }).map(s => s.lt.i);
      for (const id of ids) { wearVersion(L, id, v); n++; }
      if (L.text.pref) { const { [ch]: _, ...pref } = L.text.pref; L.text = { ...L.text, pref }; }
    }
  });
  dropSel(); afterChange();
  toast(n ? `${ch} is now your drawing` : `Type ${ch} in Letters to use it`, { label: 'Undo', fn: undo });
}
function useAsField() {
  const f = h('input', { type: 'text', class: 'chfield', placeholder: 'A', maxlength: '4', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'Character to use it as' });
  f.addEventListener('input', e => { const c = !e.isComposing && [...f.value.normalize('NFC').trim()][0]; if (c) { f.blur(); useAs(c); } });
  f.addEventListener('compositionend', () => f.dispatchEvent(new Event('input')));
  f.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); f.blur(); } });
  return h('label', { class: 'cbtn act', title: 'Makes the selection your own letter, number or symbol: type the character here, and Letters uses this shape for it' }, 'Use as', f);
}
