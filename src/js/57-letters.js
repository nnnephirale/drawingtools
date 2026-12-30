/* ════════════════════════════════════════════════════════════════════
   letters: typed words that become clay
   ════════════════════════════════════════════════════════════════════ */
/* Each letter is one stroke of its layer (st.lt), so everything that works on strokes works on it: every material
   and slider, Erase, Flatten, Roll, Select, 3D, export, undo. lt = { i: its own id, ch, x, y: where its
   baseline starts (doc px), s: capital height (doc px), mv: { point: [dx, dy] } pulls, off: [dx, dy] its own
   shift }, the last two in glyph units (56-glyphs). The words live on the layer: L.text = { str, ids (one per
   character, null for a space), x, y: the block's centre, s, auto: sized to the window until Height is used }.
   lt.own = { maxx, y0, y1 }: the character has a drawn shape of its own (58-letter-pieces, "Use as"). It lays no rope;
   all its clay is what's on it, and own is the room that takes, in glyph units.
   A stroke drawn from a letter carries that letter's id (st.of) and goes where it goes. */
const LINE_H = 150, GAP = 14, SPACE = 42;
const letterId = st => st.lt ? st.lt.i : st.of;
const pulled = lt => !!(lt.mv && Object.keys(lt.mv).length) || !!lt.off || !!lt.own;
const roomOf = (ch, own) => own ? { minx: 0, maxx: own.maxx } : glyphOf(ch);

/* The letter's parts as they now stand, in doc px: samples, and how much the rope is thinned at each. Between two
   points the pull fades as a power of the distance, so one pulled point draws the line out to a thorn with hollow
   sides; clay stretched further than it was gets thinner. */
function letterPaths(lt) {
  if (lt.own) { const [x, y] = origin(lt), u = lt.s / 100, o = lt.own; return [{ X: [x, x + o.maxx * u], Y: [y + o.y0 * u, y + o.y1 * u], K: [1, 1], closed: false }]; }      // just its corners
  const g = glyphOf(lt.ch), mv = lt.mv || {}, u = lt.s / 100, ox = lt.x + (lt.off ? lt.off[0] * u : 0), oy = lt.y + (lt.off ? lt.off[1] * u : 0);
  return g.paths.map(p => {
    const n = p.X.length, X = p.X.slice(), Y = p.Y.slice(), K = new Array(n).fill(1);
    if (p.id.some(id => mv[id])) {
      const m = p.at.length, total = p.S[n - 1];
      const seg = (ia, ib, a, b, wrap) => {              // samples from point a to point b
        const da = mv[p.id[ia]] || [0, 0], db = mv[p.id[ib]] || [0, 0], dx = da[0] - db[0], dy = da[1] - db[1], D = Math.hypot(dx, dy);
        const e = D ? (Math.hypot(...da) - Math.hypot(...db)) / D : 0, sa = p.S[a], len = Math.max(1e-6, (wrap ? total + p.S[b] : p.S[b]) - sa);
        const put = (j, s) => { const v = clamp((s - sa) / len, 0, 1), w = e >= 0 ? Math.pow(1 - v, 1 + .8 * e) : 1 - Math.pow(v, 1 - .8 * e); X[j] = p.X[j] + db[0] + dx * w; Y[j] = p.Y[j] + db[1] + dy * w; };
        if (!wrap) for (let j = a; j <= b; j++) put(j, p.S[j]);
        else { for (let j = a; j < n; j++) put(j, p.S[j]); for (let j = 0; j <= b; j++) put(j, total + p.S[j]); }
      };
      if (m === 1) { const d = mv[p.id[0]]; for (let j = 0; j < n; j++) { X[j] += d[0]; Y[j] += d[1]; } }
      for (let q = 0; q < m - 1; q++) seg(q, q + 1, p.at[q], p.at[q + 1]);
      if (p.closed && m > 1) seg(m - 1, 0, p.at[m - 1], p.at[0], true);
      const S = [0];
      for (let j = 1; j < n; j++) S.push(S[j - 1] + Math.hypot(X[j] - X[j - 1], Y[j] - Y[j - 1]));
      const W = 3;
      for (let j = 0; j < n; j++) { const a = Math.max(0, j - W), b = Math.min(n - 1, j + W), l = p.S[b] - p.S[a]; if (l > 1e-6) K[j] = clamp(Math.pow((S[b] - S[a]) / l, -.6), .16, 1); }
    }
    for (let j = 0; j < n; j++) { X[j] = ox + X[j] * u; Y[j] = oy + Y[j] * u; }
    return { X, Y, K, closed: p.closed };
  });
}
/* A letter's stamps. Where one part meets another it lays only what the earlier part leaves missing, so a T's
   stem runs into its bar without a lump (the same idea as joins, 27-piles, worked out here from the lines). */
