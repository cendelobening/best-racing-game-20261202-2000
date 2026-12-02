// Keyboard and mouse input for Ember Ridge Rally.
// Arrow keys / WASD drive, R resets to the track (with a time penalty),
// Space or Enter starts, P pauses, M mutes. The mouse clicks the on-screen
// buttons; holding the mouse on the road ahead also steers toward it.

export const KEY_UP = ['ArrowUp', 'KeyW'];
export const KEY_DOWN = ['ArrowDown', 'KeyS'];
export const KEY_LEFT = ['ArrowLeft', 'KeyA'];
export const KEY_RIGHT = ['ArrowRight', 'KeyD'];

export function createInput() {
  return {
    keys: new Set(),
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
    pressed: new Set(),
  };
}

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) input.pressed.add(event.code);
    input.keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouseDown = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    input.mouseDown = true;
    updateMouse(input, event, canvas);
  });
  window.addEventListener('pointerup', () => {
    input.mouseDown = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    updateMouse(input, event, canvas);
  });
}

function updateMouse(input, event, canvas) {
  const rect = canvas.getBoundingClientRect();
  input.mouseX = (event.clientX - rect.left) * (canvas.width / rect.width);
  input.mouseY = (event.clientY - rect.top) * (canvas.height / rect.height);
}

/** True only on the frame the key went down; call once per frame per key. */
export function wasPressed(input, code) {
  if (input.pressed.has(code)) {
    input.pressed.delete(code);
    return true;
  }
  return false;
}

/** Clear the just-pressed set at the end of each frame. */
export function endFrameInput(input) {
  input.pressed.clear();
}

function keyHeld(input, codes) {
  return codes.some((code) => input.keys.has(code));
}

/**
 * Driving input for one frame: throttle -1..1, steer -1..1. The mouse steers
 * toward the pointer when held, so the game is playable with mouse alone.
 */
export function readDriveInput(input, car, camera) {
  let throttle = 0;
  if (keyHeld(input, KEY_UP)) throttle = 1;
  else if (keyHeld(input, KEY_DOWN)) throttle = -1;
  let steer = 0;
  if (keyHeld(input, KEY_LEFT)) steer -= 1;
  if (keyHeld(input, KEY_RIGHT)) steer += 1;
  if (input.mouseDown && steer === 0) {
    const world = camera.screenToWorld(input.mouseX, input.mouseY);
    const desired = Math.atan2(world.y - car.y, world.x - car.x);
    let diff = desired - car.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    steer = Math.max(-1, Math.min(1, diff * 2.2));
    if (Math.abs(diff) < 0.5) throttle = 1;
  }
  return { throttle, steer };
}
