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
// Cabin size relative to the original. The cabin is scaled about the eye
// point, so the window covers the same arc of view at any size. In-cabin
// screens scale with it so they keep the same apparent size.
const CABIN_SCALE = 0.5;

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

    this.banner = new Banner();
    this.banner.mesh.position.set(0, 0.0, -1.2).multiplyScalar(CABIN_SCALE);
    this.banner.mesh.scale.setScalar(CABIN_SCALE);
    this.menu = new Menu();
    this.menu.mesh.position.set(0, -0.02, -1.0).multiplyScalar(CABIN_SCALE);
    this.menu.mesh.scale.setScalar(CABIN_SCALE);
    this.group.add(this.banner.mesh, this.menu.mesh);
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
    light.position.set(0, 0.15, -0.15);
    this.group.add(light);
  }

  // Cabin with one continuous wraparound window (y -0.4..0.3): across the
  // front, around the angled front corners and back along both sides, with
  // no posts. Plan view (x, z), eye at the origin, forward is -z.
  buildCabin() {
    const k = CABIN_SCALE;
    const Y_FLOOR = -1.0; // not scaled: the levers stand on it, and it is below the window
    const Y_CEIL = 0.55 * k;
    const WIN_BOTTOM = -0.4 * k;
    const WIN_TOP = 0.3 * k;

    // Outline, clockwise from the back-left corner.
    const at = (x, z) => [x * k, z * k];
    const backL = at(-1.1, 0.7);
    const winStartL = at(-1.1, -0.2); // rear end of the window on the left
    const cornerL = at(-1.1, -1.0);
    const frontL = at(-0.8, -1.3);
    const frontR = at(0.8, -1.3);
    const cornerR = at(1.1, -1.0);
    const winEndR = at(1.1, -0.2);
    const backR = at(1.1, 0.7);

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

    this.buildDashboard([cornerL, frontL, frontR, cornerR], WIN_BOTTOM);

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

  // Full-width dashboard below the front window: a sloped instrument face
  // running from the window's bottom edge down toward the driver, and an
  // underside angling back to the front wall so the levers can be pushed
  // forward beneath it. `path` is the front of the window outline (plan x, z).
  buildDashboard(path, winBottom) {
    const k = CABIN_SCALE;
    const depth = 0.38 * k; // how far the face reaches back toward the driver
    const faceBottom = winBottom - 0.28 * k;
    const underY = winBottom - 0.5 * k; // where the underside meets the front wall

    const inner = insetPath(path, depth);
    const v = ([x, z], y) => new THREE.Vector3(x, y, z);
    const quads = (pairs) => {
      const pos = [];
      for (const quad of pairs) {
        const [a, b, c, d] = quad.map((p) => p.toArray());
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      return geo;
    };
    const face = [];
    const under = [];
    for (let i = 0; i < path.length - 1; i++) {
      face.push([v(path[i], winBottom), v(path[i + 1], winBottom), v(inner[i + 1], faceBottom), v(inner[i], faceBottom)]);
      under.push([v(inner[i], faceBottom), v(inner[i + 1], faceBottom), v(path[i + 1], underY), v(path[i], underY)]);
    }
    this.group.add(wire(quads(face), BRIGHT, { fill: WALL }), wire(quads(under), EDGE, { fill: WALL }));

    // Instruments on the centre section of the face.
    const topMid = v([0, path[1][1]], winBottom);
    const bottomMid = v([0, inner[1][1]], faceBottom);
    const up = topMid.clone().sub(bottomMid).normalize();
    const right = new THREE.Vector3(1, 0, 0);
    const normal = new THREE.Vector3().crossVectors(right, up);
    const panel = new THREE.Group();
    panel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
    panel.position.copy(topMid).add(bottomMid).multiplyScalar(0.5).addScaledVector(normal, 0.003);
    this.group.add(panel);

    // Layout: radar in the middle, as tall as the face allows; a display
    // panel on each side filling the remaining width.
    const w = Math.abs(inner[1][0]); // half-width of the face at its (narrower) bottom edge
    const faceHeight = topMid.distanceTo(bottomMid);
    const radarSize = faceHeight * 0.93;
    const gap = 0.008;
    const sideWidth = w - radarSize / 2 - gap - 0.006;
    const sideX = radarSize / 2 + gap + sideWidth / 2;
    this.radar = new Radar(radarSize);
    this.hud = new Hud(sideWidth, radarSize);
    this.hud.left.mesh.position.x = -sideX;
    this.hud.right.mesh.position.x = sideX;
    panel.add(this.radar.mesh, this.hud.left.mesh, this.hud.right.mesh);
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
    // Deck runs from just in front of the cabin to the tank's nose.
    const back = -1.3 * CABIN_SCALE - 0.01;
    const front = -3.52;
    const deck = wire(new THREE.BoxGeometry(2.6, 0.85, back - front), HULL);
    deck.position.set(0, DECK_TOP - 0.425, (back + front) / 2);
    this.group.add(deck);
  }

  setLock(lock) {
    this.turret.setLock(lock);
  }
}

// Offset a plan-view polyline toward the eye (origin) by `d`. Interior points
// are mitred; the two end points slide along the side walls (constant x).
function insetPath(path, d) {
  const normals = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [x0, z0] = path[i];
    const [x1, z1] = path[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    let nx = (z1 - z0) / len;
    let nz = -(x1 - x0) / len;
    if (nx * -(x0 + x1) + nz * -(z0 + z1) < 0) {
      nx = -nx;
      nz = -nz;
    }
    normals.push([nx, nz]);
  }
  return path.map(([x, z], i) => {
    if (i === 0 || i === path.length - 1) {
      const [, nz] = normals[i === 0 ? 0 : normals.length - 1];
      return [x, z + d / nz];
    }
    const [ax, az] = normals[i - 1];
    const [bx, bz] = normals[i];
    let mx = ax + bx;
    let mz = az + bz;
    const ml = Math.hypot(mx, mz);
    mx /= ml;
    mz /= ml;
    const scale = d / (mx * bx + mz * bz);
    return [x + mx * scale, z + mz * scale];
  });
}