const letterMemo = new WeakMap();
function letterStamps(st, P, out, W, H, minSig) {
  if (st.lt.own) return;
  const key = [P.size, P.merge, P.vary, P.end, P.taper, minSig].join('|');
  let c = letterMemo.get(st);
  if (!c || c.key !== key) { const b = new FBuf(1 << 11); layLetter(st, P, b, minSig); letterMemo.set(st, c = { key, a: b.a.slice(0, b.n) }); }
  for (let i = 0; i < c.a.length; i += 5) out.p(c.a[i], c.a[i + 1], c.a[i + 2], c.a[i + 3], c.a[i + 4]);
}
function layLetter(st, P, out, minSig) {
  const A = mergeA(P.merge), base = P.size * .5, sigK = 1 / Math.sqrt(2 * Math.log(A)), seed = st.seed || 0;
  const paths = letterPaths(st.lt), ns1 = 1 / (base * 3 + 10);
  // how much of a full body the parts in ps already lay at a point
  const under = (ps, x, y) => {
    let m = 0;
    for (const p of ps) for (let j = 0; j < p.X.length; j++) {
      const sg = base * p.K[j] * sigK, dx = x - p.X[j], dy = y - p.Y[j], q = (dx * dx + dy * dy) / (2 * sg * sg);
      if (q < 6) m = Math.max(m, Math.exp(-q));
    }
    return m;
  };
  paths.forEach((p, k) => {
    const n = p.X.length, before = paths.slice(0, k), others = paths.filter(o => o !== p), S = [0];
    for (let j = 1; j < n; j++) S.push(S[j - 1] + Math.hypot(p.X[j] - p.X[j - 1], p.Y[j] - p.Y[j - 1]));
    const L = S[n - 1], dot = (x, y, r, wf) => out.p(x, y, Math.max(r * sigK, minSig), A * wf, r);
    if (L < .75) { dot(p.X[0], p.Y[0], base * 1.25, 1); return; }
    const free = p.closed ? [false, false] : [0, n - 1].map(j => under(others, p.X[j], p.Y[j]) < .5);
    const wl = P.end === 'wedge' ? Math.min(P.taper * base * 3.2, L * .5) : 0;
    const spc = p.closed ? L / Math.max(6, Math.round(L / Math.max(.3, .7 * Math.max(base * sigK, minSig)))) : 0;
    for (let next = 0, j = 1; next <= L + 1e-6;) {
      while (j < n - 1 && S[j] < next) j++;
      const f = S[j] > S[j - 1] ? clamp((next - S[j - 1]) / (S[j] - S[j - 1]), 0, 1) : 0, x = lerp(p.X[j - 1], p.X[j], f), y = lerp(p.Y[j - 1], p.Y[j], f);
      let r = base * lerp(p.K[j - 1], p.K[j], f);
      if (P.vary) r *= 1 + P.vary * .35 * noise1(seed + k * 3.1, (p.closed ? Math.min(next, L - next) : next) * ns1);
      if (wl) r *= .04 + .96 * Math.min(free[0] ? sstep(0, 1, next / wl) : 1, free[1] ? sstep(0, 1, (L - next) / wl) : 1);
      r = Math.max(.05, r);
      const sg = Math.max(r * sigK, minSig);
      let sp = Math.max(.3, .7 * sg);
      if (spc) { sp = spc / Math.max(1, Math.round(spc / sp)); if (next > L - sp * .5) break; }      // round a ring evenly, its last stamp clear of its first
      const w = before.length ? 1 - under(before, x, y) : 1;
      if (w > .01) out.p(x, y, sg, A * sp / (SQ2PI * sg) * w, r);
      next += sp;
    }
    if (P.end === 'drop') [0, n - 1].forEach((j, e) => { if (free[e]) dot(p.X[j], p.Y[j], base * p.K[j] * 1.05, .55); });
  });
}
// the letter as a stroke; pts is its line, thinned, for everything that asks a stroke where it runs
function letterStroke(lt, more) {
  const pts = [];
  for (const p of letterPaths(lt)) for (let j = 0; j < p.X.length; j += j + 4 < p.X.length ? 4 : Math.max(1, p.X.length - 1 - j)) pts.push(p.X[j], p.Y[j], .5, 0, 1);
  return { id: uid(), seed: Math.random() * 1000, sym: 'off', erase: false, hasP: false, hasT: false, shape: 'letter', ...more, lt, pts };
}
// a drawn stroke moved with its letter: from (ox, oy) to (nx, ny), f times the size, joins and all
function carry(st, ox, oy, nx, ny, f = 1) {
  const xy = a => a.map((v, i) => i % 2 ? (v - oy) * f + ny : (v - ox) * f + nx), n = { ...st, pts: st.pts.slice() }, piece = st.shape === 'piece';
  for (let i = 0; i < n.pts.length; i += 5) { n.pts[i] = (n.pts[i] - ox) * f + nx; n.pts[i + 1] = (n.pts[i + 1] - oy) * f + ny; if (piece) n.pts[i + 3] *= f; }
  for (const k of ['jp0', 'jp1']) if (n[k]) n[k] = xy(n[k]);
  if (f !== 1) {
    for (const k of ['j0', 'j1', 'je0', 'je1', 'jr0', 'jr1', 'size']) if (n[k]) n[k] *= f;
    for (const k of ['jo0', 'jo1']) if (n[k]) n[k] = n[k].map(v => v * f);
    for (const k of ['jw0', 'jw1']) if (n[k]) { const w = n[k]; n[k] = Array.from({ length: Math.max(2, Math.ceil(w.length * f)) }, (_, i) => { const q = i / f, j = Math.floor(q); return j >= w.length - 1 ? w[w.length - 1] : lerp(w[j], w[j + 1], q - j); }); }
  }
  return n;
}
const origin = lt => { const u = lt.s / 100, o = lt.off || [0, 0]; return [lt.x + o[0] * u, lt.y + o[1] * u]; };
// a stroke just drawn on a letter, or on something already drawn on one, belongs to it from now on
function attach(L, st) {
  if (!L.text || !L.strokes.some(s => s.lt)) return;
  const n = st.pts.length / 5, order = [0, n - 1];
  for (let i = 1; i < n - 1; i += Math.max(1, Math.floor(n / 40))) order.push(i);
  // (an eraser trimming an edge runs beside the letter, so it goes by its width too)
  for (const pad of isMask(st) ? [0, st.size * .5] : [0]) for (const i of order) { const k = strokeAt(L, st.pts[i * 5], st.pts[i * 5 + 1], pad); if (k >= 0 && letterId(L.strokes[k])) { st.of = letterId(L.strokes[k]); dropPref(L, st.of); return; } }
}

/* An eraser drawn over several letters is parted between them, each part belonging to the letter it cuts, so every one
   of them is an edited letter and keeps its own cut wherever it goes. The parting falls midway between two letters. */
function eraserParts(L, st) {
  if (!st.erase || st.fill || (st.sym && st.sym !== 'off') || !L.text || st.pts.length < 10) return [st];
  const p = st.pts, at = [], mix = (i, f) => [0, 1, 2, 3, 4].map(k => lerp(p[i * 5 + k], p[Math.min(p.length - 5, i * 5 + 5) + k], f));
  const whose = (x, y) => { for (const pad of [0, .25, .5]) { const k = strokeAt(L, x, y, st.size * pad), id = k >= 0 && letterId(L.strokes[k]); if (id) return id; } return null; };
  for (let i = 0; i < p.length / 5; i++) {      // (looked at between samples too: a quick sweep has them far apart)
    const n = i * 5 + 5 < p.length ? Math.max(1, Math.ceil(Math.hypot(p[i * 5 + 5] - p[i * 5], p[i * 5 + 6] - p[i * 5 + 1]) / Math.max(2, st.size * .35))) : 1;
    for (let j = 0; j < n; j++) { const q = mix(i, j / n), id = whose(q[0], q[1]); if (id) at.push([i + j / n, id]); }
  }
  const cuts = [];
  for (let k = 1; k < at.length; k++) if (at[k][1] !== at[k - 1][1]) cuts.push([(at[k - 1][0] + at[k][0]) / 2, at[k][1]]);
  if (!cuts.length) return [st];
  let from = 0, id = at[0][1];
  return [...cuts, [p.length / 5 - 1, null]].map(([to, next]) => {
    const pts = mix(Math.floor(from), from % 1);
    for (let i = Math.floor(from) + 1; i < to; i++) pts.push(...p.slice(i * 5, i * 5 + 5));
    pts.push(...mix(Math.floor(to), to % 1));
    const part = { ...st, id: uid(), seed: Math.random() * 1000, pts, of: id, sweep: st.id };
    dropPref(L, id); from = to; id = next;
    return part;
  });
}
// how much of a letter's clay is there once the erasers among its strokes have cut it, 0 to 1; any: stops at the first bit found
function clayLeft(L, list, id, any) {
  const stamps = list.map(s => { if (s.mod || (!s.erase && letterId(s) !== id)) return null; PIECE.reset(); strokeStamps(s, L.params, PIECE, doc.w, doc.h, .7 / (T.S || 1)); return PIECE.a.slice(0, PIECE.n); });
  let left = 0, all = 0;
  list.forEach((s, i) => {
    if (s.erase || !stamps[i]) return;
    const cuts = stamps.filter((e, j) => e && j > i && list[j].erase && !list[j].grp);
    for (let k = 0; k < stamps[i].length; k += 5) {
      let a = Array.from(stamps[i].slice(k, k + 5)); const r = a[4]; all++;
      for (const e of cuts) if (a.length) a = cutWith(a, e);
      if (a.length && a[4] > r * .36) { left++; if (any) return; }      // (a thinner sliver doesn't show)
    }
  });
  return all ? left / all : 1;
}
/* A letter with nothing left of it leaves the word, as one deleted with Select does. If it had been worked on, what it was
   before it was rubbed out is kept as one of its versions; the half-erased states on the way aren't. */
