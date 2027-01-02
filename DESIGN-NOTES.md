# Slip & Metal — design notes

A browser drawing tool after Desssign(Tools)' *Kinetic Design Brushes* (keenetic-welcome-page.netlify.app). First two brushes: ceramic slip / glazed ceramic, and liquid metal.

## What came from the reference
- The behaviour, not the look: the path of the hand becomes material. Speed thins the line, pauses pool it into drops, crossings fuse.
- Retune after drawing: every slider re-renders the whole layer.
- One layer per brush, eraser that cuts the form (edges stay rounded), mirror axes, draw on your own image, transparent PNG export cropped to the drawing.
- The metal palette as three colours (shadow / midtone / highlight) plus a banding control, which gives the posterised "comic chrome" from the reference video.

## House style kept (the reference's own UI was not copied)
- The UI is the creative-tool-ui kit (IBM Plex Mono Light, warm greys, frosted floating rail, fill-bar sliders, bottom pill), not the reference's stark black/white Swiss panel with black CTA buttons.
- Overridden reference defaults: black primary buttons → grey muted primary; uppercase bold display title → small brand label.

## How it renders
Strokes are stored as raw samples (x, y, pressure, time, tilt). At build time each sample becomes a gaussian stamp in a half-float field: R = summed density, G = density-weighted radius. The surface is where R > 1; height = local radius × sqrt profile, so a lone line is a round rope and crossings bulge. Merge sets the peak/threshold ratio (longer tails fuse more). A composite shader lights the field: glaze (wrap diffuse, glaze break on thin edges, iron speckle, lacquer highlight) or metal (reflection of a studio environment mapped through the three-colour palette).

## Matching the references (round 2)
The first pass looked like a Photoshop bevel-and-emboss with a drop shadow. Matched against the reference images in `dev/lab.js` (`index.html?lab=metal` / `?lab=ceramic`: the reference stroke hand-traced and overlaid, Ours / Ref / Split):
- No drop shadows by default. The references carry depth in the material only (Shadow slider still there, at 0).
- Height is a bevel profile with an Edge radius: lone lines stay round, pools and merges flatten like liquid.
- Metal, from pixel samples of the reference: dark grainy top (~0.39), cool grey bevel that brightens toward the outer edge on the side away from the light, a glint right at the top/bevel boundary on the lit side (a long softbox, so it runs along the whole edge), and a crisp per-pixel dither on that boundary. Top / Edge tone sliders replace the old fixed environment.
- Ceramic: smooth satin, flat-ish top, soft broad sheen, deeper shadow side, very gentle lumps; the crisp glint only on glossy glazes.
- Speed curve rebalanced so a relaxed pace gives full width; slow swells, fast thins. Width wobble at the reference's wavelength.

## Input
- Apple Pencil / tablets: pressure, tilt (altitude), coalesced samples, hover ring. Once a Pencil is seen, fingers only navigate; broad contacts are ignored as palms.
- Force Touch trackpad: real pressure via Safari's `webkitmouseforcechanged`.
- Mouse: no sensor, so speed and dwell stand in (slow = thicker, holding still pools a drop).
- iPad gestures: two-finger tap undo, three-finger tap redo (in 2D and 3D), pinch to zoom.

## Stone (round 3): Comet Pit and Obsidian
After two of Illustrator's 3D and Materials Substance stones, *Comet Pit Surface* and *Ominous Obsidian*. A third brush, **Stone**, with one procedural shader. Comet Pit is its first preset (plus Ketchup, a glossy red that replaced Obsidian, and Pumice, Moon, Basalt, Meteorite), so the pill gains one button rather than two.
- The relief sits on top of the existing inflate: every layer returns height and its analytic gradient in doc px, added straight onto the inflate's normal (no extra texture taps).
- **Pits:** three octaves of craters (big, mid, pores), each a steep-walled bowl with a raised lip, on a lightly warped lattice so the rims come out lumpy. Floors darken (cavity), and craters bite into the silhouette.
- **Facets:** conchoidal chips. Each Voronoi cell is a gently dished plane with its own tilt, so whole facets flash at once, with faint struck-flint rings. A stretched metric gives elongated chips.
- **Grit:** fine fbm pocking with granular light/dark flecks. **Scale** sizes everything; **Relief** sets depth.
- **Finish:** Lambert body plus a small studio (softbox, long strip, faint card, dark floor) through Fresnel. Gloss sharpens and strengthens it; the dark floor keeps steep walls black on glossy stone.
- GPU gotchas: lattice features use an integer hash, because a float hash of `cell + offset + seed` gets reassociated by Metal's fast-math and clips craters along cell lines. The facet search is 5×5 with a stretch-only metric (≤1.6), for the same reason.
- Source material: Adobe's `.sbsar` files and previews are copied into `dev/materials/` (gitignored, not ours to redistribute). Next: bake their maps in Substance 3D Player, add the Illustrator reference renders to `dev/ref/`, and match in the lab (`?lab=comet` / `?lab=obsidian`).

## Sessions and the floating panel (round 4)
- **Sessions:** every drawing is a session in IndexedDB. The `meta` store holds name, dates, stroke count and a 360px PNG thumbnail; `docs` holds raw strokes plus params, with the background photo as a Blob (it now survives reloads). localStorage keeps only prefs and the open session's id.
- Autosave runs 600ms after each change, plus immediately when the app is hidden. Writes are chained, so switching sessions never interleaves with a save. Thumbnails re-render 1.5s after a save and on open, using the export renderer (`renderCanvas`).
- **Sessions tab:** rename the open session (ghost input), New session, a 2-up thumbnail grid (tap to open; × on hover, or on the open card on touch), and delete with Undo (no confirm). Backup: Save to Files / Open file as `.json`, with the photo inlined.
- Each record stores `v` (format) and `renderer` (shader generation, 3 = stone). Saved sessions re-render with the current shaders by design; `renderer` is there in case an old look ever needs keeping.
- **Migration:** the single localStorage drawing from v1 becomes "Session 1". Prefs aren't rewritten until it's safely in IndexedDB. v1 prefs also take the new shared brush defaults once.
- **Undo history** is per visit and resets when switching sessions.
- **Brush defaults** are now shared by all three brushes (size 37, pressure .84, speed .15, tilt .33, merge .28, pooling .54, wobble .31, smoothing .92, drop ends). Stone starts at Volume 1.75 / Edge 11 (2.29 / 54 since Round 33).
- **Panel:** it floats over the artboard instead of pushing it aside, as see-through frosted glass (38% wash, blur 16). Legibility comes from the backdrop filter (contrast .78, brightness 1.1), darker inks inside the panel and a faint light halo, rather than an opaque fill. Slider tracks are faint frost and the filled part is the bright chip.
- **Adaptive glass:** when what's behind the panel is dark (the board tone, or a photo's average, weighted by how much of the panel the board covers), it switches to smoky dark glass with light text, as in the user's reference.
- **Touch:** palm rejection after Pencil use now needs a contact wider than 90px (it was 44, and Safari reports fingertips at around 40–60px, which silently ate pinches and two-finger taps). The corner readout shows the last touch size, for checking on the iPad.

