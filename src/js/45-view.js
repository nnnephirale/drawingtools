/* ════════════════════════════════════════════════════════════════════
   view: fit / zoom / pan (creative-tool-ui canvas view, adapted for drawing)
   ════════════════════════════════════════════════════════════════════ */
const view = { z: 1, x: 0, y: 0, r: 0, zw: 1 };   // zw: the zoom last asked for, which a turn back upright returns to      // r: the board's turn, radians (two fingers twist it, R steps it)
const zoomBar = $('#zoombar');
const zq = s => zoomBar.querySelector(`[data-z="${s}"]`);
let cssW = 0, cssH = 0;
const pctOf = z => cssW ? cssW * z / doc.w * 100 : 100;
const zOfPct = p => p / 100 * doc.w / Math.max(1, cssW);
const atFit = () => Math.abs(view.z - 1) < .001 && Math.abs(view.x) < .5 && Math.abs(view.y) < .5;
/* No edges. The board is the size of the drawing (and of its export) but is laid out to cover the window, and
   the view never lets it uncover any of it: zoom stops where it would, pans stop at its ends, and a turn zooms
   in just enough to keep the corners filled. The page behind is painted the board's colour (paintPage), so
   the glide of an eased zoom or the way into 3D never shows a seam either. */
function fit() {
  const sw = stage.clientWidth, sh = stage.clientHeight;
  if (!sw || !sh) return;
  const k = Math.max(sw / doc.w, sh / doc.h);
  cssW = Math.round(doc.w * k); cssH = Math.round(doc.h * k);
  board.style.width = cssW + 'px'; board.style.height = cssH + 'px';
  board.style.left = Math.round((sw - cssW) / 2) + 'px'; board.style.top = Math.round((sh - cssH) / 2) + 'px';
  applyView(); scheduleRes();
  if (three.on) size3D();
}
/* A new drawing takes the window's shape, at least 1600 px on its long side and 1200 on its short one, so it
   exports at a useful size and fills the window with nothing cut off. */
function winDocSize() {
  const sw = stage.clientWidth || innerWidth, sh = stage.clientHeight || innerHeight;
  const s = Math.max(1600 / Math.max(sw, sh), 1200 / Math.min(sw, sh));
  return [Math.round(sw * s), Math.round(sh * s)];
}
// the window as the turned board sees it: its extent along the board's own axes
function winExtent(r) {
  const c = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r)), sw = stage.clientWidth || cssW, sh = stage.clientHeight || cssH;
  return [sw * c + sh * sn, sw * sn + sh * c];
}
// how far out the view goes: the whole drawing, turned as it is, inside the window with room for its crop marks
// (drawCrop), then on to a quarter of that (ZOOM_OUT), for seeing it small. Past the cover (fit) the page around
// it is painted the board's colour (paintPage), so zooming out shows more paper, with only the marks saying where
// the drawing ends.
const CROP_ROOM = 36, ZOOM_OUT = .25;
const zMin = (r = view.r) => {
  if (!cssW) return 1;
  const c = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r)), sw = stage.clientWidth || cssW, sh = stage.clientHeight || cssH;
  const mw = Math.max(sw / 2, sw - 2 * CROP_ROOM), mh = Math.max(sh / 2, sh - 2 * CROP_ROOM);
  return Math.min(1, mw / (cssW * c + cssH * sn), mh / (cssW * sn + cssH * c)) * ZOOM_OUT;
};
function clampView() {
  if (!cssW) return;
  const [ex, ey] = winExtent(view.r);
  view.z = Math.max(view.z, zMin());
  // the window's centre, in the board's frame, may wander only as far as keeps the window on the board
  const bx = Math.max(0, (cssW * view.z - ex) / 2), by = Math.max(0, (cssH * view.z - ey) / 2);
  const c = Math.cos(view.r), sn = Math.sin(view.r);
  let ox = -view.x * c - view.y * sn, oy = view.x * sn - view.y * c;          // R(-r)·(-v)
  ox = clamp(ox, -bx, bx); oy = clamp(oy, -by, by);
  view.x = -(ox * c - oy * sn); view.y = -(ox * sn + oy * c);                   // v = -R(r)·o
}
/* Crop marks. Past the cover the paper runs on beyond the drawing, so its edge is marked the way a print's trim
   is: each edge carried on past the corners as a hairline, a short gap out, the same size on screen at any zoom.
   They live in the board, so they glide and turn with it. */
