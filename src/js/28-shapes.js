/* ════════════════════════════════════════════════════════════════════
   shapes: an outline filled as a flat slab, for reliefs
   ════════════════════════════════════════════════════════════════════ */
/* The Relief drawing tool ('shape' in the code) draws round something and it fills in: level on top, a rounded edge, standing a set height off what's
   under it. A layer of shapes (params.slab) is lit, stacked, shown in 3D and exported like any other, because its field
   says the same things: how far in from the rim a point is, up to the edge's width (FS_SLAB in shaders.js). So Edge is the
   bevel (params.edge, and params.size with it, which the rest of the app goes by), and Height is edge × params.vol.
   A shape is a stroke with st.fill: its pts are the corners of its outline, the fifth number saying which loop of it they
   belong to. While it's being drawn it's the hand's own path, with st.raw (doc px per screen px) saying how much to smooth;
   bakeShape turns that into the outline, mirrored copies included. A hole is the same with st.erase, so it's a mask like
   the eraser's. Shapes in one layer are one body: where they meet the higher wins, and nothing adds up.
   Joined to a layer of strokes (no params.slab) a shape is a fill instead: it stands as high as they do, its edge is their
   radius (st.fr of the layer's own), and it runs in to the middle of them with no seam (levelLoops, fillInto). */
const SLAB_MERGE = .28;
const slabParams = (P, h, e) => ({ ...P, slab: 1, merge: SLAB_MERGE, pool: 0, size: e, edge: e, vol: h / e });
const toolOf = L => L.params.slab ? 'shape' : L.brush;
// how wide its edge is
const slabRad = (st, P) => P.slab ? P.edge ?? 8 : P.size * .5 * (st.fr || 1);
// the layer of strokes that Join fills in, when you're on one
const fillLayer = () => { const L = ui.shape.how === 'join' ? activeLayer() : null; return L && !L.params.slab && !L.text && !onlyStamps(L) && L.strokes.some(s => !isMask(s)) ? L : null; };
// how thick the strokes of a layer came out against its Size (pressure and speed thin them)
function thickOf(L) {
  const r = []; eachPlaced(L, (x, y, q, mask, st) => { if (!mask && !st.fill) r.push(q); });
  return r.length ? Math.round(clamp(r.sort((a, b) => a - b)[r.length >> 1] / (L.params.size * .5), .2, 3) * 100) / 100 : 1;
}
const shapeLayer = () => { const L = activeLayer(); return L && L.params.slab ? L : null; };
const backTool = () => shapeLayer() ? 'shape' : ui.brush;
const shapeForm = L => L ? { h: L.params.vol * L.params.edge, e: L.params.edge } : ui.shape;
function setShape(L, to, step) {
  const f = { ...shapeForm(L), ...to }, put = () => { const e = L.params.edge; Object.assign(L.params, slabParams(L.params, f.h, f.e)); if (e !== f.e) dirty.add(L.id); };
  ui.shape.h = f.h; ui.shape.e = f.e;
  if (L) step ? mutate(put) : put(); else save();
  request();
}