function dropErased(L) {
  if (!L.text || (L.ops && L.ops.length)) return;
  const gone = L.strokes.filter(s => s.lt && !s.lt.cut && !clayLeft(L, L.strokes, s.lt.i, true));
  if (!gone.length) return;
  const ids = new Set(gone.map(s => s.lt.i)), was = wordName(L.text.str);
  let shapes = L.text.shapes || {};
  for (const st of gone) {
    const on = L.strokes.filter(o => o.of === st.lt.i), { i: id, ch } = st.lt;
    // the sweep that finished it, all its parts, then any before it that had already taken a good deal
    for (let first = true; on.length && on[on.length - 1].erase && (first || clayLeft(L, [st, ...on], id) < .8); first = false) {
      const { sweep } = on.pop();
      while (sweep && on.length && on[on.length - 1].sweep === sweep) on.pop();
    }
    const v = on.length || Object.keys(st.lt.mv || {}).length ? { st, on } : null;
    if (v) shapes = keepVersion(shapes, v);
    if (keptOf(ch).some(o => o.by === id) || v) editBook(b => { const list = (b.letters[ch] || []).filter(o => o.by !== id), { [ch]: _, ...rest } = b.letters; if (v && !list.some(o => sameVersion(o, v))) list.push({ ...v, by: id }); return { ...b, letters: list.length ? { ...rest, [ch]: list } : rest }; });
  }
  // an eraser that was on it goes too, unless it also reaches clay that stays
  const thin = L.strokes.map((s, i) => isMask(s) ? null : thinStamps(L, i, PIECE).slice());
  L.strokes = L.strokes.flatMap((s, i) => {
    if (!ids.has(letterId(s))) return [s];
    if (!isMask(s)) return [];
    PIECE.reset(); strokeStamps(s, L.params, PIECE, doc.w, doc.h, .7 / (T.S || 1));
    const e = PIECE.a, n = PIECE.n, k = L.strokes.findIndex((o, j) => { if (j >= i || !thin[j] || ids.has(letterId(o))) return false; const t = thin[j]; for (let a = 0; a < t.length; a += 4) for (let b = 0; b < n; b += 5) if (Math.hypot(t[a] - e[b], t[a + 1] - e[b + 1]) < t[a + 2] + e[b + 4]) return true; return false; });
    if (k < 0) return [];
    const { of, ...rest } = s, to = letterId(L.strokes[k]);
    return [to ? { ...rest, of: to } : rest];
  });
  const chars = [...L.text.str], keep = chars.map((c, i) => !ids.has(L.text.ids[i])), any = L.strokes.some(s => s.lt);
  L.text = { ...L.text, str: any ? chars.filter((c, i) => keep[i]).join('') : '', ids: any ? L.text.ids.filter((c, i) => keep[i]) : [], ...(Object.keys(shapes).length ? { shapes } : {}) };
  if (L.name === was) L.name = wordName(L.text.str) || newLayer(L.brush).name;
  dirty.add(L.id); gcTargets();
}

/* Laying the words out. Letters that were there before keep their shape and what was drawn on them, and glide to
   their new places; a newly typed one takes the shape that letter was last given anywhere in the drawing, so an A
   worked on once comes back that way in every word, until another version of it is picked. A character given a drawn
   shape takes that before any edit of the plain one. */
function lastShape(ch, T) {
  if (T && T.pref && ch in T.pref) return T.pref[ch];   // the version last picked for it in these words (null: the original)
  for (const L of [...doc.layers].reverse()) for (let i = L.strokes.length - 1; i >= 0; i--) {
    const lt = L.strokes[i].lt, v = lt && lt.ch === ch && !lt.cut && versionOf(L, L.strokes[i]);
    if (v && (v.st.lt.own || !chars[ch])) return v;
  }
  if (chars[ch]) return chars[ch];
  for (const L of [...doc.layers].reverse()) { const v = savedShapes(L.text, ch); if (v.length) return v[v.length - 1]; }
  return null;
}
/* Versions. A letter's original is its glyph; an edited version is { st, on }: the letter as it was pulled and what
   was drawn on it. The ones no letter wears any more are kept with the words (L.text.shapes: { ch: [version] }), so
   nothing made is lost by typing over it, picking another version or Reset. L.text.pref is what a newly typed
   letter takes: { ch: version, or null for the original }; with no entry it takes the latest edited one. */
