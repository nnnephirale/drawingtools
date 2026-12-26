/* ════════════════════════════════════════════════════════════════════
   glyphs: the alphabet, as lines a rope of clay can follow
   ════════════════════════════════════════════════════════════════════ */
/* One line per part of a letter, not an outline: a letter is built the way it would be from rolled clay, so it
   takes every material and slider a drawn stroke does. Units: capitals are 100 tall, small letters 66, the
   baseline is y 0 and up is negative. M, L, Q and C are SVG's; E cx cy rx ry a0 a1 runs round an ellipse from
   angle a0 to a1 (degrees, 90 is down). A part that is one point is a dot. */
const BOWL = 'E30 -33 30 33 -90 270', ARCH = 'M0 -38 E27 -38 27 28 -180 0 L54 0', DOT = 'M0 0 L0 0';
const GLYPHS = {
  A: 'M0 0 L36 -100 L72 0|M12.2 -34 L59.8 -34', B: 'M0 0 L0 -100|M0 -100 L26 -100 E26 -76 24 24 -90 90 L0 -52|M0 -52 L30 -52 E30 -26 28 26 -90 90 L0 0',
  C: 'E42 -50 42 50 -48 -312', D: 'M0 0 L0 -100|M0 -100 L26 -100 E26 -50 44 50 -90 90 L0 0', E: 'M58 -100 L0 -100 L0 0 L60 0|M0 -51 L50 -51',
  F: 'M56 -100 L0 -100 L0 0|M0 -50 L46 -50', G: 'E44 -50 44 50 -48 -360 L54 -50', H: 'M0 -100 L0 0|M66 -100 L66 0|M0 -50 L66 -50', I: 'M0 -100 L0 0',
  J: 'M44 -100 L44 -24 E22 -24 22 24 0 180', K: 'M0 -100 L0 0|M58 -100 L0 -38|M20 -59.4 L62 0', L: 'M0 -100 L0 0 L54 0', M: 'M0 0 L0 -100 L41 -28 L82 -100 L82 0',
  N: 'M0 0 L0 -100 L68 0 L68 -100', O: 'E46 -50 46 50 -90 270', P: 'M0 0 L0 -100|M0 -100 L28 -100 E28 -73 27 27 -90 90 L0 -46', Q: 'E46 -50 46 50 -90 270|M60 -28 L90 6',
  R: 'M0 0 L0 -100|M0 -100 L28 -100 E28 -73 27 27 -90 90 L0 -46|M30 -46 L62 0', S: 'E32 -75 30 25 -25 -270 E32 -25 32 25 -90 155', T: 'M0 -100 L36 -100 L72 -100|M36 -100 L36 0',
  U: 'M0 -100 L0 -34 E34 -34 34 34 180 0 L68 -100', V: 'M0 -100 L36 0 L72 -100', W: 'M0 -100 L26 0 L52 -80 L78 0 L104 -100', X: 'M0 -100 L35 -50 L70 0|M70 -100 L35 -50 L0 0',
  Y: 'M0 -100 L35 -48 L70 -100|M35 -48 L35 0', Z: 'M2 -100 L66 -100 L0 0 L68 0',
  a: BOWL + '|M60 -66 L60 0', b: 'M0 -100 L0 0|' + BOWL, c: 'E31 -33 31 33 -48 -312', d: BOWL + '|M60 -100 L60 0', e: 'M1 -35 L61 -35 E31 -33 30 33 0 -310',
  f: 'M40 -98 Q16 -104 16 -76 L16 -66 L16 0|M0 -66 L16 -66 L36 -66', g: BOWL + '|M60 -66 L60 6 E31 6 29 24 0 150', h: 'M0 -100 L0 0|' + ARCH, i: 'M0 -66 L0 0|M0 -96 L0 -96',
  j: 'M20 -66 L20 8 Q20 30 -4 28|M20 -96 L20 -96', k: 'M0 -100 L0 0|M42 -66 L0 -24|M16 -40 L46 0', l: 'M0 -100 L0 0',
  m: 'M0 -66 L0 0|M0 -40 E22 -40 22 26 -180 0 L44 0|M44 -40 E66 -40 22 26 -180 0 L88 0', n: 'M0 -66 L0 0|' + ARCH, o: BOWL, p: 'M0 -66 L0 32|' + BOWL, q: BOWL + '|M60 -66 L60 32',
  r: 'M0 -66 L0 0|M0 -38 Q4 -66 34 -65', s: 'E25 -49 24 17 -25 -270 E25 -16 25 16 -90 155', t: 'M16 -92 L16 -66 L16 -20 Q16 0 38 -1|M0 -66 L16 -66 L36 -66',
  u: 'M54 -66 L54 0|M0 -66 L0 -28 E27 -28 27 28 180 0', v: 'M0 -66 L27 0 L54 -66', w: 'M0 -66 L20 0 L40 -54 L60 0 L80 -66', x: 'M0 -66 L26 -33 L52 0|M52 -66 L26 -33 L0 0',
  y: 'M54 -66 L27 0 Q16 30 -2 29|M0 -66 L27 0', z: 'M2 -66 L48 -66 L0 0 L50 0',
  0: 'E33 -50 33 50 -90 270', 1: 'M0 -78 L24 -100 L24 0', 2: 'E31 -70 30 30 -165 25 L0 0 L62 0', 3: 'E29 -75 27 25 -150 90 E29 -25 31 25 -90 150', 4: 'M46 0 L46 -30 L46 -100 L0 -30|M0 -30 L46 -30 L64 -30',
  5: 'M54 -100 L8 -100 L4 -56 Q16 -64 30 -64 E30 -32 31 32 -90 150', 6: 'E31 -31 31 31 -90 270|M50 -98 Q4 -78 0 -31', 7: 'M0 -100 L60 -100 L20 0', 8: 'E30 -75 26 25 -90 270|E30 -25 30 25 -90 270', 9: 'E31 -69 31 31 -90 270|M62 -69 Q58 -22 12 -2',
  '.': DOT, ',': 'M4 -2 L-4 18', '!': 'M0 -100 L0 -34|' + DOT, '?': 'E28 -74 28 26 -170 60 Q28 -44 28 -32|M28 0 L28 0', "'": 'M0 -100 L0 -76', '"': 'M0 -100 L0 -76|M24 -100 L24 -76',
  '-': 'M0 -42 L34 -42', '–': 'M0 -42 L60 -42', '_': 'M0 6 L60 6', '+': 'M0 -46 L26 -46 L52 -46|M26 -72 L26 -46 L26 -20', '=': 'M0 -62 L50 -62|M0 -32 L50 -32', '/': 'M0 8 L42 -106', '\\': 'M0 -106 L42 8',
  '(': 'M22 -108 C-6 -76 -6 -22 22 10', ')': 'M0 -108 C28 -76 28 -22 0 10', ':': DOT + '|M0 -56 L0 -56', ';': 'M4 -2 L-4 18|M4 -56 L4 -56',
  '&': 'M68 0 L16 -68 Q6 -100 30 -100 Q54 -98 46 -72 Q40 -58 20 -48 Q-2 -34 4 -14 Q12 2 34 0 Q58 -4 66 -40', '*': 'M0 -84 L20 -76 L40 -68|M40 -84 L20 -76 L0 -68|M20 -100 L20 -76 L20 -52',
  '#': 'M20 -94 L8 -6|M52 -94 L40 -6|M0 -66 L62 -66|M-2 -34 L60 -34', '♥': 'M40 0 C-40 -56 6 -122 40 -76 C74 -122 120 -56 40 0',
};
GLYPHS['—'] = GLYPHS['–']; GLYPHS['’'] = GLYPHS['‘'] = GLYPHS["'"]; GLYPHS['“'] = GLYPHS['”'] = GLYPHS['"']; GLYPHS['…'] = DOT + '|M30 0 L30 0|M60 0 L60 0'; GLYPHS['❤'] = GLYPHS['♥'];
GLYPHS['ß'] = 'M0 0 L0 -74 E24 -74 24 26 -180 90 L20 -48 Q56 -48 56 -24 Q56 0 22 0'; GLYPHS['ø'] = BOWL + '|M6 4 L54 -70'; GLYPHS['Ø'] = GLYPHS.O + '|M10 6 L82 -106'; GLYPHS['ı'] = 'M0 -66 L0 0'; GLYPHS['ȷ'] = 'M20 -66 L20 8 Q20 30 -4 28';
GLYPHS['¿'] = 'E28 -26 28 26 10 240 Q28 -56 28 -68|M28 -100 L28 -100'; GLYPHS['¡'] = 'M0 0 L0 -66|M0 -100 L0 -100';
// accents, centred on x 0, sitting on y 0
const MARKS = { '\u0301': 'M-6 0 L8 -18', '\u0300': 'M6 0 L-8 -18', '\u0302': 'M-14 0 L0 -15 L14 0', '\u030C': 'M-14 -15 L0 0 L14 -15', '\u0308': 'M-14 -7 L-14 -7|M14 -7 L14 -7', '\u0303': 'M-17 -2 Q-8 -17 0 -8 Q8 0 17 -14', '\u030A': 'E0 -12 9 9 -90 270', '\u0304': 'M-15 -7 L15 -7', '\u0327': 'M0 0 L4 14 L-8 24' };

