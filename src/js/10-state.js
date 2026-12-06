/* ════════════════════════════════════════════════════════════════════
   state
   ════════════════════════════════════════════════════════════════════ */
let doc = { w: 1600, h: 1200, bg: '#E2DFD8', bgImage: null, light: { ...LIGHT_OLD }, layers: [], active: null };
const ui = { tool: 'clay', brush: 'clay', sym: 'off', eraser: 44, mods: { flatten: { size: 70, k: .6 }, roll: { size: 56, k: .6 } }, open: {}, depth: 1, canvas3d: true, selAll: true, stack: false, snap: true, previewShadows: true, tab: 'brush', exp: { scale: 2, transparent: true, crop: true } };
const lastParams = { slip: { ...DEF.slip }, metal: { ...DEF.metal }, stone: { ...DEF.stone }, clay: { ...DEF.clay } };
const activeLayer = () => doc.layers.find(L => L.id === doc.active) || null;
const layerById = id => doc.layers.find(L => L.id === id);
const brushTool = () => ui.tool !== 'erase' && ui.tool !== 'view' && ui.tool !== 'lasso' && ui.tool !== 'join' && !MODS[ui.tool];

function newLayer(brush, params) {
  const n = doc.layers.filter(L => L.brush === brush).length + 1;
  return { id: uid(), brush, name: NAMES[brush] + (n > 1 ? ' ' + n : ''), visible: true, seed: Math.random() * 100,
           params: { ...(params || lastParams[brush]) }, strokes: [] };
}

