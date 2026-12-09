// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import sabhaMock from './mock/sabha.json';

vi.mock('./api.js', () => ({ postSabha: vi.fn() }));
vi.mock('./voice.js', () => ({ speak: vi.fn(() => Promise.resolve()), stopSpeaking: vi.fn() }));

const { postSabha } = await import('./api.js');
const { speak } = await import('./voice.js');
const { default: MeghSabha, adviceTone, adviceLabel, refereeTone, humanVerdict, forecastLine, warningFor, reasonText, riskLabel, REVEAL_MS } = await import('./MeghSabha.jsx');

const report = { village: 'Chital', rainMm: 15 };
const clone = (o) => JSON.parse(JSON.stringify(o));

async function mount(data) {
  postSabha.mockResolvedValue(data);
  render(<MeghSabha report={report} crop="groundnut" question="sow" farmerId="ramesh" onToast={() => {}} />);
  await act(async () => { await Promise.resolve(); });
}
const tick = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  postSabha.mockReset();
  speak.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('adviceTone / adviceLabel', () => {
  it.each(['sow', 'irrigate', 'spray', 'harvest_now'])('%s is go (green)', (a) => expect(adviceTone(a)).toBe('go'));
  it.each(['wait', 'skip_irrigation', 'dont_spray', 'protect_frost'])('%s is wait (amber)', (a) => expect(adviceTone(a)).toBe('wait'));
  it('labels', () => {
    expect(adviceLabel({ advice: 'wait', waitDays: 4 })).toBe('WAIT 4 DAYS');
    expect(adviceLabel({ advice: 'wait', waitDays: 1 })).toBe('WAIT 1 DAY');
    expect(adviceLabel({ advice: 'wait', waitDays: null })).toBe('WAIT');
    expect(adviceLabel({ advice: 'sow' })).toBe('SOW');
    expect(adviceLabel({ advice: 'dont_spray' })).toBe("DON'T SPRAY");
    expect(adviceLabel({ advice: 'too_late' })).toBe('TOO LATE TO SOW');
    expect(adviceLabel({ advice: 'no_frost' })).toBe('NO FROST EXPECTED');
    expect(adviceLabel({ advice: 'some_new_code' })).toBe('SOME NEW CODE');
  });

  it('takes the colour from referee.go when the server sends it', () => {
    expect(refereeTone({ advice: 'no_frost', go: true })).toBe('go');
    expect(refereeTone({ advice: 'sow', go: false })).toBe('wait');
    expect(refereeTone({ advice: 'irrigate' })).toBe('go');
  });
});

