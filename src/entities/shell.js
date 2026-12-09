import * as THREE from 'three';
import { edgesOf } from '../utils/wire.js';

// Elongated tracer, long axis along +Z (orient with lookAt).
const geo = new THREE.OctahedronGeometry(0.18, 0).scale(1, 1, 4);

const styles = {
  player: {
    fill: new THREE.MeshBasicMaterial({ color: 0xcffaff }),
    line: new THREE.LineBasicMaterial({ color: 0x33e6ff }),
  },
  enemy: {
    fill: new THREE.MeshBasicMaterial({ color: 0xffd0a0 }),
    line: new THREE.LineBasicMaterial({ color: 0xff5a2a }),
  },
};

export function createShellMesh(owner) {
  const s = styles[owner];
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, s.fill), new THREE.LineSegments(edgesOf(geo), s.line));
  return g;
}