const savedShapes = (T, ch) => [].concat((T && T.shapes && T.shapes[ch]) || []);      // was a single version at first
function versionOf(L, st) {
  const on = L.strokes.filter(o => o.of === st.lt.i);
  return on.length || Object.keys(st.lt.mv || {}).length ? { st, on } : null;
}
function sameVersion(a, b) {
  const ma = a.st.lt.mv || {}, mb = b.st.lt.mv || {}, far = (p, q, e) => Math.hypot(p[0] - q[0], p[1] - q[1]) > e;
  if (a.on.length !== b.on.length || !a.st.lt.own !== !b.st.lt.own || [...Object.keys(ma), ...Object.keys(mb)].some(k => far(ma[k] || [0, 0], mb[k] || [0, 0], .05))) return false;
  const at = (v, o, i) => { const [x, y] = origin(v.st.lt), u = 100 / v.st.lt.s; return [(o.pts[i] - x) * u, (o.pts[i + 1] - y) * u]; };
  return a.on.every((o, k) => { const p = b.on[k]; return o.seed === p.seed && o.pts.length === p.pts.length && !far(at(a, o, 0), at(b, p, 0), .5) && !far(at(a, o, o.pts.length - 5), at(b, p, p.pts.length - 5), .5); });
}
function keepVersion(shapes, v) {
  const ch = v.st.lt.ch, had = savedShapes({ shapes }, ch);
  return had.some(o => sameVersion(o, v)) ? shapes : { ...shapes, [ch]: [...had, v] };
}
// every edited version of a letter: its own drawn shape, the kept ones, then the ones letters wear now
function versionsOf(ch) {
  const all = [...(chars[ch] ? [chars[ch]] : []), ...doc.layers.flatMap(L => savedShapes(L.text, ch))];
  for (const L of doc.layers) for (const st of L.strokes) { const v = st.lt && st.lt.ch === ch && !st.lt.cut && versionOf(L, st); if (v) all.push(v); }
  // and from other drawings (59-stickerbook); one kept of a letter that's here is that letter as it was a moment ago
  all.push(...keptOf(ch).filter(o => !doc.layers.some(L => L.strokes.some(s => s.lt && s.lt.i === o.by && !s.lt.cut))));
  return all.filter((v, i) => !all.slice(0, i).some(o => sameVersion(o, v)));
}
// what was drawn on a version, drawn again on the letter st
function wearOn(v, st) {
  const same = new Map([[v.st.id, st.id]]);
  return v.on.map(o => {
    const n = carry(o, ...origin(v.st.lt), ...origin(st.lt), st.lt.s / v.st.lt.s); n.of = st.lt.i; n.id = uid(); same.set(o.id, n.id);
    for (const k of ['jb0', 'jb1']) if (n[k]) n[k] = [same.get(n[k][0]) || n[k][0], n[k][1]];
    return n;
  });
}
// one letter put into a version (null: the original); the one it wore is kept
function wearVersion(L, id, v) {
  settleMoves(L);
  const st = L.strokes.find(s => s.lt && s.lt.i === id);
  if (!st || st.lt.cut) return;
  const was = versionOf(L, st), { mv, own, ...lt } = st.lt;
  if (!v && !glyphOf(lt.ch)) return;                  // a symbol that is only its drawn shape
  if (v && v.st.lt.mv) lt.mv = v.st.lt.mv;
  if (v && v.st.lt.own) lt.own = v.st.lt.own;
  const now = letterStroke(lt, { ...st, pts: 0 }), before = (L.ops || []).map(() => 0), left = [];
  L.strokes.forEach((s, i) => { if (s.of === id) (L.ops || []).forEach((o, k) => { if (o.at > i) before[k]++; }); else left.push(s === st ? now : s); });
  if (L.ops) L.ops = L.ops.map((o, k) => ({ ...o, at: o.at - before[k] })).filter(o => o.at > 0);
  L.strokes = [...left, ...(v ? wearOn(v, now) : [])];
  const shapes = was ? keepVersion(L.text.shapes || {}, was) : L.text.shapes;
  L.text = { ...L.text, ...(shapes ? { shapes } : {}), pref: { ...(L.text.pref || {}), [lt.ch]: v } };
  if (own !== lt.own) setText(L, L.text.str, { s: L.text.auto ? 0 : L.text.s });      // it takes more room, or less
  dirty.add(L.id); gcTargets(); request();
}
// a version thrown away, everywhere: letters wearing it go back to the original
function dropVersion(v) {
  const ch = v.st.lt.ch;
  if (chars[ch] && sameVersion(chars[ch], v)) { const { [ch]: _, ...rest } = chars; setChars(rest); }
  dropKept(v);
  for (const L of doc.layers) {
    if (!L.text) continue;
    const pick = (L.text.pref || {})[ch];
    for (const id of L.strokes.filter(s => s.lt && s.lt.ch === ch && !s.lt.cut).map(s => s.lt.i)) {
      const mine = versionOf(L, L.strokes.find(s => s.lt && s.lt.i === id));
      if (mine && sameVersion(mine, v)) wearVersion(L, id, null);
    }
    const { [ch]: _, ...rest } = L.text.shapes || {}, left = savedShapes(L.text, ch).filter(o => !sameVersion(o, v));
    L.text = { ...L.text, shapes: left.length ? { ...rest, [ch]: left } : rest };
    if (pick) L.text.pref = { ...L.text.pref, [ch]: sameVersion(pick, v) ? null : pick };
  }
}
// a letter just worked on is what the next one typed should look like
function dropPref(L, id) {
  const st = L.text && L.text.pref && L.strokes.find(s => s.lt && s.lt.i === id);
  if (st && st.lt.ch in L.text.pref) { const { [st.lt.ch]: _, ...pref } = L.text.pref; L.text = { ...L.text, pref }; }
}
// the part of the window nothing floats over, in doc px: centre and size
function openArea() {
  const R = stage.getBoundingClientRect(), right = roomRight(), below = form === 'side' ? roomBelow() + 12 : 150, k = docPerPx();
  const w = Math.max(120, R.width - right - 48), hh = Math.max(120, R.height - 72 - below), [x, y] = screenToDoc(R.left + 24 + w / 2, R.top + 72 + hh / 2);
  return { x, y, w: w * k, h: hh * k };
}
function setText(L, str, { s, plain } = {}) {
  const old = L.text || {}, chars = [...str.normalize('NFC')], was = [...(old.str || '')], ids = new Array(chars.length).fill(null);
  // the room new words have: the open part of the window, or as much as lies evenly round the point tapped
  const area = old.fit || (a => {
    if (!ltNew) return a;
    const room = (v, c, w) => Math.max(w * .45, 2 * Math.min(v - c + w / 2, c + w / 2 - v)), w = room(ltNew.x, a.x, a.w), hh = room(ltNew.y, a.y, a.h);
    return { w, h: Math.min(hh, a.h * .5), x: clamp(ltNew.x, a.x - (a.w - w) / 2, a.x + (a.w - w) / 2), y: clamp(ltNew.y, a.y - (a.h - hh) / 2, a.y + (a.h - hh) / 2) };
  })(openArea());
  const has = new Map(L.strokes.filter(t => t.lt).map(t => [t.lt.i, t]));
  let a = 0, z = 0;
  while (a < chars.length && a < was.length && chars[a] === was[a]) { ids[a] = old.ids[a]; a++; }
  while (z < chars.length - a && z < was.length - a && chars[chars.length - 1 - z] === was[was.length - 1 - z]) { ids[chars.length - 1 - z] = old.ids[was.length - 1 - z]; z++; }
  const fresh = new Map(), missing = new Set();
  chars.forEach((c, i) => {
    if (/\s/.test(c)) { ids[i] = null; return; }
    if (!glyphOf(c) && !has.get(ids[i])?.lt.own && !lastShape(c, old)?.st.lt.own) { ids[i] = null; missing.add(c); return; }
    if (!ids[i] || !has.has(ids[i])) fresh.set(ids[i] = uid(), c);
  });
  // widths in units, with room for the rope's own thickness; capitals 100 tall
  const thick = old.s ? L.params.size / old.s * 100 : 15, lines = [[]];
  chars.forEach((c, i) => {
    const l = lines[lines.length - 1];
    if (c === '\n') { lines.push([]); return; }
    const own = !ids[i] ? null : fresh.has(ids[i]) ? lastShape(c, old)?.st.lt.own : !(plain && glyphOf(c)) && has.get(ids[i]).lt.own, g = ids[i] && roomOf(c, own);
    if (!g) { l.w = (l.w || 0) + (missing.has(c) ? 0 : SPACE); return; }
    l.push([ids[i], (l.w || 0) + thick / 2 - g.minx]); l.w = (l.w || 0) + g.maxx - g.minx + thick + GAP;
  });
  const wide = Math.max(1, ...lines.map(l => (l.w || 0) - GAP)), tall = 100 + (lines.length - 1) * LINE_H;
  const auto = s ? false : old.auto !== false;
  const S = s || (auto && str.trim() ? Math.min(area.w * .88 / wide, area.h * .8 / (tall + 40), area.h * .62 / 100) * 100 : old.s || area.h * .5);
  const x = old.x ?? area.x, y = old.y ?? area.y, u = S / 100, pos = new Map();
  lines.forEach((l, n) => { for (const [id, px] of l) pos.set(id, [x + (px - (l.w - GAP) / 2) * u, y + (100 - tall / 2 + n * LINE_H) * u]); });
  const strokes = [], from = new Map();
  for (const st of L.strokes) {                       // letters first: what's drawn on them moves by the same amount
    if (!st.lt || !pos.has(st.lt.i)) continue;
    const [nx, ny] = st.lt.cut ? [st.lt.x, st.lt.y] : pos.get(st.lt.i), { mv, off, own, ...rest } = st.lt, lt = { ...(!plain ? st.lt : own && !glyphOf(st.lt.ch) ? { ...rest, own } : rest), x: nx, y: ny, s: st.lt.cut ? st.lt.s : S };
    from.set(st.lt.i, [st, lt.x === st.lt.x && lt.y === st.lt.y && lt.s === st.lt.s && !(plain && pulled(st.lt)) ? st : letterStroke(lt, { ...st, pts: 0 })]);
  }
  for (const st of L.strokes) {
    const id = letterId(st);
    if (!id) { strokes.push(st); continue; }
    const m = from.get(id);
    if (!m) continue;                                 // its letter was deleted
    if (plain && !st.lt && !m[1].lt.own) continue;
    if (st.lt || m[0] === m[1]) { strokes.push(st.lt ? m[1] : st); continue; }
    strokes.push(carry(st, ...origin(m[0].lt), ...origin(m[1].lt), m[1].lt.s / m[0].lt.s));
  }
  L.params.size = clamp(old.s ? L.params.size * S / old.s : S * .15, 2, 140);
  for (const [id, ch] of fresh) {
    const [nx, ny] = pos.get(id), src = lastShape(ch, old), lt = { i: id, ch, x: nx, y: ny, s: S };
    if (src && src.st.lt.mv) lt.mv = src.st.lt.mv;
    if (src && src.st.lt.own) lt.own = src.st.lt.own;
    const st = letterStroke(lt); strokes.push(st);
    if (src) strokes.push(...wearOn(src, st));
  }
  // a letter that was worked on and is now typed over, or reset, is kept with the words as one of its versions
  let shapes = old.shapes || {}, pref = old.pref;
  for (const [id, st] of has) if (plain || !pos.has(id)) { const v = !st.lt.cut && versionOf(L, st); if (v) shapes = keepVersion(shapes, v); }
  if (plain) pref = { ...pref, ...Object.fromEntries(Object.keys(shapes).filter(glyphOf).map(c => [c, null])), ...Object.fromEntries([...str].filter(c => chars[c] && glyphOf(c)).map(c => [c, null])) };
  L.strokes = strokes;
  if (L.ops && L.ops.length) for (const op of L.ops) op.at = Math.min(op.at, strokes.length - fresh.size);
  L.text = { str: chars.join(''), ids, x, y, s: S, auto, fit: { w: area.w, h: area.h }, ...(Object.keys(shapes).length ? { shapes } : {}), ...(pref ? { pref } : {}) };
  dirty.add(L.id); gcTargets(); request();
  if (missing.size) toast(`No shape for ${[...missing].join(' ')} yet`);
}
/* Select moves a layer's stamps, not its strokes (L.ops). A letter moved whole is put where it was moved to, so its
   points are on it and can be pulled; one deleted whole leaves the word; one cut through keeps the cut and has no
   points. The picture doesn't change. */
