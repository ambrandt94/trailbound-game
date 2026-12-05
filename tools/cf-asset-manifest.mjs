/**
 * Check a vendored Character Forge tree against a sha256 manifest.
 * `assets.json` lists the lazy asset files. `bundle.json` lists the runtime files.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @param {string} versionRoot
 * @param {string} manifestName
 * @param {string[]} [skip] entries not checked here (see verifySha256Sums)
 * @returns {string[]}
 */
export function verifyShaManifest(versionRoot, manifestName, skip = []) {
  const manifestPath = join(versionRoot, manifestName);
  if (!existsSync(manifestPath)) return [`${manifestName} is missing`];
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const files = manifest?.files;
  if (!files || typeof files !== 'object') return [`${manifestName} has no files table`];
  /** @type {string[]} */
  const problems = [];
  for (const [rel, meta] of Object.entries(files)) {
    if (skip.includes(rel)) continue;
    const expected = meta && typeof meta === 'object' ? meta : {};
    const file = join(versionRoot, rel);
    if (!existsSync(file)) {
      problems.push(`${rel} is missing`);
      continue;
    }
    const data = readFileSync(file);
    const sha = createHash('sha256').update(data).digest('hex');
    if (sha !== expected.sha256) problems.push(`${rel} sha256 ${sha} != ${expected.sha256}`);
    if (data.length !== expected.bytes) {
      problems.push(`${rel} is ${data.length} bytes, manifest says ${expected.bytes}`);
    }
  }
  return problems;
}

/**
 * Check every line of a vendored tree's `SHA256SUMS`. Character Forge 2.7.8's
 * `bundle.json` carries a pre-final hash for `SHA256SUMS` itself (the sums file
 * also lists `bundle.json`, so the two cannot both name each other's final
 * hash), so the sums file is the authority for itself and the whole tree.
 * @param {string} versionRoot
 * @returns {string[]}
 */
export function verifySha256Sums(versionRoot) {
  const sumsPath = join(versionRoot, 'SHA256SUMS');
  if (!existsSync(sumsPath)) return ['SHA256SUMS is missing'];
  /** @type {string[]} */
  const problems = [];
  for (const line of readFileSync(sumsPath, 'utf8').split('\n')) {
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line.trim());
    if (!match) continue;
    const [, expected, rel] = match;
    const file = join(versionRoot, rel.replace(/^\.\//, ''));
    if (!existsSync(file)) {
      problems.push(`${rel} is missing`);
      continue;
    }
    const sha = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (sha !== expected) problems.push(`${rel} sha256 ${sha} != ${expected}`);
  }
  return problems;
}
