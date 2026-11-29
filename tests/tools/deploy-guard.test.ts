import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  DEV_PAGES_HOST,
  accessAllowsDeploy,
  animUrlWarning,
  deploymentBlockedReason,
  pagesAccessStatus,
  readAnimUrl,
} from '../../deploy/cloudflare/guard.mjs';

test('deploy refuses CI and this sandbox, and allows a normal PC environment', () => {
  expect(deploymentBlockedReason({ CI: 'true' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({ GITHUB_ACTIONS: 'true' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({ CURSOR_AGENT: '1' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({ CF_PAGES: '1' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({})).toBeNull();
  expect(deploymentBlockedReason({ CI: 'false', CURSOR_AGENT: '' })).toBeNull();
});

test('dev access check refuses only an unauthenticated 200', () => {
  expect(accessAllowsDeploy(200)).toBe(false);
  expect(accessAllowsDeploy(302)).toBe(true);
  expect(accessAllowsDeploy(401)).toBe(true);
  expect(accessAllowsDeploy(403)).toBe(true);
  expect(accessAllowsDeploy(404)).toBe(true);
});

test('demo warns when the KI url is missing and stays quiet when it is set', () => {
  const missing = animUrlWarning('');
  expect(missing).toMatch(/unset/i);
  expect(missing).toMatch(/Kevin Iglesias|Quaternius/i);
  expect(animUrlWarning('   ')).toMatch(/unset/i);
  expect(animUrlWarning('https://ki.example.test/runtime_v2/private_ki/')).toBeNull();
});

test('anim url is read from the environment or a gitignored env file, never echoed', () => {
  const secret = 'https://ki.example.test/runtime_v2/private_ki/secret-token';
  expect(readAnimUrl({ env: { VITE_CF_PRIVATE_ANIM_URL: secret }, files: [] })).toBe(secret);
  const dir = mkdtempSync(join(tmpdir(), 'tb-env-'));
  const path = join(dir, '.env.production');
  writeFileSync(path, `# comment\nVITE_CF_PRIVATE_ANIM_URL="${secret}"\n`);
  expect(readAnimUrl({ env: {}, files: [path] })).toBe(secret);
  expect(readAnimUrl({ env: { VITE_CF_PRIVATE_ANIM_URL: '' }, files: [path] })).toBe('');
  const warning = animUrlWarning(secret);
  expect(warning).toBeNull();
});

test('the access check does not follow redirects and targets the dev pages host', async () => {
  expect(DEV_PAGES_HOST).toBe('https://trailbound-dev.pages.dev/');
  let init: RequestInit | undefined;
  const status = await pagesAccessStatus(DEV_PAGES_HOST, async (_url, options) => {
    init = options;
    return { status: 302 };
  });
  expect(status).toBe(302);
  expect(init?.redirect).toBe('manual');
  expect(accessAllowsDeploy(status)).toBe(true);
});

test('the dev script targets trailbound-dev and the demo script keeps a set KI url', () => {
  const dev = readFileSync('deploy/cloudflare/deploy-dev.ps1', 'utf8');
  const demo = readFileSync('deploy/cloudflare/deploy-demo.ps1', 'utf8');
  expect(dev).toContain('--flavor dev');
  expect(dev).toContain('build:dev');
  expect(dev).toContain('--project-name trailbound-dev');
  expect(demo).toContain('--flavor demo');
  expect(demo).toContain('build:demo');
  expect(demo).toContain('--project-name trailbound');
  expect(demo).not.toContain('trailbound-dev');
  expect(demo).toMatch(/VITE_CF_PRIVATE_ANIM_URL is kept/);
  expect(demo).not.toMatch(/VITE_CF_PRIVATE_ANIM_URL\s*=/);
  expect(readFileSync('deploy/cloudflare/deploy-dev.sh', 'utf8')).toContain(
    '--project-name trailbound-dev',
  );
  expect(readFileSync('deploy/cloudflare/deploy-demo.sh', 'utf8')).toContain(
    '--project-name trailbound',
  );
});

test('the guard refuses this sandbox and does not print a KI url', () => {
  const blocked = spawnSync(process.execPath, ['deploy/cloudflare/guard.mjs', '--flavor', 'dev'], {
    encoding: 'utf8',
  });
  expect(blocked.status).toBe(1);
  expect(blocked.stderr).toMatch(/CI or a sandbox/);

  const secret = 'https://ki.example.test/private_ki/not-a-real-token';
  const blockedKeys = new Set([
    'CI',
    'GITHUB_ACTIONS',
    'GITLAB_CI',
    'BUILDKITE',
    'CIRCLECI',
    'TRAVIS',
    'CF_PAGES',
    'CURSOR_AGENT',
    'CURSOR_CLOUD_AGENT',
    'CODESPACES',
  ]);
  const env: Record<string, string> = { VITE_CF_PRIVATE_ANIM_URL: secret };
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !blockedKeys.has(key)) env[key] = value;
  }
  const demo = spawnSync(process.execPath, ['deploy/cloudflare/guard.mjs', '--flavor', 'demo'], {
    encoding: 'utf8',
    env,
  });
  expect(demo.status).toBe(0);
  expect(`${demo.stdout}${demo.stderr}`).not.toContain('not-a-real-token');
  expect(`${demo.stdout}${demo.stderr}`).not.toMatch(/unset/i);
});
