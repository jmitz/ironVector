import * as THREE from 'three';

// Vector-style rendering: a solid fill (hides lines behind it) plus glowing edges.
const lineMats = new Map();
const fillMats = new Map();
const edgeCache = new WeakMap();

function lineMat(color, fog) {
  const key = `${color}|${fog}`;
  if (!lineMats.has(key)) lineMats.set(key, new THREE.LineBasicMaterial({ color, fog }));
  return lineMats.get(key);
}

function fillMat(color, fog) {
  const key = `${color}|${fog}`;
  if (!fillMats.has(key)) {
    fillMats.set(
      key,
      new THREE.MeshBasicMaterial({
        color,
        fog,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
    );
  }
  return fillMats.get(key);
}

export function edgesOf(geometry, threshold = 15) {
  if (!edgeCache.has(geometry)) edgeCache.set(geometry, new THREE.EdgesGeometry(geometry, threshold));
  return edgeCache.get(geometry);
}

export function wire(geometry, color, { fill = 0x000000, filled = true, fog = true } = {}) {
  const group = new THREE.Group();
  if (filled) group.add(new THREE.Mesh(geometry, fillMat(fill, fog)));
  group.add(new THREE.LineSegments(edgesOf(geometry), lineMat(color, fog)));
  return group;
}

// Build LineSegments from a flat list of point pairs.
export function segments(points, color, { fog = true } = {}) {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.LineSegments(geo, lineMat(color, fog));
}
