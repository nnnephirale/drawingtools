/* ════════════════════════════════════════════════════════════════════
   scene light: one key light for the board, real shadows, occlusion, bounce
   ════════════════════════════════════════════════════════════════════ */
/* The board is lit like a photograph of clay on paper: a soft key light (Direction, Height, Softness), the sky
   (Fill), and light bounced off whatever stands nearby. Three buffers at half the field's resolution hold what
   one layer can't know alone (FS_SCENE and FS_LIGHT in js/shaders.js): every layer's height summed, the colours
   of what's there over the backdrop, and the light that gets through. On screen they're rebuilt only when a
   height field, a layer's form or colour, the backdrop or the light changes, so panning and zooming cost
   nothing extra. Export builds its own at export resolution. This light is the paper's and the shadows'; what lights
   a layer's own form is in its params (brushLight), so moving one never changes the other. */
const SC = { w: 0, h: 0, hT: null, aT: null, lb: null, ok: true, sig: '' };
// what the drawing in progress reads: the scene buffers, how to use them (0 none, 1 shadow + occlusion,
// 2 occlusion only, for the 3D view) and the light
let SCN = { S: null, mode: 0, li: null };
const PAPER = { plain: 0, paper: 1 };
const withLight = d => { d.light = { ...LIGHT_OLD, ...(d.light || {}) }; if (d.light.paper === 'folded') d.light.paper = 'paper'; if (!Array.isArray(d.refs)) d.refs = []; return d; };

const imgIds = new WeakMap(); let imgSeq = 0;
const imgId = c => { if (!c) return 0; let i = imgIds.get(c); if (!i) { i = ++imgSeq; imgIds.set(c, i); } return i; };
const bgSrgb = () => doc.bg === 'none' ? [1, 1, 1] : hexRgb(doc.bg);
const albedoOf = L => lin(hexRgb(L.brush === 'metal' ? L.params.c1 : L.params.color));

function lightOf(d = doc) {
  const Lt = d.light || LIGHT_OLD;
  const dir = lightDir(Lt.angle, Lt.height * Math.PI / 180);
  const key = [1, .972, .935].map(v => v * (1.1 - .45 * Lt.fill));      // a warm key, a cooler sky
  const sky = [.93, .96, 1].map(v => v * (.16 + .92 * Lt.fill));
  return { Lt, dir, key, sky, open: key.map((v, i) => v * dir[2] + sky[i]), soft: Math.tan((1.5 + 22 * Lt.soft) * Math.PI / 180) };
}

// a layer's own light, as lightOf gives the board's
const brushLight = P => lightOf({ light: { ...doc.light, angle: P.light, height: P.lh ?? 38, fill: P.lf ?? .32 } });
/* Layers from before brushes had their own light take the one they were drawn under, so they look as they did:
   clay was lit by the board's, the others turned with it once it cast shadows. */
function ownLight(L, light) {
  if (L.params.lh != null) return L.params;
  const Lt = { ...LIGHT_OLD, ...(light || {}) }, clay = L.brush === 'clay', D = DEF[L.brush];
  return { ...L.params, light: clay || Lt.shadows ? Lt.angle : L.params.light ?? D.light, lh: clay ? Lt.height : D.lh, lf: clay ? Lt.fill : D.lf };
}

