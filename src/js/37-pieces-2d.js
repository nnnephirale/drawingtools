/* ════════════════════════════════════════════════════════════════════
   pieces in 2D: the drawing seen front on, each piece at its depth, and drawing on them there
   ════════════════════════════════════════════════════════════════════ */
/* Once a layer has a place (36-pieces), 2D is the 3D scene seen straight on, from a fixed point over the middle of the
   home: the drawing's own plane stays exactly where it always was, a piece nearer you is larger, one behind smaller, a
   tilted one foreshortened, and all of them throw their shadow on the paper. With no piece moved none of this runs, and
   2D is the flat picture it always was (compositeScreen). */
const flatDist = () => Math.max(doc.h / (2 * Math.tan(FOV / 2)), 2400);      // how far off 2D looks from, doc px
const flatEye = () => [doc.w / 2, doc.h / 2, flatDist()];
// the part uv of the tile on a w × h target, as a camera like camera3D's
function flatCamera(w, uv) {
  const [ex, ey, D] = flatEye(), E = Math.hypot(tile.w, tile.h) * .7 + 200 + Math.max(0, ...doc.layers.map(placeReach));
  const n = Math.max(.05, 1 - E / D), f = 1 + E / D, a = (f + n) / (f - n), b = 2 * f * n / (f - n);
  const sx = 2 / (tile.w * uv[2]), tx = -2 * (tile.x / tile.w + uv[0]) / uv[2] - 1, sy = -2 / (tile.h * uv[3]), ty = 2 * (1 + tile.y / tile.h - uv[1]) / uv[3] - 1;
  // clip w is 1 - z / D: 1 on the drawing's plane, less as a piece comes nearer
  const m = new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, -(sx * ex + tx) / D, -(sy * ey + ty) / D, -a / D, -1 / D, tx, ty, a - b, 1]);
  return { mvp: m, eye: [ex, ey, D], rot: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), ppd: w / (tile.w * uv[2]), at: [tile.x + tile.w / 2, tile.y + tile.h / 2] };
}
// how far back the paper lies: at the drawing's plane, or behind the furthest piece
const groundZ = () => Math.min(0, ...doc.layers.filter(L => L.place && inked(L)).map(L => {
  const b = layerBox(L), m = placeOf(L.place); return Math.min(...[[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(p => m.to([...p, 0])[2])); }));
let groundT = 0;      // when 3D was left: the paper's shadow fades in from there
/* The pieces and their shadow over what target already holds. Drawn in bands no larger than a screen, so an export at
   any size needs no more memory than the window does. fine < 1 shades fewer pixels and stretches them: on a dense screen,
   while a stroke is being drawn, so the pen isn't left waiting (3D does the same while it turns). */
const BAND = 6e6, LIVE_PX = 1.5e6;
let liveSun = null, liveFrame = 0;
function drawPieces(target, uv, amt = 1, fine = 1) {
  const w = target.w, hh = target.h, li = lightOf();
  SCN = { S: SC, mode: 0, li };
  const n = Math.ceil(w * hh / BAND), step = Math.ceil(hh / n);
  for (let y = 0; y < hh; y += step) {
    const bh = Math.min(step, hh - y), part = [uv[0], uv[1] + uv[3] * y / hh, uv[2], uv[3] * bh / hh];
    const V = scene3D(w, bh, flatCamera(w, part));
    if (!V.views.length) return;
    const mw = Math.round(w * fine), mh = Math.round(bh * fine), ms = ensureMS(mw, mh), live = fine < 1;
    // the light map, every other frame of a stroke: its shadow a frame behind can't be seen, and the map costs as much as the pieces
    const sh = target === SCR.t && !ui.previewShadows ? (ensureSun(), null) : live && liveSun && liveFrame % 2 ? liveSun : drawSun(V, li);
    liveSun = live ? sh : null;
    drawMesh(V, ms, mw, mh, null, li, sh);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, ms.lo.fb);
    gl.blitFramebuffer(0, 0, mw, mh, 0, 0, mw, mh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, w, bh);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (sh && amt > 0) fullscreen(PR.ground, target, u => {
      gl.uniform4f(u.uView, ...uv); gl.uniform2f(u.uDoc, tile.w, tile.h); gl.uniform2f(u.uOrg, tile.x, tile.y);
      gl.uniform3f(u.uEye, ...V.cam.eye); gl.uniform1f(u.uGz, groundZ()); gl.uniformMatrix4fv(u.uSunM, false, sh.m);
      gl.uniform1f(u.uSunSoft, li.soft); gl.uniform1f(u.uQ, live ? 1 / 3 : 1); gl.uniform1f(u.uAmt, .42 * (li.Lt.shade ?? 1) * amt);
      bindTex(8, sun.tex); bindTex(9, sun.tex); gl.uniform1i(u.uSunD, 8); gl.uniform1i(u.uSunC, 9);
    });
    // the band's own pixels
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); gl.viewport(0, y, w, bh);
    gl.useProgram(PR.copy.p); bindTex(0, ms.lo.tex); gl.uniform1i(PR.copy.u.uSrc, 0);
    gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  }
}
// pieces are drawn together, so a picture is either under all of them or over all of them
function piecePics(top, target, view, screen) {
  const N = doc.layers.length;
  for (let k = top ? N : 0; k <= (top ? N : N - 1); k++) picsAt(k, target, view, screen);
}
// the screen, whole every time: compositeScreen's part redraws know only a flat picture
function compositePieces() {
  const w = canvas.width, h = canvas.height, uv = closeup.uv;
  if (!SCR.t || SCR.t.w !== w || SCR.t.h !== h) { freeTarget(SCR.t); SCR.t = makeTarget(w, h, FMT8); }
  SCR.key = SCR.rest = ''; liveAdopt = null; scrClip = null;
  SCN = { S: SC, mode: 0, li: lightOf() };
  liveFrame++;
  if (drawing && liveViews) {
    liveMesh = new Map(); liveMesh.n = liveFrame;
    for (const [V, tex, live] of liveViews) if (live) liveMesh.set(V, [T.live, ...T.liveP.values()].find(t => t.tex === tex));
  }
  drawBg(SCR.t, false, uv);
  piecePics(false, SCR.t, uv, true);
  const age = reduceMotion ? 1 : (performance.now() - groundT) / 320;
  try { drawPieces(SCR.t, uv, clamp(1 - Math.pow(1 - clamp(age, 0, 1), 3), 0, 1), drawing || selDrag || ltDrag ? Math.min(1, Math.sqrt(LIVE_PX / (w * h))) : 1); } finally { liveMesh = null; }
  piecePics(true, SCR.t, uv, true);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, SCR.t.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (age < 1) requestAnimationFrame(request);
}
// the patches a view with a stroke in progress needs: its pile's, and any the stroke's box reaches
function livePatches(g, V) {
  const p = V.pile || (V.strokes.length && Object.getPrototypeOf(V) === Object.prototype ? pileInfo(V).piles[0] : null), all = [0, 0, 1, 1];
  const list = p && p.pts.length ? pilePatches(all, g, p.whole || Object.defineProperty(p, 'whole', { value: { pts: p.pts } }).whole).slice() : [], has = new Set(list.map(o => o.join()));
  const b = liveAll && isFinite(liveAll[0]) ? liveAll : null, cw = tile.w / g.nx, ch = tile.h / g.ny;
  // on the same steps as pilePatches' own
  if (b) for (let j = -1; j < g.ny + 1; j += PATCH) for (let i = -1; i < g.nx + 1; i += PATCH) {
    if (tile.x + (i + PATCH + 1) * cw < b[0] || tile.x + (i - 1) * cw > b[2] || tile.y + (j + PATCH + 1) * ch < b[1] || tile.y + (j - 1) * ch > b[3]) continue;
    const o = [i / g.nx, 1 - (j + PATCH) / g.ny];
    if (!has.has(o.join())) list.push(o);
  }
  return list;
}