const USTEP = 1.5, SHARE = 3;          // units between samples; how near two parts' points are to be one point
// a part's path → its samples, and the samples its points stand on
function glyphPath(src) {
  const X = [], Y = [], at = [];
  const mark = () => at.push(X.length - 1);
  const run = (f, n) => { for (let i = 1; i <= n; i++) { const [x, y] = f(i / n); X.push(x); Y.push(y); } };
  let closed = false;
  for (const [, c, args] of src.matchAll(/([MLQCE])([^MLQCE]*)/g)) {
    const a = args.trim().split(/[\s,]+/).map(Number), x0 = X[X.length - 1], y0 = Y[Y.length - 1];
    if (c === 'M') { X.push(a[0]); Y.push(a[1]); mark(); continue; }
    if (c === 'L') {
      const D = Math.hypot(a[0] - x0, a[1] - y0), parts = D > 60 ? 2 : 1;
      for (let q = 1; q <= parts; q++) { run(u => [lerp(x0, a[0], (q - 1 + u) / parts), lerp(y0, a[1], (q - 1 + u) / parts)], Math.max(1, Math.ceil(D / parts / USTEP))); mark(); }
    } else if (c === 'Q' || c === 'C') {
      const b = c === 'C' ? a : [x0 + (a[0] - x0) * 2 / 3, y0 + (a[1] - y0) * 2 / 3, a[2] + (a[0] - a[2]) * 2 / 3, a[3] + (a[1] - a[3]) * 2 / 3, a[2], a[3]];
      const D = Math.hypot(b[0] - x0, b[1] - y0) + Math.hypot(b[2] - b[0], b[3] - b[1]) + Math.hypot(b[4] - b[2], b[5] - b[3]), n = Math.max(2, Math.ceil(D / USTEP / 2) * 2);
      const f = t => { const v = 1 - t; return [v * v * v * x0 + 3 * v * v * t * b[0] + 3 * v * t * t * b[2] + t * t * t * b[4], v * v * v * y0 + 3 * v * v * t * b[1] + 3 * v * t * t * b[3] + t * t * t * b[5]]; };
      run(t => f(t / 2), n / 2); if (D > 40) mark(); run(t => f(.5 + t / 2), n / 2); mark();
    } else {
      const [cx, cy, rx, ry, d0, d1] = a, p = d => [cx + rx * Math.cos(d * Math.PI / 180), cy + ry * Math.sin(d * Math.PI / 180)];
      if (Math.abs(d1 - d0) >= 360) closed = true;
      if (!X.length) { const q = p(d0); X.push(q[0]); Y.push(q[1]); mark(); }
      // a point at each quarter it passes, and where it ends
      const sg = Math.sign(d1 - d0), stops = [];
      for (let d = (sg > 0 ? Math.floor(d0 / 90 + .3) + 1 : Math.ceil(d0 / 90 - .3) - 1) * 90; (d1 - d) * sg > 27; d += sg * 90) stops.push(d);
      let from = d0;
      for (const d of [...stops, d1]) { const f0 = from; run(u => p(lerp(f0, d, u)), Math.max(1, Math.ceil(Math.abs(d - f0) * Math.PI / 180 * (rx + ry) / 2 / USTEP))); mark(); from = d; }
    }
  }
  if (closed) at.pop();                  // its last sample is its first
  return { X, Y, at, closed };
}
const glyphMemo = new Map();
/* A letter's parts with their points numbered. Where one part ends on another, both get the same point there, so
   pulling it moves them together and nothing comes apart. */
