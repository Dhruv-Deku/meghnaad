// Globe maths for three.js's SphereGeometry UV layout: longitude 0 sits on +X, 90°E on -Z, the north pole on +Y.
const RAD = Math.PI / 180;

/** A point on a sphere of radius r at latitude/longitude in degrees. */
export function latLonToVec(lat, lon, r = 1) {
  const p = lat * RAD;
  const l = lon * RAD;
  return [r * Math.cos(p) * Math.cos(l), r * Math.sin(p), -r * Math.cos(p) * Math.sin(l)];
}

/**
 * Rotations that bring (lat, lon) to face a camera on +Z: an outer group tilts by `x`, an inner group spins by `y`.
 * (Nested groups apply the inner Y spin first, then the outer X tilt.)
 */
export function faceRotation(lat, lon) {
  return { x: lat * RAD, y: -lon * RAD - Math.PI / 2 };
}
