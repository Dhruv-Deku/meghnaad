// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import tm from './mock/timemachine.json';

import seriesMock from './mock/series.json';
import ndviMock from './mock/ndvi.json';
import sabhaMock from './mock/sabha.json';

vi.mock('./api.js', () => ({ getTimeMachine: vi.fn(), getSeries: vi.fn(), getNdvi: vi.fn(), postSabha: vi.fn() }));
const { getTimeMachine, getSeries, getNdvi, postSabha } = await import('./api.js');
getSeries.mockResolvedValue(seriesMock);
getNdvi.mockResolvedValue(ndviMock);
postSabha.mockResolvedValue(sabhaMock);
const { default: TimeMachine } = await import('./TimeMachine.jsx');

afterEach(cleanup);

async function mount(props = {}) {
  getTimeMachine.mockResolvedValue(JSON.parse(JSON.stringify(tm)));
  render(<TimeMachine active {...props} />);
  await act(async () => { await Promise.resolve(); });
}

describe('TimeMachine', () => {
  it('opens on the false-start day with the WAIT verdict', async () => {
    await mount();
    const slider = screen.getByRole('slider', { name: /day/i });
    expect(slider.value).toBe(String(tm.days.findIndex((d) => d.date === '2015-06-26')));
    expect(slider.getAttribute('aria-valuetext')).toBe('26 June 2015, 0 mm');
    expect(screen.getByText('With a correct 10-day forecast, MEGHNAAD would have said: WAIT')).toBeTruthy();
  });

  it('moving the slider shows that day and drops the verdict', async () => {
    await mount();
    const sowDay = tm.days.findIndex((d) => d.date === '2015-06-24');
    fireEvent.change(screen.getByRole('slider', { name: /day/i }), { target: { value: String(sowDay) } });
    expect(screen.getByText('With a correct forecast that day: sow')).toBeTruthy();
    expect(screen.queryByText('With a correct 10-day forecast, MEGHNAAD would have said: WAIT')).toBeNull();
  });

  it('draws one rain bar per day and both story markers', async () => {
    await mount();
    expect(document.querySelectorAll('.tm-bar')).toHaveLength(tm.days.length);
    expect(screen.getByText('Sowed here')).toBeTruthy();
    expect(screen.getByText('Seed died')).toBeTruthy();
  });

  it('does not load until opened', async () => {
    getTimeMachine.mockClear();
    render(<TimeMachine active={false} />);
    await act(async () => { await Promise.resolve(); });
    expect(getTimeMachine).not.toHaveBeenCalled();
  });
});

describe('TimeMachine extras (P4)', () => {
  it('adds the satellite rain, the storm, the "wetter than" share and the greenness strip', async () => {
    await mount();
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(document.querySelectorAll('.tm-sat').length).toBeGreaterThan(0);
    expect(document.querySelector('.tm-notes').textContent).toMatch(/unnamed storm passed 24 km from Chital/);
    expect(screen.getByText(/wetter than 89% of the previous 15 years/)).toBeTruthy();
    expect(document.querySelector('.tm-ndvi')).toBeTruthy();
    expect(postSabha).toHaveBeenCalledWith(expect.objectContaining({ date: '2015-07-10' }), { allowMock: false });
  });
});
