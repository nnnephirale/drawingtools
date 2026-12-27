/* ════════════════════════════════════════════════════════════════════
   3D view: the height field as a relief you can turn
   ════════════════════════════════════════════════════════════════════ */
// Object space is doc px (x right, y down) with z towards the viewer; the camera sees it through a y flip.
// At rx = ry = 0 the drawing lands exactly where it sits in 2D, so entering and leaving can glide. It turns about its own
// middle (px, py): the centre of what's drawn, halfway through its thickness (z = 0, where its two halves meet).
const three = { px: 800, py: 600, spinning: false, spinRes: 1, on: false, leaving: false, rx: 0, ry: 0, zoom: 1, panX: 0, panY: 0, vrx: 0, vry: 0, anim: null, t: 0, touched: 0 };
const POSE = { rx: -.62, ry: .38, zoom: .8, panX: 0, panY: 0 };
// the pose 3D opens on: the drawing in the middle, filling zoom .8 of the window, but never larger than 2D's Fit shows it
const pose0 = () => { const b = inkBox() || homeBox(), sw = stage.clientWidth || 1, sh = stage.clientHeight || 1, k = Math.max(1, cssW) / doc.w;
  return { ...POSE, zoom: Math.min(1, POSE.zoom * Math.min(sw / (b[2] - b[0]), sh / (b[3] - b[1])) / k) }; };
const zoomIn3D = z => clamp(z, Math.min(.25, pose0().zoom / 2), 8);
const POSE_KEYS = Object.keys(POSE);
const TILT = 1.45;          // tilt stops short of straight overhead; the turn (ry) goes all the way round
const SLAB = .025;          // the printed base's thickness, as a fraction of its longer side (export only)
const FOV = .5;
const M4 = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  tr(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); },
  sc(x, y, z) { return new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]); },
  rx(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
  ry(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
};
function camera3D(w, hgt) {
  const vw = innerWidth, vh = innerHeight, sr = stage.getBoundingClientRect();
  const dist = doc.h * vh / Math.max(1, cssH) / (2 * Math.tan(FOV / 2)) / three.zoom;
  const ext = Math.hypot(tile.w, tile.h) * .7 + 200;
  const near = Math.max(dist * .05, dist - ext), far = dist + ext;
  const ox = (sr.left + sr.width / 2 + three.panX - vw / 2) * 2 / vw, oy = -(sr.top + sr.height / 2 + three.panY - vh / 2) * 2 / vh;
  let m = M4.tr(-three.px, -three.py, 0);
  for (const n of [M4.sc(1, -1, 1), M4.ry(three.ry), M4.rx(three.rx), M4.tr(0, 0, -dist), M4.persp(FOV, w / hgt, near, far), M4.tr(ox, oy, 0)]) m = M4.mul(n, m);
  // (R = Rx·Ry)ᵀ takes a camera-space direction back into the drawing's frame
  const cx = Math.cos(three.rx), sx = Math.sin(three.rx), cy = Math.cos(three.ry), sy = Math.sin(three.ry);
  const rotT = ([x, y, z]) => { const y1 = cx * y + sx * z, z1 = -sx * y + cx * z; return [cy * x - sy * z1, y1, sy * x + cy * z1]; };
  const toObj = v => { const r = rotT([v[0], -v[1], v[2]]); return [r[0], -r[1], r[2]]; };
  const e = rotT([0, 0, dist]), R = M4.mul(M4.rx(three.rx), M4.ry(three.ry)), rot = new Float32Array(9);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) rot[c * 3 + r] = R[c * 4 + r] * ((r === 1) !== (c === 1) ? -1 : 1);
  // device px per doc px at the drawing's centre: how fine the mesh needs to be
  const ppd = hgt / (2 * Math.tan(FOV / 2) * dist);
  return { mvp: m, eye: [e[0] + three.px, -e[1] + three.py, e[2]], toObj, rot, ppd };
}

