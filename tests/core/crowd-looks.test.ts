import { describe, expect, it } from 'vitest';
import {
  CROWD_CAP_BY_TIER,
  crowdCapFor,
  crowdLookFor,
  crowdLooks,
} from '../../src/core/people/crowd-looks';
import { FORGE_RACES } from '../../src/core/people/races';

const block = {
  seed: 3689121389,
  mix: [
    { role: 'farmer', w: 0.108 },
    { role: 'merchant', w: 0.257 },
    { role: 'guard', w: 0.132 },
    { role: 'noble', w: 0.131 },
    { role: 'laborer', w: 0.372 },
  ],
  culture: null,
  tier: 'town',
};

describe('crowd looks', () => {
  it('gives the same person the same look every time', () => {
    expect(crowdLookFor(block, 17)).toEqual(crowdLookFor(block, 17));
    expect(crowdLooks(block, 40)).toEqual(crowdLooks({ ...block }, 40));
  });

  it('only uses Character Forge races and both body types', () => {
    const looks = crowdLooks(block, 300);
    for (const look of looks) expect(FORGE_RACES).toContain(look.race);
    const fem = looks.filter((l) => l.bodyType === 'fem').length;
    expect(fem).toBeGreaterThan(90);
    expect(fem).toBeLessThan(210);
    expect(new Set(looks.map((l) => l.seed)).size).toBe(300);
  });

  it('leans to the settlement culture', () => {
    const orcs = crowdLooks({ ...block, culture: 'orc' }, 300);
    const share = orcs.filter((l) => l.race === 'orc' || l.race === 'goblin').length / 300;
    expect(share).toBeGreaterThan(0.6);
    const humans = crowdLooks(block, 300).filter((l) => l.race === 'human').length / 300;
    expect(humans).toBeGreaterThan(0.25);
  });

  it('follows the role mix and the tier', () => {
    const looks = crowdLooks(block, 400);
    expect(looks.every((l) => l.tier === 'town')).toBe(true);
    expect(looks.some((l) => l.crowdRole === 'guard')).toBe(true);
    expect(looks.some((l) => l.crowdRole === 'smith')).toBe(false);
    const rich = looks.filter((l) => l.crowdRole === 'noble');
    const poor = looks.filter((l) => l.crowdRole === 'laborer');
    const avg = (xs: typeof looks) => xs.reduce((s, l) => s + l.richness, 0) / xs.length;
    expect(avg(rich)).toBeGreaterThan(avg(poor));
  });

  it('caps active bodies per tier', () => {
    expect(crowdCapFor('city')).toBe(CROWD_CAP_BY_TIER.city);
    expect(crowdCapFor('hamlet')).toBeLessThan(crowdCapFor('village'));
    expect(crowdCapFor('nonsense')).toBe(CROWD_CAP_BY_TIER.village);
  });
});
