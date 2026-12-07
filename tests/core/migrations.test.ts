import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { defaultPlayerAvatar, isPlayerAvatar } from '../../src/core/people/avatar';
import type { PlayerAvatar } from '../../src/core/people/avatar';
import {
  assertPackedWorld,
  CURRENT_CF_PIN,
  legacyCfPin,
  migrate,
  SAVE_SCHEMA,
} from '../../src/core/save/migrations';
import type { PackedWorld, SaveManifest } from '../../src/core/save/types';
import { createWorld } from '../../src/core/state/world-state';

const avatar = {
  ...defaultPlayerAvatar('Mara'),
  seed: 42,
  recipeHash: 'abcdef0123456789',
  race: 'wood_elf',
  gender: 'f' as const,
};

const core: PackedWorld = {
  clockHours: 8,
  worldSeed: 7741,
  player: { name: 'Mara', mapX: 1, mapY: 2, yaw: 0, avatar },
  gameVersion: '0.0.0',
  cfPin: { version: '1.2.0', generatorVersion: '1' },
};

function manifest(schema: number): SaveManifest {
  return {
    schema,
    gameVersion: '0.0.0',
    worldSeed: 7741,
    clockHours: 8,
    player: { name: 'Mara', mapX: 1, mapY: 2, yaw: 0, avatar },
    cfPin: { version: '1.2.0', generatorVersion: '1' },
    savedAt: '2026-11-05T00:00:00.000Z',
  };
}

test('schema 5 on the current pin passes through', () => {
  expect(SAVE_SCHEMA).toBe(5);
  expect(CURRENT_CF_PIN).toEqual({ version: '2.7.9', generatorVersion: '1' });
  const current = manifest(5);
  current.cfPin = { ...CURRENT_CF_PIN };
  const packed: PackedWorld = { ...core, cfPin: { ...CURRENT_CF_PIN } };
  const result = migrate(current, packed);
  expect(result.manifest).toBe(current);
  expect(result.core).toBe(packed);
});

test('schema 5 saves pinned to 1.x, 2.2.1, 2.6.0, 2.7.0, or 2.7.9 are re-pinned to 2.7.9', () => {
  for (const version of ['1.0.0', '1.2.0', '1.2.1', '2.2.1', '2.6.0', '2.7.0']) {
    expect(legacyCfPin({ version, generatorVersion: '1' })).toBe(true);
    const saved = manifest(5);
    saved.cfPin = { version, generatorVersion: '1' };
    const packed: PackedWorld = { ...core, cfPin: { version, generatorVersion: '1' } };
    const result = migrate(saved, packed);
    expect(result.manifest).not.toBe(saved);
    expect(result.core).not.toBe(packed);
    expect(result.manifest.schema).toBe(5);
    expect(result.manifest.cfPin).toEqual(CURRENT_CF_PIN);
    expect(result.core?.cfPin).toEqual(CURRENT_CF_PIN);
    expect(result.manifest.player).toBe(saved.player);
    expect(result.core?.player.avatar).toBe(packed.player.avatar);
    expect(result.core?.clockHours).toBe(packed.clockHours);
  }
  expect(legacyCfPin({ version: '2.7.9', generatorVersion: '1' })).toBe(false);
  expect(legacyCfPin({ version: '1', generatorVersion: '1' })).toBe(false);
  const other = manifest(5);
  other.cfPin = { version: '9.9.9', generatorVersion: '3' };
  const otherCore: PackedWorld = { ...core, cfPin: other.cfPin };
  const kept = migrate(other, otherCore);
  expect(kept.manifest).toBe(other);
  expect(kept.core).toBe(otherCore);
});

