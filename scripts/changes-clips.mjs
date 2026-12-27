/* Records the clips and pictures shown in changelog.html from the real app, and writes
   them into the media block at the end of that page.

     node scripts/changes-clips.mjs              every clip
     node scripts/changes-clips.mjs one two    only those

   Needs Google Chrome, ffmpeg and Playwright (borrowed from the design-dissect skill,
   or set PLAYWRIGHT to another copy). The page itself needs none of them.

   Each clip runs on a clock this script owns: the page moves on one frame, a picture
   is taken, and so on. Nothing drops frames, and a camera can move in on the part
   that matters without losing sharpness. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PW = process.env.PLAYWRIGHT || path.join(os.homedir(), 'dotclaude/skills/design-dissect/scripts/node_modules/playwright/index.mjs');
const { chromium } = await import(pathToFileURL(PW));
const page_ = f => pathToFileURL(path.join(ROOT, f)).href;
const FPS = 25, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-'));

/* a clock the script moves by hand, and a pointer the pictures can see */
const inPage = () => {
  let t = 0, n = 0, q = new Map();
  performance.now = () => t;
  Object.defineProperty(Event.prototype, 'timeStamp', { get: () => t });   // strokes read their speed from this
  window.requestAnimationFrame = f => (q.set(++n, f), n);
  window.cancelAnimationFrame = i => q.delete(i);
  const seen = new WeakMap();
  window.__tick = dt => {
    t += dt; const run = [...q.values()]; q.clear(); run.forEach(f => f(t));
    document.getAnimations().forEach(a => {
      const at = (seen.get(a) ?? 0) + dt; seen.set(a, at);
      try { const end = a.effect.getComputedTiming().endTime; if (at >= end) a.finish(); else { a.pause(); a.currentTime = at; } } catch {}
    });
  };
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.id = '__cur'; c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:0;height:0';
    c.innerHTML = `<i style="position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;box-shadow:0 0 0 1.5px #0006,0 0 0 2.5px #fff6;opacity:0"></i>
      <svg width="20" height="24" viewBox="0 0 20 24" style="position:absolute;left:-2px;top:-2px;overflow:visible;transform-origin:2px 2px"><path d="M2 2v16.5l4.3-4 2.9 6.6 3-1.3-2.9-6.4h6z" fill="#2b2b2b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.documentElement.append(c);
    window.__cursor = (x, y, press, ring, show) => {
      c.style.transform = `translate(${x}px,${y}px)`; c.style.opacity = show ? 1 : 0;
      c.lastElementChild.style.transform = `scale(${press ? .88 : 1})`;
      const i = c.firstElementChild; i.style.opacity = ring < 1 ? (1 - ring) : 0; i.style.transform = `scale(${.5 + ring * .9})`;
    };
  });
};
const ease = u => u < .5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;

/* view: the page's size. out: the clip's width in pixels, twice what the page shows */
async function film(name, browser, { url, view: [vw, vh], out = 1280, crf = 27, setup, cursor = [vw * .5, vh * .5], start, theme = 'light' }, act) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage(); page.on('pageerror', e => { throw e; });
  await page.addInitScript(inPage); await page.goto(url); await page.evaluate(() => document.fonts.ready);
  if (setup) await page.evaluate(setup[0] ?? setup, setup[1]);
  const cdp = await ctx.newCDPSession(page), dir = path.join(TMP, name); fs.mkdirSync(dir);
  let n = 0, cur = [...cursor], press = false, ring = 1, show = true, cam = start ? [...start] : [0, 0, vw], pan = null;
  const ratio = vh / vw;
  const fit = ([x, y, w]) => [Math.min(Math.max(0, x), vw - w), Math.min(Math.max(0, y), vh - w * ratio), w];
  cam = fit(cam);
  const shot = async () => {
    if (pan) { pan.at = Math.min(1, pan.at + 1 / pan.n); const u = ease(pan.at); cam = pan.a.map((v, i) => v + (pan.b[i] - v) * u); if (pan.at === 1) pan = null; }
    if (ring < 1) ring = Math.min(1, ring + 1 / (FPS * .45));
    const down = await page.evaluate(([x, y, p, r, s, dt]) => { __cursor(x, y, p, r, s); __tick(dt); return scrollY; }, [...cur, press, ring, show, 1000 / FPS]);
    const [x, y, w] = cam;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, clip: { x, y: y + down, width: w, height: w * ratio, scale: out / (w * 2) } });
    fs.writeFileSync(path.join(dir, String(n++).padStart(4, '0') + '.jpg'), Buffer.from(data, 'base64'));
  };
  const spot = async (to, at = [.5, .5]) => { if (Array.isArray(to)) return to;
    const b = await page.locator(to).first().boundingBox(); if (!b) throw new Error(`${name}: nothing at ${to}`); return [b.x + b.width * at[0], b.y + b.height * at[1]]; };
  const f = {
    page,
    wait: async s => { for (let i = 0, m = Math.round(s * FPS); i < m; i++) await shot(); },
    move: async (to, s = .7, at) => { const a = [...cur], b = await spot(to, at), m = Math.round(s * FPS);
      for (let i = 1; i <= m; i++) { const u = ease(i / m); cur = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; await page.mouse.move(...cur); await shot(); } },
    path: async (at, s) => { const m = Math.round(s * FPS); for (let i = 1; i <= m; i++) { cur = at(i / m); await page.mouse.move(...cur); await shot(); } },
    down: async () => { press = true; ring = 0; await page.mouse.down(); await shot(); },
    up: async () => { press = false; await page.mouse.up(); await shot(); },
    click: async (to, s, at) => { if (to) await f.move(to, s, at); await f.down(); await shot(); await f.up(); },
    key: async k => { await page.keyboard.press(k); await shot(); },
    type: async (t, gap = 3) => { for (const c of t) { await page.keyboard.type(c); for (let i = 0; i < gap; i++) await shot(); } },
    zoom: (x, y, w, s = .9) => { pan = { a: [...cam], b: fit([x, y, w]), at: 0, n: Math.round(s * FPS) }; },
    hide: on => { show = !on; },
  };
  await page.mouse.move(...cur); await f.page.evaluate(() => __tick(40)); await act(f); await ctx.close();
  /* the first and last quarter second pass through the page's tile grey, so the repeat never jumps */
  const file = path.join(TMP, name + '.mp4'), H = Math.round(out * ratio / 2) * 2;
  /* zooming can change a frame by a pixel; without reinit_filter ffmpeg would start the fade again */
  await run('ffmpeg', ['-y', '-v', 'error', '-framerate', FPS, '-reinit_filter', '0', '-i', path.join(dir, '%04d.jpg'),
    '-vf', `scale=${out}:${H}:flags=lanczos,fade=in:0:6:color=0xf4f4f4,fade=out:${n - 6}:6:color=0xf4f4f4,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-movflags', '+faststart', '-an', file]);
  const still = path.join(dir, String(Math.round(n * .45)).padStart(4, '0') + '.jpg');
  return { mp4: b64(file), poster: await jpg(still, 640), w: out, h: H };
}
const b64 = f => fs.readFileSync(f).toString('base64');
const run = (c, a) => new Promise((ok, no) => { const p = spawn(c, a.map(String), { stdio: ['ignore', 'inherit', 'inherit'] }); p.on('exit', x => x ? no(new Error(`${c} stopped with ${x}`)) : ok()); });
const jpg = async (f, w, q = 5) => { const o = f + '.small.jpg'; await run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-vf', `scale=${w}:-2:flags=lanczos`, '-q:v', q, o]); return b64(o); };

/* stills: small pictures of one part of a page. list: [url, [setup, its argument] or null, [x, y, w, h], width in pixels] */
async function stills(browser, name, list) {
  const out = [];
  for (const [i, [url, setup, [x, y, width, height], w]] of list.entries()) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2, colorScheme: 'light' });
    await page.goto(url); await page.evaluate(() => document.fonts.ready); if (setup) await page.evaluate(...setup); await page.waitForTimeout(900);
    const f = path.join(TMP, `${name}-${i}.png`); await page.screenshot({ path: f, clip: { x, y, width, height } }); out.push(await jpg(f, w, 3)); await page.close();
  }
  return out;
}

