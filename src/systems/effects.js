import * as THREE from 'three';

const fragGeo = new THREE.EdgesGeometry(new THREE.TetrahedronGeometry(0.35));
const shockGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 1));
const GRAVITY = 15;

// Wireframe debris bursts with an expanding shockwave.
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
  }

  burst(position, color, { count = 20, speed = 12, size = 1, life = 1.6, shock = 6 } = {}) {
    const mat = new THREE.LineBasicMaterial({ color, transparent: true });
    const group = new THREE.Group();
    group.position.copy(position);

    const frags = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.LineSegments(fragGeo, mat);
      m.scale.setScalar(size * (0.5 + Math.random()));
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize();
      frags.push({
        mesh: m,
        vel: dir.multiplyScalar(speed * (0.4 + Math.random() * 0.8)),
        spin: new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(8),
      });
      group.add(m);
    }

    let shockMesh = null;
    if (shock > 0) {
      shockMesh = new THREE.LineSegments(shockGeo, mat);
      group.add(shockMesh);
    }

    this.scene.add(group);
    this.items.push({ group, mat, frags, shockMesh, shock, age: 0, life });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      const t = it.age / it.life;
      if (t >= 1) {
        this.scene.remove(it.group);
        it.mat.dispose();
        this.items.splice(i, 1);
        continue;
      }
      it.mat.opacity = 1 - t * t;
      const floor = -it.group.position.y;
      for (const f of it.frags) {
        f.vel.y -= GRAVITY * dt;
        f.mesh.position.addScaledVector(f.vel, dt);
        if (f.mesh.position.y < floor) {
          f.mesh.position.y = floor;
          f.vel.y *= -0.35;
          f.vel.x *= 0.7;
          f.vel.z *= 0.7;
        }
        f.mesh.rotation.x += f.spin.x * dt;
        f.mesh.rotation.y += f.spin.y * dt;
        f.mesh.rotation.z += f.spin.z * dt;
      }
      if (it.shockMesh) it.shockMesh.scale.setScalar(0.2 + Math.sqrt(t) * it.shock);
    }
  }
}
