/* ════════════════════════════════════════════════════════════════════
   shapes: an outline filled as a flat slab, for reliefs
   ════════════════════════════════════════════════════════════════════ */
/* The Relief drawing tool ('shape' in the code) draws round something and it fills in: level on top, a rounded edge, standing a set height off what's
   under it. A layer of shapes (params.slab) is lit, stacked, shown in 3D and exported like any other, because its field
   says the same things: how far in from the rim a point is, up to the edge's width (FS_SLAB in shaders.js). So Edge is the
   bevel (params.edge, and params.size with it, which the rest of the app goes by), and Height is edge × params.vol.
   A shape is a stroke with st.fill: its pts are the corners of its outline, the fifth number saying which loop of it they
   belong to. While it's being drawn it's the hand's own path, with st.raw (doc px per screen px) saying how much to smooth;
   bakeShape turns that into the outline, mirrored copies included. A hole is the same with st.erase, so it's a mask like
   the eraser's. Shapes in one layer are one body: where they meet the higher wins, and nothing adds up. */
const SLAB_MERGE = .28;
const slabParams = (P, h, e) => ({ ...P, slab: 1, merge: SLAB_MERGE, pool: 0, size: e, edge: e, vol: h / e });
const toolOf = L => L.params.slab ? 'shape' : L.brush;
const shapeLayer = () => { const L = activeLayer(); return L && L.params.slab ? L : null; };
const backTool = () => shapeLayer() ? 'shape' : ui.brush;
const shapeForm = L => L ? { h: L.params.vol * L.params.edge, e: L.params.edge } : ui.shape;
function setShape(L, to, step) {
  const f = { ...shapeForm(L), ...to }, put = () => { const e = L.params.edge; Object.assign(L.params, slabParams(L.params, f.h, f.e)); if (e !== f.e) dirty.add(L.id); };
  ui.shape.h = f.h; ui.shape.e = f.e;
  if (L) step ? mutate(put) : put(); else save();
  request();
}

