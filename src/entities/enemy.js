import * as THREE from 'three';
import { wire } from '../utils/wire.js';
import { clamp, damp, wrapAngle } from '../utils/math.js';

export const ENEMY_COLOR = 0xff5a2a;
const SPEED = 6;
const TURN_RATE = 0.7;
// Getting unstuck from an obstacle: back up, turn 90° to a random side, then
// drive off at full speed for a while before resuming the attack.
const REVERSE_TIME = 1.0;
const DETOUR_TIME = 5;
// No line of sight to the player: circle around them, away from the side the
// blocking obstacle is on, until there is one.
const SEARCH_RANGE = 90; // beyond this the normal approach takes over
const SEARCH_INWARD = 0.35; // rad: spiral in slightly while circling
const LOOK_AHEAD = 10; // metres checked ahead for obstacles to steer round
const SIGHT_CHECK = 0.2; // seconds between line-of-sight checks

// Shared geometry for every enemy tank (forward is -Z).
const hullGeo = new THREE.CylinderGeometry(1.5, 1.9, 0.9, 6).scale(1, 1, 1.35);
const trackGeo = new THREE.BoxGeometry(0.6, 0.7, 3.8);
const turretGeo = new THREE.CylinderGeometry(0.75, 1.05, 0.65, 5);
const barrelGeo = new THREE.CylinderGeometry(0.09, 0.11, 2.4, 6).rotateX(Math.PI / 2);
const finGeo = new THREE.BoxGeometry(0.08, 0.6, 0.5);

function buildMesh() {
  const g = new THREE.Group();
  const add = (geo, x, y, z) => {
    const m = wire(geo, ENEMY_COLOR);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  add(hullGeo, 0, 0.75, 0);
  add(trackGeo, -1.75, 0.35, 0);
  add(trackGeo, 1.75, 0.35, 0);
  add(turretGeo, 0, 1.5, 0.1).rotation.y = Math.PI;
  add(barrelGeo, 0, 1.55, -1.6);
  add(finGeo, 0, 2.0, 0.5);
  // Muzzle point at the end of the barrel; shells are fired from here.
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 1.55, -2.85);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  return g;
}

export class Enemy {
  constructor(scene, x, z, heading) {
    this.mesh = buildMesh();
    this.mesh.position.set(x, 0, z);
    this.heading = heading;
    this.mesh.rotation.y = heading;
    this.muzzle = this.mesh.userData.muzzle;
    scene.add(this.mesh);

    this.radius = 2.4;
    this.speed = 0;
    this.cooldown = 2.5 + Math.random() * 2;
    this.flank = 0;
    this.flankTimer = 0;
    this.evade = null; // set while backing off from / steering around an obstacle
    this.blocker = null; // obstacle between us and the player, if any
    this.sightTimer = 0;
    this.searchSide = 0; // which way we circle while searching (+1 / -1, 0 = not searching)
  }

  // Stopped by something: back straight up, then turn 90° to a random side.
  startEvade() {
    this.searchSide = 0; // pick afresh once clear
    this.evade = {
      phase: 'reverse',
      time: REVERSE_TIME,
      heading: this.heading + (Math.random() < 0.5 ? -1 : 1) * (Math.PI / 2),
    };
    this.speed = 0;
  }

  // Circle the side away from the obstacle: the side its centre is on blocks
  // the view longer.
  pickSearchSide(o, dx, dz, direct) {
    const p = this.mesh.position;
    const qx = o.x - p.x;
    const qz = o.z - p.z;
    const k = (qx * dx + qz * dz) / (dx * dx + dz * dz);
    const px = qx - dx * k; // obstacle centre's offset from the line of fire
    const pz = qz - dz * k;
    const h = direct + Math.PI / 2; // heading for side +1
    const along = -Math.sin(h) * px + -Math.cos(h) * pz;
    if (Math.abs(along) < 0.3) return Math.random() < 0.5 ? -1 : 1;
    return along > 0 ? -1 : 1;
  }

  get position() {
    return this.mesh.position;
  }

  update(dt, game) {
    const p = this.mesh.position;
    const target = game.rig.position;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz);
    const direct = Math.atan2(-dx, -dz);

    // Approach at an angle now and then so enemies don't just drive straight in.
    this.flankTimer -= dt;
    if (this.flankTimer <= 0) {
      this.flank = (Math.random() - 0.5) * 1.4;
      this.flankTimer = 3 + Math.random() * 4;
    }
    let desired = direct + (dist > 35 ? this.flank : 0);
    if (this.cooldown < 1.2 && dist < 95) desired = direct; // line up a shot
    let targetSpeed = dist > 30 ? SPEED : dist < 14 ? -SPEED * 0.5 : 0;

    // Lost sight of the player behind an obstacle: circle round to find them.
    this.sightTimer -= dt;
    if (this.sightTimer <= 0) {
      this.sightTimer = SIGHT_CHECK;
      this.blocker = game.shotBlocker(this);
    }
    if (this.blocker && dist < SEARCH_RANGE) {
      if (!this.searchSide) this.searchSide = this.pickSearchSide(this.blocker, dx, dz, direct);
      desired = direct + this.searchSide * (Math.PI / 2 - SEARCH_INWARD);
      targetSpeed = SPEED;
    } else {
      this.searchSide = 0;
    }

    // Disengaging from an obstacle overrides the normal approach.
    const ev = this.evade;
    if (ev) {
      if (ev.phase === 'reverse') {
        desired = this.heading; // straight back
        targetSpeed = -SPEED * 0.6;
        ev.time -= dt;
        if (ev.time <= 0) ev.phase = 'turn';
      } else if (ev.phase === 'turn') {
        desired = ev.heading; // pivot in place
        targetSpeed = 0;
        if (Math.abs(wrapAngle(ev.heading - this.heading)) < 0.02) {
          ev.phase = 'detour';
          ev.time = DETOUR_TIME;
        }
      } else {
        desired = ev.heading;
        targetSpeed = SPEED; // full speed
        ev.time -= dt;
        if (ev.time <= 0) this.evade = null;
      }
    }

    // Steer round obstacles ahead rather than running into them.
    if (!ev && targetSpeed > 0) desired = game.clearHeading(p, desired, this.radius, LOOK_AHEAD);

    const diff = wrapAngle(desired - this.heading);
    this.heading += clamp(diff, -TURN_RATE * dt, TURN_RATE * dt);

    // Turn in place before setting off in a very different direction.
    if (Math.abs(diff) > 1.2 && !ev) targetSpeed *= 0.3;
    this.speed = damp(this.speed, targetSpeed, ev?.phase === 'detour' ? 4 : 2, dt);

    const blocked = game.tryMove(
      p,
      -Math.sin(this.heading) * this.speed * dt,
      -Math.cos(this.heading) * this.speed * dt,
      this.radius,
      this
    );
    if (blocked) {
      this.speed = 0;
      // Close to the player the normal behavior already backs off.
      if (!blocked.player && this.evade?.phase !== 'reverse') this.startEvade();
    }
    this.mesh.rotation.y = this.heading;

    this.cooldown -= dt;
    const aimError = Math.abs(wrapAngle(direct - this.heading));
    // Only fire while attacking, and only with a clear line to the player.
    if (this.cooldown <= 0 && !this.evade && aimError < 0.03 && dist < 100 && game.clearShot(this)) {
      game.enemyFire(this);
      this.cooldown = game.enemyReloadTime() * (0.8 + Math.random() * 0.4);
    }
  }

  dispose(scene) {
    scene.remove(this.mesh);
  }
}
