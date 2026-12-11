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
const DECK_TOP = -0.555; // top of the short nose in front of the cabin
// The turret sits behind the cabin on a raised rear hull, its gun reaching
// forward over the bubble canopy.
const REAR_HULL_TOP = 0.45; // high enough that the gun clears the canopy at full depression
const CANOPY_HEIGHT = 0.95; // crown height above the sill, before CABIN_SCALE
const TURRET_Z = 1.45;

const glassMat = new THREE.MeshBasicMaterial({
  color: 0x66ddff,
  transparent: true,
  opacity: 0.07,
  depthWrite: false,
  side: THREE.DoubleSide,
});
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
    this.turret.yawGroup.position.set(0, REAR_HULL_TOP, TURRET_Z);
    this.group.add(this.turret.yawGroup);

    const light = new THREE.PointLight(0x88ccff, 2, 3, 1);
    light.position.set(0, 0.15, -0.15);
    this.group.add(light);
  }

  // Cabin: solid walls up to the sill all the way round, and above it a
  // bubble canopy of clear glass. Plan view (x, z), eye at the origin,
  // forward is -z.
  buildCabin() {
    const k = CABIN_SCALE;
    const Y_FLOOR = -1.0; // not scaled: the levers stand on it, and it is below the sill
    const SILL = -0.4 * k;

    // Outline, clockwise from the back-left corner.
    const at = (x, z) => [x * k, z * k];
    const backL = at(-1.1, 0.7);
    const cornerL = at(-1.1, -1.0);
    const frontL = at(-0.8, -1.3);
    const frontR = at(0.8, -1.3);
    const cornerR = at(1.1, -1.0);
    const backR = at(1.1, 0.7);
    const outline = [backL, cornerL, frontL, frontR, cornerR, backR];

    // Solid walls from the floor to the sill.
    for (let i = 0; i < outline.length; i++) {
      const [x0, z0] = outline[i];
      const [x1, z1] = outline[(i + 1) % outline.length];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const m = wire(new THREE.PlaneGeometry(len, SILL - Y_FLOOR), EDGE, { fill: WALL });
      m.position.set((x0 + x1) / 2, (Y_FLOOR + SILL) / 2, (z0 + z1) / 2);
      m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      this.group.add(m);
    }

    this.buildDashboard([cornerL, frontL, frontR, cornerR], SILL);

    // Solid floor.
    const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
    this.group.add(wire(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, Y_FLOOR, 0), EDGE, { fill: WALL }));

    this.buildCanopy(outline, SILL);

    // Bright frame around the sill, pulled in slightly so it doesn't fight
    // with the wall edges.
    const inset = 0.995;
    const frame = [];
    for (let i = 0; i < outline.length; i++) {
      const [x0, z0] = outline[i];
      const [x1, z1] = outline[(i + 1) % outline.length];
      frame.push(new THREE.Vector3(x0 * inset, SILL, z0 * inset), new THREE.Vector3(x1 * inset, SILL, z1 * inset));
    }
    this.group.add(segments(frame, BRIGHT));
  }

  // Bubble canopy: a dome that starts on the cabin's sill outline and
  // rounds off into an ellipse as it rises to a crown over the driver.
  buildCanopy(outline, sill) {
    const k = CABIN_SCALE;
    const HEIGHT = CANOPY_HEIGHT * k;
    const SEG = 48; // samples around
    const RINGS = 12; // samples up
    const zs = outline.map(([, z]) => z);
    const xs = outline.map(([x]) => x);
    const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const ax = Math.max(...xs); // ellipse half-width
    const az = (Math.max(...zs) - Math.min(...zs)) / 2; // ellipse half-length

    // Distance from the centre to the outline along direction (dx, dz).
    const outlineRadius = (dx, dz) => {
      let best = Infinity;
      for (let i = 0; i < outline.length; i++) {
        const [x0, z0] = outline[i];
        const [x1, z1] = outline[(i + 1) % outline.length];
        const ex = x1 - x0;
        const ez = z1 - z0;
        const det = dx * -ez + ex * dz;
        if (Math.abs(det) < 1e-9) continue;
        const qx = x0;
        const qz = z0 - cz;
        const t = (qx * -ez + ex * qz) / det;
        const u = (dx * qz - dz * qx) / det;
        if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t);
      }
      return best;
    };

    const pos = [];
    const grid = [];
    for (let r = 0; r <= RINGS; r++) {
      const phi = (r / RINGS) * (Math.PI / 2);
      const shrink = Math.cos(phi);
      const blend = Math.sin(phi);
      const row = [];
      for (let s = 0; s < SEG; s++) {
        const th = (s / SEG) * Math.PI * 2;
        const dx = Math.sin(th);
        const dz = -Math.cos(th);
        const rp = outlineRadius(dx, dz);
        const re = 1 / Math.hypot(dx / ax, dz / az);
        const rad = shrink * (rp + (re - rp) * blend);
        row.push(new THREE.Vector3(dx * rad, sill + HEIGHT * Math.sin(phi), cz + dz * rad));
      }
      grid.push(row);
    }
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s < SEG; s++) {
        const a = grid[r][s];
        const b = grid[r][(s + 1) % SEG];
        const c = grid[r + 1][(s + 1) % SEG];
        const d = grid[r + 1][s];
        pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.group.add(new THREE.Mesh(geo, glassMat));

    // Faint ribs: a few rings and meridians.
    const lines = [];
    for (const r of [4, 8]) {
      for (let s = 0; s < SEG; s++) lines.push(grid[r][s], grid[r][(s + 1) % SEG]);
    }
    for (let s = 0; s < SEG; s += SEG / 8) {
      for (let r = 0; r < RINGS; r++) lines.push(grid[r][s], grid[r + 1][s]);
    }
    this.group.add(segments(lines, EDGE));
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
    const k = CABIN_SCALE;
    // Short nose in front of the cabin.
    const noseBack = -1.3 * k - 0.01;
    const noseFront = -1.55;
    const nose = wire(new THREE.BoxGeometry(2.0, 0.85, noseBack - noseFront), HULL);
    nose.position.set(0, DECK_TOP - 0.425, (noseBack + noseFront) / 2);

    // Raised rear hull behind the cabin, carrying the turret.
    const rearFront = 0.7 * k + 0.01;
    const rearBack = 2.9;
    const bottom = -1.45; // just above the ground
    const rear = wire(new THREE.BoxGeometry(2.2, REAR_HULL_TOP - bottom, rearBack - rearFront), HULL);
    rear.position.set(0, (REAR_HULL_TOP + bottom) / 2, (rearFront + rearBack) / 2);
    this.group.add(nose, rear);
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