/* ── the outline ── */
const areaOf = p => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2; };
const turned = p => { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };
// where a→b crosses c→d, as how far along each, or null
function crossing(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-12) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / k, u = ((cx - ax) * ry - (cy - ay) * rx) / k;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [t, u] : null;
}
// evenly spaced points along a path (closed: back to its start too)
function spaced(p, step, closed) {
  const q = closed ? [...p, p[0], p[1]] : p, o = [q[0], q[1]];
  let left = step;
  for (let i = 2; i < q.length; i += 2) {
    const x0 = q[i - 2], y0 = q[i - 1], l = Math.hypot(q[i] - x0, q[i + 1] - y0);
    let a = 0;
    while (a + left <= l) { a += left; left = step; o.push(lerp(x0, q[i], a / l), lerp(y0, q[i + 1], a / l)); }
    left -= l - a;
  }
  if (!closed) o.push(q[q.length - 2], q[q.length - 1]);
  return o;
}
const lengthOf = p => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
// a hand coming back round overshoots its start: where the two ends cross, the tails past it go
function trimTails(p) {
  const n = p.length / 2, far = Math.floor(n * .25);
  for (let i = 0; i < far; i++) for (let j = n - 2; j > n - 2 - far && j > i + 2; j--) {
    const c = crossing(p[i * 2], p[i * 2 + 1], p[i * 2 + 2], p[i * 2 + 3], p[j * 2], p[j * 2 + 1], p[j * 2 + 2], p[j * 2 + 3]);
    if (c) return [lerp(p[i * 2], p[i * 2 + 2], c[0]), lerp(p[i * 2 + 1], p[i * 2 + 3], c[0]), ...p.slice(i * 2 + 2, j * 2 + 2)];
  }
  return p;
}
function smoothed(p, times) {
  for (; times > 0; times--) { const n = p.length; p = p.map((v, i) => (p[(i + n - 2) % n] + 2 * v + p[(i + 2) % n]) / 4); }
  return p;
}
const flipped = (p, sym) => p.map((v, i) => sym === 'x' ? i % 2 ? v : doc.w - v : i % 2 ? doc.h - v : v);
// the path as drawn, as closed loops
function loopsOf(st) {
  if (st.raw == null) {
    const o = [];
    for (let i = 0; i < st.pts.length; i += 5) if (st.pts[i + 4] < FILL_IN) (o[st.pts[i + 4]] || (o[st.pts[i + 4]] = [])).push(st.pts[i], st.pts[i + 1]);
    return o.filter(p => p && p.length >= 6);
  }
  let p = [], sym = st.sym || 'off';
  for (let i = 0; i < st.pts.length; i += 5) { const x = st.pts[i], y = st.pts[i + 1], n = p.length; if (!n || Math.hypot(x - p[n - 2], y - p[n - 1]) > .05) p.push(x, y); }
  if (p.length < 6) return [];
  const step = st.raw ? Math.max(st.raw * 2.5, lengthOf(p) / 320) : 0;
  if (step) p = trimTails(spaced(p, step));
  // half of it drawn from the mirror to the mirror: the other half carries it on round, as one outline
  if (sym === 'x' || sym === 'y') {
    const k = sym === 'x' ? 0 : 1, c = (k ? doc.h : doc.w) / 2, near = 30 * docPerPx(), n = p.length;
    if (Math.abs(p[k] - c) < near && Math.abs(p[n - 2 + k] - c) < near) {
      let side = 0; for (let i = k; i < n; i += 2) side += p[i] - c;
      p = p.filter((v, i) => { const q = p[(i & ~1) + k] - c; return q * side > 0; });      // what strayed over the line
      if (p.length < 4) return [];
      const a = p.slice(0, 2), b = p.slice(-2); a[k] = b[k] = c;
      p = [...a, ...p, ...b, ...turned(flipped(p, sym))]; sym = 'off';
    }
  }
  if (step && p.length >= 6) p = smoothed(spaced(p, step, true), 4);
  if (p.length < 6) return [];
  const o = [p], cx = doc.w / 2, cy = doc.h / 2;
  if (sym === 'x' || sym === 'xy') o.push(flipped(p, 'x'));
  if (sym === 'y' || sym === 'xy') o.push(flipped(p, 'y'));
  if (sym === 'xy') o.push(flipped(flipped(p, 'x'), 'y'));
  if (sym === 'r6') for (let q = 1; q < 6; q++) { const c = Math.cos(q * Math.PI / 3), s = Math.sin(q * Math.PI / 3); o.push(p.flatMap((v, i) => i % 2 ? [] : [cx + (v - cx) * c - (p[i + 1] - cy) * s, cy + (v - cx) * s + (p[i + 1] - cy) * c])); }
  return o;
}
function windingAt(loops, x, y) {
  let w = 0;
  for (const p of loops) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const y0 = p[j + 1], y1 = p[i + 1];
    if ((y0 > y) !== (y1 > y) && x < p[j] + (y - y0) / (y1 - y0) * (p[i] - p[j])) w += y1 > y0 ? 1 : -1;
  }
  return w;
}
/* The loops and the pieces of them that are really its rim: where an outline crosses itself or its mirror image, the
   stretches inside the shape are left out, or each would cut a groove in the top. Kept for as long as the path is the same. */
