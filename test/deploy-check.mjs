import { chromium } from 'playwright-core';

const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const warnings = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
  if (m.type() === 'warning') warnings.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));

await page.goto('https://astartes-ii.pages.dev/', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__gameReady === true || window.__gameError, null, { timeout: 120000 });
console.log('READY', await page.evaluate(() => ({ ready: window.__gameReady, error: window.__gameError || null })));
await page.waitForTimeout(800);
await page.screenshot({ path: '/tmp/astartes-deployed-title.png' });
console.log('TITLE', await page.evaluate(() => ({
  title: document.getElementById('overlay-title').classList.contains('active'),
  manifest: document.querySelector('link[rel="manifest"]')?.href,
  sw: !!navigator.serviceWorker,
  touch: document.body.classList.contains('touch')
})));

await page.click('#btn-start');
await page.waitForTimeout(1500);
await page.screenshot({ path: '/tmp/astartes-deployed-gameplay.png' });
console.log('SNAP', await page.evaluate(() => window.__game.snapshot()));

const sw = await page.evaluate(async () => {
  try {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('sw timeout')), 30000));
    const reg = await Promise.race([navigator.serviceWorker.ready, timeout]);
    return { scope: reg.scope, active: !!reg.active };
  } catch (e) {
    return { error: String(e) };
  }
});
console.log('SW', sw);

console.log('MANIFEST', await page.evaluate(async () => {
  const r = await fetch('./manifest.webmanifest');
  return { status: r.status, type: r.headers.get('content-type'), body: (await r.text()).slice(0, 80) };
}));

console.log('WARNINGS', warnings.length, warnings.slice(0, 5));
console.log('ERRORS', errors.length, errors.slice(0, 5));
await browser.close();
