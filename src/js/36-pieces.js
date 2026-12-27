/* ════════════════════════════════════════════════════════════════════
   pieces: layers moved and tilted in depth, in 3D
   ════════════════════════════════════════════════════════════════════ */
/* A layer that has been moved carries L.place: { c: [x, y] the point it turns about (its own middle when it was
   first taken hold of), z: how far it stands forward of the drawing (doc px, back is negative), q: its turn, a
   quaternion in doc axes (x right, y down, z to the viewer) }. It stands on its own from then on: it no longer
   rests on the layers below, and they no longer carry it. In 2D the drawing stays flat; 3D, its PNG and the models
   show the pieces where they are. */
const PLACE_MAX = 900;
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
const newPlace = L => { const b = layerBox(L); return { c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], z: 0, q: [0, 0, 0, 1] }; };
// where a piece's own points go in the drawing's space, and back
function placeOf(P) {
  if (P._m) return P._m;
  const A = qMat(P.q), [cx, cy] = P.c, t = m3V(A, [cx, cy, 0]);
  const M = new Float32Array([A[0], A[1], A[2], 0, A[3], A[4], A[5], 0, A[6], A[7], A[8], 0, cx - t[0], cy - t[1], P.z - t[2], 1]);
  const m = { A, M, to: p => { const v = m3V(A, [p[0] - cx, p[1] - cy, p[2]]); return [v[0] + cx, v[1] + cy, v[2] + P.z]; }, from: p => { const v = m3T(A, [p[0] - cx, p[1] - cy, p[2] - P.z]); return [v[0] + cx, v[1] + cy, v[2]]; } };
  Object.defineProperty(P, '_m', { value: m });      // hidden from saving and copying; a changed place is always a new object
  return m;
}
const setPlace = (L, p) => { const q = p.q; L.place = Math.abs(p.z) < .5 && Math.abs(q[3]) > .99999 ? undefined : { c: p.c, z: clamp(p.z, -PLACE_MAX, PLACE_MAX), q }; if (!L.place) delete L.place; };
const anyPlaced = () => doc.layers.some(L => L.visible && L.strokes.length && L.place);

/* Taking hold of a piece: three.hand is what a drag does ('turn' the view, 'move' a piece nearer or further, 'tilt'
   it). A drag that starts off any piece still turns the view. */
const HANDS = [['turn', 'Turn', 'Drag to turn the whole drawing'], ['move', 'Move', 'Drag a layer forward or back'], ['tilt', 'Tilt', 'Drag a layer to tilt it']];
let held = null;
function pieceDown(e) {
  if (three.hand === 'turn' || three.leaving || orbit.ptrs.size || spaceDown || (e.pointerType === 'mouse' && e.button !== 0)) return false;
  const L = pickPiece(e.clientX, e.clientY);
  if (!L) return false;
  e.preventDefault();
  if (stage.setPointerCapture) try { stage.setPointerCapture(e.pointerId); } catch (_) {}
  three.anim = null; three.vrx = three.vry = 0;
  const cam = camera3D(canvas.width, canvas.height), P = L.place || newPlace(L);
  // the way the drawing's depth runs across the screen, in px per doc px. Seen face on it runs into the screen, so
  // there dragging down brings the piece towards you
  const at = z => { const p = [P.c[0], P.c[1], P.z + z], m = cam.mvp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * .5 + .5) * innerWidth, (.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * .5) * innerHeight]; };
  const a = at(-20), b = at(20), k = cam.ppd * innerWidth / canvas.width;
  let d = [(b[0] - a[0]) / 40, (b[1] - a[1]) / 40];
  if (Math.hypot(...d) < .22 * k) d = [0, k];
  held = { id: e.pointerId, L, P, d, rot: cam.rot, x: e.clientX, y: e.clientY, moved: false };
  if (doc.active !== L.id) { doc.active = L.id; adoptBrush(); renderPanel(); }
  board.classList.add('grabbing');
  return true;
}
function pieceMove(e) {
  if (!held || held.id !== e.pointerId) return false;
  const dx = e.clientX - held.x, dy = e.clientY - held.y, { P, d } = held;
  if (!held.moved) { if (Math.hypot(dx, dy) < 3) return true; held.moved = true; beginEdit(); }
  if (three.hand === 'move') setPlace(held.L, { ...P, z: P.z + (dx * d[0] + dy * d[1]) / Math.max(d[0] * d[0] + d[1] * d[1], 1e-6) });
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
// back in the drawing's plane, gliding there
function layFlat(L) {
  const P = L.place;
  if (!P) return;
  beginEdit();
  const t0 = performance.now(), end = () => { setPlace(L, { ...P, z: 0, q: [0, 0, 0, 1] }); endEdit(); renderCtx(false); request(); };
  if (reduceMotion) return end();
  const q0 = P.q[3] < 0 ? P.q.map(v => -v) : P.q;
  const step = () => { const t = (performance.now() - t0) / 420; if (t >= 1 || !doc.layers.includes(L)) return end();
    const k = Math.pow(2, -10 * t); L.place = { c: P.c, z: P.z * k, q: qNorm([q0[0] * k, q0[1] * k, q0[2] * k, 1 + (q0[3] - 1) * k]) }; request(); requestAnimationFrame(step); };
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
