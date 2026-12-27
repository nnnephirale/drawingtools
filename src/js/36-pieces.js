/* ════════════════════════════════════════════════════════════════════
   pieces: layers moved and tilted in depth, in 3D
   ════════════════════════════════════════════════════════════════════ */
/* A layer that has been moved carries L.place: { c: [x, y] the point it turns about (its own middle when it was
   first taken hold of), x, y: how far it has been slid across (doc px; missing in older drawings), z: how far it stands
   forward of the drawing (back is negative), q: its turn, a quaternion in doc axes (x right, y down, z to the viewer) }. It stands on its own from then on: it no longer
   rests on the layers below, and they no longer carry it. 3D, 2D (37-pieces-2d), pictures and models all show the
   pieces where they are. */
const PLACE_MAX = 900, SLIDE_MAX = 2000;      // how far a piece goes in depth, and across
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qNorm = q => { const l = Math.hypot(...q) || 1; return q.map(v => v / l); };
const qTurn = w => { const a = Math.hypot(...w); if (a < 1e-9) return [0, 0, 0, 1]; const s = Math.sin(a / 2) / a; return [w[0] * s, w[1] * s, w[2] * s, Math.cos(a / 2)]; };
// column-major 3×3, as GL wants it
const qMat = ([x, y, z, w]) => new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
  2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]);
const m3Mul = (a, b) => { const o = new Float32Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]; return o; };
const m3T = (m, v) => [0, 1, 2].map(c => m[c * 3] * v[0] + m[c * 3 + 1] * v[1] + m[c * 3 + 2] * v[2]);      // the inverse of a turn
const m3V = (m, v) => [0, 1, 2].map(r => m[r] * v[0] + m[3 + r] * v[1] + m[6 + r] * v[2]);
const isPlaced = L => !!L.place;
const layerBox = L => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const { b: p } of pileInfo(L).piles) if (p[2] > p[0]) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[2]); b[3] = Math.max(b[3], p[3]); } return isFinite(b[0]) ? b : homeBox(); };
const newPlace = L => { const b = layerBox(L); return { c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], x: 0, y: 0, z: 0, q: [0, 0, 0, 1] }; };
// where a piece's own points go in the drawing's space, and back
function placeOf(P) {
  if (P._m) return P._m;
  const A = qMat(P.q), [cx, cy] = P.c, t = m3V(A, [cx, cy, 0]), ox = cx + (P.x || 0), oy = cy + (P.y || 0);
  const M = new Float32Array([A[0], A[1], A[2], 0, A[3], A[4], A[5], 0, A[6], A[7], A[8], 0, ox - t[0], oy - t[1], P.z - t[2], 1]);
  const m = { A, M, to: p => { const v = m3V(A, [p[0] - cx, p[1] - cy, p[2]]); return [v[0] + ox, v[1] + oy, v[2] + P.z]; }, from: p => { const v = m3T(A, [p[0] - ox, p[1] - oy, p[2] - P.z]); return [v[0] + cx, v[1] + cy, v[2]]; } };
  Object.defineProperty(P, '_m', { value: m });      // hidden from saving and copying; a changed place is always a new object
  return m;
}
const setPlace = (L, p) => {
  const { c, q, x = 0, y = 0, z } = p;
  if (Math.hypot(x, y) < .5 && Math.abs(z) < .5 && Math.abs(q[3]) > .99999) delete L.place;
  else L.place = { c, x: clamp(x, -SLIDE_MAX, SLIDE_MAX), y: clamp(y, -SLIDE_MAX, SLIDE_MAX), z: clamp(z, -PLACE_MAX, PLACE_MAX), q };
};
const inked = L => L.visible && (L.strokes.length > 0 || !!drawing && drawing.L === L);      // has something to show, a first stroke still being drawn too
const anyPlaced = () => doc.layers.some(L => L.place && inked(L));
// how far a layer's place reaches past where it was drawn: what the camera and the light must take in
const placeReach = L => L.place ? Math.hypot(L.place.x || 0, L.place.y || 0) + Math.abs(L.place.z) : 0;

/* Taking hold of a piece: three.hand is what a drag does ('turn' the view, which also turns on its own: Turntable; 'move' a piece, 'tilt' it). Move slides a
   piece across the drawing's plane, or along one of the three arrows at its middle: X across, Y up, Z towards you.
   A drag that starts off any piece still turns the view. */
