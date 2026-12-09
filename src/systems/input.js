import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js';

// Quest Touch controllers + keyboard fallback for desktop testing.
//
// Events (subscribe with input.on):
//   squeezestart / squeezeend (hand)   grip button
//   selectstart (hand)                 trigger
//   button (hand, index)               any other button: 3 = thumbstick click,
//                                      4 = A/X, 5 = B/Y, higher = menu etc.
//   disconnected (hand)
//   key (code)                         keyboard key pressed
export function createInput(renderer, parent) {
  const factory = new XRControllerModelFactory();
  const handlers = {};
  const emit = (type, ...args) => (handlers[type] || []).forEach((fn) => fn(...args));
  const on = (type, fn) => (handlers[type] ||= []).push(fn);

  const hands = [];
  for (let i = 0; i < 2; i++) {
    const controller = renderer.xr.getController(i);
    const grip = renderer.xr.getControllerGrip(i);
    grip.add(factory.createControllerModel(grip));
    parent.add(controller, grip);

    const hand = { index: i, controller, grip, source: null, handedness: null, prev: [] };
    hands.push(hand);

    controller.addEventListener('connected', (e) => {
      hand.source = e.data;
      hand.handedness = e.data.handedness;
      hand.prev = [];
    });
    controller.addEventListener('disconnected', () => {
      emit('disconnected', hand);
      hand.source = null;
    });
    for (const type of ['squeezestart', 'squeezeend', 'selectstart']) {
      controller.addEventListener(type, () => hand.source && emit(type, hand));
    }
  }

  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) emit('key', e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  function update() {
    for (const hand of hands) {
      const gp = hand.source?.gamepad;
      if (!gp) continue;
      // 0 and 1 (trigger, grip) arrive as select/squeeze events instead.
      for (let idx = 2; idx < gp.buttons.length; idx++) {
        const pressed = !!gp.buttons[idx]?.pressed;
        if (pressed && !hand.prev[idx]) emit('button', hand, idx);
        hand.prev[idx] = pressed;
      }
    }
  }

  function pulse(hand, intensity, ms) {
    const actuator = hand?.source?.gamepad?.hapticActuators?.[0];
    try {
      actuator?.pulse?.(intensity, ms);
    } catch {
      /* haptics unsupported */
    }
  }

  const connected = () => hands.filter((h) => h.source);

  return { hands, keys, on, update, pulse, connected };
}
