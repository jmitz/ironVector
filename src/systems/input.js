import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js';

// Tracks Quest Touch controllers (grip models + gamepad state).
export function createInput(renderer, scene) {
  const factory = new XRControllerModelFactory();
  const hands = {};

  for (let i = 0; i < 2; i++) {
    const controller = renderer.xr.getController(i);
    const grip = renderer.xr.getControllerGrip(i);
    grip.add(factory.createControllerModel(grip));
    scene.add(controller, grip);

    controller.addEventListener('connected', (e) => {
      hands[e.data.handedness] = { controller, source: e.data };
    });
    controller.addEventListener('disconnected', (e) => {
      delete hands[e.data.handedness];
    });
  }

  const state = {
    left: { axes: [0, 0], buttons: [] },
    right: { axes: [0, 0], buttons: [] },
  };

  function update() {
    for (const side of ['left', 'right']) {
      const gp = hands[side]?.source?.gamepad;
      if (!gp) continue;
      // Quest thumbsticks report on axes 2/3.
      state[side].axes = [gp.axes[2] ?? 0, gp.axes[3] ?? 0];
      state[side].buttons = gp.buttons.map((b) => b.pressed);
    }
  }

  return { state, hands, update };
}
