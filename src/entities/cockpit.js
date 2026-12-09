import * as THREE from 'three';
import { Lever } from './lever.js';
import { wire, segments } from '../utils/wire.js';
import { Radar } from '../ui/radar.js';
import { Hud } from '../ui/hud.js';
import { Banner } from '../ui/banner.js';

// The cockpit's origin is the driver's eye point. It is placed at this
// height above the ground in the tank, and the XR origin is shifted so the
// player's head lands here (see Game.calibrate).
export const EYE_HEIGHT = 1.5;

const WALL = 0x0a1016;
const EDGE = 0x1a8a99;
const BRIGHT = 0x33e6ff;
const HULL = 0x1fd6c8;
const BARREL_Y = -0.42;

export class Cockpit {
  constructor() {
    this.group = new THREE.Group();
    this.group.position.y = EYE_HEIGHT;

    this.buildCabin();
    this.buildHull();

    this.left = new Lever();
    this.left.base.position.set(-0.23, -0.85, -0.3);
    this.right = new Lever();
    this.right.base.position.set(0.23, -0.85, -0.3);
    this.group.add(this.left.base, this.right.base);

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
    this.group.add(this.hud.mesh, this.banner.mesh);

    this.buildReticle();

    this.barrelTip = new THREE.Object3D();
    this.barrelTip.position.set(0, BARREL_Y, -3.95);
    this.group.add(this.barrelTip);

    const light = new THREE.PointLight(0x88ccff, 2, 3, 1);
    light.position.set(0, 0.3, -0.2);
    this.group.add(light);
  }

  buildCabin() {
    const panel = (w, h, x, y, z, rx = 0, ry = 0) => {
      const m = wire(new THREE.PlaneGeometry(w, h), EDGE, { fill: WALL });
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      this.group.add(m);
    };
    // Front wall around the viewing window (x ±0.95, y -0.4..0.3).
    panel(2.2, 0.25, 0, 0.425, -1.3);
    panel(2.2, 0.6, 0, -0.7, -1.3);
    panel(0.15, 0.7, -1.025, -0.05, -1.3);
    panel(0.15, 0.7, 1.025, -0.05, -1.3);
    // Sides, ceiling, floor, back.
    panel(2.0, 1.55, -1.1, -0.225, -0.3, 0, Math.PI / 2);
    panel(2.0, 1.55, 1.1, -0.225, -0.3, 0, -Math.PI / 2);
    panel(2.2, 2.0, 0, 0.55, -0.3, Math.PI / 2);
    panel(2.2, 2.0, 0, -1.0, -0.3, -Math.PI / 2);
    panel(2.2, 1.55, 0, -0.225, 0.7, 0, Math.PI);

    // Bright window frame.
    const z = -1.29;
    const c = [
      [-0.95, -0.4],
      [0.95, -0.4],
      [0.95, 0.3],
      [-0.95, 0.3],
    ].map(([x, y]) => new THREE.Vector3(x, y, z));
    this.group.add(segments([c[0], c[1], c[1], c[2], c[2], c[3], c[3], c[0]], BRIGHT));
  }

  buildHull() {
    const deck = wire(new THREE.BoxGeometry(2.6, 0.85, 2.2), HULL);
    deck.position.set(0, -0.98, -2.42);
    const barrel = wire(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 8).rotateX(Math.PI / 2), HULL);
    barrel.position.set(0, BARREL_Y, -2.55);
    const muzzle = wire(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8).rotateX(Math.PI / 2), HULL);
    muzzle.position.set(0, BARREL_Y, -3.75);
    this.group.add(deck, barrel, muzzle);
  }

  buildReticle() {
    const s = 0.9;
    const v = (x, y) => new THREE.Vector3(x, y, 0);
    const geo = new THREE.BufferGeometry().setFromPoints([
      v(-2 * s, 0), v(-0.6 * s, 0),
      v(0.6 * s, 0), v(2 * s, 0),
      v(0, -2 * s), v(0, -0.6 * s),
      v(0, 0.6 * s), v(0, 1.2 * s),
      v(-1.4 * s, 1.4 * s), v(-1.4 * s, 0.9 * s),
      v(1.4 * s, 1.4 * s), v(1.4 * s, 0.9 * s),
      v(-1.4 * s, -1.4 * s), v(-1.4 * s, -0.9 * s),
      v(1.4 * s, -1.4 * s), v(1.4 * s, -0.9 * s),
    ]);
    this.reticleMat = new THREE.LineBasicMaterial({
      color: BRIGHT,
      fog: false,
      depthTest: false,
      transparent: true,
    });
    const reticle = new THREE.LineSegments(geo, this.reticleMat);
    reticle.position.set(0, BARREL_Y, -40);
    reticle.renderOrder = 900;
    this.group.add(reticle);
  }

  setLock(lock) {
    this.reticleMat.color.setHex(lock ? 0xff4040 : BRIGHT);
  }
}
