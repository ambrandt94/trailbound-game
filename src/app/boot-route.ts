export type BootRoute = 'dojo' | 'town' | 'title';

/**
 * `?mode=dojo` wins, including over `?town=`, so the dojo never enters a town.
 * Demo builds ignore both flags and always open the title.
 */
export function bootRoute(search: string): BootRoute {
  if (!IS_DEV) return 'title';
  const params = new URLSearchParams(search);
  if (params.get('mode') === 'dojo') return 'dojo';
  if (params.get('town')) return 'town';
  return 'title';
}
