# Iron Vector

A web-based VR tank combat game for Meta Quest headsets, built with [Three.js](https://threejs.org) and WebXR.
Wireframe vector graphics; you drive from inside the cockpit with two physical drive levers.

## Controls

| Quest Touch | Action |
|---|---|
| **Grip** near a lever handle | Grab that lever (hold to keep it) |
| Push / pull left lever | Left tread forward / reverse |
| Push / pull right lever | Right tread forward / reverse |
| **Look** at a target | Turret follows your gaze (±75° traverse) |
| **Trigger** (either hand) | Fire cannon / start / redeploy |
| **B** or **Y** | Recenter seat (puts your head at the driver's eye point) and bring screens back in front |
| **Left menu button** (or left thumbstick click) | Open / close the settings menu |
| **Point + trigger** at the menu | Adjust lever height, distance and throw, and reticle height |
| **Point + grip** at any screen | Grab it and swing it around you (title, menu, game over) |

Both levers forward drives straight, both back reverses, opposite directions pivot in place.
A released lever springs back to neutral, stopping that tread.
The turret slews at a limited speed, so the gunsight trails your gaze; fire when it turns red (TARGET LOCK).
Looking down at the dashboard or levers holds the turret where it is.
The settings menu pauses the game but leaves the levers live so you can try each change.
Lever settings are saved in the browser and kept between visits.

**Desktop testing:** `W`/`S` left lever, `↑`/`↓` (or `I`/`K`) right lever, `Space` fire, mouse to look/aim, `M` settings menu (click to adjust).
Add `?debug` to the URL to expose `window.game` in the console.

## Play

**https://jmitz.github.io/ironVector/** — open in the Quest Browser and tap **Enter VR**.
Deployed automatically by GitHub Actions on every push to `main`.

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
  game.js     game state, combat, tank driving, collisions
  core/       renderer, XR session setup, game loop
  scenes/     world.js: ground, obstacles, skyline
  entities/   cockpit, drive levers, enemy tanks, shells
  systems/    input (controllers + keyboard), audio (synthesized), effects
  ui/         in-cockpit canvas displays: HUD, radar, banner
  utils/      math helpers, wireframe rendering helpers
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

## Credits

Code written by **Claude Opus 5.5** (Anthropic), using [Claude Code](https://claude.com/claude-code).