## Round 5
- **Metal is retired from the pill** (and from B's cycle) until a better metal is built. Its shader and presets stay, so Metal layers in saved sessions still render and stay editable. The first-run demo uses Stone instead.
- **A material chip stays lit after its values are tuned** (the preset name is no longer cleared on edit).
- **Tenmoku retuned:** #111400, Gloss 1, Shine .81, Break .70, Speckle 0, Grain .56. Every slip preset now sets Shine, so switching presets never inherits it.
- **Layer rename:** tap the name of a layer twice (or double-click it) to edit it in place. Enter or tapping away saves, Escape cancels, and it's undoable. Our own tap timing is used because iPad Safari doesn't reliably fire `dblclick`.
- **Session thumbnails** are absolutely positioned inside their 4:3 box. Safari doesn't resolve a % height inside `aspect-ratio`, so a tall drawing's thumbnail grew its card down the panel.

## Round 6: 3D view and model export
- **3D** is a fourth tool in the pill (key `3`). The board glides from its 2D place into a tilted slab and back. At zero tilt the camera puts it exactly where the 2D board sat, so entering and leaving are one continuous move (house expo easing, 850 / 650 ms).
- **Turning:** drag or scroll turns it (±77°), a flick drifts and settles, pinch / ⌘-scroll zooms, two fingers or right-drag / Space-drag move it. The zoom bar's −/+/Fit drive the camera, and Fit returns to the starting angle.
- **Rendering:** each layer is a ~512-cell grid lifted by its own height × Depth, standing on the summed heights of the layers below it (a half-float stack texture). It uses the same material shader as 2D with the real view direction, so gloss and reflections slide as it turns. The light stays fixed in the room while the drawing turns under it. A depth pre-pass from the solid part, then a blended colour pass, keeps soft edges without holes. 4× MSAA, resolved onto the canvas. The board is a slab whose top is the background exactly as in 2D.
- **Geometry height ≠ shading height.** The shading bevel meets the board with a vertical wall, which a grid can't follow: a comb appeared along every tilted stroke. The mesh uses `Hg`, the same form with a finite-slope wall that carries on *below* the board outside the stroke (signed distance), so each triangle crosses zero right at the silhouette.
- **Depth** (1–3×, default 3×) lives in the View tab (Brush becomes View in 3D). It's a view setting, not an undo step.
- **Model export:** STL is a closed, outward-wound tile 120 mm wide with a 3 mm base (for slicers). GLB carries the 2D render as an unlit texture (KHR_materials_unlit), with darker walls via vertex colour; on a Clear board it's the relief alone with an alpha mask. Both read heights back from the GPU (16 bits packed in RGBA8 per layer, summed) and use the current Depth. The export button saves a PNG of the 3D view while in 3D.
- **Phones:** below 440 px the pill's tools are icons only, so four tools plus undo/redo fit.
- Not in the mesh yet: Stone's pits and facets are in the shading only, not the geometry (STL prints them smooth).

## Round 7: solid texture, canvas toggle, a back side
- **Canvas** toggle in the View tab. Off, each stroke gets its mirrored underside and becomes a whole object; the turn (left/right) now goes all the way round in both modes, and the board has a back face.
- **Solid texture in 3D.** The stone relief (craters, chips, grit) and the slip's speckle, lumps and grain are evaluated at the surface's 3D position instead of the drawing's 2D position, so walls, tops and the back are textured alike (the 2D version smeared straight down steep walls like a slit-scan). Craters are spherical bowls in a 3D lattice: a surface passing through one shows a pit of that size. 2D is unchanged; the 3D path is a `MESH` define in the same shader.
- **Lighting in the room's frame:** normals and bumps are turned into camera space, so whichever side faces you is lit and ambient-shaded the way the front is in 2D. Shading uses the round bevel (its normal lies flat at the rim), so the two halves read as one rounded body rather than meeting at a crease.
- Strokes that run off the board close at its edge instead of showing a hollow end. Crater "bite" is off in 3D (it punched holes in the tall walls).
- **Depth** is 1–3× (was 1–12×).
- **Speed** (WebKit on an Apple GPU, 1732×2160, 4× MSAA): switching framebuffers mid-pass made the tiled GPU write out and reload the whole multisampled target per layer, ~10 ms each. The layers' height stacks are now built before the 3D pass, depth is laid down for everything before any shading, the grid is ~7 screen px per cell and only covers each layer's rows, and frames render at 60% while the view moves. Default view ~11 ms (canvas on) / ~16 ms (off); zoomed in 20 / 36 ms.
- Exports are unchanged: STL is still the tile; GLB still carries the flat 2D render as its texture.

## Round 8: close-up, canvas toggle by the 3D button, sturdier taps
- **Close-up rendering.** Zoomed past what a whole-board canvas can hold (the field size is capped by memory), the old canvas was a bitmap magnified by CSS, so 200% looked soft and blocky. Now the canvas leaves the board's size and covers the window at the screen's own resolution, and the material shader draws only the part of the board in view (`uView`). The fields keep their resolution; edges, grit, speckle and glints are shaded per screen pixel. Panning and zooming re-shade the view without rebuilding any field, and an eased zoom covers where it starts as well, so the glide never shows a bare edge. At fit (and anywhere the board canvas is already sharp) nothing changes.
- **Canvas toggle** moved from the View tab to a small chip that rises just above the 3D button while 3D is on (key `C`).
- **Taps:** a tap now counts every finger that came down, not just the most held at once, and a three-finger tap gets a little longer (480 ms) and more slack (20 px), since fingers never land or lift quite together. Taps also work in 3D. With nothing to undo or redo, the toast says so, which shows the gesture was read.

## Round 9: lasso and move, turning the board, duplicating layers
- **Off the board is kept.** Strokes have always been stored as raw samples with nothing clipped at the edge, so whatever runs past the board is still there; the board just doesn't show it. The lasso can now bring it back.
- **Lasso** is a tool (key `L`). Circle something and marching ants mark it; drag inside to move it, anywhere, off the board included. With nothing selected, a tap selects everything in scope (including what sits off the board); a tap elsewhere lets go. `⌫` or the bin in its chip deletes, and `Esc` lets go. The chip over the tool sets the scope: **All** visible layers (default) or the active **Layer**.
- **How a move is stored:** as an op on the layer (`{ at, poly, dx, dy, del }`), not by editing strokes. When a layer is built, every stamp of an older stroke that falls inside the lasso shifts (or is dropped, for a delete). Strokes keep every sample, the sliders still retune moved strokes, and undo is the op list. A stamp goes wholly to one side of the lasso, so a cut closes round, like the liquid it is, rather than a knife edge. While one selection is held, further drags refine the same op instead of stacking new ones; each drag is one undo step.
- **A moved piece is laid on top.** What a move took is rebuilt on its own (a fourth field target) and added at the moment of the move. So erasures it carried only cut it, older erasures where it lands don't touch it, and strokes drawn afterwards sit above it. Layers without moves build exactly as before.
- **Turning the board.** Two fingers twist it like paper on a desk. A pinch rarely twists on purpose, so turning only starts past 7° of twist. Within 8° of upright or a quarter turn it holds there exactly, and letting go near one settles onto it. Safari's trackpad twist works too; `R` / `⇧R` step a quarter turn, and Fit returns upright. Drawing, the brush ring, close-up and the lasso all map through the turn (`screenToDoc`). 3D starts from the upright board.
- **Layers:** swipe a row either way past 56 px to duplicate it ("Duplicate" slides in behind the row); there's also a copy button next to the eye. The copy sits above its twin and comes up selected with the lasso, so the next drag moves only the copy.
- **Colour fields:** a typed hex applies as soon as it's complete, not when the field loses focus, and a native picker closed without a `change` event no longer leaves its edit open. The first tap after using the native picker can still be swallowed by the browser (Chromium's popup, iPad's popover).

## Round 10: the code in pieces
Nothing changed in how the tool looks or works. `index.html` had grown to 3,200 lines, so its code now
lives in `src/`: the markup in `src/page.html`, the styles in seven files, and the app in eighteen, cut at
the section banners it already had. `node dev/build.mjs` joins them back into the same single
`index.html`, which still opens by double-click. The first build reproduced the old file byte for byte;
the only change since is line 2, which says the file is built. `ARCHITECTURE.md` says which file owns
what, and `node dev/build.mjs --check` fails if that map or `index.html` falls out of date.

## Round 11: hold to snap
- **Hold the pen still** for half a second (within 6 screen px) and the stroke so far becomes a shape, like Procreate's QuickShape: nearly straight → a **line**, an even bend → an **arc**, a loop that came round on itself → a **circle**. Anything else (a V, a squiggle, an ellipse) is left alone and pools as before. A small toast names the shape, and the hand-drawn stroke slides into it over 180 ms.
- **Adjust before lifting.** A line's end follows the pen and settles onto 45° steps of the screen when within 3° (of the screen, so it still works on a turned board). An arc keeps its bend while its end moves. A circle grows and turns about its centre.
- **It keeps the hand's weight.** Each sample keeps its pressure, time and tilt, placed by how far along the stroke it came, so a line that was pressed harder at one end still swells there. The samples taken during the hold are dropped, so the end doesn't pool. Snapped strokes skip smoothing (it would cut inside an arc), and a circle drops its last stamp where it would sit on its first, so there's no heavy spot at the seam.
- **Off switch:** Brush tab → Shapes → *Hold to snap*, for when you want a still pen to pool on a straight-ish stroke.


## Round 12: Clay, and a light for the whole board (1 Nov 2026)
Aim (her references: plasticine reliefs photographed on green paper): one colour of clay, one colour of
paper, both textured, with real dimension: "not pressed by a flat surface or placed on a flatbed scanner".
- **Clay brush.** Round all the way over (Edge past any radius, so wide strokes never flatten into a plateau),
  matte to waxy (Sheen), hand-worked lumps and tooth (Texture), light that soaks in at the terminator and turns
  the shadow side a deep saturated colour (Glow). Seven presets after the references.
- **The board has one light** (Canvas → Light: Direction, Height, Softness, Fill), kept with the drawing.
  Clay is lit only by it: a warm key, a cooler sky, and bounce from whatever is around (green paper greens the
  clay's lower walls; red clay warms the paper beside it). Everything is divided by what open flat paper
  receives, so a lit top and open paper show exactly the colours picked.
- **Why it looked pressed flat:** a snake of clay on paper is a whole cylinder. The heights held only its
  visible upper half, so its shadow barely left its own outline. The scene now stands clay on its hidden lower
  half (one radius), which is what gives the long soft shadows and the dark crease where it meets the paper.
- **Real shadows** (32-scene-light.js, FS_SCENE / FS_LIGHT / SCENE_GLSL in shaders.js). Three buffers at half
  the field's resolution: every layer's surface, the colours of what's there, and the key light that gets
  through. Shadows march over the heights toward the light; the ray's closest pass over anything in the way,
  over its distance, is the penumbra, so they're sharp where they touch and soft further out. Occlusion
  (contact shading) is read where it's needed from blurred heights. Rebuilt only when something it depends on
  changes; panning costs nothing. Measured against the reference photo: tube from 236 (pink sheen) down to 55
  at the contact, shadow on the paper about half the paper's brightness.
- **Layers drape.** A layer stands on the layers below blurred over about its own radius, and its normals tilt
  by that slope, so a snake laid across another climbs over it and down instead of stepping off a cliff.
- **Bugs fought (all from the half-res buffers meeting full-res outlines):** a jagged dark fringe where a
  stroke's rim read the paper's shadow (each point now reads only light-buffer texels at its own height); a flat
  dark band hugging every outline (contact shading clipped to its floor; now eased, never clipped); dotted
  dark specks on lit edges (paper texels tucked into the outline's half-res staircase shadowed themselves on
  the stroke beside them; paper rays start a texel and a half out). Her words: "not a fan of the harsh darker
  outline along the edges of the brush".
- **Paper:** Plain / Paper / Folded under the background swatches (new swatch: Sage). Formation, fibres, tooth
  the light rakes across, a gentle cockle; Folded adds a valley and a ridge with the panels tilted a little.
- **Shadows in preview** turns the cast shadows off on screen for a slower iPad; contact shading stays and
  exports always include them. A transparent export keeps the shadows as darkness.
- **Older drawings** open with the light off and plain paper, and render exactly as before (checked pixel for
  pixel against the previous build). With the light on, slip and stone keep their own shading, turn with the
  board's light and are darkened where the scene blocks it; their old per-layer Shadow slider steps aside.
- Not yet: the 3D view gets the occlusion but not cast shadows (its light turns with the room), and its slab
  shows plain paper. Black velvet held off on purpose.

## Round 13: iPad fixes (1 Nov 2026)
From her iPad photo and notes:
- **Folded paper lit in one quarter only, flat shadow elsewhere.** `tanh` of a large argument is computed as
  exp(2x)/exp(2x) on Apple GPUs and overflows to NaN, so every quarter where the fold offset was positive
  went dark. The argument is clamped first. Chromium on the Mac never showed it.
- **Holes in wedge shapes.** A wedge's ends are hair-thin stamps; where they sat inside a pooled blob, the
  blob's radius (a density-weighted average, G/R) was dragged down by the many thin stamps, and its height dipped
  into a pair of pits. The field now also holds density × radius² (B), and the radius is B/G, weighted towards the
  fat stamps. Elsewhere it reads as before.
- **"Constantly recentres, extremely twitchy."** At fit and below the board snapped to the centre on every
  move, and zoomed in it had a tight margin, so pans and pinches fought the clamp. It now moves freely at any
  zoom until only 96 px of it is left on screen. Her call: "a snap bias for recentring, but I don't need the
  canvas constantly recentred": letting go within 28 px and 7% of fit settles onto it, like the quarter-turn snap.
- **A palm flipped the board upside down.** Before the Pencil had touched the screen, a palm counted as fingers;
  its contact points sit close together and can trade places, which reads as a 180° twist. Broad contacts (over
  90 px) are now ignored from the start; a twist is read only from exactly two fingers at least 110 px apart, and a
  jump of more than ~25° between two events is dropped. Contacts closer than 60 px don't pinch either.

## Round 14: piping (1 Nov 2026)
Her words: "pressing for a long while creates a flattened appearance at that spot. I want it to feel like cake
piping: pressing for longer just adds to the rounded bulbous feeling, not terraced flattened ridges."
- **Why it went flat:** where material piled up past a lone bead's peak (a held pen's pool on top of the line),
  the height clamped at the bead's radius (a flat top), and the bulge on top stopped at a second limit (a crease
  ring). The hand's drift while holding also kept starting new, smaller pools beside the first, so the flats
  stacked into terraces.
