import * as THREE from 'three';
import { wire } from '../utils/wire.js';
import { clamp } from '../utils/math.js';

const HULL = 0x1fd6c8;
const BRIGHT = 0x33e6ff;

export const TURRET_YAW_LIMIT = THREE.MathUtils.degToRad(75);
export const TURRET_PITCH_MIN = THREE.MathUtils.degToRad(-6);
export const TURRET_PITCH_MAX = THREE.MathUtils.degToRad(12);
const YAW_RATE = 1.6; // rad/s traverse speed
const PITCH_RATE = 0.8; // rad/s elevation speed
const BARREL_Z = -1.6;

// Gun turret on the front deck. yawGroup traverses, pitchGroup elevates.
// Yaw 0 / pitch 0 points straight ahead (-Z). Positive yaw is to the left,
// positive pitch is up.
export class Turret {
  constructor() {
    this.yawGroup = new THREE.Group();
    this.pitchGroup = new THREE.Group();
    this.pitchGroup.position.y = 0.22;
    this.yawGroup.add(this.pitchGroup);

    const body = wire(new THREE.CylinderGeometry(0.55, 0.75, 0.3, 8), HULL);
    body.position.y = 0.15;
    const hatch = wire(new THREE.BoxGeometry(0.3, 0.08, 0.3), HULL);
    hatch.position.set(0.25, 0.34, 0.15);
    this.yawGroup.add(body, hatch);

    const mantlet = wire(new THREE.BoxGeometry(0.4, 0.22, 0.3), HULL);
    mantlet.position.z = -0.55;
    this.barrel = new THREE.Group();
    const tube = wire(new THREE.CylinderGeometry(0.06, 0.08, 2.0, 8).rotateX(Math.PI / 2), HULL);
    const muzzle = wire(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 8).rotateX(Math.PI / 2), HULL);
    muzzle.position.z = -1.0;
    this.barrel.add(tube, muzzle);
    this.barrel.position.z = BARREL_Z;
    this.tip = new THREE.Object3D();
    this.tip.position.z = -1.2;
    this.barrel.add(this.tip);
    this.pitchGroup.add(mantlet, this.barrel);

    this.buildReticle();

    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.slew = 0; // 0..1, how hard the traverse motors are working
    this.recoil = 0;
  }

  // Gunsight 40 m down the barrel axis, so it always shows where the shot goes.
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
    reticle.position.z = -40;
    reticle.renderOrder = 900;
    this.pitchGroup.add(reticle);
  }

  aimAt(yaw, pitch) {
    this.targetYaw = clamp(yaw, -TURRET_YAW_LIMIT, TURRET_YAW_LIMIT);
    this.targetPitch = clamp(pitch, TURRET_PITCH_MIN, TURRET_PITCH_MAX);
  }

  fired() {
    this.recoil = 1;
  }

  setLock(lock) {
    this.reticleMat.color.setHex(lock ? 0xff4040 : BRIGHT);
  }

  update(dt) {
    const dy = clamp(this.targetYaw - this.yaw, -YAW_RATE * dt, YAW_RATE * dt);
    const dp = clamp(this.targetPitch - this.pitch, -PITCH_RATE * dt, PITCH_RATE * dt);
    this.yaw += dy;
    this.pitch += dp;
    this.slew = dt > 0 ? Math.min(1, Math.abs(dy) / (YAW_RATE * dt) + Math.abs(dp) / (PITCH_RATE * dt) * 0.5) : 0;

    this.yawGroup.rotation.y = this.yaw;
    this.pitchGroup.rotation.x = this.pitch;

    this.recoil = Math.max(0, this.recoil - dt * 4);
    this.barrel.position.z = BARREL_Z + this.recoil * this.recoil * 0.35;
  }
}
