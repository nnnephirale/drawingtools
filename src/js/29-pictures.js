/* ═══════════════ pictures of the choices ═══════════════
   Where a tool asks "which way?", each answer is a small picture that acts itself out: the piece lands, the hole opens, the
   line draws itself. Every picture is drawn as it ends up, so it also reads when still. The motion is css (35-pictures),
   all of one length, and only runs while its tile has .go: while the pointer is on it, or once as it's picked. */
const PIC = (() => {
  const svg = s => `<svg class="pic" viewBox="0 0 64 40" aria-hidden="true">${s}</svg>`;
  // a disc seen from a little above: its outline (face and side in one), and its face
  const body = (x, y, a, b, t) => `M${x - a} ${y}v${t}a${a} ${b} 0 0 0 ${2 * a} 0v${-t}a${a} ${b} 0 0 0 ${-2 * a} 0z`;
  const disc = (x, y, a, b, t, k = '') => ({ line: `<path class="ln ${k}" d="${body(x, y, a, b, t)}"/>`, side: `<path class="sd ${k}" d="${body(x, y, a, b, t)}"/>`, face: `<ellipse class="fc ${k}" cx="${x}" cy="${y}" rx="${a}" ry="${b}"/>` });
  // several at once share one outline, as their lines all lie under their faces
  const one = (...D) => ['line', 'side', 'face'].map(k => D.map(d => d[k]).join('')).join('');
  const tube = (d, k = '') => ({ line: `<path class="tl ${k}" pathLength="1" d="${d}"/>`, face: `<path class="tf ${k}" pathLength="1" d="${d}"/>` });
  const plate = disc(32, 22, 24, 9, 6), across = tube('M7 24C18 14 24 17 32 20S48 26 57 17'), down = tube('M31 5C28 14 35 25 32 35', 'draw');
  const loop = 'M13 23C11 11 24 5 36 7S54 14 51 25 34 36 25 33 14 30 13 23z', sides = 'M14 30L20 9L44 7L51 24L34 34z';
  const corners = [[14, 30], [20, 9], [44, 7], [51, 24], [34, 34]].map(([x, y], i) => `<circle class="nd n${i}" cx="${x}" cy="${y}" r="2.2"/>`).join('');
  const marks = '<circle class="mk" cx="27" cy="18" r="3.6"/><circle class="mk" cx="37" cy="23" r="3.6"/>';
  const ring = at => at.map(a => { const r = a * Math.PI / 180; return `<circle class="dt" cx="${(32 + 22 * Math.sin(r)).toFixed(1)}" cy="${(20 + 11 * Math.cos(r)).toFixed(1)}" r="1.5"/>`; }).join('');
  const runner = k => `<g class="rx ${k}"><g class="ry ${k}"><circle class="bl" cx="32" cy="20" r="4.2"/></g></g>`;
  return {
    // a relief on a relief
    top: svg(one(plate) + `<g class="land">${one(disc(32, 16.5, 11, 4.4, 5))}</g>`),
    join: svg(one(disc(24, 18, 16, 7, 6), disc(43, 22, 12, 5.4, 6, 'slide'))),
    cut: svg(one(plate) + `<g class="hole"><ellipse class="sd" cx="32" cy="21.5" rx="11" ry="4.4"/><path class="dk" d="M21.6 23a11 4.4 0 0 1 20.8 0a11 4.4 0 0 1-20.8 0z"/><ellipse class="hl" cx="32" cy="21.5" rx="11" ry="4.4"/></g><g class="lift">${one(disc(32, 21.5, 11, 4.4, 5))}</g>`),
    // drawing round something: a relief is filled, a selection marks what's in it
    free: svg(`<path class="fc fill" d="${loop}"/><path class="hl trace" pathLength="1" d="${loop}"/>`),
    poly: svg(`<path class="fc fill" d="${sides}"/><path class="hl step" pathLength="1" d="${sides}"/>${corners}`),
    lasso: svg(`${marks}<path class="hl trace" pathLength="1" d="${loop}"/>`),
    around: svg(`${marks}<path class="hl step" pathLength="1" d="${sides}"/>${corners}`),
    // a stroke over a stroke
    merge: svg(across.line + down.line + '<circle class="ln melt" cx="32" cy="20" r="7"/>' + across.face + down.face + '<circle class="fc melt" cx="32" cy="20" r="7"/>'),
    stack: svg(across.line + across.face + down.line + down.face),
    // 3D
    tilt: svg('<g class="tilt"><path class="sd ln2" d="M20 9h24a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H20a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z" transform="translate(-3 1)"/><rect class="fc ln2" x="17" y="8" width="30" height="23" rx="3"/></g>'),
    move: svg('<path class="ar" d="M32 14V4m-3 3 3-3 3 3M32 26v10m-3-3 3 3 3-3M25 20H9m3-3-3 3 3 3M39 20h16m-3-3 3 3-3 3"/><rect class="fc ln2 roam" x="25" y="13" width="14" height="14" rx="3"/>'),
    turn: svg(one(disc(32, 29, 21, 6.5, 3)) + '<g class="spin"><rect class="fc ln2" x="23" y="5" width="18" height="24" rx="3"/><circle class="dk" cx="28" cy="11" r="2"/></g>'),
    steady: svg(ring([0, 45, 90, 135, 180, 225, 270, 315]) + runner('even')),
    ease: svg(ring([0, 16, 34, 58, 180, 302, 326, 344]) + runner('slow')),
    // the ends of a stroke
    drop: svg('<path class="tl draw" pathLength="1" d="M11 24C22 10 36 30 51 17"/><circle class="ln swell" cx="51" cy="17" r="6.4"/><path class="tf draw" pathLength="1" d="M11 24C22 10 36 30 51 17"/><circle class="fc swell" cx="51" cy="17" r="6.4"/>'),
    wedge: svg('<path class="fc ln2 grow" d="M5 25C20 10 30 17 38 18S52 17 59 12C54 24 44 28 34 26S18 19 5 25z"/>'),
  };
})();
/* A choice of a few as tiles, under the question it answers: options are [value, name, what it does, picture (a PIC, or a colour ball's css)] */
function picks(options, get, set, label) {
  const el = h('div', { class: 'picks segctl', role: 'group', 'aria-label': label }, h('i', { class: 'thumb' }));
  for (const [v, name, tip, pic] of options) {
    const b = h('button', { type: 'button', 'data-v': v, 'data-tip': tip, onclick: () => { set(v); upd(); actOut(el, v, label); } },
      PIC[pic] ? h('span', { class: 'art', html: PIC[pic] }) : h('span', { class: 'art' }, h('span', { class: 'ball', style: `background:${pic}` })), h('span', null, name));
    b.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { b._stay = true; play(b); } });
    b.addEventListener('pointerleave', () => { b._stay = false; });
    b.addEventListener('animationiteration', () => { if (!b._stay) b.classList.remove('go'); });      // it always finishes what it's showing
    el.append(b);
  }
  const upd = () => {
    const cur = String(get()), th = $('.thumb', el);
    let on = null;
    for (const b of $$('button', el)) { const is = b.dataset.v === cur; b.setAttribute('aria-pressed', String(is)); if (is) on = b; }
    th.style.opacity = on ? '' : '0';
    if (on && on.offsetWidth) placeThumb(th, on);
  };
  el._upd = upd;
  return h('div', { class: 'asked' }, h('span', { 'aria-hidden': 'true' }, label), el);
}
const play = b => { if (!reduceMotion) b.classList.add('go'); };
// (picking one can rebuild the settings, so it's the tile that's there afterwards)
function actOut(el, v, label) {
  const now = el.isConnected ? el : $$('.picks').find(p => p.getAttribute('aria-label') === label), b = now && $$('button', now).find(b => b.dataset.v === String(v));
  if (b) play(b);
}