function glyphOf(ch) {
  let g = glyphMemo.get(ch);
  if (g !== undefined) return g;
  const [b, ...marks] = [...ch.normalize('NFD')];
  let src = GLYPHS[ch] || (marks.some(m => m !== '\u0327') && { i: GLYPHS['ı'], j: GLYPHS['ȷ'] }[b]) || GLYPHS[b];
  if (!src || (!GLYPHS[ch] && marks.some(m => !MARKS[m]))) { glyphMemo.set(ch, null); return null; }
  const paths = src.split('|').map(glyphPath);
  if (!GLYPHS[ch] && marks.length) {
    let x0 = Infinity, x1 = -Infinity, y0 = 0;
    for (const p of paths) for (let i = 0; i < p.X.length; i++) { x0 = Math.min(x0, p.X[i]); x1 = Math.max(x1, p.X[i]); y0 = Math.min(y0, p.Y[i]); }
    for (const m of marks) for (const p of MARKS[m].split('|').map(glyphPath)) {
      const dy = m === '\u0327' ? 6 : y0 - 24;
      paths.push({ ...p, X: p.X.map(x => x + (x0 + x1) / 2), Y: p.Y.map(y => y + dy) });
    }
  }
  paths.forEach((p, i) => {
    if (p.closed) return;
    for (const e of [0, p.X.length - 1]) for (const [k, o] of paths.entries()) {
      if (k === i) continue;
      let bd = SHARE, bi = -1;
      for (let j = 0; j < o.X.length; j++) { const d = Math.hypot(o.X[j] - p.X[e], o.Y[j] - p.Y[e]); if (d < bd) { bd = d; bi = j; } }
      if (bi >= 0 && !o.at.some(j => Math.hypot(o.X[j] - p.X[e], o.Y[j] - p.Y[e]) < SHARE)) o.at.push(bi);
    }
  });
  const nodes = [];
  let minx = Infinity, maxx = -Infinity;
  for (const p of paths) {
    p.S = [0];
    for (let i = 1; i < p.X.length; i++) p.S.push(p.S[i - 1] + Math.hypot(p.X[i] - p.X[i - 1], p.Y[i] - p.Y[i - 1]));
    for (const x of p.X) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); }
    p.at = [...new Set(p.at)].sort((a, b) => a - b);
    p.id = p.at.map(j => {
      let k = nodes.findIndex(n => Math.hypot(n[0] - p.X[j], n[1] - p.Y[j]) < SHARE);
      if (k < 0) k = nodes.push([p.X[j], p.Y[j]]) - 1;
      return k;
    });
  }
  g = { paths, nodes, minx, maxx };
  glyphMemo.set(ch, g);
  return g;
}
