/* ════════════════════════════════════════════════════════════════════
   strokes → stamps
   ════════════════════════════════════════════════════════════════════ */
class FBuf {
  constructor(cap = 1 << 15) { this.a = new Float32Array(cap); this.n = 0; }
  reset() { this.n = 0; this.off = null; }
  p(x, y, s, w, r) {
    if (this.n + 5 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    const a = this.a, n = this.n; a[n] = x; a[n + 1] = y; a[n + 2] = s; a[n + 3] = w; a[n + 4] = r; this.n = n + 5;
  }
}
const BUF = new FBuf(), EBUF = new FBuf();
const SQ2PI = Math.sqrt(2 * Math.PI);
const JOIN_K = 1.6;      // half the width, in stamp sigmas, of a joining end's weight ramp (strokes without jw0/jw1)
// the weight a joining end still has to add, s px along from that end (st.jw0 / jw1, sampled every JOIN_STEP: 27-piles)
const joinW = (w, s) => { const f = Math.max(0, s / JOIN_STEP), i = Math.floor(f); return i >= w.length - 1 ? 1 : lerp(w[i], w[i + 1], f - i); };
// the stroke's own stamps blur its weight along it by sg; sharpen by that blur first (2w - blurred w), so what
// lands is the weight measured, not a softened copy that overshoots at the toe of an edge and dips past it
const joinWs = (w, s, sg) => { const h = 1.2247 * sg, c = joinW(w, s); return clamp(2 * c - (c * 4 + joinW(w, s - h) + joinW(w, s + h)) / 6, 0, 1); };
const hash1 = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function noise1(seed, x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash1(i + seed * 17.3), hash1(i + 1 + seed * 17.3), u) * 2 - 1; }

function emitter(out, sym, W, H) {
  const cx = W / 2, cy = H / 2;
  if (sym === 'x') return (x, y, s, w, r) => { out.p(x, y, s, w, r); out.p(2 * cx - x, y, s, w, r); };
  if (sym === 'y') return (x, y, s, w, r) => { out.p(x, y, s, w, r); out.p(x, 2 * cy - y, s, w, r); };
  if (sym === 'xy') return (x, y, s, w, r) => { out.p(x, y, s, w, r); out.p(2 * cx - x, y, s, w, r); out.p(x, 2 * cy - y, s, w, r); out.p(2 * cx - x, 2 * cy - y, s, w, r); };
  if (sym === 'r6') {
    const cs = [], sn = [];
    for (let i = 0; i < 6; i++) { cs.push(Math.cos(i * Math.PI / 3)); sn.push(Math.sin(i * Math.PI / 3)); }
    return (x, y, s, w, r) => { const dx = x - cx, dy = y - cy; for (let i = 0; i < 6; i++) out.p(cx + dx * cs[i] - dy * sn[i], cy + dx * sn[i] + dy * cs[i], s, w, r); };
  }
  return (x, y, s, w, r) => out.p(x, y, s, w, r);
}

/* Raw samples are x, y, pressure, t(ms), altitude(0..1). Every slider is applied here, at build time,
   which is why the whole drawing can be retuned after the fact.
   Mask strokes (eraser, Flatten, Roll) carry their own size; Flatten and Roll press deeper where held still.
   A mouse has no pressure, so its strokes (st.m) let speed stand in for it, land a touch thinner the way a pen
   does, and only start to pool after a real pause: a mouse hesitates at every corner, and pooling at each of
   those read as blobs nobody asked for. Strokes from before v2 have no st.m and build exactly as they did. */
