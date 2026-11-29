// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import districts from './mock/districts.json';
import water from './mock/water-storage.json';

vi.mock('./api.js', () => ({ getDistrictsCached: vi.fn(), getWaterStorage: vi.fn() }));
const { getDistrictsCached, getWaterStorage } = await import('./api.js');
const { default: DistrictCard, onsetDate, satGapWords, waterTrendWords } = await import('./DistrictCard.jsx');

afterEach(cleanup);

describe('district card words', () => {
  it('turns the numbers into plain phrases', () => {
    expect(onsetDate(25)).toBe('14 June');
    expect(satGapWords(27)).toBe('The satellite over-counts by a median 27%');
    expect(satGapWords(-12)).toBe('The satellite under-counts by a median 12%');
    expect(waterTrendWords(2.26)).toBe('Rising 2.3 cm a year');
    expect(waterTrendWords(-6.04)).toBe('Falling 6 cm a year');
  });
});

describe('DistrictCard', () => {
  it('shows all six sections for Amreli, each with its source', async () => {
    getDistrictsCached.mockResolvedValue(districts);
    getWaterStorage.mockResolvedValue(water);
    render(<DistrictCard name="Amreli" />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    for (const h of ['Monsoon', 'False starts', 'Satellite against gauges', 'Temperature', 'Lightning', 'Groundwater']) {
      expect(screen.getByRole('heading', { name: h })).toBeTruthy();
    }
    expect(document.querySelectorAll('.proof-source').length).toBe(6);
    expect(screen.getByText(/over-counts by a median 27%/)).toBeTruthy();
    expect(screen.getByText(/Rising 2.3 cm a year/)).toBeTruthy();
  });

  it('says so when the district has no record', async () => {
    getDistrictsCached.mockResolvedValue(districts);
    getWaterStorage.mockRejectedValue(new Error('none'));
    render(<DistrictCard name="Nowhere" />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByRole('alert').textContent).toMatch(/No district data for Nowhere/);
  });
});