- **Clay pipes now** (`dome()` in shaders.js): past the bead's peak, its curve carries on into a taller rounded
  dome whose slope where it starts matches the bead's, so there's no crease, and which eases towards more height
  rather than stopping, so there's no flat. While the pen is held, the pool keeps getting material: it swells
  wider (radius growth that slows but doesn't stop, over ~8 s) and taller. Drift within 40% of the brush radius
  keeps feeding the same pool. Measured across a 3 s hold: `35 43 50 52 50 43 35` where it was `33 40 42 42 42 40 33`.
- **Bulge** (Surface → Form, clay only) sets how far material can pile up; 0 gives back the old flat puddle.
  Clay's default Pooling went from .3 to .8 so a hold shows. Slip, stone and metal are unchanged.

## Round 15: depth and round sides in 3D (1 Nov 2026)
- **Depth** now runs 0.3× to 1.2× and starts at 1× (her preference), where it ran 1× to 3×. Saved depths
  above 1.2 come back as 1.2.
- **Pointed sides off the canvas.** With the canvas off each stroke is two mirrored halves. The mesh used a
  gentler wall than the shading (to keep a steep wall from cutting a sawtooth outline across the grid), so the
  halves met at an angle: a lens-shaped, pointed side. Now the grid vertex nearest each outline is moved onto it
  at height zero (along the field's gradient), and the halves use the same round profile as the shading, so
  they meet vertically. Vertices outside lie flat on the seam, the cut follows the snapped mesh (with a third
  of a cell of slack, since its straight edges run a little past a curving outline), and that sliver is shaded
  as the side. On the canvas nothing changed. Left: a faint stitched seam where the outline curves tightest
  (stroke ends), and a slight grid-scale waver when zoomed far in.

## Round 16: v2, a UI overhaul with Flatten and Roll (4 Dec 2026)
Her brief: an Apple / Josh Puckett / Emil Kowalski feel, no monospace, separate Flatten and Roll tools, tools
tuned for a mouse on a computer (not too intense, not dull) rather than for Pencil pressure, Clay and Stone kept
as the brushes, and a layout where the next thing you'd press is always near the last.
- **Type.** The system font (SF Pro on a Mac) at 13px everywhere you read or press, 12px for secondary text and
  group labels, 11px for the corner readout. Sentence case, no tracked capitals. Numbers are tabular figures of
  the same face. IBM Plex Mono is gone (the Google Fonts link with it), which overrides the creative-tool-ui
  kit noted at the top of this file. Neutral greys replace the warm ones; buttons, fields and segments are pills.
- **The dock** (bottom centre) is ordered by intent: a material (Clay, Stone) | the hands that shape it
  (Flatten, Roll, Erase) | moving and looking (Select, 3D) | undo, redo. Slip leaves the dock as Metal did; Slip
  layers still render, and selecting one shows its presets in the inspector.
- **The context bar** sits right above the dock and changes with the tool, so the next press is a few pixels
  away: a brush shows its presets as balls, any colour, Size and Adjust (which opens the inspector at Brush);
  Flatten and Roll show Size, Strength and the layer they act on (a chip that opens Layers); Erase its size and
  layer; Select the scope and Delete; 3D the Canvas toggle, Depth, STL and GLB. It glides to its new width and
  fades in with a 2px blur when the tool changes by pointer, and doesn't animate at all for a key press.
- **The inspector** has four tabs: Brush (the active layer's material first: colour and finish, form; then
  stroke, flow and ends, mirror and snap folded away), Layers, Board (size, paper, light, keys) and Files (the
  drawings as image-first cards). Folded groups remember their state. It sits under the top bar, so the button
  that opens it never moves, and with it open Fit frames the board in the space beside it (zoomed or panned, art
  still slides under the glass, as in round 4).
- **The top bar:** a Files button and the drawing's name (it reads as a title and is a field when pressed) on
  the left; zoom, draw on an image, **Export** (the one primary button, its options in a popover that grows from
  it: PNG with scale, transparent, crop; or a PNG of the 3D view; and STL / GLB) and the inspector on the right.
- **Flatten** presses material down: lower, a little wider, with a flat top, like a thumb on a ball of clay.
  **Roll** rolls it between the palms: slimmer and taller, round all the way over. Both are strokes on the layer
  like the eraser's (`st.mod`, with their own size and strength), so they're undoable and every slider still
  retunes the material they touched. Going over it again presses further; holding still presses deeper.
  - How: the field gains a fourth channel, density × form (.5 as drawn). A Flatten or Roll stroke lays a soft
    mask and `FS_MOD` reshapes what's under it: below the ridge it bends the density with a power curve that
    keeps the ridge and moves only the outline (width × 1/√p), and it pulls form towards 0 (flat) or 1 (round).
    The height reads form as a bevel: flattened, the bevel shrinks to as little as 22% for a low, flat top;
    rolled, it grows to the full radius. Material drawn later mixes in at its own weight, so fresh clay on top
    of flattened clay is round again.
  - Measured on a 30px clay rope, at full strength: Flatten 15 → 8 → 5 high and 30 → 37 → 43 wide over two
    passes; Roll 15 → 17 → 20 high and 30 → 23 → 17 wide. Roll after Flatten brings it back. Strength starts at
    60%, since one pass at 50% barely showed.
  - In 3D and export, the board-edge closure used to cap every height at the Edge bevel, which hid Roll on
    stone (Edge 11). The cap is now the larger of Edge and the rolled bevel, so nothing that was there before
    changes.
- **Mouse feel** (new strokes only, marked `st.m`; older strokes build exactly as before). A mouse has no
  pressure, so speed stands in for it at half the brush's Pressure setting: slow to brisk now swings the width
  about 26% where it swung 7%, which read as a flat ribbon. Strokes land a little thinner over the first 90 ms,
  as a pen does. Pooling waits for 170 ms of stillness (was 90) and grows a third slower: a mouse hesitates at
  every corner, and each of those had been leaving a blob.
- **Keys:** F Flatten, R Roll (turning the board moved to T / ⇧T), E Erase, L Select, B next brush, 3 for 3D,
  [ ] size for whichever tool is in hand.
- **Checked:** the previous build and this one render the same drawing pixel for pixel (0 of 7.68M channels
  differ, with shadows on and off); STL watertight and outward with Flatten and Roll strokes in it; GLB valid;
  3D 6.6 ms at the default view, 15.8 ms zoomed in, on the Mac.

## Round 17: no edges (4 Dec 2026)

The board stopped being a sheet on a desk. The drawing still has a size (it's what exports, at least 1600×1200),
but on screen there's no edge to it: everything the panel, dock and top bar don't cover is paper.

- **Cover, not contain.** The stage is the whole window and the board is laid out to cover it, centred, so a
  4:3 drawing in a 16:10 window loses a little top and bottom. Fit means "covering", and it's the furthest
  out the view goes. This replaces round 4's floating artboard and the round-16 rule that shrank the stage
  beside the open inspector; the panel and dock now float over the drawing.
- **The clamp keeps the window covered.** Zoom stops at the cover, pans stop at the board's ends, and a turn
  zooms in just enough to keep the corners filled (`zMin(r)`: the window's extent along the turned board's
  axes). The clamp works on the window's centre in the board's own frame, so it's exact at any angle. The
  zoom last asked for is kept (`view.zw`), so turning back upright gives it back instead of staying zoomed in.
  Scrolling pans at every zoom now, since there's always more board than window except at fit.
- **The page is the paper.** Open paper renders as exactly the board colour (the lit background divides by
  the open light), so the page behind the board takes that colour (`paintPage`), or a photo's average, or the
  checker for a clear board. A glide mid-turn or the way into 3D, which can briefly uncover the window, shows
  no seam. No shadow or radius on the board any more.
- **Words on the paper follow its tone.** The drawing's name, its size line and the empty hint now sit on the
  drawing itself, so on dark paper they turn light. The inspector's glass is simply the board's tone.
- **New drawings take the window's shape**, at least 1600 on the long side and 1200 on the short
  (1440×900 → 1920×1200). The Board → Size picker is gone; a photo still sets the size to its own. The test
  demo stays 1600×1200.
- **3D: a floor that never ends.** The slab lost its sides; the frame is cleared to the page colour, and the
  board's top face is that colour too, so the relief stands on flat ground to the horizon. No drop shadow on
  the canvas. Only a photo shows its edges, being a picture. 3D opens on zoom .8 of the whole drawing as it
  would fit the window, rather than of the (larger) covering board. The printed base (`SLAB`) is export-only.
- **Checked:** at 1440×900 and 1024×768 the window's corners land exactly on the board's edges at fit, after
  a quarter turn (zoom 1.33) and back (zoom 1), and panned into a corner; zooming out stops at fit; a mouse
  stroke lands where the pointer is; close-up still kicks in at 400%. The 2D render path is untouched.
  STL watertight and outward, GLB valid. 3D at 1440×900 (2880×1800 px): 10.4 ms at zoom .5, 22 ms at 1.4
  with the canvas on: a covering window is simply more relief in view.

## Round 18: clay that rounds out (4 Dec 2026)

Reference: orse.ooo's red clay on folded green paper, where every held blob and leaf has real dimension.
A long press with clay used to end as a broad disc with a flat top, as if pressed under glass.

- **Why it flattened.** Clay's height past a lone bead's ridge came from `dome()`, which eased towards a
  ceiling (Bulge radii above the bead). A held pool is one big gaussian of piled density, so most of it sat
  at that ceiling: a plateau. The pool also kept spreading for 8 s, so it got wider while its height stalled.
- **The dome now keeps the bead's own curve.** A lone bead is `B·sqrt(1 + u)` with `u = ln(R/uA)/lnA`; past the
  ridge it carries on as `B·sqrt(1 + u + 0.8·Bulge·u²)`. Same slope at the joint (no crease), and since `u`
  falls with the square of the distance across a gaussian pool, the top is round all the way over.
- **A held pool rounds out and stops** (the user's call: a limit to how far each dome expands). Its radius and
  weight now approach a limit, `1 − e^(−t/1.4 s)`, instead of growing with t^0.7 for 8 s: about 2.3× the
  line's radius, reached by ~4 s. Measured at size 30: 1.5 s → 64 px tall, 4 s → 82, 8 s and 20 s → 85 tall
  and ~155 px across (was 112 tall and ~190 across at 8 s, flat on top).
- **3D and export.** Clay's board-edge cap now applies only within a bevel's width of the board's edge, so a tall
  mound isn't cut flat at the Edge value in 3D; stone and slip keep their cap exactly. The export's height
  range for clay doubled and the shadow reach accounts for taller clay.
- Existing clay drawings change: their long holds come out smaller and rounder. Stone and slip are untouched.
- Not done yet: a stroke laid over another still fuses into one surface (density adds, height follows it), so
  a scribbled fill is still level on top and crossings rise only ~30%. Real stroke-on-stroke stacking, the way
  orse's branches lie on each other, needs each stroke's height added on top of what's below.
- **Checked:** A/B on the same drawing against the previous dome; STL watertight and outward; GLB valid.


## Round 19: merge or stack, per stroke (4 Dec 2026)

Merging (strokes fuse into one body) and stacking (a stroke lies on top as its own piece, like orse's clay
branches) suit different moments, so each stroke now carries which it does, and either can be changed later.

- **The flag.** A stroke is merged unless it has `stack: true`. Every stroke drawn before this round is merged,
  so old drawings render bit-identically (checked: 2D with and without scene light, and export heights).
- **Piles.** In drawing order, a stacked stroke starts a new pile on top; a merged stroke joins the highest pile
  it touches (pile 0 if none). So what's drawn onto a stacked coil afterwards fuses with that coil, not with what's
  under it. Erase, Flatten and Roll reach every pile begun before them. Touching is tested on thinned stamps in a
  48 px grid, kept per layer and extended as strokes arrive (`pileInfo` in `27-piles.js`).
- **Drawn like layers.** Each pile is a view of its layer (`Object.create(L)` with its own id) drawn over the piles
  before it, everywhere a layer is: 2D compositing, the scene light (each pile stands on the heights below, casts
  and takes shadows), the 3D stack, PNG, STL and GLB. Pile 0 is the layer's own field. The others get fields only
  the size of their part of the board: `uRect` places stamps into that rect, `uFRect` makes `F3` read it (zero
  means the whole board, the old path). In 3D a pile is drawn as 16×16-cell patches over its part, skipping
  patches none of its stamps reach, and its stack height is a copy of only that part.
- **3D stacks are cached** until a field, the depth or a layer's form changes, so turning the view doesn't redo
  them; a layer's heights are summed only under the piles above it. This also helps old multi-layer drawings.
- **Controls.** A Merge | Stack switch sits in the brush's context bar; holding ⌥ while drawing flips it for that
  stroke. The Join tool (J, in the dock after Select) shows the stroke under the pointer and offers Unmerge
  (it becomes stacked) or Merge (back into what it touches); a click does it, undoable. Only strokes that touch
  something drawn before them offer either, since one that touches nothing looks the same both ways.
- **Cost.** One stacked pile adds ~1 ms to a 3D frame. 2D compositing with 40 overlapping stacked dabs: 7.9 ms
  (4.3 merged). 3D with 40: moving frames 15 ms canvas on (24 off), the settled full-size frame ~22 ms; 12 piles:
  9.6 ms moving. 3D cost grows with the area the piles cover, since each pile is its own surface.
- **Limits.** Which pile a stroke joins is decided when it's placed; moving it later (lasso) doesn't re-join it.
  The grey specks along rims with the canvas off are the existing seam, on merged strokes too.
- **Checked:** stacking in 2D, 3D (canvas on and off) and export; live preview matches the committed result for
  stacked, merged-into-a-pile and erase strokes; Join and the switch with real pointer input; undo and redo;
  lasso moves; STL watertight and outward; GLB valid.

## Round 20: a held pen stays smooth (4 Dec 2026)

Holding the pen still on a computer made the cursor and everything else stutter. With scene light on, a held
stroke ran at 20–30 fps on the demo board (frame gaps p50 33 ms, p90 50 ms), and much worse on boards with many
layers. The CPU side was tiny (~0.4 ms); the GPU was redoing the whole board every frame for a change the size
of a brush. Every frame now redoes only the box the stroke has reached, and the result is bit-identical to a
full redraw (checked mid-stroke, pixel for pixel, for clay, stone, stack, merge-into-a-pile, erase, a long drag,
drawing under other layers, shadows off, and the zoomed close-up).

- **The live field** (`renderLive`): after a stroke's first frame, T.live and the mask targets are redrawn only
  inside `liveBox`, the stamps' reach so far. `liveFrom` says what T.live was laid from; when that changes (another
  pile, a rebuild, a resize) the frame is drawn whole.
- **The scene light** (`sceneRedo`): the first frame keeps the heights and colours as they stood under the drawn
  view (`sceneKeep`). Later frames lay that back over the box, grown by twice the widest blur a base reads, and
  add the views from the drawn one up there alone. The light is redone in the box plus a shadow's reach away
  from the light. Views above with no material near the box are skipped: they would lay nothing there, and the
  composite only reads a layer's base where it has material.
- **Mip levels** (`mipBox`): each view regenerated the full mip chain of the heights (~1.2 ms a view). Inside the
  redo, only the part of each level the box reaches is redone, with a bilinear read at each texel's centre, which
  matches this GPU's `generateMipmap` bit for bit (odd sizes too, checked on both buffers).
- **The screen** (`compositeScreen`): composited into `SCR` and copied to the canvas, so a frame can redraw only
  the stroke's box (grown by a layer's bevel and drop-shadow reach) and the box the light changed. A changed
  view, setting or full scene rebuild draws the frame whole.
- **Now:** demo board, held 3 s: p50 16.7 ms, max 17.7 ms with shadows on or off. 13 layers, held on the bottom
  one: GPU ~12–14 ms a frame (was ~80), p50 16.7 ms. The redo costs ~1 ms per layer whose material overlaps the
  stroke, since each pass still loads and stores the whole buffer on Apple GPUs.
- **Still whole:** the first frame of a stroke and the frame after it ends (the scene is rebuilt once at each),
  so a press and a release can each drop a frame on a heavy board.

## Round 21: zoom out to the whole drawing, crop marks at its corners (6 Dec 2026)

Round 17 stopped zooming out at the cover, so a drawing shaped unlike the window (a 1600×1200 one on a wide
screen stopped at ~139%) could never be seen whole: its top and bottom stayed off-screen.

- **Zoom out goes to the whole drawing**, turned as it is, with a 36 px margin (`zMin`, `CROP_ROOM`). Fit is
  still the cover. Past it the page carries on in the board's colour (`paintPage`), so there's more paper
  rather than a sheet on a desk. A turn no longer zooms in to hide the corners.
- **Crop marks** say where the drawing ends: each edge carried on past its corner as a hairline, 6 px out and
  18 px long on screen at any zoom, like a print's trim marks (`drawCrop`, an SVG in the board so it glides and
  turns with it). Ink at .32 on light paper, white at .4 on dark. Hidden in 3D, never exported. At the cover
  they sit just outside the window, so they only appear once zoomed out.
- Strokes still end at the drawing's edge: one started on the paper beyond is cut flat there.
- **Layers:** the button reads "New layer". It still takes the brush in use.
- **Checked** at 1500×800 with the 1600×1200 demo: zoom out stops at 61% with all four marks on screen (94% at
  the cover before), a 22.5° turn, dark paper, 3D and back.
- **Turn a layer's material.** The dock's Clay and Stone are what the layer you're on is made of: picking one
  turns it (`turnLayer`), and a layer of the other material comes from New layer. (They used to jump to, or start,
  a layer of that material, which read as the switch doing nothing.) The
  strokes and their shape settings (GEOM, clay's Bulge included, kept though stone shows no slider for it) carry
  over, so every outline stays put: the field is bit-identical either way. Look and form (colour, finish,
  volume, edge) come from what the layer last was in that material, or else that material's current settings.
  The settings it leaves are kept on the layer (`L.alt`, saved with the drawing), so turning back is exact
  (checked: same params, same screen). Undoable. A default name follows the material ("Clay" → "Stone 2").
- **Shadows no longer jump at pen-down and release.** While drawing, the shadow march used 24 steps instead of
  40, so every shadow on screen shifted when a stroke began and shifted back when it ended; it showed most with
  Flatten and Roll, which reshape what's already lit. It now uses 40 throughout: the light is redone only in
  the stroke's box (Round 20), so it costs nothing measurable. Live and committed now match pixel for pixel
  with shadows on, and Flatten/Roll held or dragged run at p50 16.7 ms, p90 under 18 ms.

## Round 22: joins that don't show (6 Dec 2026)

Erasing a gap and drawing across it, or carrying a line on from where it ended, left a lump or a crease at
every joint (density up to 2.2× the body). Strokes add, so a new end laid its whole weight, and its drop bead, on
clay that was already there, and the old end kept its bead too. Fixed in the joins themselves, with no Smooth
tool.

- **A stroke adds only what's missing.** At pen-down the layer's fields are read back once at quarter size
  (`joinSnap`). Along the first stretch of each end the stroke samples the clay under it and stores, every 2 px,
  the weight still to add, 1 − R/A (`st.jw0` / `jw1`). The stroke lays that weight, sharpened by its own stamps'
  blur, so the two sum flat for any edge: a tube's end, an eraser's soft cut, or a thin half-erased stretch. A
  single fixed ramp (the first try) worked for tube ends and failed on erased edges, which fade far more gently.
  Where both ends' samples cover the same clay it counts once (min, not product).
- **An end that runs on from another stroke's end takes that end's bead away** (`st.jb0` / `jb1`: which stroke,
  which end). The bead is rebuilt from that stroke as it stands and subtracted, so the two cancel exactly.
- **Starting just past an old end** (a gap up to ~1.2 radii) lays the tube across the gap from that end's last
  stamp, in place of both beads (`st.jg0` / `jg1`). A mouse stroke's thin first 90 ms is skipped at a joining end.
- **Unchanged:** strokes drawn along the middle of a line (building up), stacked strokes, masks and mirrored
  strokes don't join. Strokes saved before this have none of these keys and build exactly as before.
- **Checked** (clay, size 30, body 3.93): continuing at, 10, 20 and 40 px before, and 2 to 15 px past an old end,
  ending into one, erase-and-fill twice and erase-and-continue all stay within 3.4–4.5 (before: 5.3–8.8). A full
  rebuild matches the committed field bit for bit.

## Round 23: drawing over clay smooths it (6 Dec 2026)

Drawing over a joint to tidy it laid a second full stroke on top, so every pass made it more bulbous.

- **A merged stroke that runs mostly over clay (60% of its length or more) and never leaves it at either end
  levels instead of adding** (`st.lv`, decided from the pen-down read-back like the joins). Its stamps are drawn
  on their own, and under them the clay is blurred by about the stroke's radius (`FS_BLUR`, two passes) where the
  stroke covers it. The two then meet as a smooth max (`FS_LEVEL`): creases and hollows fill up to the stroke,
  ridges and lumps soften, and nothing ends up thicker than the thicker of the two. It's laid over like an
  eraser stroke (`levelInto` via `maskInto`), in order, worked only inside the stroke's box: three passes there
  plus one copy.
- Its ends on clay have no bead, and a mouse stroke starting on clay starts at its early pace, not at rest, so it
  neither swells nor tapers there. The same goes for joining ends (Round 22).
- A stroke that starts or ends on clay and then leaves it still joins (Round 22). Crossing a line still fuses
  by adding, as before. A pass over the middle of a line, back along it from its end, over a joint, or the same
  line twice: centre density 3.8–4.1 (body 3.93; before, up to 2×), width within the line's own ±3 px.
- Big pools a thinner stroke passes over get a soft groove where it covered them, like a finger run across a ball.
- Stack mode lays each stroke on top as its own piece, so a rim shows where each one starts. Levelling only works
  within merged clay.

## Round 24: erase an end, draw on, no joint (6 Dec 2026)

Her joints came from Merge: erase the end of a line, then draw on again from the cut. Round 22's fade measured
the clay along the stroke's centre and brought the stroke in as that clay gave out. Along the centre the sum came
out flat, but an eraser cuts a curved face, so off the centre the two didn't add up and the joint showed as a
ring. The new stroke also had its own width, so the line stepped in or out where it took over.

- **A stroke that carries straight on from a cut is laid whole and meets the old line per pixel** (`st.lv = 2`).
  It's the levelling path without the blur: drawn on its own, then laid over like an eraser stroke, the higher of
  the two winning (`FS_LEVEL` with `uJoin`). The max is soft: each side is weighted by exp(30 R/A), so two equal
  heights stay that height (no bulge where they overlap) and a crease where one rises past the other rounds off.
- It reaches back behind its first point along the old line (`backHold`, path in `st.jp0` / `jp1`): the trace
  re-centres on the old line's ridge every 2 px and turns with it (up to 40 degrees), past the cut's face to where
  the clay stops rising (an eraser thins it well behind its edge), then 2.5 sigma more, so its own rounded start
  is buried in full clay before the clay under it gives out. The first version only looked straight back, so a
  hand-drawn line (curved, at an angle, or a few px off) failed the test and fell back to the fade: still a joint.
- An end a few px to one side of the old line is eased onto its axis over five radii (`st.jo0` / `jo1`), so the
  line carries on instead of stepping beside it.
- At the stroke's last point the reach-back carries on from the walk's last stamp, not from the end point, so
  there's no gap of up to two stamps (which showed as a pinch when drawing toward the cut).
- It starts at the old line's width there, read off the same pen-down snapshot (`st.jr0` / `jr1`, where the
  field crosses 1 either side), and eases into its own over five radii.
- Only for ends that run on from clay behind them, with no old bead there. An end onto another line's untouched
  end, or into the side of a line, keeps Round 22's fade.
- Checked: start at the cut, inside it, 10 px past it, a tap-erased end, a curved line, 10 degrees off, 5 and 8 px
  to one side, drawing toward the cut, and filling an erased gap. Centre density and curvature
  along the line match a line drawn in one go; commit and rebuild match.

## Round 25: zoom out further (6 Dec 2026)

- Zoom out now goes on past the whole drawing to a quarter of that size (`ZOOM_OUT` in `zMin`), on more paper,
  with the crop marks still at its corners. The zoom menu gains 25% where it fits. Fit is still the cover.

## Round 26: Roll and Flatten settle instead of stacking up (7 Dec 2026)
Her words: heavy use of Roll and Flatten on a "u" made it "ultra protrudy and sharp".
- **Why.** Each Roll pass multiplied the stored radius by 1.07 and narrowed the outline by the same power curve
  again, so ten passes left a rope 23 px high and 6 px wide: a thin fin whose ridge was a knife edge. Flatten never
  took the radius back down, so going back and forth between the two kept lifting it.
- **Now** each pass acts in proportion to how far the form can still go (the form channel, .5 as drawn, 1 fully
  rolled, 0 fully flat). The first pass on fresh clay is as strong as before; later ones fade, so going over it
  again and again settles into a round rope (ten passes: 18 high, 18 wide) or a flat pad. Roll on flattened clay,
  or Flatten on rolled, gets the larger share and brings it back.
- Roll's extra height is no longer stored in the radius (where it compounded). `F3` reads it from the form: up to
  22% taller at full Roll. Anything never touched by Roll reads exactly as before.
- Drawings with Roll or Flatten in them rebuild with the new rule, so the "u" calms down on its own.
- `__sm.newLayer` added for checks.

## Round 27: Roll and Flatten without the lag (7 Dec 2026)
Her words: "improve performance so it's more buttery especially for roll flatten latency".
- **Where the time went.** Every frame of a drag redrew everything the stroke had reached since the press, so a
  sweep across the board ended up repainting most of the screen each frame. The screen's margin around it was also
  far too wide (Edge plus a radius: ~200 doc px of clay on every side), and the press and the release each rebuilt
  the whole scene light and screen once, a 30–120 ms hitch at both ends of every stroke.
- **Now each frame redoes only what changed since the last one**: the stamps that differ from last frame's (the
  new samples, the smoothed tail, a pool growing) with their reach (`liveChanged`, 27-piles). The screen's margin
  is what the shader actually reads around a pixel (the drop shadow, when there is one, and a texel for the
  normal). A stroke drawn over clay (levelling) still redoes its whole reach, since its blur spans it.
