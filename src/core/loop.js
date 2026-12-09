import * as THREE from 'three';

// Uses renderer.setAnimationLoop, which is required for WebXR frame timing.
export function createGameLoop(renderer, tick) {
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    tick(dt, clock.elapsedTime);
  });
}
