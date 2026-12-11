import * as THREE from 'three';
import { createInput } from './systems/input.js';
import { Sfx } from './systems/audio.js';
import { Effects } from './systems/effects.js';
import { createShellMesh } from './entities/shell.js';
import { Enemy, ENEMY_COLOR } from './entities/enemy.js';
import { Cockpit, EYE_HEIGHT } from './entities/cockpit.js';
import { createWorld, ARENA_RADIUS } from './scenes/world.js';
import { damp, clamp, wrapAngle, TAU } from './utils/math.js';
import { DEFAULTS, loadSettings, saveSettings, stepSetting } from './systems/settings.js';

const TITLE = 'IRON VECTOR';

// Tank handling
const MAX_SPEED = 9; // m/s
const MAX_TURN = 0.9; // rad/s
const PLAYER_RADIUS = 2.4;
const STEER_STEP = 0.3; // rad between headings tried when steering round obstacles
const SHOT_CLEARANCE = 0.5; // enemies want this much room past an obstacle to take a shot
const DEAD_TIMEOUT = 30; // seconds on the lose screen before returning to the start page
const DEAD_INPUT_DELAY = 1.5; // ignore the trigger this long after dying
const GRAB_RADIUS = 0.15; // how close a hand must be to grab a lever handle

// Combat
const PLAYER_SHELL_SPEED = 110;
const ENEMY_SHELL_SPEED = 50;
const RELOAD_TIME = 1.4;
const SHELL_LIFE = 2.5;
const ENEMY_HIT_RADIUS = 2.4;
const PLAYER_HIT_RADIUS = 2.2;
const HIT_DAMAGE = 20;
const KILL_SCORE = 1000;
const MAX_ENEMIES = 4;
// Armor repair at doubling kill milestones: 10, 20, 40, 80, ...
const MAX_ARMOR = 100;
const REPAIR_FIRST_AT = 10;
const REPAIR_AMOUNT = 20; // one armor segment
// Enemies spawn SPAWN_MIN..SPAWN_MAX meters away, multiplied by
// (enemies already on the field + 1): the 2nd spawns twice as far, the 3rd 3x...
const SPAWN_MIN = 100;
const SPAWN_MAX = 140;

// Grabbed screens orbit the driver's eye at a fixed distance, within this pitch.
const PANEL_PITCH_LIMIT = THREE.MathUtils.degToRad(55);
const POINTER_LENGTH = 1.5;
const POINTER_IDLE = 0x1a8a99; // not on a screen
const POINTER_ON_SCREEN = 0x3fefff; // grip will grab this screen
const POINTER_DRAGGING = 0xffb040;
const DEBUG = new URLSearchParams(location.search).has('debug');

// Head aiming
const AIM_DISTANCE = 60; // gun converges on the point this far along your gaze
const INSTRUMENT_PITCH = -0.33; // looking further down than this (~19°, the dashboard) holds the turret
// Reticle height 0 aims this far above the gaze; the settings offset adds to it.
const AIM_PITCH_ZERO = THREE.MathUtils.degToRad(5);

const UP = new THREE.Vector3(0, 1, 0);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _euler = new THREE.Euler();

export class Game {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.sfx = new Sfx();
    this.effects = new Effects(scene);

    const world = createWorld(scene);
    this.obstacles = world.obstacles;
    this.skyline = world.skyline;

    // rig = the tank (moves through the world)
    //  ├─ cockpit (fixed interior, origin at the driver's eye)
    //  └─ xrOrigin (headset tracking space, shifted so the head sits at the eye point)
    //      ├─ camera
    //      └─ controllers
    this.rig = new THREE.Group();
    this.xrOrigin = new THREE.Group();
    this.cockpit = new Cockpit();
    this.rig.add(this.cockpit.group, this.xrOrigin);
    this.xrOrigin.add(camera);
    scene.add(this.rig);
    this.levers = [this.cockpit.left, this.cockpit.right];

    // Desktop camera (headset pose replaces this in VR). The mouse looks around.
    camera.rotation.order = 'YXZ';
    camera.position.set(0, EYE_HEIGHT, 0);
    camera.rotation.set(-0.3, 0, 0);
    window.addEventListener('mousemove', (e) => {
      if (renderer.xr.isPresenting) return;
      const mx = (e.clientX / window.innerWidth) * 2 - 1;
      const my = (e.clientY / window.innerHeight) * 2 - 1;
      this.mouse = new THREE.Vector2(mx, -my);
      if (!this.menuOpen) camera.rotation.set(-0.15 - my * 0.5, -mx * 1.4, 0);
    });

