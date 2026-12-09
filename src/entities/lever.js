import * as THREE from 'three';
import { clamp, damp } from '../utils/math.js';
import { wire } from '../utils/wire.js';

const DEFAULT_THROW = THREE.MathUtils.degToRad(32);
const LENGTH = 0.36;
const DEADZONE = 0.1;

const _v = new THREE.Vector3();

// A tank drive lever. `base` sits at the pivot point; the lever rotates
// around X. Pushed forward (toward -Z) is positive.
export class Lever {
  constructor() {
    this.base = new THREE.Group();
    this.pivot = new THREE.Group();
    this.base.add(this.pivot);

    this.maxAngle = DEFAULT_THROW; // throw: travel from neutral to full speed
    this.angle = 0;
    this.value = 0; // -1..1 after deadzone
    this.keyTarget = 0;
    this.grabbedBy = null;
    this.grabOffset = 0;

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.016, LENGTH, 10),
      new THREE.MeshStandardMaterial({ color: 0x4a5560, metalness: 0.6, roughness: 0.4 })
    );
    shaft.position.y = LENGTH / 2;

    this.handleMat = new THREE.MeshStandardMaterial({
      color: 0x0c2a33,
      emissive: 0x22ccff,
      emissiveIntensity: 0.35,
      roughness: 0.5,
    });
    this.handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.08, 4, 12), this.handleMat);
    this.handle.position.y = LENGTH;
    this.pivot.add(shaft, this.handle);

    // Housing with a slot, and a pedestal down to the cockpit floor.
    this.slot = wire(new THREE.BoxGeometry(0.06, 0.03, 0.3), 0x33e6ff, { fill: 0x111820 });
    // Unit-height pedestal, scaled to reach the floor (see setPedestalHeight).
    this.pedestal = wire(new THREE.BoxGeometry(0.1, 1, 0.32), 0x1a8a99, { fill: 0x0a1016 });
    this.base.add(this.slot, this.pedestal);
    this.setPedestalHeight(0.15);
  }

  setThrow(degrees) {
    this.maxAngle = THREE.MathUtils.degToRad(degrees);
    this.angle = clamp(this.angle, -this.maxAngle, this.maxAngle);
    // Slot length follows how far the handle travels.
    this.slot.scale.z = Math.sin(this.maxAngle) / Math.sin(DEFAULT_THROW);
  }

  // Height from the pivot down to the cockpit floor.
  setPedestalHeight(h) {
    const height = Math.max(0.02, h);
    this.pedestal.scale.y = height;
    this.pedestal.position.y = -0.015 - height / 2;
  }

  handleWorld(target) {
    return this.handle.getWorldPosition(target);
  }

  angleFromHand(worldPos) {
    this.base.updateWorldMatrix(true, false);
    const p = this.base.worldToLocal(_v.copy(worldPos));
    return Math.atan2(-p.z, p.y);
  }

  grab(hand, handPos) {
    this.grabbedBy = hand;
    // Keep the lever where it is; only relative hand motion moves it.
    this.grabOffset = this.angleFromHand(handPos) - this.angle;
  }

  release() {
    this.grabbedBy = null;
  }

  update(dt, handPos, near) {
    if (this.grabbedBy && handPos) {
      this.angle = clamp(this.angleFromHand(handPos) - this.grabOffset, -this.maxAngle, this.maxAngle);
    } else {
      // Spring back to neutral (or follow keyboard input).
      this.angle = damp(this.angle, this.keyTarget * this.maxAngle, 8, dt);
    }
    this.pivot.rotation.x = -this.angle;

    const raw = this.angle / this.maxAngle;
    const mag = Math.abs(raw);
    this.value = mag < DEADZONE ? 0 : (Math.sign(raw) * (mag - DEADZONE)) / (1 - DEADZONE);

    if (this.grabbedBy) {
      this.handleMat.emissive.setHex(0xffffff);
      this.handleMat.emissiveIntensity = 0.9;
    } else {
      this.handleMat.emissive.setHex(0x22ccff);
      this.handleMat.emissiveIntensity = near ? 1.4 : 0.35;
    }
  }
}
