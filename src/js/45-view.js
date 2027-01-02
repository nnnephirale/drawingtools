/* ════════════════════════════════════════════════════════════════════
   view: fit / zoom / pan (creative-tool-ui canvas view, adapted for drawing)
   ════════════════════════════════════════════════════════════════════ */
const view = { z: 1, x: 0, y: 0, r: 0, zw: 1 };   // zw: the zoom last asked for, which a turn back upright returns to      // r: the board's turn, radians (two fingers twist it, R steps it)
const zoomBar = $('#zoombar');
const zq = s => zoomBar.querySelector(`[data-z="${s}"]`);
let cssW = 0, cssH = 0;
const pctOf = z => cssW ? cssW * z / doc.w * 100 : 100;
const zOfPct = p => p / 100 * doc.w / Math.max(1, cssW);
/* What the drawing covers (doc px, [x0, y0, x1, y1], or null when there's nothing): every visible layer's stamps where
   they now sit. pad(L) grows a layer's part. */
function inkBox(pad = () => 0) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const L of doc.layers) if (L.visible && L.strokes.length) for (const p of pileInfo(L).piles) {
    if (!(p.b[2] > p.b[0]) || !isFinite(p.b[2] - p.b[0])) continue;
    const g = pad(L);
    b[0] = Math.min(b[0], p.b[0] - g); b[1] = Math.min(b[1], p.b[1] - g); b[2] = Math.max(b[2], p.b[2] + g); b[3] = Math.max(b[3], p.b[3] + g);
  }
  return isFinite(b[0]) ? b : null;
}
const homeBox = () => [0, 0, doc.w, doc.h];
const boxIn = (a, b, e = 0) => a[0] >= b[0] - e && a[1] >= b[1] - e && a[2] <= b[2] + e && a[3] <= b[3] + e;
const boxOr = (a, b) => !a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const growBox = (b, x, y = x) => [b[0] - x, b[1] - y, b[2] + x, b[3] + y];
const rectOf = b => { const x = Math.floor(b[0]), y = Math.floor(b[1]); return { x, y, w: Math.max(1, Math.ceil(b[2]) - x), h: Math.max(1, Math.ceil(b[3]) - y) }; };
const boxOf = r => [r.x, r.y, r.x + r.w, r.y + r.h];
// Fit: the home filling the window, or, once the drawing has grown past it, the whole drawing with some air round it
function fitPose() {
  if (PHONE) return phone.fitPose();
  const b = boxOr(shownBox(), picsBox());
  if (!cssW || !b || boxIn(b, homeBox(), Math.max(doc.w, doc.h) * .03)) return { z: 1, x: 0, y: 0 };
  const a = b, kx = cssW / doc.w, ky = cssH / doc.h;
  const z = Math.min(1, stage.clientWidth * .86 / ((a[2] - a[0]) * kx), stage.clientHeight * .76 / ((a[3] - a[1]) * ky));
  return { z, x: -((a[0] + a[2]) / 2 - doc.w / 2) * kx * z, y: -((a[1] + a[3]) / 2 - doc.h / 2) * ky * z };
}
const atFit = () => { if (!cssW) return false; const f = fitPose(); return Math.abs(view.z / f.z - 1) < .001 && Math.abs(view.x - f.x) < .5 && Math.abs(view.y - f.y) < .5; };
/* No edges. The board element is the drawing's home (doc.w × doc.h) laid out to cover the window at zoom 1, and is only
   the frame everything is placed by: pans and zooms go anywhere, and the canvas covers whatever part of the endless
   sheet the window is over (keepTile, placeCanvas). */
function fit() {
  const sw = stage.clientWidth, sh = stage.clientHeight;
  if (!sw || !sh) return;
  const fitted = !three.on && atFit();
  const k = Math.max(sw / doc.w, sh / doc.h);
  cssW = Math.round(doc.w * k); cssH = Math.round(doc.h * k);
  board.style.width = cssW + 'px'; board.style.height = cssH + 'px';
  board.style.left = Math.round((sw - cssW) / 2) + 'px'; board.style.top = Math.round((sh - cssH) / 2) + 'px';
  if (fitted) { Object.assign(view, fitPose()); view.zw = view.z; }
  applyView(); scheduleRes();
  if (three.on) size3D();
}
// a drawing just opened: laid out and shown at Fit
function frameHome() {
  view.z = view.zw = 1; view.x = view.y = 0;
  fit();
  Object.assign(view, fitPose()); view.zw = view.z;
  if (!three.on) tile = pickTile();
  applyView(); updateResolution(true);
}
/* A new drawing's home takes the window's shape, at least 1600 px on its long side and 1200 on its short one, so it
   exports at a useful size and fills the window with nothing cut off. */