test('item colours on a 2.6.0 recipe survive the re-pin, and a recipe without colours still loads', () => {
  const colored = {
    ...avatar,
    engine: 'cf2' as const,
    recipe: {
      format: 'cf.character',
      v: 2,
      colors: { torso_inner: { preset: 'Madder' }, hand_l: { rgb: '#336699' } },
    },
  };
  const saved = manifest(5);
  saved.cfPin = { version: '2.6.0', generatorVersion: '1' };
  saved.player = { ...saved.player, avatar: colored };
  const packed: PackedWorld = {
    ...core,
    cfPin: saved.cfPin,
    player: saved.player,
  };
  const result = migrate(saved, packed);
  expect(result.manifest.cfPin).toEqual({ version: '2.7.9', generatorVersion: '1' });
  expect(result.core?.player.avatar?.recipe).toEqual(colored.recipe);
  expect(isPlayerAvatar(result.core?.player.avatar)).toBe(true);

  const plain = manifest(5);
  plain.cfPin = { version: '2.6.0', generatorVersion: '1' };
  const plainAvatar = {
    ...avatar,
    engine: 'cf2' as const,
    recipe: { format: 'cf.character', v: 2 },
  };
  plain.player = { ...plain.player, avatar: plainAvatar };
  const plainCore: PackedWorld = { ...core, cfPin: plain.cfPin, player: plain.player };
  const kept = migrate(plain, plainCore);
  expect(kept.core?.player.avatar?.recipe).toEqual(plainAvatar.recipe);
  expect(kept.core?.player.avatar?.recipe).not.toHaveProperty('colors');
});

test('schema 3 gains a player avatar and keeps the hero', () => {
  const legacyCore: PackedWorld = {
    ...core,
    player: { name: 'Mara', mapX: 1, mapY: 2, yaw: 0 },
  };
  const legacy = manifest(3);
  legacy.player = { name: 'Mara', mapX: 1, mapY: 2, yaw: 0 };
  const result = migrate(legacy, legacyCore);
  expect(result.manifest.schema).toBe(5);
  expect(result.manifest.player.mapX).toBe(1);
  expect(result.manifest.player.avatar).toMatchObject({
    name: 'Mara',
    race: 'human',
    gender: 'm',
    generatorVersion: 1,
    engine: 'cf1',
  });
  expect(result.core?.player.avatar?.name).toBe('Mara');
  expect(result.core?.player.mapY).toBe(2);
  expect(result.core?.clockHours).toBe(8);
  expect(result.manifest.player.avatar?.recipe).toBeUndefined();
  expect(result.core?.player.avatar?.recipe).toBeUndefined();
  expect(result.manifest.player.avatar?.legacyRecipe).toBeUndefined();
  expect(result.core?.player.avatar?.legacyRecipe).toBeUndefined();
  expect(result.core?.player.avatar?.recipeHash).toBe('');
  expect(result.manifest.cfPin).toEqual(CURRENT_CF_PIN);
  expect(result.core?.cfPin).toEqual(CURRENT_CF_PIN);
});

test('schemas other than 3, 4, and 5 are rejected', () => {
  expect(() => migrate(manifest(2), core)).toThrow(/schema 2/);
  expect(() => migrate(manifest(6), core)).toThrow(/schema 6/);
});

