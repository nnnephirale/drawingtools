/* ════════════════════════════════════════════════════════════════════
   pictures: image layers and references
   ════════════════════════════════════════════════════════════════════ */
/* Two kinds of picture share this file. An image layer (pic: true) is part of the drawing: lit with the board when it's
   at the bottom, and in every export (not in 3D). A reference is a picture to draw from: { id, kind: 'ref', name, img (canvas), x, y, w, h (doc px), opacity,
   visible, z }. It sits in the layer stack with z stroke layers under it (0: the very bottom), so moving the
   layers around it keeps it where it was put. It's only ever shown on screen: never lit, never in a shadow, an
   export or the 3D view. Picking its row in Layers puts a frame round it on the board: drag inside to move it,
   a corner to resize it (its shape kept); a tap off it, Esc or any tool puts the frame away. */
// (declarations, not consts: the view and history call these from files that run before this one)
function refsOf() { return doc.refs || (doc.refs = []); }
// image layers showing; those at the very bottom, which the board's light falls on; the box they all lie in
function picsOf() { return refsOf().filter(r => r.pic && r.visible); }
function groundPics() { return picsOf().filter(r => r.z <= 0); }
function picsBox() { return picsOf().reduce((b, r) => boxOr(b, [r.x, r.y, r.x + r.w, r.y + r.h]), null); }
function newPic(img, box, name) { return { id: uid(), kind: 'ref', pic: true, name, img, ...box, opacity: 1, visible: true, z: 0 }; }
function refById(id) { return refsOf().find(r => r.id === id) || null; }
const REF_OPACITY = .5;

// the stack bottom to top, stroke layers and references together
function stackItems() {
  const N = doc.layers.length, out = [];
  for (let k = 0; k <= N; k++) {
    for (const r of refsOf()) if (Math.min(r.z, N) === k) out.push(r);
    if (k < N) out.push(doc.layers[k]);
  }
  return out;
}
function setStack(items) {
  let k = 0; const ls = [], rs = [];
  for (const it of items) if (it.kind === 'ref') { it.z = k; rs.push(it); } else { ls.push(it); k++; }
  doc.layers = ls; doc.refs = rs;
}
function moveItem(id, d) {
  mutate(() => {
    const items = stackItems(), i = items.findIndex(it => it.id === id), j = i + d;
    if (i < 0 || j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    setStack(items);
  });
  renderLayers(); request();
}

// pic: as an image layer, ready to be drawn on; otherwise as a reference, framed so it can be placed first
function loadRefFile(file, pic) {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), hgt = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt;
    cv.getContext('2d').drawImage(img, 0, 0, w, hgt);
    URL.revokeObjectURL(url);
    // fitted inside the part of the board on screen, with room round it for the corners, at the bottom of the stack
    const [vx0, vy0, vx1, vy1] = seenBox(), f = .8 * Math.min((vx1 - vx0) / w, (vy1 - vy0) / hgt), rw = w * f, rh = hgt * f, n = refsOf().filter(r => !!r.pic === !!pic).length;
    const box = { x: (vx0 + vx1 - rw) / 2, y: (vy0 + vy1 - rh) / 2, w: rw, h: rh }, num = n ? ' ' + (n + 1) : '';
    if (ui.tool === 'view') setTool(ui.brush);      // pictures are only seen flat
    if (pic) {
      const r = newPic(cv, box, 'Image' + num);
      // over the images already at the bottom, under everything else
      mutate(() => { const low = x => x.pic && x.z <= 0; doc.refs = [...refsOf().filter(low), r, ...refsOf().filter(x => !low(x))]; });
      ui.ref = null;
      afterChange();
      toast(`${r.name} added as a layer`, { label: 'Move it', fn: () => selectRef(r.id) });
      return;
    }
    const r = { id: uid(), kind: 'ref', name: 'Reference' + num, img: cv, ...box, opacity: REF_OPACITY, visible: true, z: 0 };
    mutate(() => { doc.refs = [r, ...refsOf()]; });
    ui.ref = r.id;
    afterChange();
    toast('Drag it to place it, a corner to resize', { label: 'Done', fn: () => selectRef(null) });
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast("That image couldn't be read"); };
  img.src = url;
}
// the board's part on screen (doc px), left of the inspector when it's open
function seenBox() {
  const R = stage.getBoundingClientRect(), P = panel.hasAttribute('hidden-state') ? null : panel.getBoundingClientRect();
  const right = P && P.width && P.left > R.left + R.width / 2 ? P.left : R.right;
  const pts = [[R.left, R.top], [right, R.top], [right, R.bottom], [R.left, R.bottom]].map(([x, y]) => screenToDoc(x, y));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return b[2] - b[0] > 50 && b[3] - b[1] > 50 ? b : [0, 0, doc.w, doc.h];
}
function pickRef() {
  const inp = h('input', { type: 'file', accept: 'image/*', hidden: '' });
  inp.onchange = () => { loadRefFile(inp.files[0]); inp.remove(); };
  document.body.append(inp); inp.click();
}
function selectRef(id) {
  if (id) { dropSel(); if (ui.tool === 'view') setTool(ui.brush); }
  ui.ref = id && refById(id) ? id : null;
  refDrag = null;
  drawRefFrame(); renderLayers();
}
function deleteRef(id) {
  const r = refById(id);
  if (!r) return;
  mutate(() => { doc.refs = refsOf().filter(x => x.id !== id); });
  if (ui.ref === id) ui.ref = null;
  afterChange();
  toast(`${r.name} deleted`, { label: 'Undo', fn: undo });
}