const outlines = new WeakMap();
function outlineOf(st) {
  const o = plainOutline(st);
  if (st.raw != null ? o.near !== st.near : o.level === undefined) {
    let v = o.near = st.near || null;
    if (st.raw == null) { v = []; for (let i = 0; i < st.pts.length; i += 5) if (st.pts[i + 4] >= FILL_IN) (v[st.pts[i + 4] - FILL_IN] ||= []).push(st.pts.slice(i, i + 3)); }
    const L = o.level = v && v.length ? v : null; o.heights = o.dabs = null;
    if (L) {
      o.rim2 = new Float32Array(L.flatMap(q => q.flatMap((a, i) => { const b = q[(i + 1) % q.length]; return [a[0], a[1], b[0], b[1]]; })));
      o.fan2 = new Float32Array(L.flatMap(q => q.slice(1, -1).flatMap((a, i) => [q[0][0], q[0][1], a[0], a[1], q[i + 2][0], q[i + 2][1]])));
    }
  }
  return o;
}
function plainOutline(st) {
  const p = st.pts, key = [p.length, p[p.length - 5], p[p.length - 4], st.raw, st.raw == null ? '' : st.sym + doc.w + ',' + doc.h, p[Math.floor(p.length / 10) * 5]].join();
  let o = outlines.get(p);
  if (o && o.key === key) return o;
  const loops = loopsOf(st).map(q => areaOf(q) < 0 ? turned(q) : q), S = [];
  for (const q of loops) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[j] !== q[i] || q[j + 1] !== q[i + 1]) S.push([q[j], q[j + 1], q[i], q[i + 1], null]);
  let crossed = loops.length > 1;
  for (let a = 0; a < S.length; a++) {
    const A = S[a], x0 = Math.min(A[0], A[2]), x1 = Math.max(A[0], A[2]), y0 = Math.min(A[1], A[3]), y1 = Math.max(A[1], A[3]);
    for (let b = a + 1; b < S.length; b++) {
      const B = S[b];
      if ((B[0] < x0 && B[2] < x0) || (B[0] > x1 && B[2] > x1) || (B[1] < y0 && B[3] < y0) || (B[1] > y1 && B[3] > y1)) continue;
      const c = crossing(A[0], A[1], A[2], A[3], B[0], B[1], B[2], B[3]);
      if (c) { crossed = true; (A[4] || (A[4] = [])).push(c[0]); (B[4] || (B[4] = [])).push(c[1]); }
    }
  }
  const rim = [];
  for (const [ax, ay, bx, by, cuts] of S) {
    const at = [0, ...(cuts || []).sort((a, b) => a - b), 1], l = Math.hypot(bx - ax, by - ay), nx = (ay - by) / l * .02, ny = (bx - ax) / l * .02;
    for (let i = 1; i < at.length; i++) {
      const t = (at[i - 1] + at[i]) / 2, x = lerp(ax, bx, t), y = lerp(ay, by, t);
      if (crossed && !!windingAt(loops, x + nx, y + ny) === !!windingAt(loops, x - nx, y - ny)) continue;
      rim.push(lerp(ax, bx, at[i - 1]), lerp(ay, by, at[i - 1]), lerp(ax, bx, at[i]), lerp(ay, by, at[i]));
    }
  }
  const fan = [];
  for (const q of loops) for (let i = 2; i + 3 < q.length; i += 2) fan.push(q[0], q[1], q[i], q[i + 1], q[i + 2], q[i + 3]);
  o = { key, loops, rim: new Float32Array(rim), fan: new Float32Array(fan), dabs: null, edge: 0 };
  outlines.set(p, o);
  return o;
}
/* A shape's stamps are never drawn. They stand for it wherever the app asks what a stroke covers (undo's box, what's under
   a point, the selection, the 3D mesh): dabs over the inside, and round the rim out to where its edge ends. */
function shapeStamps(st, P, out) {
  const o = outlineOf(st), e = slabRad(st, P);
  if (!o.dabs || o.edge !== e) {
    const b = [Infinity, Infinity, -Infinity, -Infinity], R = o.rim, d = [];
    for (let i = 0; i < R.length; i += 2) { b[0] = Math.min(b[0], R[i]); b[1] = Math.min(b[1], R[i + 1]); b[2] = Math.max(b[2], R[i]); b[3] = Math.max(b[3], R[i + 1]); }
    if (R.length) {
      const g = clamp(Math.max(b[2] - b[0], b[3] - b[1]) / 22, 5, 60), s = (.25 * g + 2 * e + 2) / 3.2;
      for (let y = b[1] + g / 2; y < b[3]; y += g) for (let x = b[0] + g / 2; x < b[2]; x += g) if (windingAt(o.loops, x, y)) d.push(x, y, g * .25, 1, g * .72);
      let left = 0;
      for (let i = 0; i < R.length; i += 4) {
        const l = Math.hypot(R[i + 2] - R[i], R[i + 3] - R[i + 1]);
        for (; left < l; left += g / 2) d.push(lerp(R[i], R[i + 2], left / l), lerp(R[i + 1], R[i + 3], left / l), s, 1, 1.5);
        left -= l;
      }
    }
    if (o.level) for (const q of o.level) for (const [x, y, r] of q) d.push(x, y, (r * 1.6 + 2) / 3.2, 1, r);
    o.dabs = d; o.edge = e;
  }
  const d = o.dabs;
  for (let i = 0; i < d.length; i += 5) out.p(d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4]);
}

