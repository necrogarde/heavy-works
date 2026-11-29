// The controls: the mouse and the keyboard. The mouse places and turns pieces in build mode; the
// keyboard chooses pieces, plays, resets and deletes.
//
// Held keys and one-shot presses are kept apart: a press is queued as a flag and taken once by
// the loop, so a press between two frames is never lost and never counted twice.

/** The one-shot actions the loop takes. */
export const ACTION = {
  PLAY: 1,
  RESET: 2,
  DELETE: 4,
  ROTATE: 8,
  CLEAR: 16,
  CONFIRM: 32,
  MUTE: 64,
  PANEL: 128,
};

const CONFIRM_KEYS = new Set(['Space', 'Enter']);
const DELETE_KEYS = new Set(['Delete', 'Backspace']);
const ROTATE_KEYS = new Set(['KeyR', 'KeyQ', 'KeyE']);
const PANEL_KEYS = new Set(['KeyH', 'Tab']);
const MUTE_KEYS = new Set(['KeyM']);

/**
 * The pointer's position on the canvas, in canvas pixels (the caller turns them into world
 * coordinates), and whether a button is down.
 */
export function createControls(canvas) {
  const pointer = {
    x: 0,
    y: 0,
    inside: false,
    down: false,
    justPressed: false,
    justReleased: false,
    button: 0,
  };
  let actions = 0;
  let keys = new Set();
  let wheelDelta = 0;

  function localPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  canvas.addEventListener('pointermove', (event) => {
    const point = localPoint(event);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.inside = true;
  });

  canvas.addEventListener('pointerleave', () => {
    pointer.inside = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    const point = localPoint(event);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.inside = true;
    pointer.down = true;
    pointer.justPressed = true;
    pointer.button = event.button;
    canvas.setPointerCapture?.(event.pointerId);
  });

  window.addEventListener('pointerup', (event) => {
    if (!pointer.down) return;
    pointer.down = false;
    pointer.justReleased = true;
    pointer.button = event.button;
    if (event.button === 2) {
      // The right button deletes the piece under it.
      actions |= ACTION.DELETE;
    }
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener(
    'wheel',
    (event) => {
      wheelDelta += Math.sign(event.deltaY);
      event.preventDefault();
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement) return;
    keys.add(event.code);
    if (event.repeat) return;
    if (CONFIRM_KEYS.has(event.code)) actions |= ACTION.CONFIRM;
    else if (DELETE_KEYS.has(event.code)) actions |= ACTION.DELETE;
    else if (ROTATE_KEYS.has(event.code)) actions |= ACTION.ROTATE;
    else if (PANEL_KEYS.has(event.code)) actions |= ACTION.PANEL;
    else if (MUTE_KEYS.has(event.code)) actions |= ACTION.MUTE;
    if (event.code === 'KeyP') actions |= ACTION.PLAY;
    if (event.code === 'Escape') actions |= ACTION.RESET;
    if (event.code === 'KeyC') actions |= ACTION.CLEAR;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) {
      event.preventDefault();
    }
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    pointer.down = false;
  });

  return {
    pointer,
    /** The one-shot actions since the last call, as ACTION flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** A flag the game can raise itself (the buttons on the page). */
    raise(flag) {
      actions |= flag;
    },
    isDown(code) {
      return keys.has(code);
    },
    takeWheel() {
      const value = wheelDelta;
      wheelDelta = 0;
      return value;
    },
    /** The pointer's edges, consumed once a frame. */
    takePresses() {
      const pressed = pointer.justPressed;
      const released = pointer.justReleased;
      pointer.justPressed = false;
      pointer.justReleased = false;
      return { pressed, released };
    },
  };
}
