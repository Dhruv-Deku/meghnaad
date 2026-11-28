import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { latLonToVec, faceRotation } from './geo3d.js';

const close = (a, b) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));

describe('globe maths', () => {
  it('matches the SphereGeometry texture layout', () => {
    close(latLonToVec(0, 0), [1, 0, 0]);
    close(latLonToVec(0, 90), [0, 0, -1]);
    close(latLonToVec(90, 0), [0, 1, 0]);
    // the geometry's own vertex for u=0.75 (90°E), equator
    const g = new THREE.SphereGeometry(1, 4, 2);
    const uv = g.attributes.uv;
    const pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(uv.getX(i) - 0.75) < 1e-6 && Math.abs(uv.getY(i) - 0.5) < 1e-6) {
        close([pos.getX(i), pos.getY(i), pos.getZ(i)], latLonToVec(0, 90));
      }
    }
  });

  it('turns Chital to face the camera on +Z', () => {
    const lat = 21.7402;
    const lon = 71.2268;
    const { x, y } = faceRotation(lat, lon);
    const v = new THREE.Vector3(...latLonToVec(lat, lon));
    v.applyAxisAngle(new THREE.Vector3(0, 1, 0), y).applyAxisAngle(new THREE.Vector3(1, 0, 0), x);
    close(v.toArray(), [0, 0, 1]);
  });
});
