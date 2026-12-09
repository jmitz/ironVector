import * as THREE from 'three';
import { createRenderer } from './core/renderer.js';
import { setupXR } from './core/xr.js';
import { createGameLoop } from './core/loop.js';
import { Game } from './game.js';

const { renderer, camera } = createRenderer();
const scene = new THREE.Scene();

setupXR(renderer);
const game = new Game(renderer, scene, camera);

createGameLoop(renderer, (dt, time) => {
  game.update(dt, time);
  renderer.render(scene, camera);
});

// Expose the game for console debugging: open the page with ?debug
if (new URLSearchParams(location.search).has('debug')) window.game = game;