const BEADBUF = new FBuf(1 << 12);
const strokeOf = id => { for (const L of doc.layers) for (const s of L.strokes) if (s.id === id) return s; return null; };
// a stroke's end beads as they're built now: [x, y, sigma, weight, r] for its start (0) and end (1)
function beadsOf(st, P, W, H, minSig) { const b = []; BEADBUF.reset(); strokeStamps(st, P, BEADBUF, W, H, minSig, b); return b; }
function strokeStamps(st, P, out, W, H, minSig, beads) {
  const pts = st.pts, n = pts.length / 5;
  if (!n) return;
  if (st.fill) { shapeStamps(st, P, out); return; }                   // a filled shape (28-shapes)
  if (st.lt) { letterStamps(st, P, out, W, H, minSig); return; }      // a typed letter (57-letters)
  if (st.shape === 'piece') { pieceStamps(st, P, out, minSig); return; }      // clay added to a letter (58-letter-pieces)
  const erase = isMask(st), mouse = !!st.m && !erase;
  const A = erase ? ERASE_A : mergeA(P.merge);
  const base = (erase ? st.size : P.size) * .5;
  const prI = erase ? .5 : P.pressure, spI = erase ? 0 : mouse ? Math.max(P.speed, P.pressure * .5) : P.speed, tiI = erase ? 0 : P.tilt;
  const smoothK = st.shape ? 0 : erase ? .15 : P.smooth, poolK = st.mod ? 1 : erase ? 0 : P.pool, vary = erase ? 0 : P.vary;
  const onset = mouse ? 170 : 90, ramp = mouse ? 900 : 650;    // ms still before pooling starts, and how fast it grows
  const pipe = erase ? 0 : P.pipe || 0;          // clay: a held pen keeps piping material out (see dome() in shaders.js)
  const end = erase ? 'none' : P.end;
  const j0 = erase ? 0 : st.j0 || 0, j1 = erase ? 0 : st.j1 || 0;    // ends that join clay already there (27-piles)
  const vref = 1.1 * W / 1600;
  const emit = emitter(out, st.sym, W, H);
  const sigK = 1 / Math.sqrt(2 * Math.log(A));
  const dot = (x, y, r, wf) => { const sg = Math.max(r * sigK, minSig); emit(x, y, sg, A * wf, r); };

  // 1. per-sample radius from pressure, speed and tilt; lazy-point smoothing of the path; pooling when still
  const a = 1 - smoothK * .86;
  const X = [], Y = [], Rr = [], pools = [];
  let sx = pts[0], sy = pts[1], vs = 0, rs = -1;
  // an end that starts on clay (joining, or levelling) starts at full width: no mouse taper, and the speed
  // starts at the stroke's early pace, not at rest, so it doesn't swell there either
  const onStart = !erase && (j0 || st.jg0 || st.lo0);
  if (onStart) { let i = 1; while (i < n - 1 && pts[i * 5 + 3] - pts[3] < 80) i++; if (i < n) vs = Math.hypot(pts[i * 5] - pts[0], pts[i * 5 + 1] - pts[1]) / Math.max(1, pts[i * 5 + 3] - pts[3]); }
  let ax = pts[0], ay = pts[1], at = pts[3], poolR = 0, poolW = 1, poolX = 0, poolY = 0;
  const still = Math.max(2, base * (pipe ? .4 : .15));   // piping: the hand's drift keeps feeding one pool, not a row of them
  for (let i = 0; i < n; i++) {
    const o = i * 5, x = pts[o], y = pts[o + 1], p = pts[o + 2], t = pts[o + 3], al = pts[o + 4];
    if (i) {
      const dt = Math.max(1, t - pts[o - 2]);
      const v = Math.hypot(x - pts[o - 5], y - pts[o - 4]) / dt;
      vs += (v - vs) * Math.min(1, dt / 40);
      sx += (x - sx) * a; sy += (y - sy) * a;
    }
    const pf = st.hasP ? lerp(1, .15 + 1.6 * Math.pow(clamp(p, 0, 1), .85), prI) : 1;
    const sf = lerp(1, .5 + 1.3 * Math.exp(-vs / (1.6 * vref)), spI);     // ~1 at a relaxed pace, swells when slow
    const tf = st.hasT ? lerp(1, 1 + 1.5 * Math.pow(1 - clamp(al, 0, 1), 1.5), tiI) : 1;
    const r = base * pf * sf * tf * (mouse && !onStart ? lerp(.72, 1, sstep(0, 90, t)) : 1);
    rs = rs < 0 ? r : rs + (r - rs) * .35;
    if (Math.hypot(x - ax, y - ay) > Math.max(2, base * .15)) {
      if (poolR) { pools.push(poolX, poolY, poolR, poolW); poolR = 0; }
      ax = x; ay = y; at = t;
    } else if (poolK > 0 && t - at > onset) {
      const g = 1 - Math.exp(-(t - at - onset) / ramp), held = (t - at - onset) / 1000;
      // piped material swells the bead wider and taller while the pen is held, then rounds out and stops: about
      // 2.4× the line's width by 3 s, its whole size by 5 s. It used to keep spreading for 8 s into a broad pancake.
      const fill = 1 - Math.exp(-held / 1.4);
      poolR = rs * (1 + poolK * .9 * g + pipe * poolK * .65 * fill); poolX = ax; poolY = ay;
      poolW = 1 + pipe * poolK * (2.2 * g + 1.9 * fill);
    }
    X.push(sx); Y.push(sy); Rr.push(rs);
  }
  if (poolR) pools.push(poolX, poolY, poolR, poolW);
  if (n > 1 && a < 1) {
    const lx = pts[(n - 1) * 5], ly = pts[(n - 1) * 5 + 1];
    for (let k = 0; k < 40 && Math.hypot(lx - sx, ly - sy) > .3; k++) { sx += (lx - sx) * a; sy += (ly - sy) * a; X.push(sx); Y.push(sy); Rr.push(rs); }
  }

  // 2. dense Catmull-Rom polyline
  const m = X.length;
  const DX = [X[0]], DY = [Y[0]], DR = [Rr[0]];
  for (let i = 0; i < m - 1; i++) {
    const x1 = X[i], y1 = Y[i], x2 = X[i + 1], y2 = Y[i + 1];
    const ch = Math.hypot(x2 - x1, y2 - y1);
    if (ch < 1e-3) continue;
    const i0 = Math.max(0, i - 1), i3 = Math.min(m - 1, i + 2);
    const x0 = X[i0], y0 = Y[i0], x3 = X[i3], y3 = Y[i3];
    const steps = Math.max(1, Math.ceil(ch / 1.5));
    for (let j = 1; j <= steps; j++) {
      const t = j / steps, t2 = t * t, t3 = t2 * t;
      DX.push(.5 * (2 * x1 + (-x0 + x2) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (-x0 + 3 * x1 - 3 * x2 + x3) * t3));
      DY.push(.5 * (2 * y1 + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3));
      DR.push(lerp(Rr[i], Rr[i + 1], t));
    }
  }
  const k = DX.length;
  const S = new Float32Array(k);
  let L = 0;
  for (let i = 1; i < k; i++) { L += Math.hypot(DX[i] - DX[i - 1], DY[i] - DY[i - 1]); S[i] = L; }
  // a stroke laid whole onto a cut (st.lv = 2, 27-piles) is eased sideways onto the old line's axis at that end
  // (st.jo0 / jo1) over five radii, so a hand a few px off carries on from the line instead of stepping beside it
  const whole = st.lv === 2 && !erase;
  if (whole && (st.jo0 || st.jo1)) {
    for (let i = 0; i < k; i++) {
      const f0 = j0 && st.jo0 ? 1 - sstep(0, base * 5, S[i]) : 0, f1 = j1 && st.jo1 ? 1 - sstep(0, base * 5, L - S[i]) : 0;
      if (f0) { DX[i] += st.jo0[0] * f0; DY[i] += st.jo0[1] * f0; }
      if (f1) { DX[i] += st.jo1[0] * f1; DY[i] += st.jo1[1] * f1; }
    }
    L = 0;
    for (let i = 1; i < k; i++) { L += Math.hypot(DX[i] - DX[i - 1], DY[i] - DY[i - 1]); S[i] = L; }
  }

  // 3. walk the line, spacing stamps by their own sigma; weight so a straight run sums to exactly A
  if (L < .75) {
    let r = DR[0] * 1.15;
    if (pools.length) r = Math.max(r, pools[2] * 1.05);
    dot(DX[0], DY[0], r, 1);
    return;
  }
  const seed = st.seed || 0;
  const ns1 = 1 / (base * 3 + 10), ns2 = 1 / (base * 1.1 + 4);
  const closed = st.shape === 'circle';
  const wl = end === 'wedge' ? Math.min(P.taper * base * 3.2, L * .5) : 0;
  // a joining end whose clay lies behind it (st.je0 / je1, 27-piles) reaches back over that stretch first, straight
  // on from its first direction, laying only what the clay there is missing
  // (st.lv = 2: laid whole, met per pixel in FS_LEVEL; the reach back is only there to bury its rounded start)
  const e0 = j0 && (whole || st.jw0) ? st.je0 || 0 : 0, e1 = j1 && (whole || st.jw1) ? st.je1 || 0 : 0;
  for (const [e, w, i, sgn] of [[e0, st.jw0, 0, 1], [e1, st.jw1, k - 1, -1]]) {
    if (!e || whole) continue;
    let q = i;
    while (q + sgn >= 0 && q + sgn < k && Math.hypot(DX[q] - DX[i], DY[q] - DY[i]) < base * .5) q += sgn;
    const l = Math.hypot(DX[q] - DX[i], DY[q] - DY[i]) || 1, ux = (DX[q] - DX[i]) / l, uy = (DY[q] - DY[i]) / l;
    const r = whole && st[i ? 'jr1' : 'jr0'] || DR[i], sg = Math.max(r * sigK, minSig), sp = Math.max(.3, .7 * sg);
    for (let s = sp; s <= e; s += sp) {
      const wj = whole ? 1 : joinWs(w, e - s, sg);
      if (wj > 0) emit(DX[i] - ux * s, DY[i] - uy * s, sg, A * sp / (SQ2PI * sg) * wj, r);
    }
  }
  let next = 0, seg = 1, lx = DX[0], ly = DY[0];
  while (next <= L) {
    while (seg < k - 1 && S[seg] < next) seg++;
    const s0 = S[seg - 1], s1 = S[seg], t = s1 > s0 ? clamp((next - s0) / (s1 - s0), 0, 1) : 0;
    const x = lerp(DX[seg - 1], DX[seg], t), y = lerp(DY[seg - 1], DY[seg], t);
    let r = lerp(DR[seg - 1], DR[seg], t);
    if (vary) r *= 1 + vary * (.5 * noise1(seed, next * ns1) + .22 * noise1(seed + 7.3, next * ns2));
    if (wl) r *= .04 + .96 * Math.min(sstep(0, 1, next / (wl * .7)), sstep(0, 1, (L - next) / wl));
    // a stroke laid whole onto a cut starts at that line's width and eases into its own over a few radii
    if (whole && st.jr0) r = lerp(st.jr0, r, sstep(0, base * 5, next));
    if (whole && st.jr1) r = lerp(st.jr1, r, sstep(0, base * 5, L - next));
    r = Math.max(.05, r);
    const sg = Math.max(r * sigK, minSig);
    const sp = Math.max(.3, .7 * sg);
    if (closed && next > 0 && next + sp * .5 > L) break;     // a circle's last stamp would sit on its first
    // at a joining end the stroke's weight comes in as the clay under it gives out, so the two sum to one body
    let wj = 1;
    // (min, not product: where both ends' samples reach they measure the same clay, and it counts once)
    if (j0 && !whole) wj = Math.min(wj, st.jw0 ? joinWs(st.jw0, e0 + next, sg) : sstep(j0 - JOIN_K * sg, j0 + JOIN_K * sg, next));
    if (j1 && !whole) wj = Math.min(wj, st.jw1 ? joinWs(st.jw1, e1 + L - next, sg) : sstep(j1 - JOIN_K * sg, j1 + JOIN_K * sg, L - next));
    if (wj > 0) emit(x, y, sg, A * sp / (SQ2PI * sg) * wj, r);
    lx = x; ly = y; next += sp;
  }
  // a stroke laid whole (st.lv = 2) reaches back along the path traced on the old line (st.jp0 / jp1, 27-piles),
  // spaced on from the walk's own first or last stamp so the two run on without a gap
  if (whole) for (const [jp, i, jr] of [[j0 && st.jp0, 0, st.jr0], [j1 && st.jp1, k - 1, st.jr1]]) {
    if (!jp) continue;
    const r = jr || DR[i], sg = Math.max(r * sigK, minSig), sp = Math.max(.3, .7 * sg);
    let px = i ? lx : DX[0], py = i ? ly : DY[0], left = sp;
    const path = i ? [DX[i], DY[i], ...jp.slice(2)] : jp.slice(2);
    for (let q = 0; q < path.length; q += 2) {
      const qx = path[q], qy = path[q + 1], sl = Math.hypot(qx - px, qy - py);
      let a = 0;
      while (a + left <= sl) { a += left; left = sp; const f = a / sl; emit(lerp(px, qx, f), lerp(py, qy, f), sg, A * sp / (SQ2PI * sg), r); }
      left -= sl - a; px = qx; py = qy;
    }
  }
  // a joining end that runs on from another stroke's end takes that stroke's bead away (st.jb0 / jb1: its id and
  // which end), rebuilt from it as it stands so the two cancel exactly. An end that starts in the gap just past
  // that end (st.jg0 / jg1) also lays the missing stretch of tube between them, in place of its own bead.
  const olds = [null, null];
  if (!beads && !erase) [st.jb0, st.jb1].forEach((ref, e) => {
    const o = ref && strokeOf(ref[0]), q = o && beadsOf(o, P, W, H, minSig)[ref[1]];
    if (!q) return;
    emit(q[0], q[1], q[2], -q[3], q[4]); olds[e] = q;
    if (!st[e ? 'jg1' : 'jg0']) return;
    const ex = e ? DX[k - 1] : DX[0], ey = e ? DY[k - 1] : DY[0], er = e ? DR[k - 1] : DR[0];
    const D = Math.hypot(ex - q[5], ey - q[6]), r0 = q[4] / (ref[1] ? 1.06 : 1.04);
    const sp0 = Math.max(.3, .7 * Math.max(Math.min(r0, er) * sigK, minSig)), n = Math.max(0, Math.round(D / sp0) - 1), h = D / (n + 1);
    for (let i = 1; i <= n; i++) {                           // evenly between that tube's last stamp and this one's first
      const f = i / (n + 1), r = Math.max(.05, lerp(r0, er, f)), sg = Math.max(r * sigK, minSig);
      emit(lerp(q[5], ex, f), lerp(q[6], ey, f), sg, A * h / (SQ2PI * sg), r);
    }
  });
  if (end === 'drop' && !closed) {
    // a bead also notes the tube's stamp nearest it, which is where a stroke laid across the gap carries on from
    const bead = (i, x, y, r, wf) => { if (beads) beads[i] = [x, y, Math.max(r * sigK, minSig), A * wf, r, i ? lx : DX[0], i ? ly : DY[0]]; dot(x, y, r, wf); };
    if (!j0 && !(st.jg0 && olds[0]) && !st.lo0) bead(0, DX[0], DY[0], DR[0] * 1.04, .55);     // (lo0/lo1: a levelling
    if (!j1 && !(st.jg1 && olds[1]) && !st.lo1) bead(1, DX[k - 1], DY[k - 1], DR[k - 1] * 1.06, .6);   // stroke's end on clay)
  }
  for (let i = 0; i < pools.length; i += 4) dot(pools[i], pools[i + 1], pools[i + 2], pools[i + 3]);
}

