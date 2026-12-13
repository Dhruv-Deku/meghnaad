// The scenario the console runs: a replayed day (every agent uses that day's real data) or live today.
// Comes from GET /api/config `scenarios`; every report, map and Sabha call passes its date (docs/CONTRACT.md v2).
import { createContext, useContext } from 'react';

export const GOLDEN_PATH_ID = 'monsoon-2015';

/** Used until /api/config answers, and if it offers no scenarios. Golden path A. */
export const FALLBACK_SCENARIO = {
  id: GOLDEN_PATH_ID,
  label: 'Monsoon replay: Amreli, 25 June 2015',
  date: '2015-06-25',
  crop: 'groundnut',
  question: 'sow',
  mode: 'replay',
};

/** The saved scenario if the server still offers it, else golden path A, else the first one offered. */
export function pickScenario(scenarios, savedId) {
  const list = Array.isArray(scenarios) && scenarios.length ? scenarios : [FALLBACK_SCENARIO];
  return list.find((s) => s.id === savedId) ?? list.find((s) => s.mode === 'live') ?? list.find((s) => s.id === GOLDEN_PATH_ID) ?? list[0];
}

/** "Replay 25 Jun 2015" or "Live today" — short enough for the top bar. */
export function shortLabel(s) {
  if (!s) return '';
  if (s.mode === 'live') return `Live today, ${s.crop}`;
  const d = new Date(`${s.date}T00:00:00Z`);
  const month = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  return `Replay ${d.getUTCDate()} ${month} ${d.getUTCFullYear()}`;
}

/** The picker's words: "Live today, 13 Dec" (the server's label carries an ISO date), replays as the server names them. */
export function optionLabel(s) {
  if (s?.mode !== 'live' || !s.date) return s?.label ?? '';
  const d = new Date(`${s.date}T00:00:00Z`);
  return `Live today, ${d.getUTCDate()} ${d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}`;
}

export const ScenarioContext = createContext({ scenario: FALLBACK_SCENARIO, scenarios: [FALLBACK_SCENARIO], setScenarioId: () => {} });
export const useScenario = () => useContext(ScenarioContext);