/* ── its field ── */
const rimVAO = gl.createVertexArray(), rimBuf = gl.createBuffer(), fanVAO = gl.createVertexArray(), fanBuf = gl.createBuffer();
gl.bindVertexArray(rimVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, rimBuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
gl.bindVertexArray(fanVAO);
gl.bindBuffer(gl.ARRAY_BUFFER, fanBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);
// what maskInto lays over a field: a stroke's stamps, or for a shape how far each texel is from its rim, and whether it's inside
function layMask(t, st, buf, P, minSig) {
  if (!st || !st.fill) { drawStamps(t, buf, minSig); return; }
  fieldGen++;
  const o = outlineOf(st), off = buf.off || [0, 0], r = t.rect || [tile.x, tile.y, tile.w, tile.h];
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h);
  gl.clearColor(1e4, 1e4, 1e4, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  if (!o.rim.length) return;
  gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.MIN, gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
  const level = o.level && !P.slab && !st.erase ? [[PR.edge, rimVAO, rimBuf, o.rim2, 64], [PR.fan, fanVAO, fanBuf, o.fan2, 64]] : [];      // (its level part goes in green: FS_FILL)
  for (const [pr, vao, buf, data, w] of [[PR.edge, rimVAO, rimBuf, o.rim, 1], [PR.fan, fanVAO, fanBuf, o.fan, 1], ...level]) {
    if (level.length) gl.colorMask(w === 1, w > 1, false, true);
    gl.useProgram(pr.p); gl.uniform4f(pr.u.uRect, ...r); gl.uniform2f(pr.u.uOff, ...off);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    if (pr === PR.edge) { gl.uniform1f(pr.u.uReach, slabRad(st, P) * (P.slab ? 1.25 : 2.2) + 2 * r[2] / t.w); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, data.length / 4); }
    else { gl.uniform1f(pr.u.uW, w); gl.drawArrays(gl.TRIANGLES, 0, data.length / 2); }
  }
  gl.colorMask(true, true, true, true);
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(null);
}
function slabInto(src, e, dst, st, P) {
  fieldGen++;
  gl.disable(gl.BLEND);
  fullscreen(PR.slab, dst, u => {
    bindTex(0, src.tex); bindTex(1, e.tex); gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uE, 1);
    gl.uniform1f(u.uInv, 1 / FIELD.scale); gl.uniform1f(u.uA, mergeA(P.merge)); gl.uniform1f(u.uRad, slabRad(st, P)); gl.uniform1i(u.uCut, st.erase ? 1 : 0);
  });
}
// a shape joined to strokes, into dst (FS_FILL)
let hTex = null;
function fillInto(src, eTarget, dst, st, P, off) {
  fieldGen++;
  gl.disable(gl.BLEND);
  const o = outlineOf(st), H = o.level && heightsOf(o), k = P.size / (st.bs || P.size), r = src.rect || [tile.x, tile.y, tile.w, tile.h];
  if (!hTex) { hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hTex); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, hTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, H ? HN : 1, H ? HN : 1, 0, gl.RED, gl.FLOAT, H ? H.a.map(v => v * k) : new Float32Array(1));
  fullscreen(PR.fill, dst, u => {
    bindTex(0, src.tex); bindTex(1, eTarget.tex); bindTex(2, hTex); gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uE, 1); gl.uniform1i(u.uH, 2);
    gl.uniform1f(u.uInv, 1 / FIELD.scale); gl.uniform1f(u.uA, mergeA(P.merge)); gl.uniform1f(u.uRad, slabRad(st, P));
    gl.uniform4f(u.uRect, ...r); gl.uniform4f(u.uHR, ...(H ? H.r : [0, 0, 0, 0])); gl.uniform2f(u.uOff, ...(off || [0, 0]));
  });
}

/* ── joined to strokes ── */
/* Where such a shape is level. It's worked out on a coarse grid, like a paint bucket: from well inside the outline it spreads
   to the middle of the strokes round it and stops there, over gaps up to about a brush's width. It's kept with the
   outline in st.pts, as loops numbered from FILL_IN up whose third number is the radius of the stroke beside them. */