function settleMoves(L) {
  if (!L.text || !L.ops || !L.ops.length) return;
  const n = L.strokes.length, own = new Map(), moved = new Map(), minSig = .7 / T.S, tree = opTree(), ways = new Map();      // own: how each stroke went; moved: each letter, and ways: by which moves
  L.strokes.forEach((st, i) => {
    const id = letterId(st);
    if (!id || isMask(st) || !L.ops.some(o => o.at > i)) return;      // (a mask goes with its letter, whatever the lasso went round)
    PIECE.reset(); strokeStamps(st, L.params, PIECE, doc.w, doc.h, minSig);
    if (!PIECE.n) return;
    const x = PIECE.a[0], y = PIECE.a[1], lab = placeStamps(L, i, PIECE, 0, tree), del = lab[0] === -2, one = lab.every(v => v === lab[0]);
    const d = !one ? 'cut' : del ? 'del' : [PIECE.a[0] - x, PIECE.a[1] - y];
    own.set(st, d); if (st.lt) moved.set(id, d);
    if (st.lt || !ways.has(id)) ways.set(id, tree.ways[lab.way[0]]);
  });
  if (!own.size) return;
  // a drawn character has no clay but what's on it: it went where all of that went
  for (const st of L.strokes) if (st.lt && st.lt.own) {
    const ds = L.strokes.filter(o => o.of === st.lt.i).map(o => own.get(o) || [0, 0]), a = ds[0];
    if (a && ds.every(d => d === a || Array.isArray(d) && Array.isArray(a) && Math.hypot(d[0] - a[0], d[1] - a[1]) < .01)) { own.set(st, a); moved.set(st.lt.i, a); }
  }
  for (const [st, d] of own) { const id = letterId(st); if (d === 'cut' || (moved.get(id) === 'del' && d !== 'del')) moved.set(id, 'cut'); else if (!moved.has(id)) moved.set(id, [0, 0]); }
  const go = [...moved].filter(([, d]) => d !== 'cut');
  const main = go.map(([, d]) => d).filter(Array.isArray), count = d => main.filter(o => Math.hypot(o[0] - d[0], o[1] - d[1]) < .01).length;
  const all = main.reduce((b, d) => !b || count(d) > count(b) ? d : b, null) || [0, 0], stay = [], out = [], u = 100 / L.text.s, before = L.ops.map(() => 0);
  L.strokes.forEach((st, i) => {
    const d = moved.get(letterId(st));
    if (!d || d === 'cut') { L.ops.forEach((o, k) => { if (o.at > i) before[k]++; }); stay.push(d && st.lt && !st.lt.cut ? { ...st, lt: { ...st.lt, cut: true } } : st); return; }
    if (d === 'del') return;
    if (!st.lt) { const e = own.get(st) || (isMask(st) && ways.has(st.of) ? carriedBy(L.ops, ways.get(st.of), i) : [0, 0]); if (e !== 'del') out.push(e[0] || e[1] ? carry(st, 0, 0, e[0], e[1]) : st); return; }      // drawn on it, and maybe moved on its own
    const o = st.lt.off || [0, 0], off = [o[0] + (d[0] - all[0]) * u, o[1] + (d[1] - all[1]) * u], lt = { ...st.lt, x: st.lt.x + all[0], y: st.lt.y + all[1] };
    if (Math.hypot(...off) > .01) lt.off = off; else delete lt.off;
    out.push(letterStroke(lt, { ...st, pts: 0 }));
  });
  L.ops = L.ops.map((o, k) => ({ ...o, at: before[k] })).filter(o => o.at > 0);
  L.strokes = [...stay, ...out];
  const keep = [...L.text.str].map((c, i) => moved.get(L.text.ids[i]) !== 'del');
  L.text = { ...L.text, x: L.text.x + all[0], y: L.text.y + all[1], str: [...L.text.str].filter((c, i) => keep[i]).join(''), ids: L.text.ids.filter((c, i) => keep[i]) };
  dirty.add(L.id); if (L.strokes.length !== n) gcTargets();
}

