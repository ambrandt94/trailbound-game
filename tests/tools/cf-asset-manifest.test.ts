import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CF2_PIN, characterForgeV2Paths } from '../../src/render/characters/cf-pin';
import { verifySha256Sums, verifyShaManifest } from '../../tools/cf-asset-manifest.mjs';

const root = `public/${characterForgeV2Paths().base}`;

test('Character Forge 2.7.8 is the vendored runtime and matches its sha256 manifests', () => {
  expect(CF2_PIN).toEqual({ version: '2.7.8', generatorVersion: '1' });
  expect(characterForgeV2Paths().runtime).toBe('vendor/character-forge/2.7.8/cf-runtime.mjs');
  expect(existsSync(`${root}cf-runtime.mjs`)).toBe(true);
  expect(existsSync(`${root}LICENSES.md`)).toBe(true);
  expect(existsSync(`${root}licenses.json`)).toBe(true);
  expect(existsSync(`${root}assets.json`)).toBe(true);
  const assets = verifyShaManifest(root.replace(/\/$/, ''), 'assets.json');
  // bundle.json's own SHA256SUMS entry predates the final sums file (CF 2.7.8
  // packaging); SHA256SUMS is checked line by line instead, over the whole tree.
  const bundle = verifyShaManifest(root.replace(/\/$/, ''), 'bundle.json', ['SHA256SUMS']);
  const sums = verifySha256Sums(root.replace(/\/$/, ''));
  expect(assets, assets.join('\n')).toEqual([]);
  expect(bundle, bundle.join('\n')).toEqual([]);
  expect(sums, sums.join('\n')).toEqual([]);
});