const FILL_IN = 1000, FILL_GAP = 2, HN = 40;
// how far every cell is from the nearest one that's on, in cells
function farFrom(on, w, hh) {
  const far = 1e9, d = new Float32Array(w * hh), n = Math.max(w, hh), v = new Int32Array(n), z = new Float32Array(n + 1), f = new Float32Array(n);
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? 0 : far;
  const line = (at, step, m) => {
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 0; q < m; q++) f[q] = d[at + q * step];
    for (let q = 1; q < m; q++) {
      let s;
      while ((s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])) <= z[k]) k--;
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < m; q++) { while (z[j + 1] < q) j++; d[at + q * step] = (q - v[j]) ** 2 + f[v[j]]; }
  };
  for (let x = 0; x < w; x++) line(x, w, hh);
  for (let y = 0; y < hh; y++) line(y * w, 1, w);
  return d.map(Math.sqrt);
}
// the middles of a layer's strokes, [x, y, radius, ...], without what was rubbed out: read once for each shape drawn
let middles = { st: null, a: null, J: null, fills: [] };
function middlesOf(L, st) {
  if (middles.st === st.id) return middles;
  const a = [], J = dirty.has(L.id) ? null : joinSnap(L), on = mergeA(L.params.merge) * .5;
  eachPlaced(L, (x, y, r, mask, s) => { if (!mask && !s.fill && (!J || joinR(J, x, y) >= on)) a.push(x, y, r); });
  // (shapes joined before it, which it runs into just as smoothly; ones since moved are left as they are)
  const fills = L.ops && L.ops.length ? [] : L.strokes.filter(s => s.fill && !s.erase).map(s => outlineOf(s).loops);
  return middles = { st: st.id, a, J, fills };
}
function levelLoops(L, st) {
  if (L.params.slab || st.erase) return null;
  const { loops } = outlineOf(st), rad = slabRad(st, L.params), { a: M, J, fills } = middlesOf(L, st);
  if (!loops.length || !(M.length || fills.length)) return null;
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const q of loops) for (let i = 0; i < q.length; i += 2) { b[0] = Math.min(b[0], q[i]); b[1] = Math.min(b[1], q[i + 1]); b[2] = Math.max(b[2], q[i]); b[3] = Math.max(b[3], q[i + 1]); }
  const c = (1 + FILL_GAP / 2) * rad, pad = c * 2 + rad, x0 = b[0] - pad, y0 = b[1] - pad, g = Math.max(rad / 6, Math.max(b[2] - b[0], b[3] - b[1]) / 240);
  const w = Math.ceil((b[2] + pad - x0) / g) + 2, hh = Math.ceil((b[3] + pad - y0) / g) + 2, N = w * hh, out = new Uint8Array(N), mid = new Uint8Array(N), rr = new Float32Array(N);
  // the inside of an outline, a row at a time
  const inside = (loops, put) => { for (let y = 0; y < hh; y++) {
    const Y = y0 + (y + .5) * g, X = [];
    for (const q of loops) for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if ((q[j + 1] > Y) !== (q[i + 1] > Y)) X.push([q[j] + (Y - q[j + 1]) / (q[i + 1] - q[j + 1]) * (q[i] - q[j]), q[i + 1] > q[j + 1] ? 1 : -1]);
    X.sort((p, q) => p[0] - q[0]);
    for (let x = 0, k = 0, n = 0; x < w; x++) { while (k < X.length && X[k][0] < x0 + (x + .5) * g) n += X[k++][1]; if (n) put(y * w + x, x0 + (x + .5) * g, Y); }
  } };
  out.fill(1); inside(loops, i => { out[i] = 0; });
  const deep = farFrom(out, w, hh); let most = 0; for (const v of deep) if (v > most) most = v;
  if (!most) return null;
  const e = Math.min(rad / g, most * .8), on = new Uint8Array(N);
  for (let i = 0; i < N; i++) on[i] = deep[i] >= e ? 1 : 0;
  const core = on.slice(), own = farFrom(out.map(v => 1 - v), w, hh), was = new Uint8Array(N), lv = mergeA(L.params.merge) * .5;
  let any = false;
  for (const f of fills) inside(f, (i, x, y) => { if (own[i] < c / g + 1 && (!J || joinR(J, x, y) >= lv)) { on[i] = was[i] = 1; any = true; } });
  for (let i = 0; i < M.length; i += 3) {
    // (stamps can sit further apart than a cell: the line between two of them is marked too)
    const l = i ? Math.hypot(M[i] - M[i - 3], M[i + 1] - M[i - 2]) : 0, n = l < rad ? Math.ceil(l / g * 2) : 0;
    for (let q = 0; q <= n; q++) {
      const t = n ? q / n : 0, x = Math.floor((lerp(M[i], M[i - 3] ?? 0, t) - x0) / g), y = Math.floor((lerp(M[i + 1], M[i - 2] ?? 0, t) - y0) / g);
      if (x < 1 || y < 1 || x >= w - 1 || y >= hh - 1) continue;
      const k = y * w + x; mid[k] = on[k] = 1; rr[k] = M[i + 2]; any = true;
    }
  }
  if (!any) return null;
  // what's within reach of the inside and the strokes both, then the spread from the inside, stopped by a stroke's middle
  const near = farFrom(on, w, hh), off = new Uint8Array(N); for (let i = 0; i < N; i++) off[i] = near[i] >= c / g || i < w || i >= N - w || i % w === 0 || i % w === w - 1 ? 1 : 0;
  const back = farFrom(off, w, hh), full = new Uint8Array(N), Q = [];
  for (let i = 0; i < N; i++) if (core[i]) { full[i] = 1; Q.push(i); }
  let touch = false;
  while (Q.length) {
    const i = Q.pop();
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (full[j] || back[j] < c / g - .5 || own[j] > (c + rad) / g) continue;
      full[j] = 1; if (was[j]) touch = true;
      if (mid[j]) touch = true; else Q.push(j);
    }
  }
  if (!touch) return null;
  // a small pocket left shut in between the two is filled as well (a big one was left open on purpose)
  let area = 0; for (let i = 0; i < N; i++) area += 1 - out[i];
  const seen0 = new Uint8Array(N);
  for (let s = 0; s < N; s++) {
    if (full[s] || mid[s] || seen0[s]) continue;
    const P = [s]; let open = false, by = false; seen0[s] = 1;
    for (let q = 0; q < P.length; q++) {
      const i = P[q], x = i % w;
      if (i < w || i >= N - w || !x || x === w - 1) { open = true; continue; }
      for (const j of [i - 1, i + 1, i - w, i + w]) { if (full[j] && !mid[j]) by = true; if (!full[j] && !mid[j] && !seen0[j]) { seen0[j] = 1; P.push(j); } }
    }
    if (!open && by && P.length < area / 4) for (const i of P) { full[i] = 1; for (const j of [i - 1, i + 1, i - w, i + w]) if (mid[j]) full[j] = 1; }
  }
  // round its edge, cell by cell, then smoothed
  const next = new Map(), W = w + 1, go = (p, q) => { const n = next.get(p); n ? n.push(q) : next.set(p, [q]); };
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, p = y * W + x; if (!full[i]) continue;
    if (!full[i - w]) go(p, p + 1); if (!full[i + 1]) go(p + 1, p + W + 1); if (!full[i + w]) go(p + W + 1, p + W); if (!full[i - 1]) go(p + W, p);
  }
  const strokesAt = farFrom(mid.map((v, i) => v | was[i]), w, hh), done = [];
  for (const s of [...next.keys()]) while (next.get(s) && next.get(s).length) {
    let p = s, q = []; do { q.push(x0 + (p % W) * g, y0 + Math.floor(p / W) * g); p = next.get(p).pop(); } while (p !== s && next.get(p) && next.get(p).length);
    if (q.length < 16) continue;
    q = smoothed(spaced(smoothed(q, 6), g * 2, true), 2);
    const n = q.length / 2; let R = [], I = [];
    for (let i = 0; i < n; i++) {
      const cx = clamp(Math.floor((q[i * 2] - x0) / g), 2, w - 3), cy = clamp(Math.floor((q[i * 2 + 1] - y0) / g), 2, hh - 3); let r = 0, m = 0;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const z = rr[(cy + v) * w + cx + u]; if (z) { r += z; m++; } }
      R.push(m ? r / m : rad); I.push(strokesAt[cy * w + cx] > 3 ? 1 : .5);
    }
    for (let z = 0; z < 6; z++) R = R.map((v, i) => (R[(i + n - 1) % n] + 2 * v + R[(i + 1) % n]) / 4);
    // clear of the strokes the shape's own outline is its edge, so this one keeps just inside it
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n * 2, z = (i + 1) % n * 2, dx = q[z] - q[a], dy = q[z + 1] - q[a + 1], l = Math.hypot(dx, dy) || 1, k = I[i] * g;
      pts.push([q[i * 2] - dy / l * k, q[i * 2 + 1] + dx / l * k, R[i]].map(v => Math.round(v * 100) / 100));
    }
    done.push(pts);
  }
  return done.length ? done : null;
}
// the radius a level part takes, HN x HN over it: near its edge that of the stroke there, further in a mean of them all
function heightsOf(o) {
  if (o.heights) return o.heights;
  const V = o.level.flat(), X = V.map(v => v[0]), Y = V.map(v => v[1]), m = 1.5 * Math.max(...V.map(v => v[2]));
  const r = [Math.min(...X) - m, Math.min(...Y) - m]; r.push(Math.max(...X) + m - r[0], Math.max(...Y) + m - r[1]);
  const a = new Float32Array(HN * HN), step = Math.max(1, Math.floor(V.length / 300)), soft = (r[2] / HN) ** 2 + (r[3] / HN) ** 2;
  for (let y = 0; y < HN; y++) for (let x = 0; x < HN; x++) {
    const px = r[0] + (x + .5) / HN * r[2], py = r[1] + (y + .5) / HN * r[3]; let s = 0, n = 0;
    for (let i = 0; i < V.length; i += step) { const d = (V[i][0] - px) ** 2 + (V[i][1] - py) ** 2 + soft * .25, k = 1 / (d * d); s += k * V[i][2]; n += k; }
    a[y * HN + x] = s / n;
  }
  return o.heights = { r, a };
}

