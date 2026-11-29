/** Body regions for the wardrobe. Slot order comes from Character Forge. */

export interface WardrobeGarmentRef {
  id: string;
  label: string;
}

export interface WardrobeSlotInput {
  id: string;
  label: string;
  group: string;
  groupLabel: string;
  order: number;
  paired: boolean;
  pairWith: string | null;
  garments: readonly WardrobeGarmentRef[];
}

export interface WardrobeGroupInput {
  id: string;
  label: string;
  order: number;
}

export interface WardrobeGroupView {
  id: string;
  label: string;
  order: number;
  slots: WardrobeSlotInput[];
}

/**
 * Slots that have at least one garment for this race, gathered under their
 * body region and ordered the way the runtime publishes them.
 */
export function groupWardrobeSlots(
  groups: readonly WardrobeGroupInput[],
  slots: readonly WardrobeSlotInput[],
): WardrobeGroupView[] {
  const known = new Map(groups.map((group) => [group.id, group]));
  const buckets = new Map<string, WardrobeSlotInput[]>();
  for (const slot of slots) {
    if (slot.garments.length === 0 || !known.has(slot.group)) continue;
    const list = buckets.get(slot.group) ?? [];
    list.push(slot);
    buckets.set(slot.group, list);
  }
  return groups
    .filter((group) => (buckets.get(group.id)?.length ?? 0) > 0)
    .slice()
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
    .map((group) => ({
      id: group.id,
      label: group.label,
      order: group.order,
      slots: (buckets.get(group.id) ?? [])
        .slice()
        .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id)),
    }));
}
