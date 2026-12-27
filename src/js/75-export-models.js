/* Models. The visible layers' heights are read back on a grid (each layer packed into 16 bits of RGBA8,
   then summed, so they stack exactly as in the 3D view, Depth included) and turned into a mesh. */
function heightGrid(cells) {
  const cell = Math.max(tile.w, tile.h) / cells, nx = Math.ceil(tile.w / cell), ny = Math.ceil(tile.h / cell);
  const S = Math.min(clamp(2 * nx / tile.w, .35, 2), 4096 / Math.max(tile.w, tile.h)), fw = Math.round(tile.w * S), fh = Math.round(tile.h * S);
  const ctx = { field: makeTarget(fw, fh, FIELD), scratch: makeTarget(fw, fh, FIELD), erase: makeTarget(fw, fh, FIELD), group: makeTarget(fw, fh, FIELD), minSig: .7 * tile.w / fw };
  const out = makeTarget(nx + 1, ny + 1, FMT8), px = new Uint8Array((nx + 1) * (ny + 1) * 4);
  const hgt = new Float32Array((nx + 1) * (ny + 1));
  for (const L of doc.layers.filter(L => L.visible && L.strokes.length).flatMap(viewsOf)) {   // piles stack their heights
    buildLayer(L, ctx);
    const P = L.params, K = P.vol * ui.depth, enc = (P.edge + P.size * 2) * (L.brush === 'clay' ? 2 : 1) * K + 1;   // clay piles higher
    gl.disable(gl.BLEND);
    fullscreen(PR.hgt, out, u => { hUniforms(u, L, ctx.field.tex); gl.uniform1f(u.uK, K); gl.uniform1f(u.uEnc, enc); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.readPixels(0, 0, nx + 1, ny + 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const q = ((ny - j) * (nx + 1) + i) * 4;
      hgt[j * (nx + 1) + i] += (px[q] * 256 + px[q + 1]) / 65535 * enc;
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  [ctx.field, ctx.scratch, ctx.erase, ctx.group, out].forEach(freeTarget);
  return { nx, ny, hgt };
}
/* A mesh in any frame: map() places a doc point (x, y down, z up, in doc px) and dir() turns an outward
   direction the same way, so each face is wound outward whatever the format's axes. solid adds the
   slab's walls and a floor, making a closed tile; otherwise it gets the mirrored underside the 3D view shows, and no base; shade goes to vertex colour (top 1, walls, floor darker). */
function buildModel({ nx, ny, hgt }, map, dir, solid, base, trim) {      // trim: leave out the flat sheet round the strokes
  const pos = [], uv = [], shade = [], idx = [];
  const vert = (x, y, z, s) => { pos.push(...map(x, y, z)); uv.push((x - tile.x) / tile.w, (y - tile.y) / tile.h); shade.push(s); return pos.length / 3 - 1; };
  const flat = i => hgt[i] <= 0;
  const tri = (a, b, c, out) => {
    const o = dir(...out), P = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const A = P(a), B = P(b), C = P(c), u = B.map((v, i) => v - A[i]), v = C.map((w, i) => w - A[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) idx.push(a, c, b); else idx.push(a, b, c);
  };
  const X = i => tile.x + i / nx * tile.w, Y = j => tile.y + j / ny * tile.h, Z = (i, j) => base + hgt[j * (nx + 1) + i];
  const top = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) top.push(vert(X(i), Y(j), Z(i, j), 1));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = top[j * (nx + 1) + i], b = a + 1, c = a + nx + 1, d = c + 1;
    const k = j * (nx + 1) + i, z0 = trim && flat(k + 1) && flat(k + nx + 1);
    if (!z0 || !flat(k)) tri(a, c, b, [0, 0, 1]);
    if (!z0 || !flat(k + nx + 2)) tri(b, c, d, [0, 0, 1]);
  }
  if (!solid) {
    const low = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) low.push(vert(X(i), Y(j), -Z(i, j), 1));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = low[j * (nx + 1) + i], b = a + 1, c = a + nx + 1, d = c + 1;
      const k = j * (nx + 1) + i, z0 = trim && flat(k + 1) && flat(k + nx + 1);
      if (!z0 || !flat(k)) tri(a, c, b, [0, 0, -1]);
      if (!z0 || !flat(k + nx + 2)) tri(b, c, d, [0, 0, -1]);
    }
  }
  if (solid) {
    // perimeter clockwise from the top-left corner, as [i, j] grid points
    const ring = [];
    for (let i = 0; i < nx; i++) ring.push([i, 0]);
    for (let j = 0; j < ny; j++) ring.push([nx, j]);
    for (let i = nx; i > 0; i--) ring.push([i, ny]);
    for (let j = ny; j > 0; j--) ring.push([0, j]);
    const outOf = ([i, j], [i2, j2]) => j === 0 && j2 === 0 ? [0, -1, 0] : i === nx && i2 === nx ? [1, 0, 0] : j === ny && j2 === ny ? [0, 1, 0] : [-1, 0, 0];
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k], q = ring[(k + 1) % ring.length], o = outOf(p, q);
      const a = vert(X(p[0]), Y(p[1]), Z(p[0], p[1]), .78), b = vert(X(q[0]), Y(q[1]), Z(q[0], q[1]), .78);
      const c = vert(X(p[0]), Y(p[1]), 0, .78), d = vert(X(q[0]), Y(q[1]), 0, .78);
      tri(a, c, b, o); tri(b, c, d, o);
    }
    const mid = vert(tile.x + tile.w / 2, tile.y + tile.h / 2, 0, .6), floor = ring.map(([i, j]) => vert(X(i), Y(j), 0, .6));
    for (let k = 0; k < floor.length; k++) tri(mid, floor[k], floor[(k + 1) % floor.length], [0, 0, -1]);
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), shade, idx: new Uint32Array(idx) };
}
function triNormal(p, a, b, c) {
  const u = [p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]];
  const v = [p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}
