// A renderer writes compact IDs alongside its visible pixels. A saved edit names the
// stable key, so registration order and animation-frame order can change on reload.
export function createFeatureCatalog() {
  const entries = [null], byKey = new Map();
  function add(key, label) {
    if (!byKey.has(key)) {
      if (entries.length > 65535) throw new RangeError('The feature buffer is full.');
      byKey.set(key, entries.length);
      entries.push({key, label});
    }
    return byKey.get(key);
  }
  // Automatic fallback for any painted surface with a known family and source pigment.
  // Pass its unlit RGB before the renderer adds shading, shadows or atmosphere.
  function pigment(family, rgb, label=family) {
    const tone = rgb.toString(16).padStart(6,'0');
    return add(family+'.'+tone,label+' · #'+tone);
  }
  return {entries, byKey, add, pigment};
}