/* The Letters tool. The field in its settings holds the words of the layer you're on; the board shows each letter's
   points. Pull a point to bend the letter, drag a letter by its body to move it, tap a letter to edit its words,
   tap empty board to start new ones there. New words get a layer of their own, so their size is theirs. */
let ltNew = null, ltDrag = null, ltHot = null, ltSel = null;      // ltSel: the letter last tapped or pulled, whose versions show
let ltFull = false, ltKeep = false;      // whether the settings were built with words to size; they're being rebuilt round the field
const textLayer = () => { const L = activeLayer(); return !ltNew && L && L.visible && L.text && L.text.str && L.strokes.some(s => s.lt) ? L : null; };
const ltField = h('textarea', { class: 'ltfield', rows: '1', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', placeholder: 'Type a word', 'aria-label': 'Letters' });
const fieldRows = () => { ltField.rows = clamp(ltField.value.split('\n').length, 1, 4); };
function syncField() {
  const v = textLayer()?.text.str || '';
  if (ltField.value !== v && document.activeElement !== ltField) ltField.value = v;
  fieldRows();
}
ltField.addEventListener('input', () => {
  let L = textLayer() || (!ltNew && activeLayer()?.text ? activeLayer() : null);
  fieldRows();
  if (!L && !ltField.value.trim()) return;
  beginEdit();
  if (!L) {
    L = activeLayer();
    if (!L || L.strokes.length || L.text || L.params.slab) { L = newLayer(ui.brush); doc.layers.push(L); doc.active = L.id; }
    L.visible = true;
  }
  const auto = /^(Slip|Metal|Stone|Clay)( \d+)?$/.test(L.name) || L.name === wordName(L.text?.str);
  setText(L, ltField.value); ltNew = null; ltSel = null;
  if (auto) L.name = wordName(L.text.str) || newLayer(L.brush).name;
  clearTimeout(ltPause); ltPause = setTimeout(endTyping, 700);
  renderLayers(); updateEmpty(); drawNodes();
  if (!!textLayer() !== ltFull) { ltKeep = true; renderPanel(); ltKeep = false; } else refreshControls();
});
const wordName = s => (s || '').trim().replace(/\s+/g, ' ').slice(0, 24);
/* Undo while the field has the cursor is the drawing's, not the browser's: that one only knows the field, and does nothing
   once the letters were changed any other way. Typing is one step up to each pause. */
let ltPause = 0;
const wordsNow = ls => JSON.stringify(ls.map(L => [L.id, L.text && L.text.str, L.text && L.text.ids]));
function endTyping() {
  clearTimeout(ltPause);
  if (editSnap && wordsNow(editSnap.layers) === wordsNow(doc.layers)) editSnap = null; else endEdit();      // (typed and taken back: no step)
}
function fieldBack(step) {
  endTyping(); step();
  if (ui.tool !== 'letters') return;
  ltField.value = textLayer()?.text.str || ''; focusField();
}
ltField.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.stopPropagation(); ltField.blur(); return; }
  const k = e.key.toLowerCase();
  if (e.isComposing || !(e.metaKey || e.ctrlKey) || (k !== 'z' && k !== 'y')) return;
  e.preventDefault(); e.stopPropagation(); fieldBack(k === 'y' || e.shiftKey ? redo : undo);
});
ltField.addEventListener('beforeinput', e => { if (/^history(Undo|Redo)$/.test(e.inputType)) { e.preventDefault(); fieldBack(e.inputType === 'historyRedo' ? redo : undo); } });      // (the Edit menu, or a shake)
ltField.addEventListener('blur', () => { if (ltKeep) return; endTyping(); syncField(); });
// a press anywhere else finishes the typing first, so it's its own undo step
addEventListener('pointerdown', e => { if (e.target !== ltField && document.activeElement === ltField) { ltField.blur(); endTyping(); } }, true);      // (said outright: a window without the focus sends no blur)
function focusField() { syncField(); ltField.focus({ preventScroll: true }); ltField.setSelectionRange(ltField.value.length, ltField.value.length); }
function lettersOn() {
  ltNew = null;
  if (!textLayer()) { const L = [...doc.layers].reverse().find(l => l.visible && l.text && l.text.str && l.strokes.some(s => s.lt)); if (L && !(activeLayer() && activeLayer().strokes.length)) doc.active = L.id; }
  afterChange();
  if (!isTouchUI || !textLayer()) focusField();
}
function lettersOff() { if (document.activeElement === ltField) ltField.blur(); endTyping(); ltCancel(); ltNew = null; ltHot = null; ltSel = null; showVersions(null); selg.innerHTML = ''; board.classList.remove('ltpull', 'ltmove'); }

const letterNodes = lt => { if (lt.own) return []; const g = glyphOf(lt.ch), u = lt.s / 100, [ox, oy] = origin(lt), mv = lt.mv || {}; return g.nodes.map(([x, y], i) => [ox + (x + (mv[i] ? mv[i][0] : 0)) * u, oy + (y + (mv[i] ? mv[i][1] : 0)) * u]); };
function drawNodes() {
  if (ui.tool !== 'letters') { showVersions(null); return; }
  const L = textLayer(), k = docPerPx();
  let out = '';
  if (L) {
    settleMoves(L);
    const r = clamp(L.text.s / k * .012, 2, 3.5) * k;
    for (const st of L.strokes) if (st.lt && !st.lt.cut) letterNodes(st.lt).forEach((q, n) => {
      const [x, y] = seen(L, ...q), hot = ltHot && ltHot.i === st.lt.i && ltHot.n === n;
      out += `<circle class="node" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(hot ? 6 * k : r).toFixed(2)}" stroke-width="${k.toFixed(3)}"/>`;
    });
  }
  if (ltNew) out += `<line class="ltcaret" x1="${ltNew.x}" x2="${ltNew.x}" y1="${ltNew.y - 22 * k}" y2="${ltNew.y + 22 * k}" stroke-width="${1.5 * k}"/>`;
  selg.innerHTML = out;
  showVersions(ltDrag && ltDrag.moved ? null : L);
}
/* The versions of the letter in hand, in a small bar by it: the original first, then each edited one, drawn small.
   It shows only for a letter that has been edited somewhere, and stays the same size at any zoom. */
