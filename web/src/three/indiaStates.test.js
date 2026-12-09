import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { project, heightFor, colourFor, ranked, bounds, svgPath, displayName, CENTRE } from './indiaStates.js';

const data = JSON.parse(readFileSync(new URL('../../public/india-states.json', import.meta.url), 'utf8'));

describe('India states map', () => {
  it('ships all 36 states and union territories, each with a boundary', () => {
    expect(data.states).toHaveLength(36);
    for (const s of data.states) expect(s.geometry.coordinates.length).toBeGreaterThan(0);
  });

  it('puts Gujarat second and the four island and coastal UTs without IMD districts at no data', () => {
    const r = ranked(data.states);
    expect(r[1].name).toBe('Gujarat');
    expect(r[1].severePct30y).toBe(28);
    expect(data.states.filter((s) => s.severePct30y == null)).toHaveLength(4);
  });

  it('projects the map centre to the origin, east right and north up', () => {
    expect(project([CENTRE.lon, CENTRE.lat])).toEqual([0, 0]);
    const [x, y] = project([CENTRE.lon + 1, CENTRE.lat + 1]);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeCloseTo(0.1);
  });

  it('raises a state with its share, and keeps a thin slab for none', () => {
    expect(heightFor(null)).toBeLessThan(heightFor(0));
    expect(heightFor(39)).toBeGreaterThan(heightFor(9));
    expect(heightFor(80)).toBe(heightFor(40));
  });

  it('colours from cool grey to deep haldi', () => {
    expect(colourFor(0)).toBe('#d3d8df');
    expect(colourFor(40)).toBe('#8a5a00');
    expect(colourFor(null)).toBe('#e6e9ed');
  });

  it('frames India and draws every state as a closed SVG path', () => {
    const b = bounds(data.states);
    expect(b.x1 - b.x0).toBeGreaterThan(2.5);
    expect(b.y1 - b.y0).toBeGreaterThan(2.8);
    expect(svgPath(data.states[0])).toMatch(/^M[-\d.,L]+Z/);
    expect(displayName('Jammu & Kashmir')).toBe('Jammu and Kashmir');
  });
});