- **The press** is a part redo too, when the scene and screen were up to date just before it: what lies under the
  drawn layer is laid again on its own (nothing when it's the bottom one) and only the first stamps' box is redone.
- **The release** keeps what the last frame drew, when the stroke commits with the very stamps that frame used
  (`liveAdopt`): the field comes out the same bit for bit, so there's nothing to redraw.
- **Roll and Flatten leave untouched clay exactly as it was.** They used to rewrite every pixel of the layer,
  rounding the last bit of its form, which shifted the shading of the whole layer by a level or two at each pass.
- **Measured** against Round 26 in the same preview pane (1600×1200 board, a 90-step drag, median of three), one
  clay layer with shadows: press 160 → 55 ms, frames p50 22 → 16 and p90 53 → 34 ms, release 54 → 16 ms. Two
  overlapping layers with shadows: p50 41 → 23 ms, release 122 → 20 ms. The pane's timings swing a lot (a GPU that
  idles between drags clocks down); with it warm, a press measured 12–17 ms and a release ~7 ms. Every checked
  frame matches a full redraw pixel for pixel, or within one level in a few pixels with shadows on.
- **Still heavy:** several overlapping layers with shadows on (~20 ms a frame): the layers above blur what they
  stand on over their radius, and a shadow reaches far, so the redone box stays large.