/* ── the outline ── */
const areaOf = p => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2; };
const turned = p => { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };
// where a→b crosses c→d, as how far along each, or null
function crossing(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-12) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / k, u = ((cx - ax) * ry - (cy - ay) * rx) / k;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [t, u] : null;
}
// evenly spaced points along a path (closed: back to its start too)
function spaced(p, step, closed) {
  const q = closed ? [...p, p[0], p[1]] : p, o = [q[0], q[1]];
  let left = step;
  for (let i = 2; i < q.length; i += 2) {
    const x0 = q[i - 2], y0 = q[i - 1], l = Math.hypot(q[i] - x0, q[i + 1] - y0);
    let a = 0;
    while (a + left <= l) { a += left; left = step; o.push(lerp(x0, q[i], a / l), lerp(y0, q[i + 1], a / l)); }
    left -= l - a;
  }
  if (!closed) o.push(q[q.length - 2], q[q.length - 1]);
  return o;
}
const lengthOf = p => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
// a hand coming back round overshoots its start: where the two ends cross, the tails past it go
function trimTails(p) {
  const n = p.length / 2, far = Math.floor(n * .25);
  for (let i = 0; i < far; i++) for (let j = n - 2; j > n - 2 - far && j > i + 2; j--) {
    const c = crossing(p[i * 2], p[i * 2 + 1], p[i * 2 + 2], p[i * 2 + 3], p[j * 2], p[j * 2 + 1], p[j * 2 + 2], p[j * 2 + 3]);
    if (c) return [lerp(p[i * 2], p[i * 2 + 2], c[0]), lerp(p[i * 2 + 1], p[i * 2 + 3], c[0]), ...p.slice(i * 2 + 2, j * 2 + 2)];
  }
  return p;
}
function smoothed(p, times) {
  for (; times > 0; times--) { const n = p.length; p = p.map((v, i) => (p[(i + n - 2) % n] + 2 * v + p[(i + 2) % n]) / 4); }
  return p;
}
const flipped = (p, sym) => p.map((v, i) => sym === 'x' ? i % 2 ? v : doc.w - v : i % 2 ? doc.h - v : v);
// the path as drawn, as closed loops
function loopsOf(st) {
  if (st.raw == null) {
    const o = [];
    for (let i = 0; i < st.pts.length; i += 5) (o[st.pts[i + 4]] || (o[st.pts[i + 4]] = [])).push(st.pts[i], st.pts[i + 1]);
    return o.filter(p => p && p.length >= 6);
  }
  let p = [], sym = st.sym || 'off';
  for (let i = 0; i < st.pts.length; i += 5) { const x = st.pts[i], y = st.pts[i + 1], n = p.length; if (!n || Math.hypot(x - p[n - 2], y - p[n - 1]) > .05) p.push(x, y); }
  if (p.length < 6) return [];
  const step = st.raw ? Math.max(st.raw * 2.5, lengthOf(p) / 320) : 0;
  if (step) p = trimTails(spaced(p, step));
  // half of it drawn from the mirror to the mirror: the other half carries it on round, as one outline
  if (sym === 'x' || sym === 'y') {
    const k = sym === 'x' ? 0 : 1, c = (k ? doc.h : doc.w) / 2, near = 30 * docPerPx(), n = p.length;
    if (Math.abs(p[k] - c) < near && Math.abs(p[n - 2 + k] - c) < near) {
      let side = 0; for (let i = k; i < n; i += 2) side += p[i] - c;
      p = p.filter((v, i) => { const q = p[(i & ~1) + k] - c; return q * side > 0; });      // what strayed over the line
      if (p.length < 4) return [];
      const a = p.slice(0, 2), b = p.slice(-2); a[k] = b[k] = c;
      p = [...a, ...p, ...b, ...turned(flipped(p, sym))]; sym = 'off';
    }
  }
  if (step && p.length >= 6) p = smoothed(spaced(p, step, true), 4);
  if (p.length < 6) return [];
  const o = [p], cx = doc.w / 2, cy = doc.h / 2;
  if (sym === 'x' || sym === 'xy') o.push(flipped(p, 'x'));
  if (sym === 'y' || sym === 'xy') o.push(flipped(p, 'y'));
  if (sym === 'xy') o.push(flipped(flipped(p, 'x'), 'y'));
  if (sym === 'r6') for (let q = 1; q < 6; q++) { const c = Math.cos(q * Math.PI / 3), s = Math.sin(q * Math.PI / 3); o.push(p.flatMap((v, i) => i % 2 ? [] : [cx + (v - cx) * c - (p[i + 1] - cy) * s, cy + (v - cx) * s + (p[i + 1] - cy) * c])); }
  return o;
}
function windingAt(loops, x, y) {
  let w = 0;
  for (const p of loops) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const y0 = p[j + 1], y1 = p[i + 1];
    if ((y0 > y) !== (y1 > y) && x < p[j] + (y - y0) / (y1 - y0) * (p[i] - p[j])) w += y1 > y0 ? 1 : -1;
  }
  return w;
}
/* The loops and the pieces of them that are really its rim: where an outline crosses itself or its mirror image, the
   stretches inside the shape are left out, or each would cut a groove in the top. Kept for as long as the path is the same. */
const outlines = new WeakMap();
function outlineOf(st) {
  const p = st.pts, key = [p.length, p[p.length - 5], p[p.length - 4], st.raw, st.raw == null ? '' : st.sym + doc.w + ',' + doc.h, p[Math.floor(p.length / 10) * 5]].join();
  let o = outlines.get(p);
  if (o && o.key === key) return o;
  const loops = loopsOf(st).map(q => areaOf(q) < 0 ? turned(q) : q), S = [];
  for (const q of loops) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[j] !== q[i] || q[j + 1] !== q[i + 1]) S.push([q[j], q[j + 1], q[i], q[i + 1], null]);
  let crossed = loops.length > 1;
  for (let a = 0; a < S.length; a++) {
    const A = S[a], x0 = Math.min(A[0], A[2]), x1 = Math.max(A[0], A[2]), y0 = Math.min(A[1], A[3]), y1 = Math.max(A[1], A[3]);
    for (let b = a + 1; b < S.length; b++) {
      const B = S[b];
      if ((B[0] < x0 && B[2] < x0) || (B[0] > x1 && B[2] > x1) || (B[1] < y0 && B[3] < y0) || (B[1] > y1 && B[3] > y1)) continue;
      const c = crossing(A[0], A[1], A[2], A[3], B[0], B[1], B[2], B[3]);
      if (c) { crossed = true; (A[4] || (A[4] = [])).push(c[0]); (B[4] || (B[4] = [])).push(c[1]); }
    }
  }
  const rim = [];
  for (const [ax, ay, bx, by, cuts] of S) {
    const at = [0, ...(cuts || []).sort((a, b) => a - b), 1], l = Math.hypot(bx - ax, by - ay), nx = (ay - by) / l * .02, ny = (bx - ax) / l * .02;
    for (let i = 1; i < at.length; i++) {
      const t = (at[i - 1] + at[i]) / 2, x = lerp(ax, bx, t), y = lerp(ay, by, t);
      if (crossed && !!windingAt(loops, x + nx, y + ny) === !!windingAt(loops, x - nx, y - ny)) continue;
      rim.push(lerp(ax, bx, at[i - 1]), lerp(ay, by, at[i - 1]), lerp(ax, bx, at[i]), lerp(ay, by, at[i]));
    }
  }
  const fan = [];
  for (const q of loops) for (let i = 2; i + 3 < q.length; i += 2) fan.push(q[0], q[1], q[i], q[i + 1], q[i + 2], q[i + 3]);
  o = { key, loops, rim: new Float32Array(rim), fan: new Float32Array(fan), dabs: null, edge: 0 };
  outlines.set(p, o);
  return o;
}
/* A shape's stamps are never drawn. They stand for it wherever the app asks what a stroke covers (undo's box, what's under
   a point, the selection, the 3D mesh): dabs over the inside, and round the rim out to where its edge ends. */
