import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

/**
 * Markers that a demo build must not ship. The private animation URL is not
 * one of them: both flavors inline VITE_CF_PRIVATE_ANIM_URL when it is set.
 */
const MARKERS = [
  'dojo-panel',
  '__tbMusic',
  '__tbPace',
  '__tbDayCycle',
  '__tbEntry',
  '__tbOcclusion',
  '__tbOx',
  '__tbWagon',
  '__tbRegions',
  '__tbRoles',
  '__tbExportMs',
  '__tbCharInitMs',
  'Copy look JSON',
  'Reset look',
  'Feel preset',
  'Opening the dojo',
  'World Gen',
  'Role outfits',
  'wagoneer',
];

const root = fileURLToPath(new URL('../..', import.meta.url));
const dist = join(root, 'dist');
const indexHtml = join(dist, 'index.html');

function filesUnder(dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const info = statSync(path);
    if (info.isDirectory()) filesUnder(path, out);
    else if (/\.(?:js|css|html)$/.test(name) && !name.endsWith('.map')) out.push(path);
  }
}

test('demo dist drops dev tools and ships a noindex header', () => {
  if (!existsSync(indexHtml)) {
    // `npm test` runs before `npm run build` on a clean tree.
    return;
  }
  const headers = readFileSync(join(dist, '_headers'), 'utf8');
  expect(headers).toMatch(/X-Robots-Tag:\s*noindex,\s*nofollow/);
  expect(headers).toMatch(/trailbound demo/);

  const files = [indexHtml];
  filesUnder(join(dist, 'assets'), files);
  const hits: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const marker of MARKERS) {
      if (text.includes(marker)) hits.push(`${marker} in ${file.slice(dist.length + 1)}`);
    }
  }
  expect(hits).toEqual([]);
});