function winDocSize() {
  const sw = stage.clientWidth || innerWidth, sh = stage.clientHeight || innerHeight;
  const s = Math.max(1600 / Math.max(sw, sh), 1200 / Math.min(sw, sh));
  return [Math.round(sw * s), Math.round(sh * s)];
}
// how far out the view goes: the whole drawing (and its home) at a quarter of the window. In, up to 3200%.
// Past ±FAR doc px there's nothing but float error, so pans stop there.
const ZOOM_OUT = .25, FAR = 1e5;
const zMin = () => {
  if (!cssW) return 1;
  const b = boxOr(shownBox(), homeBox());
  return Math.min(1, stage.clientWidth / ((b[2] - b[0]) * cssW / doc.w), stage.clientHeight / ((b[3] - b[1]) * cssH / doc.h)) * ZOOM_OUT;
};
function clampView() {
  if (!cssW) return;
  view.z = Math.max(view.z, zMin());
  const f = FAR * cssW / doc.w * view.z;
  view.x = clamp(view.x, -f, f); view.y = clamp(view.y, -f, f);
}
function applyView() {
  clampView(); drawRefFrame(); drawNodes(); if (corners) drawSel(); if (ui.tool === 'stamp') ghostAt();
  board.style.transform = `translate(${view.x}px, ${view.y}px) rotate(${view.r}rad) scale(${view.z})`;
  zq('pct').textContent = Math.round(pctOf(three.on ? three.zoom : view.z)) + '%';
  zq('fit').setAttribute('aria-pressed', String(!three.on && atFit() && Math.cos(view.r) > 1 - 1e-9));     // upright, too
  placeCanvas();
  if (T.w) { scheduleRes(); request(); }
  paintPage();
}
const untransformedCentre = () => { const r = board.getBoundingClientRect(); return [r.left + r.width / 2 - view.x, r.top + r.height / 2 - view.y]; };
function zoomAt(px, py, factor) {
  const [cx, cy] = untransformedCentre();
  const z = clamp(view.z * factor, zMin(), Math.max(zMin(), zOfPct(3200)));
  const ix = (px - cx - view.x) / view.z, iy = (py - cy - view.y) / view.z;
  view.x = px - cx - z * ix; view.y = py - cy - z * iy; view.z = z;
  applyView(); view.zw = view.z;
}
let easeT;
function eased(fn) {
  const from = { ...view };
  board.classList.add('easing'); fn();
  keepTile(winBox(from)); placeCanvas(winRect(from));       // the tile and the canvas cover where the glide starts too, then just the view
  clearTimeout(easeT); easeT = setTimeout(() => { board.classList.remove('easing'); placeCanvas(); }, 460);
}
const stageCentre = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
// in 3D the same controls glide the camera instead; Fit returns to the starting angle
const zoomToPct = p => three.on ? animate3D({ zoom: zoomIn3D(zOfPct(p)) }, null, 500) : eased(() => { const [x, y] = stageCentre(); zoomAt(x, y, zOfPct(p) / view.z); });
const zoomStep = d => three.on ? animate3D({ zoom: zoomIn3D(three.zoom * (d > 0 ? 1.5 : 1 / 1.5)) }, null, 500) : eased(() => { const [x, y] = stageCentre(); zoomAt(x, y, d > 0 ? 1.5 : 1 / 1.5); });
const fitView = () => three.on ? animate3D(startPose()) : eased(() => { Object.assign(view, fitPose()); view.zw = view.z; view.r = Math.round(view.r / (2 * Math.PI)) * 2 * Math.PI; applyView(); });   // upright, the short way round
// a screen point → doc px, through the board's pan, turn and zoom
function screenToDoc(px, py) {
  const [cx, cy] = untransformedCentre();
  const dx = px - cx - view.x, dy = py - cy - view.y, c = Math.cos(-view.r), sn = Math.sin(-view.r);
  const bx = (dx * c - dy * sn) / view.z, by = (dx * sn + dy * c) / view.z;
  return [(bx / cssW + .5) * doc.w, (by / cssH + .5) * doc.h];
}
/* Turning. Two fingers twist the board like paper on a desk. A pinch rarely twists on purpose, so the turn
   only wakes past 7° of twist; then within 8° of upright or a quarter turn it holds there exactly (the
   magnet a twist has to pull past), and letting go near one settles onto it. R / ⇧R step a quarter turn. */
