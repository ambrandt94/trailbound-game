/**
 * Screens for the "who is here" work: the map with a traveler beside the hero,
 * the 3D area with that traveler standing in it, and the people panel with a row picked.
 * Usage (from the repo): TB_URL=http://127.0.0.1:5231/ TB_SHOTS=/workspace/twm-entity-shots node tools/capture-chunk-entities.mjs
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.TB_URL ?? 'http://127.0.0.1:5231/';
const out = process.env.TB_SHOTS ?? '/workspace/twm-entity-shots';
const seed = Number(process.env.TB_SEED ?? 7741);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: [
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
  ],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
page.on('pageerror', (error) => console.error('PAGE', error.message));
page.on('console', (message) => {
  if (message.type() === 'error') console.error('CONSOLE', message.text().slice(0, 300));
});

async function shot(name) {
  await page.screenshot({ path: `${out}/${name}.png`, timeout: 240_000 });
  console.log('shot', name);
}
async function waitMode(mode, timeout = 240_000) {
  await page.waitForFunction(
    (want) => document.querySelector('#app')?.dataset.mode === want,
    mode,
    { timeout },
  );
}

try {
  await page.goto(base);
  await waitMode('title');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await waitMode('worldgen');
  const field = page.getByRole('spinbutton', { name: 'Seed' });
  await field.waitFor();
  await field.fill(String(seed));
  await field.blur();
  await page.getByRole('button', { name: 'Choose character', exact: true }).click();
  await waitMode('creator', 240_000);
  await page.getByRole('button', { name: 'Take the road', exact: true }).click();
  await waitMode('map', 240_000);
  await page.waitForFunction(
    () => globalThis.__TRAILBOUND__?.world?.data?.nodes?.length > 0,
    null,
    { timeout: 240_000 },
  );
  await page.waitForTimeout(800);

  const placed = await page.evaluate(() => {
    const game = globalThis.__TRAILBOUND__;
    const world = game.world;
    const data = world.data;
    const R = 16;
    const isOpen = (b) => b === 2 || b === 3;
    let spot = null;
    for (let y = 140; y < data.height - 60 && !spot; y += 6) {
      for (let x = 140; x < data.width - 60 && !spot; x += 6) {
        let ok = true;
        for (let dy = -R; dy <= R && ok; dy += 4) {
          for (let dx = -R; dx <= R && ok; dx += 4) {
            if (!isOpen(data.biomes[(y + dy) * data.width + (x + dx)])) ok = false;
          }
        }
        if (ok && data.nodes.every((n) => Math.hypot(n.cx - x, n.cy - y) > 45)) spot = { x, y };
      }
    }
    if (!spot) return null;
    world.heroAboard = false;
    game.frameAt(spot.x, spot.y, 3.2);
    const mate = world.entities.find((e) => e.kind === 'wanderer' && !e.resident && !e.token);
    mate.name = 'Wren Ranger';
    mate.x = world.hero.x + 2.2;
    mate.y = world.hero.y + 0.6;
    mate.destX = world.hero.x + 9;
    mate.destY = world.hero.y + 5;
    return { spot, id: mate.id, hero: { ...world.hero } };
  });
  console.log('placed', placed);
  if (!placed) throw new Error('no open ground found');
  await page.waitForTimeout(1200);
  await shot('1-map-npc-next-to-player');

  await page.evaluate(() => globalThis.__TRAILBOUND__.enterArea());
  // The first reading after the 3D scene exists, before the traveler can have walked anywhere.
  const firstHandle = await page.waitForFunction(
    () => {
      const r = globalThis.__TRAILBOUND__.areaScene?.renderer?.npcRoster?.();
      if (!r || !r.list.length) return false;
      const n = r.list[0];
      return {
        id: n.id,
        at: [n.x, n.z],
        hero: [r.player.x, r.player.z],
        metresFromHero: Math.hypot(n.x - r.player.x, n.z - r.player.z),
      };
    },
    null,
    { timeout: 240_000, polling: 50 },
  );
  console.log('first reading', JSON.stringify(await firstHandle.jsonValue()));
  console.log(
    'export npcs',
    JSON.stringify(
      await page.evaluate(() => {
        const g = globalThis.__TRAILBOUND__;
        const e = g.areaScene.areaExport;
        return {
          npc: e.npcs?.list?.[0],
          origin: e.area.innerOrigin,
          mpt: e.units.metersPerTile,
          bounds: e.area.worldBounds,
          hero: g.world.hero,
        };
      }),
    ),
  );
  await waitMode('area', 240_000);
  // On entry (before the traveler has walked anywhere): how far from the hero did the map put them?
  const entry = await page.evaluate(() => {
    const r = globalThis.__TRAILBOUND__.areaScene?.renderer?.npcRoster?.();
    if (!r || !r.list.length) return null;
    const n = r.list[0];
    return { id: n.id, metresFromHero: Math.hypot(n.x - r.player.x, n.z - r.player.z) };
  });
  console.log('entry', JSON.stringify(entry));
  await page.waitForTimeout(4000);
  // The box is slow, so the traveler has walked off by now. Stand them beside the hero again, slowly,
  // so the picture shows the entry view (the same thing the map does at the moment of entry).
  await page.evaluate(() => {
    const r = globalThis.__TRAILBOUND__.areaScene.renderer.npcRoster();
    const a = globalThis.TBNpcs.actorAt(r.list[0].id);
    a.x = r.player.x + 3.5;
    a.z = r.player.z + 5.5;
    a.speed = 0.15;
  });
  await page.waitForTimeout(1500);
  // Zoom the follow camera in so people are readable: the wheel listener is on the 3D canvas.
  for (let i = 0; i < 3; i += 1) {
    await page.evaluate(() => {
      for (const canvas of document.querySelectorAll('canvas')) {
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, cancelable: true }));
      }
    });
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(9000);
  console.log(
    'roster',
    JSON.stringify(await page.evaluate(() => globalThis.TBNpcs?.roster?.() ?? null)),
  );
  await shot('2-area-npc-visible');

  await page.keyboard.press('KeyP');
  await page.waitForTimeout(1200);
  await shot('3a-panel-open');
  await page.locator('.people-row').first().click();
  await page.evaluate(() => {
    const r = globalThis.__TRAILBOUND__.areaScene.renderer.npcRoster();
    const a = globalThis.TBNpcs.actorAt(r.list[0].id);
    a.speed = 0.15;
  });
  await page.waitForTimeout(3500);
  await shot('3-panel-row-selected');
  console.log('done', out);
} catch (error) {
  console.error(error);
  await shot('failure');
  process.exitCode = 1;
} finally {
  await browser.close();
}
