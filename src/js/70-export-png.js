/* ════════════════════════════════════════════════════════════════════
   export: rebuild every layer at k× and composite off-screen
   ════════════════════════════════════════════════════════════════════ */
let exporting = false;
// draw with the fields' part of the sheet set to r for a moment (fn makes its own targets, so the screen's stand)
function onTile(r, fn) { const was = tile; tile = r; try { return fn(); } finally { tile = was; } }
// how far past its stamps a layer can show: its bevel and drop shadow, and as far as the light can throw it
function showsPast(L) {
  const P = L.params, sh = doc.light.shadows ? 1 / Math.tan(doc.light.height * Math.PI / 180) : 0;
  return (P.size * .24 + 3) * P.vol * 1.6 + 8 + P.size * .9 * P.vol * sh;
}
function inkRect() {
  const b = shownBox(showsPast), P = picsBox();
  if (!b || !anyPlaced() || !doc.light.shadows) return rectOf(boxOr(b, P) || homeBox());
  // pieces stand off the paper, so their shadows land further along the light
  const d = lightOf().dir, far = Math.max(0, ...doc.layers.map(L => L.place && inked(L) ? L.place.z : 0)) - groundZ(), k = far / Math.max(d[2], .15);
  return rectOf(boxOr(boxOr(b, [b[0] - d[0] * k, b[1] - d[1] * k, b[2] - d[0] * k, b[3] - d[1] * k]), P));
}
// a session's thumbnail: its home, or, once the drawing has grown past it, the drawing
function thumbRect() {
  const b = boxOr(shownBox(), picsBox());
  if (!b || boxIn(b, homeBox(), Math.max(doc.w, doc.h) * .03)) return rectOf(homeBox());
  return rectOf(growBox(b, Math.max(b[2] - b[0], b[3] - b[1]) * .05));
}
// render part of the sheet (r, doc px: the home unless told otherwise) at scale S into a 2D canvas. crop trims it to the
// drawing; bare leaves out the ground and its shade altogether
const renderCanvas = (S, transparent, crop, r = rectOf(homeBox()), bare) => !bare && anyPlaced() ? renderPieces(S, transparent, r) : onTile(r, () => renderTile(S, transparent, crop, bare));
function renderTile(S, transparent, crop, bare) {
  const w = Math.max(1, Math.round(tile.w * S)), hgt = Math.max(1, Math.round(tile.h * S));
  S = w / tile.w;
  const ctx = { field: makeTarget(w, hgt, FIELD), scratch: makeTarget(w, hgt, FIELD), erase: makeTarget(w, hgt, FIELD), group: makeTarget(w, hgt, FIELD), minSig: .7 / S };
  const out = makeTarget(w, hgt, FMT8);
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  const views = doc.layers.map(L => L.visible && L.strokes.length ? viewsOf(L) : []), layers = views.flat(), prev = SCN;   // piles as layers of their own
  // scene light at this resolution: every layer's height and colour first, then the light, then the picture
  let scn = null;
  if (doc.light.shadows) {
    scn = sceneTargets({}, Math.ceil(w / 2), Math.ceil(hgt / 2));
    if (scn.ok) {
      const li = lightOf();
      sceneBegin(scn, layers.length);
      layers.forEach((L, k) => { buildLayer(L, ctx); sceneAdd(scn, L, ctx.field.tex, k); });
      sceneEnd(scn, layers, li, SHADOW_STEPS + 16);
      SCN = { S: scn, mode: 1, li };
    }
  }
  const sh = SCN.mode === 1 ? 1 / Math.tan(doc.light.height * Math.PI / 180) : 0;   // shadows reach past the strokes
  if (bare) clearTarget(out); else drawBg(out, transparent);
  views.forEach((Vs, k) => { if (!bare) picsAt(k, out, WHOLE); for (const L of Vs) {
    const lb = [Infinity, Infinity, -Infinity, -Infinity];
    buildLayer(L, ctx, lb);
    const pad = (L.params.size * .24 + 3) * L.params.vol * 1.6 + 6 + L.params.size * .9 * L.params.vol * sh;
    bounds[0] = Math.min(bounds[0], lb[0] - pad); bounds[1] = Math.min(bounds[1], lb[1] - pad);
    bounds[2] = Math.max(bounds[2], lb[2] + pad); bounds[3] = Math.max(bounds[3], lb[3] + pad);
    drawLayer(L, ctx.field.tex, out, w, hgt);
  } });
  if (!bare) picsAt(doc.layers.length, out, WHOLE);
  const pb = bare ? null : picsBox();
  if (pb) { bounds[0] = Math.min(bounds[0], pb[0]); bounds[1] = Math.min(bounds[1], pb[1]); bounds[2] = Math.max(bounds[2], pb[2]); bounds[3] = Math.max(bounds[3], pb[3]); }
  let x0 = 0, y0 = 0, x1 = w, y1 = hgt;
  if (crop && isFinite(bounds[0])) {
    x0 = clamp(Math.floor((bounds[0] - tile.x) * S), 0, w); y0 = clamp(Math.floor((bounds[1] - tile.y) * S), 0, hgt);
    x1 = clamp(Math.ceil((bounds[2] - tile.x) * S), 0, w); y1 = clamp(Math.ceil((bounds[3] - tile.y) * S), 0, hgt);
  }
  const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0);
  const px = new Uint8Array(cw * ch * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
  gl.readPixels(x0, hgt - y1, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, px);
  [ctx.field, ctx.scratch, ctx.erase, ctx.group, out].forEach(freeTarget);
  if (scn) freeScene(scn);
  SCN = prev;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.BLEND);
  return { cv: pixelCanvas(px, cw, ch), cw, ch };
}
// premultiplied, bottom-up GL pixels → a straight-alpha 2D canvas
function pixelCanvas(px, cw, ch) {
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const c2 = cv.getContext('2d');
  const id = c2.createImageData(cw, ch), d = id.data;
  for (let y = 0; y < ch; y++) {
    const src = (ch - 1 - y) * cw * 4, dst = y * cw * 4;
    for (let x = 0; x < cw * 4; x += 4) {
      const a = px[src + x + 3];
      const k = a ? 255 / a : 0;
      d[dst + x] = Math.min(255, px[src + x] * k); d[dst + x + 1] = Math.min(255, px[src + x + 1] * k);
      d[dst + x + 2] = Math.min(255, px[src + x + 2] * k); d[dst + x + 3] = a;
    }
  }
  c2.putImageData(id, 0, 0);
  return cv;
}
// hand a file to the user: the share sheet on touch (Save to Files / Photos), a download elsewhere
async function deliverFile(blob, name, type, done) {
  if (window.claude && window.claude.use) {          // inside a claude.ai artifact: the viewer owns saving
    const dl = await window.claude.use('downloads');
    if (!dl) { toast('Saving is not available in this view'); return; }
    try { await dl.save({ filename: name, data: blob }); toast(done); }
    catch (err) { toast(err && err.code === 'declined' ? 'Cancelled' : 'Saving is not available in this view'); }
    return;
  }
  const file = new File([blob], name, { type });
  let shared = false;
  if (isTouchUI && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { shared = e && e.name === 'AbortError'; }
  }
  if (!shared) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  toast(done);
}
async function exportPNG() {
  if (exporting) return;
  if (!doc.layers.some(L => L.visible && L.strokes.length)) { toast('Nothing to export yet'); return; }
  exporting = true;
  toast('Rendering…');
  await new Promise(r => setTimeout(r, 30));
  try {
    const lim = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), 8192);
    const r = ui.exp.crop ? inkRect() : PHONE ? phone.frameRect() : rectOf(winBox());       // the drawing, however far it runs, or just what's in the window
    let S = Math.min(ui.exp.scale, lim / r.w, lim / r.h);
    const cap = isTouchUI ? 16e6 : 36e6;
    if (r.w * r.h * S * S > cap) S = Math.sqrt(cap / (r.w * r.h));
    const { cv, cw, ch } = renderCanvas(S, ui.exp.transparent, ui.exp.crop, r);
    if (PHONE && ui.exp.transparent) phShade(cv);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const now = new Date(), pad = n => String(n).padStart(2, '0');
    const name = `slip-metal-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`;
    await deliverFile(blob, name, 'image/png', `Saved PNG · ${cw}×${ch}`);
  } catch (err) {
    console.error(err);
    toast('Export failed: ' + (err.message || err));
  } finally {
    exporting = false;
    for (const L of doc.layers) dirty.add(L.id);   // targets were reused; make sure screen fields are intact
    request();
  }
}
const stamp = () => { const n = new Date(), p = v => String(v).padStart(2, '0'); return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}-${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`; };
const hasInk = () => doc.layers.some(L => L.visible && L.strokes.length);

// the 3D view as it stands, at screen resolution, with a transparent surround
// (bg puts a colour behind it and trim takes it in to the piece, for the phone)
async function export3DPNG({ bg, trim } = {}) {
  if (exporting) return;
  exporting = true;
  try {
    const out = makeTarget(canvas.width, canvas.height, FMT8), px = new Uint8Array(out.w * out.h * 4);
    render3D(out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.readPixels(0, 0, out.w, out.h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    freeTarget(out);
    let cv = pixelCanvas(px, out.w, out.h);
    const t = trim && phTrim(cv.getContext('2d').getImageData(0, 0, out.w, out.h).data, out.w, out.h, 8);
    if (t) {
      const g = Math.round(Math.max(t[2], t[3]) * (bg ? .12 : .02)), c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = t[2] + g * 2; c.height = t[3] + g * 2;
      if (bg) { x.fillStyle = toHex(bg); x.fillRect(0, 0, c.width, c.height); }
      x.drawImage(cv, g - t[0], g - t[1]); cv = c;
    }
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    await deliverFile(blob, `slip-metal-3d-${stamp()}.png`, 'image/png', `Saved PNG · ${cv.width}×${cv.height}`);
  } catch (err) { console.error(err); toast('Export failed: ' + (err.message || err)); }
  finally { exporting = false; request(); }
}

