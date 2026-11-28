import { describe, it, expect } from 'vitest';
import villages from './mock/villages.json';
import { villageCardNumbers, placeLine } from './VillageSearch.jsx';

describe('village card', () => {
  const chital = villages.find((v) => v.name === 'Chital');

  it('lists land, soil and lightning, each with a source', () => {
    const n = villageCardNumbers(chital);
    expect(n.land.find((x) => x.label === 'Farmland')).toMatchObject({ value: 94, unit: '%' });
    expect(n.soil.find((x) => x.label === 'Water the root zone holds')).toMatchObject({ value: 39, unit: 'mm' });
    expect(n.lightning[0]).toMatchObject({ value: 5.9 });
    expect([...n.land, ...n.soil, ...n.lightning].every((x) => x.source)).toBe(true);
  });

  it('names the place without repeating itself', () => {
    expect(placeLine(chital)).toBe('Amreli, Gujarat');
  });

  it('tolerates a place with no data', () => {
    expect(villageCardNumbers({ name: 'X' })).toEqual({ land: [], soil: [], lightning: [] });
  });
});
