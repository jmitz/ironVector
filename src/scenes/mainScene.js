import * as THREE from 'three';

export function createMainScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070a);
  scene.fog = new THREE.Fog(0x05070a, 20, 120);

  scene.add(new THREE.HemisphereLight(0xbcd7ff, 0x202020, 1.0));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(5, 10, 2);
  scene.add(sun);

  const grid = new THREE.GridHelper(200, 100, 0x00ff66, 0x004422);
  scene.add(grid);

  // Placeholder object so there's something to look at.
  const marker = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x00ff88, wireframe: true })
  );
  marker.position.set(0, 1.5, -3);
  scene.add(marker);

  function update(dt) {
    marker.rotation.y += dt;
  }

  return { scene, update };
}
