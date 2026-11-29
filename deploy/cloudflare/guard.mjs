/**
 * Local deploy checks for Trailbound Pages. Scripts on Alex's PC call this
 * before `wrangler pages deploy`. It never deploys, and it never prints
 * VITE_CF_PRIVATE_ANIM_URL.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Production host of the dev Pages project. Access must answer before deploy. */
export const DEV_PAGES_HOST = 'https://trailbound-dev.pages.dev/';

const BLOCK_KEYS = [
  'GITHUB_ACTIONS',
  'GITLAB_CI',
  'BUILDKITE',
  'CIRCLECI',
  'TRAVIS',
  'CF_PAGES',
  'CURSOR_AGENT',
  'CURSOR_CLOUD_AGENT',
  'CODESPACES',
];

function truthy(value) {
  if (value == null) return false;
  const text = String(value).trim().toLowerCase();
  return text !== '' && text !== '0' && text !== 'false' && text !== 'off';
}

/** Why this process must not deploy, or null on a normal workstation. */
export function deploymentBlockedReason(env) {
  if (truthy(env.CI)) return 'Refusing to deploy from CI or a sandbox.';
  for (const key of BLOCK_KEYS) {
    if (truthy(env[key])) return 'Refusing to deploy from CI or a sandbox.';
  }
  return null;
}

/** Cloudflare Access is in front of the host when an anonymous GET is not 200. */
export function accessAllowsDeploy(status) {
  return status !== 200;
}

export async function pagesAccessStatus(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { redirect: 'manual' });
  return response.status;
}

/** Warning for a demo that would ship without Kevin Iglesias clips. Null when set. */
export function animUrlWarning(value) {
  if (typeof value === 'string' && value.trim()) return null;
  return (
    'VITE_CF_PRIVATE_ANIM_URL is unset. This demo will ship Quaternius clips instead of Kevin Iglesias. ' +
    'Set the variable in the environment or a gitignored .env file if this demo should use the KI pack.'
  );
}

export function parseEnvFile(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/**
 * Process environment wins, including an empty value. Otherwise the last
 * gitignored env file that sets the key wins (Vite's own order).
 */
export function readAnimUrl({ env, files }) {
  if (Object.prototype.hasOwnProperty.call(env, 'VITE_CF_PRIVATE_ANIM_URL')) {
    return env.VITE_CF_PRIVATE_ANIM_URL ?? '';
  }
  let found = '';
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const parsed = parseEnvFile(text);
    if (Object.prototype.hasOwnProperty.call(parsed, 'VITE_CF_PRIVATE_ANIM_URL')) {
      found = parsed.VITE_CF_PRIVATE_ANIM_URL ?? '';
    }
  }
  return found;
}

export function envFilesFor(root, flavor) {
  const names =
    flavor === 'dev'
      ? ['.env', '.env.local', '.env.dev', '.env.dev.local']
      : ['.env', '.env.local', '.env.production', '.env.production.local'];
  return names.map((name) => join(root, name));
}

async function run(flavor) {
  const blocked = deploymentBlockedReason(process.env);
  if (blocked) {
    console.error(blocked);
    process.exit(1);
  }
  if (flavor === 'dev') {
    try {
      const status = await pagesAccessStatus(DEV_PAGES_HOST);
      if (!accessAllowsDeploy(status)) {
        console.error(
          `Refusing to deploy: ${DEV_PAGES_HOST} returned 200 without authentication. Cloudflare Access is not locking trailbound-dev.pages.dev.`,
        );
        process.exit(1);
      }
      console.log(
        `Access check: ${DEV_PAGES_HOST} returned ${status} (not an unauthenticated 200).`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'network error';
      console.warn(
        `Access check could not reach ${DEV_PAGES_HOST} (${message}). Continuing because the response was not an unauthenticated 200. Configure Cloudflare Access before treating this host as private.`,
      );
    }
    return;
  }
  if (flavor === 'demo') {
    const url = readAnimUrl({
      env: process.env,
      files: envFilesFor(process.cwd(), 'demo'),
    });
    const warning = animUrlWarning(url);
    if (warning) console.warn(warning);
    return;
  }
  console.error('Usage: node deploy/cloudflare/guard.mjs --flavor dev|demo');
  process.exit(1);
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('guard.mjs') && process.argv.includes('--flavor')) {
  const flavor = process.argv[process.argv.indexOf('--flavor') + 1];
  await run(flavor);
}