const TURN_WAKE = 7 * Math.PI / 180, TURN_SNAP = 8 * Math.PI / 180, QUARTER = Math.PI / 2;
const nearestTurn = r => Math.round(r / QUARTER) * QUARTER;
const snapTurn = r => Math.abs(r - nearestTurn(r)) < TURN_SNAP ? nearestTurn(r) : r;
const turnBy = d => eased(() => { view.r = nearestTurn(view.r) + d; view.z = view.zw; applyView(); });
/* The tile: the part of the sheet the height fields hold. While the window is over the home that's the home, as it
   always was. Past it, the tile takes in the window with a margin, the home and the whole drawing, for as long as the
   fields stay sharp enough at that size; when they wouldn't, just the window and its margin. It moves only when the
   window comes to its edge (so most pans rebuild nothing) or, once the hand rests, when a smaller one would be
   clearly sharper. Strokes never move: only where they're drawn into the fields does. */
const maxPx = () => isTouchUI ? 4.2e6 : 6e6;
const screenDpr = () => Math.min(window.devicePixelRatio || 1, 2);
const TEX_MAX = gl.getParameter(gl.MAX_TEXTURE_SIZE);
const resCap = r => Math.min(Math.sqrt(maxPx() / (r.w * r.h)), TEX_MAX / Math.max(r.w, r.h));
const isHome = r => r.x === 0 && r.y === 0 && r.w === doc.w && r.h === doc.h;
// field px per doc px: follows the zoom so close-ups stay crisp, as far as memory allows
const resOf = r => Math.min(clamp(cssW * screenDpr() * Math.max(1, view.z) / doc.w, .35, 3), resCap(r));
// the window over the sheet, in doc px, for a given view
function winBox(v = view) {
  const [x, y, w, hh] = winRect(v), kx = doc.w / cssW, ky = doc.h / cssH;
  return [x * kx, y * ky, (x + w) * kx, (y + hh) * ky];
}
const winSlack = () => 2 * doc.w / Math.max(1, cssW * view.z);       // the home's rounding to whole css px
const sharpEnough = r => resCap(r) >= .85 * Math.min(cssW * screenDpr() * view.z / doc.w, 1.2);
function pickTile(also) {
  also = boxOr(also, placedPart());
  const W = boxOr(winBox(), also), home = { x: 0, y: 0, w: doc.w, h: doc.h };
  if (boxIn(W, homeBox(), winSlack())) return home;
  const near = growBox(W, (W[2] - W[0]) * .3, (W[3] - W[1]) * .3), all = rectOf(boxOr(boxOr(near, homeBox()), inkBox()));
  return sharpEnough(all) ? all : rectOf(near);
}
function setTile(r) {
  if (r.x === tile.x && r.y === tile.y && r.w === tile.w && r.h === tile.h) return;
  tile = r;
  for (const L of doc.layers) dirty.add(L.id);
  updateResolution(true);
}
// before a frame, and before a stroke: what's about to be looked at (or drawn on) must be on the tile
function keepTile(also) {
  if (drawing || !T.w || !cssW) return;
  if (three.on) { keepTile3D(); return; }
  const W = boxOr(boxOr(winBox(), also), placedPart());
  if (boxIn(W, boxOf(tile), winSlack()) && (isHome(tile) || sharpEnough(tile))) return;
  setTile(pickTile(also));
}
let resT = 0;
function scheduleRes() { clearTimeout(resT); resT = setTimeout(settleRes, T.w ? 140 : 0); }
function settleRes() {
  if (drawing) { scheduleRes(); return; }
  if (!three.on && T.w && !isHome(tile)) { const r = pickTile(); if (resOf(r) > resOf(tile) * 1.15) setTile(r); }
  updateResolution();
}
function updateResolution(moved) {
  if (!cssW) return;
  if (drawing) { scheduleRes(); return; }
  const S = resOf(tile), tw = Math.max(1, Math.round(tile.w * S)), th = Math.max(1, Math.round(tile.h * S));
  if (tw === T.w && th === T.h) { T.S = tw / tile.w; if (moved) { placeCanvas(); request(); } return; }
  if (!moved && T.w && Math.abs(tw / T.w - 1) < .12 && tw < T.w) return;          // small zoom-outs keep the sharper field
  T.S = tw / tile.w;
  if (!three.on && !closeup.on) { canvas.width = tw; canvas.height = th; }     // in 3D (and close-up) the canvas follows the window instead
  resizeTargets(tw, th);
  placeCanvas();
  request();
}
/* Close-up. Past what a whole-board canvas can hold (T.S, capped by memory), magnifying that bitmap goes soft
   and blocky at 200%. So the canvas leaves the board's size and covers the window at the screen's own
   resolution, and the material shader draws just the part of the board in view (uView). The fields keep their
   resolution; edges, grain, speckle and glints are shaded per screen pixel. A pan or zoom re-shades the view,
   which never rebuilds a field. Over the home at fit nothing changes; past the home the canvas always works this way. */
