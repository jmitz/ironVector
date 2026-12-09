import * as THREE from 'three';
import { wire } from '../utils/wire.js';
import { clamp, damp, wrapAngle } from '../utils/math.js';

export const ENEMY_COLOR = 0xff5a2a;
const SPEED = 6;
const TURN_RATE = 0.7;
const DETOUR_TIME = 2.2; // seconds driving past an obstacle before resuming the hunt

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
  }

  // Bumped into something: back off while turning away, then drive past it on
  // the side nearer the player.
  startEvade(blocker, direct) {
    const p = this.mesh.position;
    const away = Math.atan2(-(p.x - blocker.x), -(p.z - blocker.z)); // heading pointing away from it
    // Go around on the side whose tangent is closer to the player's direction;
    // if we hit something again right after a detour, try the other side.
    let side = Math.sign(wrapAngle(direct - away)) || 1;
    if (this.evade?.phase === 'detour' && this.evade.time > DETOUR_TIME - 0.8) side = -this.evade.side;
    this.evade = {
      phase: 'reverse',
      time: 0.8 + Math.random() * 0.5,
      side,
      heading: away + side * THREE.MathUtils.degToRad(75),
    };
    this.speed = 0;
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

    // Disengaging from an obstacle overrides the normal approach.
    const ev = this.evade;
    if (ev) {
      ev.time -= dt;
      desired = ev.heading;
      targetSpeed = ev.phase === 'reverse' ? -SPEED * 0.6 : SPEED * 0.8;
      if (ev.time <= 0) {
        if (ev.phase === 'reverse') {
          ev.phase = 'detour';
          ev.time = DETOUR_TIME;
        } else {
          this.evade = null;
        }
      }
    }

    const diff = wrapAngle(desired - this.heading);
    this.heading += clamp(diff, -TURN_RATE * dt, TURN_RATE * dt);

    // Turn in place before setting off in a very different direction
    // (except while reversing out, which turns and backs up together).
    if (Math.abs(diff) > 1.2 && ev?.phase !== 'reverse') targetSpeed *= 0.3;
    this.speed = damp(this.speed, targetSpeed, 2, dt);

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
      if (!blocked.player && this.evade?.phase !== 'reverse') this.startEvade(blocked, direct);
    }
    this.mesh.rotation.y = this.heading;

    this.cooldown -= dt;
    const aimError = Math.abs(wrapAngle(direct - this.heading));
    if (this.cooldown <= 0 && aimError < 0.03 && dist < 100) {
      game.enemyFire(this);
      this.cooldown = game.enemyReloadTime() * (0.8 + Math.random() * 0.4);
    }
  }

  dispose(scene) {
    scene.remove(this.mesh);
  }
}
