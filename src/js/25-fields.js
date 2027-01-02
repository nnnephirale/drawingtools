/* ════════════════════════════════════════════════════════════════════
   field building
   ════════════════════════════════════════════════════════════════════ */
const T = { S: 1, w: 0, h: 0, layers: new Map(), live: null, scratch: null, erase: null, group: null, rectTmp: new Map(), liveP: new Map(), builds: 0 };
const dirty = new Set();
let needsDraw = true;

function drawStamps(target, buf, minSig) {
  fieldGen++;
  if (!buf.n) return;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
  gl.viewport(0, 0, target.w, target.h);
  gl.useProgram(PR.stamp.p);
  const r = target.rect;      // a pile's target covers only its part of the board
  if (r) gl.uniform4f(PR.stamp.u.uRect, r[0], r[1], r[2], r[3]); else gl.uniform4f(PR.stamp.u.uRect, tile.x, tile.y, tile.w, tile.h);
  gl.uniform1f(PR.stamp.u.uMinSigma, minSig);
  gl.uniform1f(PR.stamp.u.uScale, FIELD.scale);
  gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
  gl.bindVertexArray(stampVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, buf.a.subarray(0, buf.n), gl.DYNAMIC_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, buf.n / 5);
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}
function copyInto(src, dst) {
  gl.disable(gl.BLEND);
  fullscreen(PR.copy, dst, u => { bindTex(0, src.tex); gl.uniform1i(u.uSrc, 0); });
}
function eraseInto(src, eTarget, dst) {
  fieldGen++;
  gl.disable(gl.BLEND);
  fullscreen(PR.erase, dst, u => { bindTex(0, src.tex); bindTex(1, eTarget.tex); gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uE, 1); gl.uniform1f(u.uInv, 1 / FIELD.scale); });
}
/* A mask stroke into dst: the eraser cuts; Flatten and Roll reshape what's under them (FS_MOD in shaders.js).
   Strokes stay raw either way, so every slider still retunes the material they pressed. */
const isMask = st => !!(st && (st.erase || st.mod));
function maskInto(src, eTarget, dst, st, P, box, off) {      // (off: how far the mask was carried by a move)
  if (st && st.fill) { if (P.slab || st.erase) slabInto(src, eTarget, dst, st, P); else fillInto(src, eTarget, dst, st, P, off); return; }
  if (st && st.lv) { levelInto(src, eTarget, dst, P, box, st.lv === 2); return; }
  if (!st || !st.mod) { eraseInto(src, eTarget, dst); return; }
  fieldGen++;
  gl.disable(gl.BLEND);
  fullscreen(PR.mod, dst, u => {
    bindTex(0, src.tex); bindTex(1, eTarget.tex); gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uE, 1);
    gl.uniform1f(u.uInv, 1 / FIELD.scale); gl.uniform1f(u.uK, st.k ?? .5); gl.uniform1i(u.uKind, st.mod === 'roll' ? 1 : 0); gl.uniform1f(u.uA, mergeA(P.merge));
  });
}
/* A levelling stroke (st.lv, 27-piles) into dst: dst gets src, and inside the stroke's box (doc px) the clay is
   blurred by about the stroke's radius and laid under it (FS_LEVEL). Only the box is worked: three passes there
   and one copy (under whatever limit the caller set), so it costs what the stroke covers. */