- `__sm.test.busy()` and `__sm.test.drag()` added; `__sm.liveDone` exposed for checks.

## Round 28: Undo without the lag (10 Dec 2026)
Her words: "command z is quite laggy at the moment".
- **Where the time went.** An undo or redo rebuilt every layer's field from its strokes, then the whole scene light
  and the whole screen: on a four-layer board with shadows, 60–80 ms for each ⌘Z, however small the stroke.
- **Only the layers the step changed are rebuilt.** A layer's field is keyed by what it's built from (its stroke
  objects, moves, brush and geometry settings, `fieldKey` in 50-history); one whose key is the same before and
  after keeps its field and its piles.
- **Only the undone stroke's box is redrawn**, when the step changed nothing but some strokes of one layer and the
  scene and screen were up to date just before it (`undoDamage`). It's the press's part redo from Round 27: what lies
  under that layer is laid again, this time only inside the box (`sceneUnder` with a clip), then the box is redone
  from that layer up, and the screen redraws that box and the light's reach from it. Anything else (a colour or
  setting, a deleted layer, a move) still redraws whole, as before.
- **Measured** in the preview pane: a short stroke's undo on four layers with shadows, ~75 → ~20 ms; one layer,
  ~15 → ~10 ms. A stroke across the whole board still redraws half the screen (~40 ms with shadows). Every checked
  frame matches a full redraw, or within one to three levels in a few hundred pixels with shadows on (the part
  redo's shadow mipmaps, as while drawing).
- `__sm.undo`, `redo`, `hist` exposed; `__sm.test.undo({ n, check })` added.

## Round 29: Reference pictures (10 Dec 2026)
Her words: "allow image references to be uploaded, automatically at 50% opacity (adjustable), will be the lowermost
layer (adjustable), toggleable visibility. can adjust size and position".
- **Add reference** (Layers tab, next to New layer) brings in a picture at 50%, at the bottom of the stack, fitted
  inside the part of the board on screen with room round it, and picked, so its frame is already up.
- **In the stack.** A reference's row sits among the layers with the picture as its ball, its opacity beside the
  name, and eye, up, down and delete like any layer. It remembers how many stroke layers are under it (`z`), so
  reordering the layers round it, or adding one on top, leaves it where it was put (`stackItems`, 62-references).
- **Picking its row** puts a frame on the board: drag inside to move it, a corner to resize it (the opposite corner
  stays and the picture keeps its shape). Corners stay the same size on screen at any zoom. A tap off the frame,
  Esc, any tool or another layer puts the frame away, and that tap draws nothing. Its opacity slider shows under
  the row while it's picked. Every move, resize, reorder, hide and opacity change is one undo step.
- **Only you see it.** It's drawn on screen only (`FS_REF`), between the layers it sits between, and is never lit,
  never casts or catches a shadow, and never goes into a PNG, STL, GLB or the 3D view. It's saved with the drawing
  and in session files. Dropping or pasting an image still sets the board's background, as before.
- Drawing over a reference keeps the boxed redraws of Rounds 27–28: checked frames match a full redraw exactly.

## Round 30: No more gaps along the side in 3D (27 Dec 2026)
Marilyn's words: "fix the gaps" (small grey gaps where a stroke's two halves meet, canvas off, seen from the side).
- **Why they were there.** The halves were pulled to the outline by a distance estimate. It missed cells the
  outline crossed diagonally, and is only a guess on pooled blobs, so the halves stopped short and the far inside
  showed through.
- **Now the mesh finds the outline itself.** Points just inside the outline, and outside points sharing a triangle's
  edge with one further in, are moved onto it by halving the distance seven times. Both halves share those points.
  Triangles lying flat outside the stroke are left out. Near the seam the shading normal follows the round profile,
  or the join reads as a dark zigzag.
- **Thin ropes get finer cells** (down to 4 px, `ensureGrid`) with the canvas off. A first version that moved only
  outside points made thin letters bumpy; moving the ones just inside, and the finer cells, cured it.
- **Measured** as pixels where the far inside or background shows through a stroke seen from the side: clay 452 to 23
  and, lower down, 845 to 4; stone 91 to 70 and 49 to 49. What's left was not traced one by one; on stone it may be
  gaps between strokes or pits. Thin letters at zoom 0.8 cost 3 to 4 ms more a frame (8 ms); the rest is about the same.
- 2D is identical, and 3D with the canvas on is within one level in a few pixels.

## Round 31: Letters (27 Dec 2026)
Marilyn's words: "would like the ability to modify letters ... type letters or words in, then it converts and becomes
drawable", with a video by ivantsankoo as the reference.
- **Letters (A)** sits in the dock after Stone. Type in the field above the dock and each letter becomes clay or stone.
  Drag a point to pull the letter out, drag its body to move it, or draw on it with Clay or Stone. Tap empty board
  for other words; tap a word to edit it.
- **A letter is one stroke** (`st.lt`), so every slider and tool, 3D, export and undo work on it without a second path.
  That is why the alphabet is our own rope lines (`56-glyphs`) and not a font: a font gives outlines, not a line the
  brush can follow. One rounded style, Latin letters, accents, numbers and common punctuation; others are skipped
  with a message.
- **A pulled point fades along the line as a power of distance**, which gives the thorns in the video, and stretched
  clay gets thinner. Parts of a letter lay only what's missing where they meet, so there's no lump at a junction.
- **What you draw on a letter belongs to it** (`st.of`): it moves and scales with it. Type the same letter again and
  it comes back in its last shape, with what was drawn on it. Reset returns to the plain letters.
- Typing is one undo step per visit to the field. On phones the dock was wider than the screen with one more tool, so
  its buttons are tighter there.
- **Measured:** 6 to 14 ms a keystroke on a 13-letter line; 17 ms frames while pulling a point.

## Round 32: Opens on Stone (27 Dec 2026)
Marilyn's words: "take current clay settings as default for clay, but open in stone moving forward".
- **A new browser and every new session start on Stone** (`OPEN_BRUSH`), even when the last board was Clay or the
  eraser was in hand. A saved drawing still reopens on the material of the layer it was left on: the brush is what
  that layer is made of, so switching it would turn the drawing to stone.
- **Clay keeps its own defaults** (size 30, pressure .7, speed .1, tilt .2, wobble .22, merge .18, pooling .8,
  smoothing .92, drop ends), now confirmed by her. The shared set (Brush defaults, above) stays for Stone, Slip and Metal.

## Round 33: Versions of a letter, fuller stone (27 Dec 2026)
Marilyn's words: "i'd like to be able to access both the original and edited version(s) of the letters" and "bump
default vol of stone to 2.29 and edge to 54".
- **Tap a letter that has been edited anywhere in the drawing** and a small bar shows by it: the original, then each
  edited version, drawn small. Picking one changes only that letter, in one undo step. It sits by the letter and not
  in the context bar because it's about that one letter, and it isn't there for letters never edited.