/* One grid shared by every layer, about 7 screen px per cell. Finer is wasted: a GPU shades pixels in 2×2
   blocks per triangle, so pixel-sized triangles cost several times the pixels they cover. Steps keep a
   zoom from rebuilding it every frame. */
let grid = null;
const GRID_STEPS = [96, 128, 192, 256, 384, 512];
function ensureGrid(ppd, thin) {
  // a thin rope (small letters) gets finer cells, down to 4 px, so its round side isn't cut from two or three
  const want = Math.max(tile.w, tile.h) * ppd / clamp(thin * ppd / 5, 4, 7), cells = GRID_STEPS.find(n => n >= want) || 512;
  const cell = Math.max(tile.w, tile.h) / cells, nx = Math.ceil(tile.w / cell), ny = Math.ceil(tile.h / cell);
  if (grid && grid.nx === nx && grid.ny === ny) return grid;
  if (grid) { gl.deleteVertexArray(grid.vao); gl.deleteBuffer(grid.vb); gl.deleteBuffer(grid.ib); }
  const uv = new Float32Array((nx + 1) * (ny + 1) * 2), idx = new Uint32Array(nx * ny * 6);
  for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { uv[k++] = i / nx; uv[k++] = 1 - j / ny; }
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return grid = { nx, ny, vao, vb, ib, n: idx.length };
}
/* A pile is drawn as patches of PATCH × PATCH cells laid over its own part of the board, on the board's cell
   lattice, so its vertices fall where the whole grid's would: full rows would make every small pile cost the
   whole width of the board. */