/* ── drawing one ── */
// whether a point (where 2D shows it) is on one of the layer's shapes
function onShape(L, x, y) {
  const [px, py] = onto(L, x, y);
  let on = false;
  L.strokes.forEach((st, i) => {
    if (!st.fill || (st.erase ? !on : on)) return;
    PIECE.reset(); shapeStamps(st, L.params, PIECE);
    if (!PIECE.n) return;
    const x0 = PIECE.a[0], y0 = PIECE.a[1], lab = !st.erase && L.ops && L.ops.length ? placeStamps(L, i, PIECE, 0) : null;
    if (lab && lab[0] === -2) return;
    if (windingAt(outlineOf(st).loops, px - PIECE.a[0] + x0, py - PIECE.a[1] + y0)) on = !st.erase;
  });
  return on;
}
/* Which layer a shape started at a point goes into, and whether it was made for it. On top: started on a shape, it stands
   on it, on the layer you're on if that's above, else on a new one in the same material; started beside them all, it joins
   the lowest. Join: the layer you're on, filling in between its strokes if it's one of those. A cut goes into the highest shape under the point. */
function shapeHome([x, y], cut) {
  const all = doc.layers.filter(L => L.visible && (L.params.slab || L.strokes.some(s => s.fill))), under = all.filter(L => onShape(L, x, y)).pop(), on = shapeLayer();
  let L = on || fillLayer();
  if (cut) L = under || on;
  else if (ui.shape.how !== 'join') {
    if (under) L = on && doc.layers.indexOf(on) > doc.layers.indexOf(under) ? on : null;
    else L = all.find(l => l.params.slab && l.strokes.length && !l.place) || on;
  }
  if (cut && (!L || !L.strokes.some(s => s.fill && !s.erase))) return [null, false];
  let made = false;
  if (!L) {
    const from = under || on;
    L = newLayer(from ? from.brush : ui.brush, slabParams(from ? from.params : lastParams[ui.brush], ui.shape.h, ui.shape.e));
    L.name = 'Relief'; for (let n = 2; doc.layers.some(l => l.name === L.name); n++) L.name = 'Relief ' + n;
    if (from) { L.seed = from.seed; if (from.place) L.place = from.place; }
    doc.layers.push(L); made = true;
  }
  if (doc.active !== L.id) { doc.active = L.id; ui.brush = L.brush; renderLayers(); renderSettings(false); }
  return [L, made];
}
function dropMade(L, made, snap) {
  if (!made) return;
  doc.layers = doc.layers.filter(l => l !== L); doc.active = snap.active; dirty.delete(L.id);
  if (activeLayer()) ui.brush = activeLayer().brush;
  gcTargets(); afterChange();
}
// how much a loop covers (counted, as the two halves of a figure of eight would cancel out)
function coverOf(p) {
  const X = p.filter((_, i) => !(i % 2)), Y = p.filter((_, i) => i % 2), x = Math.min(...X), y = Math.min(...Y), w = (Math.max(...X) - x) / 24, h = (Math.max(...Y) - y) / 24;
  let n = 0;
  for (let i = 0; i < 576; i++) if (windingAt([p], x + (i % 24 + .5) * w, y + (Math.floor(i / 24) + .37) * h)) n++;
  return n * w * h;
}
// the path into the outline it's kept as; false when it goes round next to nothing
function bakeShape(L, st) {
  const { loops } = outlineOf(st), k = docPerPx() / seenScale(L);
  const area = loops.length ? coverOf(loops[0]) : 0;
  if (area < 60 * k * k || area * 2 / lengthOf(loops[0]) < 3 * k) return false;      // (nor a line there and back, however long)
  const near = L.params.slab ? null : levelLoops(L, st);
  if (!L.params.slab) st.bs = L.params.size;
  st.pts = loops.flatMap((p, q) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(Math.round(p[i] * 100) / 100, Math.round(p[i + 1] * 100) / 100, 0, 0, q); return o; });
  st.sym = 'off'; st.hasP = st.hasT = false;
  if (near) near.forEach((q, i) => q.forEach(v => st.pts.push(...v, 0, FILL_IN + i)));
  for (const key of ['raw', 'shape', 'm', 'near']) delete st[key];
  return true;
}
// corner to corner: poly as 2D shows it
function addShape(poly, cut) {
  const snap = snapshot(), [L, made] = shapeHome(poly, cut);
  if (!L) { drawSel(); updateTools(); toast('No relief here to cut'); return; }
  const st = { id: uid(), seed: Math.random() * 1000, sym: ui.sym, erase: cut, fill: 1, raw: 0, pts: [] };
  if (cut) st.size = 1;
  if (!L.params.slab) st.fr = thickOf(L);
  mapPts(poly, (x, y) => onto(L, x, y)).forEach((v, i) => i % 2 ? st.pts.push(v, 0, 0, 0) : st.pts.push(v));
  drawSel();
  if (!bakeShape(L, st)) { dropMade(L, made, snap); updateTools(); return; }
  L.strokes.push(st); dirty.add(L.id);
  $('#empty').classList.add('off');
  commit(snap); renderLayers(); updateTools(); request();
}