const WHOLE = [0, 0, 1, 1];
const closeup = { on: false, uv: WHOLE };
// the window in the board's own (untransformed) px, for a given view
function winRect(v) {
  const [cx, cy] = stageCentre(), c = Math.cos(-(v.r || 0)), sn = Math.sin(-(v.r || 0));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of [[0, 0], [innerWidth, 0], [0, innerHeight], [innerWidth, innerHeight]]) {   // turned, it's the box around the corners
    const dx = px - cx - v.x, dy = py - cy - v.y, bx = (dx * c - dy * sn) / v.z + cssW / 2, by = (dx * sn + dy * c) / v.z + cssH / 2;
    x0 = Math.min(x0, bx); y0 = Math.min(y0, by); x1 = Math.max(x1, bx); y1 = Math.max(y1, by);
  }
  return [x0, y0, x1 - x0, y1 - y0];
}
// also = a rect to keep covered as well (the view an eased zoom starts from), so the glide never shows a bare edge
function placeCanvas(also) {
  if (three.on || !T.w || !cssW) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const need = cssW * dpr * view.z / doc.w;                 // screen px per doc px
  if (isHome(tile) && need <= T.S * (closeup.on ? 1.04 : 1.12)) {          // the whole-board canvas is already sharp enough
    if (closeup.on) { closeup.on = false; closeup.uv = WHOLE; canvas.removeAttribute('style'); canvas.width = T.w; canvas.height = T.h; request(); }
    return;
  }
  let [x, y, w, hh] = winRect(view);
  if (also) {
    const x1 = Math.max(x + w, also[0] + also[2]), y1 = Math.max(y + hh, also[1] + also[3]);
    x = Math.min(x, also[0]); y = Math.min(y, also[1]); w = x1 - x; hh = y1 - y;
  }
  // bitmap = the box at screen density (a turned or gliding box is bigger than the window, so k gives way)
  const sw = w * view.z, sh = hh * view.z;
  // (zoomed far out it's drawn at the fields' density and scaled down, or the fine grain would shimmer)
  const k = Math.min(Math.max(dpr, Math.min(T.S, 1) * dpr / need), Math.sqrt((isTouchUI ? 4.5e6 : 6e6) / (sw * sh)));
  const W = Math.round(sw * k), H = Math.round(sh * k);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  closeup.on = true;
  const kx = doc.w / cssW, ky = doc.h / cssH;
  closeup.uv = isHome(tile) ? [x / cssW, 1 - (y + hh) / cssH, w / cssW, hh / cssH]
    : [(x * kx - tile.x) / tile.w, 1 - ((y + hh) * ky - tile.y) / tile.h, w * kx / tile.w, hh * ky / tile.h];
  const s = canvas.style;
  s.position = 'absolute'; s.left = x + 'px'; s.top = y + 'px'; s.width = w + 'px'; s.height = hh + 'px';
  s.borderRadius = '0'; s.pointerEvents = 'none';
  request();
}
new ResizeObserver(fit).observe(stage);
addEventListener('wheel', e => {
  if (!stage.contains(e.target)) return;
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
  if (three.on) {                                   // scroll turns the drawing, pinch / ⌘-scroll zooms
    e.preventDefault();
    if (three.leaving) return;
    three.touched = performance.now();
    if (e.metaKey || e.ctrlKey) zoom3D(Math.exp(-e.deltaY * unit * (e.ctrlKey && !e.metaKey ? .01 : .0025)));
    else {
      three.anim = null; three.vrx = three.vry = 0;
      three.ry -= e.deltaX * unit * .004; three.rx = clamp(three.rx - e.deltaY * unit * .004, -TILT, TILT); tellAngle();
      request();
    }
    return;
  }
  if (e.metaKey || e.ctrlKey) {
    e.preventDefault();
    const pinch = e.ctrlKey && !e.metaKey;
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * unit * (pinch ? .01 : .0025)));
  } else {
    e.preventDefault();
    view.x -= e.deltaX * unit; view.y -= e.deltaY * unit; applyView();
  }
}, { passive: false });
{
  const menu = zq('menu');
  zq('pct').onclick = e => {
    e.stopPropagation();
    menu.replaceChildren();
    const cur = Math.round(pctOf(three.on ? three.zoom : view.z));
    for (const [label, p] of [['Fit', null], ...[25, 50, 100, 200, 400].filter(p => zOfPct(p) >= zMin() - 1e-3).map(p => [p + '%', p])]) {
      menu.append(h('button', { type: 'button', 'aria-current': String(p === null ? atFit() : cur === p),
        onclick: () => { menu.classList.remove('on'); p === null ? fitView() : zoomToPct(p); } }, label));
    }
    menu.classList.toggle('on');
  };
  addEventListener('pointerdown', e => { if (!zoomBar.contains(e.target)) menu.classList.remove('on'); });
  zq('in').onclick = () => zoomStep(1);
  zq('out').onclick = () => zoomStep(-1);
  zq('fit').onclick = fitView;
}

