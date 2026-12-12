import { createSanta } from './santa.js';
import { createFeatureCatalog } from './features.js';
import { PixelBuf } from '../engine/gfx/pixelbuf.js';
import { shadeBuffer } from '../engine/gfx/shade.js';
import { materialId } from '../engine/gfx/material.js';

// Snowy town at sunset, on Pixelcore's CPU engine. Each depth plane is a PixelBuf (albedo, depth, normal,
// emission, material, ao per px) and is lit by shadeBuffer, the engine's own surface shading. Paint laid by the
// brush is re-shaded through shadeBuffer, so it takes the key, fill, lamps and materials like the surface under it.
// shadeBuffer has no haze, bloom or palette snap (on the GPU those are separate passes); this file adds them.
// The engine folder is copied next to matching-brush/ by build.mjs.

const W = 600, H = 200, PERIOD = 8;

// ---------- deterministic helpers ----------
function hash(i, s = 0) {
  let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((s | 0) + 1, 0xc2b2ae35);
  h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise1(x, s) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i, s) * (1 - u) + hash(i + 1, s) * u;
}
function noise2(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi + yi * 7919, s), b = hash(xi + 1 + yi * 7919, s);
  const c = hash(xi + (yi + 1) * 7919, s), d = hash(xi + 1 + (yi + 1) * 7919, s);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function rng(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hex = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- light: the engine's LightEnv fields read by shadeBuffer (linear colour) ----------
const ENV = {
  ambient: { near: [0.15, 0.13, 0.25], far: [0.34, 0.24, 0.36] },      // lavender fill, pinker far away
  sun: { color: [1.0, 0.48, 0.42], intensity: 0.2, dir: [-0.62, 0.78], wrap: 0.6, face: 1 },  // low pink key from the right
  occlusion: { fill: 0.6, key: 0.3 },
  lights: { k: 3, falloff: 0.55, cutoff: 2, normal: 0.3 },
  litClamp: 0.72, emissiveGain: 0.5,
};
const LAMP_GAIN = 0.9, BULB_LEVEL = 0.8;
const S2L = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const L2S = v => { const c = v <= 0 ? 0 : v >= 1 ? 1 : v; return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255); };
const ICE = materialId({ gloss: 0.75, receive: 0.7 }), GLASS = materialId({ gloss: 0.5, receive: 0.6 });
const SKY_STOPS = [[0, 0x3a3272], [0.22, 0x6a5aa0], [0.42, 0xae78b0], [0.6, 0xdc8fb0], [0.78, 0xf2a9b2], [1, 0xfbc8aa]];

