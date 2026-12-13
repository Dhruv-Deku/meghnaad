// District layers for the India map: each colours the 735 districts in /india-districts.json by one number
// from GET /api/districts (CONTRACT v2.5-v3.0). Colour keeps its meaning: rain blue, risk and dry spells amber,
// lightning and heat red, satellite violet. Stops come from the data (5th to 95th percentile), so one extreme
// district doesn't wash out the rest.

const RAMPS = {
  rain: ['#dbe8f8', '#5a9ae6', '#1b66c2', '#0d3b78'],
  wait: ['#fbecc4', '#f0c24b', '#c98a00', '#7a5000'],
  danger: ['#f9d9d6', '#e8877e', '#c8372d', '#7e1a13'],
  sat: ['#dff2f3', '#7cc6cc', '#1f8f99', '#0b5a62'],
  // diverging: below the centre on the left, above it on the right
  monsoon: ['#7a5000', '#e0b75a', '#eef0ee', '#7fb0ec', '#0d3b78'],
  water: ['#7e1a13', '#e8877e', '#eef0ee', '#8fbbee', '#0d3b78'],
};

export const DISTRICT_LAYERS = [
  { id: 'severe', label: 'Severe false starts', unit: '% of monsoons', ramp: 'wait',
    get: (d) => d.severePct30y, source: 'IMD gridded rainfall, last 30 monsoons' },
  { id: 'monsoon', label: 'Monsoon vs normal', unit: '% of normal', ramp: 'monsoon', centre: 100, byYear: true,
    get: (d, year) => (d.jjasByYear?.[year] != null && d.jjasNormalMm ? Math.round((d.jjasByYear[year] / d.jjasNormalMm) * 100) : null),
    source: 'IMD gridded rainfall, June to September' },
  { id: 'lightning', label: 'Lightning', unit: 'flashes/km²/yr', ramp: 'danger',
    get: (d) => d.lightning?.flashesPerKm2Year, source: 'NASA TRMM LIS climatology, 1998-2013' },
  { id: 'water', label: 'Water storage trend', unit: 'cm/yr', ramp: 'water', centre: 0,
    get: (d) => d.waterStorage?.trendCmPerYear, source: 'NASA/JPL GRACE and GRACE-FO, 2002-2026' },
  { id: 'warming', label: 'Warming since 1951', unit: '°C/decade', ramp: 'danger',
    get: (d) => d.temperature?.warmingCPerDecade, source: 'IMD gridded temperature' },
  { id: 'satgap', label: 'Satellite vs gauges gap', unit: '% median', ramp: 'sat',
    get: (d) => d.satelliteVsGauges?.medianAbsDiffPct, source: 'NASA GPM IMERG vs IMD gauges, 2001-2025' },
  { id: 'heat', label: 'Days at 40 °C or more', unit: 'days/yr', ramp: 'danger',
    get: (d) => d.temperature?.heatDaysPerYear, source: 'IMD gridded temperature' },
  { id: 'heavy', label: 'Heavy-rain days', unit: 'per decade', ramp: 'rain',
    get: (d) => d.rainDays?.heavyDaysPerDecade, source: 'IMD gridded rainfall, 64.5 mm or more' },
  { id: 'dryspell', label: 'Longest monsoon dry spell', unit: 'days, median', ramp: 'wait',
    get: (d) => d.rainDays?.medianLongestMonsoonDrySpellDays, source: 'IMD gridded rainfall' },
];

export const DEFAULT_LAYER = 'severe';
export const layerById = (id) => DISTRICT_LAYERS.find((l) => l.id === id) ?? null;

/** "Amreli", "AMRELI ", "Amreli." all match. */
export const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** The most recent year in jjasByYear at or before `year`, across all districts. */
export function yearWithData(districts, year) {
  let best = null;
  for (const d of districts ?? []) {
    for (const y of Object.keys(d.jjasByYear ?? {})) {
      const n = Number(y);
      if (n <= year && (best == null || n > best)) best = n;
    }
  }
  return best;
}

/**
 * Joins the boundary file to the API records by district name and puts the layer's number in `v`.
 * → { fc, values, yearUsed, matched }
 */
export function joinDistricts(fc, districts, layer, year) {
  const byName = new Map((districts ?? []).map((d) => [normName(d.district), d]));
  const yearUsed = layer?.byYear ? yearWithData(districts, year) : null;
  const values = [];
  let matched = 0;
  const features = (fc?.features ?? []).map((f) => {
    const name = f.properties?.district;
    const rec = byName.get(normName(name));
    if (rec) matched += 1;
    const raw = rec && layer ? layer.get(rec, yearUsed) : null;
    const v = raw == null || Number.isNaN(Number(raw)) ? null : Number(raw);
    if (v != null) values.push(v);
    const properties = { district: name };
    if (v != null) properties.v = v;
    return { type: 'Feature', geometry: f.geometry, properties };
  });
  return { fc: { type: 'FeatureCollection', features }, values, yearUsed, matched };
}

/** Colour stops [[value, colour], ...] from the data: sequential p5-p95, or diverging around layer.centre. */
export function scaleFor(layer, values) {
  if (!layer || !values.length) return [];
  const colors = RAMPS[layer.ramp];
  const sorted = [...values].sort((a, b) => a - b);
  const lo = quantile(sorted, 0.05);
  const hi = quantile(sorted, 0.95);
  if (layer.centre != null) {
    const c = layer.centre;
    const e = Math.max(Math.abs(lo - c), Math.abs(hi - c)) || 1;
    return colors.map((col, i) => [c - e + (2 * e * i) / (colors.length - 1), col]);
  }
  const span = hi - lo || 1;
  return colors.map((col, i) => [lo + (span * i) / (colors.length - 1), col]);
}

/** MapLibre fill-color for the stops; districts without a number stay clear. */
export function fillColorExpr(stops) {
  if (!stops.length) return 'rgba(0,0,0,0)';
  return ['case', ['has', 'v'], ['interpolate', ['linear'], ['get', 'v'], ...stops.flat()], 'rgba(0,0,0,0)'];
}

/** "34% of monsoons", "3.7 flashes/km²/yr", "+2.3 cm/yr". */
export function formatValue(layer, v, { short = false } = {}) {
  if (v == null || !layer) return 'No data';
  const n = Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
  const sign = layer.centre === 0 && v > 0 ? '+' : '';
  // short: the number alone (a percent keeps its %), for the low end of a legend whose high end names the unit
  if (short) return `${sign}${n}${layer.unit.startsWith('%') ? '%' : ''}`;
  return `${sign}${n}${layer.unit.startsWith('%') ? '' : ' '}${layer.unit}`;
}
