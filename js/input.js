import { viewportScale } from './config.js';

// Swipes fire as soon as the finger has travelled far enough (no need to lift),
// which feels much faster on a phone.
const THRESHOLD = 26;

export function setupInput(surface, { left, right, up, down, pause, confirm }) {
  let id = null;
  let x0 = 0;
  let y0 = 0;

  surface.addEventListener('pointerdown', (e) => {
    id = e.pointerId;
    x0 = e.clientX;
    y0 = e.clientY;
    surface.setPointerCapture?.(id);
  });

  const track = (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < THRESHOLD * viewportScale()) return;
    id = null; // one action per touch
    if (Math.abs(dx) > Math.abs(dy)) (dx < 0 ? left : right)();
    else (dy < 0 ? up : down)();
  };
  surface.addEventListener('pointermove', track);
  surface.addEventListener('pointerup', (e) => { track(e); if (e.pointerId === id) id = null; });
  surface.addEventListener('pointercancel', () => { id = null; });

  const keys = {
    ArrowLeft: left, KeyA: left, ArrowRight: right, KeyD: right,
    ArrowUp: up, KeyW: up, Space: up, ArrowDown: down, KeyS: down,
    Escape: pause, KeyP: pause, Enter: confirm,
  };
  window.addEventListener('keydown', (e) => {
    const fn = keys[e.code];
    if (!fn || e.repeat) return;
    if (e.target instanceof HTMLInputElement) return;
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
    e.preventDefault();
    fn();
  });

  document.addEventListener('touchmove', (e) => {
    if (!e.target.closest('.panel')) e.preventDefault();
  }, { passive: false });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}
