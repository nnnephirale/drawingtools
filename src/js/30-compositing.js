/* ════════════════════════════════════════════════════════════════════
   compositing
   ════════════════════════════════════════════════════════════════════ */
// the ground: the board's colour on its paper, lit by the scene. A transparent or clear board
// keeps only the shade, as darkness, so shadows still fall on whatever it's placed over.
function drawBg(target, transparent, view = target ? WHOLE : closeup.uv) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  gl.viewport(0, 0, target ? target.w : canvas.width, target ? target.h : canvas.height);
  gl.disable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  const lit = SCN.mode === 1, clear = transparent || doc.bg === 'none';
  if (clear && !lit) return;
  fullscreen(PR.bg, target, u => {
    gl.uniform4f(u.uView, ...view);
    gl.uniform3f(u.uBg, ...bgSrgb());
    gl.uniform1i(u.uImg, 0); bindTex(0, null); gl.uniform1i(u.uTex, 0);
    gl.uniform2f(u.uDoc, tile.w, tile.h); gl.uniform2f(u.uOrg, tile.x, tile.y); gl.uniform1f(u.uSeed, 1);
    gl.uniform1i(u.uPaper, clear ? 0 : PAPER[doc.light.paper] || 0); gl.uniform1i(u.uClear, clear ? 1 : 0);
    sceneUniforms(u);
  });
}
// where a picture lies on the tile, as parts of it, from its top left: x, y, w, h
const onTileUv = r => [(r.x - tile.x) / tile.w, (r.y - tile.y) / tile.h, r.w / tile.w, r.h / tile.h];
/* An image layer. At the bottom it is part of the ground: the same paper, light and shadows as the board round it.
   With strokes under it, it's laid over them flat, since the shadows there belong to what it hides. */