const LVT = new Map();
function lvTmp(t) {
  const key = t.w + 'x' + t.h;
  let c = LVT.get(key);
  if (!c) { if (LVT.size > 4) { for (const p of LVT.values()) p.forEach(freeTarget); LVT.clear(); } c = [makeTarget(t.w, t.h, FIELD), makeTarget(t.w, t.h, FIELD)]; LVT.set(key, c); }
  return c;
}
function pxBox(t, b, pad) {         // doc-px box b on field target t, grown by pad texels: [x, y, w, h] for gl.scissor
  const W = t.rect ? T.w : t.w, Hh = t.rect ? T.h : t.h;      // (an export's fields are their own size, not the screen's)
  const sx = W / tile.w, sy = Hh / tile.h, ox = t.rect ? t.tx : 0, oy = t.rect ? Hh - t.ty - t.h : 0;
  const x0 = Math.max(Math.floor((b[0] - tile.x) * sx) - 1 - pad - ox, 0), x1 = Math.min(Math.ceil((b[2] - tile.x) * sx) + 1 + pad - ox, t.w);
  const y0 = Math.max(Math.floor(Hh - (b[3] - tile.y) * sy) - 1 - pad - oy, 0), y1 = Math.min(Math.ceil(Hh - (b[1] - tile.y) * sy) + 1 + pad - oy, t.h);
  return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
}
// (join = true: a stroke joining a cut end, st.lv = 2: no blur and no blend, just the higher of the two)
function levelInto(src, eTarget, dst, P, box, join) {
  fieldGen++;
  gl.disable(gl.BLEND);
  copyInto(src, dst);
  const b = box || [tile.x, tile.y, tile.x + tile.w, tile.y + tile.h], [A, B] = lvTmp(src);
  const step = Math.max(.35, P.size * .5 * .7 * (src.rect ? T.S : src.w / tile.w) / 3), reach = Math.ceil(step * 6) + 2;
  gl.enable(gl.SCISSOR_TEST);
  if (!join) {
    gl.scissor(...pxBox(src, b, reach));
    fullscreen(PR.blur, A, u => { bindTex(0, src.tex); gl.uniform1i(u.uSrc, 0); gl.uniform2f(u.uDir, step / src.w, 0); });
  }
  gl.scissor(...pxBox(src, b, 0));
  if (!join) fullscreen(PR.blur, B, u => { bindTex(0, A.tex); gl.uniform1i(u.uSrc, 0); gl.uniform2f(u.uDir, 0, step / src.h); });
  fullscreen(PR.level, dst, u => {
    bindTex(0, src.tex); bindTex(1, eTarget.tex); bindTex(2, B.tex); gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uE, 1); gl.uniform1i(u.uB, 2);
    gl.uniform1f(u.uInv, 1 / FIELD.scale); gl.uniform1f(u.uA, mergeA(P.merge)); gl.uniform1f(u.uJoin, join ? 1 : 0);
  });
  gl.disable(gl.SCISSOR_TEST);
}
function addInto(src, dst, over) {      // over: the higher of the two instead (shapes never add up)
  fieldGen++;
  gl.enable(gl.BLEND); gl.blendEquation(over ? gl.MAX : gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
  fullscreen(PR.copy, dst, u => { bindTex(0, src.tex); gl.uniform1i(u.uSrc, 0); });
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
}
// ctx = { field, scratch, erase, group, minSig } (group only needed once the layer has moves). L may be one
// pile of a layer (27-piles.js): then only that pile's strokes are drawn, and the masks that came after it began.
const skipIn = (P, st, i) => !!P && (isMask(st) ? i < P.first || !inGroup(P.grp, st.grp) : !P.keep.has(i));
function buildLayer(L, ctx, bounds) {
  T.builds++;           // a field was rebuilt: what was kept from it (the stroke in progress, the scene) is stale
  if (L.ops && L.ops.length) { buildMoved(L, ctx, bounds); return; }
  clearTarget(ctx.field);
  BUF.reset();
  const P = L.pile;
  for (let i = 0; i < L.strokes.length; i++) {
    const st = L.strokes[i];
    if (skipIn(P, st, i)) continue;
    if (isMask(st) || st.lv || st.fill) {
      drawStamps(ctx.field, BUF, ctx.minSig); BUF.reset();
      clearTarget(ctx.erase); EBUF.reset();
      strokeStamps(st, L.params, EBUF, doc.w, doc.h, ctx.minSig);
      if (bounds && st.fill && !st.erase) growBounds(bounds, EBUF, 0);
      layMask(ctx.erase, st, EBUF, L.params, ctx.minSig);
      maskInto(ctx.field, ctx.erase, ctx.scratch, st, L.params, st.lv && stampBox(EBUF, ctx.minSig, [Infinity, Infinity, -Infinity, -Infinity]));
      swapTarget(ctx.field, ctx.scratch);
    } else {
      const n0 = BUF.n;
      strokeStamps(st, L.params, BUF, doc.w, doc.h, ctx.minSig);
      if (bounds) growBounds(bounds, BUF, n0);
    }
  }
  drawStamps(ctx.field, BUF, ctx.minSig); BUF.reset();
}
/* Moves. A lasso move is an op on the layer, not an edit of its strokes: { at, poly, dx, dy, del, only }, where at
   is how many strokes existed when it was made, and it applies to their stamps only. A stamp inside poly
   (in that moment's coordinates, i.e. after the earlier ops) shifts by (dx, dy), or goes, with del. So every
   raw sample survives (off the board too: nothing is ever clipped), the sliders still retune moved strokes,
   and undo is just the op list. A stamp goes wholly to one side of the lasso, so a cut closes round, like
   the liquid it is. With only (stroke ids), it leaves every other stroke alone.
   What a move took is rebuilt on its own (ctx.group) and laid on top at the moment of the move: older erasures
   where it lands don't touch it, and anything drawn later sits above.
   Masks (erase, Flatten, Roll) are never split by a lasso. One worked on everything under it when it was made, so
   it goes on doing so, whole, to what moved and to what stayed: a trimmed edge keeps its trim though the eraser
   ran outside the lasso, and taking a piece away doesn't uncut its neighbour. */
const PIECE = new FBuf();
const polyBox = new WeakMap();
function inPoly(poly, x, y) {
  let b = polyBox.get(poly);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < poly.length; i += 2) { b[0] = Math.min(b[0], poly[i]); b[1] = Math.min(b[1], poly[i + 1]); b[2] = Math.max(b[2], poly[i]); b[3] = Math.max(b[3], poly[i + 1]); }
    polyBox.set(poly, b);
  }
  if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return false;
  let c = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// moves stroke i's stamps (buf from `from`) to where the layer's ops put them; per stamp, the last op that