const HANDS = [['turn', 'Turntable', 'Turns on its own · drag to turn it yourself'], ['move', 'Move', 'Drag a layer to slide it, or pull an arrow to move it one way'], ['tilt', 'Tilt', 'Drag a layer to tilt it']];
const AXES = { x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, 1] }, ARROW = 78;      // an arrow's length face on, CSS px
let held = null, axisHot = null;
// a point of the drawing's space in the window, CSS px
function projector() {
  const m = camera3D(canvas.width, canvas.height).mvp;
  return p => { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * .5 + .5) * innerWidth, (.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * .5) * innerHeight]; };
}
const along = (p, d, k) => p.map((v, i) => v + d[i] * k);
const midOf = (L, P = L.place || newPlace(L)) => [P.c[0] + (P.x || 0), P.c[1] + (P.y || 0), P.z];
// the arrows of the layer in hand: where they start and end in the window. One pointing nearly at you is too short to pull
function arrows() {
  const L = activeLayer();
  if (!three.on || three.leaving || three.hand !== 'move' || !L || !L.visible || !L.strokes.length) return null;
  const to = projector(), o = midOf(L), len = ARROW * doc.w / (Math.max(1, cssW) * three.zoom), a = to(o);
  return { L, a, ends: Object.entries(AXES).map(([k, d]) => { const b = to(along(o, d, len)); return { k, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; }).filter(q => q.len > 20) };
}
function arrowAt(e) {
  const g = arrows();
  if (!g) return null;
  let best = null, bd = e.pointerType === 'touch' ? 24 : 11;
  for (const { k, b, len } of g.ends) {
    const dx = (b[0] - g.a[0]) / len, dy = (b[1] - g.a[1]) / len, px = e.clientX - g.a[0], py = e.clientY - g.a[1], t = px * dx + py * dy;
    if (t < 12 || t > len + 16) continue;      // the middle itself takes hold of the piece
    const d = Math.abs(px * dy - py * dx);
    if (d < bd) { bd = d; best = k; }
  }
  return best && { L: g.L, k: best };
}
const gizmo = $('#gizmo');
let gizmoKey = '';
function drawArrows() {
  const g = arrows(), on = held ? held.axis : axisHot, n = v => v.toFixed(1);
  let out = '';
  if (g) for (const { k, b, len } of g.ends) {
    const ux = (b[0] - g.a[0]) / len, uy = (b[1] - g.a[1]) / len, x = b[0] - ux * 9, y = b[1] - uy * 9;
    const d = `M${n(g.a[0] + ux * 9)} ${n(g.a[1] + uy * 9)}L${n(x)} ${n(y)}`, tip = `M${n(b[0])} ${n(b[1])}L${n(x - uy * 4.5)} ${n(y + ux * 4.5)}L${n(x + uy * 4.5)} ${n(y - ux * 4.5)}Z`;
    out += `<g class="${on === k ? 'on' : on ? 'off' : ''}"><path class="halo" d="${d}"/><path class="tip halo" d="${tip}"/><path d="${d}"/><path class="tip" d="${tip}"/><text x="${n(b[0] + ux * 13)}" y="${n(b[1] + uy * 13)}">${k.toUpperCase()}</text></g>`;
  }
  if (g) out += `<circle cx="${n(g.a[0])}" cy="${n(g.a[1])}" r="3"/>`;
  if (out !== gizmoKey) gizmo.innerHTML = gizmoKey = out;
}
function pieceHover(e) {
  if (held || e.pointerType === 'touch') return;
  const k = arrowAt(e)?.k || null;
  if (k !== axisHot) { axisHot = k; drawArrows(); }
}
/* Where a drag puts the piece: the point on the given axes that lands under the pointer. Found by a few straight-line
   steps, since the camera's perspective bends the way there only slightly. */
function dragTo(to, o, axes, x, y) {
  let p = o;
  for (let i = 0; i < 6; i++) {
    const s = to(p), ex = x - s[0], ey = y - s[1], J = axes.map(d => { const q = to(along(p, d, 1)); return [q[0] - s[0], q[1] - s[1]]; });
    let k;
    if (axes.length === 1) k = [(ex * J[0][0] + ey * J[0][1]) / Math.max(J[0][0] ** 2 + J[0][1] ** 2, 1e-6)];
    else { const D = J[0][0] * J[1][1] - J[0][1] * J[1][0]; k = Math.abs(D) < 1e-6 ? [0, 0] : [(ex * J[1][1] - ey * J[1][0]) / D, (J[0][0] * ey - J[0][1] * ex) / D]; }
    axes.forEach((d, j) => { p = along(p, d, clamp(k[j], -1500, 1500)); });
    if (Math.hypot(ex, ey) < .05) break;
  }
  return p;
}
function pieceDown(e) {
  if (three.hand === 'turn' || three.leaving || orbit.ptrs.size || spaceDown || (e.pointerType === 'mouse' && e.button !== 0)) return false;
  const arrow = arrowAt(e), L = arrow ? arrow.L : pickPiece(e.clientX, e.clientY);
  if (!L) return false;
  e.preventDefault();
  if (stage.setPointerCapture) try { stage.setPointerCapture(e.pointerId); } catch (_) {}
  three.anim = null; three.vrx = three.vry = 0;
  const cam = camera3D(canvas.width, canvas.height), P = L.place || newPlace(L), to = projector(), o = midOf(L, P), s = to(o);
  // the plane it slides in: the drawing's own, or, seen nearly edge on, the upright one that faces you most
  const dir = Object.fromEntries(Object.entries(AXES).map(([k, d]) => { const q = to(along(o, d, 1)); return [k, [q[0] - s[0], q[1] - s[1]]]; }));
  const face = ([a, b]) => Math.abs(dir[a][0] * dir[b][1] - dir[a][1] * dir[b][0]), k2 = (cam.ppd * innerWidth / canvas.width) ** 2;
  const plane = arrow ? [arrow.k] : face('xy') > .2 * k2 ? ['x', 'y'] : ['xz', 'yz'].sort((a, b) => face(b) - face(a))[0].split('');
  held = { id: e.pointerId, L, P, to, o, s, axis: arrow ? arrow.k : null, axes: plane.map(k => AXES[k]), rot: cam.rot, x: e.clientX, y: e.clientY, moved: false };
  if (doc.active !== L.id) { doc.active = L.id; adoptBrush(); renderPanel(); }
  board.classList.add('grabbing');
  request();
  return true;
}
function pieceMove(e) {
  if (!held || held.id !== e.pointerId) return false;
  const dx = e.clientX - held.x, dy = e.clientY - held.y, { P } = held;
  if (!held.moved) { if (Math.hypot(dx, dy) < 3) return true; held.moved = true; beginEdit(); }
  if (three.hand === 'move') { const p = dragTo(held.to, held.o, held.axes, held.s[0] + dx, held.s[1] + dy); setPlace(held.L, { ...P, x: p[0] - P.c[0], y: p[1] - P.c[1], z: p[2] }); }
  else setPlace(held.L, { ...P, q: qNorm(qMul(qTurn(m3T(held.rot, [-dy * .008, dx * .008, 0])), P.q)) });
  three.touched = performance.now();
  refreshControls(); request();
  return true;
}
function pieceUp(e) {
  if (!held || held.id !== e.pointerId) return false;
  const moved = held.moved;
  held = null; board.classList.remove('grabbing');
  if (moved) { endEdit(); renderCtx(false); }
  request();
  return true;
}
// back where it was drawn, gliding there
function layFlat(L) {
  const P = L.place;
  if (!P) return;
  beginEdit();
  const t0 = performance.now(), end = () => { setPlace(L, { c: P.c, z: 0, q: [0, 0, 0, 1] }); endEdit(); renderCtx(false); request(); };
  if (reduceMotion) return end();
  const q0 = P.q[3] < 0 ? P.q.map(v => -v) : P.q;
  const step = () => { const t = (performance.now() - t0) / 420; if (t >= 1 || !doc.layers.includes(L)) return end();
    const k = Math.pow(2, -10 * t); L.place = { c: P.c, x: (P.x || 0) * k, y: (P.y || 0) * k, z: P.z * k, q: qNorm([q0[0] * k, q0[1] * k, q0[2] * k, 1 + (q0[3] - 1) * k]) }; request(); requestAnimationFrame(step); };
  step();
}

/* Which layer is under a point of the window: every piece drawn once more into a few pixels round it, each in its own colour. */
let pickT = null;
function pickPiece(cx, cy) {
  if (!pickT) {
    pickT = makeTarget(5, 5, FMT8); pickT.d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, pickT.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 5, 5);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pickT.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, pickT.d);
  }
  const V = scene3D(canvas.width, canvas.height);
  if (!V.views.length) return null;
  // the five CSS px round the point, stretched over the target
  const sx = innerWidth / 5, sy = innerHeight / 5, nx = cx / innerWidth * 2 - 1, ny = 1 - cy / innerHeight * 2;
  const zoom = M4.mul(M4.sc(sx, sy, 1), M4.tr(-nx, -ny, 0)), base = doc.layers.filter(L => L.visible && L.strokes.length);
  gl.bindFramebuffer(gl.FRAMEBUFFER, pickT.fb); gl.viewport(0, 0, 5, 5);
  gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(true, true, true, true);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawDepth(V, M4.mul(zoom, V.cam.mvp), v => { const i = base.findIndex(L => v.id === L.id || v.id.startsWith(L.id + '/')) + 1; return [(i % 256) / 255, Math.floor(i / 256) / 255, 0, 1]; });
  const px = new Uint8Array(100);
  gl.readPixels(0, 0, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  for (const i of [12, 7, 11, 13, 17, 2, 10, 14, 22, 6, 8, 16, 18]) { const n = px[i * 4] + px[i * 4 + 1] * 256; if (n) return base[n - 1]; }      // the middle first, then round it
  return null;
}
