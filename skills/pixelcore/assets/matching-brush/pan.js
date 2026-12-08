// Edge panning for artwork wider than its view (aspect above 2:1).
// The canvas is shown at the largest whole-number scale that fits the available height. When it
// is then wider than the stage, resting the pointer near the left or right edge scrolls the view;
// the closer to the edge, the faster. The wheel, trackpad, arrow keys (artwork page) and touch drag
// also pan. Panning pauses while a mouse button is held, so strokes are never dragged off course.
// Each change is reported as a 'viewchange' event on the canvas ({x, width} in artwork px) for parallax.
const canvas = document.getElementById('art'), stage = canvas.parentElement;
const art = document.documentElement.dataset.mode === 'art';
const main = document.querySelector('main');

const css = document.createElement('style');
css.textContent = `
.stage.panning { display: block; place-items: normal; justify-items: start; position: relative; overflow: hidden; }
.stage.panning canvas { justify-self: start; margin: 0; }
.stage.panning canvas { max-width: none; will-change: transform; }
.pan-hint { position: absolute; top: 0; bottom: 0; width: 44px; display: flex; align-items: center;
  justify-content: center; color: #fff; font: 28px/1 sans-serif; pointer-events: none; opacity: 0;
  transition: opacity .25s; text-shadow: 0 0 6px #0008; }
.pan-hint.left { left: 0; background: linear-gradient(90deg, #120c2466, transparent); }
.pan-hint.right { right: 0; background: linear-gradient(270deg, #120c2466, transparent); }
.stage.panning:hover .pan-hint.on { opacity: .85; }
@media (hover: none) { .stage.panning .pan-hint.on { opacity: .6; } }`;
document.head.append(css);

const hints = ['left', 'right'].map(side => {
  const d = document.createElement('div');
  d.className = 'pan-hint ' + side; d.setAttribute('aria-hidden', 'true');
  d.textContent = side === 'left' ? '‹' : '›';
  return d;
});

let enabled = false, offset = 0, maxOffset = 0, centerPad = 0, first = true, scale = 1, sent = '';
let pointer = null, held = false, drag = null, dragged = false, last = performance.now();

const clampOffset = v => Math.max(0, Math.min(maxOffset, v));
function apply() {
  offset = clampOffset(offset);
  canvas.style.transform = `translateX(${Math.round(centerPad - offset)}px)`;
  hints[0].classList.toggle('on', offset > 0.5);
  hints[1].classList.toggle('on', offset < maxOffset - 0.5);
  report();
}
// Tell the editor which part of the artwork is visible, in artwork px, so depth planes can follow it.
function report() {
  const w = canvas.width;
  const detail = enabled && maxOffset ? { x: offset / scale, width: Math.min(w, stage.clientWidth / scale) } : { x: 0, width: w };
  const key = detail.x.toFixed(2) + '/' + detail.width.toFixed(2);
  if (key === sent) return;
  sent = key;
  canvas.dispatchEvent(new CustomEvent('viewchange', { detail }));
}
function layout() {
  const w = canvas.width, h = canvas.height;
  if (!w || !h) return;
  const wide = w / h > 2;
  if (!wide) {
    if (enabled) {
      enabled = false; stage.classList.remove('panning'); hints.forEach(d => d.remove());
      for (const k of ['width', 'height', 'transform']) canvas.style[k] = '';
      stage.style.height = ''; main.style.width = ''; main.style.overflow = '';
    }
    report();
    return;
  }
  if (!enabled) { enabled = true; stage.classList.add('panning'); stage.append(...hints); }
  if (art) { main.style.width = '100vw'; main.style.overflow = 'hidden'; }
  else main.style.width = 'min(100%, 1180px)';
  const room = art ? innerHeight : Math.min(600, Math.max(240, innerHeight * 0.6));
  // The editor favours bigger pixels for painting: at least 2x when the window is tall enough.
  const k = Math.max(art || innerHeight < 2.6 * h ? 1 : 2, Math.floor(room / h)), cw = w * k;
  scale = k;
  canvas.style.width = cw + 'px'; canvas.style.height = h * k + 'px';
  stage.style.height = h * k + 'px';
  const sw = stage.clientWidth;
  const ratio = maxOffset ? offset / maxOffset : 0.5;
  maxOffset = Math.max(0, cw - sw); centerPad = Math.max(0, (sw - cw) / 2);
  offset = first ? maxOffset / 2 : ratio * maxOffset; first = false;
  apply();
}

stage.addEventListener('pointermove', e => {
  const r = stage.getBoundingClientRect();
  pointer = e.pointerType === 'mouse' || e.pointerType === 'pen' ? e.clientX - r.left : null;
  held = e.buttons !== 0;
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) dragged = true;
    offset = drag.offset - dx; apply();
  }
});
stage.addEventListener('pointerleave', () => { pointer = null; });
stage.addEventListener('pointerdown', e => {
  held = true;
  // Touch drags pan the artwork page. In the editor a touch draws, so it only pans the art view.
  if (art && enabled && e.pointerType === 'touch') { drag = { id: e.pointerId, x: e.clientX, offset }; dragged = false; }
});
addEventListener('pointerup', e => { held = false; if (drag?.id === e.pointerId) drag = null; });
addEventListener('pointercancel', () => { held = false; drag = null; });
// A drag that panned should not also toggle play on the artwork page.
canvas.addEventListener('click', e => { if (dragged) { e.stopImmediatePropagation(); dragged = false; } }, true);

stage.addEventListener('wheel', e => {
  if (!enabled || !maxOffset) return;
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (art || e.shiftKey ? e.deltaY : 0);
  if (!d) return;
  e.preventDefault(); offset += d; apply();
}, { passive: false });
addEventListener('keydown', e => {
  if (!art || !enabled || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault(); glide = (e.key === 'ArrowLeft' ? -1 : 1) * stage.clientWidth * 0.35;
});
let glide = 0;

function tick(now) {
  const dt = Math.min(50, now - last) / 16.67; last = now;
  if (enabled && maxOffset) {
    const sw = stage.clientWidth, zone = Math.min(art ? 180 : 110, sw * (art ? 0.18 : 0.12));
    let v = 0;
    if (pointer !== null && !held && !drag) {
      if (pointer < zone) v = -((1 - pointer / zone) ** 2);
      else if (pointer > sw - zone) v = ((pointer - (sw - zone)) / zone) ** 2;
    }
    if (v) { offset += v * 16 * dt; apply(); }
    if (glide) { const s = glide * 0.18; glide = Math.abs(glide) < 1 ? 0 : glide - s; offset += s; apply(); }
  }
  requestAnimationFrame(tick);
}

new MutationObserver(layout).observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] });
addEventListener('resize', layout);
layout(); requestAnimationFrame(tick);
