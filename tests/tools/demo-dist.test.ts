import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

/**
 * Markers that a demo build must not ship. The private pack loader is one of
 * them: a demo build constant-folds that path out, so the loader and the
 * `cfpack` container name are absent even if the URL was set at build time.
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
  'Location browser',
  'Preview as a new player',
  'Role outfits',
  'wagoneer',
  'uLitMode',
  'uLitBand',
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

/** Strings that only the private pack loader (or its container name) would leave behind. */
const PACK_MARKERS = ['cfpack', 'cf-pack-loader', 'cfq/1', '[cf-pack]'];

function everyFile(dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const info = statSync(path);
    if (info.isDirectory()) everyFile(path, out);
    else out.push(path);
  }
}

test('demo dist has no private pack loader and no cfpack string', () => {
  if (!existsSync(indexHtml)) return;
  const files: string[] = [];
  everyFile(dist, files);
  const hits: string[] = [];
  for (const file of files) {
    const base = file.slice(dist.length + 1);
    if (/cf-?pack/i.test(base)) hits.push(`pack path ${base}`);
    if (!/\.(?:js|css|html)$/.test(file) || file.endsWith('.map')) continue;
    const text = readFileSync(file, 'utf8');
    for (const marker of PACK_MARKERS) {
      if (text.includes(marker)) hits.push(`${marker} in ${base}`);
    }
  }
  expect(hits).toEqual([]);
});