/* ── this project's clips: the only part to edit ──
   A clip runs 4 to 12 seconds and shows one thing being used, on made-up content.
   ?test opens the app without reading or writing anyone's saved drawings. */
const APP = { url: page_('index.html') + '?test', view: [760, 475] };
const PANEL = { ...APP, view: [1180, 737] };   // wide enough for the panel beside the drawing
const PAPER = '#F4F2EE', SAND = '#CDBFAD';

/* an empty board (or one with strokes on it), the panel away. o: { bg, paper, brush, params, tool, strokes, tab } */
const board = o => {
  const PAPER = '#F4F2EE';                       // runs in the page, so it can't see the one above
  window.__sm.ui.spin = false;                   // the turntable holds still but in its own clip
  const sm = window.__sm, L = { ...sm.doc().layers[0], id: 'a', name: o.brush === 'stone' ? 'Stone' : 'Clay', brush: o.brush || 'clay', visible: true, strokes: o.strokes || [], ops: undefined };
  const CLAY = { size: 52, pressure: .7, speed: .1, tilt: .2, vary: .22, merge: .18, pool: .8, smooth: .92, end: 'drop', taper: 1.2, color: '#C9452F', gloss: .35, shine: 1, grain: .3, glow: .6, vol: 1, edge: 160, pipe: 1.2, light: 135, lh: 38, lf: .32, shadow: 0, preset: 'Coral' };
  const STONE = { size: 52, pressure: .84, speed: .15, tilt: .33, vary: .31, merge: .28, pool: .54, smooth: .92, end: 'drop', taper: 1.2, color: '#8E8B86', pits: .85, facets: 0, grit: .75, scale: 1, relief: 1, gloss: .06, shine: .6, vol: 1.75, edge: 11, light: 120, lh: 34, lf: .32, shadow: 0, preset: 'Comet Pit' };
  L.params = { ...(o.brush === 'stone' ? STONE : CLAY), ...o.params };
  sm.ui.brush = L.brush; sm.ui.tool = o.tool || L.brush;
  const p = document.querySelector('#panel'); if (o.tab ? p.hasAttribute('hidden-state') : !p.hasAttribute('hidden-state')) document.querySelector('#btnPanel').click();
  if (o.tab) document.querySelector('.tab[data-tab=' + o.tab + ']').click();
  sm.setDoc({ w: 1600, h: 1000, bg: o.bg || PAPER, bgImage: null, light: { shadows: true, angle: 135, height: 38, soft: .45, fill: .32, shade: 1, paper: o.paper || 'paper', ...o.light }, layers: [L], active: 'a', refs: [] });
  document.head.insertAdjacentHTML('beforeend', '<style>#stat{visibility:hidden}</style>');   // its timings mean nothing on a clock moved by hand
  if (o.mods) for (const k in o.mods) Object.assign(sm.ui.mods[k], o.mods[k]);
  if (o.bare) document.head.insertAdjacentHTML('beforeend', '<style>.chrome,.toast,.ring,#empty{display:none!important}</style>');
};
/* a stroke along points, eased through them. hold: seconds held at the end */
const line = (id, P, { dur = 1400, hold = 0, press = .55, ...more } = {}) => {
  const pts = [], N = 160, at = u => { const x = u * (P.length - 1), i = Math.min(P.length - 2, Math.floor(x)), t = x - i, q = k => P[Math.min(P.length - 1, Math.max(0, k))];
    const c = d => { const [a, b, c, e] = [q(i - 1)[d], q(i)[d], q(i + 1)[d], q(i + 2)[d]]; return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t); }; return [c(0), c(1)]; };
  for (let i = 0; i <= N; i++) pts.push(...at(i / N), press, i / N * dur, 1);
  for (let k = 1; k <= hold * 60; k++) pts.push(...P[P.length - 1], press, dur + k * 16.67, 1);
  return { id, seed: 7, sym: 'off', erase: false, hasP: true, hasT: false, pts, ...more };
};
const WAVE = [[260, 480], [480, 300], [720, 520], [980, 320], [1260, 450]];
/* the hand: carries the pointer along points on screen at an even pace */
const trace = async (f, P, s) => { const n = P.length - 1; let len = [0]; for (let i = 0; i < n; i++) len.push(len[i] + Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]));
  await f.path(u => { const d = u * len[n]; let i = 0; while (i < n - 1 && len[i + 1] < d) i++; const k = (d - len[i]) / (len[i + 1] - len[i] || 1); return [P[i][0] + (P[i + 1][0] - P[i][0]) * k, P[i][1] + (P[i + 1][1] - P[i][1]) * k]; }, s); };