// ---------- scene ----------
function create() {
  const features = createFeatureCatalog();
  const F = {};
  for (const [k, label] of [
    ['sky', 'Sky'], ['cloud', 'Clouds'], ['star', 'Evening star'],
    ['mountainFar', 'Far mountains'], ['mountainNear', 'Near mountains'], ['forest', 'Pine forest'],
    ['snow', 'Snow ground'], ['track', 'Sled tracks'], ['bank', 'Snowbank'],
    ['wall', 'House wall'], ['roofSnow', 'Roof snow'], ['roof', 'Roof edge'], ['chimney', 'Chimney'],
    ['window', 'Lit window'], ['windowDark', 'Dark window'], ['sill', 'Window sill snow'],
    ['door', 'Door'], ['wreath', 'Wreath'], ['bulb', 'Christmas light'], ['wire', 'Light wire'],
    ['icicle', 'Icicles'], ['churchWall', 'Church wall'], ['steeple', 'Steeple'],
    ['stained', 'Church window'], ['tree', 'Christmas tree'], ['treeStar', 'Tree star'],
    ['pine', 'Spruce'], ['lampPost', 'Lamp post'], ['lamp', 'Lamp glass'], ['fence', 'Fence'], ['bush', 'Snowy bush'],
  ]) F[k] = features.add(k, label);

  const santa=createSanta(features,W,H,ENV);
  const inFront=id=>id===F.bank||id===F.fence||id===F.bush;
  const N = W * H;
  // Depth planes. Each background plane is drawn MARGIN px wider on both sides so it can slide behind
  // the street as the view pans: a plane with depth factor f moves f times as fast as the town.
  const MARGIN = 160, WP = W + 2 * MARGIN, NP = WP * H;
  const FACTOR = [0.04, 0.14, 0.28, 0.45, 0.68, 1];   // sky, far mountains, near mountains, forest, back row, street
  const PLANE_Z = [1, 0.92, 0.8, 0.74, 0.68, 0.42];   // engine depth bands: SKY, BG3, BG2, (between), BG1, SURFACE
  const FORE_Z = 0.24;                                // the foreground snowbank, fence and bushes
  const FLAKE_FACTOR = [0.55, 0.8, 1];                // far, mid and near snowfall
  const planeOf = l => Math.min(l, 5);
  // A plane: the engine PixelBuf, plus what the brush and the extra passes need per px.
  const makePlane = (pl) => ({ pb: new PixelBuf(WP, H), z: PLANE_Z[pl], haze: new Float32Array(NP), sid: new Uint16Array(NP),
    grp: new Uint8Array(NP), em: new Uint8Array(NP), gAmp: new Float32Array(NP), gSig: new Float32Array(NP),
    shaded: new Uint8Array(NP * 4), G: [] });
  const planes = Array.from({ length: 6 }, (_, pl) => makePlane(pl));
  const hexOf = c => (clamp(Math.round(c[0] * 255), 0, 255) << 16) | (clamp(Math.round(c[1] * 255), 0, 255) << 8) | clamp(Math.round(c[2] * 255), 0, 255);
  const aoOf = sh => clamp(Math.round((1 - sh) * 255 / 0.6), 0, 255);
  const skyRow = [];
  const lights = [], chimneys = [];

  // The brush: properties of the surface being laid.
  let B = { id: 0, layer: 0, haze: 0, mode: 1, grp: 0, e: 1, glow: 0, sig: 2, shade: 1, mat: 0 };
  const set = o => { B = { ...B, mode: 1, grp: 0, e: 1, glow: 0, shade: 1, mat: 0, ...o }; };
  // mode 0 = sky (unlit), 1 = lit surface, 2 = emitter (emission byte from e: 1 → 170, 1.5 → 255)
  function px(x, y, c, n = [0, 0, 1], extra) {
    x = Math.round(x); y = Math.round(y);
    const b = extra ? { ...B, ...extra } : B, P = planes[planeOf(b.layer)], xp = x + MARGIN;
    if (xp < 0 || y < 0 || xp >= WP || y >= H) return;
    const pb = P.pb, before = pb.rejected;
    pb.brush({ z: b.mode === 0 ? 1 : b.layer === 6 ? FORE_Z : P.z, occ: 0, emis: b.mode === 2 ? clamp(Math.round(b.e * 170), 0, 255) : 0,
      nx: n[0], ny: n[1], mat: b.mat, ao: aoOf(b.shade) });
    pb.put(xp, y, hexOf(c));
    if (pb.rejected !== before) return;
    const p = y * WP + xp;
    P.sid[p] = b.id; P.haze[p] = b.haze; P.grp[p] = b.grp; P.em[p] = b.mode === 2 ? 1 : 0;
    P.gAmp[p] = b.mode === 2 ? b.glow : 0; P.gSig[p] = b.sig;
  }
  // contact shade on the street plane
  function shadeStreet(x, y, v) {
    const xp = x + MARGIN; if (xp < 0 || xp >= WP || y < 0 || y >= H) return;
    const pb = planes[5].pb; if (pb.has(xp, y)) pb.setAo(xp, y, aoOf(v), true);
  }
  const addLight = (x, y, z, col, I, R, g, layers) => lights.push({ x, y, z, col, I, R, g, layers });

  function skyAt(t) {
    t = clamp(t, 0, 1);
    for (let i = 1; i < SKY_STOPS.length; i++) if (t <= SKY_STOPS[i][0]) {
      const [t0, c0] = SKY_STOPS[i - 1], [t1, c1] = SKY_STOPS[i];
      return mix(hex(c0), hex(c1), (t - t0) / (t1 - t0));
    }
    return hex(SKY_STOPS.at(-1)[1]);
  }

  // ---------- plane 0: sky ----------
  for (let y = 0; y < H; y++) skyRow[y] = skyAt(y / 128);
  set({ id: F.sky, layer: 0, mode: 0 });
  for (let y = 0; y < H; y++) for (let x = -MARGIN; x < W + MARGIN; x++) {
    const t = y / 128 + (noise1(x * 0.02 + y * 0.7, 3) - 0.5) * 0.035;
    px(x, y, skyAt(Math.floor(t * 22) / 22));
  }
  // clouds: long streaks lit pink on top, lavender beneath
  set({ id: F.cloud, layer: 0, mode: 0 });
  const r = rng(11);
  const cloudDefs = [[70, 34, 150, 6], [250, 22, 120, 4], [430, 44, 190, 7], [560, 28, 90, 4], [160, 62, 110, 4], [360, 76, 140, 3], [520, 70, 100, 3], [-90, 50, 130, 5], [-30, 18, 80, 3], [680, 42, 150, 5], [700, 72, 90, 3]];
  for (const [cx, cy, len, th] of cloudDefs) {
    for (let x = Math.round(cx - len / 2); x <= cx + len / 2; x++) {
      const u = (x - cx) / (len / 2), body = Math.pow(Math.max(0, 1 - u * u), 0.6);
      const thick = th * body * (0.55 + 0.9 * noise1(x * 0.07, cx));
      if (thick < 1) continue;
      const top = Math.round(cy - thick * 0.65 + (noise1(x * 0.05, cy) - 0.5) * 3), bot = Math.round(cy + thick * 0.35);
      for (let y = top; y <= bot; y++) {
        const f = (y - top) / Math.max(1, bot - top);
        const lit = mix([1.0, 0.8, 0.76], [0.9, 0.62, 0.74], f), under = [0.62, 0.5, 0.72];
        px(x, y, f > 0.75 && bot - top > 2 ? under : lit);
      }
    }
  }
  set({ id: F.star, layer: 0, mode: 2, e: 1.5, glow: 1.6, sig: 1.3, grp: 5 });
  px(492, 16, [1, 0.97, 0.9]); px(493, 16, [1, 0.97, 0.9]);

  // ---------- plane 1: far mountains ----------
  const ridgeFar = x => {
    const v = 0.5 * noise1(x / 85, 21) + 0.32 * noise1(x / 33, 22) + 0.18 * noise1(x / 11, 23);
    return 126 - 54 * Math.pow(v, 1.5);
  };
  for (let x = -MARGIN; x < W + MARGIN; x++) {
    const top = Math.round(ridgeFar(x)), slope = (ridgeFar(x + 1) - ridgeFar(x - 1)) / 2;
    const snowLine = top + 12 + noise1(x / 9, 24) * 14;
    for (let y = top; y < 158; y++) {
      const gully = noise2(x / 4, y / 14, 25) - 0.5;
      const n = norm(clamp(slope, -1.5, 1.5) * 0.7 + gully * 0.5, -0.45, 0.65);
      const rock = y > snowLine && noise2(x / 7, y / 5, 26) > 0.62;
      set({ id: F.mountainFar, layer: 1, haze: clamp(0.66 + (y - top) * 0.004 + (y > 136 ? (y - 136) * 0.02 : 0), 0, 0.9) });
      px(x, y, rock ? [0.5, 0.48, 0.6] : [0.92, 0.9, 0.96], n);
    }
  }
  // ---------- plane 2: near mountains ----------
  const ridgeNear = x => {
    const v = 0.6 * noise1(x / 70, 31) + 0.4 * noise1(x / 21, 32);
    return 138 - 34 * Math.pow(v, 1.3);
  };
  for (let x = -MARGIN; x < W + MARGIN; x++) {
    const top = Math.round(ridgeNear(x)), slope = (ridgeNear(x + 1) - ridgeNear(x - 1)) / 2;
    for (let y = top; y < 158; y++) {
      const n = norm(clamp(slope, -1.5, 1.5) * 0.8 + (noise2(x / 3, y / 6, 33) - 0.5) * 0.7, -0.4, 0.7);
      const snowy = (y - top) < 2 + noise1(x / 5, 34) * 4 || (noise2(x / 2.5, y / 9, 35) > 0.74 && (y - top) < 14);
      set({ id: F.mountainNear, layer: 2, haze: clamp(0.42 + (y > 145 ? (y - 145) * 0.025 : 0), 0, 0.75) });
      px(x, y, snowy ? [0.86, 0.85, 0.93] : [0.26, 0.3, 0.42], n);
    }
  }

  // ---------- tiered conifer (forest, spruces, the Christmas tree) ----------
  function conifer(cx, base, height, opt) {
    const { tiers = 4, width = height * 0.55, col = [0.14, 0.26, 0.26], snow = 0.5, seed = 1, id, lay, hz = 0 } = opt;
    const top = base - height, step = height / (tiers + 0.6), out = [];
    for (let i = 0; i < tiers; i++) {
      const ty = top + i * step * 0.95, by = Math.min(base - 2, ty + step * 1.7);
      const hw = width / 2 * (0.35 + 0.65 * (i + 1) / tiers);
      for (let y = Math.floor(ty); y <= by; y++) {
        const f = (y - ty) / Math.max(1, by - ty), half = Math.max(0.5, hw * f);
        for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
          const edgeDist = half - Math.abs(x - cx);
          if (y >= by - 1 && hash(x * 13 + i, seed) > 0.6) continue; // drooping, ragged hem
          const side = Math.sign(x - cx);
          const branch = noise2((x - cx) * 0.7 + y * 0.8 * side, y * 0.5, seed) > 0.55;
          const n = norm(side * 0.55, branch ? -0.5 : 0.1, 0.8);
          const onTop = (y - ty) - (Math.abs(x - cx) / Math.max(1, hw)) * (by - ty) < 2.2;
          const isSnow = (onTop && hash(x + y * 31, seed + 7) < snow + 0.25) || (edgeDist < 1.5 && hash(x * 7 + y, seed) < snow * 0.5);
          set({ id, layer: lay, haze: hz });
          if (isSnow) px(x, y, [0.92, 0.92, 0.98], norm(side * 0.4, -0.85, 0.4));
          else px(x, y, branch ? scale(col, 1.25) : col, n);
        }
      }
      out.push({ ty, by, hw });
    }
    set({ id, layer: lay, haze: hz });
    for (let y = base - 2; y < base; y++) for (let x = Math.round(cx) - 1; x <= Math.round(cx); x++) px(x, y, [0.3, 0.2, 0.17]);
    return out;
  }

  // ---------- plane 3: forest band on the valley floor ----------
  for (let x = -MARGIN; x < W + MARGIN; x++) {
    const yF = 152 + Math.round(noise1(x / 25, 41) * 3);
    set({ id: F.forest, layer: 3, haze: 0.22 });
    for (let y = yF; y < 160; y++) px(x, y, [0.17, 0.24, 0.3], [0, -0.2, 1]);
  }
  for (let x = 2 - MARGIN, i = 0; x < W + MARGIN; x += 3 + Math.floor(hash(i, 42) * 5), i++) {
    const h = 7 + Math.floor(hash(i, 43) * 11);
    conifer(x, 156 + Math.round(noise1(x / 25, 41) * 3), h, { tiers: 3, col: [0.16, 0.24, 0.3], snow: 0.3, seed: 44 + i, id: F.forest, lay: 3, hz: 0.22 });
  }

  // ---------- plane 4: distant snow field ----------
  set({ id: F.snow, layer: 4, haze: 0.1 });
  for (let y = 158; y < H; y++) for (let x = -MARGIN; x < W + MARGIN; x++) {
    const ripple = noise2(x / 14, y / 2.5, 51) - 0.5;
    px(x, y, [0.9, 0.9, 0.97], norm(ripple * 0.3, -0.85, 0.55));
  }

  // ---------- windows, doors, lights ----------
  const BULBS = { multi: [0xff3b3b, 0x3ddc5a, 0xffc83c, 0x4aa8ff], warm: [0xffd68a], redgold: [0xff4040, 0xffcc55], icy: [0xbfe4ff, 0xffffff] };
  let bulbCount = 0;
  function bulb(x, y, theme, lay, k) {
    const cols = BULBS[theme], c = hex(cols[k % cols.length]);
    const g = 1 + (bulbCount++ % 3);
    set({ id: F.bulb, layer: lay, mode: 2, e: 1.5, grp: g, glow: lay >= 5 ? 2.2 : 1.2, sig: 1.25 });
    px(x, y, c);
    addLight(x, y, 2.5, c, lay >= 5 ? 0.4 : 0.25, 6, g, [lay]);
  }
  function wireTo(points, theme, lay, spacing = 3) {
    // points: [[x,y],...] polyline in whole px; bulbs hang one px under the wire
    let k = 0, dist = 0;
    for (let s = 0; s < points.length - 1; s++) {
      const [x0, y0] = points[s], [x1, y1] = points[s + 1], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i < n; i++) {
        const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
        set({ id: F.wire, layer: lay }); px(x, y, [0.1, 0.16, 0.12]);
        if (dist % spacing === 0) bulb(x, y + 1, theme, lay, k++);
        dist++;
      }
    }
  }
  function scallops(x0, x1, y, theme, lay, span = 8, sag = 2) {
    const pts = [];
    for (let x = x0; x <= x1; x++) {
      const f = ((x - x0) % span) / span;
      pts.push([x, y + Math.round(sag * 4 * f * (1 - f))]);
    }
    wireTo(pts, theme, lay);
  }
  function windowAt(x, y, w, h, lit, lay, hz, opts = {}) {
    const small = lay < 5, id = lit ? F.window : F.windowDark;
    // white trim
    if (!small) {
      set({ id, layer: lay, haze: hz });
      for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) px(xx, yy, [0.88, 0.86, 0.82]);
    }
    const flicker = lit && opts.flicker;
    const curtain = lit && opts.curtain;
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const mull = !small && (xx === x + (w >> 1) || yy === y + (h >> 1) - 1);
      if (mull) { set({ id, layer: lay, haze: hz }); px(xx, yy, [0.36, 0.26, 0.22]); continue; }
      if (lit) {
        const f = (yy - y) / Math.max(1, h - 1);
        let c = mix([0.98, 0.64, 0.32], [1.0, 0.86, 0.56], f);
        if (curtain && (xx === x || xx === x + w - 1)) c = [0.82, 0.36, 0.28];
        set({ id, layer: lay, haze: hz, mode: 2, e: 0.9, grp: flicker ? 4 : 0, glow: small ? 0.12 : 0.2, sig: 2.2 });
        px(xx, yy, c);
      } else {
        const streak = (xx - x) + (yy - y) === Math.floor(w / 2) + 1;
        set({ id, layer: lay, haze: hz, mat: GLASS });
        px(xx, yy, streak ? [0.5, 0.46, 0.66] : [0.18, 0.2, 0.34], [0, -0.3, 0.95]);
      }
    }
    if (lit) addLight(x + w / 2, y + h / 2, 3, [1, 0.72, 0.42], small ? 0.3 : 0.6, small ? 7 : 13, flicker ? 4 : 0, [lay]);
    // sill snow
    set({ id: F.sill, layer: lay, haze: hz });
    const sy = small ? y + h : y + h + 1;
    for (let xx = x - (small ? 0 : 2); xx <= x + w - 1 + (small ? 0 : 2); xx++) px(xx, sy, [0.93, 0.93, 0.98], [0, -0.8, 0.6]);
    if (!small) for (let xx = x - 1; xx <= x + w; xx++) if (hash(xx, y) > 0.5) px(xx, sy - 0, [0.93, 0.93, 0.98], [0, -0.9, 0.4]);
  }
  function door(x, base, w, h, col, lay, opts = {}) {
    const top = base - h;
    set({ id: F.door, layer: lay });
    for (let y = top - 1; y < base; y++) for (let xx = x - 1; xx <= x + w; xx++) px(xx, y, [0.88, 0.86, 0.82]);
    for (let y = top; y < base; y++) for (let xx = x; xx < x + w; xx++) {
      const panel = (xx === x + 1 || xx === x + w - 2) && y > top + 1 && y < base - 2;
      px(xx, y, panel ? scale(col, 0.75) : col, panel ? [0.3, 0, 0.95] : [0, 0, 1]);
    }
    px(x + w - 2, top + Math.round(h * 0.55), [0.95, 0.8, 0.4]);
    if (opts.wreath) {
      const cx = x + (w >> 1), cy = top + 3;
      set({ id: F.wreath, layer: lay });
      for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-2, 0], [2, 0], [-2, 1], [2, 1], [-1, 2], [0, 2], [1, 2]]) px(cx + dx - (w % 2 ? 0 : 0.5), cy + dy, [0.13, 0.4, 0.2], norm(dx * 0.3, dy * 0.3, 1));
      px(cx, cy + 2, [0.9, 0.15, 0.15]); px(cx - 1, cy + 2, [0.9, 0.15, 0.15]);
    }
    // step of snow
    set({ id: F.sill, layer: lay });
    for (let xx = x - 2; xx <= x + w + 1; xx++) px(xx, base - 1, [0.93, 0.93, 0.98], [0, -0.9, 0.4]);
    if (opts.lantern) {
      set({ id: F.lamp, layer: lay, mode: 2, e: 1.5, glow: 1.0, sig: 1.8 });
      const lx = x + w + 2, ly = top + 2;
      px(lx, ly, [1, 0.82, 0.5]); px(lx, ly + 1, [1, 0.82, 0.5]);
      addLight(lx, ly, 3, [1, 0.72, 0.42], 0.8, 14, 0, [lay]);
    }
  }
  function chimney(x, top, bottom, lay, hz) {
    set({ id: F.chimney, layer: lay, haze: hz });
    for (let y = top; y < bottom; y++) for (let xx = x; xx < x + 4; xx++) {
      const mortar = (y - top) % 3 === 2 || ((xx - x + (((y - top) / 3 | 0) % 2) * 2) % 4 === 0 && (y - top) % 3 !== 2);
      px(xx, y, mortar ? [0.5, 0.34, 0.32] : [0.56, 0.24, 0.2], xx === x + 3 ? [0.6, 0, 0.8] : [0, 0, 1]);
    }
    set({ id: F.roofSnow, layer: lay, haze: hz });
    for (let xx = x - 1; xx <= x + 4; xx++) { px(xx, top - 1, [0.94, 0.94, 0.99], [0, -1, 0.2]); px(xx, top, [0.94, 0.94, 0.99], [0, -0.3, 0.95]); }
    chimneys.push({ x: x + 1.5, y: top - 2, lay });
  }

  // ---------- house recipes ----------
  function wallPixel(x, y, h, rowFromBase) {
    const board = h.style === 'board';
    const groove = board && rowFromBase % 3 === 2;
    const n = groove ? [0, 0.5, 0.86] : board && rowFromBase % 3 === 0 ? [0, -0.2, 0.98] : [0, 0, 1];
    const grain = (noise2(x / 6, y / 2, h.seed) - 0.5) * 0.06;
    let c = mix(h.col, [0, 0, 0], groove ? 0.12 : 0);
    c = [c[0] + grain, c[1] + grain, c[2] + grain];
    if (x === h.x0 || x === h.x0 + h.w - 1) c = [0.86, 0.84, 0.8]; // corner boards
    px(x, y, c, n);
  }
  function gableHouse(h) {
    const { x0, w, base, wallH, roofH, layer: lay, haze: hz } = h;
    const wt = base - wallH, cx = x0 + (w - 1) / 2, halfW = w / 2;
    const line = x => wt - roofH + roofH * Math.abs(x - cx) / halfW; // roof line, extended past the walls
    set({ id: F.wall, layer: lay, haze: hz });
    for (let x = x0; x < x0 + w; x++) for (let y = Math.ceil(line(x)); y < base; y++) {
      set({ id: F.wall, layer: lay, haze: hz, shade: y - line(x) < 1.5 ? 0.7 : y - line(x) < 3 ? 0.86 : 1 });
      wallPixel(x, y, h, base - 1 - y);
    }
    // verge and its snow
    const over = lay >= 5 ? 3 : 2, s = roofH / halfW;
    for (let x = x0 - over; x < x0 + w + over; x++) {
      const ly = Math.round(line(x)), side = x < cx ? -1 : 1;
      set({ id: F.roof, layer: lay, haze: hz });
      px(x, ly - 1, [0.24, 0.18, 0.2], [0, 0.4, 0.9]); px(x, ly - 2, [0.3, 0.22, 0.24], [0, 0.2, 0.98]);
      const th = (lay >= 5 ? 3 : 2) + Math.round(noise1(x * 0.35, h.seed) * 1.6) + (Math.abs(x - cx) < 2 ? 1 : 0);
      set({ id: F.roofSnow, layer: lay, haze: hz });
      for (let k = 0; k < th; k++) {
        const y = ly - 3 - k;
        const n = k === th - 1 ? norm(side * s, -1, 0.35) : k === 0 ? [0, 0.35, 0.94] : [side * 0.15, -0.25, 0.96];
        px(x, y, [0.94, 0.94, 0.99], n);
      }
    }
    // lip of snow curling over the eave ends, icicles under them
    for (const [ex, dir] of [[x0 - over, -1], [x0 + w + over - 1, 1]]) {
      const ly = Math.round(line(ex));
      set({ id: F.roofSnow, layer: lay, haze: hz });
      px(ex + dir, ly - 3, [0.94, 0.94, 0.99], [dir * 0.5, 0, 0.85]); px(ex + dir, ly - 2, [0.9, 0.9, 0.97], [dir * 0.3, 0.4, 0.85]);
      set({ id: F.icicle, layer: lay, haze: hz, mat: ICE });
      for (let i = 0; i < 3; i++) {
        const ix = ex - dir * i * 2, len = 1 + Math.floor(hash(ix, h.seed) * 4);
        const iy = Math.round(line(ix));
        for (let k = 0; k < len; k++) px(ix, iy + k, [0.78, 0.88, 0.98], [0.3, 0, 0.95]);
      }
    }
    // attic window in the gable
    if (roofH >= 10 && lay >= 5) windowAt(Math.round(cx) - 1, wt - Math.round(roofH * 0.45), 3, 3, h.attic, lay, hz);
    houseOpenings(h, wt);
    // Christmas lights under the verge
    if (h.lights) {
      const pts = [];
      for (let x = x0; x < x0 + w; x++) pts.push([x, Math.round(line(x)) + 1]);
      wireTo(pts, h.lights, lay);
    }
    if (h.chimney) {
      const chx = Math.round(cx + halfW * 0.45);
      chimney(chx, Math.round(line(chx + 2)) - 7, Math.round(line(chx + 2)) - 2, lay, hz);
    }
  }
  function eaveHouse(h) {
    const { x0, w, base, wallH, roofH, layer: lay, haze: hz } = h;
    const wt = base - wallH, rt = wt - roofH, over = lay >= 5 ? 3 : 2, inset = h.hip ? Math.round(roofH * 0.8) : 0;
    set({ id: F.wall, layer: lay, haze: hz });
    for (let x = x0; x < x0 + w; x++) for (let y = wt; y < base; y++) {
      set({ id: F.wall, layer: lay, haze: hz, shade: y - wt < 2 ? 0.66 : y - wt < 4 ? 0.85 : 1 });
      wallPixel(x, y, h, base - 1 - y);
    }
    if (h.chimney) {
      const chx = x0 + Math.round(w * (h.seed % 2 ? 0.25 : 0.68));
      chimney(chx, rt - 5, rt + Math.round(roofH * 0.6), lay, hz);
    }
    // snow-covered roof plane, seen pitched
    for (let y = rt; y < wt - 1; y++) {
      const f = (y - rt) / roofH, ins = Math.round(inset * (1 - f));
      for (let x = x0 - over + ins; x < x0 + w + over - ins; x++) {
        const nearRidge = y - rt < 2, hipL = h.hip && x - (x0 - over + ins) < 2, hipR = h.hip && (x0 + w + over - ins) - x <= 2;
        const bare = lay >= 5 && h.bare && y > wt - 5 && noise2(x / 4, y / 2, h.seed) > 0.62;
        let n = nearRidge ? norm(0, -1, 0.25) : norm(0, -0.62, 0.78);
        if (hipL) n = norm(-0.6, -0.55, 0.55); if (hipR) n = norm(0.6, -0.55, 0.55);
        const drift = (noise2(x / 9 + y * 0.3, y / 2, h.seed + 3) - 0.5) * 0.25;
        n = norm(n[0] + drift, n[1], n[2]);
        if (bare) { set({ id: F.roof, layer: lay, haze: hz }); px(x, y, [0.32, 0.22, 0.24], [0, -0.62, 0.78]); }
        else { set({ id: F.roofSnow, layer: lay, haze: hz }); px(x, y, [0.94, 0.94, 0.99], n); }
      }
    }
    // overhanging lip and fascia
    set({ id: F.roofSnow, layer: lay, haze: hz });
    for (let x = x0 - over; x < x0 + w + over; x++) px(x, wt - 1, [0.9, 0.9, 0.97], [0, 0.25, 0.97]);
    set({ id: F.roof, layer: lay, haze: hz });
    for (let x = x0 - over + 1; x < x0 + w + over - 1; x++) px(x, wt, [0.24, 0.18, 0.2], [0, 0.4, 0.9]);
    set({ id: F.icicle, layer: lay, haze: hz, mat: ICE });
    for (let x = x0 - over + 2; x < x0 + w + over - 2; x++) if (hash(x, h.seed + 9) > 0.72) {
      const len = 1 + Math.floor(hash(x, h.seed + 10) * (lay >= 5 ? 4 : 2));
      for (let k = 1; k <= len; k++) px(x, wt + k, [0.78, 0.88, 0.98], [0.3, 0, 0.95]);
    }
    houseOpenings(h, wt + 1);
    if (h.lights) scallops(x0 - 1, x0 + w, wt + 1, h.lights, lay, lay >= 5 ? 8 : 6, lay >= 5 ? 2 : 1);
  }
  function houseOpenings(h, wt) {
    const { x0, w, base, layer: lay, haze: hz } = h, small = lay < 5;
    const ww = small ? 3 : 5, wh = small ? 4 : 7, gap = small ? 7 : 11;
    const floors = small ? 1 : (base - wt >= 27 ? 2 : 1);
    const cols = Math.max(1, Math.floor((w - 4) / gap));
    const doorCol = small ? -1 : Math.floor(hash(h.seed, 61) * cols);
    const r = rng(h.seed * 17);
    for (let f = 0; f < floors; f++) {
      const y = small ? wt + 4 : (floors === 2 ? (f === 0 ? wt + 4 : wt + 17) : wt + 5);
      for (let c = 0; c < cols; c++) {
        const x = Math.round(x0 + (w - (cols - 1) * gap - ww) / 2 + c * gap);
        if (f === floors - 1 && c === doorCol) {
          door(x, base, 6, 11, h.door, lay, { wreath: r() < 0.75, lantern: r() < 0.5 });
          continue;
        }
        windowAt(x, y, ww, wh, r() < h.litShare, lay, hz, { curtain: r() < 0.4, flicker: r() < 0.08 });
      }
    }
  }

  // ---------- plane 4: back row ----------
  const COLS = [[0.62, 0.2, 0.2], [0.7, 0.55, 0.32], [0.22, 0.45, 0.48], [0.32, 0.38, 0.58], [0.26, 0.44, 0.3], [0.86, 0.8, 0.68], [0.74, 0.42, 0.44], [0.45, 0.3, 0.45]];
  const DOORS = [[0.3, 0.18, 0.14], [0.16, 0.3, 0.22], [0.5, 0.14, 0.14], [0.2, 0.24, 0.4]];
  const THEMES = ['multi', 'warm', 'multi', 'redgold', 'warm', 'icy'];
  {
    const rb = rng(71);
    for (let x = 2 - MARGIN, i = 0; x < W + MARGIN - 10; i++) {
      const w = 16 + Math.floor(rb() * 12), wallH = 10 + Math.floor(rb() * 6), roofH = 6 + Math.floor(rb() * 5);
      const h = { x0: x, w, base: 162, wallH, roofH, layer: 4, haze: 0.14, col: COLS[Math.floor(rb() * COLS.length)], style: rb() < 0.6 ? 'board' : 'plaster',
        seed: 100 + i, litShare: 0.65, door: DOORS[0], lights: rb() < 0.5 ? THEMES[Math.floor(rb() * THEMES.length)] : null, chimney: rb() < 0.4, hip: rb() < 0.3, attic: false };
      (rb() < 0.5 ? gableHouse : eaveHouse)(h);
      x += w + 3 + Math.floor(rb() * 12);
    }
  }

  // ---------- plane 5: the street ----------
  set({ id: F.snow, layer: 5 });
  for (let y = 172; y < H; y++) for (let x = 0; x < W; x++) {
    const ripple = noise2(x / 10, y / 2, 81) - 0.5;
    px(x, y, [0.9, 0.9, 0.97], norm(ripple * 0.25, -0.8, 0.6), { shade: 1 });
  }
  // sled and cart ruts
  set({ id: F.track, layer: 5 });
  for (const [ty, s] of [[177, 82], [180, 83], [183, 84]]) for (let x = 0; x < W; x++) {
    const y = ty + Math.round((noise1(x / 40, s) - 0.5) * 3);
    if (noise1(x / 13, s + 5) > 0.25) px(x, y, [0.86, 0.86, 0.95], [0, 0.35, 0.94]);
  }

  // front row layout: houses, church, Christmas tree square
  const front = [];
  {
    const rf = rng(97);
    let x = 3, i = 0;
    while (x < W - 20) {
      if (x > 214 && x < 262 && !front.church) { front.church = x; x += 52; continue; }
      if (x > 410 && x < 440 && !front.square) { front.square = x; x += 70; continue; }
      const w = 26 + Math.floor(rf() * 14);
      if ((x < 230 && x + w > 222 && !front.church) || (x < 440 && x + w > 430 && !front.square)) { x += 4; continue; }
      if (x + w > W - 2) break;
      const gable = rf() < 0.55;
      front.push({ x0: x, w, base: 172, wallH: gable ? 21 + Math.floor(rf() * 9) : 23 + Math.floor(rf() * 9), roofH: gable ? 11 + Math.floor(rf() * 8) : 9 + Math.floor(rf() * 5),
        layer: 5, haze: 0, col: COLS[(i * 3 + Math.floor(rf() * 2)) % COLS.length], style: rf() < 0.65 ? 'board' : 'plaster', seed: 200 + i,
        litShare: 0.7, door: DOORS[Math.floor(rf() * DOORS.length)], lights: rf() < 0.85 ? THEMES[Math.floor(rf() * THEMES.length)] : null,
        chimney: rf() < 0.55, hip: rf() < 0.35, bare: rf() < 0.4, attic: rf() < 0.6, gable });
      x += w + 4 + Math.floor(rf() * 6); i++;
    }
  }
  for (const h of front) (h.gable ? gableHouse : eaveHouse)(h);

  // contact shade where front walls meet the snow
  for (const h of front) for (let x = h.x0 - 1; x <= h.x0 + h.w; x++) for (let k = 0; k < 3; k++) {
    shadeStreet(x, 172 + k, [0.72, 0.84, 0.93][k]);
  }

  // church: gable front, tower with spire, stained glass
  {
    const x0 = front.church, w = 46, base = 172, wallH = 36, roofH = 20, cx = x0 + (w - 1) / 2;
    const h = { x0, w, base, wallH, roofH, layer: 5, haze: 0, col: [0.86, 0.82, 0.76], style: 'plaster', seed: 333, door: DOORS[0], lights: 'warm', attic: false, litShare: 1 };
    const wt = base - wallH, halfW = w / 2, line = x => wt - roofH + roofH * Math.abs(x - cx) / halfW;
    for (let x = x0; x < x0 + w; x++) for (let y = Math.ceil(line(x)); y < base; y++) {
      set({ id: F.churchWall, layer: 5, shade: y - line(x) < 1.5 ? 0.7 : y - line(x) < 3 ? 0.86 : 1 });
      const stone = ((y - base) % 4 === 0 || (x + (((y - base) / 4 | 0) % 2) * 3) % 6 === 0) && noise2(x / 3, y / 3, 5) > 0.55;
      px(x, y, stone ? [0.76, 0.72, 0.68] : [0.88, 0.84, 0.78], stone ? [0, 0.3, 0.95] : [0, 0, 1]);
    }
    // verge + snow (reuse the gable logic by drawing a gable house frame without openings)
    for (let x = x0 - 3; x < x0 + w + 3; x++) {
      const ly = Math.round(line(x)), side = x < cx ? -1 : 1;
      set({ id: F.roof, layer: 5 }); px(x, ly - 1, [0.24, 0.2, 0.26], [0, 0.4, 0.9]); px(x, ly - 2, [0.3, 0.26, 0.32]);
      set({ id: F.roofSnow, layer: 5 });
      const th = 3 + Math.round(noise1(x * 0.3, 9) * 1.5);
      for (let k = 0; k < th; k++) px(x, ly - 3 - k, [0.94, 0.94, 0.99], k === th - 1 ? norm(side * 0.9, -1, 0.35) : k === 0 ? [0, 0.35, 0.94] : [side * 0.15, -0.25, 0.96]);
    }
    { const pts = []; for (let x = x0; x < x0 + w; x++) pts.push([x, Math.round(line(x)) + 1]); wireTo(pts, 'warm', 5); }
    // stained windows on both sides of the tower
    const glass = [[1, 0.7, 0.35], [0.95, 0.42, 0.45], [0.45, 0.58, 0.98], [0.5, 0.85, 0.5]];
    for (const wx of [x0 + 5, x0 + w - 10]) {
      const top = wt + 4, ww = 5, wh = 16;
      set({ id: F.stained, layer: 5 });
      for (let y = top - 1; y <= top + wh; y++) for (let x = wx - 1; x <= wx + ww; x++) {
        const arch = y < top + 2 && Math.abs(x - (wx + 2)) > 1 + (y - top + 1);
        if (arch) continue;
        const frame = x === wx - 1 || x === wx + ww || y === top + wh || (y === top - 1);
        const lead = (x - wx) === 2 || (y - top) % 4 === 3;
        if (frame || lead) { set({ id: F.stained, layer: 5 }); px(x, y, frame ? [0.7, 0.66, 0.62] : [0.22, 0.16, 0.18]); continue; }
        set({ id: F.stained, layer: 5, mode: 2, e: 0.85, glow: 0.22, sig: 2.4 });
        px(x, y, glass[((x - wx > 2 ? 1 : 0) + ((y - top) / 4 | 0)) % 4]);
      }
      addLight(wx + 2, top + 8, 3, [1, 0.7, 0.5], 0.7, 14, 0, [5]);
      set({ id: F.sill, layer: 5 });
      for (let x = wx - 2; x <= wx + ww + 1; x++) px(x, top + wh + 1, [0.93, 0.93, 0.98], [0, -0.8, 0.6]);
    }
    // tower
    const tw = 14, tx = Math.round(cx - tw / 2) + 1, tTop = wt - roofH - 14;
    for (let x = tx; x < tx + tw; x++) for (let y = tTop; y < base; y++) {
      set({ id: F.churchWall, layer: 5, shade: x === tx || x === tx + tw - 1 ? 0.9 : 1 });
      const quoin = (x === tx || x === tx + tw - 1) && ((y - tTop) % 4 < 2);
      px(x, y, quoin ? [0.78, 0.74, 0.7] : [0.9, 0.86, 0.8], x === tx + tw - 1 ? [0.5, 0, 0.87] : x === tx ? [-0.5, 0, 0.87] : [0, 0, 1]);
    }
    // cornice + snow on top of the tower body
    set({ id: F.roofSnow, layer: 5 });
    for (let x = tx - 1; x <= tx + tw; x++) { px(x, tTop, [0.94, 0.94, 0.99], [0, -1, 0.3]); px(x, tTop + 1, [0.9, 0.9, 0.97], [0, 0.3, 0.95]); }
    // belfry opening with bell
    set({ id: F.steeple, layer: 5 });
    for (let y = tTop + 4; y < tTop + 13; y++) for (let x = tx + 4; x < tx + 10; x++) {
      if (y < tTop + 6 && Math.abs(x - (tx + 6.5)) > 1.5 + (y - tTop - 4)) continue;
      px(x, y, [0.12, 0.1, 0.16], [0, 0.6, 0.8]);
    }
    for (let y = tTop + 8; y < tTop + 12; y++) for (let x = tx + 6 - (y > tTop + 9 ? 1 : 0); x <= tx + 7 + (y > tTop + 9 ? 1 : 0); x++) px(x, y, [0.78, 0.6, 0.3], norm((x - tx - 6.5) * 0.5, -0.2, 0.9));
    // clock
    const cyc = tTop + 19;
    for (let y = cyc - 3; y <= cyc + 3; y++) for (let x = tx + 4; x <= tx + 10; x++) {
      const d = Math.hypot(x - (tx + 7), y - cyc);
      if (d > 3.3) continue;
      set({ id: F.steeple, layer: 5 });
      const hand = (x === tx + 7 && y <= cyc && y >= cyc - 2) || (y === cyc && x >= tx + 7 && x <= tx + 8);
      px(x, y, d > 2.4 ? [0.3, 0.26, 0.3] : hand ? [0.2, 0.16, 0.2] : [0.96, 0.92, 0.8], norm((x - tx - 7) * 0.2, (y - cyc) * 0.2, 1));
    }
    // arched door, open and lit
    set({ id: F.door, layer: 5 });
    const dx = tx + 3, dTop = base - 15;
    for (let y = dTop - 1; y < base; y++) for (let x = dx - 1; x < dx + 9; x++) {
      const arch = y < dTop + 3 && Math.abs(x - (dx + 3.5)) > 2 + (y - dTop) * 1.2;
      if (arch) continue;
      const frame = x === dx - 1 || x === dx + 8 || y === dTop - 1;
      const leaf = x === dx || x === dx + 7 || x === dx + 1 || x === dx + 6;
      if (frame) { set({ id: F.door, layer: 5 }); px(x, y, [0.62, 0.56, 0.52]); }
      else if (leaf) { set({ id: F.door, layer: 5 }); px(x, y, [0.36, 0.2, 0.15], [0, 0, 1]); }
      else { set({ id: F.door, layer: 5, mode: 2, e: 1.1, glow: 0.3, sig: 2.6 }); px(x, y, mix([1, 0.72, 0.38], [1, 0.86, 0.6], (y - dTop) / 15)); }
    }
    addLight(dx + 3.5, base - 3, 6, [1, 0.72, 0.42], 1.3, 30, 0, [5]);
    // spire
    const sb = tTop - 1, sh = 34, half = tw / 2 + 1, scx = tx + (tw - 1) / 2;
    for (let y = sb - sh; y <= sb; y++) {
      const hw = half * (y - (sb - sh)) / sh;
      for (let x = Math.round(scx - hw); x <= Math.round(scx + hw); x++) {
        const side = x <= scx ? -1 : 1;
        const course = (sb - y) % 5 === 0;
        const snowy = course && hash(x + y * 3, 8) > 0.25 || (side < 0 && Math.abs(x - (scx - hw)) < 1.2 && hash(y, 12) > 0.5);
        set({ id: F.steeple, layer: 5 });
        if (snowy) { set({ id: F.roofSnow, layer: 5 }); px(x, y, [0.94, 0.94, 0.99], norm(side * 0.6, -0.8, 0.5)); }
        else px(x, y, [0.3, 0.32, 0.44], norm(side * 0.75, -0.15, 0.65));
      }
    }
    // golden star on the spire
    set({ id: F.treeStar, layer: 5, mode: 2, e: 1.5, grp: 5, glow: 1.6, sig: 1.6 });
    const sx = Math.round(scx), sy = sb - sh - 3;
    for (const [ax, ay] of [[0, -2], [0, -1], [0, 0], [0, 1], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, 2]]) px(sx + ax, sy + ay, [1, 0.86, 0.45]);
    addLight(sx, sy, 4, [1, 0.8, 0.45], 0.6, 10, 5, [5]);
    // eave-end icicles
    set({ id: F.icicle, layer: 5, mat: ICE });
    for (const ex of [x0 - 3, x0 - 1, x0 + w + 2, x0 + w]) { const iy = Math.round(line(ex)); for (let k = 0; k < 2 + (ex % 3); k++) px(ex, iy + k, [0.78, 0.88, 0.98], [0.3, 0, 0.95]); }
    for (let x = x0 - 1; x <= x0 + w; x++) for (let k = 0; k < 3; k++) { shadeStreet(x, 172 + k, [0.72, 0.84, 0.93][k]); }
  }

  // Christmas tree in the square, with spruces beside it
  {
    const sq = front.square, cx = sq + 35, base = 180;
    conifer(sq + 8, 174, 20, { tiers: 4, col: [0.13, 0.26, 0.24], snow: 0.55, seed: 501, id: F.pine, lay: 5 });
    conifer(sq + 62, 175, 17, { tiers: 3, col: [0.13, 0.26, 0.24], snow: 0.55, seed: 502, id: F.pine, lay: 5 });
    const tiers = conifer(cx, base, 62, { tiers: 6, width: 40, col: [0.12, 0.3, 0.22], snow: 0.45, seed: 503, id: F.tree, lay: 5 });
    // garlands: one swag per tier, colours chase along the string
    let k = 0;
    for (const t of tiers) {
      const y0 = t.ty + (t.by - t.ty) * 0.55, hw = t.hw * 0.55 * 0.95;
      for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) {
        const f = (x - (cx - hw)) / (2 * hw), y = Math.round(y0 + 2.2 * 4 * f * (1 - f) + (x - cx) * 0.12);
        set({ id: F.wire, layer: 5 }); px(x, y, [0.1, 0.16, 0.12]);
        if ((x + 1000) % 3 === 0) {
          const cols = BULBS.multi, c = hex(cols[k % 4]), g = 1 + (k % 3); k++;
          set({ id: F.bulb, layer: 5, mode: 2, e: 1.5, grp: g, glow: 2.4, sig: 1.25 }); px(x, y + 1, c);
          addLight(x, y + 1, 2.5, c, 0.6, 6, g, [5]);
        }
      }
    }
    set({ id: F.treeStar, layer: 5, mode: 2, e: 1.5, grp: 5, glow: 3.2, sig: 2 });
    const sx = Math.round(cx), sy = base - 62 - 3;
    for (const [ax, ay] of [[0, -3], [0, -2], [0, -1], [0, 0], [0, 1], [-1, 0], [1, 0], [-2, 0], [2, 0], [-3, 0], [3, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, 2]]) px(sx + ax, sy + ay, [1, 0.88, 0.5]);
    addLight(sx, sy, 4, [1, 0.8, 0.45], 1.0, 16, 5, [5]);
    // snow mound at the foot
    set({ id: F.snow, layer: 5 });
    for (let x = cx - 12; x <= cx + 12; x++) { const hgt = Math.round(3 * Math.sqrt(Math.max(0, 1 - ((x - cx) / 12) ** 2))); for (let y = base - hgt; y < base + 1; y++) px(x, y, [0.92, 0.92, 0.98], norm((x - cx) * 0.06, -0.9, 0.4)); }
  }

  // street lamps
  for (const lx of [44, 128, 206, 304, 404, 500, 576]) {
    const base = 186, top = base - 26;
    set({ id: F.lampPost, layer: 5 });
    for (let y = top + 5; y < base; y++) { px(lx, y, [0.14, 0.14, 0.18], [-0.5, 0, 0.87]); px(lx + 1, y, [0.16, 0.16, 0.2], [0.5, 0, 0.87]); }
    for (let x = lx - 1; x <= lx + 2; x++) { px(x, base - 1, [0.14, 0.14, 0.18]); px(x, base - 2, [0.16, 0.16, 0.2]); }
    for (let x = lx - 2; x <= lx + 3; x++) px(x, top, [0.14, 0.14, 0.18]);
    for (let x = lx - 1; x <= lx + 2; x++) px(x, top + 4, [0.14, 0.14, 0.18]);
    set({ id: F.roofSnow, layer: 5 });
    for (let x = lx - 2; x <= lx + 3; x++) px(x, top - 1, [0.94, 0.94, 0.99], [0, -1, 0.3]);
    set({ id: F.lamp, layer: 5, mode: 2, e: 1.5, glow: 0.9, sig: 3.2 });
    for (let y = top + 1; y <= top + 3; y++) for (let x = lx - 1; x <= lx + 2; x++) px(x, y, x === lx - 1 || x === lx + 2 ? [1, 0.72, 0.4] : [1, 0.86, 0.58]);
    addLight(lx + 0.5, top + 2, 10, [1, 0.72, 0.42], 0.8, 40, 0, [5, 6]);
  }

  // ---------- plane 6: foreground snowbank, fence, bushes ----------
  const bankTop = x => Math.round(190 + 3 * noise1(x / 20, 91) + 1.5 * noise1(x / 6, 92));
  for (let x = 0; x < W; x++) {
    const t = bankTop(x), slope = bankTop(x + 1) - bankTop(x - 1);
    for (let y = t; y < H; y++) {
      set({ id: F.bank, layer: 6 });
      const k = y - t;
      px(x, y, [0.86, 0.86, 0.94], k === 0 ? norm(slope * 0.4, -1, 0.3) : k < 3 ? norm(slope * 0.3, -0.5, 0.85) : [0, -0.1, 1]);
    }
  }
  // fence runs
  for (const [fx0, fx1] of [[8, 96], [150, 196], [330, 392], [516, 596]]) {
    set({ id: F.fence, layer: 6 });
    for (let x = fx0; x <= fx1; x++) {
      const t = bankTop(x);
      for (const ry of [t - 4, t - 8]) px(x, ry, [0.36, 0.26, 0.22], [0, -0.2, 0.98]);
    }
    for (let x = fx0; x <= fx1; x += 9) {
      const t = bankTop(x);
      set({ id: F.fence, layer: 6 });
      for (let y = t - 11; y < t + 1; y++) { px(x, y, [0.38, 0.27, 0.22], [-0.4, 0, 0.9]); px(x + 1, y, [0.33, 0.24, 0.2], [0.5, 0, 0.86]); }
      set({ id: F.bank, layer: 6 });
      px(x, t - 12, [0.94, 0.94, 0.99], [0, -1, 0.2]); px(x + 1, t - 12, [0.94, 0.94, 0.99], [0, -1, 0.2]);
    }
    set({ id: F.bank, layer: 6 });
    for (let x = fx0; x <= fx1; x++) if (noise1(x / 5, fx0) > 0.4) px(x, bankTop(x) - 9, [0.94, 0.94, 0.99], [0, -1, 0.3]);
  }
  // bushes
  for (const [bx, bw, bh] of [[112, 12, 6], [214, 9, 5], [300, 14, 7], [408, 10, 5], [470, 13, 6], [590, 10, 5]]) {
    const t = bankTop(bx);
    for (let x = bx - bw / 2; x <= bx + bw / 2; x++) {
      const u = (x - bx) / (bw / 2), hh = Math.round(bh * Math.sqrt(Math.max(0, 1 - u * u)) * (0.8 + 0.4 * hash(x, bx)));
      for (let y = t - hh; y <= t + 1; y++) {
        const snowy = y - (t - hh) < 2 + (hash(x * 5 + y, bx) > 0.6 ? 1 : 0);
        set({ id: F.bush, layer: 6 });
        px(x, y, snowy ? [0.93, 0.93, 0.99] : [0.12, 0.24, 0.2], snowy ? norm(u * 0.5, -0.9, 0.4) : norm(u * 0.6, 0.1, 0.8));
      }
    }
  }

  const GROUPS = 6;
  // ---------- light: shadeBuffer per plane ----------
  // Lamps light the play plane and the foreground only (the engine's rule), so only the street plane gets them.
  // Christmas bulbs spill at a steady level; their own glow and bloom twinkle (below).
  const TILE = 40, TX = Math.ceil(WP / TILE), TY = Math.ceil(H / TILE);
  const lamps = lights.filter(l => l.layers.some(v => v >= 5)).map(l => ({
    x: l.x + MARGIN, y: l.y, radius: Math.max(1, l.R * 0.6),
    color: [0, 1, 2].map(c => S2L[Math.round(l.col[c] * 255)] * l.I * LAMP_GAIN * (l.g >= 1 && l.g <= 3 ? BULB_LEVEL : 1)) }));
  const tileLamps = [];
  for (let ty = 0; ty < TY; ty++) for (let tx = 0; tx < TX; tx++) {
    const x0 = tx * TILE, y0 = ty * TILE, x1 = x0 + TILE, y1 = y0 + TILE;
    tileLamps.push(lamps.filter(l => { const r = ENV.lights.cutoff * l.radius + 1;
      return l.x + r >= x0 && l.x - r <= x1 && l.y + r >= y0 && l.y - r <= y1; }));
  }
  const lampsAt = (xp, y) => tileLamps[((y / TILE) | 0) * TX + ((xp / TILE) | 0)];
  for (let pl = 0; pl < 6; pl++) {
    const P = planes[pl];
    for (let ty = 0; ty < TY; ty++) for (let tx = 0; tx < TX; tx++) {
      const x0 = tx * TILE, y0 = ty * TILE, w = Math.min(TILE, WP - x0), h = Math.min(TILE, H - y0);
      const img = shadeBuffer(P.pb, ENV, { x: x0, y: y0, w, h, bg: 0, lamps: pl === 5 ? tileLamps[ty * TX + tx] : [] });
      for (let y = 0; y < h; y++) P.shaded.set(img.data.subarray(y * w * 4, (y + 1) * w * 4), ((y0 + y) * WP + x0) * 4);
    }
  }
  // bloom: every emitter spreads a little light into the air around it, on its own plane
  const buf = (arr, g) => arr[g] || (arr[g] = new Float32Array(NP * 3));
  for (const P of planes) for (let p = 0; p < NP; p++) {
    if (!P.gAmp[p] || !P.pb.aux[p * 4]) continue;
    const G = buf(P.G, P.grp[p]), sg = P.gSig[p], R = Math.ceil(sg * 2.5), x0 = p % WP, y0 = (p / WP) | 0, i0 = p * 4, A = P.pb.albedo;
    const amp = P.gAmp[p] / (2 * Math.PI * sg * sg);
    for (let y = Math.max(0, y0 - R); y <= Math.min(H - 1, y0 + R); y++)
      for (let x = Math.max(0, x0 - R); x <= Math.min(WP - 1, x0 + R); x++) {
        const w = amp * Math.exp(-((x - x0) ** 2 + (y - y0) ** 2) / (2 * sg * sg)), j = (y * WP + x) * 3;
        G[j] += A[i0] / 255 * w; G[j + 1] += A[i0 + 1] / 255 * w; G[j + 2] += A[i0 + 2] / 255 * w;
      }
  }
  const activeG = [];
  for (let g = 0; g < GROUPS; g++) if (planes.some(P => P.G[g])) activeG.push(g);

  // ---------- the frame for one view: each plane slid by its own shift, nearest covering plane wins ----------
  const cAlb = new Uint8ClampedArray(N * 3), cShaded = new Uint8Array(N * 4), cSid = new Uint16Array(N), cOwn = new Uint16Array(N);
  const cHaze = new Float32Array(N), cGrp = new Uint8Array(N), cEm = new Uint8Array(N), cPl = new Uint8Array(N), cQ = new Int32Array(N);
  const cG = [];
  for (const g of activeG) cG[g] = new Float32Array(N * 3);
  let shifts = [0, 0, 0, 0, 0, 0], flakeShift = [0, 0, 0], viewKey = '', dirty = true;
  function composite() {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let pl = 5, q = 0;
      for (; pl > 0; pl--) { const xp = x - shifts[pl] + MARGIN; if (xp >= 0 && xp < WP && planes[pl].pb.aux[(q = y * WP + xp) * 4]) break; }
      if (pl === 0) q = y * WP + x - shifts[0] + MARGIN;
      const P = planes[pl], s = y * W + x, j = s * 3, i = s * 4, iq = q * 4;
      cAlb[j] = P.pb.albedo[iq]; cAlb[j + 1] = P.pb.albedo[iq + 1]; cAlb[j + 2] = P.pb.albedo[iq + 2];
      cShaded[i] = P.shaded[iq]; cShaded[i + 1] = P.shaded[iq + 1]; cShaded[i + 2] = P.shaded[iq + 2];
      cSid[s] = P.sid[q]; cOwn[s] = pl < 5 ? pl + 1 : 0; cHaze[s] = P.haze[q]; cGrp[s] = P.grp[q]; cEm[s] = P.em[q];
      cPl[s] = pl; cQ[s] = q;
    }
    for (const g of activeG) {
      const dst = cG[g]; dst.fill(0);
      for (let pl = 0; pl < 6; pl++) {
        const src = planes[pl].G[g]; if (!src) continue;
        for (let y = 0; y < H; y++) {
          const row = y * WP + MARGIN - shifts[pl];
          for (let x = 0, j = y * W * 3, jq = row * 3; x < W; x++, j += 3, jq += 3) { dst[j] += src[jq]; dst[j + 1] += src[jq + 1]; dst[j + 2] += src[jq + 2]; }
        }
      }
    }
    dirty = false;
  }
  // A painted px is shaded again by the engine with the paint as its albedo, then the albedo is put back.
  function reshade(s, r, g, b, out) {
    const P = planes[cPl[s]], q = cQ[s], i = q * 4, A = P.pb.albedo, keep = [A[i], A[i + 1], A[i + 2]];
    if (P.pb.aux[i] === 255) { out[0] = r; out[1] = g; out[2] = b; return; }   // sky is unlit: paint shows as laid
    A[i] = r; A[i + 1] = g; A[i + 2] = b;
    const xp = q % WP, y = (q / WP) | 0;
    const img = shadeBuffer(P.pb, ENV, { x: xp, y, w: 1, h: 1, bg: 0, lamps: cPl[s] === 5 ? lampsAt(xp, y) : [] });
    A[i] = keep[0]; A[i + 1] = keep[1]; A[i + 2] = keep[2];
    out[0] = img.data[0]; out[1] = img.data[1]; out[2] = img.data[2];
  }

  // held-step twinkle: 0.5 s holds for the strings, a fast flicker for a few windows, a slow star pulse
  function levels(t) {
    const k = [1, 1, 1, 1, 1, 1], step = Math.floor(t * 2) % (PERIOD * 2);
    for (let g = 1; g <= 3; g++) k[g] = hash(step * 3 + g, 7) < 0.28 ? 0.25 : hash(step * 3 + g, 8) < 0.3 ? 0.7 : 1;
    k[4] = 0.78 + 0.22 * hash(Math.floor(t * 6) % (PERIOD * 6), 9);
    k[5] = 0.85 + 0.15 * Math.round((0.5 + 0.5 * Math.cos(t * 2 * Math.PI / 4)) * 3) / 3;
    return k;
  }

  // ---------- moving overlays: snow, smoke ----------
  const flakes = [];
  { const rs = rng(1234);
    for (let i = 0; i < 230; i++) {
      const depth = rs() < 0.5 ? 0 : rs() < 0.65 ? 1 : 2;
      flakes.push({ x: rs() * W, y: rs() * H, laps: depth + 1, amp: 1 + rs() * 3, ph: rs() * 6.283, m: 1 + Math.floor(rs() * 2), depth });
    } }
  const glow = new Float32Array(N * 3), q = v => Math.round(clamp(v, 0, 1) * 31) * 255 / 31;
  const SNOW_COL = [[0.78, 0.76, 0.9], [0.9, 0.88, 0.97], [0.99, 0.97, 1.0]];

  return {
    width: W, height: H, period: 48, features,
    // The editor reports the visible window in artwork px; planes slide by (1 - f) of its distance from centre.
    setView(view) {
      const d = view.x - (W - view.width) / 2;
      const next = FACTOR.map(f => clamp(Math.round((1 - f) * d), -MARGIN, MARGIN));
      const flakes = FLAKE_FACTOR.map(f => Math.round((1 - f) * d));
      const key = next.join(',') + '|' + flakes.join(',');
      if (key === viewKey) return false;
      viewKey = key; shifts = next; flakeShift = flakes; dirty = true;
      return true;
    },
    // Local brush marks on a background plane are stored relative to that plane, so they slide with it.
    placementAt(owner) {
      if(owner>=16)return santa.placementAt(owner);
      if (owner >= 1 && owner <= 5) return { id: owner, name: 'plane' + (owner - 1), x: shifts[owner - 1], y: 0 };
    },
    placement(name) {
      if(name.startsWith('santa/'))return santa.placement(name);
      const pl = /^plane(\d)$/.exec(name)?.[1];
      if (pl !== undefined && +pl < 5) return { id: +pl + 1, name, x: shifts[+pl], y: 0 };
    },
    draw(time, rgba, ids, paint, owners) {
      if (dirty) composite();
      ids.set(cSid); owners.set(cOwn);
      for (let p = 0, j = 0, i = 0; p < N; p++, j += 3, i += 4) {
        rgba[i] = cAlb[j]; rgba[i + 1] = cAlb[j + 1]; rgba[i + 2] = cAlb[j + 2]; rgba[i + 3] = 255;
      }
      santa.sample(time,rgba,ids,owners,inFront);
      time %= PERIOD;
      paint();
      const k = levels(time);
      glow.fill(0);
      for (const g of activeG) { const G = cG[g], kg = k[g]; for (let j = 0; j < glow.length; j++) glow[j] += G[j] * kg; }
      const px3 = [0, 0, 0];
      for (let p = 0, j = 0, i = 0; p < N; p++, j += 3, i += 4) {
        if(owners[p]>=16)continue;
        let r, g, b;
        if (rgba[i] !== cAlb[j] || rgba[i + 1] !== cAlb[j + 1] || rgba[i + 2] !== cAlb[j + 2]) {
          reshade(p, rgba[i], rgba[i + 1], rgba[i + 2], px3); r = px3[0]; g = px3[1]; b = px3[2];
        } else { r = cShaded[i]; g = cShaded[i + 1]; b = cShaded[i + 2]; }
        r /= 255; g /= 255; b /= 255;
        if (cEm[p] && cGrp[p]) {   // twinkle: scale an emitter's light in linear
          const kg = k[cGrp[p]];
          r = L2S(S2L[Math.round(r * 255)] * kg) / 255; g = L2S(S2L[Math.round(g * 255)] * kg) / 255; b = L2S(S2L[Math.round(b * 255)] * kg) / 255;
        }
        const h = cHaze[p];
        if (h) { const sc = skyRow[(p / W) | 0]; r += (sc[0] - r) * h; g += (sc[1] - g) * h; b += (sc[2] - b) * h; }
        rgba[i] = q(r + glow[j]); rgba[i + 1] = q(g + glow[j + 1]); rgba[i + 2] = q(b + glow[j + 2]);
      }
      // Contact shadows stay under the sack and boots on the snowy road.
      for(const [cx,cy,rx] of [[santa.x-18,188,12],[santa.x+14,187,10]]){
        for(let dy=-1;dy<=1;dy++)for(let dx=-rx;dx<=rx;dx++){
          const x=cx+dx,at=(cy+dy)*W+x;
          if(x<0||x>=W||dx*dx/(rx*rx)+dy*dy/2>1||(ids[at]!==F.snow&&ids[at]!==F.track))continue;
          for(let c=0;c<3;c++)rgba[at*4+c]*=[.81,.83,.89][c];
        }
      }
      santa.finish(rgba,owners,(x,y)=>lampsAt(clamp(x+MARGIN+12,0,WP-1),y+16).map(l=>({...l,x:l.x-MARGIN})));
      // chimney smoke: soft puffs rising and drifting with the wind (to the right)
      for (let c = 0; c < chimneys.length; c++) {
        const ch = chimneys[c], rise = ch.lay >= 5 ? 34 : 18;
        for (let n = 0; n < 6; n++) {
          const ph = ((time / PERIOD) * 2 + n / 6 + hash(c, 3)) % 1;
          const cx = Math.round(ch.x + shifts[planeOf(ch.lay)] + ph * rise * 0.55 + Math.sin(ph * 6 + c) * 1.5), cy = Math.round(ch.y - ph * rise);
          const rad = (ch.lay >= 5 ? 1.2 : 0.8) + ph * (ch.lay >= 5 ? 3.2 : 2), a = 0.5 * (1 - ph) * Math.min(1, ph * 6);
          for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
            if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad || x < 0 || y < 0 || x >= W || y >= H) continue;
            const i = (y * W + x) * 4, top = y < cy;
            const sc = top ? [232, 196, 214] : [170, 160, 196];
            for (let ch2 = 0; ch2 < 3; ch2++) rgba[i + ch2] = q((rgba[i + ch2] + (sc[ch2] - rgba[i + ch2]) * a) / 255);
          }
        }
      }
      // falling snow: three depths, whole px, closes on the loop
      for (const f of flakes) {
        const y = Math.round((f.y + f.laps * H * time / PERIOD) % H);
        const x = Math.round((((f.x + flakeShift[f.depth] + f.amp * Math.sin(f.ph + f.m * 2 * Math.PI * time / PERIOD)) % W) + W) % W);
        const c = SNOW_COL[f.depth], a = [0.55, 0.8, 1][f.depth];
        const pts = f.depth === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : f.depth === 1 && hash(f.x | 0, 2) > 0.5 ? [[0, 0], [1, 0]] : [[0, 0]];
        for (const [dx, dy] of pts) {
          const xx = x + dx, yy = y + dy;
          if (xx >= W || yy >= H) continue;
          const i = (yy * W + xx) * 4;
          for (let ch2 = 0; ch2 < 3; ch2++) rgba[i + ch2] = q((rgba[i + ch2] + (c[ch2] * 255 - rgba[i + ch2]) * a) / 255);
        }
      }
    },
  };
}

export const scenes = { 'snowy-town': { title: 'Snowy town at sunset', create } };
