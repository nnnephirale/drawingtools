/* ════════════════════════════════════════════════════════════════════
   piles: strokes that stack instead of merging
   ════════════════════════════════════════════════════════════════════ */
/* How a stroke meets what is already there belongs to the stroke. Merged (st.stack unset, as every stroke
   drawn before this was) it fuses into one body with whatever it touches; stacked (st.stack) it lies on top
   as a body of its own, a pile, the way a coil of clay laid over another stays two coils. A merged stroke
   joins the topmost pile it touches, so what's drawn onto a stacked coil afterwards fuses with that coil.
   Masks (erase, Flatten, Roll) reach every pile begun before them. A pressed stamp (59-stickerbook) keeps to itself: its
   strokes share a group (st.grp), which starts a pile of its own, and among them they pile and mask as they would alone
   on a layer. A stamp made of stamps nests them: 'a/b' is group b inside a. The switch by the brush sets the flag as a stroke
   is drawn.
   A layer with no stacked stroke is drawn exactly as before, one field. With some, each pile is a view of
   the layer (Object.create(L), with its own id and .pile) drawn over the ones before it like a layer of its
   own: in 2D, in the scene light, in 3D (standing on the summed heights below) and in export. Pile 0 is the
   layer's own full field; the others get fields only the size of their part of the board (uRect when
   stamping, uFRect when reading), so many small stacks cost what their area does. */
const PCELL = 48;
const pileMemo = new WeakMap();
const hasStack = L => { for (const st of L.strokes) if (st.stack || st.grp) return true; return false; };
const inGroup = (g, of) => !of || g === of || (!!g && g.startsWith(of + '/'));      // g is group of, or somewhere inside it
const cellKey = (cx, cy) => (cx + 4096) * 8192 + cy + 4096;

/* Which pile each stroke went to, worked out in drawing order: a stacked stroke starts a pile, a merged one
   joins the highest pile it touches (pile 0 when it touches none). Touching is tested on thinned stamps in a
   coarse grid. Kept per layer and extended as strokes are added; any change before the end starts it over. */