const ltVer = $('#ltver');
let ltVerKey = '';
function versionThumb(ch, v) {
  const A = { ch, x: 0, y: 100, s: 100, ...(v && v.st.lt.mv ? { mv: v.st.lt.mv } : {}) }, box = [Infinity, Infinity, -Infinity, -Infinity];
  const line = ({ P, w, closed }) => {
    for (const [x, y] of P) { box[0] = Math.min(box[0], x - w / 2); box[1] = Math.min(box[1], y - w / 2); box[2] = Math.max(box[2], x + w / 2); box[3] = Math.max(box[3], y + w / 2); }
    return `<path stroke-width="${w.toFixed(1)}" d="M${P.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}${closed ? 'Z' : P.length < 2 ? 'h.01' : ''}"/>`;
  };
  const drawn = v && v.st.lt.own, id = 'cut' + uid();
  // the lines there so far, and between them what an eraser took: that comes out of what was there before it
  const lines = drawn ? [] : letterPaths(A).map(p => ({ P: p.X.map((x, i) => [x, p.Y[i]]), w: 13, closed: p.closed }));
  if (v) {
    const [ox, oy] = origin(v.st.lt), u = 100 / v.st.lt.s;
    for (const o of v.on) {
      const P = [], dots = o.shape === 'piece';
      for (let i = 0; i < o.pts.length; i += 5) P.push([(o.pts[i] - ox) * u, (o.pts[i + 1] - oy) * u + 100]);
      if (!P.length) continue;
      if (o.erase) lines.push({ cut: 'M' + P.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(dots ? 'h.01M' : 'L') + (dots || P.length < 2 ? 'h.01' : ''), w: Math.max(3, o.size * u) });
      else if (o.mod) for (const l of lines) { if (!l.cut) pressLine(l, P, dots, o.size * u / 2, o.mod === 'roll' ? -1 : 1, o.k ?? .5); }
      else if (dots) for (let i = 0; i < P.length; i += 2) lines.push({ P: [P[i]], w: drawn ? Math.max(2, o.pts[i * 5 + 2] * 26 / o.bs) : 10 });
      else lines.push({ P, w: 10 });
    }
  }
  let cuts = 0, out = '';
  for (const l of lines) {
    if (l.cut) { cuts++; out = `<mask id="${id}-${cuts}" maskUnits="userSpaceOnUse" x="-900" y="-900" width="2000" height="2000"><path style="fill:#fff;stroke:none" d="M-900-900h2000v2000h-2000z"/><path style="stroke:#000" stroke-width="${l.w.toFixed(1)}" d="${l.cut}"/></mask><g mask="url(#${id}-${cuts})">${out}</g>`; }
    else out += pressedRuns(l).map(line).join('');
  }
  return `<svg viewBox="${box[0]} ${box[1]} ${box[2] - box[0]} ${box[3] - box[1]}" aria-hidden="true">${out}</svg>`;
}
/* Flatten and Roll in those pictures: the line runs wider where it was flattened and thinner where it was rolled, more
   than the clay itself does, so it shows at 30 px. l.F: how far each point has gone, 1 flat to -1 rolled; each pass
   takes it part of the way that's left, as on the clay. (M: the tool's path, or its dots; r: its reach) */