function stlBlob(ms) {
  const nt = ms.reduce((n, m) => n + m.idx.length / 3, 0), dv = new DataView(new ArrayBuffer(84 + nt * 50));
  const head = 'Slip & Metal relief';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, nt, true);
  let o = 84;
  for (const m of ms) for (let t = 0; t < m.idx.length / 3; t++, o += 50) {
    const a = m.idx[t * 3], b = m.idx[t * 3 + 1], c = m.idx[t * 3 + 2], n = triNormal(m.pos, a, b, c), l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, n[k] / l, true);
    [a, b, c].forEach((v, r) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + r * 12 + k * 4, m.pos[v * 3 + k], true); });
    dv.setUint16(o + 48, 0, true);
  }
  return new Blob([dv.buffer], { type: 'model/stl' });
}
// glTF binary: a mesh for the drawing and one for each piece moved off it, each with its 2D render as an unlit texture
// (it already carries the material's light). list: [{ m, png, name }]
async function glbBlob(list) {
  const parts = [], views = [], accessors = [], meshes = [], materials = [], textures = [], images = [];
  let len = 0;
  const add = (p, target) => { views.push({ buffer: 0, byteOffset: len, byteLength: p.byteLength, ...(target ? { target } : {}) }); parts.push(p); len += Math.ceil(p.byteLength / 4) * 4; return views.length - 1; };
  for (const [i, { m, png, name }] of list.entries()) {
    const nv = m.pos.length / 3, nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    for (let t = 0; t < m.idx.length; t += 3) {
      const n = triNormal(m.pos, m.idx[t], m.idx[t + 1], m.idx[t + 2]);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) nrm[m.idx[t + r] * 3 + k] += n[k];
    }
    for (let v = 0; v < nv; v++) {
      const l = Math.hypot(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
      if (l) for (let k = 0; k < 3; k++) nrm[v * 3 + k] /= l; else nrm[v * 3 + 1] = 1;      // a point no triangle uses
      for (let k = 0; k < 3; k++) col[v * 3 + k] = m.shade[v];
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < nv; v++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.pos[v * 3 + k]); hi[k] = Math.max(hi[k], m.pos[v * 3 + k]); }
    const at = accessors.length, vec = (p, type, more) => accessors.push({ bufferView: add(p, 34962), componentType: 5126, count: nv, type, ...more });
    vec(m.pos, 'VEC3', { min: lo, max: hi }); vec(nrm, 'VEC3'); vec(m.uv, 'VEC2'); vec(col, 'VEC3');
    accessors.push({ bufferView: add(m.idx, 34963), componentType: 5125, count: m.idx.length, type: 'SCALAR' });
    images.push({ bufferView: add(new Uint8Array(await png.arrayBuffer())), mimeType: 'image/png' });
    textures.push({ source: i, sampler: 0 });
    materials.push({ name, doubleSided: true, alphaMode: 'MASK', alphaCutoff: .05,
      pbrMetallicRoughness: { baseColorTexture: { index: i }, metallicFactor: 0, roughnessFactor: 1 }, extensions: { KHR_materials_unlit: {} } });
    meshes.push({ primitives: [{ attributes: { POSITION: at, NORMAL: at + 1, TEXCOORD_0: at + 2, COLOR_0: at + 3 }, indices: at + 4, material: i }] });
  }
  const json = {
    asset: { version: '2.0', generator: 'Slip & Metal' },
    extensionsUsed: ['KHR_materials_unlit'],
    scene: 0, scenes: [{ nodes: list.map((_, i) => i) }], nodes: list.map(({ name }, i) => ({ mesh: i, name })),
    meshes, materials, textures, samplers: [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }], images, accessors,
    bufferViews: views, buffers: [{ byteLength: len }],
  };
  let js = new TextEncoder().encode(JSON.stringify(json));
  const jl = Math.ceil(js.length / 4) * 4, jp = new Uint8Array(jl).fill(0x20); jp.set(js);
  const bin = new Uint8Array(len);
  parts.forEach((p, i) => bin.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), views[i].byteOffset));
  const head = new DataView(new ArrayBuffer(20));
  head.setUint32(0, 0x46546C67, true); head.setUint32(4, 2, true); head.setUint32(8, 12 + 8 + jl + 8 + len, true);
  head.setUint32(12, jl, true); head.setUint32(16, 0x4E4F534A, true);
  const bh = new DataView(new ArrayBuffer(8)); bh.setUint32(0, len, true); bh.setUint32(4, 0x004E4942, true);
  return new Blob([head.buffer, jp, bh.buffer, bin], { type: 'model/gltf-binary' });
}
// carry the edge colour px outwards, under the picture: a piece's last triangles reach just past its outline, and would
// pick up empty pixels there (a dotted seam round its side)
function bleed(cv, px) {
  const out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height;
  const c = out.getContext('2d'); c.drawImage(cv, 0, 0); c.globalCompositeOperation = 'destination-over';
  for (const k of [.25, .5, 1, 1.5]) for (let a = 0; a < 16; a++) c.drawImage(cv, Math.cos(a * Math.PI / 8) * px * k, Math.sin(a * Math.PI / 8) * px * k);
  return out;
}
// the drawing without its moved pieces, then each of those on its own
function modelGroups() {
  const vis = doc.layers.filter(L => L.visible && L.strokes.length), flat = vis.filter(L => !L.place);
  return [...(flat.length ? [{ layers: flat, name: session ? session.name : 'Relief' }] : []), ...vis.filter(isPlaced).map(L => ({ layers: [L], place: L.place, name: L.name }))];
}
function withLayers(layers, fn) { const was = doc; doc = { ...doc, layers }; try { return fn(); } finally { doc = was; } }
/* Each group on a grid of its own, put where it stands. to: a doc point to the file's axes (they have to keep left and
   right as they are, or mirror them for every group alike), dir the same for a direction. */
