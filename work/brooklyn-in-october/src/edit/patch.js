// @ts-check
import { materialId, materialProps } from '../engine/gfx/material.js';
// Applies edits/patches.js to the baked layers: each [x, y, colour] sets that layer px's colour ('#rrggbb', or a
// grey 0…255 in older patches) (only where the layer
// has a px; a patch never creates one); [x, y, grey, gloss, reflect] also sets how shiny it is (its material row). Returns the number of px changed. `mark(layer, i)` lets edit mode tag them.

/**
 * @param {any[]} layers baked layers @param {{ layers: Record<string, any[][]> }} patches
 * @param {(layer: any, i: number) => void} [mark]
 */
export function applyPatches(layers, patches, mark) {
  let n = 0;
  for (const l of layers) {
    const list = patches.layers[l.name];
    if (!list) continue;
    for (const [x, y, g, gloss, reflect] of list) {
      if (x < 0 || y < 0 || x >= l.width || y >= l.height) continue;
      const i = y * l.width + x, k = i * 4;
      if (l.aux[k] === 0) continue;
      if (typeof g === 'string') { const c = parseInt(g.slice(1), 16); l.albedo[k] = (c >> 16) & 255; l.albedo[k + 1] = (c >> 8) & 255; l.albedo[k + 2] = c & 255; }
      else l.albedo[k] = l.albedo[k + 1] = l.albedo[k + 2] = g;
      if (gloss !== undefined && l.mat) {
        const p = materialProps(l.mat[i * 2]);
        l.mat[i * 2] = materialId({ receive: p.receive, transl: p.transl, unlit: p.unlit, gloss, reflect: reflect ?? p.reflect });
      }
      if (mark) mark(l, i);
      n++;
    }
  }
  return n;
}
