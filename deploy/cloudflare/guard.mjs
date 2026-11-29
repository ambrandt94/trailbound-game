/**
 * Local deploy checks for Trailbound Pages. Scripts on Alex's PC call this
 * before `wrangler pages deploy`. It never deploys, and it never prints
 * VITE_CF_PRIVATE_ANIM_URL.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Production host of the dev Pages project. Access must answer before deploy. */
export const DEV_PAGES_HOST = 'https://trailbound-dev.pages.dev/';

/** Same-origin pack on that host. Unauthenticated requests must bounce to Access. */
export const DEV_PACK_URL = 'https://trailbound-dev.pages.dev/a/cfpack_m1.bin';

/**
 * Hosted builders and cloud sandboxes. `CURSOR_AGENT` is not in this list:
 * the agent shell on Alex's PC sets it. That shell deploys only when
 * `TB_DEPLOY_HOST_OK=1`. The flag does not override these keys, `CI`, or a
 * `/workspace` working directory.
 */
const CI_KEYS = [
  'GITHUB_ACTIONS',
  'GITLAB_CI',
  'BUILDKITE',
  'CIRCLECI',
  'TRAVIS',
  'CF_PAGES',
  'CURSOR_CLOUD_AGENT',
  'CODESPACES',
];

const REFUSE = 'Refusing to deploy from CI or a sandbox.';

function truthy(value) {
  if (value == null) return false;
  const text = String(value).trim().toLowerCase();
  return text !== '' && text !== '0' && text !== 'false' && text !== 'off';
}

/** Linux cloud sandboxes check the repo out at `/workspace`. */
export function isCloudWorkspace(cwd) {
  const norm = String(cwd ?? '')
    .replaceAll('\\', '/')
    .replace(/\/+$/, '');
  return norm === '/workspace' || norm.startsWith('/workspace/');
}

/**
 * Why this process must not deploy, or null when deploy is allowed.
 * `TB_DEPLOY_HOST_OK=1` allows an agent shell that sets `CURSOR_AGENT`
 * (Alex's PC). It does not allow CI or a `/workspace` checkout.
 */
export function deploymentBlockedReason(env, cwd = process.cwd()) {
  if (truthy(env.CI)) return REFUSE;
  for (const key of CI_KEYS) {
    if (truthy(env[key])) return REFUSE;
  }
  if (isCloudWorkspace(cwd)) return REFUSE;
  if (truthy(env.CURSOR_AGENT) && env.TB_DEPLOY_HOST_OK !== '1') {
    return (
      'Refusing to deploy from an agent shell. Set TB_DEPLOY_HOST_OK=1 on the PC that deploys. ' +
      'CI and a /workspace checkout still refuse.'
    );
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

/**
 * The demo never ships the private pack. A set variable is a hard stop.
 * The message names the variable and not its value.
 */
export function demoPackRefusal(env, animUrl) {
  if (truthy(env.TB_PRIVATE_PACK)) {
    return 'Refusing to deploy the demo: TB_PRIVATE_PACK is set. The private animation pack stays on the dev site.';
  }
  if (typeof animUrl === 'string' && animUrl.trim()) {
    return 'Refusing to deploy the demo: VITE_CF_PRIVATE_ANIM_URL is set. The private animation pack stays on the dev site.';
  }
  return null;
}

/** Unauthenticated pack fetch: 302 whose Location is a Cloudflare Access login. */
export function packRedirectAllows(status, location) {
  if (status !== 302) return false;
  return /cloudflareaccess\.com|\/cdn-cgi\/access\//i.test(String(location ?? ''));
}

export async function pagesPackStatus(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { redirect: 'manual' });
  const location =
    response.headers && typeof response.headers.get === 'function'
      ? (response.headers.get('location') ?? '')
      : '';
  return { status: response.status, location };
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
    const refusal = demoPackRefusal(process.env, url);
    if (refusal) {
      console.error(refusal);
      process.exit(1);
    }
    return;
  }
  console.error('Usage: node deploy/cloudflare/guard.mjs --flavor dev|demo');
  process.exit(1);
}

async function checkPack() {
  const blocked = deploymentBlockedReason(process.env);
  if (blocked) {
    console.error(blocked);
    process.exit(1);
  }
  try {
    const result = await pagesPackStatus(DEV_PACK_URL);
    if (!packRedirectAllows(result.status, result.location)) {
      console.error(
        `Refusing the dev pack: the uploaded pack URL returned ${result.status}, not a 302 to Cloudflare Access.`,
      );
      process.exit(1);
    }
    console.log('Private pack check: unauthenticated request returned 302 to Access.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'network error';
    console.error(`Refusing the dev pack: could not check Access (${message}).`);
    process.exit(1);
  }
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('guard.mjs') && process.argv.includes('--check-pack')) {
  await checkPack();
} else if (entry.endsWith('guard.mjs') && process.argv.includes('--flavor')) {
  const flavor = process.argv[process.argv.indexOf('--flavor') + 1];
  await run(flavor);
}