// a mipmapped render target: blurred heights and colours are then one textureLod away
function mipTarget(w, hgt, internal) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, hgt))) + 1, internal, w, hgt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h: hgt, ok };
}
function sceneTargets(S, w, hgt) {
  if (S.hT && S.w === w && S.h === hgt) return S;
  freeScene(S);
  S.w = w; S.h = hgt;
  S.hT = mipTarget(w, hgt, gl.RGBA16F); S.aT = mipTarget(w, hgt, gl.RGBA8); S.lb = makeTarget(w, hgt, FIELD);
  S.ok = FIELD.scale === 1 && S.hT.ok && S.aT.ok && S.lb.ok;      // no float targets, no scene light
  return S;
}
function freeScene(S) { [S.hT, S.aT, S.lb, S.hTk, S.aTk, ...(S.base || [])].forEach(freeTarget); S.hT = S.aT = S.lb = S.hTk = S.aTk = null; S.base = []; S.w = S.h = 0; S.keep = ''; }
// boxes of texels [x0, y0, x1, y1], y up as GL counts: for limiting passes to part of a scene buffer
const boxAnd = (a, b) => !a ? b : !b ? a : [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const boxEmpty = b => !!b && (b[2] <= b[0] || b[3] <= b[1]);
function scissorBox(b) { if (!b) gl.disable(gl.SCISSOR_TEST); else { gl.enable(gl.SCISSOR_TEST); gl.scissor(b[0], b[1], b[2] - b[0], b[3] - b[1]); } }
// a uv rect (y up) grown by pad doc px, as a box of texels on a w × h target
const uvBox = (fr, pad, w, h) => [clamp(Math.floor((fr[0] - pad / tile.w) * w), 0, w), clamp(Math.floor((fr[1] - pad / tile.h) * h), 0, h),
  clamp(Math.ceil((fr[0] + fr[2] + pad / tile.w) * w), 0, w), clamp(Math.ceil((fr[1] + fr[3] + pad / tile.h) * h), 0, h)];
/* generateMipmap redoes every level of the whole buffer. Where only a box of level 0 changed, mipBox redoes the part
   of each level that box reaches, with the same filter (FS_MIP), so the levels come out exactly as generateMipmap's. */
let mipFB = null;
function mipBox(t, b, w, h) {
  mipFB = mipFB || gl.createFramebuffer();
  const n = Math.floor(Math.log2(Math.max(w, h))) + 1;
  gl.disable(gl.BLEND); gl.enable(gl.SCISSOR_TEST);
  gl.useProgram(PR.mip.p); gl.bindVertexArray(emptyVAO);
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(PR.mip.u.uSrc, 7);
  gl.bindFramebuffer(gl.FRAMEBUFFER, mipFB);
  let [x0, y0, x1, y1] = b, sw = w, sh = h;
  for (let l = 1; l < n; l++) {
    const dw = Math.max(1, sw >> 1), dh = Math.max(1, sh >> 1), kx = dw / sw, ky = dh / sh;
    // a texel reads the level below around (i + .5) / k, so it changed if that read reaches the changed box
    x0 = clamp(Math.floor((x0 - 1) * kx - 1), 0, dw); x1 = clamp(Math.ceil((x1 + 1) * kx + 1), 0, dw);
    y0 = clamp(Math.floor((y0 - 1) * ky - 1), 0, dh); y1 = clamp(Math.ceil((y1 + 1) * ky + 1), 0, dh);
    if (x1 <= x0 || y1 <= y0) break;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, l - 1); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, l - 1);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, l);
    gl.viewport(0, 0, dw, dh); gl.scissor(x0, y0, x1 - x0, y1 - y0); gl.uniform2f(PR.mip.u.uDst, dw, dh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    sw = dw; sh = dh;
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 1000);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function blitBox(src, dst, b) {
  gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fb);
  gl.blitFramebuffer(b[0], b[1], b[2], b[3], b[0], b[1], b[2], b[3], gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

/* Building: begin (clear the heights, lay the backdrop), add each visible layer bottom to top, end (blur,
   then the light). Split so export can build each layer's field just before adding it. Units 0 and 1 are
   re-bound on every pass, so no sampler can still hold the target being drawn into. */
function sceneBegin(S, n) {
  // what each layer stands on, four layers to a target (one channel each), so stacked strokes know their height
  S.base = S.base || [];
  while (S.base.length < Math.ceil(n / 4)) S.base.push(makeTarget(S.w, S.h, FIELD));
  S.baseOf = new Map();
  gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, S.hT.fb); gl.viewport(0, 0, S.w, S.h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  fullscreen(PR.scene, S.aT, u => {
    bindTex(0, null); bindTex(1, null); bindTex(2, null);
    gl.uniform1i(u.uField, 0); gl.uniform1i(u.uTex, 1); gl.uniform1i(u.uBase, 2); gl.uniform1i(u.uMode, 2);
    gl.uniform3f(u.uCol, ...bgSrgb()); gl.uniform1i(u.uImg, 0);
  });
  for (const r of groundPics()) {      // image layers at the bottom throw their colours back too
    const tex = texOfRef(r);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    fullscreen(PR.scene, S.aT, u => {
      bindTex(0, null); bindTex(1, tex); bindTex(2, null);
      gl.uniform1i(u.uField, 0); gl.uniform1i(u.uTex, 1); gl.uniform1i(u.uBase, 2); gl.uniform1i(u.uMode, 2);
      gl.uniform1i(u.uImg, 1); gl.uniform1f(u.uK, r.opacity); gl.uniform4f(u.uImgR, ...onTileUv(r));
    });
    gl.disable(gl.BLEND); bindTex(1, null);
  }
}
function sceneAdd(S, L, tex, k) {
  // what it stands on: the heights so far, blurred over about its radius, into its channel of a base target
  const bt = S.base[k >> 2], c = k & 3, ch = [0, 1, 2, 3].map(i => i === c ? 1 : 0);
  // a pile touches only its own part of the scene (with a margin for the blur and the normals read off it), and
  // while a stroke is drawn only the part it reaches is redone (S.clip; S.clipIn for the blurred base)
  const fr = tex && tex._fr, own = fr ? uvBox(fr, 6 * tile.w / S.w + 4, S.w, S.h) : null;
  const inner = boxAnd(own, S.clipIn), outer = boxAnd(own, S.clip);
  S.baseOf.set(L.id, [bt, c]);
  gl.disable(gl.BLEND);
  if (!boxEmpty(inner) && !S.noBase) {
    // the blur reads the heights' mip levels, brought up to date first (only the redone box, while drawing)
    if (k && S.clip) mipBox(S.hT, S.clip, S.w, S.h);
    else if (k) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, S.hT.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null); }
    scissorBox(inner); gl.colorMask(c === 0, c === 1, c === 2, c === 3);
    fullscreen(PR.scene, bt, u => {
      bindTex(0, null); bindTex(1, S.hT.tex); bindTex(2, null);
      gl.uniform1i(u.uField, 0); gl.uniform1i(u.uTex, 1); gl.uniform1i(u.uBase, 2); gl.uniform1i(u.uMode, 3);
      gl.uniform1f(u.uLod, k ? Math.max(0, Math.log2(L.params.size * .9 * L.params.vol / (tile.w / S.w))) : 0);
    });
    gl.colorMask(true, true, true, true);
  }
  if (boxEmpty(outer)) { gl.disable(gl.SCISSOR_TEST); return; }
  scissorBox(outer);
  // its surface, laid over the heights so far
  gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  fullscreen(PR.scene, S.hT, u => {
    hUniforms(u, L, tex); bindTex(1, null); bindTex(2, bt.tex);
    gl.uniform1i(u.uTex, 1); gl.uniform1i(u.uBase, 2); gl.uniform4f(u.uBaseCh, ...ch); gl.uniform1i(u.uMode, 0);
    gl.uniform1f(u.uK, L.params.vol); gl.uniform1f(u.uLift, L.brush === 'clay' && !L.params.slab ? 1 : 0);
  });
  fullscreen(PR.scene, S.aT, u => { hUniforms(u, L, tex); bindTex(1, null); bindTex(2, null); gl.uniform1i(u.uTex, 1); gl.uniform1i(u.uBase, 2); gl.uniform1i(u.uMode, 1); gl.uniform3f(u.uCol, ...albedoOf(L)); });
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
}
function sceneEnd(S, layers, li, steps, near, changed) {
  if (changed) { mipBox(S.hT, changed, S.w, S.h); mipBox(S.aT, changed, S.w, S.h); }
  else {
    gl.activeTexture(gl.TEXTURE7);
    for (const t of [S.hT, S.aT]) { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  // how far a shadow can fall: the tallest likely stack over the tangent of the light's height
  let hmax = 0;
  for (const L of layers) { const P = L.params; hmax = Math.max(hmax, P.slab ? P.edge * P.vol * 1.6 : Math.min(P.size * .85 * (1 + P.pool * .6), (P.edge ?? 40) * 1.5) * P.vol * (L.brush === 'clay' ? 2.2 + (P.pipe ?? 0) : 1)); }
  S.reach = clamp(hmax * 1.4 / Math.tan(li.Lt.height * Math.PI / 180), 24, 900); S.steps = steps;
  // given the box where heights changed (near), the light is redone only where it can differ: there, and back
  // from it away from the light as far as a shadow reaches (with a margin for the blurred heights a ray reads)
  let box = null;
  if (near) {
    const d = [li.dir[0], -li.dir[1]], n = Math.hypot(d[0], d[1]) || 1, t = S.reach / (tile.w / S.w) / n, dx = -d[0] * t, dy = -d[1] * t;
    box = [clamp(Math.floor(Math.min(near[0], near[0] + dx)) - 34, 0, S.w), clamp(Math.floor(Math.min(near[1], near[1] + dy)) - 34, 0, S.h),
      clamp(Math.ceil(Math.max(near[2], near[2] + dx)) + 34, 0, S.w), clamp(Math.ceil(Math.max(near[3], near[3] + dy)) + 34, 0, S.h)];
  }
  scissorBox(box);
  fullscreen(PR.light, S.lb, u => { gl.uniform2f(u.uDoc, tile.w, tile.h); marchUniforms(u, S, li, 6); });
  gl.disable(gl.SCISSOR_TEST);
  return box;
}
/* A stroke in progress (renderLive) changes the scene only in the box it has reached, and only from the first view
   drawn into (s) upwards. So its first frame keeps hT and aT as they stood just before view s (sceneKeep); each
   later frame lays that back over the box (grown by twice the widest blur a base reads, so every base redone in
   the inner box reads only fresh heights) and adds views s and up there alone. */
function sceneKeep(S, key) {
  if (!S.hTk || S.hTk.w !== S.w || S.hTk.h !== S.h) { freeTarget(S.hTk); freeTarget(S.aTk); S.hTk = makeTarget(S.w, S.h, FIELD); S.aTk = makeTarget(S.w, S.h, FMT8); }
  const all = [0, 0, S.w, S.h];
  blitBox(S.hT, S.hTk, all); blitBox(S.aT, S.aTk, all);
  S.keep = key;
}
// the keep buffers built afresh (what sceneKeep would have taken mid-rebuild): the backdrop and the views below
// s, their surfaces and colours only. Their bases are already where they belong, and stay.
// (clip: only that box of them, for a one-off redo that won't be followed by others elsewhere: an undo)
function sceneUnder(S, vs, s, clip) {
  if (!S.hTk || S.hTk.w !== S.w || S.hTk.h !== S.h) { freeTarget(S.hTk); freeTarget(S.aTk); S.hTk = makeTarget(S.w, S.h, FIELD); S.aTk = makeTarget(S.w, S.h, FMT8); }
  const keep = [S.hT, S.aT, S.baseOf];
  S.hT = S.hTk; S.aT = S.aTk;
  if (clip) scissorBox(clip);
  sceneBegin(S, vs.length);
  gl.disable(gl.SCISSOR_TEST);
  S.noBase = true; S.clip = S.clipIn = clip || null;
  for (let k = 0; k < s; k++) sceneAdd(S, vs[k][0], vs[k][1], k);
  S.noBase = false; S.clip = S.clipIn = null;
  [S.hT, S.aT, S.baseOf] = keep;
}
// the scene texels a change in doc-px box b reaches from view s up: R (the blurred bases read twice the widest
// blur around it) and Rin (the bases redone)
function redoBoxes(S, vs, s, b) {
  const sx = S.w / tile.w, sy = S.h / tile.h;
  const F = [Math.floor((b[0] - tile.x) * sx), Math.floor(S.h - (b[3] - tile.y) * sy), Math.ceil((b[2] - tile.x) * sx), Math.ceil(S.h - (b[1] - tile.y) * sy)];
  let blur = 2;
  for (let k = Math.max(s, 1); k < vs.length; k++) { const P = vs[k][0].params; blur = Math.max(blur, 2 ** (Math.max(0, Math.log2(P.size * .9 * P.vol / (tile.w / S.w))) + 1) + 2); }
  const grow = p => [clamp(F[0] - p, 0, S.w), clamp(F[1] - p, 0, S.h), clamp(F[2] + p, 0, S.w), clamp(F[3] + p, 0, S.h)];
  return [grow(Math.ceil(2 * blur) + 2), grow(Math.ceil(blur) + 1)];
}
function sceneRedo(S, vs, s, li, steps, b = liveBox) {
  const sx = S.w / tile.w, sy = S.h / tile.h, [R, Rin] = redoBoxes(S, vs, s, b);
  blitBox(S.hTk, S.hT, R); blitBox(S.aTk, S.aT, R);
  S.clip = R; S.clipIn = Rin;
  for (let k = s; k < vs.length; k++) {
    // a view above with no material near the box changes nothing there: its surface and colour lay nothing, and
    // its base, left as it stood, is only read where it has material (with a texel either side, see fsComp)
    const [V, tex, live] = vs[k];
    if (k > s && !live && !(tex && tex._fr)) {
      const m = (V.pile || pileInfo(V).piles[0]).b, pad = 4;
      if (!(m[2] > m[0]) || boxEmpty(boxAnd(R, [Math.floor((m[0] - tile.x) * sx) - pad, Math.floor(S.h - (m[3] - tile.y) * sy) - pad, Math.ceil((m[2] - tile.x) * sx) + pad, Math.ceil(S.h - (m[1] - tile.y) * sy) + pad]))) continue;
    }
    sceneAdd(S, V, tex, k);
  }
  S.clip = S.clipIn = null;
  const L = sceneEnd(S, vs.map(v => v[0]), li, steps, Rin, R);
  // what the screen must redraw for it (compositeScreen), in doc px: the light's box and the bounce read around it
  S.part = [tile.x + L[0] / sx - 24, tile.y + tile.h - L[3] / sy - 24, tile.x + L[2] / sx + 24, tile.y + tile.h - L[1] / sy + 24];
}

// the screen's scene, rebuilt when what it depends on changed; false when there's no scene light to read
// the same march while drawing as at rest: a cheaper one while drawing made every shadow on screen shift at
// pen-down and back at release (now only the stroke's box is redone per frame, so it costs little)
const SHADOW_STEPS = 40;
function updateScene() {
  SC.did = 'none';      // what this call changed: 'none', 'part' (only S.part) or 'full'
  if (!doc.light.shadows || !SC.ok) return false;
  sceneTargets(SC, Math.max(1, Math.ceil(T.w / 2)), Math.max(1, Math.ceil(T.h / 2)));
  if (!SC.ok) { freeScene(SC); SC.ok = false; return false; }
  const Lt = doc.light, steps = ui.previewShadows ? SHADOW_STEPS : 0;
  const vs = doc.layers.filter(L => L.visible).flatMap(texViews);     // a layer's piles each stand on what's under them
  const lookOf = (id, builds = T.builds) => [SC.w, SC.h, tile.x, tile.y, tile.w, tile.h, doc.bg, picSig(groundPics()), Lt.angle, Lt.height, Lt.soft, steps, builds, id,
    ...vs.map(([L]) => `${L.id}:${L.params.vol}:${L.params.merge}:${L.params.edge}:${L.params.size}:${L.params.color || L.params.c1}`)].join('|');
  const look = lookOf(drawing ? drawing.L.id : '');
  const sig = fieldGen + '|' + look, was = SC.sig;
  if (sig === SC.sig) return true;
  SC.sig = sig;
  // a stroke just committed exactly as its last frame showed it (liveAdopt, 27-piles): the scene stands
  if (!drawing && liveAdopt && liveAdopt.gen === fieldGen && was === liveAdopt.before + '|' + lookOf(liveAdopt.id)) { SC.keep = ''; return true; }
  const li = lightOf();
  // a stroke in progress: only the box it changed is redone (sceneRedo)
  const s = drawing && liveBox && isFinite(liveBox[0]) ? vs.findIndex(v => v[2]) : -1, key = s >= 0 ? `${liveFrom}|${s}|${look}` : '';
  if (key && SC.keep === key) { sceneRedo(SC, vs, s, li, steps); SC.did = 'part'; return true; }
  // its first frame too, when the scene was up to date just before it: what lies under the drawn view is laid
  // again on its own (nothing at all when it's the bottom one), instead of the whole scene and its light
  if (key && SC.keep !== key && was === liveGen0 + '|' + lookOf('')) {
    sceneUnder(SC, vs, s); SC.keep = key;
    sceneRedo(SC, vs, s, li, steps); SC.did = 'part'; return true;
  }
  // an undo that changed only some strokes of one layer, when the scene was up to date just before it: the same,
  // in the box those strokes cover
  const ud = !drawing && undoDamage, us = ud && was === ud.gen + '|' + lookOf('', ud.builds) ? vs.findIndex(v => v[0].id.split('/')[0] === ud.id) : -1;
  if (us >= 0) {
    sceneUnder(SC, vs, us, redoBoxes(SC, vs, us, ud.box)[0]); SC.keep = '';
    sceneRedo(SC, vs, us, li, steps, ud.box); SC.did = 'part'; return true;
  }
  SC.keep = ''; SC.did = 'full';
  sceneBegin(SC, vs.length);
  vs.forEach(([L, tex], k) => { if (k === s) sceneKeep(SC, key); sceneAdd(SC, L, tex, k); });
  sceneEnd(SC, vs.map(v => v[0]), li, steps);
  return true;
}
// what a shadow march needs (SCENE_GLSL), with the heights on texture unit `unit`
function marchUniforms(u, S, li, unit) {
  bindTex(unit, S.hT.tex); gl.uniform1i(u.uSH, unit);
  gl.uniform1f(u.uTexDoc, tile.w / S.w); gl.uniform3f(u.uSL, ...li.dir);
  gl.uniform1f(u.uSoft, li.soft); gl.uniform1f(u.uReach, S.reach); gl.uniform1i(u.uSteps, S.steps);
  gl.uniform2f(u.uLBTexel, 1 / S.w, 1 / S.h);
}
// the scene uniforms every receiver (ground, layers, the 3D mesh) shares
function sceneUniforms(u, L) {
  const { S, mode } = SCN, li = SCN.li || lightOf();
  const base = mode && L && S.baseOf && S.baseOf.get(L.id);
  bindTex(3, base ? base[0].tex : null); gl.uniform1i(u.uBase, 3);
  gl.uniform4f(u.uBaseCh, ...[0, 1, 2, 3].map(i => base && base[1] === i ? 1 : 0));
  gl.uniform1i(u.uLit, mode);
  if (mode) marchUniforms(u, S, li, 6); else { bindTex(6, null); gl.uniform1i(u.uSH, 6); }
  bindTex(4, mode ? S.lb.tex : null); gl.uniform1i(u.uLB, 4);
  bindTex(5, mode ? S.aT.tex : null); gl.uniform1i(u.uSA, 5);
  gl.uniform3f(u.uKeyC, ...li.key); gl.uniform3f(u.uSkyC, ...li.sky); gl.uniform3f(u.uOpenC, ...li.open);
  gl.uniform3f(u.uBgC, ...lin(bgSrgb())); gl.uniform3f(u.uSL, ...li.dir);
  gl.uniform1f(u.uShade, li.Lt.shade ?? 1);
  // what's around, for bounce: blurred over ~14 doc px of the scene (and twice that seen from the paper)
  const texDoc = S ? tile.w / S.w : 2;
  gl.uniform1f(u.uEnvLod, Math.max(0, Math.log2(14 / texDoc))); gl.uniform1f(u.uBleedLod, Math.max(0, Math.log2(22 / texDoc)));
}