/* Pointing at a piece. seen: where a point of a layer's own shows on the sheet; onto: the point of the layer under a
   point of the sheet. For a layer that was never moved both leave the point alone. */
function seen(L, x, y) {
  if (!L || !L.place) return [x, y];
  const [ex, ey, D] = flatEye(), p = placeOf(L.place).to([x, y, 0]), k = D / Math.max(D - p[2], D * .05);
  return [ex + (p[0] - ex) * k, ey + (p[1] - ey) * k];
}
function onto(L, x, y) {
  if (!L || !L.place) return [x, y];
  const m = placeOf(L.place), a = m.from(flatEye()), b = m.from([x, y, 0]), d = a[2] - b[2];
  let t = Math.abs(d) < 1e-6 ? 4 : a[2] / d;      // a piece turned edge on is never met: as far as is sensible, then
  if (!(t > 0 && t < 4)) t = 4;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
const pointOn = (L, e) => onto(L, ...screenToDoc(e.clientX, e.clientY));
const mapPts = (P, f) => { const o = []; for (let i = 0; i < P.length; i += 2) o.push(...f(P[i], P[i + 1])); return o; };
// how much larger than drawn a layer's middle shows
const seenScale = L => { if (!L || !L.place) return 1; const D = flatDist(); return D / Math.max(D - L.place.z, D * .05); };
// a layer's part as it shows in 2D, grown by g and by its thickness
function seenPart(L, g = 0) {
  const b = growBox(layerBox(L), g), m = placeOf(L.place), [ex, ey, D] = flatEye(), t = L.params.size * L.params.vol * ui.depth, o = [Infinity, Infinity, -Infinity, -Infinity];
  for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [-t, t]) {
    const p = m.to([x, y, z]), k = D / Math.max(D - p[2], D * .05), u = ex + (p[0] - ex) * k, v = ey + (p[1] - ey) * k;
    o[0] = Math.min(o[0], u); o[1] = Math.min(o[1], v); o[2] = Math.max(o[2], u); o[3] = Math.max(o[3], v);
  }
  return o;
}
// inkBox, with the pieces where 2D shows them
function shownBox(pad = () => 0) {
  if (!anyPlaced()) return inkBox(pad);
  let b = null;
  for (const L of doc.layers) if (L.visible && L.strokes.length) {
    const one = L.place ? seenPart(L, pad(L)) : layerInk(L, pad);
    b = boxOr(b, one);
  }
  return b;
}
const layerInk = (L, pad) => { const p = pileInfo(L).piles.some(p => p.b[2] > p.b[0]); return p ? growBox(layerBox(L), pad(L)) : null; };
/* What the tile must hold besides the window: a piece's own part of the sheet, wherever it now shows, and, for the
   one being drawn on, whatever of it the window looks at (no further out than a window past its own edge). */
