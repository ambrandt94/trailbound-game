import { expect, test } from 'vitest';
import * as THREE from 'three';
import {
  createSlotHighlight,
  highlightTargets,
  setHighlightStyle,
} from '../../src/render/characters/slot-highlight';

const worn = {
  torso_inner: 'tunic',
  hand_l: 'traveler/work_gloves',
  hand_r: 'traveler/work_gloves',
  feet: 'tall_boots',
};

const groups = {
  torso: ['torso_inner', 'belt'],
  arms_hands: ['hands', 'hand_l', 'hand_r'],
  legs_feet: ['socks', 'legs', 'feet'],
};

const pairs = { hand_l: 'hand_r', hand_r: 'hand_l' };

test('a hovered slot glows, and an empty slot glows nothing', () => {
  expect(highlightTargets({ target: 'torso_inner', worn, groups, pairs, split: false })).toEqual([
    'torso_inner',
  ]);
  expect(highlightTargets({ target: 'belt', worn, groups, pairs, split: false })).toEqual([]);
  expect(highlightTargets({ target: 'legs_feet', worn, groups, pairs, split: false })).toEqual([
    'feet',
  ]);
});

test('paired sides glow together unless Split L/R is holding a single side', () => {
  expect(highlightTargets({ target: 'hand_l', worn, groups, pairs, split: false })).toEqual([
    'hand_l',
    'hand_r',
  ]);
  expect(highlightTargets({ target: 'hand_l', worn, groups, pairs, split: true })).toEqual([
    'hand_l',
  ]);
  expect(highlightTargets({ target: 'arms_hands', worn, groups, pairs, split: false })).toEqual([
    'hand_l',
    'hand_r',
  ]);
});

test('the rim overlay does not recolor the garment and clears on mouse-out', () => {
  setHighlightStyle({ color: '#f0a05a', intensity: 0.9, speed: 2 });
  const root = new THREE.Group();
  const cloth = new THREE.MeshBasicMaterial({ color: '#3366ff' });
  const tunic = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.1), cloth);
  tunic.name = 'tunic';
  const bone = new THREE.Bone();
  bone.name = 'Chest';
  const body = new THREE.SkinnedMesh(
    new THREE.BoxGeometry(0.4, 0.6, 0.2),
    new THREE.MeshBasicMaterial(),
  );
  body.name = 'body';
  body.add(bone);
  const skeleton = new THREE.Skeleton([bone]);
  body.bind(skeleton);
  root.add(tunic, body);

  const glow = createSlotHighlight(root);
  expect(glow.show([{ slot: 'torso_inner', garmentId: 'tunic', bones: ['Chest'] }])).toBe(true);
  const overlay = root.getObjectByName('tb-slot-glow');
  expect(overlay).toBeTruthy();
  expect(overlay).not.toBe(tunic);
  expect(cloth.color.getHexString()).toBe('3366ff');

  glow.clear();
  expect(root.getObjectByName('tb-slot-glow')).toBeUndefined();
  expect(cloth.color.getHexString()).toBe('3366ff');

  expect(glow.show([{ slot: 'belt', garmentId: 'leather_belt', bones: [] }])).toBe(false);
  expect(root.getObjectByName('tb-slot-glow')).toBeUndefined();

  cloth.dispose();
  tunic.geometry.dispose();
  body.geometry.dispose();
});
