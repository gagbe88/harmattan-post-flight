// Keyboard and mouse input. The keys are held in a set and read as smooth axes every frame; the
// right mouse button steers with a virtual stick around the centre of the canvas. Discrete keys
// (view, flaps, gear, action, divert, mute, pause, help) are handed to the game once per press.

export function createInput(canvas) {
  return {
    canvas,
    keys: new Set(),
    throttle: 0.68,
    mouse: { x: 0, y: 0, right: false, inside: false },
    pressed: [],
  };
}

export function attachInput(input, handlers = {}) {
  const onKeyDown = (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Shift', 'Control', 'Tab'].includes(event.key)) {
      event.preventDefault();
    }
    if (!input.keys.has(key)) input.pressed.push(key);
    input.keys.add(key);
    handlers.onKey?.(key, event);
  };
  const onKeyUp = (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    input.keys.delete(key);
  };
  const onMouseMove = (event) => {
    const rect = input.canvas.getBoundingClientRect();
    input.mouse.x = ((event.clientX - rect.left) / rect.width) * 1000;
    input.mouse.y = ((event.clientY - rect.top) / rect.height) * 1000;
    input.mouse.inside = true;
  };
  const onMouseDown = (event) => {
    if (event.button === 2) {
      input.mouse.right = true;
      event.preventDefault();
    }
    handlers.onPointer?.();
  };
  const onMouseUp = (event) => {
    if (event.button === 2) input.mouse.right = false;
  };
  const onContext = (event) => event.preventDefault();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  input.canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  input.canvas.addEventListener('contextmenu', onContext);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousemove', onMouseMove);
    input.canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    input.canvas.removeEventListener('contextmenu', onContext);
  };
}

function axis(input, positive, negative, positiveAlt = null, negativeAlt = null) {
  const up = input.keys.has(positive) || (positiveAlt !== null && input.keys.has(positiveAlt));
  const down = input.keys.has(negative) || (negativeAlt !== null && input.keys.has(negativeAlt));
  return (up ? 1 : 0) - (down ? 1 : 0);
}

/** The flight controls for this frame: pitch up on W or the up arrow, roll right on D. */
export function readFlightControls(input, dt) {
  let pitchAxis = axis(input, 'w', 's', 'ArrowUp', 'ArrowDown');
  let rollAxis = axis(input, 'd', 'a', 'ArrowRight', 'ArrowLeft');
  let yawAxis = axis(input, 'e', 'q');
  if (input.mouse.right) {
    const nx = (input.mouse.x - 500) / 500;
    const ny = (input.mouse.y - 500) / 500;
    rollAxis = Math.max(-1, Math.min(1, nx * 1.6));
    pitchAxis = Math.max(-1, Math.min(1, -ny * 1.6));
    yawAxis = 0;
  }
  if (input.keys.has('Shift')) input.throttle = Math.min(1, input.throttle + dt * 0.55);
  if (input.keys.has('Control')) input.throttle = Math.max(0, input.throttle - dt * 0.55);
  const brake = input.keys.has('b') ? 1 : 0;
  return { pitchAxis, rollAxis, yawAxis, throttle: input.throttle, brake };
}

export function takePressed(input) {
  const pressed = input.pressed;
  input.pressed = [];
  return pressed;
}

export function resetInput(input) {
  input.keys.clear();
  input.mouse.right = false;
  input.pressed = [];
}

export function setThrottle(input, value) {
  input.throttle = Math.max(0, Math.min(1, value));
}

export function controlHints() {
  return [
    ['W / S', 'Pitch up and down'],
    ['A / D', 'Roll left and right'],
    ['Q / E', 'Rudder yaw'],
    ['Shift / Ctrl', 'Throttle up and down'],
    ['F', 'Flaps down, cycles 0 to 3'],
    ['G', 'Gear up and down'],
    ['B', 'Brakes on the ground'],
    ['Space', 'Airdrop, flare or water drop'],
    ['V', 'Declare the divert'],
    ['X', 'Switch fuel tank'],
    ['C', 'Chase, cockpit and tower view'],
    ['Right mouse', 'Virtual stick steering'],
    ['M', 'Mute sound'],
    ['P or Esc', 'Pause'],
    ['H', 'This help panel'],
  ];
}
