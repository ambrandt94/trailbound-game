import preact from '@preact/preset-vite';
import { cpSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect, Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

type Flavor = 'dev' | 'demo';

/**
 * `npm run dev` and Vitest are dev. `npm run build` and `build:demo` are demo.
 * `VITE_BUILD_FLAVOR=dev|demo` wins, so the deploy scripts can force a flavor.
 */
function buildFlavor(command: string, mode: string): Flavor {
  const fromEnv = process.env.VITE_BUILD_FLAVOR;
  if (fromEnv === 'dev' || fromEnv === 'demo') return fromEnv;
  if (command === 'serve') return 'dev';
  if (mode === 'dev' || mode === 'development' || mode === 'test') return 'dev';
  return 'demo';
}

function normPath(id: string): string {
  return id.replaceAll('\\', '/').split('?')[0] ?? id;
}

const root = fileURLToPath(new URL('.', import.meta.url));
const contentRoot = join(root, 'content');

/**
 * Serves repo-root `content/` in dev and copies it into `dist/content` for
 * preview, static hosting, and Electron. Relative URLs stay valid because
 * Vite `base` is `./`.
 */
function contentPlugin(): Plugin {
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const raw = req.url?.split('?')[0] ?? '';
    if (!raw.startsWith('/content/')) {
      next();
      return;
    }
    let relative = raw.slice('/content/'.length);
    try {
      relative = decodeURIComponent(relative);
    } catch {
      res.statusCode = 400;
      res.end('bad content path');
      return;
    }
    const file = normalize(join(contentRoot, relative));
    if (file !== contentRoot && !file.startsWith(`${contentRoot}${sep}`)) {
      res.statusCode = 403;
      res.end('forbidden');
      return;
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      res.end('missing content');
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    createReadStream(file).pipe(res);
  };

  return {
    name: 'trailbound-content',
    configureServer(server) {
      server.middlewares.use(serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve);
    },
    closeBundle() {
      mkdirSync(join(root, 'dist'), { recursive: true });
      cpSync(contentRoot, join(root, 'dist', 'content'), { recursive: true });
    },
  };
}

/** Copies the flavor's Cloudflare Pages `_headers` into `dist` on a real build. */
function headersPlugin(flavor: Flavor, command: string): Plugin {
  return {
    name: 'trailbound-headers',
    apply: 'build',
    closeBundle() {
      // Vitest loads the config as a serve command. Do not overwrite a demo dist.
      if (command !== 'build') return;
      mkdirSync(join(root, 'dist'), { recursive: true });
      cpSync(
        join(root, 'deploy', 'cloudflare', `_headers.${flavor}`),
        join(root, 'dist', '_headers'),
      );
    },
  };
}

/**
 * Demo builds swap dev-only screens for empty modules so their strings and
 * imports cannot survive tree-shaking. Dev builds and Vitest keep the real files.
 */
function demoStubPlugin(flavor: Flavor): Plugin {
  const stubs = new Map<string, string>([
    [normPath(join(root, 'src/app/scenes/dojo.ts')), join(root, 'src/app/scenes/dojo-stub.ts')],
    [
      normPath(join(root, 'src/app/scenes/world-gen.ts')),
      join(root, 'src/app/scenes/world-gen-stub.ts'),
    ],
    [normPath(join(root, 'src/ui/dojo-panel.tsx')), join(root, 'src/ui/dojo-panel-stub.tsx')],
    [normPath(join(root, 'src/ui/worldgen.tsx')), join(root, 'src/ui/worldgen-stub.tsx')],
    [normPath(join(root, 'src/ui/dev-settings.tsx')), join(root, 'src/ui/dev-settings-stub.tsx')],
    [normPath(join(root, 'src/ui/role-outfits.tsx')), join(root, 'src/ui/role-outfits-stub.tsx')],
    [normPath(join(root, 'src/ui/role-presets.ts')), join(root, 'src/ui/role-presets-stub.ts')],
    [normPath(join(root, 'src/ui/music-debug.tsx')), join(root, 'src/ui/music-debug-stub.tsx')],
    [
      normPath(join(root, 'src/ui/lighting-panel.tsx')),
      join(root, 'src/ui/lighting-panel-stub.tsx'),
    ],
  ]);
  return {
    name: 'trailbound-demo-stubs',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (flavor !== 'demo') return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external) return null;
      return stubs.get(normPath(resolved.id)) ?? null;
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const flavor = buildFlavor(command, mode);
  const dev = flavor === 'dev';
  return {
    base: './',
    define: {
      IS_DEV: dev ? 'true' : 'false',
      IS_DEMO: dev ? 'false' : 'true',
    },
    plugins: [demoStubPlugin(flavor), preact(), contentPlugin(), headersPlugin(flavor, command)],
    server: { host: true, port: 5173, strictPort: true },
    preview: { host: true, port: 4173, strictPort: true },
    build: {
      // Three.js is one chunk in this shell. Later scenes can split it.
      // Three plus the creator shell. Character Forge itself stays a separate public file.
      // `build:dev` uses Vite mode `dev` so `.env.dev` loads. Still minify.
      minify: true,
      chunkSizeWarningLimit: 900,
    },
    test: {
      projects: [
        {
          test: {
            name: 'node',
            environment: 'node',
            include: [
              'tests/app/**/*.test.ts',
              'tests/core/**/*.test.ts',
              'tests/platform/**/*.test.ts',
              'tests/tools/**/*.test.ts',
            ],
          },
        },
        {
          test: {
            name: 'render',
            environment: 'happy-dom',
            include: ['tests/render/**/*.test.ts'],
          },
        },
      ],
    },
  };
});
