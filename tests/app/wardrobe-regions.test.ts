import { expect, test } from 'vitest';
import {
  groupWardrobeSlots,
  type WardrobeGroupInput,
  type WardrobeSlotInput,
} from '../../src/app/wardrobe-regions';
import { rolePresetsForFlavor } from '../../src/ui/role-presets';

const groups: WardrobeGroupInput[] = [
  { id: 'legs_feet', label: 'Legs & Feet', order: 3 },
  { id: 'head', label: 'Head', order: 0 },
  { id: 'back_carried', label: 'Back & Carried', order: 4 },
  { id: 'arms_hands', label: 'Arms & Hands', order: 2 },
  { id: 'torso', label: 'Torso', order: 1 },
];

function slot(
  partial: Partial<WardrobeSlotInput> & Pick<WardrobeSlotInput, 'id' | 'group'>,
): WardrobeSlotInput {
  return {
    label: partial.id,
    groupLabel: partial.group,
    order: partial.order ?? 0,
    paired: partial.paired ?? false,
    pairWith: partial.pairWith ?? null,
    garments: partial.garments ?? [{ id: 'piece', label: 'Piece' }],
    ...partial,
  };
}

test('wardrobe slots group by body region, drop empty slots, and follow display order', () => {
  const grouped = groupWardrobeSlots(groups, [
    slot({
      id: 'feet',
      group: 'legs_feet',
      order: 70,
      garments: [{ id: 'shoes', label: 'Shoes' }],
    }),
    slot({ id: 'chest', group: 'torso', order: 40, garments: [] }),
    slot({ id: 'hands', group: 'arms_hands', order: 10, paired: true }),
    slot({ id: 'hood', group: 'head', order: 10 }),
    slot({ id: 'torso_inner', group: 'torso', order: 20 }),
    slot({ id: 'belt', group: 'torso', order: 80 }),
    slot({ id: 'mystery', group: 'nowhere', order: 1 }),
    slot({ id: 'baldric', group: 'back_carried', order: 10 }),
    slot({ id: 'hand_l', group: 'arms_hands', order: 20, paired: true, pairWith: 'hand_r' }),
  ]);

  expect(grouped.map((group) => group.id)).toEqual([
    'head',
    'torso',
    'arms_hands',
    'legs_feet',
    'back_carried',
  ]);
  expect(grouped.map((group) => group.label)).toEqual([
    'Head',
    'Torso',
    'Arms & Hands',
    'Legs & Feet',
    'Back & Carried',
  ]);
  expect(grouped.find((group) => group.id === 'torso')?.slots.map((item) => item.id)).toEqual([
    'torso_inner',
    'belt',
  ]);
  expect(grouped.flatMap((group) => group.slots.map((item) => item.id))).not.toContain('chest');
  expect(grouped.flatMap((group) => group.slots.map((item) => item.id))).not.toContain('mystery');
  expect(grouped.find((group) => group.id === 'arms_hands')?.slots[1]).toMatchObject({
    id: 'hand_l',
    paired: true,
    pairWith: 'hand_r',
  });
});

test('the demo flavor shows no role outfit presets', () => {
  const presets = [
    { id: 'wagoneer', label: 'Wagoneer', available: true },
    { id: 'handler', label: 'Handler', available: true },
    { id: 'scout', label: 'Scout', available: true },
    { id: 'driver', label: 'Driver', available: true },
    { id: 'cook', label: 'Cook', available: true },
    { id: 'guard', label: 'Guard', available: true },
    { id: 'plate', label: 'Plate', available: true },
  ];
  expect(rolePresetsForFlavor(false, presets)).toEqual([]);
  expect(rolePresetsForFlavor(true, presets).map((preset) => preset.id)).toEqual([
    'wagoneer',
    'handler',
    'scout',
    'driver',
    'cook',
    'guard',
  ]);
  expect(rolePresetsForFlavor(true, [{ id: 'scout', available: false }])).toEqual([]);
});