    // Red flash when hit.
    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xff2020,
        transparent: true,
        opacity: 0,
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        fog: false,
      })
    );
    this.flash.renderOrder = 1000;
    this.flash.visible = false;
    camera.add(this.flash);

    this.settings = loadSettings();
    this.cockpit.applyLeverSettings(this.settings);
    this.menuOpen = false;
    this.bannerWasVisible = false;
    this.panelDrag = null;
    this.raycaster = new THREE.Raycaster();
    this.mouse = null; // desktop mouse position (NDC) for menu hover

    this.input = createInput(renderer, this.xrOrigin);
    this.createPointers();
    this.input.on('squeezestart', (h) => this.onSqueezeStart(h));
    this.input.on('squeezeend', (h) => this.releaseHand(h));
    this.input.on('disconnected', (h) => this.releaseHand(h));
    this.input.on('selectstart', (h) => this.onTrigger(h));
    this.input.on('button', (h, idx) => this.onButton(h, idx));
    this.input.on('key', (code) => {
      this.sfx.init();
      if (code === 'Space' && !this.menuOpen) this.onTrigger(null);
      if (code === 'KeyC') this.calibrate();
      if (code === 'KeyM') this.toggleMenu();
      if (code === 'Escape' && this.menuOpen) this.closeMenu();
    });
    window.addEventListener('pointerdown', (e) => {
      this.sfx.init();
      if (!renderer.xr.isPresenting) this.onDesktopClick(e);
    });

    renderer.xr.addEventListener('sessionstart', () => {
      this.sfx.init();
      this.calibrateTimer = 0.5; // wait for a valid head pose
    });
    renderer.xr.addEventListener('sessionend', () => {
      camera.position.set(0, EYE_HEIGHT, 0);
      camera.rotation.set(-0.3, 0, 0);
      this.xrOrigin.position.set(0, 0, 0);
      this.xrOrigin.rotation.set(0, 0, 0);
    });

    this.shells = [];
    this.enemies = [];
    this.state = 'title';
    this.score = 0;
    this.kills = 0;
    this.armor = 100;
    this.reload = 1;
    this.speed = 0;
    this.turn = 0;
    this.spawnTimer = 0;
    this.flashLevel = 0;
    this.rumbleTimer = 0;
    this.radarTimer = 0;
    this.calibrateTimer = -1;
    this.deadTime = 0;
    this.nextRepairAt = REPAIR_FIRST_AT;
    this.hudMessage = null;
    this.hudMessageTime = 0;

    this.calibrate();
    this.showTitle();
  }

  // Laser pointer per controller, shown while a screen is up.
  createPointers() {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    const dotGeo = new THREE.SphereGeometry(0.008, 8, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, depthTest: false });
    for (const hand of this.input.hands) {
      // Per-hand material: the ray's color shows what the grip will do.
      hand.rayMat = new THREE.LineBasicMaterial({ color: POINTER_IDLE, transparent: true, opacity: 0.8, fog: false });
      hand.ray = new THREE.Line(lineGeo, hand.rayMat);
      hand.ray.visible = false;
      hand.controller.add(hand.ray);
      hand.dot = new THREE.Mesh(dotGeo, dotMat);
      hand.dot.renderOrder = 1001;
      hand.dot.visible = false;
      this.scene.add(hand.dot);
      hand.uiHit = null;
    }
  }

  // Shift tracking space so the player's head sits at the cockpit eye point,
  // facing forward. Works for seated or standing play.
  calibrate() {
    if (!this.renderer.xr.isPresenting) return; // desktop camera is already at the eye point
    const cam = this.camera;
    _euler.setFromQuaternion(cam.quaternion, 'YXZ');
    const yaw = _euler.y;
    this.xrOrigin.rotation.set(0, -yaw, 0);
    _v1.copy(cam.position).applyAxisAngle(UP, -yaw);
    this.xrOrigin.position.set(-_v1.x, EYE_HEIGHT - cam.position.y, -_v1.z);
    this.panelDrag = null;
    this.cockpit.resetPanels();
  }

  // ---------------------------------------------------------------- input

  onSqueezeStart(hand) {
    // Pointing at a screen wins over a nearby lever: while pointing ahead,
    // a seated player's hand is usually within reach of a lever handle.
    if (hand.uiHit && !this.panelDrag && this.grabPanel(hand)) return;

    const handPos = hand.grip.getWorldPosition(_v1);
    let best = null;
    let bestDist = GRAB_RADIUS;
    for (const lever of this.levers) {
      if (lever.grabbedBy) continue;
      const d = lever.handleWorld(_v2).distanceTo(handPos);
      if (d < bestDist) {
        best = lever;
        bestDist = d;
      }
    }
    if (DEBUG) console.log(`[grip] ${hand.handedness} screen=${!!hand.uiHit} lever=${best ? bestDist.toFixed(3) : 'none'}`);
    if (best) {
      best.grab(hand, handPos);
      this.input.pulse(hand, 0.6, 40);
      this.sfx.clunk();
    }
  }

  grabPanel(hand) {
    const panel = hand.uiHit.panel;
    const radius = panel.mesh.position.length();
    const head = this.camera.position.clone(); // tracking space
    const hit = this.trackingRayOnSphere(hand, head, radius);
    if (DEBUG) console.log(`[grip] ${hand.handedness} grab screen r=${radius.toFixed(2)} hit=${!!hit}`);
    if (!hit) return false;
    const theta = this.xrOrigin.rotation.y;
    this.panelDrag = {
      hand,
      panel,
      radius,
      head, // pivot for turning the cockpit, in tracking space
      eye: head.clone().applyAxisAngle(UP, theta).add(this.xrOrigin.position), // same point in the tank
      startTheta: theta,
      startHit: toSpherical(hit),
      startPanel: toSpherical(panel.mesh.position),
    };
    this.input.pulse(hand, 0.5, 40);
    this.sfx.clunk();
    return true;
  }

  releaseHand(hand) {
    for (const lever of this.levers) if (lever.grabbedBy === hand) lever.release();
    if (this.panelDrag?.hand === hand) this.panelDrag = null;
  }

  onButton(hand, idx) {
    if (DEBUG) console.log(`[input] ${hand.handedness} button ${idx}`);
    if (idx === 5) this.calibrate();
    // Left controller menu button (index varies by runtime; 6 is the thumbrest
    // sensor). Left thumbstick click also opens the menu as a fallback.
    if (hand.handedness === 'left' && (idx === 3 || idx >= 7)) this.toggleMenu();
  }

  // `buttonId`: the banner button clicked, if any (from a pointer or the mouse).
  onTrigger(hand, buttonId = hand?.uiHit?.panel === this.cockpit.banner ? hand.uiHit.id : null) {
    this.sfx.init();
    if (this.menuOpen) {
      if (hand?.uiHit?.panel === this.cockpit.menu) this.onMenuClick(hand.uiHit.id, hand);
      return;
    }
    if (this.state === 'title') return this.start();
    if (this.state === 'dead') {
      if (this.deadTime < DEAD_INPUT_DELAY) return; // don't skip the screen by accident
      if (buttonId === 'title') {
        this.sfx.clunk();
        this.showTitle();
      } else this.start();
      return;
    }
    this.fire(hand);
  }

  // ---------------------------------------------------------------- menu

  toggleMenu() {
    if (this.menuOpen) this.closeMenu();
    else this.openMenu();
  }

  openMenu() {
    this.menuOpen = true;
    this.bannerWasVisible = this.cockpit.banner.mesh.visible;
    this.cockpit.banner.hide();
    this.cockpit.menu.show(this.settings);
    if (!this.renderer.xr.isPresenting) this.camera.rotation.set(-0.02, 0, 0); // face the menu
    this.sfx.clunk();
  }

  closeMenu() {
    this.menuOpen = false;
    this.cockpit.menu.hide();
    if (this.bannerWasVisible) this.cockpit.banner.restore();
    this.sfx.clunk();
  }

  onMenuClick(id, hand) {
    if (!id) return;
    if (id === 'close') return this.closeMenu();
    if (id === 'start' || id === 'confirm:no') {
      this.cockpit.menu.setConfirming(id === 'start');
      if (hand) this.input.pulse(hand, 0.3, 25);
      return this.sfx.dryFire();
    }
    if (id === 'confirm:yes') {
      this.closeMenu();
      return this.showTitle();
    }
    if (id === 'reset') Object.assign(this.settings, DEFAULTS);
    else {
      const [key, dir] = id.split(':');
      stepSetting(this.settings, key, Number(dir));
    }
    this.cockpit.applyLeverSettings(this.settings);
    saveSettings(this.settings);
    this.cockpit.menu.draw();
    if (hand) this.input.pulse(hand, 0.3, 25);
    this.sfx.dryFire();
  }

  // Which screen (and menu button) a ray points at.
  raycastPanels() {
    const panels = this.cockpit.panels;
    if (!panels.length) return null;
    const hit = this.raycaster.intersectObjects(panels.map((p) => p.mesh), false)[0];
    if (!hit) return null;
    const panel = panels.find((p) => p.mesh === hit.object);
    return { panel, point: hit.point, distance: hit.distance, id: panel.hitTest?.(hit.uv) ?? null };
  }

  updatePointers() {
    const anyPanel = this.cockpit.panels.length > 0;
    const hover = new Map(); // panel -> hovered button id
    for (const hand of this.input.hands) {
      hand.uiHit = null;
      const active = anyPanel && !!hand.source;
      if (active) {
        hand.controller.updateWorldMatrix(true, false);
        const origin = hand.controller.getWorldPosition(_v1);
        const dir = _v2.set(0, 0, -1).applyQuaternion(hand.controller.getWorldQuaternion(_q));
        this.raycaster.set(origin, dir);
        hand.uiHit = this.raycastPanels();
        if (hand.uiHit?.id) hover.set(hand.uiHit.panel, hand.uiHit.id);
      }
      hand.ray.scale.z = hand.uiHit ? hand.uiHit.distance : POINTER_LENGTH;
      hand.dot.visible = active && !!hand.uiHit;
      if (hand.uiHit) hand.dot.position.copy(hand.uiHit.point);
      const dragging = this.panelDrag?.hand === hand;
      hand.ray.visible = active || dragging;
      hand.rayMat.color.setHex(dragging ? POINTER_DRAGGING : hand.uiHit ? POINTER_ON_SCREEN : POINTER_IDLE);
    }
    // Desktop: hover with the mouse.
    if (!this.renderer.xr.isPresenting && anyPanel && this.mouse) {
      this.raycaster.setFromCamera(this.mouse, this.camera);
      const hit = this.raycastPanels();
      if (hit?.id) hover.set(hit.panel, hit.id);
    }
    this.cockpit.menu.setHover(hover.get(this.cockpit.menu) ?? null);
    this.cockpit.banner.setHover(hover.get(this.cockpit.banner) ?? null);
  }

  onDesktopClick(e) {
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycastPanels();
    if (!hit) return;
    if (hit.panel === this.cockpit.menu) this.onMenuClick(hit.id, null);
    else this.onTrigger(null, hit.id);
  }

  // Where a controller's ray meets a sphere around the head, worked out in
  // tracking space (the headset's own coordinates) so it isn't affected by
  // turning the cockpit mid-drag. Returns the hit point relative to the head.
  trackingRayOnSphere(hand, head, radius) {
    const o = _v1.copy(hand.controller.position).sub(head);
    const d = _v2.set(0, 0, -1).applyQuaternion(hand.controller.quaternion);
    const b = o.dot(d);
    const c = o.lengthSq() - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b + Math.sqrt(disc); // far intersection (the hand is inside the sphere)
    return t > 0 ? o.clone().addScaledVector(d, t) : null;
  }

  // Dragging a screen sideways turns the whole cockpit around the player's
  // head, carrying the screen with it; dragging up/down tilts just the screen
  // (tilting the cockpit would tilt the horizon).
  updatePanelDrag() {
    const drag = this.panelDrag;
    if (!drag) return;
    if (!drag.panel.mesh.visible) {
      this.panelDrag = null;
      return;
    }
    const hit = this.trackingRayOnSphere(drag.hand, drag.head, drag.radius);
    if (!hit) return;
    const now = toSpherical(hit);

    // Turning tracking space by -dYaw makes the cockpit (and screen) swing by
    // +dYaw as seen by the player. Re-place the origin so the pivot point (the
    // head at grab time) stays at the driver's eye.
    const theta = drag.startTheta - wrapAngle(now.yaw - drag.startHit.yaw);
    this.xrOrigin.rotation.y = theta;
    this.xrOrigin.position.copy(drag.eye).sub(_v3.copy(drag.head).applyAxisAngle(UP, theta));

    const pitch = clamp(drag.startPanel.pitch + now.pitch - drag.startHit.pitch, -PANEL_PITCH_LIMIT, PANEL_PITCH_LIMIT);
    this.cockpit.placePanel(drag.panel, drag.startPanel.yaw, pitch, drag.radius);
  }

  // ---------------------------------------------------------------- game flow

  start() {
    for (const e of this.enemies) e.dispose(this.scene);
    for (const s of this.shells) this.scene.remove(s.obj);
    this.enemies = [];
    this.shells = [];
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    this.score = 0;
    this.kills = 0;
    this.armor = 100;
    this.reload = 1;
    this.speed = 0;
    this.turn = 0;
    this.spawnTimer = 1.5;
    this.flashLevel = 0;
    this.nextRepairAt = REPAIR_FIRST_AT;
    this.hudMessage = null;
    this.hudMessageTime = 0;
    this.state = 'playing';
    this.cockpit.banner.hide();
  }

  // Start page: clear the battlefield and show the instructions.
  showTitle() {
    for (const e of this.enemies) e.dispose(this.scene);
    for (const s of this.shells) this.scene.remove(s.obj);
    this.enemies = [];
    this.shells = [];
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    this.score = 0;
    this.kills = 0;
    this.armor = 100;
    this.flashLevel = 0;
    this.hudMessage = null;
    this.state = 'title';
    this.cockpit.banner.show(TITLE, [
      'SQUEEZE GRIP ON A LEVER HANDLE TO GRAB IT',
      'BOTH FORWARD: DRIVE   ·   BOTH BACK: REVERSE',
      'ONE FORWARD, ONE BACK: PIVOT TURN',
      'LOOK TO AIM   ·   TRIGGER: FIRE',
      'B / Y: RECENTER SEAT   ·   LEFT MENU BUTTON: SETTINGS',
      'GRIP WHILE POINTING AT THIS SCREEN TO MOVE IT',
      '— PULL TRIGGER TO START —',
    ]);
  }

  die() {
    this.state = 'dead';
    this.deadTime = 0;
    this.flashLevel = 0.7;
    this.sfx.explosion(0);
    this.input.connected().forEach((h) => this.input.pulse(h, 1, 600));
    this.deadCountdown = null;
    this.showDeathScreen();
  }

  // Lose screen, with a countdown back to the start page.
  showDeathScreen() {
    const left = Math.max(0, Math.ceil(DEAD_TIMEOUT - this.deadTime));
    if (left === this.deadCountdown) return;
    this.deadCountdown = left;
    this.cockpit.banner.show(
      'TANK DESTROYED',
      [
        `FINAL SCORE  ${this.score}`,
        `ENEMIES DESTROYED  ${this.kills}`,
        '— PULL TRIGGER TO REDEPLOY —',
        `RETURNING TO START IN ${left}`,
      ],
      '#ff5a2a',
      [{ id: 'title', text: 'START PAGE' }]
    );
  }

  get level() {
    return Math.floor(this.kills / 3);
  }

  enemyReloadTime() {
    return Math.max(2.0, 4.5 - this.level * 0.5);
  }

  spawnEnemy() {
    const p = this.rig.position;
    const limit = ARENA_RADIUS - 10;
    const d = (SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN)) * (this.enemies.length + 1);

    let spot = null;
    for (let tries = 0; tries < 30 && !spot; tries++) {
      const a = Math.random() * TAU;
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      if (Math.hypot(x, z) > limit) continue;
      if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 5)) continue;
      spot = new THREE.Vector3(x, 0, z);
    }

    // No room at that distance (e.g. player near the edge): spawn toward the
    // arena center, as far away as the arena allows.
    if (!spot) {
      const len = Math.hypot(p.x, p.z);
      const a = len > 1 ? Math.atan2(-p.x, -p.z) : Math.random() * TAU;
      const ux = Math.sin(a);
      const uz = Math.cos(a);
      const along = p.x * ux + p.z * uz;
      const room = -along + Math.sqrt(Math.max(0, along * along - len * len + limit * limit));
      const dist = Math.min(d, room);
      spot = new THREE.Vector3(p.x + ux * dist, 0, p.z + uz * dist);
      this.resolveCircle(spot, 2.4 + 2, null); // nudge out of any obstacle
    }

    const heading = Math.atan2(-(p.x - spot.x), -(p.z - spot.z));
    this.enemies.push(new Enemy(this.scene, spot.x, spot.z, heading));
    this.effects.burst(spot.setY(1), ENEMY_COLOR, { count: 0, shock: 5, life: 0.8 });
  }

  // ---------------------------------------------------------------- combat

  fire(hand) {
    if (this.reload < 1) {
      this.sfx.dryFire();
      return;
    }
    this.reload = 0;
    const turret = this.cockpit.turret;
    const origin = turret.tip.getWorldPosition(new THREE.Vector3());
    const dir = _v2.set(0, 0, -1).applyQuaternion(turret.pitchGroup.getWorldQuaternion(_q));
    turret.fired();
    this.spawnShell('player', origin, dir.multiplyScalar(PLAYER_SHELL_SPEED));
    this.effects.burst(origin, 0x9ff6ff, { count: 6, speed: 4, size: 0.4, life: 0.35, shock: 1.5 });
    this.sfx.fire();
    for (const h of this.input.connected()) this.input.pulse(h, h === hand ? 1 : 0.6, 120);
  }

  enemyFire(enemy) {
    if (this.state !== 'playing') return;
    // Fire from the barrel tip along the barrel's direction (the hull heading;
    // the enemy only fires once it has turned to face the player).
    enemy.mesh.updateWorldMatrix(true, true);
    const origin = enemy.muzzle.getWorldPosition(new THREE.Vector3());
    const h = enemy.heading;
    const dir = _v1.set(-Math.sin(h), 0, -Math.cos(h));
    this.spawnShell('enemy', origin, dir.multiplyScalar(ENEMY_SHELL_SPEED));
    this.effects.burst(origin, 0xffb070, { count: 5, speed: 4, size: 0.5, life: 0.4, shock: 2 });
    this.sfx.enemyFire(origin.distanceTo(this.rig.position));
  }

  // Whether an enemy's shell would reach the player without hitting an
  // obstacle (shells fly level from the muzzle, so test the ground-plane line).
  clearShot(enemy) {
    return !this.shotBlocker(enemy);
  }

  // A heading close to `desired` along which a tank of radius r at p can
  // drive `ahead` metres without running into an obstacle: tries the desired
  // heading first, then fans out alternately to either side.
  clearHeading(p, desired, r, ahead) {
    for (let i = 0; i <= 8; i++) {
      const h = desired + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * STEER_STEP;
      if (this.pathClear(p, h, r, ahead)) return h;
    }
    return desired;
  }

  pathClear(p, h, r, ahead) {
    const dx = -Math.sin(h);
    const dz = -Math.cos(h);
    for (const o of this.obstacles) {
      const ox = o.x - p.x;
      const oz = o.z - p.z;
      const t = ox * dx + oz * dz;
      if (t < 0 || t > ahead + o.r) continue;
      const min = o.r + r + 0.5;
      if ((ox - dx * t) ** 2 + (oz - dz * t) ** 2 < min * min) return false;
    }
    return true;
  }

  // The nearest obstacle on the line from an enemy to the player, or null.
  shotBlocker(enemy) {
    const ax = enemy.position.x;
    const az = enemy.position.z;
    const bx = this.rig.position.x - ax;
    const bz = this.rig.position.z - az;
    const len2 = bx * bx + bz * bz;
    let best = null;
    let bestT = Infinity;
    for (const o of this.obstacles) {
      const ox = o.x - ax;
      const oz = o.z - az;
      const t = clamp((ox * bx + oz * bz) / len2, 0, 1);
      const r = o.r + SHOT_CLEARANCE;
      if ((ox - bx * t) ** 2 + (oz - bz * t) ** 2 < r * r && t < bestT) {
        best = o;
        bestT = t;
      }
    }
    return best;
  }

  spawnShell(owner, origin, vel) {
    // Copy first: callers may pass shared scratch vectors.
    const velocity = vel.clone();
    const obj = createShellMesh(owner);
    obj.position.copy(origin);
    obj.lookAt(origin.clone().add(velocity));
    this.scene.add(obj);
    this.shells.push({ obj, vel: velocity, owner, life: SHELL_LIFE });
  }

  updateShells(dt) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      // Sub-step so fast shells can't tunnel through targets.
      const steps = Math.max(1, Math.ceil((s.vel.length() * dt) / 1.0));
      let hit = null;
      for (let k = 0; k < steps && !hit; k++) {
        s.obj.position.addScaledVector(s.vel, dt / steps);
        hit = this.shellCollision(s);
      }
      if (hit || s.life <= 0) {
        if (hit === 'obstacle' || hit === 'ground') {
          const color = s.owner === 'player' ? 0x9ff6ff : 0xffa060;
          this.effects.burst(s.obj.position, color, { count: 6, speed: 6, size: 0.4, life: 0.6, shock: 1.5 });
          this.sfx.impact(s.obj.position.distanceTo(this.rig.position));
        }
        this.scene.remove(s.obj);
        this.shells.splice(i, 1);
      }
    }
  }

  shellCollision(s) {
    const p = s.obj.position;
    if (p.y <= 0.05) return 'ground';
    for (const o of this.obstacles) {
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      if (dx * dx + dz * dz < o.r * o.r && p.y < o.h) return 'obstacle';
    }
    if (s.owner === 'player') {
      for (const e of this.enemies) {
        const dx = p.x - e.position.x;
        const dz = p.z - e.position.z;
        if (dx * dx + dz * dz < ENEMY_HIT_RADIUS * ENEMY_HIT_RADIUS && p.y < 3) {
          this.killEnemy(e);
          return 'enemy';
        }
      }
    } else if (this.state === 'playing') {
      const dx = p.x - this.rig.position.x;
      const dz = p.z - this.rig.position.z;
      if (dx * dx + dz * dz < PLAYER_HIT_RADIUS * PLAYER_HIT_RADIUS && p.y < 3) {
        this.playerHit();
        return 'player';
      }
    }
    return null;
  }

  killEnemy(enemy) {
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
    enemy.dispose(this.scene);
    const pos = _v1.copy(enemy.position).setY(1);
    this.effects.burst(pos, ENEMY_COLOR, { count: 28, speed: 14, size: 1.2, life: 1.8, shock: 8 });
    this.sfx.explosion(pos.distanceTo(this.rig.position));
    this.score += KILL_SCORE;
    this.kills++;
    this.spawnTimer = Math.max(this.spawnTimer, 2.5);
    if (this.kills === this.nextRepairAt) this.repairArmor();
  }

  // Kill milestone reward: restore one armor segment.
  repairArmor() {
    this.armor = Math.min(MAX_ARMOR, this.armor + REPAIR_AMOUNT);
    this.nextRepairAt *= 2;
    this.showHudMessage(`ARMOR +${REPAIR_AMOUNT}`, 3);
    this.sfx.repair();
    for (const h of this.input.connected()) this.input.pulse(h, 0.4, 300);
  }

  showHudMessage(text, seconds) {
    this.hudMessage = text;
    this.hudMessageTime = seconds;
  }

  playerHit() {
    this.armor = Math.max(0, this.armor - HIT_DAMAGE);
    this.flashLevel = 0.6;
    this.sfx.hit();
    for (const h of this.input.connected()) this.input.pulse(h, 1, 250);
    if (this.armor <= 0) this.die();
  }

  // ---------------------------------------------------------------- movement

  // Push a circle out of obstacles, other tanks and the arena edge.
  resolveCircle(p, r, self) {
    let hit = false;
    const pushOut = (ox, oz, min) => {
      const dx = p.x - ox;
      const dz = p.z - oz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) return;
      const d = Math.sqrt(d2) || 0.001;
      const k = (min - d) / d;
      p.x += dx * k;
      p.z += dz * k;
      hit = true;
    };
    for (const o of this.obstacles) pushOut(o.x, o.z, r + o.r);
    for (const e of this.enemies) if (e !== self) pushOut(e.position.x, e.position.z, r + e.radius);
    if (self) pushOut(this.rig.position.x, this.rig.position.z, r + PLAYER_RADIUS);

    const len = Math.hypot(p.x, p.z);
    if (len > ARENA_RADIUS) {
      p.x *= ARENA_RADIUS / len;
      p.z *= ARENA_RADIUS / len;
      hit = true;
    }
    return hit;
  }

  // Move a tank's position p by (mx, mz) unless that drives it into an
  // obstacle, another tank or the arena edge. Blocked moves are refused
  // outright (no sliding along the edge); moves that back away from a
  // contact are always allowed, so a tank can disengage.
  // Returns null if it moved, otherwise what blocked it:
  // { kind: 'obstacle' | 'tank' | 'edge', x, z }.
  tryMove(p, mx, mz, r, self) {
    const nx = p.x + mx;
    const nz = p.z + mz;
    const blocks = (ox, oz, min) => {
      const dNew = (nx - ox) ** 2 + (nz - oz) ** 2;
      if (dNew >= min * min) return false;
      const dOld = (p.x - ox) ** 2 + (p.z - oz) ** 2;
      return dNew < dOld; // moving deeper in
    };
    for (const o of this.obstacles) if (blocks(o.x, o.z, r + o.r)) return { kind: 'obstacle', x: o.x, z: o.z };
    for (const e of this.enemies) {
      if (e !== self && blocks(e.position.x, e.position.z, r + e.radius)) return { kind: 'tank', x: e.position.x, z: e.position.z };
    }
    if (self && blocks(this.rig.position.x, this.rig.position.z, r + PLAYER_RADIUS)) {
      return { kind: 'tank', x: this.rig.position.x, z: this.rig.position.z, player: true };
    }
    const lenNew = Math.hypot(nx, nz);
    if (lenNew > ARENA_RADIUS && lenNew > Math.hypot(p.x, p.z)) return { kind: 'edge', x: nx * 2, z: nz * 2 };
    p.x = nx;
    p.z = nz;
    return null;
  }

  updateLevers(dt) {
    const k = this.input.keys;
    this.cockpit.left.keyTarget = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    this.cockpit.right.keyTarget =
      (k.has('ArrowUp') || k.has('KeyI') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyK') ? 1 : 0);

    const handPositions = this.input.connected().map((h) => h.grip.getWorldPosition(new THREE.Vector3()));
    for (const lever of this.levers) {
      const handle = lever.handleWorld(_v1);
      const near = !lever.grabbedBy && handPositions.some((hp) => hp.distanceTo(handle) < GRAB_RADIUS * 1.4);
      const grabPos = lever.grabbedBy ? lever.grabbedBy.grip.getWorldPosition(_v2) : null;
      lever.update(dt, grabPos, near);
    }
  }

  drive(dt) {
    const L = this.cockpit.left.value;
    const R = this.cockpit.right.value;
    this.speed = damp(this.speed, ((L + R) / 2) * MAX_SPEED, 2.5, dt);
    this.turn = damp(this.turn, ((R - L) / 2) * MAX_TURN, 4, dt);

    this.rig.rotation.y += this.turn * dt;
    const h = this.rig.rotation.y;
    const p = this.rig.position;
    const blocked = this.tryMove(p, -Math.sin(h) * this.speed * dt, -Math.cos(h) * this.speed * dt, PLAYER_RADIUS, null);
    if (blocked) {
      // Stopped dead: back off with the levers to get clear.
      if (Math.abs(this.speed) > 1.5) {
        this.sfx.bump();
        for (const hand of this.input.connected()) this.input.pulse(hand, 0.8, 150);
      }
      this.speed = 0;
    }
  }

  // Point the turret where the player is looking.
  updateTurret(dt) {
    const turret = this.cockpit.turret;
    if (this.state !== 'dead') {
      const eye = this.rig.worldToLocal(this.camera.getWorldPosition(_v1));
      const gaze = this.camera.getWorldDirection(_v2).applyQuaternion(_q.copy(this.rig.quaternion).invert());
      // Glancing down at the radar or levers shouldn't swing the gun.
      if (Math.asin(gaze.y) > INSTRUMENT_PITCH) {
        const target = eye.addScaledVector(gaze, AIM_DISTANCE);
        const pivot = this.rig.worldToLocal(turret.pitchGroup.getWorldPosition(_v3));
        const dx = target.x - pivot.x;
        const dy = target.y - pivot.y;
        const dz = target.z - pivot.z;
        // Reticle height setting: aim the gun (and its reticle) above/below the gaze.
        const offset = AIM_PITCH_ZERO + THREE.MathUtils.degToRad(this.settings.reticleOffset);
        turret.aimAt(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)) + offset);
      }
    }
    turret.update(dt);
    this.sfx.setTurret(turret.slew);
  }

  // ---------------------------------------------------------------- frame

  update(dt, time) {
    this.input.update();

    if (this.calibrateTimer > 0) {
      this.calibrateTimer -= dt;
      if (this.calibrateTimer <= 0) this.calibrate();
    }

    this.updatePointers();
    this.updatePanelDrag();
    this.updateLevers(dt);

    // The settings menu pauses the game (levers stay live to try changes).
    if (this.menuOpen) {
      this.sfx.setEngine(0);
      this.sfx.setTurret(0);
      this.effects.update(dt);
      this.updateDisplays(dt, time);
      return;
    }

    this.updateTurret(dt);

    if (this.state === 'playing') {
      this.drive(dt);
      const maxEnemies = Math.min(1 + this.level, MAX_ENEMIES);
      if (this.enemies.length < maxEnemies) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnEnemy();
          this.spawnTimer = 4;
        }
      }
    } else {
      this.speed = damp(this.speed, 0, 3, dt);
      this.turn = damp(this.turn, 0, 3, dt);
    }

    if (this.state !== 'title') for (const e of this.enemies) e.update(dt, this);
    this.updateShells(dt);
    this.effects.update(dt);

    this.reload = Math.min(1, this.reload + dt / RELOAD_TIME);
    this.deadTime += dt;
    if (this.state === 'dead') {
      if (this.deadTime >= DEAD_TIMEOUT) this.showTitle();
      else this.showDeathScreen();
    }
    this.skyline.position.set(this.rig.position.x, 0, this.rig.position.z);

    // Damage flash
    this.flashLevel = damp(this.flashLevel, this.state === 'dead' ? 0.25 : 0, 3, dt);
    this.flash.material.opacity = this.flashLevel;
    this.flash.visible = this.flashLevel > 0.01;

    // Engine sound + rumble through the hands holding the levers
    const throttle = this.state === 'playing' ? Math.min(1, Math.abs(this.speed) / MAX_SPEED + Math.abs(this.turn)) : 0;
    this.sfx.setEngine(throttle);
    this.rumbleTimer -= dt;
    if (this.rumbleTimer <= 0) {
      this.rumbleTimer = 0.1;
      for (const lever of this.levers) {
        if (lever.grabbedBy) this.input.pulse(lever.grabbedBy, 0.03 + 0.2 * throttle, 100);
      }
    }

    this.updateDisplays(dt, time);
  }

  updateDisplays(dt, time) {
    const p = this.rig.position;
    const h = this.rig.rotation.y;

    // Target lock: would a shell fired now pass through an enemy?
    const turret = this.cockpit.turret;
    const origin = turret.tip.getWorldPosition(_v1);
    const dir = _v2.set(0, 0, -1).applyQuaternion(turret.pitchGroup.getWorldQuaternion(_q));
    let lock = false;
    for (const e of this.enemies) {
      const rel = _v3.copy(e.position).setY(1).sub(origin);
      const t = rel.dot(dir);
      if (t <= 0 || t > 200) continue;
      const cx = origin.x + dir.x * t - e.position.x;
      const cz = origin.z + dir.z * t - e.position.z;
      const cy = origin.y + dir.y * t;
      if (cx * cx + cz * cz < 4 && cy > 0 && cy < 3) lock = true;
    }
    this.cockpit.setLock(lock && this.state === 'playing');

    this.hudMessageTime -= dt;
    if (this.hudMessageTime <= 0) this.hudMessage = null;
    this.cockpit.hud.draw({
      score: this.score,
      armor: this.armor,
      reload: this.reload,
      lock: lock && this.state === 'playing',
      hostiles: this.enemies.length,
      message: this.hudMessage,
      treads: { left: this.cockpit.left.value, right: this.cockpit.right.value },
    });

    this.radarTimer -= dt;
    if (this.radarTimer <= 0) {
      this.radarTimer = 1 / 20;
      this.cockpit.radar.draw(h, p, this.enemies, time, turret.yaw, this.obstacles);
    }
  }
}

// Direction of a cockpit-local point from the eye: yaw 0 = straight ahead,
// positive yaw = left, positive pitch = up.
function toSpherical(v) {
  const r = v.length();
  return { yaw: Math.atan2(-v.x, -v.z), pitch: Math.asin(clamp(v.y / r, -1, 1)) };
}
