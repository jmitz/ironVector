import * as THREE from 'three';
import { Lever } from './lever.js';
import { Turret } from './turret.js';
import { wire, segments } from '../utils/wire.js';
import { Radar } from '../ui/radar.js';
import { Hud } from '../ui/hud.js';
import { Banner } from '../ui/banner.js';
import { Menu } from '../ui/menu.js';

// The cockpit's origin is the driver's eye point. It is placed at this
// height above the ground in the tank, and the XR origin is shifted so the
// player's head lands here (see Game.calibrate).
export const EYE_HEIGHT = 1.5;

const WALL = 0x0a1016;
const EDGE = 0x1a8a99;
const BRIGHT = 0x33e6ff;
const HULL = 0x1fd6c8;
const DECK_TOP = -0.555;

export class Cockpit {
  constructor() {
    this.group = new THREE.Group();
    this.group.position.y = EYE_HEIGHT;

    this.buildCabin();
    this.buildHull();

    this.left = new Lever();
    this.right = new Lever();
    this.group.add(this.left.base, this.right.base);
    this.applyLeverSettings({ leverHeight: 0, leverDistance: 0, leverThrow: 32 });

    // Dashboard with radar, tilted toward the driver.
    const dash = wire(new THREE.BoxGeometry(0.36, 0.02, 0.26), EDGE, { fill: WALL });
    dash.position.set(0, -0.46, -0.64);
    dash.rotation.x = 0.6;
    this.radar = new Radar(0.22);
    this.radar.mesh.position.y = 0.012;
    this.radar.mesh.rotation.x = -Math.PI / 2;
    dash.add(this.radar.mesh);
    const column = wire(new THREE.BoxGeometry(0.2, 0.5, 0.12), EDGE, { fill: WALL });
    column.position.set(0, -0.75, -0.72);
    this.group.add(dash, column);

    this.hud = new Hud();
    this.hud.mesh.position.set(0, -0.3, -1.22);
    this.banner = new Banner();
    this.banner.mesh.position.set(0, 0.0, -1.2);
    this.menu = new Menu();
    this.menu.mesh.position.set(0, -0.02, -1.0);
    this.group.add(this.hud.mesh, this.banner.mesh, this.menu.mesh);
    // Screens can be swung around the driver, so draw them over the cabin
    // walls; remember where they started for recentering.
    for (const panel of [this.banner, this.menu]) {
      panel.mesh.material.depthTest = false;
      panel.home = panel.mesh.position.clone();
    }

    this.turret = new Turret();
    this.turret.yawGroup.position.set(0, DECK_TOP, -2.4);
    this.group.add(this.turret.yawGroup);

    const light = new THREE.PointLight(0x88ccff, 2, 3, 1);
    light.position.set(0, 0.3, -0.2);
    this.group.add(light);
  }

  // Cabin with one continuous wraparound window (y -0.4..0.3): across the
  // front, around the angled front corners and back along both sides, with
  // no posts. Plan view (x, z), eye at the origin, forward is -z.
  buildCabin() {
    const Y_FLOOR = -1.0;
    const Y_CEIL = 0.55;
    const WIN_BOTTOM = -0.4;
    const WIN_TOP = 0.3;

    // Outline, clockwise from the back-left corner.
    const backL = [-1.1, 0.7];
    const winStartL = [-1.1, -0.2]; // rear end of the window on the left
    const cornerL = [-1.1, -1.0];
    const frontL = [-0.8, -1.3];
    const frontR = [0.8, -1.3];
    const cornerR = [1.1, -1.0];
    const winEndR = [1.1, -0.2];
    const backR = [1.1, 0.7];

    // A vertical wall strip between two plan points.
    const strip = ([x0, z0], [x1, z1], y0, y1) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const m = wire(new THREE.PlaneGeometry(len, y1 - y0), EDGE, { fill: WALL });
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      this.group.add(m);
    };

    // Window path: wall above and below the glass, nothing in between.
    const windowPath = [winStartL, cornerL, frontL, frontR, cornerR, winEndR];
    for (let i = 0; i < windowPath.length - 1; i++) {
      strip(windowPath[i], windowPath[i + 1], WIN_TOP, Y_CEIL);
      strip(windowPath[i], windowPath[i + 1], Y_FLOOR, WIN_BOTTOM);
    }
    // Solid rear sections of the side walls, and the back wall.
    strip(backL, winStartL, Y_FLOOR, Y_CEIL);
    strip(winEndR, backR, Y_FLOOR, Y_CEIL);
    strip(backR, backL, Y_FLOOR, Y_CEIL);

    // Ceiling and floor follow the angled outline.
    const outline = [backL, cornerL, frontL, frontR, cornerR, backR];
    const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
    for (const y of [Y_CEIL, Y_FLOOR]) {
      const geo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, y, 0);
      this.group.add(wire(geo, EDGE, { fill: WALL }));
    }

    // Bright frame tracing the window's top and bottom edges, pulled in
    // slightly so it doesn't fight with the wall edges.
    const inset = 0.995;
    const frame = [];
    for (const y of [WIN_BOTTOM, WIN_TOP]) {
      for (let i = 0; i < windowPath.length - 1; i++) {
        const [x0, z0] = windowPath[i];
        const [x1, z1] = windowPath[i + 1];
        frame.push(new THREE.Vector3(x0 * inset, y, z0 * inset), new THREE.Vector3(x1 * inset, y, z1 * inset));
      }
    }
    for (const [x, z] of [winStartL, winEndR]) {
      frame.push(new THREE.Vector3(x * inset, WIN_BOTTOM, z * inset), new THREE.Vector3(x * inset, WIN_TOP, z * inset));
    }
    this.group.add(segments(frame, BRIGHT));
  }

  // Lever placement from the settings menu.
  applyLeverSettings({ leverHeight, leverDistance, leverThrow }) {
    const PIVOT_Y = -0.85; // default pivot height (handle ~49 cm below the eyes)
    const PIVOT_Z = -0.3; // default pivot distance in front of the eyes
    const FLOOR_Y = -1.0;
    for (const [lever, x] of [
      [this.left, -0.23],
      [this.right, 0.23],
    ]) {
      const y = PIVOT_Y + leverHeight;
      lever.base.position.set(x, y, PIVOT_Z - leverDistance);
      lever.setPedestalHeight(y - FLOOR_Y);
      lever.setThrow(leverThrow);
    }
  }

  // Put a screen at (yaw, pitch, radius) around the eye, facing the eye.
  placePanel(panel, yaw, pitch, radius) {
    const c = Math.cos(pitch);
    panel.mesh.position.set(-Math.sin(yaw) * c * radius, Math.sin(pitch) * radius, -Math.cos(yaw) * c * radius);
    panel.mesh.lookAt(this.group.localToWorld(new THREE.Vector3(0, 0, 0)));
  }

  resetPanels() {
    for (const panel of [this.banner, this.menu]) {
      panel.mesh.position.copy(panel.home);
      panel.mesh.rotation.set(0, 0, 0);
    }
  }

  // Screens that can be pointed at and grabbed.
  get panels() {
    return [this.banner, this.menu].filter((p) => p.mesh.visible);
  }

  buildHull() {
    const deck = wire(new THREE.BoxGeometry(2.6, 0.85, 2.2), HULL);
    deck.position.set(0, DECK_TOP - 0.425, -2.42);
    this.group.add(deck);
  }

  setLock(lock) {
    this.turret.setLock(lock);
  }
}