- **Nothing made is lost.** Typing over a letter, picking another version and Reset all keep what the letter wore
  (`L.text.shapes`, now a list for each character; the old single one still reads). Pulling the letter further
  changes the version it wears; to branch, pick a version and pull: the picked one stays as it was. What was drawn on
  a letter is part of its version; where the letter sits is not.
- **Delete a version** with the × on its thumbnail (on hover; on touch, on the version in use). It goes from the whole
  drawing, so letters wearing it return to the original, with Undo in the toast and no question asked first.
- **A newly typed letter takes the version last picked for it** in those words (`L.text.pref`), or the latest edited
  one when none was picked. After Reset, that's the original.
- **Stone starts at Volume 2.29 and Edge 54.** Browsers still holding the old pair (1.75 / 11) take the new one once;
  a pair set by hand is left alone, and so are layers already drawn.

## Round 34: A canvas with no edges, 3D about the drawing's middle, a turntable (27 Dec 2026)
Marilyn's words: "instead of setting a canvas size, can we go with an infinite canvas?", "remove canvas setting
entirely in 3d", "the rotation axis should be the center of the object", "rotate in turntable mode (with no ease and
easing options)" and "remove folded option for board too".
- **Draw anywhere.** Pan and zoom go wherever you like and nothing is cut off. The crop marks and the size readout are
  gone. `doc.w × doc.h` stays in the file as the drawing's *home*: the frame it was started in, which symmetry mirrors
  about and a backdrop image fills. Past an image the paper takes the image's average colour. Old drawings open as they
  were, and strokes that ran off the old board now show whole.
- **How:** strokes were always kept raw, so only where they're drawn had to change. The fields hold one part of the canvas,
  the `tile`. Over the home it is the home, so nothing there changed (299 of 7.7 million values differ, by 1 in 255);
  past it, it follows the window. Moving it never touches a stroke, so undo and saved files know nothing about it. The
  alternative, a board that grows, meant shifting every stroke and every undo step each time.
- **Fit** shows the home, or the whole drawing once it has grown past it.
- **Export:** Crop to the drawing takes in all of it, however far it runs. Off, you get what's in the window, since there is
  no board left to export. STL is 120 mm on its longer side and keeps its base (a print needs one). GLB is now just the
  drawing, both sides, no base, as 3D shows it.
- **3D has no canvas.** The toggle and its C key are gone. The fields and mesh cover only the drawing, so small drawings on
  a big canvas are finer than before. Frame cost is what "canvas off" was.
- **3D turns about the middle of the drawing**, halfway through its thickness. If an undo or a slider moves that middle, the
  view shifts with it so nothing jumps.
- **Turntable** (T in 3D): eight seconds a turn on the drawing's own upright axis, Steady or Ease (slow while it
  faces you, front or back, quick past its thin sides; her call, after a first version that slowed once a turn). It waits while you're holding the drawing and carries on from there. If the
  screen can't keep up it drops resolution, never speed.
- **Folded paper is gone**; drawings that used it open on Paper.
- Export at a scale other than the screen's used to trim levelling strokes by the screen's pixels. Fixed on the way.

## Round 35: Each brush has its own light, ⇧ to snap (27 Dec 2026)
Marilyn's words: "lighting for individual brushes should go into the brush pane no?" and "user presses shift to activate
that, so program is more sensitive to what the drawn shape should be, and the 'hold' needed is much lesser".
- **Brush → Light** (Direction, Height, Fill) lights the layer's own form. Board → Light is now **Board → Shadows**: the
  shadows and the paper, nothing else, and its sliders only show while shadows are on, since they did nothing when off.
  One light for both was tidier on paper, but it changed clay fully, stone by half and the paper a little, from a pane
  that said Board.
- **Stone answers Height and Fill** as clay does. At its defaults it looks as it did, and its overall lightness holds as the
  light moves, so only the modelling changes.
- **Light brushes to match** (Board → Shadows) sets every layer to the shadows' direction, height and fill in one undoable step,
  for when the whole scene should turn together.
- Older drawings give each layer the light it was drawn under, so none changes. Turning a layer to the other material keeps
  its light.
- **⇧ snaps.** With it held, a rest of 150 ms (was 500) or simply letting go is enough, and the stroke may be far rougher: the
  nearest of line, arc and circle wins, and a loop needn't close. A zigzag is still left alone. On a desktop nothing snaps without ⇧, so
  its off switch is gone there. An iPad has no ⇧, so the longer hold and its switch stay.

## Round 36: Clay and metal closer to the videos, pieces in depth (27 Dec 2026)
Marilyn's words: "look closely at the existing texture in the videos, and improve the performance and look of how slip & metal
shows up", then "in 3D, drag a layer forward or back and tilt it, with real shadows where pieces overlap". The reference is
the three @jimmysimpson_ videos.
- **Clay** has broad dents that grow with the rope, a few short creases, darker grooves and a lower sheen, and its highlights
  roll off instead of clipping to white. It had an even grain all over, which read as plastic. Saved clay drawings show the
  new surface too. Stone, slip and liquid metal are byte for byte what they were in 2D.
- **Metal is a finish of clay**, not another brush: a Metal slider and four colours (Silver, Rose, Gold, Chrome). It reflects a
  small made-up room (lamp, strip, dark band), with the board darkened in it: a true mirror of the paper lost its own edge.
- **Turn / Move / Tilt** in the 3D bar. Move and Tilt take hold of the layer under the pointer; Forward sets its distance, Lay
  flat puts it back. One undo step each, saved with the drawing. 2D stays flat: place is a 3D thing only.
- **Shadows between pieces** come from a light map, soft where a piece hangs far off and crisp where it is near. Moved
  pieces always cast them; flat drawings follow Board → Shadows as before.
- **Exports keep the pieces where they are.** GLB has a mesh per moved piece. STL drops its base once anything has moved and
  holds closed bodies, 120 mm on the longer side; pieces that don't touch print as separate parts.
- **Speed.** Points are worked out once and kept, not on every pass; only patches a stroke reaches are drawn; each material has
  its own 3D shader, since one shader for all four ran at the pace of the heaviest. A 3D frame at rest, before and after: one clay
  layer 36 to 12 ms, three layers 87 to 39, two with stone 49 to 31; close up 47 to 14, 100 to 48, 64 to 48. One layer
  is inside the 16 ms target, several are not. What is left is shading several layers per pixel.
- The mesh splits each cell round a centre point. One diagonal per cell left a saw edge on outlines running the other way.

## Round 37: Pieces move on X, Y and Z, and 2D shows them where they are (27 Dec 2026)
Marilyn's words: "in 3d mode, it should be possible to move the pieces in x y z axis" and "exiting 3d mode to 2d should still
reflect the depth and position (rn it looks like it undoes it? or is just not obvious enough)". It did undo it: 2D ignored a
layer's place altogether.
- **Move** slides the layer under the pointer across the drawing's plane (seen nearly edge on, the upright plane that faces you),
  or along one of three arrows at its middle: X across, Y up, Z towards you. The bar has X, Y and Z sliders in place of Forward,
  and Put back in place of Lay flat, since a piece can now have been slid as well as lifted.
- **Turn became Turntable**, and its on/off switch went: "it's always checked by default, what's in question is ease or steady".
  The drawing always turns in that mode, with Steady or Ease beside it, and holds still in Move and Tilt or while you hold
  it. T no longer does anything in 3D. With Reduce Motion on it doesn't turn by itself.
- **2D is the same scene seen straight on**, from a fixed point over the home's middle. The drawing's own plane stays exactly where
  it was; a nearer piece is larger, one behind smaller and hidden by what's in front, a tilted one foreshortened, and all of them
  throw a soft shadow on the paper, which is what makes the depth readable. The paper lies behind the furthest piece.
- **Leaving 3D lands on that picture**: the camera glides to where 2D looks from, its lens changing with it, then the paper's
  shadow fades in.
- **Every 2D tool works on a moved layer** where it shows: strokes, eraser, Flatten, Roll, snapping, Select, Join and Letters
  map the pointer onto the piece's own plane. Fit, PNG export and thumbnails take in the pieces where they show.
- A drawing with no moved piece takes the old path untouched and renders byte for byte as before.
- **Speed.** With pieces moved, 2D redraws whole every frame. On a dense screen it shades fewer pixels while a stroke, a selection
  or a letter is being dragged, redoes the light map every other frame, and sharpens on release. Drawing on a moved layer, three
  layers at 2828 × 2121: 50 to 33 ms a frame. That is still over the 16 ms target, and flat drawings are far quicker (about 2 ms).
- `seenBox` was already the name of a function in 62-references; a second one silently replaced it and Fit went wrong. The build
  now refuses two functions of one name.

## Round 38: The Shadows switch turns off every shadow (27 Dec 2026)
Marilyn's words: "check if shadows is glitchy i have it switched off but i still see it". Moved pieces cast shadows whatever the
switch said, on purpose since round 36, because the shadow is what makes depth easy to read. A switch that says off has to
mean off, so Board → Shadows now decides for moved pieces too, in 2D, 3D and exports. Shadows while drawing (off) also leaves them
out of the 2D screen, as it does for flat drawings, and exports keep them. New drawings still start with shadows on.

## Round 39: A tilt is for looking, and 3D again turns it off (28 Dec 2026)
Marilyn's words: "tilt should be more exploratory but clicking on 3d again should turn it off. i played around until my "neutral" looked
really stilted and cant be undone so i think there was a bug there".
- **What went wrong.** A tilt was saved with the drawing, but undo only goes back through one visit. Reopen the page and the tilt was
  simply how the drawing looked, with nothing to undo. Put back only showed in 3D, for one layer at a time. And clicking 3D while in
  3D did nothing.
- **A tilt belongs to the 3D view now.** Leaving 3D levels every piece as the camera glides back. Positions (X, Y, Z) stay. In 3D each
  tilt still undoes; on leaving, those steps go too, so undo in 2D never brings one back or does nothing (`dropTilts`).
- **3D again leaves 3D**, by click or by 3, for the material of the layer you're on. Clicked mid-glide, it turns back in.
- **Level** in the Tilt bar levels all pieces and stays in 3D. The X, Y and Z sliders show only in Move.
- Drawings saved with a tilt open level, keeping their positions.
- Undo during a Put back glide, or while a piece is held, used to tangle the undo steps. The glide now finishes first, and undo waits
  for the piece to be let go.

## Round 40: Select with a polygon, add clay to a letter, no more Join (28 Dec 2026)
Marilyn's words: "can select include polygonal lasso tool? would like to select pieces and add it to numbers/letters/symbols and lets
remove join entirely".
- **Lasso or Polygon** in the Select bar, remembered. Polygon sets a corner per click; the first corner, a double click, Enter or Close
  finishes it. ⌫ or undo takes back the last corner, ⇧ holds 45° steps, and two fingers or Space still pan part way through. It's a switch
  rather than one tool guessing, because a click in Lasso already means "select everything".
