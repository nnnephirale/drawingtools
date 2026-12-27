/* ════════════════════════════════════════════════════════════════════
   state
   ════════════════════════════════════════════════════════════════════ */
let doc = { w: 1600, h: 1200, bg: '#E2DFD8', bgImage: null, light: { ...LIGHT_OLD }, layers: [], refs: [], active: null };
/* The canvas has no edges. doc.w × doc.h is only the drawing's home: the frame it was started in, which Fit goes back
   to, symmetry mirrors about, and a backdrop image fills. Strokes are kept in its px and may lie anywhere, on any
   side of it. tile is the part of the endless sheet the height fields hold right now (doc px), and follows the
   window (45-view.js); it's never saved, and moving it touches no stroke. */
let tile = { x: 0, y: 0, w: 1600, h: 1200 };
const ui = { tool: OPEN_BRUSH, brush: OPEN_BRUSH, sym: 'off', eraser: 44, mods: { flatten: { size: 70, k: .6 }, roll: { size: 56, k: .6 } }, open: {}, depth: 1, spin: false, spinEase: false, selAll: true, stack: false, snap: true, previewShadows: true, ref: null, tab: 'brush', exp: { scale: 2, transparent: true, crop: true } };
let refDrag = null;      // a reference being moved or resized on the board (62-references)
const lastParams = { slip: { ...DEF.slip }, metal: { ...DEF.metal }, stone: { ...DEF.stone }, clay: { ...DEF.clay } };
const activeLayer = () => doc.layers.find(L => L.id === doc.active) || null;
const layerById = id => doc.layers.find(L => L.id === id);
const brushTool = () => ui.tool !== 'erase' && ui.tool !== 'view' && ui.tool !== 'lasso' && ui.tool !== 'join' && ui.tool !== 'letters' && !MODS[ui.tool];

function newLayer(brush, params) {
  const n = doc.layers.filter(L => L.brush === brush).length + 1;
  return { id: uid(), brush, name: NAMES[brush] + (n > 1 ? ' ' + n : ''), visible: true, seed: Math.random() * 100,
           params: { ...(params || lastParams[brush]) }, strokes: [] };
}