describe('MeghSabha panel', () => {
  it('asks the Sabha with the contract request', async () => {
    await mount(clone(sabhaMock));
    expect(postSabha).toHaveBeenCalledWith({ farmerId: 'ramesh', crop: 'groundnut', question: 'sow' });
  });

  it('reveals card N at N×700 ms and the Referee last, then speaks speech.text', async () => {
    expect(REVEAL_MS).toBe(700);
    await mount(clone(sabhaMock));
    expect(screen.queryAllByTestId('agent-card')).toHaveLength(0);
    await tick(700);
    expect(screen.getAllByTestId('agent-card')).toHaveLength(1);
    await tick(700);
    expect(screen.getAllByTestId('agent-card')).toHaveLength(2);
    await tick(1400);
    expect(screen.getAllByTestId('agent-card')).toHaveLength(4);
    expect(screen.queryByTestId('referee-card')).toBeNull();
    expect(speak).not.toHaveBeenCalled();
    await tick(700);
    const referee = screen.getByTestId('referee-card');
    expect(referee.textContent).toContain('SOW');
    expect(referee.textContent).toContain('67%');
    expect(referee.className).toContain('tone-go');
    expect(speak).toHaveBeenCalledWith(sabhaMock.speech.text, 'hi-IN');
  });

  it('clicking a number chip shows its source', async () => {
    await mount(clone(sabhaMock));
    await tick(700);
    fireEvent.click(screen.getByRole('button', { name: /126\.9 mm/ }));
    expect(screen.getByRole('tooltip').textContent).toContain('NASA GPM IMERG via NASA POWER');
  });

  it('shows the placeholder note, tolerates empty numbers, and shows a couplet in italics', async () => {
    const data = clone(sabhaMock);
    data.placeholder = true;
    data.referee = { advice: 'sow', waitDays: null, dryRiskPct: null, couplet: 'Tittar pankhi badri…' };
    await mount(data);
    expect(screen.getByText(/sample answers/i)).toBeTruthy();
    await tick(700 * 5);
    const referee = screen.getByTestId('referee-card');
    expect(referee.className).toContain('tone-go');
    expect(referee.textContent).toContain('SOW');
    expect(referee.querySelector('em').textContent).toContain('Tittar');
  });

  it('shows the couplet the server sends as an object, with its poet', async () => {
    const data = clone(sabhaMock);
    data.referee = { advice: 'wait', waitDays: 3, dryRiskPct: 40,
      couplet: { text: 'शुक्रवार की बादरी', roman: 'Shukravar ki badri', meaning: 'Friday clouds stay', poet: 'Bhaddari' } };
    await mount(data);
    await tick(700 * 5);
    const referee = screen.getByTestId('referee-card');
    expect(referee.querySelector('em').textContent).toBe('Shukravar ki badri');
    expect(referee.textContent).toContain('Bhaddari');
  });

  it('out loud: each agent speaks in its own browser voice, the Referee names the split, then the advice', async () => {
    const data = clone(sabhaMock);
    postSabha.mockResolvedValue(data);
    const onFinished = vi.fn();
    render(<MeghSabha report={report} crop="groundnut" question="sow" farmerId="ramesh" onToast={() => {}} debate onFinished={onFinished} />);
    await act(async () => { await Promise.resolve(); });
    await tick(100);
    const calls = speak.mock.calls;
    const agentCalls = calls.slice(0, data.agents.length);
    expect(agentCalls.every(([, lang, opts]) => lang === 'en-IN' && opts.browser === true)).toBe(true);
    expect(new Set(agentCalls.map(([, , o]) => `${o.variant}-${o.pitch}`)).size).toBe(data.agents.length);
    expect(calls.at(-1)[0]).toBe(data.speech.text);
    expect(screen.getAllByTestId('agent-card')).toHaveLength(data.agents.length);
    expect(screen.getByTestId('referee-card')).toBeTruthy();
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it('shows an error instead of a blank panel when the Sabha call fails', async () => {
    postSabha.mockRejectedValue(new Error('/api/sabha answered HTTP 500'));
    render(<MeghSabha report={report} crop="groundnut" question="sow" farmerId="ramesh" onToast={() => {}} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByRole('alert').textContent).toMatch(/HTTP 500/);
  });
});

describe('Sabha wording (CONTRACT v2)', () => {
  it('says agent verdicts in plain words', () => {
    expect(humanVerdict('predicts_wet_season')).toBe('Says a wet season');
    expect(humanVerdict('rejected')).toBe('Rejected');
    expect(humanVerdict('no_amount')).toBe('No amount yet');
    expect(humanVerdict('brand_new_code')).toBe('Brand new code');
  });
  it('names the forecast models and their 7-day totals', () => {
    expect(forecastLine({ ecmwf_ifs025: { weekMm: 18.6, dryDays: 4 }, gfs_seamless: { weekMm: 42.6, dryDays: 3 } })).toBe('ECMWF 18.6 mm, GFS 42.6 mm');
    expect(forecastLine(null)).toBe('');
  });
  it('explains warnings', () => {
    expect(warningFor('report_rejected')).toMatchObject({ tone: 'danger' });
    expect(warningFor('blight_weather').text).toMatch(/jeera/);
  });
});

describe('Referee card extras', () => {
  it('shows both dry-spell risks, the fake-report banner, and the sourced rules on Why', async () => {
    const data = clone(sabhaMock);
    data.referee.warnings = ['report_rejected'];
    await mount(data);
    await tick(700 * (data.agents.length + 1));
    expect(screen.getByTestId('referee-card').textContent).toContain('40%');
    expect(screen.getByRole('alert').textContent).toMatch(/Fake report rejected/);
    fireEvent.click(screen.getByRole('button', { name: /why/i }));
    expect(screen.getByText(data.referee.rules[0].rule)).toBeTruthy();
  });
});

describe('CONTRACT v3.3 labels', () => {
  it('calls replay risk history and live risk a forecast', () => {
    expect(riskLabel({ decisionBasis: null })).toBe('History (30 monsoons)');
    expect(riskLabel({ decisionBasis: 'forecast_that_day' })).toBe('History (30 monsoons)');
    expect(riskLabel({ decisionBasis: 'ensemble' })).toBe('Dry-spell risk, next 15 days');
    expect(riskLabel({ dryRiskPct: 60 })).toBe('Dry-spell risk');
  });
  it('explains the new reasons', () => {
    expect(reasonText({ reason: 'soil_ready_no_forecast' })).toMatch(/No forecast exists/);
    expect(reasonText({ reason: 'before_usual_onset', usualOnset: '2025-06-14' })).toMatch(/usual monsoon start here \(14 June\)/);
    expect(reasonText({ reason: 'dry_spell_risk' })).toBe('');
  });
});