function shapeStamps(st, P, out) {
  const o = outlineOf(st), e = P.edge ?? 8;
  if (!o.dabs || o.edge !== e) {
    const b = [Infinity, Infinity, -Infinity, -Infinity], R = o.rim, d = [];
    for (let i = 0; i < R.length; i += 2) { b[0] = Math.min(b[0], R[i]); b[1] = Math.min(b[1], R[i + 1]); b[2] = Math.max(b[2], R[i]); b[3] = Math.max(b[3], R[i + 1]); }
    if (R.length) {
      const g = clamp(Math.max(b[2] - b[0], b[3] - b[1]) / 22, 5, 60), s = (.25 * g + 2 * e + 2) / 3.2;
      for (let y = b[1] + g / 2; y < b[3]; y += g) for (let x = b[0] + g / 2; x < b[2]; x += g) if (windingAt(o.loops, x, y)) d.push(x, y, g * .25, 1, g * .72);
      let left = 0;
      for (let i = 0; i < R.length; i += 4) {
        const l = Math.hypot(R[i + 2] - R[i], R[i + 3] - R[i + 1]);
        for (; left < l; left += g / 2) d.push(lerp(R[i], R[i + 2], left / l), lerp(R[i + 1], R[i + 3], left / l), s, 1, 1.5);
        left -= l;
      }
    }
    o.dabs = d; o.edge = e;
  }
  const d = o.dabs;
  for (let i = 0; i < d.length; i += 5) out.p(d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4]);
}

/* ── its field ── */
const rimVAO = gl.createVertexArray(), rimBuf = gl.createBuffer(), fanVAO = gl.createVertexArray(), fanBuf = gl.createBuffer();
gl.bindVertexArray(rimVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, rimBuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
gl.bindVertexArray(fanVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, fanBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);
// what maskInto lays over a field: a stroke's stamps, or for a shape how far each texel is from its rim, and whether it's inside
function layMask(t, st, buf, P, minSig) {
  if (!st || !st.fill) { drawStamps(t, buf, minSig); return; }
  fieldGen++;
  const o = outlineOf(st), off = buf.off || [0, 0], r = t.rect || [tile.x, tile.y, tile.w, tile.h];
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h);
  gl.clearColor(1e4, 1e4, 1e4, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  if (!o.rim.length) return;
  gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.MIN, gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
  for (const [pr, vao, buf, data] of [[PR.edge, rimVAO, rimBuf, o.rim], [PR.fan, fanVAO, fanBuf, o.fan]]) {
    gl.useProgram(pr.p); gl.uniform4f(pr.u.uRect, ...r); gl.uniform2f(pr.u.uOff, ...off);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    if (pr === PR.edge) { gl.uniform1f(pr.u.uReach, P.edge * 1.25 + 2 * r[2] / t.w); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / 4); }
    else gl.drawArrays(gl.TRIANGLES, 0, data.length / 2);
  }
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(null);
}
function slabInto(src, e, dst, st, P) {
  fieldGen++;
  gl.disable(gl.BLEND);
  fullscreen(PR.slab, dst, u => {
    bindTex(0, src.tex); bindTex(1, e.tex); gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uE, 1);
    gl.uniform1f(u.uInv, 1 / FIELD.scale); gl.uniform1f(u.uA, mergeA(P.merge)); gl.uniform1f(u.uRad, P.edge); gl.uniform1i(u.uCut, st.erase ? 1 : 0);
  });
}

