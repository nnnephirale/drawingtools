# Where things live

One map of the code: the file to edit for each job and what it owns. `node dev/build.mjs --check` fails
when a source file is missing from this map, when the map names a file that is gone, or when `index.html`
is stale. Any change that adds, moves or removes a file updates this map in the same commit.

## The page

`src/phone.html` is the phone's own page, built into `phone.html` from the same files; `index.html` sends phones to it (`?desktop` stays).

Edit `src/`, never `index.html`. `node dev/build.mjs` (`dev/build.mjs`) joins the files back into
`index.html`, which stays one page that opens by double-click. `src/page.html` is the markup (head, chrome,
panel, overlays); each whole line `@@ css/…` or `@@ js/…` in it is replaced by that file, verbatim, in the
order listed there. Line 2 of `index.html` says it is built and carries a hash, so the build refuses to
overwrite a hand edit (`--force` discards one).

The JS files are one IIFE cut at its `═══` section banners: it opens in `src/js/00-helpers.js` and closes
in `src/js/85-boot.js`. They share one scope, so a function or constant in any file is visible to the
others, and they must stay in this order. They are not modules. Number prefixes keep the folder listing in
page order; a new file takes a free number between its neighbours and gets its own `@@` line.

| CSS file | Owns |
|---|---|
| `src/css/00-tokens.css` | Colour, type (the system font, 13px) and easing tokens on `:root`, page background and base type. |
| `src/css/10-stage.css` | The full-window stage, the drawing's home it's laid out by, the clear board's checker on the page, the 3D window, empty state, guides, brush ring, the lasso, a reference's frame, the points on letters. |
| `src/css/20-chrome.css` | The top bar: Files button and the drawing's name, status text, zoom bar and its menu, the Export button and its popover, the buttons that open the panel, and the name an icon shows on hover. |
| `src/css/30-tools.css` | The tools (one strip of icons: a column beside the panel, or the foot of the dock on a phone), the movable bar of key settings (`#keys`), the popover and tray, and the chosen tool's settings in all of them (rows, preset balls, the Letters field, the stickerbook). |
| `src/css/35-pictures.css` | A choice of a few as picture tiles, and the motion of each picture. |
| `src/css/40-panel.css` | The panel (Layers and Board) and Files, also as sheets on a phone, the row of words with a gliding line (tabs, choices of a few), disclosure groups. |
| `src/css/50-controls.css` | Fill-bar sliders, rows, toggles, colour swatches, background swatches, layer rows (swipe to duplicate), buttons. |
| `src/css/60-sessions-overlays.css` | Drawing cards (Files), the drop veil, the toast, the fatal message, touch and reduced-motion rules. |
| `src/css/70-phone.css` | The phone's page only: its wall, bar, tray sizes, Done screen and sheets. |

