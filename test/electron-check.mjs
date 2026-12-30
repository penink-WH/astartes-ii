import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const root = process.cwd();
const binary = `${root}/downloads/ASTARTES-II-darwin-universal/ASTARTES-II.app/Contents/MacOS/ASTARTES-II`;
const port = 9333;

const childEnv = { ...process.env, ASTARTES_TEST: '1', ASTARTES_CDP_PORT: String(port) };
delete childEnv.ELECTRON_RUN_AS_NODE;
const child = spawn(binary, [], {
  env: childEnv,
  stdio: ['ignore', 'pipe', 'pipe']
});
child.stdout.on('data', (d) => process.stdout.write(`[app] ${d}`));
child.stderr.on('data', (d) => process.stderr.write(`[app-err] ${d}`));

async function waitForCdp() {
  for (let i = 0; i < 150; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('CDP endpoint did not become ready');
}

const warnings = [];
const errors = [];
let browser;
try {
  const version = await waitForCdp();
  console.log('CDP', version.Browser);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0];
  const page = context.pages()[0];
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') errors.push(text);
    if (msg.type() === 'warning') warnings.push(text);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__gameReady === true || window.__gameError, null, { timeout: 60000 });
  const ready = await page.evaluate(() => ({ ready: window.__gameReady === true, error: window.__gameError || null }));
  console.log('READY', ready);
  if (!ready.ready) throw new Error(`Game failed to load: ${ready.error}`);

  const env = await page.evaluate(() => ({
    ua: navigator.userAgent,
    protocol: location.protocol,
    capacitor: typeof window.Capacitor,
    swController: !!navigator.serviceWorker?.controller,
    gameReady: window.__gameReady === true
  }));
  console.log('ENV', env);

  await page.screenshot({ path: '/tmp/astartes-electron-title.png' });
  await page.click('#btn-start');
  await page.waitForTimeout(700);
  console.log('START', await page.evaluate(() => window.__game.snapshot()));
  await page.screenshot({ path: '/tmp/astartes-electron-gameplay.png' });

  const beforeMove = await page.evaluate(() => window.__game.snapshot().player);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyW');
  const afterMove = await page.evaluate(() => window.__game.snapshot().player);
  console.log('MOVE', { beforeZ: beforeMove.z, afterZ: afterMove.z, moved: afterMove.z < beforeMove.z });

  const beforeFire = await page.evaluate(() => window.__game.snapshot().ammo);
  await page.mouse.click(720, 450);
  await page.waitForTimeout(300);
  const afterFire = await page.evaluate(() => window.__game.snapshot().ammo);
  console.log('FIRE', { beforeAmmo: beforeFire, afterAmmo: afterFire, fired: afterFire < beforeFire });

  await page.keyboard.press('KeyV');
  await page.waitForTimeout(500);
  console.log('VIEW', await page.evaluate(() => window.__game.snapshot().view));
  await page.screenshot({ path: '/tmp/astartes-electron-third.png' });

  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('PAUSE', await page.evaluate(() => window.__game.snapshot().mode));
  await page.click('#btn-resume');
  await page.waitForTimeout(400);
  console.log('RESUME', await page.evaluate(() => window.__game.snapshot().mode));

  console.log('WARNINGS', warnings.length, warnings);
  console.log('ERRORS', errors.length, errors);
  if (errors.length) process.exitCode = 1;
} catch (err) {
  console.error('TEST_FAILED', err);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  child.kill('SIGTERM');
}