const groupModel = (q, cells, to, dir, trim) => withLayers(q.layers, () => { const r = tile3D(), P = q.place && placeOf(q.place);
  return onTile(r, () => ({ r, m: buildModel(heightGrid(cells), P ? (x, y, z) => to(...P.to([x, y, z])) : to, P ? (x, y, z) => dir(...m3V(P.A, [x, y, z])) : dir, false, 0, trim) })); });
async function exportModel(kind) {
  if (exporting) return;
  if (!hasInk()) { toast('Nothing to export yet'); return; }
  exporting = true;
  toast('Building model…');
  await new Promise(r => setTimeout(r, 30));
  try {
    const r = tile3D(), long = Math.max(r.w, r.h), groups = modelGroups(), moved = groups.some(q => q.place);       // just the drawing, wherever it lies
    let blob;
    if (kind === 'stl') {
      const s = 120 / long;                        // 120 mm on its longer side, z up, ready for a slicer
      // a tile, or, once pieces hang in space, the pieces themselves: closed bodies with no slab behind them
      if (!moved) blob = stlBlob([onTile(r, () => buildModel(heightGrid(480), (x, y, z) => [(x - r.x) * s, (r.y + r.h - y) * s, z * s], (x, y, z) => [x, -y, z], true, long * SLAB))]);
      else {
        const ms = groups.map(q => groupModel(q, 400, (x, y, z) => [(x - r.x) * s, (r.y + r.h - y) * s, z * s], (x, y, z) => [x, -y, z], true).m);
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const m of ms) for (const i of m.idx) for (let k = 0; k < 3; k++) { const v = m.pos[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
        const f = 120 / Math.max(hi[0] - lo[0], hi[1] - lo[1]);
        for (const m of ms) for (let i = 0; i < m.pos.length; i++) m.pos[i] = (m.pos[i] - lo[i % 3]) * f;      // to size, standing on the plate
        blob = stlBlob(ms);
      }
    } else {
      const s = .32 / long, png = cv => new Promise(res => cv.toBlob(res, 'image/png')), list = [];       // metres, y up, centred: 32 cm on the long side
      for (const q of groups) {
        const { r: box, m } = groupModel(q, moved ? 384 : 512, (x, y, z) => [(x - r.x - r.w / 2) * s, z * s, (y - r.y - r.h / 2) * s], (x, y, z) => [x, z, y], moved);
        const { cv } = withLayers(q.layers, () => renderCanvas(Math.min(2, 4096 / Math.max(box.w, box.h)), true, false, box, true));
        list.push({ m, name: q.name, png: await png(moved ? bleed(cv, 2 * Math.max(box.w, box.h) / 384) : cv) });
      }
      blob = await glbBlob(list);
    }
    const mb = (blob.size / 1048576).toFixed(1);
    await deliverFile(blob, `slip-metal-${stamp()}.${kind}`, blob.type, `Saved ${kind.toUpperCase()} · ${mb} MB`);
  } catch (err) { console.error(err); toast('Export failed: ' + (err.message || err)); }
  finally { exporting = false; request(); }
}