test('schema 4 avatars become cf1 and keep the v1 recipe verbatim', () => {
  const fixtures = JSON.parse(
    readFileSync('tests/fixtures/cf-1.2.0-recipes.json', 'utf8'),
  ) as Record<string, { hash: string; engine: Record<string, unknown> }>;
  const names = Object.keys(fixtures).sort();
  expect(names.length).toBeGreaterThan(0);

  for (const name of names) {
    const row = fixtures[name];
    if (!row) throw new Error(`missing fixture ${name}`);
    const recipe = JSON.parse(JSON.stringify(row.engine)) as Record<string, unknown>;
    const before = JSON.parse(JSON.stringify(recipe)) as Record<string, unknown>;
    const schema4 = schema4Avatar(name, row.hash, recipe);
    expect(schema4.engine).toBeUndefined();
    expect(schema4.legacyRecipe).toBeUndefined();
    expect(isPlayerAvatar(schema4)).toBe(true);

    const packed = worldFor(schema4);
    expect(() => assertPackedWorld(packed)).not.toThrow();
    const saved = manifest(4);
    saved.player = { ...packed.player };
    const result = migrate(saved, packed);

    expect(result.manifest.schema).toBe(5);
    expect(result.manifest.cfPin).toEqual(CURRENT_CF_PIN);
    expect(result.core?.cfPin).toEqual(CURRENT_CF_PIN);
    const loaded = result.core?.player.avatar;
    const listed = result.manifest.player.avatar;
    expect(loaded?.engine).toBe('cf1');
    expect(listed?.engine).toBe('cf1');
    expect(loaded?.recipe).toBe(recipe);
    expect(loaded?.recipe).toEqual(before);
    expect(loaded?.legacyRecipe).toEqual(before);
    expect(loaded?.legacyRecipe).not.toBe(recipe);
    expect(listed?.legacyRecipe).toEqual(before);
    expect(listed?.legacyRecipe).not.toBe(loaded?.legacyRecipe);
    const legacyBody = (loaded?.legacyRecipe as { S?: { height?: number } } | undefined)?.S;
    const liveBody = (loaded?.recipe as { S?: { height?: number } } | undefined)?.S;
    const listedBody = (listed?.legacyRecipe as { S?: { height?: number } } | undefined)?.S;
    expect(typeof legacyBody?.height).toBe('number');
    if (legacyBody && liveBody && listedBody && typeof legacyBody.height === 'number') {
      const height = legacyBody.height;
      legacyBody.height = height + 1;
      expect(liveBody.height).toBe(height);
      expect(listedBody.height).toBe(height);
      expect((recipe.S as { height?: number }).height).toBe(height);
      legacyBody.height = height;
    }
    expect(loaded?.recipeHash).toBe(row.hash);
    expect(recipe).toEqual(before);

    const world = createWorld({ id: 'waystead', name: 'Waystead', x: 1, y: 1 });
    if (!result.core) throw new Error('expected migrated core');
    world.load(result.core);
    expect(world.avatar.engine).toBe('cf1');
    expect(world.avatar.race).toBe('wood_elf');
    expect(world.avatar.recipe).toEqual(before);
    expect(world.avatar.legacyRecipe).toEqual(before);
    const again = world.toPacked({
      gameVersion: '0.0.0',
      cfPin: { version: '1.2.1', generatorVersion: '1' },
    });
    expect(again.player.avatar?.engine).toBe('cf1');
    expect(again.player.avatar?.legacyRecipe).toEqual(before);
    expect(again.player.avatar?.legacyRecipe).not.toBe(world.avatar.legacyRecipe);
  }
});

test('legacy and unknown avatar races remap, and recipes stay verbatim', () => {
  const recipe = { format: 'cf.character', v: 2, race: 'djinn', seed: 1 };
  const before = JSON.parse(JSON.stringify(recipe)) as typeof recipe;

  for (const [from, to] of [
    ['elf', 'wood_elf'],
    ['djinn', 'human'],
    ['elder', 'human'],
    ['thug', 'human'],
    ['not_a_race', 'human'],
  ] as const) {
    const saved = manifest(5);
    saved.cfPin = { ...CURRENT_CF_PIN };
    saved.player = {
      ...saved.player,
      avatar: {
        ...defaultPlayerAvatar('Mara'),
        race: from,
        profileEntry: { ages: { adult: 1 }, races: { [from]: 1 } },
        recipe,
      },
    };
    const packed: PackedWorld = {
      ...core,
      cfPin: { ...CURRENT_CF_PIN },
      player: { ...saved.player },
    };
    const result = migrate(saved, packed);
    expect(result.manifest.player.avatar?.race).toBe(to);
    expect(result.core?.player.avatar?.race).toBe(to);
    expect(result.manifest.player.avatar?.profileEntry.races).toEqual({ [to]: 1 });
    expect(result.core?.player.avatar?.recipe).toEqual(before);
    expect(result.core?.player.avatar?.recipe).toBe(recipe);
  }

  const current = manifest(5);
  current.cfPin = { ...CURRENT_CF_PIN };
  const packed: PackedWorld = { ...core, cfPin: { ...CURRENT_CF_PIN } };
  const kept = migrate(current, packed);
  expect(kept.manifest).toBe(current);
  expect(kept.core).toBe(packed);
});

function schema4Avatar(
  name: string,
  recipeHash: string,
  recipe: Record<string, unknown>,
): PlayerAvatar {
  const next: PlayerAvatar = {
    ...defaultPlayerAvatar(name),
    seed: 7741,
    recipeHash,
    race: 'elf',
    gender: 'f',
    recipe,
  };
  delete next.engine;
  delete next.legacyRecipe;
  return next;
}

function worldFor(avatar: PlayerAvatar): PackedWorld {
  return {
    ...core,
    player: { name: avatar.name, mapX: 1, mapY: 2, yaw: 0, avatar },
  };
}