const PATCH = 16;
let patch = null;
function ensurePatch() {
  if (patch) return patch;
  const n = PATCH, uv = new Float32Array((n + 1) * (n + 1) * 2), idx = new Uint32Array(n * n * 6);
  for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++) { uv[k++] = i / n; uv[k++] = 1 - j / n; }
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return patch = { vao, n: idx.length };
}
// the patches over a pile's part (uv rect fr): [uUvOff x, y] each, on the grid's lattice, leaving out any
// that none of its stamps reach (the corners round a dab); kept on the pile until it or the grid changes
function pilePatches(fr, g, p) {
  const key = g.nx + 'x' + g.ny + ':' + fr.join(',') + ':' + [tile.x, tile.y, tile.w, tile.h];
  if (p.patches && p.patches.key === key) return p.patches.list;
  const i0 = Math.floor(fr[0] * g.nx) - 1, i1 = Math.ceil((fr[0] + fr[2]) * g.nx) + 1;
  const j0 = Math.floor((1 - fr[1] - fr[3]) * g.ny) - 1, j1 = Math.ceil((1 - fr[1]) * g.ny) + 1, out = [];
  const cw = tile.w / g.nx, ch = tile.h / g.ny, pts = p.pts;
  for (let j = j0; j < j1; j += PATCH) for (let i = i0; i < i1; i += PATCH) {
    const x0 = tile.x + (i - 1) * cw, x1 = tile.x + (i + PATCH + 1) * cw, y0 = tile.y + (j - 1) * ch, y1 = tile.y + (j + PATCH + 1) * ch;
    let hit = !pts.length;
    for (let m = 0; !hit && m < pts.length; m += 4) {
      const dx = Math.max(x0 - pts[m], 0, pts[m] - x1), dy = Math.max(y0 - pts[m + 1], 0, pts[m + 1] - y1), e = pts[m + 3] + 4;
      hit = dx * dx + dy * dy < e * e;
    }
    if (hit) out.push([i / g.nx, 1 - (j + PATCH) / g.ny]);
  }
  p.patches = { key, list: out };
  return out;
}
// the rows of the grid a layer's strokes can reach (rows are contiguous in the index buffer, so one draw
// covers them); cached until the layer's strokes or size change
const rowSpan = new WeakMap();
function layerRows(L, g) {
  const P = L.pile;      // a pile: only its own strokes
  const key = L.strokes.length + ':' + L.params.size + ':' + g.ny + ':' + tile.y + ',' + tile.h + ':' + (L.ops ? L.ops.length : 0) + (P ? ':' + P.keep.size : '');
  let c = rowSpan.get(L);
  if (c && c.key === key) return c;
  let y0 = Infinity, y1 = -Infinity, all = !!(L.ops && L.ops.length);   // moved content can sit anywhere
  for (let i = 0; i < L.strokes.length; i++) {
    const st = L.strokes[i];
    if (isMask(st) || (P && !P.keep.has(i))) continue;
    if (st.sym && st.sym !== 'off' && st.sym !== 'x') { all = true; break; }
    for (let i = 1; i < st.pts.length; i += 5) { const y = st.pts[i]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const pad = L.params.size * 2.5 + (L.params.edge ?? 40) + 20;   // swelling, pools, drops and the bevel
  const j0 = all ? 0 : clamp(Math.floor((y0 - pad - tile.y) / tile.h * g.ny), 0, g.ny), j1 = all ? g.ny : clamp(Math.ceil((y1 + pad - tile.y) / tile.h * g.ny), j0, g.ny);
  c = { key, count: (j1 - j0) * g.nx * 6, offset: j0 * g.nx * 6 * 4 };
  rowSpan.set(L, c);
  return c;
}
// multisampled colour + depth (the canvas itself has neither), resolved onto the canvas each frame
let MS = null, stackTs = [], stackAcc = null, stackKey = '';
function ensureMS(w, hgt) {
  if (MS && MS.w === w && MS.h === hgt) return MS;
  freeMS();
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  const fb = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, hgt);
  gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, hgt);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return MS = { fb, c, d, w, h: hgt, lo: makeTarget(w, hgt, FMT8) };
}
function freeMS() {
  if (MS) { gl.deleteFramebuffer(MS.fb); gl.deleteRenderbuffer(MS.c); gl.deleteRenderbuffer(MS.d); freeTarget(MS.lo); MS = null; }
  stackTs.forEach(freeTarget); stackTs = []; freeTarget(stackAcc); stackAcc = null; stackKey = '';
}
/* What each visible layer stands on: stacks[k] = the summed heights of layers 0..k-1. All built before the
   3D pass, because switching framebuffers in the middle of it makes a tiled GPU (every Apple device) write
   the whole multisampled colour and depth out and read them back each time. Needs a float field; on
   8-bit-only GPUs layers all start from the board. */