function placedPart() {
  let b = null;
  if (!cssW || !anyPlaced()) return b;
  const W = winBox(), w = W[2] - W[0], hh = W[3] - W[1];
  for (const L of doc.layers) if (L.place && inked(L)) {
    const own = layerBox(L), s = seenPart(L);
    if (s[0] > W[2] || s[2] < W[0] || s[1] > W[3] || s[3] < W[1]) continue;
    b = boxOr(b, own);
    if (L.id !== doc.active || three.on) continue;
    const c = [[W[0], W[1]], [W[2], W[1]], [W[0], W[3]], [W[2], W[3]]].map(p => onto(L, ...p)), lim = growBox(own, w * .5, hh * .5);
    b = boxOr(b, [Math.max(lim[0], Math.min(...c.map(p => p[0]))), Math.max(lim[1], Math.min(...c.map(p => p[1]))), Math.min(lim[2], Math.max(...c.map(p => p[0]))), Math.min(lim[3], Math.max(...c.map(p => p[1])))]);
  }
  return b;
}

/* A picture of part of the sheet (r, doc px) at scale S, pieces and all: the screen's own fields when they already hold
   what's needed, or sharper ones built for the moment. Exports and session thumbnails. */
function renderPieces(S, transparent, r) {
  const w = Math.max(1, Math.round(r.w * S)), hh = Math.max(1, Math.round(r.h * S)), was = { tile, w: T.w, h: T.h, S: T.S, scn: SCN }, ink = tile3D();
  const need = ink ? rectOf(growBox(boxOf(ink), 6)) : r, moved = !(boxIn(boxOf(need), boxOf(tile), 2) && T.S >= S * .85);
  if (moved) {
    tile = need; const k = Math.min(Math.max(S, T.S), 3, resCap(need));
    T.S = Math.max(1, Math.round(need.w * k)) / need.w; resizeTargets(Math.max(1, Math.round(need.w * k)), Math.max(1, Math.round(need.h * k)));
  }
  let out;
  try {
    for (const L of doc.layers) if (L.strokes.length) for (const V of viewsOf(L)) fieldOf(V);
    for (const id of [...dirty]) rebuildId(id);
    dirty.clear();
    out = makeTarget(w, hh, FMT8);
    const uv = [(r.x - tile.x) / tile.w, 1 - (r.y + r.h - tile.y) / tile.h, r.w / tile.w, r.h / tile.h];
    SCN = { S: SC, mode: 0, li: lightOf() };
    // the ground is laid over exactly this part of the sheet; the pieces are drawn from wherever their fields lie
    onTile(r, () => { drawBg(out, transparent); piecePics(false, out, WHOLE); });
    drawPieces(out, uv);
    onTile(r, () => piecePics(true, out, WHOLE));
    const px = new Uint8Array(w * hh * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { cv: pixelCanvas(px, w, hh), cw: w, ch: hh };
  } finally {
    freeTarget(out); SCN = was.scn;
    if (moved) { tile = was.tile; T.S = was.S; resizeTargets(was.w, was.h); }
  }
}
