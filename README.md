# battleZone

A web-based VR game for Meta Quest headsets, built with [Three.js](https://threejs.org) and WebXR.

## Getting started

```bash
npm install
npm run dev
```

The dev server runs over HTTPS (WebXR requires a secure context) and listens on your LAN.

### Testing on the Quest
1. Put the headset on the same Wi-Fi network as your computer.
2. In the Quest Browser, open `https://<your-computer-ip>:5173`.
3. Accept the self-signed certificate warning.
4. Tap **Enter VR**.

To test on desktop without a headset, use the [Immersive Web Emulator](https://github.com/meta-quest/immersive-web-emulator) browser extension.

## Project structure

```
src/
  core/       renderer, XR session setup, game loop
  scenes/     scene definitions
  entities/   game objects (player, enemies, projectiles…)
  systems/    cross-cutting systems (input, physics, audio…)
  utils/      helpers
public/assets/
  models/     .glb models
  textures/   images / .ktx2
  audio/      sound effects and music
docs/         design notes
```

## Build

```bash
npm run build     # outputs to dist/
npm run preview   # serve the production build
```
