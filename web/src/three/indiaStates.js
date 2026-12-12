// India's states for the 3D map on the story page: projection, heights and colours, kept free of three.js so
// they can be tested and shared with the flat SVG fallback. Data: /india-states.json (server/scripts/build-states.mjs).

/** Centre of the map and the scale: one scene unit is ten degrees of latitude. */
export const CENTRE = { lon: 82.6, lat: 22.4 };
const SCALE = 0.1;
const COS = Math.cos((CENTRE.lat * Math.PI) / 180);

/** [lon, lat] -> [x, y] in scene units, north up, east right. */
export function project([lon, lat]) {
  return [(lon - CENTRE.lon) * COS * SCALE, (lat - CENTRE.lat) * SCALE];
}

/** The highest share any state reaches sets the tallest block; the ramp tops out there. */
export const MAX_PCT = 40;

/** Block height in scene units: a thin slab for 0% (and for states with no data), rising with the share. */
export function heightFor(pct) {
  if (pct == null) return 0.025;
  return 0.04 + (Math.min(pct, MAX_PCT) / MAX_PCT) * 0.62;
}

// From cool grey (no false starts) through haldi to deep haldi: the site's colour for "wait".
const RAMP = [
  [0, [0xd3, 0xd8, 0xdf]],
  [0.12, [0xf1, 0xdc, 0xa4]],
  [0.45, [0xe6, 0xa9, 0x2a]],
  [1, [0x8a, 0x5a, 0x00]],
];
const NO_DATA = '#e6e9ed';

export function colourFor(pct) {
  if (pct == null) return NO_DATA;
  const t = Math.min(1, Math.max(0, pct / MAX_PCT));
  let i = 0;
  while (i < RAMP.length - 2 && t > RAMP[i + 1][0]) i += 1;
  const [t0, c0] = RAMP[i];
  const [t1, c1] = RAMP[i + 1];
  const k = (t - t0) / (t1 - t0);
  const mix = c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
  return `#${mix.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** States with a number, highest first. */
export function ranked(states) {
  return states.filter((s) => s.severePct30y != null).sort((a, b) => b.severePct30y - a.severePct30y || a.name.localeCompare(b.name));
}

/** Short names for the side list and the tag over a raised state. */
const SHORT = {
  'Dadra and Nagar Haveli and Daman and Diu': 'Dadra, Nagar Haveli, Daman and Diu',
  'Andaman & Nicobar': 'Andaman and Nicobar Islands',
  'Jammu & Kashmir': 'Jammu and Kashmir',
};
export const displayName = (name) => SHORT[name] ?? name;

/** The map's box in scene units, for framing the camera and the SVG viewBox. */
export function bounds(states) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const s of states) {
    for (const poly of s.geometry.coordinates) {
      for (const p of poly[0]) {
        const [x, y] = project(p);
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  return { x0, y0, x1, y1 };
}

/** One SVG path per state (y flipped for the screen), for the flat map shown without WebGL. */
export function svgPath(state) {
  return state.geometry.coordinates
    .map((poly) => poly
      .map((ring) => `M${ring.map((p) => { const [x, y] = project(p); return `${(x * 100).toFixed(1)},${(-y * 100).toFixed(1)}`; }).join('L')}Z`)
      .join(''))
    .join('');
}