const cropEl = $('#crop');
function drawCrop() {
  if (!cssW) return;
  const g = 6 / view.z, l = 18 / view.z, W = cssW, H = cssH;
  let d = '';
  for (const [x, y, sx, sy] of [[0, 0, -1, -1], [W, 0, 1, -1], [0, H, -1, 1], [W, H, 1, 1]])
    d += `M${x + sx * g} ${y}H${x + sx * (g + l)}M${x} ${y + sy * g}V${y + sy * (g + l)}`;
  cropEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
  cropEl.innerHTML = `<path d="${d}"/>`;
}
function applyView() {
  clampView(); drawCrop(); drawRefFrame(); drawNodes();
  board.style.transform = `translate(${view.x}px, ${view.y}px) rotate(${view.r}rad) scale(${view.z})`;
  zq('pct').textContent = Math.round(pctOf(three.on ? three.zoom : view.z)) + '%';
  zq('fit').setAttribute('aria-pressed', String(!three.on && atFit() && Math.cos(view.r) > 1 - 1e-9));     // upright, too
  placeCanvas();
  if (T.w) scheduleRes();
  updateGlass();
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
  if (closeup.on) placeCanvas(winRect(from));       // close-up covers where the glide starts too, then just the view
  clearTimeout(easeT); easeT = setTimeout(() => { board.classList.remove('easing'); placeCanvas(); }, 460);
}
const stageCentre = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
// in 3D the same controls glide the camera instead; Fit returns to the starting angle
const zoomToPct = p => three.on ? animate3D({ zoom: clamp(zOfPct(p), .25, 8) }, null, 500) : eased(() => { const [x, y] = stageCentre(); zoomAt(x, y, zOfPct(p) / view.z); });
const zoomStep = d => three.on ? animate3D({ zoom: clamp(three.zoom * (d > 0 ? 1.5 : 1 / 1.5), .25, 8) }, null, 500) : eased(() => { const [x, y] = stageCentre(); zoomAt(x, y, d > 0 ? 1.5 : 1 / 1.5); });
const fitView = () => three.on ? animate3D(pose0()) : eased(() => { view.z = view.zw = 1; view.x = 0; view.y = 0; view.r = Math.round(view.r / (2 * Math.PI)) * 2 * Math.PI; applyView(); });   // upright, the short way round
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
// a turn zooms in only as far as keeps the window covered, and turning back gives the zoom back
const turnBy = d => eased(() => { view.r = nearestTurn(view.r) + d; view.z = view.zw; applyView(); });
let resT = 0;
function scheduleRes() { clearTimeout(resT); resT = setTimeout(updateResolution, T.w ? 140 : 0); }
function updateResolution() {
  if (drawing) { scheduleRes(); return; }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let S = clamp(cssW * dpr * Math.max(1, view.z) / doc.w, .35, 3);   // follow zoom so close-ups stay crisp
  const maxPx = isTouchUI ? 4.2e6 : 6e6;
  if (doc.w * doc.h * S * S > maxPx) S = Math.sqrt(maxPx / (doc.w * doc.h));
  const tw = Math.round(doc.w * S), th = Math.round(doc.h * S);
  if (tw === T.w && th === T.h) return;
  if (T.w && Math.abs(tw / T.w - 1) < .12 && tw < T.w) return;          // small zoom-outs keep the sharper field
  T.S = tw / doc.w;
  if (!three.on && !closeup.on) { canvas.width = tw; canvas.height = th; }     // in 3D (and close-up) the canvas follows the window instead
  resizeTargets(tw, th);
  placeCanvas();
  request();
}
/* Close-up. Past what a whole-board canvas can hold (T.S, capped by memory), magnifying that bitmap goes soft
   and blocky at 200%. So the canvas leaves the board's size and covers the window at the screen's own
   resolution, and the material shader draws just the part of the board in view (uView). The fields keep their
   resolution; edges, grain, speckle and glints are shaded per screen pixel. A pan or zoom re-shades the view,
   which never rebuilds a field. At fit nothing changes. */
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
  if (need <= T.S * (closeup.on ? 1.04 : 1.12)) {          // the whole-board canvas is already sharp enough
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
  const k = Math.min(dpr, Math.sqrt((isTouchUI ? 4.5e6 : 6e6) / (sw * sh)));
  const W = Math.round(sw * k), H = Math.round(sh * k);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  closeup.on = true;
  closeup.uv = [x / cssW, 1 - (y + hh) / cssH, w / cssW, hh / cssH];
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
      three.ry -= e.deltaX * unit * .004; three.rx = clamp(three.rx - e.deltaY * unit * .004, -TILT, TILT);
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

