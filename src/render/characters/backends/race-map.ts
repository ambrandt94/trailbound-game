/**
 * v1 catalog ids that Character Forge v2 does not ship, plus the Wood Elf
 * rename for plain `elf`. One table: the v2 backend passes it to `CF` as
 * `policy.missingRaces`, and generate/options map through `canonicalRaceId`.
 */
import { canonicalRaceId } from '../../../core/people/races';

export { LEGACY_RACE_MAP as V1_TO_V2_RACE } from '../../../core/people/races';

export const v2RaceId = canonicalRaceId;

export function notePlaceholderRaces(races: Iterable<string>): void {
  const seen = new Set<string>();
  for (const race of races) {
    const next = canonicalRaceId(race);
    if (next === race || seen.has(race)) continue;
    seen.add(race);
    console.info(`Retired or unknown race "${race}"; using ${next}.`);
  }
}