function drawPic(r, target, view) {
  if (r.z > 0) { drawRef(r, target, view); return; }
  const tex = texOfRef(r);
  if (scrClip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scrClip); }
  gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  fullscreen(PR.bg, target, u => {
    gl.uniform4f(u.uView, ...view);
    gl.uniform1i(u.uImg, 1); bindTex(0, tex); gl.uniform1i(u.uTex, 0);
    gl.uniform2f(u.uDoc, tile.w, tile.h); gl.uniform2f(u.uOrg, tile.x, tile.y); gl.uniform4f(u.uImgR, ...onTileUv(r)); gl.uniform1f(u.uOp, r.opacity); gl.uniform1f(u.uSeed, 1);
    gl.uniform1i(u.uPaper, PAPER[doc.light.paper] || 0); gl.uniform1i(u.uClear, 0);
    sceneUniforms(u);
  });
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
}
// the pictures with k layers under them: image layers, and on screen the references too
function picsAt(k, target, view, screen) {
  const N = doc.layers.length;
  for (const r of refsOf()) if (r.visible && Math.min(r.z, N) === k) { if (r.pic) drawPic(r, target, view); else if (screen) drawRef(r, target, view); }
}
function lightDir(deg, el = .66) {
  const a = deg * Math.PI / 180;
  return [Math.cos(a) * Math.cos(el), -Math.sin(a) * Math.cos(el), Math.sin(el)];
}
// the uniforms of the shared height chunk (GL_H), with the layer's field on unit 0
function hUniforms(u, L, tex) {
  const P = L.params;
  bindTex(0, tex); gl.uniform1i(u.uField, 0);
  const fr = tex && tex._fr;       // a pile's field covers only its own part of the board
  if (fr) gl.uniform4f(u.uFRect, fr[0], fr[1], fr[2], fr[3]); else gl.uniform4f(u.uFRect, 0, 0, 0, 0);
  gl.uniform1f(u.uInv, 1 / FIELD.scale); gl.uniform2f(u.uDoc, tile.w, tile.h);
  gl.uniform1f(u.uA, mergeA(P.merge));
  gl.uniform1f(u.uBevel, P.edge ?? 40); gl.uniform1f(u.uBulge, P.slab || L.brush === 'metal' ? 0 : L.brush === 'stone' ? .3 : .5);
  gl.uniform1f(u.uFlat, P.slab ? 1 : 0);
  gl.uniform1f(u.uPipe, L.brush === 'clay' && !P.slab ? P.pipe ?? 1.2 : 0);
}
function drawLayer(L, tex, target, tw, th, view = target ? WHOLE : closeup.uv) {
  const fr = tex && tex._fr, P = L.params;
  // a pile only shades its own part of the board, and its drop shadow's reach around it
  if (fr && !scissorTo(fr, (P.size * .24 + 3) * P.vol * 1.6 + P.size * .5 + 8, target ? target.w : canvas.width, target ? target.h : canvas.height, view)) return;
  if (!fr && scrClip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scrClip); }
  gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  fullscreen(PR.comp, target, u => { layerUniforms(u, L, tex, tw, th); gl.uniform4f(u.uView, ...view); });
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
}
// every material uniform; returns the light direction so the 3D view can turn it into the drawing's frame
function layerUniforms(u, L, tex, tw, th) {
  const P = L.params;
  hUniforms(u, L, tex);
  gl.uniform2f(u.uRes, tw, th); gl.uniform2f(u.uOrg, tile.x, tile.y);
  gl.uniform1f(u.uVol, P.vol);
  const metal = L.brush === 'metal', stone = L.brush === 'stone', clay = L.brush === 'clay', scene = doc.light.shadows;
  gl.uniform1f(u.uSky, P.sky ?? .3); gl.uniform1f(u.uRim, P.rim ?? .85);
  const own = brushLight(P), Ld = own.dir;
  // stone's fill lifts its shaded side; like clay's, its light is divided by what flat ground gets, so moving it
  // changes the modelling and not how light the stone is. Both are 1 at stone's defaults.
  const sky = f => .16 + .92 * f, fill = sky(P.lf ?? .32) / sky(.32), flat = (f, z) => .34 * f + 1.3 * (z + .08) / 1.08;
  gl.uniform1f(u.uFill, fill); gl.uniform1f(u.uExpo, flat(1, Math.sin(DEF.stone.lh * Math.PI / 180)) / flat(fill, Ld[2]));
  gl.uniform3f(u.uL, Ld[0], Ld[1], Ld[2]);
  gl.uniform1i(u.uBrush, metal ? 1 : stone ? 2 : clay ? 3 : 0);
  gl.uniform1f(u.uPits, stone ? P.pits : 0); gl.uniform1f(u.uFacets, stone ? P.facets : 0);
  gl.uniform1f(u.uDScale, clay ? P.slab ? 1 : clamp(P.size / 46, .4, 2.5) : P.scale ?? 1); gl.uniform1f(u.uMetal, clay ? P.metal ?? 0 : 0);      // clay's dents grow with the rope
  gl.uniform1f(u.uRelief, P.relief ?? 1);
  const c0 = lin(hexRgb(metal ? P.c0 : P.color)), c1 = metal ? lin(hexRgb(P.c1)) : [0, 0, 0], c2 = metal ? lin(hexRgb(P.c2)) : [0, 0, 0];
  gl.uniform3f(u.uC0, ...c0); gl.uniform3f(u.uC1, ...c1); gl.uniform3f(u.uC2, ...c2);
  gl.uniform1f(u.uGloss, P.gloss ?? 0); gl.uniform1f(u.uShine, P.shine ?? 1); gl.uniform1f(u.uBreak, P.brk ?? 0);
  gl.uniform1f(u.uSpeckle, P.speckle ?? 0); gl.uniform1f(u.uGrain, (stone ? P.grit : P.grain) ?? 0); gl.uniform1f(u.uRough, P.rough ?? 0);
  gl.uniform1f(u.uContrast, P.contrast ?? 1); gl.uniform1f(u.uIri, P.iri ?? 0);
  gl.uniform1f(u.uShadow, scene ? 0 : P.shadow); gl.uniform1f(u.uShadowDist, (P.size * .24 + 3) * P.vol);
  gl.uniform1f(u.uSeed, L.seed || 0); gl.uniform1f(u.uGlow, P.glow ?? 0);
  sceneUniforms(u, L);
  gl.uniform3f(u.uKeyC, ...own.key); gl.uniform3f(u.uSkyC, ...own.sky); gl.uniform3f(u.uOpenC, ...own.open);
  return Ld;
}
/* The screen is composited into SCR.t and copied to the canvas. While a stroke is drawn, every frame after its
   first redraws only the box it can have changed: what the stroke changed since the last frame (liveBox, grown by
   how far a layer reads its field around a pixel) and, with scene light, the box the light was redone in. Anything
   else that changes (the view, a setting, the scene rebuilt whole) changes SCR.key or SC.did, and the frame is
   drawn whole. scrClip is that box in canvas px, which drawLayer and scissorTo keep inside. */
