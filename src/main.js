import { createRenderer } from './core/renderer.js';
import { setupXR } from './core/xr.js';
import { createGameLoop } from './core/loop.js';
import { createMainScene } from './scenes/mainScene.js';
import { createInput } from './systems/input.js';

const { renderer, camera } = createRenderer();
const { scene, update } = createMainScene();
const input = createInput(renderer, scene);

setupXR(renderer);

createGameLoop(renderer, (dt, time) => {
  input.update();
  update(dt, time, input);
  renderer.render(scene, camera);
});
