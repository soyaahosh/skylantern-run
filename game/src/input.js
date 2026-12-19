// input.js — keyboard (arrows/WASD, Q/E rudder, Shift/Ctrl throttle) plus
// hold-and-steer mouse / touch. Exposes a polled state and one-shot presses.

export const keys = new Set();
export const pointer = { down: false, x: 0, y: 0 }; // normalised -1..1 from centre
let pressedQueue = [];

export function initInput(canvas, toLogical) {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!e.repeat) pressedQueue.push(k);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => { keys.clear(); pointer.down = false; });

  const setPointer = (e) => {
    const p = toLogical(e.clientX, e.clientY);
    pointer.x = Math.max(-1, Math.min(1, (p.x - 640) / 420));
    pointer.y = Math.max(-1, Math.min(1, (p.y - 400) / 320));
  };
  canvas.addEventListener('pointerdown', (e) => { pointer.down = true; setPointer(e); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (pointer.down) setPointer(e); });
  canvas.addEventListener('pointerup', () => { pointer.down = false; });
  canvas.addEventListener('pointercancel', () => { pointer.down = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    pressedQueue.push(e.deltaY < 0 ? 'wheelup' : 'wheeldown');
  }, { passive: false });
}

/** Drain one-shot key presses since last frame. */
export function takePresses() {
  const out = pressedQueue;
  pressedQueue = [];
  return out;
}

const down = (...ks) => ks.some((k) => keys.has(k));

/** Current control axes: pitch/roll/rudder in -1..1, throttle delta -1..1. */
export function readControls() {
  let pitch = 0, roll = 0, rudder = 0, throttle = 0;
  if (down('arrowup', 'w')) pitch += 1;      // nose up (arcade convention)
  if (down('arrowdown', 's')) pitch -= 1;
  if (down('arrowleft', 'a')) roll -= 1;
  if (down('arrowright', 'd')) roll += 1;
  if (down('q')) rudder -= 1;
  if (down('e')) rudder += 1;
  if (down('shift')) throttle += 1;
  if (down('control', 'c')) throttle -= 1;
  if (pointer.down) {
    roll += pointer.x * 1.15;
    pitch += -pointer.y * 1.05;
  }
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  return { pitch: clamp(pitch), roll: clamp(roll), rudder, throttle };
}