| JS file | Owns |
|---|---|
| `src/js/00-helpers.js` | Opens the IIFE. `$`, `$$`, maths (`clamp`, `lerp`, `sstep`), colour helpers, `h()` element builder, `ICON`. |
| `src/js/05-brushes.js` | Slip, metal, stone and clay presets, `LIGHT_DEF`, `DEF`, `GEOM`, `BRUSHES`, `TOOLS` (the brushes among the tools), `MODS` (Flatten, Roll), backgrounds `BGS`. |
| `src/js/10-state.js` | `doc` (the drawing; `doc.w` × `doc.h` is only its home frame), `tile` (the part of the endless canvas the fields hold) and `ui` (tool, Flatten / Roll size and strength, open groups, prefs), layer lookups, which layers Select and 3D work on (`pickedLayers`, `isPicked`), `newLayer`. |
| `src/js/15-webgl.js` | The WebGL2 context, shader programs from `js/shaders.js`, VAOs and buffers, render targets. |
| `src/js/20-stamps.js` | Turning a stroke's samples into stamps: `FBuf`, noise, `emitter`, `strokeStamps` (with the mouse's own feel, `st.m`). |
| `src/js/25-fields.js` | Building each layer's height field from stamps (draw, erase, Flatten and Roll via `maskInto`, a stroke drawn over clay smoothing it via `levelInto`, moved selections), dirty tracking, field targets. |
| `src/js/27-piles.js` | Merge or Stack per stroke: which pile each stroke joins (`pileInfo`), piles as views of a layer (`viewsOf`, `fieldOf`) with fields sized to their part of the board, rebuilds, the stroke in progress (`renderLive`, `texViews`) and committing it; joins (`updateJoins`: a stroke that starts or ends on clay adds only what's missing there; one drawn mostly over clay smooths it, `st.lv = 1`; one drawn on from an erased cut is laid whole and meets it per pixel, `st.lv = 2`); the stroke under a point (`strokeAt`) and its outline (`strokeShape`). |
| `src/js/28-shapes.js` | The Relief drawing tool (`shape` in the code): an outline filled as a flat slab (`st.fill`, a layer with `params.slab`). Joined to a layer of strokes it's a fill that runs in to the middle of them instead (`fillLayer`, `levelLoops`, `fillInto`). The outline (`outlineOf`), its field (`layMask`, `slabInto`), which layer one lands in (`shapeHome`), corner to corner (`addShape`), selecting one whole (`mostIn`), Height, Edge and material (`shapeSettings`, `shapeSliders`). |
| `src/js/29-pictures.js` | The pictures of the choices (`PIC`) and the tiles they sit in (`picks`): On top / Join / Cut, Merge / Stack, Tilt / Move / Turntable and the rest. |
| `src/js/30-compositing.js` | Background, image layers (`drawPic`, `picsAt`), light direction, height uniforms, compositing layers to the screen (through `SCR`, so a held stroke redraws only the box it can change). |
| `src/js/32-scene-light.js` | The board's light, for the paper and shadows (`doc.light`), and each layer's own (`brushLight`, `ownLight` for older drawings), the scene buffers (summed heights, colours, the light that gets through), `updateScene`, `sceneUniforms`; while a stroke is drawn, `sceneRedo` and `mipBox` redo only the box it reaches. |
| `src/js/35-view-3d.js` | The 3D relief view: pose and camera about the drawing's middle (`pose0`, `keepTile3D`), the turntable (`step3D`), grid, the MSAA target, `buildStacks`, each view's points kept on the GPU (`buildGeo`), the shadows between pieces (`drawSun`), `render3D`, orbit input. |
| `src/js/36-pieces.js` | Pieces in depth: a layer's `place` (how far across and forward, how it's turned) and its maths, moving and tilting one or several in 3D (`pieceDown`, `pieceMove`, `shiftPieces`, `tiltPieces`), switching Tilt / Move / Turntable (`setHand`, the X / Y / Z `arrows`), `layFlat`, finding the piece under the pointer (`pickPiece`). |
| `src/js/37-pieces-2d.js` | The same pieces in 2D: the scene seen front on with its shadow on the paper (`compositePieces`, `drawPieces`), its pictures (`renderPieces`), and drawing and selecting on a moved layer (`seen`, `onto`, `pointOn`). |
| `src/js/40-frame-loop.js` | `request()` and the frame loop, the status readout. |
| `src/js/45-view.js` | 2D view: Fit (`fitPose`, `inkBox`), pan and zoom anywhere, the tile that follows the window (`keepTile`, `pickTile`), `winDocSize` for new drawings, the zoom bar, board rotation, resolution, the close-up. |
| `src/js/50-history.js` | Undo and redo, sessions in IndexedDB (save, open, rename, delete, thumbnails), session files, prefs. |
| `src/js/55-input.js` | Pen, mouse, finger and Force Touch: strokes, hold to snap (line, arc, circle), taps, two-finger gestures, selecting with a lasso or a polygon and moving it. |
| `src/js/56-glyphs.js` | The alphabet for Letters: each character as rope lines with points (`GLYPHS`, `MARKS`, `glyphOf`). A new character goes here. |
| `src/js/57-letters.js` | Letters: words as strokes (`st.lt`, `L.text`), laying them out (`setText`), their stamps (`letterStamps`), the text field, pulling points and moving letters, strokes drawn onto a letter (`attach`), an eraser parted between letters and a letter rubbed out (`eraserParts`, `dropErased`), undo from the field (`fieldBack`), a reused shape (`lastShape`), each letter's original and edited versions (`versionsOf`, `wearVersion`, `dropVersion`, the bar by the letter: `showVersions`), their small pictures with cuts, Flatten and Roll (`versionThumb`, `pressLine`), Reset. |
| `src/js/58-letter-pieces.js` | Select's "Add to A": which letter the selected clay would go to (`letterPlan`), handing it over (`addToLetter`), and clay kept as its stamps (`asPiece`, `pieceStamps`). "Use as": a selection as a character's own shape (`useAs`, `shapeFrom`, `chars`). |
| `src/js/59-stickerbook.js` | Stamps and the letters kept for every drawing: keeping a selection (`takeStamp`), the Stamp tool's ghost, turning and pressing down (`drawGhost`, `turnStamp`, `pressStamp`), which layers it lands in (`homesFor`), the book in IndexedDB (`editBook`, `keepLetters`), its strip in the bar. |
| `src/js/60-ui.js` | Where things sit (`arrange` moves the same nodes between the side panel and a phone's dock; `placeBar` the movable bar), picking layers (`pickOnly`, `togglePick`, `pickAll`), dragging a layer's row to another place (`dragRow`, `glideRows`), the tools (`setTool`, `updateTools`), names for icons, the panel's Layers and Board, Files, the Export popover, the drawing's name, the page colour (`paintPage`, `pageRgb`), toast, and the controls everything is built from: sliders, words, colours and their picker (`pickColor`), groups. |
| `src/js/61-tool-settings.js` | What each tool's settings are (`toolSettings`: the `key` ones, then the finer ones; a material's `look`) and laying them out on the bar, in the panel, the popover or the tray (`renderSettings`, `placeSettings`). Relief drawing's, Letters' and Stamp's own are in their files. |
| `src/js/62-references.js` | Pictures: image layers (`pic: true`, exported) and references (screen only), in the layer stack with stroke layers (`stackItems`, `setStack`, `moveItem`), adding one (`loadRefFile`), drawing one flat (`drawRef`), the frame on the board to move and resize one (`refDown`, `refMove`, `refUp`), row thumbnails. |
| `src/js/65-images-in.js` | Dropping, pasting or picking an image, which becomes a layer (`loadImageFile`). |
| `src/js/70-export-png.js` | `renderCanvas`: any part of the canvas at any scale (`onTile`, `inkRect`, `thumbRect`), `deliverFile`, `exportPNG`, `export3DPNG`. |
| `src/js/75-export-models.js` | Models: `heightGrid`, `buildModel`, `stlBlob`, `glbBlob`, `exportModel`. |
| `src/js/80-first-run-sample.js` | Synthetic gestures for the first-run drawing and the `?test` demo (`seedDemo`). |
| `src/js/82-phone.js` | The phone's page only: its three screens (wall, draw, done), the bar of six, what goes in the tray, sets, backup. Built into `phone.html` just before the last file. |
| `src/js/85-boot.js` | `boot()`, save on leaving, `window.__sm` for checks, loading `dev/lab.js` and `dev/test.js`. Closes the IIFE. |