- **Add to A.** With clay selected and a word in the drawing, the bar offers the letter the clay overlaps most, or else the nearest, and
  marks that letter while the button is pointed at (always, on touch). The clay then moves, scales and is versioned with the letter, so
  the next A typed has it too. It takes the word's colour and material, since a word is one layer.
- **What goes.** A loose selection round a piece on a word leaves the letters' own bits alone. Once moved, all of it goes. Part of one
  letter can be added to another by dragging it there first.
- **How it's kept.** A whole stroke from the word's own layer stays that stroke. Anything else is kept as its stamps (`shape: 'piece'`),
  so it looks as it did; Size still works on it, Smooth and Ends don't. Eraser cuts in clay from another layer are remade stamp by stamp:
  right for cuts across a stroke, but a nibble off its side is lost.
- **Moving something drawn on a letter** with Select no longer costs that letter its points.
- **Join is gone**, with J. Merge / Stack by the brush, and ⌥ for one stroke, still decide how a new stroke lands. Strokes stacked before stay
  stacked. There is now no way to change a stroke's mind after drawing it.

## Round 41: A drawing as a character (28 Dec 2026)
Marilyn's words, with a drawn, curled 1: "here is my organically drawn number, how do i add it to "1"?" That was what round 40's request
meant; Add to A only joins clay to a letter that is already typed.
- **Use as** in the Select bar, with a one-character field. Type 1 and the selected clay is how 1 is typed from then on, in every drawing in
  this browser. Any character works, also ones Letters has no shape for.
- It stands on the baseline at that character's usual height (a dash or a dot goes by its width), and the words leave the room
  it needs. It takes the word's colour. The drawing itself stays where it is.
- 1s already typed take it, except any edited by hand. Undo takes all of it back.
- It's one more version of the letter: tap a typed 1 to switch between the original and the drawn one, or to delete it. It has no points to
  pull, but can be moved, drawn on and erased.
- Kept in localStorage (`slip-metal.chars`), about 5 KB a shape, and inside each drawing that uses it, so a session file carries its own.
- **Its thickness is the word's.** At first it kept the thickness it was drawn at, and Marilyn saw at once that it didn't match: "the size
  of the brush thickness isn't standardized though". Each of its strokes now has the width of the rope beside it, and Size
  thickens the whole word together. Thin places stay thin; a pool where the pen was held stays as big against the letter as it was drawn,
  up to one and a half times the rope,
  since growing it with the line turned it into a ball. A tight curl can close up at the default Size; a smaller Size opens it. Characters saved before this are put right as they load.

## Round 42: 3D opens in Tilt (28 Dec 2026)
Marilyn's words: "switch position of turntable and tilt, make tilt the default instead". The 3D bar now reads Tilt, Move, Turntable, and 3D
opens in Tilt, holding still. Whichever of the three was used last stays chosen until the page is reloaded (leaving 3D used to put Tilt
back to Turntable). A drag that starts beside every piece still turns the whole drawing.

## Round 43: Metal that looks like metal (28 Dec 2026)
Marilyn's words, with four references (liquid chrome branches, chrome ribbons on a sky, a pewter ring, a thorned silver cross): "can we
improve the look of metal clay? right now it looks like a strange outline".
- **The outline** was the steep sides of every stroke mirroring one flat thing, the darkened board, as an even grey band. The middle
  mirrored an even grey wall. The references are the opposite: black against white with hard edges, running the length of the stroke.
- **A new room to mirror** (`metalRoom`): the horizon is tipped towards the light so it runs down the middle of a stroke, with a white wall,
  a black flag and a lamp above it, and a dark floor with one long tube light below. Sheen sets how hard the edges are: Silver is satin
  like the ring, Chrome is a mirror. The very edge sinks into shade instead of drawing a line. The lamp burns to white on gold too.
- **Metal has its own surface direction** (`roundN`), read from the stroke's density: ropes are cylinders, held blobs are domes, joins are
  smooth saddles. Clay's bevel comes to a point on a blob, which clay hides and a mirror doesn't. The shape itself is unchanged.
- Clay's nicks and fine dents are left off metal; slow swells along the stroke take their place, so reflections slide and pinch.
- Clay, stone and slip are unchanged. Metal in saved drawings shows the new look.
- **Known:** with Wedge ends, a branch that starts inside another stroke can leave a tiny nick there. Pointed ends like the references'
  come from Wedge ends in Brush, under Flow and ends.

## Round 44: Images are layers, and the first brush you pick counts (28 Dec 2026)
Marilyn's words: "i open a new session, add an image, and click on stone > basalt / meteorite, but the brush was stuck in" and "also image
should be its own layer?"
- **The stuck brush.** A new session has no layer until the first stroke, and picking a material only changed a layer, so the pick was
  dropped. The colour swatch had the same fault. Both now set what the first stroke will be made of, and the picked one shows as picked.
  Picking a material also lets go of a picture's frame, so the next drag draws.
- **An image is a layer** (`pic: true`, beside references in `doc.refs`). It used to be the board itself, with no row in Layers. It comes
  in fitted to the window at the bottom of the stack, ready to be drawn on. Its row moves, resizes, fades, hides, reorders and deletes it. Several
  can be added. The board keeps its own colour round it.
- **At the bottom it's part of the ground**: paper texture, light, shadows and bounce as before. Above strokes it's laid flat, with no
  shadows on it, since the ones there belong to what it hides.
- **Exports include it**, also with a transparent background; hide it to export only the strokes. The crop takes in the whole image. As
  before, it isn't shown in 3D or in the models.
- Drawings saved with an image as their board open with it as a layer, on a board of its average colour, so they look the same.
- Layers has New layer, Image and Reference; Board no longer has image buttons.

## Round 45: A trimmed edge stays trimmed when it moves (28 Dec 2026)
Marilyn's words: "when i use it and get nice sharp edges on my shapes (which i like), lassoing it and shifting causes the shape to expand,
somewhat undoing 60% of the eraser effect".
- **Why.** Select moved every stamp inside the lasso, and treated the eraser's stamps like clay. An eraser trimming an edge runs beside
  the shape, so a close lasso left most of it behind, and the edge grew back.
- **Now masks are never split.** An erase, Flatten or Roll goes on working, whole, on all the clay that was under it when it was made: what
  moved and what stayed. `buildMoved` keeps one group for each run of moves some clay took, and carries each mask along with it. A
  trimmed bar moved once, twice, trimmed between moves, or cut in half matches the original pixel for pixel.
- **Letters.** An eraser running along a letter's edge now belongs to that letter (it had to cross its middle before), so the trim goes with it.
- **Add to and Use as** make the cut in the clay's own stamps: one the eraser reaches into draws back to the biggest round that fits beside
  the cut (`cutWith`). Close to the drawn trim, with slightly rounder corners.
- Drawings with trimmed pieces moved before this get their trims back when opened.

## Round 46: Stamps, and a stickerbook (28 Dec 2026)
Marilyn's words: "new mode: stamp / so selecting an element allows it to be added as a stemp / a stamp can be rotated via q e ... in intervals /
holding down shift while pressing q or e causes it to rotate by 0.5 degrees / click to stamp / stamps and letters carry across sessions,
like a stickerbook".
- **Select has Stamp.** It keeps the selection, from however many layers, and puts it in your hand. The Stamp tool (P) shows it under the
  pointer as it will land. Q and E turn it 15°, with ⇧ half a degree; `[` and `]` size it; a click presses it down, one undo step each.
  Touch has Size and Angle sliders, and stamps when the finger lifts.
- **A turn shows at once** by turning the picture, then it's drawn again so the light still comes from the same side.
- **Trimmed edges stay exact.** The erasing goes with the stamp instead of being baked in, and works on that stamp only: everything pressed
  at once shares a group (`st.grp`, 27-piles). A trimmed clay bar comes out the same as the original, also one trimmed again after it was
  pressed and kept as a new stamp. Stone's pits fall differently in each place, as they do for anything drawn in stone.
- **Its own piece, in its own look.** Stamps never go into a layer you drew, or changing that layer's colour would change them. Those with
  one look share a layer when nothing above is in the way. Picking a material afterwards starts a new layer instead of turning the stamps.
- **The book** is kept in this browser and shows in the bar in every drawing: stamps, newest first, then letters. × on hover deletes, with undo.
- **Letters.** Drawn characters already carried over. Now pulled and drawn-on ones do too: they're in a letter's versions in every drawing (a newly
  typed letter still starts plain), and can be pressed as stamps in the brush you're on.
- Known from before: where thick layers overlap several deep, 3D can raise a spike. Stamps make that easier to run into.

## Round 47: Relief shapes (29 Dec 2026)
Marilyn's words, with a photo of six white carved shields: "how possible dyou think it'll be to make relief drawings? i feel like for now, 1 layer base,
and a 2nd new layer on top as a drawing with shadow should do it".
- **Shape (U)** fills what you draw round: level on top, a rounded edge, standing at one height. Freehand closes itself when you let go;
  Corners goes point to point. An overshoot where the ends meet is trimmed. With Mirror on, half a shield drawn from the middle line to the middle line is one shield.
- **On top, Join, Cut.** Started on a shape, a new one stands on it, in its own layer and the same material, so only the shadow parts them. Join adds
  to the layer you're on, and Cut makes a hole (or hold ⌥). Shapes in one layer never add up: the higher wins.
- **Height and Edge** belong to the layer. Moving one leaves the other alone.
- **Why a distance field.** Strokes get their height from stamps piling up, which can't make a level top with a crisp rim. A shape is measured instead: how far
  each point is from the outline. It's written in the same form as a stroke's field, so light, shadows, 3D and export needed no second path.
- **Shapes stay whole.** Select moves one when most of it is inside, with its holes. Stamps keep them as shapes. A brush used over them
  starts its own layer; Erase and Flatten work on them.
- **Plaster** is a new stone, white and matt, to match the photo.
- **3D** uses a coarser mesh for shapes than their thin edge would ask for, about as heavy as strokes; the shading rounds the edge.
- Existing drawings are pixel-identical in 2D.
- Still to do: a Carve tool for thin cut lines. In 3D and exports the back mirrors the front, as with strokes, so a print has no flat back.

## Round 48: Two layouts to choose between, Side and Bottom (29 Dec 2026)
Marilyn's words: "integrate the bottom lozenge more into the sidebar and clean up the overall toolbar(s) now. the goal would be to reduce the distance the eye has
to travel"; then "i like b and c, undecided ... reshuffle the order of which tools appear where ... retain both options for now".
- **Side** (the default): a column of tools on the panel's edge, the chosen tool's settings beside it, Layers and Board below. The settings area keeps its
  height, so Layers never jumps; the cost is empty space under tools with little to set. With the panel closed the column stays, and settings open beside it.
- **Bottom**: one dock with the tool's settings rising out of it, main ones first, the rest behind More. Layers and Board open from the top right. The icons never move.
- **The switch** is in the top bar and is kept with the other preferences. Below 780 px it's always Bottom: a side column leaves too little to draw on.
- **One order in both**: Clay, Stone, Shape, Letters, Stamp | Flatten, Roll, Erase | Select | 3D | undo, redo. That's making, working the surface, arranging, looking,
  close to Procreate and its neighbours. Carve would join the second group.
- **Settings follow the tool in hand.** The inspector used to show the active layer's material whatever you held, so Erase, Flatten and Roll had
  their own settings nowhere in it. The context bar, its Adjust button and the Brush tab are gone, and each setting is defined once (61-tool-settings) for both layouts.
