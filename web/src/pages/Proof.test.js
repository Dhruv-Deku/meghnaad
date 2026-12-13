import { describe, it, expect } from 'vitest';
import facts from '../mock/facts.json';
import districts from '../mock/districts.json';
import { orderFacts, lightningLine } from './Proof.jsx';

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