// textures, one per picture, uploaded once (with mipmaps, so a big picture shown small stays smooth)
const refTex = new Map();
function texOfRef(r) {
  let t = refTex.get(r.img);
  if (t) return t;
  t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  refTex.set(r.img, t);
  if (refTex.size > refsOf().length + 4) {         // pictures no longer on the board (an undo brings one back by uploading it again)
    const keep = new Set(refsOf().map(x => x.img));
    for (const [cv, tx] of refTex) if (!keep.has(cv)) { gl.deleteTexture(tx); refTex.delete(cv); }
  }
  return t;
}
function drawRef(r, target, view) {
  if (scrClip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...scrClip); }
  gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const tex = texOfRef(r);
  fullscreen(PR.ref, target, u => {
    bindTex(0, tex); gl.uniform1i(u.uTex, 0);
    gl.uniform4f(u.uView, ...view); gl.uniform4f(u.uRect, (r.x - tile.x) / tile.w, (r.y - tile.y) / tile.h, r.w / tile.w, r.h / tile.h);
    gl.uniform1f(u.uOp, r.opacity);
  });
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
}
// what the screen's references look like, for the screen's signature
function refsSig() { return picSig(refsOf()); }
function picSig(rs) { return rs.map(r => [r.id, imgId(r.img), r.x, r.y, r.w, r.h, r.opacity, r.visible, r.z].join(',')).join(';'); }

/* The frame on the board, in doc units: corner handles kept the same size on screen at any zoom */
function docPerPx() { return doc.w / Math.max(1, cssW * view.z); }
function drawRefFrame() {
  const refg = $('#refg'), r = ui.ref && refById(ui.ref);
  refg.setAttribute('viewBox', `0 0 ${doc.w} ${doc.h}`);
  if (!r) { refg.innerHTML = ''; board.classList.remove('refmove', 'refnw', 'refne'); return; }
  const s = 5 * docPerPx(), c = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  const box = `x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"`;
  refg.innerHTML = `<rect class="halo" ${box}/><rect class="frame" ${box}/>` +
    c.map(([x, y]) => `<rect class="hnd" x="${x - s}" y="${y - s}" width="${2 * s}" height="${2 * s}" rx="${s * .5}"/>`).join('');
}
// what's under a point (doc px): a corner (0 top left, clockwise), 'in' or null
function refHit(r, x, y) {
  const reach = 14 * docPerPx(), c = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  for (let i = 0; i < 4; i++) if (Math.hypot(x - c[i][0], y - c[i][1]) < reach) return i;
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h ? 'in' : null;
}
// true when the press is the frame's (a tap off it puts the frame away and draws nothing)
function refDown(e) {
  const r = refById(ui.ref);
  if (!r) { ui.ref = null; return false; }
  const [x, y] = screenToDoc(e.clientX, e.clientY), hit = refHit(r, x, y);
  if (hit === null) { selectRef(null); return true; }
  const o = { x: r.x, y: r.y, w: r.w, h: r.h };
  const anchor = hit === 'in' ? null : [hit === 1 || hit === 2 ? o.x : o.x + o.w, hit >= 2 ? o.y : o.y + o.h];
  refDrag = { id: e.pointerId, r, hit, x, y, o, anchor, snap: snapshot(), moved: false };
  return true;
}
function refMove(e) {
  const d = refDrag, r = d.r, [x, y] = screenToDoc(e.clientX, e.clientY);
  if (!d.moved && Math.hypot(x - d.x, y - d.y) < 2 * docPerPx()) return;
  d.moved = true;
  if (d.hit === 'in') { r.x = d.o.x + x - d.x; r.y = d.o.y + y - d.y; }
  else {
    // the opposite corner stays put; the picture keeps its shape, sized by whichever way the pointer went further
    const [ax, ay] = d.anchor, sx = d.hit === 1 || d.hit === 2 ? 1 : -1, sy = d.hit >= 2 ? 1 : -1;
    const k = Math.max(Math.max(0, (x - ax) * sx) / d.o.w, Math.max(0, (y - ay) * sy) / d.o.h, 24 * docPerPx() / Math.min(d.o.w, d.o.h));
    r.w = d.o.w * k; r.h = d.o.h * k;
    r.x = sx > 0 ? ax : ax - r.w; r.y = sy > 0 ? ay : ay - r.h;
  }
  drawRefFrame(); request();
}
function refUp(e) {
  const d = refDrag; refDrag = null;
  if (!d.moved) return;
  if (e.type === 'pointercancel') { Object.assign(d.r, d.o); drawRefFrame(); request(); return; }
  commit(d.snap);
}
function refCancel() { if (refDrag) { Object.assign(refDrag.r, refDrag.o); refDrag = null; drawRefFrame(); request(); } }
function refHover(e) {
  const r = refById(ui.ref), [x, y] = screenToDoc(e.clientX, e.clientY), hit = r && !refDrag ? refHit(r, x, y) : refDrag ? refDrag.hit : null;
  board.classList.toggle('refmove', hit === 'in');
  board.classList.toggle('refnw', hit === 0 || hit === 2);
  board.classList.toggle('refne', hit === 1 || hit === 3);
}

// the row's thumbnail, made once per picture
const refThumbs = new WeakMap();
function refThumb(cv) {
  let u = refThumbs.get(cv);
  if (!u) {
    const k = 56 / Math.max(cv.width, cv.height), t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(cv.width * k)); t.height = Math.max(1, Math.round(cv.height * k));
    t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height);
    u = t.toDataURL(); refThumbs.set(cv, u);
  }
  return u;
}