function pileInfo(L) {
  const n = L.strokes.length, base = [L.ops ? L.ops.map(o => `${o.at}:${o.dx}:${o.dy}:${o.del ? 1 : 0}`).join(';') : '', [...GEOM].map(k => L.params[k]).join(','), doc.w, doc.h, T.S].join('|');
  let c = pileMemo.get(L), same = !!c && c.base === base && c.n <= n;
  for (let i = 0; same && i < c.n; i++) same = c.sts[i] === L.strokes[i];
  if (!same) { c = { base, n: 0, sts: [], of: [], touch: [], piles: [], cells: new Map(), rmax: 0, views: null }; pileMemo.set(L, c); }
  if (c.n < n) {
    for (let i = c.n; i < n; i++) addToPiles(c, L, i);
    c.n = n; c.views = null;
  }
  if (!c.piles.length) c.piles.push({ k: 0, first: 0, keep: new Set(), b: [0, 0, 0, 0], pts: [] });
  return c;
}
// stroke i's stamps where they now sit, thinned to about a third of their radius apart: x, y, r, reach
// (the stamp's whole quad) in fours
function thinStamps(L, i, buf, b) {
  const minSig = .7 / (T.S || 1);
  buf.reset(); strokeStamps(L.strokes[i], L.params, buf, doc.w, doc.h, minSig);
  const lab = L.ops && L.ops.length ? placeStamps(L, i, buf, 0) : null, a = buf.a, pts = [];
  let lx = 1e9, ly = 1e9;
  for (let k = 0, q = 0; k < buf.n; k += 5, q++) {
    if (lab && lab[q] === -2) continue;
    const x = a[k], y = a[k + 1], r = a[k + 4];
    if (b) {
      const e = Math.max(a[k + 2], minSig) * 3.2 + 2;      // the stamp's whole quad
      if (x - e < b[0]) b[0] = x - e; if (y - e < b[1]) b[1] = y - e; if (x + e > b[2]) b[2] = x + e; if (y + e > b[3]) b[3] = y + e;
    }
    const e = Math.max(a[k + 2], minSig) * 3.2;
    if (Math.hypot(x - lx, y - ly) > Math.max(r * .3, 1.5)) { pts.push(x, y, r, e); lx = x; ly = y; }
    else { const m = pts.length - 4; pts[m + 2] = Math.max(pts[m + 2], r); pts[m + 3] = Math.max(pts[m + 3], e); }   // a held pen grows in place
  }
  return pts;
}
// the highest pile any of these stamps touches (-1: none), and whose stamps they are
function touchedBy(c, pts, upTo = Infinity, grp) {
  let top = -1;
  for (let j = 0; j < pts.length; j += 4) {
    const x = pts[j], y = pts[j + 1], r = pts[j + 2], R = r + c.rmax;
    for (let cx = Math.floor((x - R) / PCELL); cx <= Math.floor((x + R) / PCELL); cx++)
      for (let cy = Math.floor((y - R) / PCELL); cy <= Math.floor((y + R) / PCELL); cy++) {
        const e = c.cells.get(cellKey(cx, cy));
        if (e) for (let m = 0; m < e.length; m += 5) {
          if (e[m + 3] <= top || e[m + 4] >= upTo || (grp && !inGroup(c.piles[e[m + 3]].grp, grp))) continue;
          const d = (r + e[m + 2]) * .9, dx = x - e[m], dy = y - e[m + 1];
          if (dx * dx + dy * dy < d * d) top = e[m + 3];
        }
      }
  }
  return top;
}
function addToPiles(c, L, i) {
  const st = L.strokes[i];
  c.sts[i] = st;
  if (isMask(st)) { c.of[i] = -1; c.touch[i] = false; return; }
  const b = [Infinity, Infinity, -Infinity, -Infinity], pts = thinStamps(L, i, PIECE, b);
  const top = touchedBy(c, pts, Infinity, st.grp), low = st.grp ? c.piles.findIndex(p => inGroup(p.grp, st.grp)) : 0;
  let k;
  if (!c.piles.length || st.stack || low < 0) { k = c.piles.length; c.piles.push({ k, grp: st.grp, first: i, keep: new Set(), b: [Infinity, Infinity, -Infinity, -Infinity], pts: [] }); }
  else k = Math.max(top, low);
  const p = c.piles[k];
  p.keep.add(i);
  p.b = [Math.min(p.b[0], b[0]), Math.min(p.b[1], b[1]), Math.max(p.b[2], b[2]), Math.max(p.b[3], b[3])];
  p.tr = null; p.patches = null;
  for (const v of pts) p.pts.push(v);
  c.of[i] = k; c.touch[i] = top >= 0;
  for (let j = 0; j < pts.length; j += 4) {
    const key = cellKey(Math.floor(pts[j] / PCELL), Math.floor(pts[j + 1] / PCELL));
    let e = c.cells.get(key);
    if (!e) c.cells.set(key, e = []);
    e.push(pts[j], pts[j + 1], pts[j + 2], k, i);
    if (pts[j + 2] > c.rmax) c.rmax = pts[j + 2];
  }
}
// the newest stroke of the layer under a doc point, or within pad of it (-1: none)
function strokeAt(L, x, y, pad = 0) {
  const c = pileInfo(L), R = c.rmax + pad;
  let best = -1;
  for (let cx = Math.floor((x - R) / PCELL); cx <= Math.floor((x + R) / PCELL); cx++)
    for (let cy = Math.floor((y - R) / PCELL); cy <= Math.floor((y + R) / PCELL); cy++) {
      const e = c.cells.get(cellKey(cx, cy));
      if (e) for (let m = 0; m < e.length; m += 5) {
        const dx = x - e[m], dy = y - e[m + 1], r = e[m + 2] + pad;
        if (e[m + 4] > best && dx * dx + dy * dy < r * r) best = e[m + 4];
      }
    }
  return best;
}
// a stroke's footprint as one SVG path of circles (doc px), to mark a letter
function strokeShape(L, i) {
  const pts = thinStamps(L, i, PIECE);
  let d = '';
  for (let j = 0; j < pts.length; j += 4) {
    const [x, y] = seen(L, pts[j], pts[j + 1]), r = Math.max(pts[j + 2], 2) * seenScale(L);      // where 2D shows it
    d += `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r.toFixed(1)},${r.toFixed(1)} 0 1,0 ${(2 * r).toFixed(1)},0a${r.toFixed(1)},${r.toFixed(1)} 0 1,0 ${(-2 * r).toFixed(1)},0`;
  }
  return d;
}

