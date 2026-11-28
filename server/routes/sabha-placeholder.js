// Stand-in for the Megh Sabha until the five real agents land (B2). Same response shape as
// the contract so the frontend can be built now. Every number is marked as a placeholder.
const PH = 'placeholder until the real agents ship (B2)';

export function placeholderSabha(f, crop = f.crop, question = 'sow') {
  const n = (label, value, unit) => ({ label, value, unit, source: PH });
  return {
    placeholder: true,
    question, crop,
    agents: [
      { name: 'Satellite', verdict: 'rain_confirmed', line: `NASA's satellite saw about 18 mm over ${f.village} in the last day.`, numbers: [n('Satellite rain', 18, 'mm')] },
      { name: 'Physics', verdict: 'dry_spell_likely', line: 'Soil is ready, but 70% of 133 forecast runs show a 10-day dry spell.', numbers: [n('Dry-spell risk', 70, '%'), n('Soil water', 62, '%')] },
      { name: 'Crowd', verdict: 'trusted', line: '6 neighbours within 10 km reported about 25 mm. Report trusted.', numbers: [n('Neighbour median', 25, 'mm'), n('Trust', 0.9, '')] },
      { name: 'Folk', verdict: 'no_match', line: 'No traditional saying matches today\'s signs.', numbers: [] },
    ],
    referee: { advice: 'wait', waitDays: 4, dryRiskPct: 70, couplet: null },
    speech: {
      text: `${f.name} bhai, mitti mein nami hai, par agle hafte sookha ho sakta hai. Chaar din ruko, main khud call karunga.`,
      lang: f.lang,
    },
  };
}