- **Moved**: mirror, snap and references to Board; Image to Layers; STL and GLB only in Export; Files opens from the top left. The Merge slider is now Melt, as Merge is also a choice.
- **Words with a gliding underline** replace the switches inside pills, which Marilyn doesn't like.
- Fixed on the way: a Shape drawn as a line and let go left an invisible layer; stroke counts in Layers line up.
- Drawings render the same. Not tried yet: Safari, Zen, a real phone or Pencil. The colour swatch still opens the browser's own picker.

## Round 49: Key settings in a strip of their own (29 Dec 2026)
Marilyn's words: "lets kill the part where it shows at the bottom ... the key controls like size and colour should either stick out to the left of the main icon, or appear
at the bottom. the point is that we differentiate between key, very consequential controls and the fine tuning that results"; then "rename corners to polygonal / rename shape
to relief drawing".
- **Bottom is gone**, and its switch with it. Only a window under 780 px still puts the tools at the foot, as a column there leaves no room to draw.
- **A strip left of the tools** holds what changes the drawing most: size (upright, drag up for more), the presets, the colour. Merge/Stack, Finish, Form, Light and the
  rest stay in the panel. The strip always starts at the same place, whatever the tool.
- **What's in it**: Clay and Stone: Size, presets, colour. Relief drawing: Height, presets, colour. Letters: Size, Height, presets, colour. Stamp: Size, Angle. Flatten and Roll:
  Size, Strength. Erase: Size. 3D: Depth, and the layer's presets and colour. Select has nothing of the kind, so no strip.
- **Why beside the tools, not at the bottom**: the hand goes tool, size, colour in one short move. At the bottom they'd be far from the tool they belong to again.
- **It stays with the panel closed**, so drawing needs only the two strips; a button at its foot opens the finer settings. Clay, Stone, Erase, Flatten and Roll no longer open a popover when picked.
- **The colour picker is ours now**, everywhere there's a swatch: hue, saturation, lightness, and a hex field ready to type in. The browser's own is gone.
- **Names**: Shape is Relief drawing (its layers are called Relief; ones made before keep their name), and Corners is Polygonal, in Select too.
- The cost: Erase, Flatten, Roll and Select leave their part of the panel nearly empty. It keeps its height so Layers doesn't jump.
- Not tried yet: Safari, Zen, an iPad or a Pencil.

## Round 50: A bar you can move, Layers that says what you're working on, several pieces at once (29 Dec 2026)
Marilyn's words: "3d should allow more than one layer to be selected and edited (shift or control to select more than one, reclicking again deselects it). ping if this add-on is
potentially conflicting"; "from flatten onwards all the vertical panel bits can go in (reinstate) but above flatten ... those vertical bits should go in the bottom panel, but the
bottom panel should be something i can reposition ( || to latch onto and drag)"; "if we are talking all layers/this layer, can the layer panel be more incorporated to make it clearer? likewise for 3d mode".
- **The strip is gone.** Clay, Stone, Relief drawing, Letters and Stamp have their size, presets and colour on a bar over the board. It starts at the foot, in the middle, and goes
  wherever its || is dragged. Let go near the foot's middle it settles there; a double click on || sends it back. It keeps its place as a share of the room, so opening the
  panel or a smaller window never hides it.
- **Flatten, Roll, Erase, Select and 3D have it all in the panel again.** They have less to set, so their part is only as tall as it needs and Layers moves up under it. (Round 49 left that part empty.)
- **Layers is the scope.** In Select and 3D the layers being worked on are marked in the list and the rest are dimmed. A press picks one, ⇧, ⌘ or Control and a press adds one or
  lets it go (on touch, the row's ball does), and All takes every one. "All layers / This layer" went, as the list says it. With the panel closed, a name at the top of the
  settings says it and opens the list.
- **Several pieces in 3D**: picked the same way on the board, each in a dashed frame. A move takes them all as far, a tilt turns each, and the look under the list changes them all. Each is one undo.
- **What pulled against it, and what was done**:
  - Control and a press is a right press on a Mac, which slides the view. On a piece it picks; anywhere else it still slides.
  - One layer always stays picked, since the other tools need one to draw on.
  - Clay and Stone have different finishes, so with both picked only what they share is shown.
  - Several tilt each about its own middle. About a shared middle they'd travel too, and leaving 3D, which levels tilts, would leave them out of place.
  - In Turntable a drag turns the view, so there the picking is done in the list.
- Not tried yet: Safari, Zen, an iPad or a Pencil, and Control and a press on a real Mac trackpad.

## Round 51: Choices as pictures that act themselves out (29 Dec 2026)
Marilyn's words, about On top / Join / Cut over Freehand / Polygonal: "not a fan of this UI at all, can it be drop down or better yet, animated icons to explain what each of these are?
and not in this linear horizontal way because it's kinda confusing".
- **Why it confused**: two rows of underlined words, one over the other, looked the same as each other and as the Layers / Board tabs, and nothing said they were two separate questions.
- **Tiles instead**: each answer is a small picture with its name under it, under the question it answers ("What it does", "How you draw it"). One soft tile glides to the one in use.
- **They act out what they do**: a piece lands on the slab, one slides in and fuses, a plug lifts out and leaves a hole, a line is drawn round, corners go down one by one. It runs while
  the pointer is on a tile, once when it's picked, and once the first time a tool is picked. It always finishes, and never runs by itself otherwise. Still, each picture shows how it ends.
- **Everywhere a tool asks which way**, so there's one way of asking: Merge / Stack, Lasso / Polygonal, Tilt / Move / Turntable, Steady / Ease, Drop / Wedge ends, and Clay / Stone (as their balls).
- **Not a dropdown**: that would hide the pictures behind a press.
- Underlined words stay for Layers / Board, and for Board's and Export's short ones.
- The scroll bar was white on dark paper; it isn't now.

## Round 52: Turntable at its own angle, and sliders for tilt (29 Dec 2026)
Marilyn's words: "can turntable rotate without taking what tilt has tweaked into consideration? true neutral tilt"; then "add on controls for tilt and turntable so even turntable can tilt at an angle".
- **Turntable no longer inherits anything from Tilt.** It turned at whatever angle the view was left at, with tilted pieces still tilted. Now the view comes to its own angle, straight on to begin with, and
  the pieces show level. Going back to Tilt or Move brings back the view and the tilts as they were. What Move did stays, as that's part of the drawing.
- **Angle**, in Turntable: tips it back or towards you, -80 to 80 degrees, while it turns. A drag or scroll up or down sets the same number. It's kept for next time; Level beside it goes back to straight on, and Fit returns to it.
- **X, Y and Z**, in Tilt: the picked pieces' tilt in degrees, beside dragging. X tips, Y turns, Z spins it like a wheel. With several picked the numbers are the layer you're on and the rest change by as
  much. They undo step by step like a drag, and leaving 3D still levels them.
- The dashed frames round picked pieces stay out of Turntable, as nothing there moves one.
- A picture or a model exported in Turntable has the pieces level, as shown.

## Round 53: Layers you can drag (30 Dec 2026)
Marilyn's words: "make layers draggable".
- **Drag a row up or down** in Layers and the others make room. The board restacks as each one is passed, so the result shows before letting go. It's one undo step. Pictures and references drag too.
- A finger or Pencil holds the row for a moment first, so a swipe up or down still scrolls the list. Sideways still duplicates. Near the end of a long list, it scrolls by itself.
- **The up and down arrows are gone from the rows**: dragging does their job, and five buttons were cutting names to "St…". ⌥↑ and ⌥↓ move a row that has the keyboard's focus.
- The drag is followed on the whole window: a quick flick leaves the row before its first move, and was lost at first.
- Not tried yet: a real finger or Pencil, Safari, Zen.

## Round 54: Undo in Letters, and letters that have been erased (30 Dec 2026)
Marilyn's words: "command z sometimes doesnt work in letter mode"; "erasing a letter and going back into letter mode leaves the saved letter unupdated".
- **⌘Z** went to the browser whenever the cursor was in the Letters field, and tapping a letter puts it there. The browser only knows the field, so pulls, moves and erasing couldn't be undone from it. Now it's
  always the drawing's undo, ⇧⌘Z too, and the cursor stays. Typing is one step up to each pause, and typing something and taking it straight back isn't a step.
- **The saved letters' pictures** left out whatever an eraser did, so an erased letter looked the same as before. They show the cuts now, in Letters and in Stamp.
- **An eraser across several letters** counted for the first one only: the others weren't saved as edited, and lost their cut or got another's when the word was laid out again. It's parted between them, midway in the gap.
- **A letter rubbed out completely** stayed in the word, unseen. It leaves it now, and undo brings it back. If it had been worked on, what it was before the rubbing out stays among its versions; half-erased states don't.
  A letter counts as gone only when no visible sliver is left (measured on the drawing).
- Flatten and Roll across several letters still belong to the first one, and their marks aren't in the small pictures.
- Not tried yet: Safari, Zen, an iPad.

## Round 55: Flatten and Roll in the saved letters' pictures (30 Dec 2026)
Left over from Round 54: a letter that was flattened or rolled had the same small picture as before.
- **The line runs wider where it was flattened and thinner where it was rolled**, in Letters and in Stamp. Going over it again, or a higher Strength, takes it further, and the other tool brings it back.
- **More than the clay itself does.** One pass widens the clay by about a seventh, which can't be seen at 30 px.
- **Still line drawings**, not small renders of the clay: they match the others, and cost next to nothing to draw. Holding still to press deeper isn't shown.
- Your own letters ("Use as") show it too. Plain, pulled, erased and hand-drawn ones have exactly the pictures they had, and the drawing itself is unchanged.
- **Flatten and Roll across several letters still belong to the first one.** Parting them as the eraser is would change how the clay looks at the joins, since they press deeper where a stroke is held.
- Not tried yet: Safari, Zen, an iPad.

## Round 53: Join fills seamlessly up to a brush stroke (30 Dec 2026)
Marilyn's words, with a picture of a bevelled slab sitting inside a stone outline: "if i draw with a brush and use relief in the same brush again in the join mode, i shouldn't be getting
this disjointedness, it should function like a seamless fill".
- **Why it was disjointed.** Join only joined reliefs. On a layer of strokes it started a new Relief layer, with its own height, edge and texture, laid over the drawing.
- **Now Join goes into the layer you're on**, strokes included, so it's one body with one texture. It stands as high as the strokes, and the bar shows Size in place of Height, as the two change together.
- **It fills like a paint bucket.** From inside the outline it spreads to the middle of the strokes round it and stops there. It crosses gaps up to about a brush's width, and small pockets
  left shut in are filled too. A pocket over a quarter of the shape's size stays open, as that's likely meant.
- **Where strokes are thicker or thinner**, the fill meets each at its own height and eases between them. Where there's no stroke beside it, it keeps the outline you drew, with a rounded edge.
- A second joined shape runs into the first the same way. Cut works on these too, and On top stands on them.
- **Tried first:** closing the groove in the height itself. It left ridges wherever the outline missed the stroke by more than a little, and was slow while drawing.
- Reliefs made before are pixel-identical in 2D, and stay separate layers: draw the shape again to have it joined.
