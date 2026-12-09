import { VRButton } from 'three/examples/jsm/webxr/VRButton.js';

export function setupXR(renderer) {
  renderer.xr.setReferenceSpaceType('local-floor');
  document.body.appendChild(VRButton.createButton(renderer));
}