const wavy = (x0, x1, y, h, turns = 1, n = 40) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y + h * Math.sin(i / n * Math.PI * 2 * turns)]);
const loop = (cx, cy, r, wob = 0, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 + i / n * Math.PI * 2, q = r + wob * Math.sin(a * 3 + .6); return [cx + q * Math.cos(a), cy + q * .97 * Math.sin(a)]; });

/* a made-up vase, for the reference */
const PICTURE = () => { const c = document.createElement('canvas'); c.width = 600; c.height = 700; const x = c.getContext('2d');
  x.fillStyle = '#f1e6d2'; x.fillRect(0, 0, 600, 700); x.fillStyle = '#d9c3a0'; x.fillRect(0, 520, 600, 180);
  x.strokeStyle = '#3c6b4a'; x.lineWidth = 14; x.lineCap = 'round'; for (const [a, b] of [[190, 120], [300, 70], [410, 130]]) { x.beginPath(); x.moveTo(300, 330); x.quadraticCurveTo(300, 220, a, b); x.stroke(); x.fillStyle = '#e07a4c'; x.beginPath(); x.arc(a, b, 44, 0, 7); x.fill(); }
  x.fillStyle = '#35569a'; x.beginPath(); x.moveTo(240, 310); x.lineTo(360, 310); x.bezierCurveTo(350, 400, 460, 420, 440, 520); x.bezierCurveTo(430, 610, 170, 610, 160, 520); x.bezierCurveTo(140, 420, 250, 400, 240, 310); x.fill(); return c.toDataURL('image/png'); };

