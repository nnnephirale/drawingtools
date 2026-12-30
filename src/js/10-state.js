/* ════════════════════════════════════════════════════════════════════
   state
   ════════════════════════════════════════════════════════════════════ */
let doc = { w: 1600, h: 1200, bg: '#E2DFD8', light: { ...LIGHT_OLD }, layers: [], refs: [], active: null };
/* The canvas has no edges. doc.w × doc.h is only the drawing's home: the frame it was started in, which Fit goes back
   to, and symmetry mirrors about. Strokes are kept in its px and may lie anywhere, on any
   side of it. tile is the part of the endless sheet the height fields hold right now (doc px), and follows the
   window (45-view.js); it's never saved, and moving it touches no stroke. */
let tile = { x: 0, y: 0, w: 1600, h: 1200 };
const ui = { tool: OPEN_BRUSH, brush: OPEN_BRUSH, sym: 'off', eraser: 44, mods: { flatten: { size: 70, k: .6 }, roll: { size: 56, k: .6 } }, open: {}, depth: 1, spin: true, spinEase: false, spinAt: 0, selAll: true, selPoly: false, stack: false, snap: true, shape: { ...SHAPE_DEF }, previewShadows: true, ref: null, tab: 'layers', panel: true, bar: { x: .5, y: 1 }, exp: { scale: 2, transparent: true, crop: true } };
let refDrag = null;      // a picture being moved or resized on the board (62-references)
const lastParams = { slip: { ...DEF.slip }, metal: { ...DEF.metal }, stone: { ...DEF.stone }, clay: { ...DEF.clay } };
const activeLayer = () => doc.layers.find(L => L.id === doc.active) || null;
/* Select and 3D can work on several layers at once: the one you're on, and these. (Select starts with every layer: ui.selAll.)
   Layers shows which, and changes it (pickOnly, togglePick, pickAll in 60-ui). Every other tool has the one. */
const also = new Set();
const picksMany = () => ui.tool === 'view' || ui.tool === 'lasso';
const isPicked = L => L.id === doc.active || picksMany() && (also.has(L.id) || ui.tool === 'lasso' && ui.selAll);
const pickedLayers = () => doc.layers.filter(isPicked);
const allPicked = () => ui.tool === 'lasso' ? ui.selAll : doc.layers.every(isPicked);
const layerById = id => doc.layers.find(L => L.id === id);
const brushTool = () => ui.tool !== 'shape' && ui.tool !== 'erase' && ui.tool !== 'view' && ui.tool !== 'lasso' && ui.tool !== 'letters' && ui.tool !== 'stamp' && !MODS[ui.tool];

function newLayer(brush, params) {
  const n = doc.layers.filter(L => L.brush === brush).length + 1;
  return { id: uid(), brush, name: NAMES[brush] + (n > 1 ? ' ' + n : ''), visible: true, seed: Math.random() * 100,
           params: { ...(params || lastParams[brush]) }, strokes: [] };
}