function buildStacks(layers) {
  if (FIELD.scale !== 1 || layers.length < 2) return null;
  // rebuilt only when a field, the depth or a layer's form changed: turning the view reuses them
  const key = [fieldGen, ui.depth, T.w, T.h, ...layers.map(L => `${L.id}:${L.params.vol}:${L.params.merge}:${L.params.edge}:${L.params.pipe}:${L.brush}`)].join('|');
  if (key === stackKey && stackTs.length >= layers.length) return stackTs;
  stackKey = key;
  // one running sum of the heights so far (stackAcc); each layer or pile gets a copy of it, a pile only of its
  // part. The first stands on the board (no stack), and a layer's heights are summed only where something
  // above it will read them: under the piles above, when that's all there is.
  if (!stackAcc || stackAcc.w !== T.w || stackAcc.h !== T.h) { freeTarget(stackAcc); stackAcc = makeTarget(T.w, T.h, FIELD); }
  clearTarget(stackAcc);
  const above = new Array(layers.length).fill(null);
  for (let k = layers.length - 2, u = null, whole = false; k >= 0; k--) {
    const fr = fieldOf(layers[k + 1]).tex._fr;
    if (!fr) whole = true;
    else u = u ? [Math.min(u[0], fr[0]), Math.min(u[1], fr[1]), Math.max(u[0] + u[2], fr[0] + fr[2]) - Math.min(u[0], fr[0]), Math.max(u[1] + u[3], fr[1] + fr[3]) - Math.min(u[1], fr[1])] : fr;
    above[k] = whole ? WHOLE : u;
  }
  for (let k = 0; k < layers.length; k++) {
    const L = layers[k], t = fieldOf(L);
    if (k) {
      let s = stackTs[k];
      if (!s || s.w !== t.w || s.h !== t.h) { freeTarget(s); s = stackTs[k] = makeTarget(t.w, t.h, FIELD); }
      s.tx = t.tx; s.ty = t.ty;
      gl.disable(gl.SCISSOR_TEST);
      if (t.rect) blitRect(stackAcc, s, true); else copyInto(stackAcc, s);
    }
    if (k === layers.length - 1) break;
    const fr = t.tex._fr, ab = above[k];
    if (ab !== WHOLE && !scissorTo(fr ? [Math.max(fr[0], ab[0]), Math.max(fr[1], ab[1]), Math.min(fr[0] + fr[2], ab[0] + ab[2]) - Math.max(fr[0], ab[0]), Math.min(fr[1] + fr[3], ab[1] + ab[3]) - Math.max(fr[1], ab[1])] : ab, 2, T.w, T.h)) continue;
    if (ab === WHOLE && fr && !scissorTo(fr, 2, T.w, T.h)) continue;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    fullscreen(PR.hgt, stackAcc, u => { hUniforms(u, L, t.tex); gl.uniform1f(u.uK, L.params.vol * ui.depth); gl.uniform1f(u.uEnc, 0); });
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  }
  return stackTs;
}

