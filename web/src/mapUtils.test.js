import { describe, it, expect } from 'vitest';
import { dropRadius, reportsToGeoJSON, markerLngLat, findVillageFeature, villageName } from './mapUtils.js';

const FARMER = { lat: 21.7402, lon: 71.2268, village: 'Chital' };

describe('dropRadius', () => {
  it('grows with rain and is clamped', () => {
    expect(dropRadius(0)).toBe(6);
    expect(dropRadius(25)).toBeGreaterThan(dropRadius(5));
    expect(dropRadius(200)).toBe(30);
    expect(dropRadius(null)).toBe(8);
    expect(dropRadius(-3)).toBe(6);
  });
});

describe('reportsToGeoJSON', () => {
  it('builds points and skips reports without coordinates', () => {
    const fc = reportsToGeoJSON([
      { id: 'r1', lat: 21.74, lon: 71.23, village: 'Chital', rainMm: 22, trust: 0.9, simulated: true },
      { id: 'r2', lat: null, lon: 71.2, rainMm: 5 },
      { id: 'r3', lat: 21.6, lon: 71.2, rainMm: 200, trust: 0.05, simulated: false },
    ]);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features).toHaveLength(2);
    expect(fc.features[0].geometry.coordinates).toEqual([71.23, 21.74]);
    expect(fc.features[0].properties).toMatchObject({ id: 'r1', r: dropRadius(22), simulated: 1, suspect: 0 });
    expect(fc.features[1].properties.suspect).toBe(1);
  });
  it('tolerates a non-array', () => {
    expect(reportsToGeoJSON(null).features).toEqual([]);
  });
});

describe('markerLngLat', () => {
  it('uses the report coordinates, else the farmer village', () => {
    expect(markerLngLat({ lat: 21.6, lon: 71.2 }, FARMER)).toEqual([71.2, 21.6]);
    expect(markerLngLat({ lat: null, lon: null }, FARMER)).toEqual([71.2268, 21.7402]);
    expect(markerLngLat(null, FARMER)).toEqual([71.2268, 21.7402]);
  });
});

describe('findVillageFeature', () => {
  const fc = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { NAME: 'CHITAL' }, geometry: null },
      { type: 'Feature', properties: { village: 'Nani Kunkavav' }, geometry: null },
      { type: 'Feature', properties: { name: 'Moti Kunkavav' }, geometry: null },
    ],
  };
  it('matches case- and punctuation-insensitively across common name keys', () => {
    expect(findVillageFeature(fc, 'Chital')).toBe(fc.features[0]);
    expect(findVillageFeature(fc, 'nani-kunkavav')).toBe(fc.features[1]);
    expect(villageName(fc.features[2])).toBe('Moti Kunkavav');
  });
  it('returns null for unknown villages, null input or a missing file', () => {
    expect(findVillageFeature(fc, 'Atlantis')).toBe(null);
    expect(findVillageFeature(fc, null)).toBe(null);
    expect(findVillageFeature(null, 'Chital')).toBe(null);
  });
});

describe('confirmed reports', () => {
  it('a report a neighbour confirmed is drawn confirmed, never as suspect', () => {
    const fc = reportsToGeoJSON([{ id: 'a', lat: 21.7, lon: 71.2, rainMm: 30, trust: 0.05, confirmed: true }, { id: 'b', lat: 21.7, lon: 71.3, rainMm: 30, trust: 0.9 }]);
    expect(fc.features[0].properties).toMatchObject({ confirmed: 1, suspect: 0 });
    expect(fc.features[1].properties.confirmed).toBe(0);
  });
});
