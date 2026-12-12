// Pure helpers for RainMap.jsx (MapLibre itself needs WebGL, so the logic lives here to stay testable).

/** Circle radius in px for a raindrop, by rain in mm. Unknown rain gets a small default. */
export function dropRadius(rainMm) {
  if (rainMm == null || Number.isNaN(Number(rainMm))) return 8;
  const r = 6 + Math.sqrt(Math.max(0, Number(rainMm))) * 2.2;
  return Math.round(Math.min(30, Math.max(6, r)) * 10) / 10;
}

const hasCoords = (r) => r && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lon)) && r.lat !== null && r.lon !== null;

/** GET /api/reports → GeoJSON for the "other farmers" layer. */
export function reportsToGeoJSON(reports) {
  const list = Array.isArray(reports) ? reports : [];
  return {
    type: 'FeatureCollection',
    features: list.filter(hasCoords).map((r) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Number(r.lon), Number(r.lat)] },
      properties: {
        id: r.id ?? '',
        village: r.village ?? '',
        rainMm: r.rainMm ?? null,
        r: dropRadius(r.rainMm),
        simulated: r.simulated ? 1 : 0,
        // Very low trust = what the Crowd agent would reject (e.g. "200 mm in 5 minutes").
        suspect: r.trust != null && r.trust < 0.3 && !r.confirmed ? 1 : 0,
        // A neighbour said "haan, here too" by a missed call or SMS: drawn green.
        confirmed: r.confirmed ? 1 : 0,
      },
    })),
  };
}

/** Where the current report's drop lands: its own coordinates, else the farmer's village. */
export function markerLngLat(report, farmer) {
  if (hasCoords(report)) return [Number(report.lon), Number(report.lat)];
  return [farmer.lon, farmer.lat];
}

const NAME_KEYS = ['name', 'NAME', 'Name', 'village', 'VILLAGE', 'Village', 'VILL_NAME', 'vill_name', 'NAME_1', 'name_en'];
const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-zऀ-૿]/g, '');

export function villageName(feature) {
  const p = feature?.properties ?? {};
  for (const k of NAME_KEYS) if (p[k]) return String(p[k]);
  return '';
}

/** The village outline to glow, matched by name. null when unknown or the file is missing. */
export function findVillageFeature(fc, name) {
  if (!fc?.features || !name) return null;
  const want = normName(name);
  if (!want) return null;
  return fc.features.find((f) => normName(villageName(f)) === want) ?? null;
}
