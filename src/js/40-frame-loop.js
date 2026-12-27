/* ════════════════════════════════════════════════════════════════════
   frame loop
   ════════════════════════════════════════════════════════════════════ */
let raf = 0, lastMs = 0, liveP = null, lastTouch = 0;
const request = () => { needsDraw = true; if (!raf) raf = requestAnimationFrame(frame); };
function frame() {
  raf = 0;
  const t0 = performance.now();
  if (drawing && !drawing.shape) {
    const s = drawing.still, how = shiftDown ? 2 : isTouchUI && ui.snap ? 1 : 0;      // ⇧ asks for a shape; without a keyboard, a longer hold does
    if (how > s.tried && t0 - s.t > (how === 2 ? SNAP_QUICK : SNAP_HOLD)) { s.tried = how; trySnap(how === 2); }
  }
  if (drawing && drawing.morph) {
    const m = (t0 - drawing.morph) / SNAP_MORPH;
    if (m >= 1) drawing.morph = 0;
    layShape(drawing, m);
  }
  if (drawing && !drawing.shape && (drawing.st.mod || (!drawing.st.erase && drawing.L.params.pool > 0)) && t0 - drawing.lastMove > 24) {
    const p = drawing.st.pts, n = p.length;
    if (n) p.push(p[n - 5], p[n - 4], p[n - 3], t0 - drawing.t0, p[n - 1]);    // still pen: let the slip pool (or Flatten / Roll press deeper)
  }
  keepTile();
  for (const L of doc.layers) if (L.strokes.length) for (const V of viewsOf(L)) fieldOf(V);   // piles sized to what they hold now
  for (const id of dirty) { const s = id.indexOf('/'); if (s < 0 || !dirty.has(id.slice(0, s))) rebuildId(id); }
  dirty.clear();
  if (drawing) renderLive(drawing.L, drawing.st);
  const moving = three.on && step3D(t0);       // may finish leaving 3D, so check again before drawing
  if (three.on) {
    const busy = (moving && !three.spinning) || t0 - three.touched < 140;
    SCN = { S: SC, mode: updateScene() ? 2 : 0, li: lightOf() };    // occlusion only: the room's light turns with the view
    render3D(null, busy ? .6 : three.spinning ? three.spinRes : 1);
    drawArrows();
    clearTimeout(three.settle);
    if (busy && !moving) three.settle = setTimeout(request, 160);   // the sharp frame once hands come off
  } else compositeScreen();
  undoDamage = null;
  needsDraw = false;
  lastMs = lastMs ? lerp(lastMs, performance.now() - t0, .2) : performance.now() - t0;
  updateStat();
  if (drawing || moving) raf = requestAnimationFrame(frame);
}
const statEl = $('#stat');
function updateStat() {
  let s = `${lastMs.toFixed(1)} ms`;
  if (liveP) s += ` · ${liveP.kind} ${liveP.p.toFixed(2)}${liveP.tilt != null ? ' · tilt ' + liveP.tilt + '°' : ''}`;
  if (lastTouch) s += ` · touch ${lastTouch}px`;
  statEl.textContent = s;
}

