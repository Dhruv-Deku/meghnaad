// What one false start burns: the groundnut seed one acre needs, valued at the support price,
// beside how often the first-rain habit lost its seed in the backtest (IMD rain, 193 farmer-seasons a year).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cache, SERVER_DIR } from './data.js';

let memo;
export function seedCost() {
  if (memo) return memo;
  const s = JSON.parse(readFileSync(join(SERVER_DIR, 'data', 'seed-cost.json'), 'utf8'));
  const kgPerAcre = Math.round(s.seedRatePodsKgPerHa * s.haPerAcre * 10) / 10;
  const rsPerAcre = Math.round((kgPerAcre * s.mspRsPerQuintal) / 100 / 10) * 10;
  const bt = cache('backtest.json');
  const habit = bt?.farmerFollowsAdvice?.['first_rain (traditional)'] ?? null;
  memo = {
    crop: s.crop, kgPerAcre, rsPerAcre, rsPerKg: s.mspRsPerQuintal / 100,
    notes: [s.seedRateNote, s.mspNote],
    sources: [s.seedRateSource, s.mspSource],
    firstRainHabit: habit ? { definition: bt.definitions?.seedLost ?? null, years: habit, source: bt.source ?? null } : null,
  };
  return memo;
}
