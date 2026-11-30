import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  DEV_PACK_URL,
  DEV_PAGES_HOST,
  accessAllowsDeploy,
  demoPackRefusal,
  deploymentBlockedReason,
  isCloudWorkspace,
  packRedirectAllows,
  pagesAccessStatus,
  pagesPackStatus,
  readAnimUrl,
} from '../../deploy/cloudflare/guard.mjs';

test('deploy refuses CI and cloud sandboxes, and allows a PC agent shell only with the host flag', () => {
  expect(deploymentBlockedReason({ CI: 'true' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({ GITHUB_ACTIONS: 'true' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({ CF_PAGES: '1' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({ CURSOR_CLOUD_AGENT: '1' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({}, '/workspace')).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({}, '/workspace/trailbound')).toMatch(/CI|sandbox/i);
  expect(isCloudWorkspace('/workspace/')).toBe(true);
  expect(deploymentBlockedReason({ CURSOR_AGENT: '1' })).toMatch(/TB_DEPLOY_HOST_OK/);
  expect(deploymentBlockedReason({ CURSOR_AGENT: '1', TB_DEPLOY_HOST_OK: '1' })).toBeNull();
  expect(deploymentBlockedReason({ CURSOR_AGENT: '1', TB_DEPLOY_HOST_OK: 'true' })).toMatch(
    /TB_DEPLOY_HOST_OK/,
  );
  expect(deploymentBlockedReason({ CI: 'true', TB_DEPLOY_HOST_OK: '1' })).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({ GITHUB_ACTIONS: 'true', TB_DEPLOY_HOST_OK: '1' })).toMatch(
    /CI|sandbox/i,
  );
  expect(deploymentBlockedReason({ TB_DEPLOY_HOST_OK: '1' }, '/workspace')).toMatch(/CI|sandbox/i);
  expect(deploymentBlockedReason({})).toBeNull();
  expect(deploymentBlockedReason({ CI: 'false', CURSOR_AGENT: '' })).toBeNull();
  expect(deploymentBlockedReason({ TB_DEPLOY_HOST_OK: '1' }, '/home/alex/trailbound')).toBeNull();
});

test('dev access check refuses only an unauthenticated 200', () => {
  expect(accessAllowsDeploy(200)).toBe(false);
  expect(accessAllowsDeploy(302)).toBe(true);
  expect(accessAllowsDeploy(401)).toBe(true);
  expect(accessAllowsDeploy(403)).toBe(true);
  expect(accessAllowsDeploy(404)).toBe(true);
});

test('the uploaded pack must be a 302 to Access', () => {
  expect(DEV_PACK_URL).toBe('https://trailbound-dev.pages.dev/a/cfpack_m1.bin');
  expect(
    packRedirectAllows(302, 'https://team.cloudflareaccess.com/cdn-cgi/access/login/trailbound'),
  ).toBe(true);
  expect(packRedirectAllows(302, 'https://trailbound-dev.pages.dev/cdn-cgi/access/login')).toBe(
    true,
  );
  expect(packRedirectAllows(302, 'https://example.test/elsewhere')).toBe(false);
  expect(packRedirectAllows(200, 'https://team.cloudflareaccess.com/cdn-cgi/access/login')).toBe(
    false,
  );
  expect(packRedirectAllows(301, 'https://team.cloudflareaccess.com/')).toBe(false);
  expect(packRedirectAllows(403, '')).toBe(false);
});

test('the pack check does not follow redirects', async () => {
  let init: RequestInit | undefined;
  const result = await pagesPackStatus(DEV_PACK_URL, async (_url, options) => {
    init = options;
    return {
      status: 302,
      headers: { get: () => 'https://team.cloudflareaccess.com/cdn-cgi/access/login/x' },
    };
  });
  expect(result).toEqual({
    status: 302,
    location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login/x',
  });
  expect(init?.redirect).toBe('manual');
  expect(packRedirectAllows(result.status, result.location)).toBe(true);
});

test('the demo refuses a private pack and allows a build without one', () => {
  const secret = 'https://ki.example.test/runtime_v2/private_ki/secret-token';
  expect(demoPackRefusal({ TB_PRIVATE_PACK: '/home/alex/cfpack_m1.bin' }, '')).toMatch(
    /TB_PRIVATE_PACK/,
  );
  expect(demoPackRefusal({}, secret)).toMatch(/VITE_CF_PRIVATE_ANIM_URL/);
  expect(demoPackRefusal({}, secret)).not.toContain('secret-token');
  expect(demoPackRefusal({}, '')).toBeNull();
  expect(demoPackRefusal({}, '   ')).toBeNull();
});

test('anim url is read from the environment or a gitignored env file, never echoed', () => {
  const secret = 'https://ki.example.test/runtime_v2/private_ki/secret-token';
  expect(readAnimUrl({ env: { VITE_CF_PRIVATE_ANIM_URL: secret }, files: [] })).toBe(secret);
  const dir = mkdtempSync(join(tmpdir(), 'tb-env-'));
  const path = join(dir, '.env.production');
  writeFileSync(path, `# comment\nVITE_CF_PRIVATE_ANIM_URL="${secret}"\n`);
  expect(readAnimUrl({ env: {}, files: [path] })).toBe(secret);
  expect(readAnimUrl({ env: { VITE_CF_PRIVATE_ANIM_URL: '' }, files: [path] })).toBe('');
  const refusal = demoPackRefusal({}, secret);
  expect(refusal).toMatch(/VITE_CF_PRIVATE_ANIM_URL/);
  expect(refusal).not.toContain(secret);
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

test('the dev script copies a private pack and the demo script refuses one', () => {
  const dev = readFileSync('deploy/cloudflare/deploy-dev.ps1', 'utf8');
  const demo = readFileSync('deploy/cloudflare/deploy-demo.ps1', 'utf8');
  expect(dev).toContain('--flavor dev');
  expect(dev).toContain('build:dev');
  expect(dev).toContain('--project-name trailbound-dev');
  expect(dev).toContain('TB_PRIVATE_PACK');
  expect(dev).toContain("VITE_CF_PRIVATE_ANIM_URL = '/a/cfpack_m1.bin'");
  expect(dev).toContain('dist/a');
  expect(dev).toContain('cfpack_m1.bin');
  expect(dev).toContain('--check-pack');
  expect(dev).toContain('TB_DEPLOY_HOST_OK=1');
  expect(demo).toContain('--flavor demo');
  expect(demo).toContain('build:demo');
  expect(demo).toContain('--project-name trailbound');
  expect(demo).not.toContain('trailbound-dev');
  expect(demo).toMatch(/Refusing to deploy the demo/);
  expect(demo).toContain('TB_PRIVATE_PACK');
  expect(demo).toContain('VITE_CF_PRIVATE_ANIM_URL');
  expect(demo).not.toMatch(/VITE_CF_PRIVATE_ANIM_URL\s*=/);
  const devSh = readFileSync('deploy/cloudflare/deploy-dev.sh', 'utf8');
  const demoSh = readFileSync('deploy/cloudflare/deploy-demo.sh', 'utf8');
  expect(devSh).toContain('--project-name trailbound-dev');
  expect(devSh).toContain('TB_PRIVATE_PACK');
  expect(devSh).toContain('export VITE_CF_PRIVATE_ANIM_URL=/a/cfpack_m1.bin');
  expect(devSh).toContain('dist/a/cfpack_m1.bin');
  expect(devSh).toContain('--check-pack');
  expect(demoSh).toContain('--project-name trailbound');
  expect(demoSh).toMatch(/Refusing to deploy the demo/);
  expect(demoSh).not.toMatch(/VITE_CF_PRIVATE_ANIM_URL\s*=/);
});

test('the guard refuses this sandbox and does not print a private pack url', () => {
  const blocked = spawnSync(process.execPath, ['deploy/cloudflare/guard.mjs', '--flavor', 'dev'], {
    encoding: 'utf8',
  });
  expect(blocked.status).toBe(1);
  expect(blocked.stderr).toMatch(/TB_DEPLOY_HOST_OK|CI or a sandbox/);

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
    'TB_PRIVATE_PACK',
    'TB_DEPLOY_HOST_OK',
    'VITE_CF_PRIVATE_ANIM_URL',
  ]);
  const env: Record<string, string> = { VITE_CF_PRIVATE_ANIM_URL: secret };
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !blockedKeys.has(key)) env[key] = value;
  }
  const demo = spawnSync(process.execPath, ['deploy/cloudflare/guard.mjs', '--flavor', 'demo'], {
    encoding: 'utf8',
    env,
  });
  expect(demo.status).toBe(1);
  expect(`${demo.stdout}${demo.stderr}`).not.toContain('not-a-real-token');
  expect(`${demo.stdout}${demo.stderr}`).toMatch(/VITE_CF_PRIVATE_ANIM_URL/);

  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !blockedKeys.has(key)) clean[key] = value;
  }
  const open = spawnSync(process.execPath, ['deploy/cloudflare/guard.mjs', '--flavor', 'demo'], {
    encoding: 'utf8',
    env: clean,
  });
  expect(open.status).toBe(0);
  expect(`${open.stdout}${open.stderr}`).not.toMatch(/Refusing to deploy the demo/);
});