/* ── drawing one ── */
// whether a point (where 2D shows it) is on one of the layer's shapes
function onShape(L, x, y) {
  const [px, py] = onto(L, x, y);
  let on = false;
  L.strokes.forEach((st, i) => {
    if (!st.fill || (st.erase ? !on : on)) return;
    PIECE.reset(); shapeStamps(st, L.params, PIECE);
    if (!PIECE.n) return;
    const x0 = PIECE.a[0], y0 = PIECE.a[1], lab = !st.erase && L.ops && L.ops.length ? placeStamps(L, i, PIECE, 0) : null;
    if (lab && lab[0] === -2) return;
    if (windingAt(outlineOf(st).loops, px - PIECE.a[0] + x0, py - PIECE.a[1] + y0)) on = !st.erase;
  });
  return on;
}
/* Which layer a shape started at a point goes into, and whether it was made for it. On top: started on a shape, it stands
   on it, on the layer you're on if that's above, else on a new one in the same material; started beside them all, it joins
   the lowest. Join: the layer you're on. A cut goes into the highest shape under the point. */
function shapeHome([x, y], cut) {
  const all = doc.layers.filter(L => L.visible && L.params.slab), under = all.filter(L => onShape(L, x, y)).pop(), on = shapeLayer();
  let L = on;
  if (cut) L = under || on;
  else if (ui.shape.how !== 'join') {
    if (under) L = on && doc.layers.indexOf(on) > doc.layers.indexOf(under) ? on : null;
    else L = all.find(l => l.strokes.length && !l.place) || on;
  }
  if (cut && (!L || !L.strokes.some(s => s.fill && !s.erase))) return [null, false];
  let made = false;
  if (!L) {
    const from = under || on;
    L = newLayer(from ? from.brush : ui.brush, slabParams(from ? from.params : lastParams[ui.brush], ui.shape.h, ui.shape.e));
    L.name = 'Relief'; for (let n = 2; doc.layers.some(l => l.name === L.name); n++) L.name = 'Relief ' + n;
    if (from) { L.seed = from.seed; if (from.place) L.place = from.place; }
    doc.layers.push(L); made = true;
  }
  if (doc.active !== L.id) { doc.active = L.id; ui.brush = L.brush; renderLayers(); renderSettings(false); }
  return [L, made];
}
function dropMade(L, made, snap) {
  if (!made) return;
  doc.layers = doc.layers.filter(l => l !== L); doc.active = snap.active; dirty.delete(L.id);
  if (activeLayer()) ui.brush = activeLayer().brush;
  gcTargets(); afterChange();
}
// how much a loop covers (counted, as the two halves of a figure of eight would cancel out)
function coverOf(p) {
  const X = p.filter((_, i) => !(i % 2)), Y = p.filter((_, i) => i % 2), x = Math.min(...X), y = Math.min(...Y), w = (Math.max(...X) - x) / 24, h = (Math.max(...Y) - y) / 24;
  let n = 0;
  for (let i = 0; i < 576; i++) if (windingAt([p], x + (i % 24 + .5) * w, y + (Math.floor(i / 24) + .37) * h)) n++;
  return n * w * h;
}
// the path into the outline it's kept as; false when it goes round next to nothing
function bakeShape(L, st) {
  const { loops } = outlineOf(st), k = docPerPx() / seenScale(L);
  const area = loops.length ? coverOf(loops[0]) : 0;
  if (area < 60 * k * k || area * 2 / lengthOf(loops[0]) < 3 * k) return false;      // (nor a line there and back, however long)
  st.pts = loops.flatMap((p, q) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(Math.round(p[i] * 100) / 100, Math.round(p[i + 1] * 100) / 100, 0, 0, q); return o; });
  st.sym = 'off'; st.hasP = st.hasT = false;
  for (const key of ['raw', 'shape', 'm']) delete st[key];
  return true;
}
// corner to corner: poly as 2D shows it
function addShape(poly, cut) {
  const snap = snapshot(), [L, made] = shapeHome(poly, cut);
  if (!L) { drawSel(); updateTools(); toast('No relief here to cut'); return; }
  const st = { id: uid(), seed: Math.random() * 1000, sym: ui.sym, erase: cut, fill: 1, raw: 0, pts: [] };
  if (cut) st.size = 1;
  mapPts(poly, (x, y) => onto(L, x, y)).forEach((v, i) => i % 2 ? st.pts.push(v, 0, 0, 0) : st.pts.push(v));
  drawSel();
  if (!bakeShape(L, st)) { dropMade(L, made, snap); updateTools(); return; }
  L.strokes.push(st); dirty.add(L.id);
  $('#empty').classList.add('off');
  commit(snap); renderLayers(); updateTools(); request();
}

