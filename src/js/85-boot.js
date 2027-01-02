/* ════════════════════════════════════════════════════════════════════
   boot
   ════════════════════════════════════════════════════════════════════ */
// open the last session; first run on this version moves the old single drawing into Session 1
async function boot() {
  const prefs = isLab ? {} : loadPrefs();          // lab and test runs start from the same demo and settings every time
  if (isLab || !await DB.open()) {
    seedDemo();
    if (!isLab) { prefsReady = !prefs.legacy; setTimeout(() => toast('Sessions need browser storage, which is turned off here'), 400); }
  } else {
    try {
      await listSessions();
      const cur = sessions.find(s => s.id === prefs.cur) || sessions[0];
      if (prefs.legacy) {
        session = newMeta(nextName()); sessions.unshift(session);
        doc = await docFromRecord(prefs.legacy); docDirty = true;
      } else if (cur) {
        session = cur;
        doc = await docFromRecord(await DB.get('docs', cur.id));
      } else {
        if (PHONE) { phone.firstRun(); doc = phone.blank(); } else seedDemo();
        session = newMeta('Session 1'); sessions.unshift(session); docDirty = true;
      }
      if (docDirty) await saveNow();
      prefsReady = !(prefs.legacy && docDirty);       // a failed migration keeps the old drawing in place
      savePrefs();
      thumbT = setTimeout(saveThumb, 1200);            // refresh in case the app closed before the last one rendered
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } catch (e) { console.error(e); DB.ok = false; seedDemo(); toast("Saved sessions couldn't be read"); }
  }
  loadBook();
  for (const L of doc.layers) dirty.add(L.id);
  adoptBrush();
  updUndo();
  frameHome();
  arrange();
  renderPanel();
  afterChange();
  if (document.fonts) document.fonts.ready.then(refreshSegs);
  if (PHONE) phone.start();
}
boot();
// the 3D shaders take a moment to compile: do it once things are quiet, so the first turn into 3D doesn't wait for them
setTimeout(() => { for (const b of TOOLS) meshFor(b); }, 1500);
// leaving the app (home button, app switcher): write now rather than after the debounce
addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
addEventListener('pagehide', () => saveNow());
window.__sm = { phone, doc: () => doc, ui, request, setTool, exportPNG, export3DPNG, exportModel, T, tile: () => tile, view, applyView, eased, fitView, inkBox, step3D, zoomToPct, dirty, renderPanel, three, animate3D, heightGrid, render3D,
  pickPiece, arrows, seen, onto, shownBox, setPlace, newPlace, qTurn, layFlat, levelAll, hist, closeup, placeCanvas, sel, selectAll, deleteSel, dropSel, letterPlan, addToLetter, useAs, chars: () => chars, book: () => book, stm, takeStamp, stampNow, turnStamp, pressStamp, drawStamp, screenToDoc, SC, lightOf, ownLight, fitShape, renderCanvas, compositeScreen, viewsOf, pileInfo, frame, addShape, outlineOf, onShape,
  stamps(st, P) { const b = new FBuf(); strokeStamps(st, P, b, doc.w, doc.h, .5); return Array.from(b.a.subarray(0, b.n)); },
  glyphOf, GLYPHS, setText, versionsOf, wearVersion, letterNodes, textLayer, joinSnap, joinR, joinLen, beadUnder, newLayer, liveDone, undo, redo, hist, refsOf, loadRefFile, selectRef, stackItems, moveItem, docRecord, docFromRecord,
  setDoc(d) { doc = withLight(d); gcTargets(); for (const L of doc.layers) dirty.add(L.id); frameHome(); afterChange(); },
  demo() { seedDemo(); this.setDoc(doc); } };
if (/[?&]lab=/.test(location.search)) document.body.append(h('script', { src: 'dev/lab.js' }));   // local A/B against reference images (dev only)
if (/[?&]test\b/.test(location.search)) document.body.append(h('script', { src: 'dev/test.js' }));   // __sm.test checks (dev only)
})();
