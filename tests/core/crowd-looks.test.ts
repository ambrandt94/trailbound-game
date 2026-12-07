import { describe, expect, it } from 'vitest';
import {
  applyCrowdOverride,
  CF_CROWD_ROLES,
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

  it('seeds Character Forge from a stable NPC id', () => {
    const look = crowdLookFor(block, 17);
    expect(look.npcId).toBe('npc:3689121389/17');
    expect(look.index).toBe(17);
    expect(CF_CROWD_ROLES).toContain(look.role);
  });

  it('shows every race, every age and every gender in a big place', () => {
    const looks = crowdLooks({ ...block, tier: 'capital' }, 600);
    expect(new Set(looks.map((l) => l.race)).size).toBe(FORGE_RACES.length);
    expect(new Set(looks.map((l) => l.age))).toEqual(new Set(['child', 'young', 'adult', 'elder']));
    expect(new Set(looks.map((l) => l.gender))).toEqual(new Set(['m', 'f', 'n']));
    const kids = looks.filter((l) => l.age === 'child');
    expect(kids.every((l) => l.role === 'child')).toBe(true);
    expect(looks.filter((l) => l.role === 'guard').every((l) => l.age !== 'child')).toBe(true);
  });

  it('even an orc town keeps some of every people over enough members', () => {
    const looks = crowdLooks({ ...block, culture: 'orc', tier: 'city' }, 2000);
    expect(new Set(looks.map((l) => l.race)).size).toBe(FORGE_RACES.length);
  });

  it('camps have few children, villages more', () => {
    const share = (tier: string) =>
      crowdLooks({ ...block, tier }, 1000).filter((l) => l.age === 'child').length / 1000;
    expect(share('camp')).toBeLessThan(0.05);
    expect(share('village')).toBeGreaterThan(share('camp'));
  });

  it('dev overrides force a race or age, or sample every race, and re-key the cache', () => {
    const base = crowdLookFor(block, 5);
    expect(applyCrowdOverride(base, null)).toBe(base);
    const imp = applyCrowdOverride(base, { race: 'imp' });
    expect(imp.race).toBe('imp');
    expect(imp.npcId).toBe(base.npcId);
    expect(imp.seed).not.toBe(base.seed);
    expect(applyCrowdOverride(base, { race: 'imp' })).toEqual(imp);
    const kid = applyCrowdOverride(base, { age: 'child' });
    expect(kid.age).toBe('child');
    expect(kid.role).toBe('child');
    const sampled = crowdLooks(block, 34).map((l) => applyCrowdOverride(l, { allRaces: true }));
    expect(sampled.map((l) => l.race)).toEqual([...FORGE_RACES, ...FORGE_RACES]);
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
