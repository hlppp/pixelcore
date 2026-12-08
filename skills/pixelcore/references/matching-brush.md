# Editable Pixelcore scenes

Use the matching brush when the artist wants to paint on the generated work. **Apply local** keeps a freehand stroke on the sampled form. **Preview matches** shows copies on similar forms across animation frames. **Apply matches** commits the preview. The editor can save an editable HTML copy or export animated artwork.

## Add it to a project

With `S` set to the installed Pixelcore skill directory, run from the artwork project:

```sh
node "$S/scripts/add-matching-brush.mjs" .
node "$S/scripts/build-single.mjs" matching-brush/index.html --out "Scene Editor.html"
```

The first build opens on three moving test tiles. Replace `matching-brush/scenes.js` with the adapter for the requested artwork and rebuild. The original artwork page can share its renderer with the editor. If the project already exports a scene registry, pass `--scenes ./my-scenes.js` to the first command. Serve `matching-brush/index.html` during development or open the bundled HTML directly.

## Connect the artwork

Export `scenes` as an object keyed by stable scene names. Each entry has a display `title` and a `create()` function. The function returns `width`, `height`, a positive loop `period` in seconds, a feature catalog, and `draw(time, rgba, ids, paint, owners)`. The supplied tile adapter is a complete example. Keep edited and ordinary views on the same camera, procedural seed and animation clock.

- **Feature identity.** Create a catalog with `createFeatureCatalog()` from `features.js`. Use `features.add(stableKey, label)` to obtain a numeric ID for each editable kind. Two differently shaded pixels can belong to the same feature. Mark the topmost visible feature in the `Uint16Array` called `ids`. Zero means unclassified. Saved marks refer to the stable keys.
- **Repeated shapes.** The default matcher finds connected regions of a given feature and compares their sizes. Give moving or overlapping instances a stable positive ID in `owners` as you composite them. For a tracked feature, expose its numeric ID as `tracked` and supply `origin(owner)` in artwork pixels. The brush then uses local coordinates as the form moves. The adapter supports one tracked family per scene. `family(id)` can group several material tones into that family.
- **Paint and lighting.** Render a complete RGBA frame and its IDs on every draw. Call `paint()` once while the color buffer is writable, before any final lighting that should affect the paint. Apply the same clipping, transforms and draw order to the ID buffers as to the color buffer. The provided editor consumes CPU-readable buffers. A WebGL renderer needs a corresponding picking pass or CPU-side feature map and a way to composite the painted colors.
- **Local motion.** For additional translating objects, `placementAt(owner, family)` and `placement(stableName)` may return `{id,name,x,y}` for their current placement. Untracked surfaces use the sampled pixel positions and check the visible feature on playback.

## Wide scenes

A scene wider than 2:1, such as a 1:3 panorama, pans automatically (`pan.js`). It is shown at the largest whole-number scale that fits the available height, and at least 2× in the editor when the window is tall enough. Resting the pointer near the left or right edge scrolls the view, faster closer to the edge. The wheel, trackpad, arrow keys on the exported artwork, and touch drags on the exported artwork also pan. Panning pauses while a mouse button is held, so a stroke never slides under the brush. Scenes at 2:1 or narrower keep the ordinary fitted view. The adapter needs nothing extra: return the full `width` and `height`.

For parallax, add `setView({x, width})` to the scene. The editor calls it with the visible window in artwork pixels before drawing, and redraws when it returns `true`. Slide each depth plane by `(1 - f) × (x − (width_of_art − width) / 2)`, where `f` is the plane's depth factor (near 0 for the sky, 1 for the play plane). Draw background planes wider than the frame so a slide never shows an edge, and give each lamp's light and bloom to its own plane so pools travel with what they land on. To keep local brush marks attached to a sliding plane, write a stable owner per plane into `owners` and return `{id, name, x, y}` from `placementAt(owner)` and `placement(name)`, with `x` the plane's current shift. While a stroke draft or preview is open, the editor holds the planes still, because a draft's pixels are screen positions.

Open the bundled editor and compare its unpainted frame with the artwork. Draw two separated dashes on one form. Try **Apply local**, undo, then **Preview matches** and scrub forward. Check the gap, overlapping foreground objects, and a newly visible instance. Reopen a saved editable HTML to verify the marks persist.

The reusable interface is in `assets/matching-brush/editor.js` and `index.html`. Stroke recognition and replay live in `marks.js`. Scene-specific drawing belongs in the project's adapter.
