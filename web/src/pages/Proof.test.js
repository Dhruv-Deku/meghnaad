import { describe, it, expect } from 'vitest';
import facts from '../mock/facts.json';
import districts from '../mock/districts.json';
import { orderFacts, lightningLine, tidyText } from './Proof.jsx';

describe('Why MEGHNAAD', () => {
  it('leads with the four facts the prompt names, with India alongside the false starts', () => {
    const { lead, india, rest } = orderFacts(facts.local);
    expect(lead.map((f) => f.id)).toEqual(['false_start_amreli', 'june_2015', 'satellite_vs_gauges', 'nearby_gauges']);
    expect(lead[0].value).toBe(34);
    expect(india.value).toBe(9);
    expect(rest.some((f) => f.id === 'false_start_india')).toBe(false);
  });
});

describe('lightning profile', () => {
  it('says when lightning strikes, from the district record', () => {
    expect(lightningLine('Amreli', districts.districts[0].lightning)).toBe('In Amreli 85% of lightning strikes between noon and 9 pm, peaking at 2 pm in September.');
    expect(lightningLine('X', null)).toBe('');
  });
});

describe('tidyText', () => {
  it('writes the server notes the way a reader expects them', () => {
    expect(tidyText('>= 10 consecutive days < 2.5 mm starting within 20 days of sowing')).toBe('≥ 10 consecutive days under 2.5 mm starting within 20 days of sowing');
    expect(tidyText('>= 20 mm over 3 days in 10 Jun - 7 Aug, tested on 2015-2025')).toBe('≥ 20 mm over 3 days in 10 Jun–7 Aug, tested on 2015–2025');
    expect(tidyText('Monsoon (Jun-Sep) rain, June-September')).toBe('Monsoon (Jun–Sep) rain, June–September');
    expect(tidyText('local facts are computed', { capital: true })).toBe('Local facts are computed');
    expect(tidyText('a run of 3 days')).toBe('a run of 3 days');
  });
});