/* ── selecting one ── */
// a shape is in a selection when most of it is
function mostIn(poly, a, from, n) { let c = 0; for (let k = from; k < n; k += 5) if (inPoly(poly, a[k], a[k + 1])) c += 5; return c * 2 > n - from; }
function shapesIn(L, poly) {
  const p = mapPts(poly, (x, y) => onto(L, x, y));
  return L.strokes.some((st, i) => {
    if (!st.fill || st.erase) return false;
    PIECE.reset(); shapeStamps(st, L.params, PIECE);
    const lab = L.ops && L.ops.length ? placeStamps(L, i, PIECE, 0) : null;
    return PIECE.n > 0 && !(lab && lab[0] === -2) && mostIn(p, PIECE.a, 0, PIECE.n);
  });
}
// the same shape moved by d, as a stroke of layer to (for a stamp)
function shapePiece(L, st, d, to) {
  const pts = st.pts.slice();
  for (let i = 0; i < pts.length; i += 5) [pts[i], pts[i + 1]] = onto(to, ...seen(L, pts[i] + d[0], pts[i + 1] + d[1]));
  const n = { id: uid(), seed: st.seed, sym: 'off', erase: !!st.erase, fill: 1, hasP: false, hasT: false, pts, bs: to.params.size };
  if (st.grp) n.grp = st.grp;
  if (st.erase) n.size = 1;
  if (st.fr) n.fr = st.fr;
  return n;
}