## Shaders

| File | Owns |
|---|---|
| `js/shaders.js` | Every GLSL source, as a classic script loaded before the app (so the page opens from disk). `GL_H` is the height chunk shared by 2D, 3D and export (`F3` carries the form channel, `bev()` the bevel Flatten and Roll change); `FS_MOD` reshapes a field under a Flatten or Roll stroke; `FS_LEVEL` (with `FS_BLUR`) smooths it under a stroke drawn over clay; `FS_EDGE`, `FS_FAN` and `FS_SLAB` fill a shape's outline as a slab, `FS_FILL` as a fill joined to strokes; `FS_REF` lays a reference picture on screen; `fsComp(mesh)` is the material shader. Edited directly, not built. |

## Dev tools (not part of the published tool)

| File | Owns |
|---|---|
| `dev/build.mjs` | The build above, the hand-edit guard, and `--check` (this map, and `index.html` up to date). |
| `dev/test.js` | `__sm.test.*` checks, loaded by `index.html?test` (see CLAUDE.md → Running and checking). |
| `dev/lab.js` | A/B against reference images (`?lab=metal|ceramic`). |
| `dev/serve.sh` | The local server on :4178 used by the preview pane and `STARTTHIS.command`. |

## Documentation

| File | Owns |
|---|---|
| `changelog.html` | The page for the person using the tool: features, shortcuts and dated changes, with comments, clips and stills baked in. Edited directly (the lists near the top of its script); its media block is written by the recorder below. |
| `scripts/changes-clips.mjs` | Records those clips and stills from the real app (`node scripts/changes-clips.mjs <name>`). Needs Chrome, ffmpeg and the Playwright copy in the design-dissect skill. |
