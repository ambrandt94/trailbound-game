/**
 * Trailbound role outfits. Dev builds show them. Demo builds alias this
 * module to `role-presets-stub.ts`, which returns nothing.
 */

const ROLE_PRESET_IDS = ['wagoneer', 'handler', 'scout', 'driver', 'cook', 'guard'] as const;

export function rolePresetsForFlavor<T extends { id: string; available?: boolean }>(
  isDev: boolean,
  presets: readonly T[],
): T[] {
  if (!isDev) return [];
  const allowed = new Set<string>(ROLE_PRESET_IDS);
  return presets.filter((preset) => allowed.has(preset.id) && preset.available !== false);
}