/* an older version of the app, straight from git, to show how something used to look */
const past = rev => { const d = path.join(TMP, 'was-' + rev); if (!fs.existsSync(d)) { fs.mkdirSync(path.join(d, 'js'), { recursive: true });
  for (const f of ['index.html', 'js/shaders.js']) fs.writeFileSync(path.join(d, f), execFileSync('git', ['-C', ROOT, 'show', rev + ':' + f], { maxBuffer: 1e8 })); }
  return pathToFileURL(path.join(d, 'index.html')).href + '?test'; };
const still = (url, o, crop, w = 640) => [url, [board, { bare: true, ...o }], crop, w];

/* eases the 3D view back, so a turning drawing stays clear of the toolbar */
const out3D = async (f, k, n = 15) => { for (let i = 0; i < n; i++) { await f.page.evaluate(z => { __sm.three.zoom *= z; __sm.request(); }, k ** (1 / n)); await f.wait(1 / FPS); } };

const CLIPS = {
  clay: b => film('clay', b, { ...APP, setup: [board, {}], cursor: [130, 170] }, async f => {
    await f.wait(.3); await f.down(); await trace(f, wavy(130, 560, 170, 62, 1.25), 2.2); await f.wait(2.6); await f.up(); await f.wait(.4);
    await f.click('.pb[data-name=Ochre]', .7); await f.wait(.6); await f.click('.pb[data-name=Iris]', .4); await f.wait(1.2);
  }),
  snap: b => film('snap', b, { ...APP, setup: [board, { bg: PAPER }], cursor: [380, 72] }, async f => {
    await f.wait(.3); await f.page.keyboard.down('Shift'); await f.down(); await trace(f, loop(380, 172, 100, 9), 2); await f.wait(.6); await f.move([380, 56], .7); await f.wait(.3); await f.up(); await f.page.keyboard.up('Shift'); await f.wait(1.4);
  }),
  shape: b => film('shape', b, { ...APP, setup: [board, { strokes: [line('s', [[240, 420], [800, 410], [1360, 420]], { dur: 1800 })], params: { size: 96 }, mods: { flatten: { size: 130, k: .9 }, roll: { size: 130, k: .9 } } }], cursor: [300, 310] }, async f => {
    const rub = async (a, b) => { await f.move([a, 197], .6); await f.down(); await trace(f, [[a, 197], [b, 196]], .8); await trace(f, [[b, 196], [a, 197]], .8); await f.up(); };
    await f.wait(.4); await f.click('[data-tool=flatten]', .7); await f.wait(.3); await rub(165, 320); await f.wait(.3);
    await f.click('[data-tool=roll]', .7); await f.wait(.3); await rub(450, 600); await f.move([660, 300], .5); f.zoom(90, 25, 580, .9); await f.wait(2);
  }),
  stack: b => film('stack', b, { ...APP, setup: [board, { bg: SAND, params: { color: '#4A4DA6', preset: 'Iris', gloss: .4, grain: .25, glow: .4 }, strokes: [line('s', [[200, 410], [800, 380], [1400, 410]], { dur: 1800 })] }], cursor: [262, 90] }, async f => {
    await f.wait(.3); await f.down(); await trace(f, [[262, 90], [268, 185], [278, 285]], 1); await f.up(); await f.wait(.6);
    await f.click('.ctx .seg [data-v=stack]', .8); await f.wait(.4); await f.move([500, 90], .8); await f.down(); await trace(f, [[500, 90], [494, 185], [484, 285]], 1); await f.up(); await f.move([610, 310], .5); f.zoom(170, 62, 430, .9); await f.wait(2.2);
  }),
  joins: b => film('joins', b, { ...APP, setup: [board, { strokes: [line('s', [[240, 520], [560, 400], [900, 480], [1180, 420]], { dur: 1800 })] }], cursor: [420, 330] }, async f => {
    await f.wait(.4); await f.click('[data-tool=erase]', .7); await f.wait(.2); await f.move([590, 180], .7); await f.down(); await trace(f, [[590, 180], [545, 205], [480, 226], [440, 228]], .9); await f.up(); await f.wait(.4);
    await f.click('[data-tool=clay]', .8); await f.move([402, 226], .8); await f.down(); await trace(f, [[402, 226], [460, 226], [520, 240], [580, 280], [640, 270]], 1.4); await f.up(); await f.move([660, 345], .5); f.zoom(230, 110, 400, .9); await f.wait(2);
  }),
  turn: b => film('turn', b, { ...APP, setup: [board, { bg: SAND, strokes: [line('s', WAVE, { dur: 2200, hold: 1.2 })], params: { size: 60 } }], cursor: [420, 330] }, async f => {
    await f.wait(.7); await f.click('[data-tool=stone]', .8); await f.wait(1.8); await f.click('[data-tool=clay]', .5); await f.wait(1.6);
  }),
  light: b => film('light', b, { ...PANEL, setup: [board, { tab: 'board', strokes: [line('s', [[620, 430], [760, 270], [900, 480], [1060, 290]], { dur: 2200, hold: 1.6 })], params: { size: 42 } }], cursor: [760, 420], start: [420, 0, 760] }, async f => {
    const d = '.pane[data-pane=board] [aria-label=Direction]', h = '.pane[data-pane=board] [aria-label=Height]';
    await f.wait(.5); await f.move(d, .8, [.375, .5]); await f.down(); await f.move(d, 1.8, [.85, .5]); await f.up(); await f.wait(.4);
    await f.move(h, .5, [.42, .5]); await f.down(); await f.move(h, 1, [.14, .5]); await f.move(h, 1.2, [.6, .5]); await f.up(); await f.wait(1);
  }),
  select: b => film('select', b, { ...APP, setup: [board, { bg: PAPER, strokes: [line('s', [[700, 560], [860, 330], [1100, 520], [1300, 380]], { dur: 1700 }), line('t', [[400, 380], [401, 380]], { dur: 60, hold: 1.6 })] }], cursor: [420, 310] }, async f => {
    await f.wait(.4); await f.click('[data-tool=lasso]', .7); await f.wait(.2); const c = loop(190, 180, 64); await f.move(c[0], .7); await f.down(); await trace(f, c, 1.4); await f.up(); await f.wait(.6);
    await f.move([190, 182], .5); await f.down(); await f.move([520, 130], 1.5); await f.up(); await f.wait(1.4);
  }),
  letters: b => film('letters', b, { ...APP, setup: [board, { bg: PAPER }], cursor: [420, 330] }, async f => {
    const pt = n => f.page.evaluate(n => { const [x, y] = __sm.letterNodes(__sm.textLayer().strokes.find(s => s.lt).lt)[n], [a, b] = __sm.screenToDoc(0, 0), [c] = __sm.screenToDoc(100, 0), k = 100 / (c - a); return [(x - a) * k, (y - b) * k]; }, n);
    const pull = async (n, dx, dy) => { const [x, y] = await pt(n); await f.move([x, y], .5); await f.down(); await f.move([x + dx, y + dy], .8); await f.up(); };
    await f.wait(.3); await f.click('[data-tool=letters]', .7); await f.wait(.3); await f.type('A', 14);
    await pull(1, -70, -25); await pull(4, 60, 20); await f.wait(.2);
    await f.click('[data-tool=clay]', .6); const [x, y] = await pt(3); await f.move([x, y], .5); await f.down();
    await trace(f, Array.from({ length: 31 }, (_, i) => { const a = i / 30 * 4.4, r = 34 * (1 - i / 60); return [x + r * Math.sin(a) + i * .9, y - 34 + r * Math.cos(a)]; }), 1.3); await f.up(); await f.wait(.3);
    await f.click('[data-tool=letters]', .6); await f.page.keyboard.press('ControlOrMeta+a'); await f.type('LAVA', 7); await f.wait(1.8);
  }),
  versions: b => film('versions', b, { ...APP, setup: [board, { bg: PAPER }], cursor: [420, 330] }, async f => {
    const pt = n => f.page.evaluate(n => { const [x, y] = __sm.letterNodes(__sm.textLayer().strokes.find(s => s.lt).lt)[n], [a, b] = __sm.screenToDoc(0, 0), [c] = __sm.screenToDoc(100, 0), k = 100 / (c - a); return [(x - a) * k, (y - b) * k]; }, n);
    const pull = async (n, dx, dy) => { const [x, y] = await pt(n); await f.move([x, y], .5); await f.down(); await f.move([x + dx, y + dy], .7); await f.up(); };
    const pick = async n => { await f.click(`#ltver button:not(.x) >> nth=${n}`, .6); await f.wait(.6); };
    await f.page.evaluate(() => { __sm.setTool('letters'); const t = document.querySelector('.ltfield'); t.focus(); t.value = 'AHA'; t.dispatchEvent(new Event('input')); t.blur(); __sm.setText(__sm.textLayer(), 'AHA', { s: 230 }); __sm.renderPanel(); });
    await f.wait(.3); f.zoom(110, 55, 490, 1); await pull(3, 45, -45); await f.wait(.4); await pick(0); await pull(3, -55, -25); await f.wait(.4);
    await pick(1); await pick(2); await f.click('#ltver .v:last-child .x', .5); await f.wait(1.5);
  }),
  three: b => film('three', b, { ...APP, setup: [board, { bg: SAND, strokes: [line('s', WAVE, { dur: 2200, hold: 1.6 })], params: { size: 70 } }], cursor: [420, 310] }, async f => {
    const turn = async (a, b, s) => { await f.move(a, .5); await f.down(); await f.move(b, s); await f.wait(.15); await f.up(); };
    await f.wait(.4); await f.click('[data-tool=view]', .8); await f.wait(1.2); await out3D(f, .8); await turn([330, 180], [250, 160], 1.2); await f.wait(.5);
    await turn([110, 200], [640, 190], 2.4); await f.wait(1.4);
  }),
  turntable: b => film('turntable', b, { ...APP, setup: [board, { bg: SAND, strokes: [line('s', WAVE, { dur: 2200, hold: 1.6 })], params: { size: 70 } }], cursor: [420, 310] }, async f => {
    await f.page.evaluate(() => { __sm.ui.spin = true; __sm.ui.spinEase = false; });
    await f.wait(.2); await f.click('[data-tool=view]', .6); await f.wait(.9); await out3D(f, .7); await f.wait(3.2); await f.click('.ctx .seg [data-v=ease]', .6); await f.wait(5);
  }),
  endless: b => film('endless', b, { ...APP, view: [1100, 688], setup: [board, { strokes: [line('s', [[200, 420], [480, 260], [800, 520], [1120, 330]], { dur: 2200 })], params: { size: 60 } }], cursor: [420, 330] }, async f => {
    const end = () => f.page.evaluate(() => { const [a, b] = __sm.screenToDoc(0, 0), [c] = __sm.screenToDoc(100, 0), k = 100 / (c - a); return [(1120 - a) * k, (330 - b) * k]; });
    await f.wait(.3); await f.move([900, 160], .5); await f.page.keyboard.down(' '); await f.down(); await f.move([280, 180], 1); await f.up(); await f.page.keyboard.up(' '); await f.wait(.2);
    const [x, y] = await end(); await f.move([x, y], .5); await f.down(); await trace(f, wavy(x, 930, y, -80, 1.5), 1.8); await f.up(); await f.wait(.3);
    await f.click('#zoombar [data-z=fit]', .8); await f.wait(1.8);
  }),
  lamp: b => film('lamp', b, { ...PANEL, setup: [board, { tab: 'brush', strokes: [line('s', [[620, 430], [760, 270], [900, 480], [1060, 290]], { dur: 2200, hold: 1.6 })], params: { size: 42 } }], cursor: [760, 420], start: [420, 0, 760] }, async f => {
    await f.page.evaluate(() => { for (const b of document.querySelectorAll('.pane[data-pane=brush] .ghead')) if (/Colour|Form/.test(b.textContent)) b.click(); });
    const d = '.pane[data-pane=brush] [aria-label=Direction]', h = '.pane[data-pane=brush] [aria-label=Height]';
    await f.wait(.5); await f.move(d, .8, [.375, .5]); await f.down(); await f.move(d, 1.8, [.85, .5]); await f.up(); await f.wait(.4);
    await f.move(h, .5, [.42, .5]); await f.down(); await f.move(h, 1, [.14, .5]); await f.move(h, 1.2, [.6, .5]); await f.up(); await f.wait(1);
  }),
  reference: async b => { const p = await b.newPage(), pic = Buffer.from((await p.evaluate(PICTURE)).split(',')[1], 'base64'); await p.close();
    return film('reference', b, { ...PANEL, setup: [board, { bg: PAPER, tab: 'layers', params: { size: 30 } }], cursor: [760, 420] }, async f => {
      f.page.on('filechooser', c => c.setFiles({ name: 'vase.png', mimeType: 'image/png', buffer: pic }));
      await f.wait(.3); await f.click('text=Add reference', .7); await f.wait(1);
      const at = () => f.page.evaluate(() => { const r = __sm.refsOf()[0], [a, b] = __sm.screenToDoc(0, 0), [c] = __sm.screenToDoc(100, 0), k = 100 / (c - a); return [(r.x - a) * k, (r.y - b) * k, r.w * k, r.h * k]; });
      let [x, y, w, h] = await at(); await f.move([x, y], .8); await f.down(); await f.move([x + w * .3, y + h * .3], .9); await f.up();
      [x, y, w, h] = await at(); await f.move([x + w * .5, y + h * .6], .5); await f.down(); await f.move([x + w * .5 + 60, y + h * .6 - y + 75], .9); await f.up(); f.zoom(330, 30, 840, .9);
      [x, y, w, h] = await at(); await f.click('.panel .lrow[data-id=a] .nm', .8); await f.wait(.2);
      const q = (u, v) => [x + w * u, y + h * v]; await f.move(q(.4, .45), .6); await f.down(); await trace(f, [q(.4, .45), q(.39, .54), q(.3, .62), q(.26, .73), q(.32, .83), q(.5, .87), q(.68, .83), q(.74, .73), q(.7, .62), q(.61, .54), q(.6, .45)], 2); await f.up(); await f.wait(1.2);
    }); },
  stone: b => stills(b, 'stone', [{ preset: 'Comet Pit' }, { preset: 'Ketchup', color: '#6F0000', pits: 0, facets: .43, grit: .39, scale: .9, relief: .39, gloss: 1, shine: .22 }, { preset: 'Pumice', color: '#CDC6B8', pits: 1, facets: 0, grit: .9, scale: .5, relief: .8, gloss: 0, shine: .4 }, { preset: 'Basalt', color: '#3C3B3A', pits: .26, facets: .65, grit: .85, scale: 1.1, relief: 1.18, gloss: .05, shine: 1.06 }]
    .map(p => still(APP.url, { brush: 'stone', bg: '#E2DFD8', params: { size: 80, ...p }, strokes: [line('s', [[560, 640], [700, 380], [860, 600], [1040, 400]], { dur: 1600, hold: 1 })] }, [318, 118, 560, 560], 420))),
  paper: b => stills(b, 'paper', ['plain', 'paper'].map(p => still(APP.url, { paper: p, light: { height: 16 } }, [350, 150, 500, 500], 520))),
  settle: b => stills(b, 'settle', [past('54b97c5'), APP.url].map(u => still(u, { params: { size: 60 }, strokes: [line('s', [[480, 330], [560, 640], [800, 720], [1020, 640], [1100, 330]], { dur: 1600 }),
    ...Array.from({ length: 10 }, (_, i) => line('r' + i, [[480, 330], [560, 640], [800, 720], [1020, 640], [1100, 330]], { dur: 900, mod: 'roll', size: 110, k: .6 }))] }, [230, 130, 740, 555], 720))),
};

/* ── go ── */
const want = process.argv.slice(2).filter(a => !a.startsWith('-')), names = want.length ? want : Object.keys(CLIPS);
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const made = {}, todo = [...names];
await Promise.all([1, 2, 3, 4].map(async () => { while (todo.length) { const n = todo.shift(); made[n] = await CLIPS[n](browser); console.log(n, Math.round(JSON.stringify(made[n]).length / 1024) + ' KB'); } }));
await browser.close();

const file = path.join(ROOT, 'changelog.html'), html = fs.readFileSync(file, 'utf8');
const RE = /(<script type="application\/json" id="media">)([\s\S]*?)(<\/script>)/, m = html.match(RE);
if (!m) throw new Error('changelog.html has no media block');
const media = { ...JSON.parse(m[2] || '{}'), ...made };
const body = '{\n' + Object.keys(media).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(media[k])).join(',\n') + '\n}';
fs.writeFileSync(file, html.replace(RE, (_, a, __, c) => a + body + c));
if (process.argv.includes('--keep')) console.log(TMP); else fs.rmSync(TMP, { recursive: true });