// moved it (-1: never moved, -2: deleted). tree (opTree): also which run of moves each one took, as lab.way
function opTree() { return { to: new Map(), ways: [[]] }; }
function placeStamps(L, i, buf, from, tree) {
  const whole = L.strokes[i].fill;      // a shape is never cut through: it goes whole, with whatever holds most of it
  const a = buf.a, lab = new Int16Array((buf.n - from) / 5).fill(-1), way = tree && (lab.way = new Int32Array(lab.length));
  L.ops.forEach((op, j) => {
    if (op.at <= i || (op.only && !op.only.includes(L.strokes[i].id))) return;
    if (whole && op.poly && !mostIn(op.poly, a, from, buf.n)) return;
    for (let k = from, q = 0; k < buf.n; k += 5, q++) {
      if (lab[q] === -2 || (op.poly && !whole && !inPoly(op.poly, a[k], a[k + 1]))) continue;
      if (op.del) lab[q] = -2;
      else {
        a[k] += op.dx; a[k + 1] += op.dy; lab[q] = j;
        if (way) {
          const key = way[q] + ':' + j; let w = tree.to.get(key);
          if (w === undefined) { w = tree.ways.length; tree.ways.push([...tree.ways[way[q]], j]); tree.to.set(key, w); }
          way[q] = w;
        }
      }
    }
  });
  return lab;
}
// how far a mask made as stroke i has since been carried by clay that took these moves
function carriedBy(ops, way, i) { let x = 0, y = 0; for (const j of way) if (ops[j].at > i) { x += ops[j].dx; y += ops[j].dy; } return [x, y]; }
function buildMoved(L, ctx, bounds) {
  // one group for each run of moves some clay took: only clay that has moved together can share its masks
  const ops = L.ops, tree = opTree(), groups = new Map(), reach = (b, buf, from = 0) => {
    const a = buf.a;
    for (let k = from; k < buf.n; k += 5) {
      const e = Math.max(a[k + 2], ctx.minSig) * 3.2 + 2;
      if (a[k] - e < b[0]) b[0] = a[k] - e; if (a[k + 1] - e < b[1]) b[1] = a[k + 1] - e; if (a[k] + e > b[2]) b[2] = a[k] + e; if (a[k + 1] + e > b[3]) b[3] = a[k + 1] + e;
    }
    return b;
  }, none = () => [Infinity, Infinity, -Infinity, -Infinity];
  clearTarget(ctx.field); BUF.reset();
  const flush = () => { drawStamps(ctx.field, BUF, ctx.minSig); BUF.reset(); };
  const eraseWith = (t, stamps) => {
    clearTarget(ctx.erase); layMask(ctx.erase, stamps.st, stamps, L.params, ctx.minSig);
    maskInto(t, ctx.erase, ctx.scratch, stamps.st, L.params, stamps.st && stamps.st.lv && stampBox(stamps, ctx.minSig, none()), stamps.off); swapTarget(t, ctx.scratch);
  };
  const place = j => {
    for (const g of groups.values()) if (g.last === j) {
      flush(); clearTarget(ctx.group);
      for (const p of g.list) p.erase ? eraseWith(ctx.group, p) : drawStamps(ctx.group, p, ctx.minSig);
      addInto(ctx.group, ctx.field, L.params.slab);
    }
  };
  let oi = 0;
  for (let i = 0; i <= L.strokes.length; i++) {
    while (oi < ops.length && ops[oi].at <= i) place(oi++);
    if (i === L.strokes.length) break;
    const st = L.strokes[i], erase = !!(st.lv || st.fill);     // (a levelling stroke or a shape is clay, laid over like a mask)
    if (skipIn(L.pile, st, i)) continue;
    PIECE.reset(); strokeStamps(st, L.params, PIECE, doc.w, doc.h, ctx.minSig);
    const a = PIECE.a;
    if (isMask(st)) {
      if (!PIECE.n) continue;
      const mb = reach(none(), PIECE);
      for (const g of groups.values()) {
        if (g.last < oi) continue;                // already back in the field
        const [dx, dy] = carriedBy(ops, tree.ways[g.way], i), b = g.b;
        if (mb[0] + dx > b[2] || mb[2] + dx < b[0] || mb[1] + dy > b[3] || mb[3] + dy < b[1]) continue;
        const m = new FBuf(PIECE.n + 5); m.erase = true; m.st = st; m.off = [dx, dy];
        for (let k = 0; k < PIECE.n; k += 5) m.p(a[k] + dx, a[k + 1] + dy, a[k + 2], a[k + 3], a[k + 4]);
        g.list.push(m);
      }
      flush(); PIECE.st = st; eraseWith(ctx.field, PIECE);
      continue;
    }
    const x0 = a[0], y0 = a[1], lab = placeStamps(L, i, PIECE, 0, tree);
    if (erase) { flush(); EBUF.reset(); EBUF.st = st; }
    const stay = erase ? EBUF : BUF, n0 = stay.n, mine = new Map();
    for (let k = 0, q = 0; k < PIECE.n; k += 5, q++) {
      const j = lab[q];
      if (j === -2) continue;
      let out = stay;
      if (j >= 0) {
        const w = lab.way[q];
        out = mine.get(w);
        if (!out) {
          let g = groups.get(w);
          if (!g) groups.set(w, g = { way: w, last: j, list: [], b: none() });
          out = g.list[g.list.length - 1];
          if (!out || erase || out.erase) { out = new FBuf(1024); out.erase = erase; out.st = st; out.off = [PIECE.a[0] - x0, PIECE.a[1] - y0]; g.list.push(out); }   // draws pool; masks keep their place
          out.from = out.n; mine.set(w, out);
        }
      }
      out.p(a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4]);
      if (bounds && (!erase || st.fill) && j >= 0) growBounds(bounds, out, out.n - 5);
    }
    for (const [w, out] of mine) reach(groups.get(w).b, out, out.from);
    if (erase) { if (EBUF.n) { if (bounds && st.fill) growBounds(bounds, EBUF, 0); eraseWith(ctx.field, EBUF); } }
    else if (bounds) growBounds(bounds, BUF, n0);
  }
  flush();
}
// every stamp of the layer where it now sits: fn(x, y, r, erase, stroke)
function eachPlaced(L, fn) {
  for (let i = 0; i < L.strokes.length; i++) {
    const st = L.strokes[i];
    PIECE.reset(); strokeStamps(st, L.params, PIECE, doc.w, doc.h, .7 / (T.S || 1));
    const lab = L.ops && L.ops.length ? placeStamps(L, i, PIECE, 0) : null;
    for (let k = 0, q = 0; k < PIECE.n; k += 5, q++) if (!lab || lab[q] !== -2) fn(PIECE.a[k], PIECE.a[k + 1], PIECE.a[k + 4], isMask(st), st);
  }
}
function growBounds(b, buf, from) {
  const a = buf.a;
  for (let i = from; i < buf.n; i += 5) {
    const e = a[i + 2] * 2.2;
    if (a[i] - e < b[0]) b[0] = a[i] - e; if (a[i + 1] - e < b[1]) b[1] = a[i + 1] - e;
    if (a[i] + e > b[2]) b[2] = a[i] + e; if (a[i + 1] + e > b[3]) b[3] = a[i + 1] + e;
  }
}
function liveCtx(L) { return { field: layerTarget(L), scratch: T.scratch, erase: T.erase, group: T.group, minSig: .7 / T.S }; }
function layerTarget(L) {
  let t = T.layers.get(L.id);
  if (!t) { t = makeTarget(T.w, T.h, FIELD); clearTarget(t); T.layers.set(L.id, t); dirty.add(L.id); request(); }   // a target born mid-composite still needs its build frame
  return t;
}
function resizeTargets(w, hgt) {
  for (const t of T.layers.values()) freeTarget(t);
  T.layers.clear(); freeRectTmp();
  freeTarget(T.live); freeTarget(T.scratch); freeTarget(T.erase); freeTarget(T.group);
  T.w = w; T.h = hgt;
  T.live = makeTarget(w, hgt, FIELD); T.scratch = makeTarget(w, hgt, FIELD); T.erase = makeTarget(w, hgt, FIELD); T.group = makeTarget(w, hgt, FIELD);
  for (const L of doc.layers) dirty.add(L.id);
}
function gcTargets() {
  const keep = new Set(doc.layers.flatMap(L => viewsOf(L).map(V => V.id)));
  for (const [id, t] of T.layers) if (!keep.has(id) && !(layerById(id))) { freeTarget(t); T.layers.delete(id); }
}