// what the layer draws as: itself, or its piles bottom to top
function viewsOf(L) {
  if (!hasStack(L)) return [L];
  const c = pileInfo(L);
  return c.views || (c.views = c.piles.map(p => Object.assign(Object.create(L), { id: p.k ? L.id + '/' + p.k : L.id, pile: p })));
}
// a pile's part of the board, in field texels (x, y from the top) and as uv for the shaders
function pileRect(p) {      // (p.b is doc px; tile is replaced whole when it moves)
  if (p.tr && p.tr.W === T.w && p.tr.H === T.h && p.tr.tile === tile) return p.tr;
  const sx = T.w / tile.w, sy = T.h / tile.h;
  const x0 = clamp(Math.floor((p.b[0] - tile.x) * sx) - 1, 0, T.w - 1), y0 = clamp(Math.floor((p.b[1] - tile.y) * sy) - 1, 0, T.h - 1);
  const x1 = clamp(Math.ceil((p.b[2] - tile.x) * sx) + 1, x0 + 1, T.w), y1 = clamp(Math.ceil((p.b[3] - tile.y) * sy) + 1, y0 + 1, T.h);
  const w = x1 - x0, hh = y1 - y0;
  return p.tr = { W: T.w, H: T.h, tile, x: x0, y: y0, w, h: hh, rect: [x0 / sx + tile.x, y0 / sy + tile.y, w / sx, hh / sy], fr: [x0 / T.w, (T.h - y0 - hh) / T.h, w / T.w, hh / T.h] };
}
const setRect = (t, r) => { t.tx = r.x; t.ty = r.y; t.rect = r.rect; t.tex._fr = r.fr; };
// the field a view is built into: the layer's own for pile 0, one the size of its part for the others
function fieldOf(V) {
  if (!V.pile || !V.pile.k) return layerTarget(V);
  const r = pileRect(V.pile);
  let t = T.layers.get(V.id);
  if (t && (t.w !== r.w || t.h !== r.h || t.tx !== r.x || t.ty !== r.y)) { freeTarget(t); t = null; }
  if (!t) { t = makeTarget(r.w, r.h, FIELD); setRect(t, r); clearTarget(t); T.layers.set(V.id, t); dirty.add(V.id); request(); } else setRect(t, r);      // same size, but the tile may have moved
  return t;
}
// scratch, erase and move targets the size of a pile's field, shared by piles of the same size
function rectCtx(t) {
  const key = t.w + 'x' + t.h;
  let c = T.rectTmp.get(key);
  if (!c) { if (T.rectTmp.size > 8) freeRectTmp(); c = [0, 1, 2].map(() => makeTarget(t.w, t.h, FIELD)); T.rectTmp.set(key, c); }
  for (const x of c) { x.rect = t.rect; x.tx = t.tx; x.ty = t.ty; x.tex._fr = t.tex._fr; }
  return { field: t, scratch: c[0], erase: c[1], group: c[2], minSig: .7 / T.S };
}
function freeRectTmp() { for (const c of T.rectTmp.values()) c.forEach(freeTarget); T.rectTmp.clear(); }
function buildView(V) { const t = fieldOf(V); buildLayer(V, t.rect ? rectCtx(t) : liveCtx(V)); dirty.delete(V.id); }
function rebuild(L) { for (const V of viewsOf(L)) buildView(V); }
// a dirty id is a layer (every pile) or one pile ("layer/k")
function rebuildId(id) {
  const s = id.indexOf('/'), L = layerById(s < 0 ? id : id.slice(0, s));
  if (!L) return;
  if (s < 0) { rebuild(L); return; }
  const V = viewsOf(L).find(V => V.id === id);
  if (V) buildView(V);
}
// a pile's field laid into a full-size target at its place on the board (dst cleared first by the caller)
// (honours the scissor, so a caller can limit it to a box)
function blitRect(src, dst, toRect) {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fb);
  const r = toRect ? dst : src, y = T.h - r.ty - r.h;
  if (toRect) gl.blitFramebuffer(r.tx, y, r.tx + r.w, y + r.h, 0, 0, r.w, r.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  else gl.blitFramebuffer(0, 0, r.w, r.h, r.tx, y, r.tx + r.w, y + r.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
// limit drawing to a pile's part of the board (uv rect fr), padded by pad doc px, on a w × h target showing uv window view
function scissorTo(fr, pad, w, hgt, view = WHOLE) {
  const pu = pad / tile.w, pv = pad / tile.h;
  const x0 = Math.floor((fr[0] - pu - view[0]) / view[2] * w), x1 = Math.ceil((fr[0] + fr[2] + pu - view[0]) / view[2] * w);
  const y0 = Math.floor((fr[1] - pv - view[1]) / view[3] * hgt), y1 = Math.ceil((fr[1] + fr[3] + pv - view[1]) / view[3] * hgt);
  let a = clamp(x0, 0, w), b = clamp(y0, 0, hgt), e = clamp(x1, 0, w), f = clamp(y1, 0, hgt);
  if (scrClip) { a = Math.max(a, scrClip[0]); b = Math.max(b, scrClip[1]); e = Math.min(e, scrClip[0] + scrClip[2]); f = Math.min(f, scrClip[1] + scrClip[3]); }
  if (e <= a || f <= b) return false;
  gl.enable(gl.SCISSOR_TEST); gl.scissor(a, b, e - a, f - b);
  return true;
}

/* Drawing. The stroke in progress shows in the pile it would join: copied with that pile into T.live, which
   stands in for it until the stroke ends. A stacked stroke is T.live alone, on top. A mask previews on
   every pile. liveViews is what the layer being drawn on shows meanwhile: [view, texture] pairs. */
let liveViews = null, liveTop = null;
/* A held pen redraws the stroke every frame. Past its first frame only the box its stamps changed since the
   last frame (liveBox, doc px) is redone: the rest of T.live already holds what it was laid from, and the scene light
   keeps what's under it the same way (updateScene). liveFrom says what T.live was laid from (the stroke, the
   pile it joins, the layer's fields): when that changes, the whole frame is redone once. */
let liveBox = null, liveFrom = '';
/* liveBox is only what changed since the last frame: the stamps that differ from the last frame's (a held pen's
   new samples, the smoothed tail, a pool growing), each with its reach. A long drag used to redo everything it
   had reached so far, every frame, so the screen it repainted grew with the stroke (most of it by the end of a
   sweep across the board). liveAll is that whole reach, still what levelling blurs over. */
let liveAll = null, livePrev = new Float32Array(0), livePrevN = 0;
// fieldGen as it stood before a stroke's first frame drew anything: the scene and the screen compare it with what
// they were last drawn from, and if nothing else changed meanwhile, that first frame is a part redo too
let liveGen0 = -1;
/* Release: when the stroke commits straight into its field with the very stamps its last frame drew, the field
   comes out as that frame's T.live, bit for bit, so the scene light and the screen are already right. liveAdopt
   says so (the field generation after the commit, and what the last frame was drawn from), and the next frame
   keeps them instead of redrawing everything. */
let liveAdopt = null, liveLastN = 0, liveLastFrom = '';
// an undo or redo that changed only some strokes of one layer (restore, 50-history): the box they cover (doc px),
// and the field and build counts the scene and screen stood at just before, so the next frame redoes that box alone
let undoDamage = null;
function liveChanged(buf, minSig) {
  const a = buf.a, n = buf.n, m = Math.min(n, livePrevN);
  let i = 0;
  while (i < m && a[i] === livePrev[i]) i++;
  i -= i % 5;
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  stampBox({ a: livePrev, n: livePrevN }, minSig, b, i); stampBox(buf, minSig, b, i);
  if (livePrev.length < n) livePrev = new Float32Array(Math.max(n, livePrev.length * 2));
  livePrev.set(a.subarray(i, n), i); livePrevN = n;
  if (!isFinite(b[0])) { const k = Math.max(0, n - 5); b[0] = b[2] = a[k] || 0; b[1] = b[3] = a[k + 1] || 0; }   // nothing moved: an empty box
  return b;
}
function stampBox(buf, minSig, b, from = 0) {
  const a = buf.a;
  for (let k = from; k < buf.n; k += 5) {
    const e = Math.max(a[k + 2], minSig) * 3.2 + 2;
    if (a[k] - e < b[0]) b[0] = a[k] - e; if (a[k + 1] - e < b[1]) b[1] = a[k + 1] - e;
    if (a[k] + e > b[2]) b[2] = a[k] + e; if (a[k + 1] + e > b[3]) b[3] = a[k + 1] + e;
  }
  return b;
}
// limit drawing on field target t (whole or a pile's) to the doc-px box b; null lifts the limit
function clipTo(t, b) {
  if (!b) { gl.disable(gl.SCISSOR_TEST); return; }
  const sx = T.w / tile.w, sy = T.h / tile.h, ox = t.rect ? t.tx : 0, oy = t.rect ? T.h - t.ty - t.h : 0;
  const x0 = Math.max(Math.floor((b[0] - tile.x) * sx) - 1 - ox, 0), x1 = Math.min(Math.ceil((b[2] - tile.x) * sx) + 1 - ox, t.w);
  const y0 = Math.max(Math.floor(T.h - (b[3] - tile.y) * sy) - 1 - oy, 0), y1 = Math.min(Math.ceil(T.h - (b[1] - tile.y) * sy) + 1 - oy, t.h);
  gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
}
// what the layer draws as meanwhile: [view, texture, live] (live: being drawn into this frame)
function texViews(L) {
  if (drawing && drawing.L === L && liveViews) return liveViews;
  return viewsOf(L).map(V => [V, fieldOf(V).tex]);
}
function liveRect(id, t) {
  let o = T.liveP.get(id);
  if (o && (o.w !== t.w || o.h !== t.h)) { freeTarget(o); o = null; }
  if (!o) T.liveP.set(id, o = makeTarget(t.w, t.h, FIELD));
  o.rect = t.rect; o.tx = t.tx; o.ty = t.ty; o.tex._fr = t.tex._fr;
  return o;
}
/* Joins. A merged stroke that starts or ends on clay already in its layer blends into it instead of adding onto it:
   no bead at that end, and along the stretch where the clay under it thins out it adds only what's missing (st.j0 /
   j1: where that clay falls to half, in doc px from that end; st.jw0 / jw1: the weight still to add, sampled along
   it). If that end runs on from another stroke's end, that end's bead is taken away (st.jb0 / jb1), and an end that
   starts in the gap just past one lays the tube across the gap instead of its own bead (st.jg0 / jg1). Adding onto
   it doubled the material there: a lump where the stroke began and a step where the old clay ran out. Measured against the layer as it
   stood when the stroke began, from a quarter-size copy of its fields read back once at pen-down (joinSnap), and
   re-measured every frame as the stroke grows, so the live stroke and the committed one match. Kept on the stroke,
   so rebuilds don't depend on what was there; strokes drawn before this have neither and build as they did. */
let joinT = null;
const joinsApply = st => !st.fill && !isMask(st) && !st.stack && (!st.sym || st.sym === 'off');
function joinSnap(L) {
  const w = Math.max(1, Math.ceil(T.w / 4)), hh = Math.max(1, Math.ceil(T.h / 4));
  if (!joinT || joinT.w !== w || joinT.h !== hh) { freeTarget(joinT); joinT = makeTarget(w, hh, FIELD); }
  if (!joinT.ok && joinT.ok !== undefined) return null;
  clearTarget(joinT);
  gl.disable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(PR.copy.p); gl.bindVertexArray(emptyVAO);
  for (const V of viewsOf(L)) {
    const t = fieldOf(V), r = t.rect || [tile.x, tile.y, tile.w, tile.h];      // a pile's rect, y down; its target is drawn y up
    gl.viewport(Math.round((r[0] - tile.x) / tile.w * w), Math.round((1 - (r[1] - tile.y + r[3]) / tile.h) * hh), Math.max(1, Math.round(r[2] / tile.w * w)), Math.max(1, Math.round(r[3] / tile.h * hh)));
    bindTex(0, t.tex); gl.uniform1i(PR.copy.u.uSrc, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
  const a = new Float32Array(w * hh * 4);
  gl.readPixels(0, 0, w, hh, gl.RGBA, gl.FLOAT, a);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const R = new Float32Array(w * hh), inv = 1 / FIELD.scale;
  for (let i = 0; i < R.length; i++) R[i] = a[i * 4] * inv;
  return { w, h: hh, R };
}
function joinR(J, x, y) {
  const u0 = (x - tile.x) / tile.w, v0 = 1 - (y - tile.y) / tile.h;
  if (u0 < -.01 || v0 < -.01 || u0 > 1.01 || v0 > 1.01) return 0;       // off the tile: nothing known there
  const fx = clamp(u0 * J.w - .5, 0, J.w - 1), fy = clamp(v0 * J.h - .5, 0, J.h - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, J.w - 1), y1 = Math.min(y0 + 1, J.h - 1), u = fx - x0, v = fy - y0, R = J.R;
  return lerp(lerp(R[y0 * J.w + x0], R[y0 * J.w + x1], u), lerp(R[y1 * J.w + x0], R[y1 * J.w + x1], u), v);
}
// How the stroke's weight comes in at an end that starts on clay. j: how far along the stroke the clay under it
// first falls to half its body's density (0: that end isn't on clay, or the stroke never leaves it within a few
// radii, which is building up rather than joining). w: the clay's density along that stretch, sampled every
// JOIN_STEP px out to where it's gone, as the weight the stroke still has to add there (1 - R/A), so the two sum
// flat whatever the edge is like: a tube's end, an eraser's soft cut, or a half-erased thin stretch.
const JOIN_STEP = 2;
// The walk starts E px behind that end, carried straight back along its first direction (extPts): an end that
// starts at the edge of clay and draws away from it (on from an erased cut, say) has that clay behind it, not
// under it. It joins if the walk meets clay (half a body) by the end itself and leaves it within reach after;
// e: how far behind the end the clay began, the stretch the stroke reaches back over (st.je0 / je1, 20-stamps).
function extPts(pts, fromEnd, E, base) {
  const n = pts.length / 5, at = i => (fromEnd ? n - 1 - i : i) * 5, x0 = pts[at(0)], y0 = pts[at(0) + 1];
  let dx = 0, dy = 0;
  for (let i = 1; i < n; i++) { dx = pts[at(i)] - x0; dy = pts[at(i) + 1] - y0; if (Math.hypot(dx, dy) >= base * .5) break; }
  const l = Math.hypot(dx, dy) || 1, m = Math.max(1, Math.ceil(E / JOIN_STEP)), out = [];
  for (let k = m; k >= 1; k--) out.push(x0 - dx / l * E * k / m, y0 - dy / l * E * k / m, 0, 0, 0);
  for (let i = 0; i < n; i++) out.push(pts[at(i)], pts[at(i) + 1], 0, 0, 0);
  return out;
}
function joinLen(J, pts, E, base, A, less) {
  const n = pts.length / 5, reach = base * 4;
  const Rat = (x, y) => joinR(J, x, y) - (less ? less(x, y) : 0);
  let x = pts[0], y = pts[1], prev = Rat(x, y), s = 0, j = 0, gone = 0, on = prev >= A * .5 ? 0 : -1;
  const S = [0], RR = [prev];
  walk: for (let i = 1; i < n; i++) {
    const nx = pts[i * 5], ny = pts[i * 5 + 1], seg = Math.hypot(nx - x, ny - y), m = Math.max(1, Math.ceil(seg / JOIN_STEP)), step = seg / m;
    for (let q = 1; q <= m; q++) {
      const R = Rat(x + (nx - x) * q / m, y + (ny - y) * q / m), ss = s + step * q;
      S.push(ss); RR.push(R);
      if (on < 0) { if (R >= A * .5) on = ss; else if (ss > E + .5) return { j: 0 }; }
      else if (!j && R < A * .5) j = ss - step + step * (prev - A * .5) / Math.max(1e-6, prev - R);
      if (on >= 0 && !j && ss > E + reach) return { j: 0 };
      if (j && R < A * .03) gone++; else gone = 0;
      if (gone > 2 || (j && ss > j + reach)) break walk;
      prev = R;
    }
    s += seg; x = nx; y = ny;
  }
  if (!j) return { j: 0 };
  const w = [];
  for (let g = on, k = 0; g <= S[S.length - 1]; g += JOIN_STEP) {
    while (k < S.length - 2 && S[k + 1] < g) k++;
    const f = S[k + 1] > S[k] ? clamp((g - S[k]) / (S[k + 1] - S[k]), 0, 1) : 0;
    w.push(Math.round(clamp(1 - lerp(RR[k], RR[k + 1] ?? RR[k], f) / A, 0, 1) * 100) / 100);
  }
  while (w.length > 1 && w[w.length - 1] === 1 && w[w.length - 2] === 1) w.pop();
  return { j: Math.max(.1, j - E), w, e: Math.max(0, E - on) };
}
// the end bead of another stroke of the layer that this end runs on from, if it's still there to take away
function beadUnder(L, st, J, fromEnd, base, A, minSig) {
  if (L.params.end !== 'drop') return null;
  // the first few radii of this end of the stroke: a bead lying along them is one it runs over
  const p = st.pts, n = p.length / 5, reach = base * 4, near = [];
  for (let i = 0, s = 0; i < n; i++) {
    const o = (fromEnd ? n - 1 - i : i) * 5;
    if (i) s += Math.hypot(p[o] - near[near.length - 2], p[o + 1] - near[near.length - 1]);
    if (s > reach) break;
    near.push(p[o], p[o + 1]);
  }
  const dist = (x, y) => { let m = Infinity; for (let i = 0; i < near.length; i += 2) m = Math.min(m, Math.hypot(near[i] - x, near[i + 1] - y)); return m; };
  let best = null, bd = base * 1.2;
  for (const o of L.strokes) {
    if (o === st || isMask(o) || o.lt || o.shape === 'circle' || o.shape === 'piece' || (o.sym && o.sym !== 'off') || o.pts.length < 10) continue;
    const m = o.pts.length / 5;
    for (const e of [0, 1]) {
      if (o[e ? 'j1' : 'j0'] || o[e ? 'jg1' : 'jg0']) continue;  // that end joined something itself: no bead
      const i = e ? (m - 1) * 5 : 0, dd = dist(o.pts[i], o.pts[i + 1]);
      if (dd < bd && joinR(J, o.pts[i], o.pts[i + 1]) > A * .9) { bd = dd; best = [o, e]; }
    }
  }
  if (!best) return null;
  const q = beadsOf(best[0], L.params, doc.w, doc.h, minSig)[best[1]];
  return q ? { ref: [best[0].id, best[1]], q } : null;
}
// how much of the stroke's length runs over clay (R at least half a body), 0..1
function onClay(J, pts, A) {
  const n = pts.length / 5;
  let on = 0, all = 0;
  for (let i = 1; i < n; i++) {
    const x0 = pts[i * 5 - 5], y0 = pts[i * 5 - 4], x1 = pts[i * 5], y1 = pts[i * 5 + 1], seg = Math.hypot(x1 - x0, y1 - y0), m = Math.max(1, Math.ceil(seg / 4));
    for (let q = 0; q < m; q++) { const f = (q + .5) / m; if (joinR(J, lerp(x0, x1, f), lerp(y0, y1, f)) >= A * .5) on += seg / m; }
    all += seg;
  }
  return all > 0 ? on / all : +(joinR(J, pts[0], pts[1]) >= A * .5);
}
/* How far back from this end a stroke laid whole has to reach to sit inside full clay, and along what path. The
   path follows the old line's ridge (re-centred across it every 2 px, turning with it up to 40 degrees), since a
   hand-drawn line carried on from a cut is never quite straight, in line or at its angle. It runs past the cut's
   soft face to where the clay stops rising (an eraser thins it well behind its edge), then 2.5 sigma more, so the
   stroke's rounded start is buried in full clay before the clay under it gives out. null when the clay there isn't
   a line running on behind it (crossed in about a sigma: the side of a line, not its end).
   { p: the path from the end outwards, [x, y, ...]; r: the old line's radius there, for the stroke to start at;
     o: the sideways shift that puts this end on that line's axis } */
function backHold(J, pts, end, base, A, sigK) {
  const n = pts.length / 5, i = (end ? n - 1 : 0) * 5;
  let x = pts[i], y = pts[i + 1], dx = 0, dy = 0;
  for (let q = 1; q < n; q++) { const o = (end ? n - 1 - q : q) * 5; dx = x - pts[o]; dy = y - pts[o + 1]; if (Math.hypot(dx, dy) >= base * .5) break; }
  const l0 = Math.hypot(dx, dy) || 1, u0x = dx / l0, u0y = dy / l0, far = base * 6, R = (a, b) => joinR(J, a, b);
  let ux = u0x, uy = u0y, s = 0, on = -1, top = -1, need = 0, r = 0, prev = -1, gapN = 1, o = [0, 0];
  const p = [x, y];
  while (s < far + base * 3) {
    x += ux * 2; y += uy * 2; s += 2;
    // re-centre on the ridge: the middle of what's over half a body across it, within a radius either side
    const nx = -uy, ny = ux; let w = 0, c = 0;
    for (let t = -base; t <= base; t += 1) { const v = R(x + nx * t, y + ny * t) - A * .5; if (v > 0) { w += v; c += v * t; } }
    if (w > 0) {
      const sh = clamp(c / w, -base * .6, base * .6), qx = x + nx * sh, qy = y + ny * sh, ex = qx - p[p.length - 2], ey = qy - p[p.length - 1], el = Math.hypot(ex, ey) || 1;
      x = qx; y = qy;
      if (Math.abs(sh) < 1.5) {       // (a first big step onto the ridge, from a hand off to one side, isn't a turn)
        const vx = ux * .6 + ex / el * .4, vy = uy * .6 + ey / el * .4, vl = Math.hypot(vx, vy) || 1;
        ux = vx / vl; uy = vy / vl;
      }
      if (ux * u0x + uy * u0y < .77) return null;          // turned past 40 degrees: running along another line
    } else if (gapN === p.length / 2) gapN++;
    p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    const v = R(x, y);
    if (on < 0) { if (v >= A * .9) { on = s; prev = v; } else if (s > far) return null; continue; }
    if (top < 0) {
      if (v > prev + A * .002 && s < on + base * 3) { prev = v; continue; }
      top = s; r = radiusAt(J, x, y, -uy, ux, base); need = 2.5 * Math.max(r, base * .5) * sigK;
      // how far this end sits off the old line's axis, sideways: the stroke is eased onto it (st.jo0 / jo1), and
      // the stretch traced across the gap before the clay moves with it
      const ox = pts[i] - x, oy = pts[i + 1] - y, al = ox * ux + oy * uy, k = Math.min(1, base / (Math.hypot(ox - al * ux, oy - al * uy) || 1));
      o = [-(ox - al * ux) * k, -(oy - al * uy) * k];
      for (let q = 0; q < gapN * 2; q += 2) { p[q] = Math.round((p[q] + o[0]) * 10) / 10; p[q + 1] = Math.round((p[q + 1] + o[1]) * 10) / 10; }
    }
    if (v < A * .85) return null;
    if (s >= top + need) return { p, r, o: o.map(v => Math.round(v * 10) / 10) };
  }
  return null;
}
function radiusAt(J, x, y, nx, ny, base) {
  let a = 0, b = 0;
  while (a < base * 4 && joinR(J, x + nx * a, y + ny * a) >= 1) a += .25;
  while (b < base * 4 && joinR(J, x - nx * b, y - ny * b) >= 1) b += .25;
  return Math.round((a + b) * 5) / 10;
}
const LEVEL_ON = .6;       // a stroke this much over clay levels it (st.lv) rather than adding to it
function updateJoins(L, st, J) {
  if (!J || st.shape === 'circle' || !st.pts.length) return;
  const P = L.params, base = P.size * .5, A = mergeA(P.merge), minSig = .7 / T.S;
  delete st.lv; delete st.lo0; delete st.lo1; delete st.jr0; delete st.jr1; delete st.jp0; delete st.jp1; delete st.jo0; delete st.jo1;
  if (st.pts.length >= 10) joinEnds(L, st, J, base, A, minSig);
  // every joining end carries straight on from clay that runs back behind it (a line whose end was erased, drawn
  // on again): the stroke is laid whole and the two meet per pixel, the higher one winning (st.lv = 2). A cut's
  // face is curved, so a weight that fades in along the centre can't match it off the centre; max of two
  // matching tubes is the tube. Ends onto an old bead, or into the side of a line, keep the fade.
  if ((st.j0 || st.j1) && !st.jb0 && !st.jb1) {
    const sigK = 1 / Math.sqrt(2 * Math.log(A)), h0 = st.j0 ? backHold(J, st.pts, false, base, A, sigK) : 1, h1 = st.j1 ? backHold(J, st.pts, true, base, A, sigK) : 1;
    if (h0 && h1) {
      // it reaches back along the old line far enough to bury its start (st.jp0 / jp1), and starts at that line's
      // width there (st.jr0 / jr1)
      st.lv = 2;
      for (const [e, h] of [['0', h0], ['1', h1]]) if (st['j' + e]) { delete st['je' + e]; st['jp' + e] = h.p; st['jr' + e] = h.r; st['jo' + e] = h.o; }
      return;
    }
  }
  // no end joins anything (it never leaves the clay it's on) and it runs mostly over clay: it levels instead
  if (st.j0 || st.j1 || onClay(J, st.pts, A) < LEVEL_ON) return;
  for (const k of ['jw0', 'jw1', 'je0', 'je1', 'jb0', 'jb1', 'jg0', 'jg1']) delete st[k];
  st.lv = 1;
  const e = st.pts.length - 5;
  if (joinR(J, st.pts[0], st.pts[1]) >= A * .5) st.lo0 = 1;
  if (joinR(J, st.pts[e], st.pts[e + 1]) >= A * .5) st.lo1 = 1;
}
function joinEnds(L, st, J, base, A, minSig) {
  for (const [k, kb, end] of [['j0', 'jb0', false], ['j1', 'jb1', true]]) {
    const b = beadUnder(L, st, J, end, base, A, minSig);
    // measured as if that bead were already gone, since this stroke takes it away
    const less = b && ((x, y) => { const [bx, by, sg, w] = b.q, d2 = ((x - bx) ** 2 + (y - by) ** 2) / (sg * sg); return d2 < 10.24 ? w * Math.exp(-.5 * d2) : 0; });
    const jl = joinLen(J, extPts(st.pts, end, base * 2, base), base * 2, base, A, less), j = Math.round(jl.j * 10) / 10, kw = end ? 'jw1' : 'jw0', ke = end ? 'je1' : 'je0';
    if (j > 0) st[k] = j; else delete st[k];
    if (j > 0 && jl.w) st[kw] = jl.w; else delete st[kw];
    if (j > 0 && jl.e > .5) st[ke] = Math.round(jl.e * 10) / 10; else delete st[ke];
    // starting in the gap just past an old end: no fade; the tube is laid across the gap instead (20-stamps)
    // (j comes out just below 0 when this end starts on that end's rim; 0 with the end on full clay is running
    // back along that stroke, not a gap)
    const o = end ? st.pts.length - 5 : 0, gap = b && !(j > 0) && (jl.j < 0 || joinR(J, st.pts[o], st.pts[o + 1]) - less(st.pts[o], st.pts[o + 1]) < A * .5);
    if (b && (j > 0 || gap)) st[kb] = b.ref; else delete st[kb];
    if (gap) st[end ? 'jg1' : 'jg0'] = 1; else delete st[end ? 'jg1' : 'jg0'];
  }
}
function liveDone() { for (const t of T.liveP.values()) freeTarget(t); T.liveP.clear(); liveViews = null; liveTop = null; if (livePrevN) { liveLastN = livePrevN; liveLastFrom = liveFrom; }
  liveBox = liveAll = null; liveFrom = ''; livePrevN = 0; liveGen0 = -1; }
function renderLive(L, st) {
  if (drawing && drawing.st === st && drawing.J) updateJoins(L, st, drawing.J);
  if (st.fill && st.raw != null) st.near = levelLoops(L, st);
  const views = viewsOf(L), minSig = .7 / T.S, mask = isMask(st), buf = mask ? EBUF : BUF;
  buf.reset(); strokeStamps(st, L.params, buf, doc.w, doc.h, minSig);
  let j = -1;
  if (!mask && !st.stack) {
    j = 0;
    if (views.length > 1) {
      const pts = [];
      for (let k = 0; k < BUF.n; k += 5 * 4) pts.push(BUF.a[k], BUF.a[k + 1], BUF.a[k + 4], 0);
      j = Math.max(touchedBy(pileInfo(L), pts), 0);
    }
  }
  const from = `${st.id}|${j}|${st.lv || 0}|${T.builds}|${T.w}x${T.h}|${views.map(V => V.id).join(',')}`, again = from === liveFrom;
  liveFrom = from;
  if (!again) liveGen0 = fieldGen;
  liveAll = stampBox(buf, minSig, again && liveAll ? liveAll : [Infinity, Infinity, -Infinity, -Infinity]);
  if (!again) livePrevN = 0;
  liveBox = liveChanged(buf, minSig);
  if (!again || st.lv || st.fill) liveBox = liveAll;     // levelling blurs the pile over the whole reach, which grows with it
  const clip = again ? liveBox : null;
  if (mask) {
    liveViews = views.map(V => {
      const t = fieldOf(V), c = t.rect ? rectCtx(t) : null, e = c ? c.erase : T.erase, out = c ? liveRect(V.id, t) : T.live;
      clipTo(e, clip); clearTarget(e); layMask(e, st, EBUF, L.params, minSig);
      clipTo(out, clip); maskInto(t, e, out, st, L.params);
      gl.disable(gl.SCISSOR_TEST);
      return [V, out.tex, true];
    });
    return;
  }
  if (st.lv || st.fill) {    // levelling, or a shape: the stroke drawn on its own, then laid over its pile (FS_LEVEL)
    const V = views[j], t = fieldOf(V), c = t.rect ? rectCtx(t) : null, e = c ? c.erase : T.erase, out = c ? liveRect(V.id, t) : T.live;
    clipTo(e, clip); clearTarget(e); layMask(e, st, BUF, L.params, minSig);
    clipTo(out, clip); maskInto(t, e, out, st, L.params, liveAll);
    gl.disable(gl.SCISSOR_TEST); BUF.reset();
    liveViews = views.map((W, k) => k === j ? [W, out.tex, true] : [W, fieldOf(W).tex]);
    return;
  }
  clipTo(T.live, clip);
  if (st.stack) {
    clearTarget(T.live); drawStamps(T.live, BUF, minSig);
    if (!liveTop || Object.getPrototypeOf(liveTop) !== L) liveTop = Object.assign(Object.create(L), { id: L.id + '/live' });
    liveViews = [...views.map(V => [V, fieldOf(V).tex]), [liveTop, T.live.tex, true]];
  } else {
    const t = fieldOf(views[j]);
    if (t.rect) { clearTarget(T.live); blitRect(t, T.live, false); } else copyInto(t, T.live);
    drawStamps(T.live, BUF, minSig);
    liveViews = views.map((V, k) => k === j ? [V, T.live.tex, true] : [V, fieldOf(V).tex]);
  }
  gl.disable(gl.SCISSOR_TEST); BUF.reset();
}
// a finished stroke into its pile: drawn straight into the field when it can be, else that pile rebuilt
function commitStroke(L, st) {
  liveDone();
  if (dirty.has(L.id)) return;              // a pending rebuild will include it
  const views = viewsOf(L), minSig = .7 / T.S;
  if (views.length > 1 || st.stack) {
    const i = L.strokes.length - 1, k = isMask(st) ? -1 : pileInfo(L).of[i];
    if (k !== 0 || views[0].pile.first === i) { dirty.add(k > 0 ? views[k].id : L.id); for (const V of views) fieldOf(V); request(); return; }
  }
  const src = layerTarget(L), last = liveLastN, from = liveLastFrom;
  liveLastN = 0; liveAdopt = null;
  const same = buf => { if (src.rect || st.lv || st.fill || buf.n !== last) return false; for (let k = 0; k < buf.n; k++) if (buf.a[k] !== livePrev[k]) return false; return true; };
  const gen = fieldGen;
  let adopt;
  if (isMask(st) || st.lv || st.fill) {
    clearTarget(T.erase); EBUF.reset();
    strokeStamps(st, L.params, EBUF, doc.w, doc.h, minSig);
    adopt = same(EBUF);
    layMask(T.erase, st, EBUF, L.params, minSig);
    maskInto(src, T.erase, T.scratch, st, L.params, st.lv && stampBox(EBUF, minSig, [Infinity, Infinity, -Infinity, -Infinity]));
    swapTarget(src, T.scratch);
  } else {
    BUF.reset(); strokeStamps(st, L.params, BUF, doc.w, doc.h, minSig);
    adopt = same(BUF);
    drawStamps(src, BUF, minSig); BUF.reset();
  }
  if (adopt) liveAdopt = { gen: fieldGen, before: gen, id: L.id, from };
}