const SCR = { t: null, key: '', rest: '' };
let scrClip = null;
function screenBox(b, w, h, view) {
  const x0 = Math.floor(((b[0] - tile.x) / tile.w - view[0]) / view[2] * w), x1 = Math.ceil(((b[2] - tile.x) / tile.w - view[0]) / view[2] * w);
  const y0 = Math.floor((1 - (b[3] - tile.y) / tile.h - view[1]) / view[3] * h), y1 = Math.ceil((1 - (b[1] - tile.y) / tile.h - view[1]) / view[3] * h);
  const a = clamp(x0, 0, w), c = clamp(y0, 0, h);
  return [a, c, Math.max(0, clamp(x1, 0, w) - a), Math.max(0, clamp(y1, 0, h) - c)];
}
function compositeScreen() {
  if (anyPlaced()) { compositePieces(); return; }
  if (MS) freeMS();      // the last piece went back into the drawing
  SCN = { S: SC, mode: updateScene() ? 1 : 0, li: lightOf() };
  const w = canvas.width, h = canvas.height, view = closeup.uv;
  if (!SCR.t || SCR.t.w !== w || SCR.t.h !== h) { freeTarget(SCR.t); SCR.t = makeTarget(w, h, FMT8); SCR.key = SCR.rest = ''; }
  const live = drawing && liveBox && isFinite(liveBox[0]);
  const lookAt = builds => [SCN.mode, view.join(), tile.x, tile.y, tile.w, tile.h, doc.bg, JSON.stringify(doc.light), builds, refsSig(),
    ...doc.layers.map(L => L.visible ? L.id + JSON.stringify(L.params) : '')].join('|');
  const look = lookAt(T.builds);
  const key = live ? liveFrom + '|' + look : '';
  let box = null;
  // past a stroke's first frame, or at its first when the screen was drawn whole from the same fields just before
  if (live && SC.did !== 'full' && (key === SCR.key || (liveGen0 >= 0 && SCR.rest === liveGen0 + '|' + look))) {
    // how far a layer reads its field around a pixel: its drop shadow (up to 1.6× its distance) and the normal's
    // one-texel step. The bevel is read at the pixel itself, so Edge doesn't widen it (it used to add Edge and a
    // radius: some 200 doc px of clay redrawn on every side, every frame)
    const P = drawing.L.params, pad = (P.shadow > 0 ? (P.size * .24 + 3) * P.vol * 1.6 : 0) + 3 * tile.w * view[2] / w + 2;
    box = [liveBox[0] - pad, liveBox[1] - pad, liveBox[2] + pad, liveBox[3] + pad];
    if (SCN.mode && SC.did === 'part') { const q = SC.part; box = [Math.min(box[0], q[0]), Math.min(box[1], q[1]), Math.max(box[2], q[2]), Math.max(box[3], q[3])]; }
  }
  // an undo that changed only some strokes of one layer, drawn over a screen that was whole and at rest just before
  const ud = !live && undoDamage && SC.did !== 'full' && SCR.rest === undoDamage.gen + '|' + lookAt(undoDamage.builds) && layerById(undoDamage.id);
  if (ud) {
    const P = ud.params, b = undoDamage.box, pad = (P.shadow > 0 ? (P.size * .24 + 3) * P.vol * 1.6 : 0) + 3 * tile.w * view[2] / w + 2;
    box = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
    if (SCN.mode && SC.did === 'part') { const q = SC.part; box = [Math.min(box[0], q[0]), Math.min(box[1], q[1]), Math.max(box[2], q[2]), Math.max(box[3], q[3])]; }
  }
  // the frame after a stroke committed exactly as its last frame showed it: nothing to redraw
  const adopt = !live && liveAdopt && liveAdopt.gen === fieldGen && SC.did !== 'full' && SCR.key === liveAdopt.from + '|' + look;
  if (!live) liveAdopt = null;
  if (adopt) box = [0, 0, 0, 0];
  SCR.key = key;
  SCR.rest = !live && (!box || adopt || ud) ? fieldGen + '|' + look : '';     // the screen as the fields stand, at rest: what a stroke may start from
  scrClip = box ? screenBox(box, w, h, view) : null;
  if (!scrClip || (scrClip[2] && scrClip[3])) {
    if (scrClip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scrClip); }
    drawBg(SCR.t, false, view);
    // pictures (62-references) between the layers they sit between
    doc.layers.forEach((L, k) => { picsAt(k, SCR.t, view, true); if (L.visible) for (const [V, tex] of texViews(L)) drawLayer(V, tex, SCR.t, T.w, T.h, view); });
    picsAt(doc.layers.length, SCR.t, view, true);
  }
  scrClip = null; gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, SCR.t.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