/* ── selecting one ── */
// a shape is in a selection when most of it is
function mostIn(poly, a, from, n) { let c = 0; for (let k = from; k < n; k += 5) if (inPoly(poly, a[k], a[k + 1])) c += 5; return c * 2 > n - from; }
function shapesIn(L, poly) {
  const p = mapPts(poly, (x, y) => onto(L, x, y));
  return L.strokes.some((st, i) => {
    if (!st.fill || st.erase) return false;
    PIECE.reset(); shapeStamps(st, L.params, PIECE);
    const lab = L.ops && L.ops.length ? placeStamps(L, i, PIECE, 0) : null;
    return PIECE.n > 0 && !(lab && lab[0] === -2) && mostIn(p, PIECE.a, 0, PIECE.n);
  });
}
// the same shape moved by d, as a stroke of layer to (for a stamp)
function shapePiece(L, st, d, to) {
  const pts = st.pts.slice();
  for (let i = 0; i < pts.length; i += 5) [pts[i], pts[i + 1]] = onto(to, ...seen(L, pts[i] + d[0], pts[i + 1] + d[1]));
  const n = { id: uid(), seed: st.seed, sym: 'off', erase: !!st.erase, fill: 1, hasP: false, hasT: false, pts, bs: to.params.size };
  if (st.grp) n.grp = st.grp;
  if (st.erase) n.size = 1;
  return n;
}

/* ── its controls ── */
const shapeSliders = (of, many = () => [of()]) => [
  slider({ label: 'Height', min: 2, max: 90, step: 1, hist: () => !!of(), title: 'How far it stands up ([ and ])', get: () => Math.round(shapeForm(of()).h), set: v => { for (const M of many()) setShape(M, { h: v }); } }),
  slider({ label: 'Edge', min: 2, max: 40, step: 1, hist: () => !!of(), title: 'Crisp to soft', get: () => Math.round(shapeForm(of()).e), set: v => { for (const M of many()) setShape(M, { e: v }); } })];
function shapeSettings() {
  const L = shapeLayer(), brush = L ? L.brush : ui.brush, K = look(shapeLayer);
  const how = picks([['top', 'On top', 'Started on a relief, it stands on it', 'top'], ['join', 'Join', 'Becomes part of the relief on this layer', 'join'], ['cut', 'Cut', isTouchUI ? 'Cuts a hole' : 'Cuts a hole. Or hold ⌥ to cut one', 'cut']],
    () => ui.shape.how, v => { ui.shape.how = v; dropSel(); save(); }, 'What it does');
  const [height, edge] = shapeSliders(shapeLayer);
  return { chip: layerChip('', L), quietChip: true, key: [height, K.presets, K.color],
    main: [[how,
      picks([['free', 'Freehand', 'Draw round it', 'free'], ['poly', 'Polygonal', `${isTouchUI ? 'Tap' : 'Click'} corner to corner round it`, 'poly']], () => ui.shape.poly ? 'poly' : 'free', v => { ui.shape.poly = v === 'poly'; dropSel(); save(); }, 'How you draw it'),
      corners && corners.pts.length >= 6 ? closeButton() : null]],
    // the material of the shapes on this layer, or of the next one
    more: [h('div', { class: 'srow' }, edge), h('div', { class: 'srow' }, picks(TOOLS.map(b => [b, NAMES[b], null, presetBall(b, brush === b && L ? L.params : lastParams[b])]), () => brush, b => { if (b === brush) return; if (L) turnLayer(L, b); else { doc.active = null; ui.brush = b; afterChange(); } }, 'Material')), K.finish, K.light] };
}