// scale < 1 renders fewer pixels and stretches them onto the canvas: used while the drawing is moving
function render3D(out, scale = 1) {
  const W = out ? out.w : canvas.width, Hh = out ? out.h : canvas.height;
  const w = Math.round(W * scale), hgt = Math.round(Hh * scale);
  const layers = doc.layers.filter(L => L.visible && L.strokes.length).flatMap(viewsOf);    // each pile stands on what's under it
  const ms = ensureMS(W, Hh), cam = camera3D(W, Hh), g = ensureGrid(cam.ppd, layers.length ? Math.min(...layers.map(L => L.params.size)) : 40), stacks = buildStacks(layers);
  gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fb); gl.viewport(0, 0, w, hgt);
  gl.colorMask(true, true, true, true); gl.depthMask(true);
  const pc = pageRgb();
  if (pc) gl.clearColor(pc[0], pc[1], pc[2], 1); else gl.clearColor(0, 0, 0, 0);
  gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
  /* Depth for every layer and side first, then colour: only the surface in front gets shaded, which matters
     because each stroke has two halves overlapping on screen. Depth comes from the solid
     part only, so soft edges blend over what's behind them without punching holes. */
  const u = PR.mesh.u, sides = [1, -1];   // there's no canvas under it: each stroke has a mirrored underside
  gl.useProgram(PR.mesh.p);
  gl.uniformMatrix3fv(u.uRot, false, cam.rot);
  gl.uniform3f(u.uCam, ...cam.eye);
  gl.uniformMatrix4fv(u.uMVP, false, cam.mvp);
  gl.uniform1f(u.uDepth, ui.depth);
  gl.uniform1f(u.uRound, 1); gl.uniform2f(u.uStep, 1 / g.nx, 1 / g.ny);
  // which layer each view belongs to: a layer's piles share its lift, plus a hair each so they never z-fight
  let li = -1; const lay = layers.map(L => (!L.pile || !L.pile.k ? ++li : li));
  const pt = ensurePatch(), parts = layers.map(L => { const fr = fieldOf(L).tex._fr; return fr ? pilePatches(fr, g, L.pile) : null; });
  for (const pass of [0, 1]) {
    gl.uniform1i(u.uPass, pass);
    if (pass) { gl.colorMask(true, true, true, true); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    else { gl.colorMask(false, false, false, false); gl.depthMask(true); gl.disable(gl.BLEND); }
    for (const [i, L] of layers.entries()) {
      layerUniforms(u, L, fieldOf(L).tex, T.w, T.h);      // the light stays put in the room while the drawing turns
      bindTex(1, stacks && i ? stacks[i].tex : null); gl.uniform1i(u.uStack, 1); gl.uniform1i(u.uHasStack, stacks && i ? 1 : 0);
      gl.uniform1f(u.uLift, .03 * (lay[i] + 1) + .004 * (L.pile ? L.pile.k : 0));
      if (parts[i]) {
        gl.bindVertexArray(pt.vao); gl.uniform2f(u.uUvScale, PATCH / g.nx, PATCH / g.ny);
        for (const side of sides) {
          gl.uniform1f(u.uSide, side);
          for (const o of parts[i]) { gl.uniform2f(u.uUvOff, o[0], o[1]); gl.drawElements(gl.TRIANGLES, pt.n, gl.UNSIGNED_INT, 0); }
        }
        continue;
      }
      const rows = layerRows(L, g);
      gl.bindVertexArray(g.vao); gl.uniform2f(u.uUvOff, 0, 0); gl.uniform2f(u.uUvScale, 1, 1);
      if (rows.count) for (const side of sides) { gl.uniform1f(u.uSide, side); gl.drawElements(gl.TRIANGLES, rows.count, gl.UNSIGNED_INT, rows.offset); }
    }
  }
  gl.disable(gl.BLEND); gl.colorMask(true, true, true, true); gl.depthMask(true);
  gl.disable(gl.DEPTH_TEST);
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.fb);
  if (scale === 1) {
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out ? out.fb : null);
    gl.blitFramebuffer(0, 0, w, hgt, 0, 0, w, hgt, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  } else {
    // a multisampled resolve can't scale, so resolve at the small size first, then stretch
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, ms.lo.fb);
    gl.blitFramebuffer(0, 0, w, hgt, 0, 0, w, hgt, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.lo.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out ? out.fb : null);
    gl.blitFramebuffer(0, 0, w, hgt, 0, 0, W, Hh, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

// glides (enter, leave, reset, zoom steps) and the drift after a flick; true while something still moves
const pose = () => Object.fromEntries(POSE_KEYS.map(k => [k, three[k]]));
function animate3D(to, done, dur = 850) {
  if (to.ry != null) { const d = three.ry - to.ry; three.ry = to.ry + d - 2 * Math.PI * Math.round(d / (2 * Math.PI)); }   // the short way round
  three.anim = { t0: performance.now(), dur, from: pose(), to: { ...pose(), ...to }, done };
  three.vrx = three.vry = 0;
  request();
}
/* Turntable: the drawing turns on its own upright axis, one turn every TURN_MS, at an even speed or (Ease) lingering
   while it faces you, front or back, and moving quickly past its sides. The speed comes from the angle itself, so after
   a drag it carries on from wherever it was left; the tilt stays wherever it was put. */
const TURN_MS = 8000, LINGER = .4;      // Ease: this × the even speed face on, 1 / this × it edge on, still one turn in TURN_MS
function turnBySpin(ry, d) {
  if (!ui.spinEase) return ry + d;
  const p = Math.atan2(Math.sin(ry), LINGER * Math.cos(ry)) + d, to = Math.atan2(LINGER * Math.sin(p), Math.cos(p));
  return ry + Math.atan2(Math.sin(to - ry), Math.cos(to - ry));
}
const spinOn = () => ui.spin && three.on && !three.leaving;
function step3D(now) {
  const gap = now - (three.t || now), dt = Math.min(64, gap); three.t = now;
  let moving = false, spinning = false;
  const a = three.anim;
  if (a) {
    const t = clamp((now - a.t0) / a.dur, 0, 1), e = t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
    for (const k of POSE_KEYS) three[k] = lerp(a.from[k], a.to[k], e);
    if (t >= 1) { three.anim = null; if (a.done) a.done(); } else moving = true;
  } else if (spinOn()) {
    three.vrx = three.vry = 0;
    if (!orbit.ptrs.size && doc.layers.some(L => L.visible && L.strokes.length)) {
      if (three.spinning) three.ry = turnBySpin(three.ry, 2 * Math.PI * Math.min(250, gap) / TURN_MS);      // real time, so a slow frame doesn't slow the turn
      // drawn sharp, unless this screen can't keep up: then a step down in resolution, not in smoothness
      if (three.spinning) {
        three.slow = lerp(three.slow || 17, gap, .1);
        if (three.slow > 26 && three.spinRes > .6) { three.spinRes = Math.max(.6, three.spinRes - .2); three.slow = 17; }
      }
      moving = spinning = true;
    }
  } else if (three.vrx || three.vry) {
    three.rx = clamp(three.rx + three.vrx * dt, -TILT, TILT); three.ry += three.vry * dt;
    const f = Math.exp(-dt / 260); three.vrx *= f; three.vry *= f;
    if (Math.hypot(three.vrx, three.vry) < 2e-5) three.vrx = three.vry = 0; else moving = true;
  }
  if (spinning && !three.spinning) { three.spinRes = 1; three.slow = 0; }
  three.spinning = spinning;
  if (three.on) zq('pct').textContent = Math.round(pctOf(three.zoom)) + '%';
  return moving;
}
function size3D() {
  const vw = innerWidth, vh = innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const k = Math.min(dpr, Math.sqrt((isTouchUI ? 4.5e6 : 6e6) / (vw * vh)));
  canvas.width = Math.round(vw * k); canvas.height = Math.round(vh * k);
  request();
}
/* In 3D the tile is just the drawing, with room for its bevels to close: finer fields and a finer mesh than a sheet
   that's mostly empty. The middle it turns about follows what's drawn (an undo or a slider can change it), moving the
   pan along so nothing jumps on screen. */
const tile3D = () => { const b = inkBox(L => (L.params.edge ?? 40) + 12); return b && rectOf(b); };
function keepTile3D() {
  const b = inkBox();
  if (!b || three.anim && three.leaving) return;
  const at = boxOf(tile), r = tile3D();
  if (!boxIn(boxOf(r), at, 4) || r.w * r.h < tile.w * tile.h * .6) setTile(rectOf(growBox(boxOf(r), 6)));
  const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, dx = x - three.px, dy = y - three.py;
  if (Math.hypot(dx, dy) < 1) return;
  const k = cssW / doc.w * three.zoom, cx = Math.cos(three.rx), sx = Math.sin(three.rx), cy = Math.cos(three.ry), sy = Math.sin(three.ry);
  three.px = x; three.py = y;
  three.panX += k * cy * dx; three.panY += k * (cx * dy + sx * -sy * dx);
}
// the 2D view as a 3D pose, about the drawing's middle
const flatPose = () => { const k = cssW / doc.w * view.z; return { rx: 0, ry: 0, zoom: view.z, panX: view.x + (three.px - doc.w / 2) * k, panY: view.y + (three.py - doc.h / 2) * k }; };
function enter3D() {
  if (three.on) return;
  if (closeup.on) { closeup.on = false; closeup.uv = WHOLE; canvas.removeAttribute('style'); }
  if (view.r) { view.r = 0; applyView(); }      // the 3D camera starts from the upright board
  const b = inkBox() || homeBox();
  three.px = (b[0] + b[2]) / 2; three.py = (b[1] + b[3]) / 2;
  Object.assign(three, { on: true, leaving: false, ...flatPose(), vrx: 0, vry: 0, spinning: false });
  board.classList.add('three'); board.classList.remove('nocursor', 'grab'); ring.classList.remove('on');
  zq('fit').setAttribute('aria-pressed', 'false');
  size3D();
  animate3D(pose0());
}
function exit3D() {
  if (!three.on || three.leaving) return;
  three.leaving = true;
  orbit.ptrs.clear();
  animate3D(flatPose(), () => {
    three.on = three.leaving = false;
    board.classList.remove('three', 'grabbing');
    freeMS();
    canvas.width = T.w; canvas.height = T.h;
    fit(); setTile(pickTile()); placeCanvas(); request();
  }, 650);
}
const zoom3D = f => { three.anim = null; three.zoom = zoomIn3D(three.zoom * f); request(); };

// turning: drag rotates, two fingers pinch and move, Space / right / middle drag moves
const orbit = { ptrs: new Map(), pan: false };
function orbitStart() {
  const ps = [...orbit.ptrs.values()];
  Object.assign(orbit, { n: ps.length, c0: centroid(ps), d0: spread(ps), z0: three.zoom, px0: three.panX, py0: three.panY,
    rx0: three.rx, ry0: three.ry, lt: performance.now(), lrx: three.rx, lry: three.ry, vrx: 0, vry: 0 });
}
function orbitDown(e) {
  e.preventDefault();
  if (three.leaving) return;
  if (stage.setPointerCapture) try { stage.setPointerCapture(e.pointerId); } catch (_) {}
  orbit.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
  if (e.pointerType === 'touch') tapDown(e, orbit.ptrs.size);
  orbit.pan = e.pointerType === 'mouse' && e.button !== 0 || spaceDown;
  three.anim = null; three.vrx = three.vry = 0;
  orbitStart();
  board.classList.add('grabbing');
}
function orbitMove(e) {
  const p = orbit.ptrs.get(e.pointerId);
  if (!p) return;
  three.touched = performance.now();
  p.x = e.clientX; p.y = e.clientY;
  if (e.pointerType === 'touch') tapMove(p);
  const ps = [...orbit.ptrs.values()], c = centroid(ps);
  if (ps.length !== orbit.n) { orbitStart(); return; }
  const dx = c[0] - orbit.c0[0], dy = c[1] - orbit.c0[1];
  if (ps.length >= 2) {
    three.zoom = zoomIn3D(orbit.z0 * spread(ps) / Math.max(orbit.d0, 1));
    three.panX = orbit.px0 + dx; three.panY = orbit.py0 + dy;
  } else if (orbit.pan) {
    three.panX = orbit.px0 + dx; three.panY = orbit.py0 + dy;
  } else {
    three.ry = orbit.ry0 + dx * .006; three.rx = clamp(orbit.rx0 + dy * .006, -TILT, TILT);
    const now = e.timeStamp, dt = now - orbit.lt;
    if (dt > 0) {
      orbit.vrx = lerp(orbit.vrx, (three.rx - orbit.lrx) / dt, .6); orbit.vry = lerp(orbit.vry, (three.ry - orbit.lry) / dt, .6);
      orbit.lt = now; orbit.lrx = three.rx; orbit.lry = three.ry;
    }
  }
  request();
}
function orbitUp(e) {
  if (!orbit.ptrs.delete(e.pointerId)) return;
  if (orbit.ptrs.size) { orbitStart(); return; }
  board.classList.remove('grabbing');
  if (ui.spin) request();
  if (e.pointerType === 'touch') tapEnd(e);
  // a flick keeps turning and settles; a drag that stopped before letting go stays put
  if (!ui.spin && orbit.n === 1 && !orbit.pan && e.timeStamp - orbit.lt < 70) {
    const v = Math.hypot(orbit.vrx, orbit.vry), k = v > .003 ? .003 / v : 1;   // a hard flick drifts, never spins
    three.vrx = orbit.vrx * k; three.vry = orbit.vry * k; three.t = performance.now(); request();
  }
}

