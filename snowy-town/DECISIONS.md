# Snowy town at sunset — decisions

Deliverable: editable HTML (matching brush) + animated artwork export
Anchor: none (words only); style property borrowed from `dusk-lights` key

```
FRAME      600×200 (1:3). Smallest thing that must read: a light bulb, 1 px core + bloom; a window, 5×7 px.
           Shown at whole-number scale; the view is narrower than the work and pans at either edge.
           Camera: straight-on front view of one street, eye level a little above the snow.
INPUT      words only: small town, snow, Christmas lights on, sunset, pinkish sky, front view,
           vague mountains behind, long 1:3 panorama, pans with the mouse at the ends.
PLANES     0 sky (unlit, banded gradient, clouds lit pink)            lightest light: horizon peach
           1 far mountains (haze 0.55–0.7, alpenglow on snow faces)  vague by design
           2 near mountains (haze 0.35, dark forested blue)
           3 pine forest band on the valley floor (haze 0.2)
           4 back row of small houses + distant snow field (haze 0.12)
           5 front street: houses, church, Christmas tree, lamps, street snow (haze 0)
           6 foreground snowbank, fence, bushes                       darkest dark: fence/bush shade
SHAPES     ~13 front houses (gable-front and eave-front, each a recipe with new proportions),
           church with tower and spire at x≈0.4, Christmas tree in a square at x≈0.75,
           back row of ~16 small houses, two mountain ridges, cloud streaks, snowbank.
FORMS      facades flat facing viewer, clapboard rows tilt down on their lower edge;
           roof snow: pitched plane (0,-0.62,0.78) on eave roofs, slope normals on gable verges;
           mountains: ridged, normal from ridge slope + couloir noise; tree tiers turn left/right.
MATERIALS  painted clapboard / plaster walls in Nordic colours; white window trim; snow (high albedo,
           lavender); dark shingle verges; brick chimneys; slate spire; dark spruce.
LIGHT      key: low sun behind the viewer, from the right, pink-orange (alpenglow); ambient: lavender sky
           from above; lamps: lit windows (warm, spill on wall + sill), street lamps (pools on snow),
           Christmas bulbs (tiny coloured spill), tree star. Contact shade under eaves and at bases.
           Bloom only from emitters. Air: haze per plane toward the sky colour of that row.
PARALLAX   panning slides each plane by its depth factor: sky 0.04, far mountains 0.14, near mountains 0.28,
           forest 0.45, back row 0.68, street and foreground 1; snowfall 0.55 / 0.8 / 1 by depth. Background
           planes are drawn 160 px wider each side. Lamp light and bloom live on their own plane.
MOTION     sky: none (calm) · mountains: none · town: bulbs twinkle in 3 held-step groups, two windows
           flicker, star pulses, chimney smoke rises and drifts right · air: falling snow in 3 depth
           speeds · loop 8 s, 12 fps, whole px, pure function of time.
PALETTE    final colours quantised to 5 bits per channel; accents (bulbs, star) are the only saturated px.
FORMAT     single offline HTML editor + exported art page. BANNED: sprite sheets, painted light, Math.random.
QA         window rows, a gable roof's snow, the church spire, the tree, the far mountains at 4×.
```

Renderer note: the matching brush needs CPU-readable colour, feature IDs and a paint hook before lighting,
so the scene uses Pixelcore's CPU engine: each depth plane is an engine PixelBuf (depths SKY 1.0, BG3 0.92,
BG2 0.80, 0.74, BG1 0.68, SURFACE 0.42, foreground 0.24) lit by shadeBuffer with one LightEnv (ambient near/far,
key, occlusion from ao, materials, lamps). Painted px are re-shaded through shadeBuffer each frame. Not from the
engine: haze, bloom, the palette snap and the twinkle (shadeBuffer leaves these to GPU passes). Engine lamps light
the play plane and foreground only, so the back row's windows and bulbs glow but do not light their walls.
Build with `node snowy-town/build.mjs` (copies the engine beside matching-brush/ in a staging folder);
`--stage <dir>` keeps the staged source for serving or tests.
