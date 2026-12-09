import * as THREE from 'three';
import { wire, segments } from '../utils/wire.js';
import { TAU, mulberry32 } from '../utils/math.js';

export const ARENA_RADIUS = 450; // large enough for far enemy spawns

const BG = 0x020409;

export function createWorld(scene) {
  const rand = mulberry32(20261208);

  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 40, 175);
  scene.add(new THREE.HemisphereLight(0x9fc8ff, 0x101018, 1.2));

  // Ground: black disc with a glowing grid (4 m cells).
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_RADIUS + 80, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000 })
  );
  ground.position.y = -0.3; // well below the grid to avoid depth fighting at distance
  scene.add(ground);
  scene.add(groundGrid(ARENA_RADIUS + 60, 5, 0x0f7a66));

  // Arena boundary: ring of warning pylons.
  const boundary = [];
  const POSTS = 160;
  for (let i = 0; i < POSTS; i++) {
    const a = (i / POSTS) * TAU;
    const x = Math.cos(a) * (ARENA_RADIUS + 3);
    const z = Math.sin(a) * (ARENA_RADIUS + 3);
    boundary.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 3, z));
    const a2 = ((i + 1) / POSTS) * TAU;
    boundary.push(
      new THREE.Vector3(x, 3, z),
      new THREE.Vector3(Math.cos(a2) * (ARENA_RADIUS + 3), 3, Math.sin(a2) * (ARENA_RADIUS + 3))
    );
  }
  scene.add(segments(boundary, 0xff3355));

  // Obstacles: blocks, pyramids and pylons. Each has a circular collider.
  const obstacles = [];
  const colors = [0x9a5cff, 0x5c8cff, 0xd05cff];
  // Same density as the original 48 obstacles in a 200 m arena, capped for performance.
  const obstacleCount = Math.min(160, Math.round(48 * (ARENA_RADIUS / 200) ** 2));
  for (let tries = 0; obstacles.length < obstacleCount && tries < 5000; tries++) {
    const a = rand() * TAU;
    const d = 24 + rand() * (ARENA_RADIUS - 34);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const kind = rand();
    let geo, r, h;
    if (kind < 0.4) {
      const w = 3 + rand() * 5;
      h = 2.5 + rand() * 5;
      geo = new THREE.BoxGeometry(w, h, w);
      r = w * 0.72;
    } else if (kind < 0.75) {
      const b = 3 + rand() * 4;
      h = 4 + rand() * 6;
      geo = new THREE.ConeGeometry(b, h, 4);
      r = b * 0.85;
    } else {
      const b = 1.2 + rand() * 1.2;
      h = 7 + rand() * 9;
      geo = new THREE.CylinderGeometry(b * 0.7, b, h, 6);
      r = b;
    }
    if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 10)) continue;
    geo.translate(0, h / 2, 0);
    const mesh = wire(geo, colors[Math.floor(rand() * colors.length)]);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = rand() * TAU;
    scene.add(mesh);
    obstacles.push({ x, z, r, h, mesh });
  }

  // Distant skyline that follows the player so it always looks infinitely far.
  const skyline = new THREE.Group();
  skyline.add(mountainRing(450, 80, 18, 55, 0x2a6cff, rand));
  skyline.add(mountainRing(480, 50, 35, 90, 0x173b8a, rand));

  const planet = wire(new THREE.IcosahedronGeometry(38, 1), 0xff7a3d, { fog: false });
  planet.position.set(260, 125, -340);
  planet.rotation.set(0.4, 0.2, 0.3);
  const ringPts = new THREE.EllipseCurve(0, 0, 70, 70).getPoints(64).map((p) => new THREE.Vector3(p.x, 0, p.y));
  const ring = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: 0xffb06a, fog: false })
  );
  ring.rotation.set(0.35, 0, 0.25);
  planet.add(ring);
  skyline.add(planet);

  const starPos = [];
  for (let i = 0; i < 500; i++) {
    const a = rand() * TAU;
    const y = 0.08 + rand() * 0.92;
    const s = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(a) * s * 490, y * 490, Math.sin(a) * s * 490);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  skyline.add(
    new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xbfd8ff, size: 2, sizeAttenuation: false, fog: false }))
  );
  scene.add(skyline);

  return { obstacles, skyline };
}

// Grid built from short segments: very long lines that pass behind the camera
// get clipped badly on some renderers, so each line is split into cell-sized pieces.
function groundGrid(half, cell, color) {
  const pos = [];
  const n = Math.floor(half / cell);
  for (let i = -n; i <= n; i++) {
    const a = i * cell;
    for (let j = -n; j < n; j++) {
      const b0 = j * cell;
      const b1 = b0 + cell;
      pos.push(a, 0, b0, a, 0, b1); // line along Z
      pos.push(b0, 0, a, b1, 0, a); // line along X
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color }));
}

function mountainRing(radius, count, minH, maxH, color, rand) {
  const pts = [];
  const at = (a, r, y) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * TAU;
    const a1 = ((i + 0.3 + rand() * 0.4) / count) * TAU;
    const a2 = ((i + 1) / count) * TAU;
    const h = (minH + rand() * (maxH - minH)) * (rand() < 0.15 ? 1.6 : 1);
    const peak = at(a1, radius, h);
    pts.push(at(a0, radius, 0), peak, peak, at(a2, radius, 0));
    // A facet line falling toward the viewer gives the ridge some depth.
    pts.push(peak, at(a1 + 0.004, radius * 0.96, h * 0.25));
  }
  return segments(pts, color, { fog: false });
}