/* ── its controls ── */
const shapeSliders = (of, many = () => [of()]) => [
  slider({ label: 'Height', min: 2, max: 90, step: 1, hist: () => !!of(), title: 'How far it stands up ([ and ])', get: () => Math.round(shapeForm(of()).h), set: v => { for (const M of many()) setShape(M, { h: v }); } }),
  slider({ label: 'Edge', min: 2, max: 40, step: 1, hist: () => !!of(), title: 'Crisp to soft', get: () => Math.round(shapeForm(of()).e), set: v => { for (const M of many()) setShape(M, { e: v }); } })];
function shapeSettings() {
  const fill = fillLayer(), L = fill || shapeLayer(), brush = L ? L.brush : ui.brush, K = look(() => fillLayer() || shapeLayer());
  const how = picks([['top', 'On top', 'Started on a relief, it stands on it', 'top'], ['join', 'Join', 'Becomes part of the layer you’re on, filling in up to its strokes', 'join'], ['cut', 'Cut', isTouchUI ? 'Cuts a hole' : 'Cuts a hole. Or hold ⌥ to cut one', 'cut']],
    () => ui.shape.how, v => { ui.shape.how = v; dropSel(); renderSettings(false); updateTools(); save(); }, 'What it does');
  const [height, edge] = shapeSliders(shapeLayer);
  return { chip: layerChip('', L), quietChip: true, key: [fill ? K.size : height, K.presets, K.color],
    main: [[how,
      picks([['free', 'Freehand', 'Draw round it', 'free'], ['poly', 'Polygonal', `${isTouchUI ? 'Tap' : 'Click'} corner to corner round it`, 'poly']], () => ui.shape.poly ? 'poly' : 'free', v => { ui.shape.poly = v === 'poly'; dropSel(); save(); }, 'How you draw it'),
      corners && corners.pts.length >= 6 ? closeButton() : null]],
    // the material of the shapes on this layer, or of the next one
    more: [fill ? null : h('div', { class: 'srow' }, edge), h('div', { class: 'srow' }, picks(TOOLS.map(b => [b, NAMES[b], null, presetBall(b, brush === b && L ? L.params : lastParams[b])]), () => brush, b => { if (b === brush) return; if (L) turnLayer(L, b); else { doc.active = null; ui.brush = b; afterChange(); } }, 'Material')), K.finish, fill ? K.form : null, K.light].filter(Boolean) };
}