function pressLine(l, M, dots, r, to, k) {
  const near = (x, y) => {
    let d = Infinity;
    M.forEach((q, i) => {
      const [ax, ay] = dots || !i ? q : M[i - 1], dx = q[0] - ax, dy = q[1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      d = Math.min(d, Math.hypot(ax + dx * t - x, ay + dy * t - y));
    });
    return d;
  };
  if (!l.F) {      // (points close enough together to change width between them)
    const P = l.closed ? [...l.P, l.P[0]] : l.P, Q = [P[0]];
    for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)); for (let j = 1; j <= n; j++) Q.push([lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]); }
    l.Q = Q; l.F = Q.map(() => 0);
  }
  l.Q.forEach(([x, y], i) => { l.F[i] = lerp(l.F[i], to, (1 - sstep(r * .7, r + 3, near(x, y))) * clamp(.35 + .6 * k, 0, 1)); });
}
// a line as pieces of one width each; one that was never pressed stays whole
function pressedRuns(l) {
  if (!l.F || l.F.every(f => Math.abs(f) < .04)) return [l];
  const W = l.F.map(f => Math.round(l.w * (f > 0 ? 1 + .7 * f : 1 + .65 * f) * 2) / 2), out = [];
  for (let i = 0; i < W.length; i++) {
    if (i && W[i] === W[i - 1]) out[out.length - 1].P.push(l.Q[i]);
    else out.push({ P: i ? [l.Q[i - 1], l.Q[i]] : [l.Q[i]], w: W[i] });
  }
  return out;
}
function showVersions(L) {
  const st = L && ltSel && L.strokes.find(s => s.lt && s.lt.i === ltSel && !s.lt.cut), all = st ? versionsOf(st.lt.ch) : [];
  if (!all.length) { ltVer.classList.remove('on'); ltVer.inert = true; ltVerKey = ''; return; }
  const mine = versionOf(L, st), at = mine ? all.findIndex(v => sameVersion(v, mine)) : -1;
  const key = [L.id, ltSel, at, ...all.map(v => [v.st, ...v.on].map(stId).join('.'))].join('|');
  if (key !== ltVerKey) {
    ltVerKey = key;
    const btn = (v, i) => h('button', { type: 'button', title: v ? `Version ${i + 1}` : 'Original', 'aria-label': `${st.lt.ch}, ${v ? `version ${i + 1}` : 'original'}`, 'aria-pressed': String(i === at), html: versionThumb(st.lt.ch, v),
      onclick: () => { if (i === at) return; mutate(() => wearVersion(L, st.lt.i, v)); renderSettings(false); drawNodes(); } });
    const bin = (v, i) => h('button', { type: 'button', class: 'x', title: 'Delete this version', 'aria-label': `Delete version ${i + 1}`, html: '<svg viewBox="0 0 8 8" aria-hidden="true"><path stroke-width="1.3" d="M1.5 1.5l5 5M6.5 1.5l-5 5"/></svg>',
      onclick: () => { mutate(() => dropVersion(v)); renderSettings(false); drawNodes(); toast('Version deleted', { label: 'Undo', fn: undo }); } });
    ltVer.replaceChildren(...(glyphOf(st.lt.ch) ? [btn(null, -1), h('span', { class: 'csep' })] : []), ...all.map((v, i) => h('span', { class: 'v' }, btn(v, i), glyphOf(st.lt.ch) ? bin(v, i) : null)));
  }
  // over the letter, or under it when there's no room; always inside the open part of the window. Measured round
  // every version of it, so the bar holds still while you go through them
  const c = Math.cos(view.r), sn = Math.sin(view.r), [cx, cy] = untransformedCentre(), k = docPerPx();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const mv of [st.lt.mv, null, ...all.map(v => v.st.lt.mv)]) for (const p of letterPaths({ ...st.lt, mv })) p.X.forEach((v, j) => {
    const [vx, vy] = seen(L, v, p.Y[j]), dx = (vx - doc.w / 2) / k, dy = (vy - doc.h / 2) / k, x = cx + view.x + dx * c - dy * sn, y = cy + view.y + dx * sn + dy * c;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  });
  const w = ltVer.offsetWidth, hh = ltVer.offsetHeight, pad = L.params.size / k * .6 + 12, top = 66, low = innerHeight - roomBelow() - 10 - hh;
  const right = innerWidth - Math.max(12, roomRight()) - w;
  const y = y0 - pad - hh >= top ? y0 - pad - hh : y1 + pad <= low ? y1 + pad : top;
  ltVer.style.left = clamp((x0 + x1 - w) / 2, 12, Math.max(12, right)) + 'px'; ltVer.style.top = Math.max(top, Math.min(low, y)) + 'px';
  ltVer.classList.add('on'); ltVer.inert = false;
}
// what's under the pointer: a point { L, i, n }, a letter { L, i }, or null
function ltHit(e) {
  const [x, y] = screenToDoc(e.clientX, e.clientY), A = textLayer(), reach = (e.pointerType === 'touch' ? 24 : 12) * docPerPx();
  if (A) {
    let best = null, bd = reach;
    for (const st of A.strokes) if (st.lt && !st.lt.cut) letterNodes(st.lt).forEach((q, n) => { const [nx, ny] = seen(A, ...q), d = Math.hypot(nx - x, ny - y); if (d < bd) { bd = d; best = { L: A, i: st.lt.i, n }; } });
    if (best) return best;
  }
  for (const L of [A, ...[...doc.layers].reverse().filter(l => l !== A)]) {
    if (!L || !L.visible || !L.text || !L.strokes.length) continue;
    const k = strokeAt(L, ...onto(L, x, y)), id = k >= 0 && letterId(L.strokes[k]);
    if (id) return { L, i: id };
  }
  return null;
}
function ltDown(e) {
  const hit = ltHit(e), [x, y] = screenToDoc(e.clientX, e.clientY);
  ltDrag = { id: e.pointerId, hit, x, y, sx: e.clientX, sy: e.clientY, moved: false, snap: null };
  if (hit && hit.L.id !== doc.active) { doc.active = hit.L.id; ltNew = null; afterChange(); }
}
function ltMove(e) {
  const g = ltDrag;
  if (!g) return;
  if (!g.moved) {
    if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 3) return;
    g.moved = true;
    if (!g.hit) return;
    settleMoves(g.hit.L);
    g.snap = snapshot(); g.base = g.hit.L.strokes.slice();
    const st = g.base.find(s => s.lt && s.lt.i === g.hit.i);
    if (!st || st.lt.cut) { g.hit = null; return; }
    g.st = st; g.paths = letterPaths(st.lt);
    // what's drawn on the letter holds on where it starts: the nearest place on the letter to its first point
    g.on = g.base.filter(s => s.of === g.hit.i).map(s => {
      let b = [0, 0], bd = Infinity;
      for (const o of [0, s.pts.length - 5]) g.paths.forEach((p, a) => { for (let j = 0; j < p.X.length; j++) { const d = Math.hypot(p.X[j] - s.pts[o], p.Y[j] - s.pts[o + 1]); if (d < bd - .01) { bd = d; b = [a, j]; } } });
      return [s, b];
    });
  }
  if (!g.hit) return;
  const [x, y] = pointOn(g.hit.L, e), [gx, gy] = onto(g.hit.L, g.x, g.y), lt = { ...g.st.lt }, u = 100 / lt.s, dx = (x - gx) * u, dy = (y - gy) * u, n = g.hit.n;
  if (n === undefined) { const o = lt.off || [0, 0]; lt.off = [o[0] + dx, o[1] + dy]; }
  else { const o = (lt.mv && lt.mv[n]) || [0, 0]; lt.mv = { ...(lt.mv || {}), [n]: [o[0] + dx, o[1] + dy] }; }
  const now = letterPaths(lt), swap = new Map([[g.st, letterStroke(lt, { ...g.st, pts: 0 })]]);
  for (const [s, [a, j]] of g.on) swap.set(s, carry(s, g.paths[a].X[j], g.paths[a].Y[j], now[a].X[j], now[a].Y[j]));
  g.hit.L.strokes = g.base.map(s => swap.get(s) || s);
  dirty.add(g.hit.L.id); ltHot = n === undefined ? null : { i: g.hit.i, n };
  drawNodes(); request();
}
function ltUp(e) {
  const g = ltDrag; ltDrag = null;
  if (!g) return;
  if (e.type === 'pointercancel') { ltDrag = g; ltCancel(); return; }
  if (g.moved) { if (g.snap && g.hit) { if (g.hit.n !== undefined) dropPref(g.hit.L, g.hit.i); ltSel = g.hit.i; commit(g.snap); renderSettings(false); } drawNodes(); return; }
  if (g.hit) { ltNew = null; ltSel = g.hit.i; renderSettings(false); drawNodes(); if (g.hit.n === undefined || e.pointerType !== 'touch') focusField(); return; }
  ltNew = { x: g.x, y: g.y }; ltHot = null; ltSel = null; ltField.value = ''; renderSettings(false); drawNodes(); focusField();
}
function ltCancel() {
  const g = ltDrag; ltDrag = null;
  if (g && g.base && g.hit) { g.hit.L.strokes = g.base; dirty.add(g.hit.L.id); request(); drawNodes(); }
}
function ltHover(e) {
  if (ltDrag) return;
  const hit = spaceDown || panDrag ? null : ltHit(e), hot = hit && hit.n !== undefined ? hit : null;
  board.classList.toggle('ltpull', !!hot); board.classList.toggle('ltmove', !!hit && !hot);
  if ((hot && hot.i + hot.n) !== (ltHot && ltHot.i + ltHot.n)) { ltHot = hot; drawNodes(); }
}
function plainLetters() {
  const L = textLayer();
  if (!L) return;
  mutate(() => setText(L, L.text.str, { plain: true, s: L.text.auto ? 0 : L.text.s }));
  renderSettings(false); drawNodes();
  toast('Letters reset', { label: 'Undo', fn: undo });
}
// the words' layer, or the empty one the next words would go into
const wordLayer = () => { const L = activeLayer(); return textLayer() || (!ltNew && L && !L.strokes.length && !L.params.slab ? L : null); };
function lettersSettings() {
  const L = textLayer(), px = v => Math.round(v), K = look(wordLayer);
  syncField(); ltFull = !!L;
  if (!L) return { key: [K.presets, K.color], main: [[ltField, h('span', { class: 'chint' }, 'Each letter becomes something you can pull and draw on')]], more: [K.finish, K.form, K.light, K.flow(false)] };
  return { chip: layerChip(), quietChip: true, key: [
    slider({ label: 'Size', title: 'How thick the clay is', min: 2, max: 140, step: 1, get: () => (textLayer() || L).params.size, set: v => { const A = textLayer(); if (A) { setParam(A, 'size', v); setText(A, A.text.str, { s: A.text.s }); drawNodes(); } } }),
    slider({ label: 'Height', min: 40, max: Math.max(400, px(doc.h * .9)), step: 2, get: () => px((textLayer() || L).text.s), set: v => { const A = textLayer(); if (A) { setText(A, A.text.str, { s: v }); drawNodes(); refreshControls(); } } }), K.presets, K.color],
    main: [[ltField], [L.strokes.some(s => s.lt ? pulled(s.lt) : s.of) ? h('button', { type: 'button', class: 'cbtn', title: 'Every letter back to its original; tap a letter to get an edited version back', onclick: plainLetters }, 'Reset') : null]],
    more: [K.finish, K.form, K.light, K.flow(false)] };
}
