import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const htmlPath = path.join(root, 'index.html');
const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      let filePath;
      if (urlPath === '/manifest.webmanifest') filePath = path.join(root, 'web', 'manifest.webmanifest');
      else if (urlPath === '/sw.js') filePath = path.join(root, 'web', 'sw.js');
      else if (urlPath.startsWith('/icons/')) filePath = path.join(root, 'web', urlPath);
      else filePath = urlPath === '/' ? htmlPath : path.join(root, urlPath);
      if (!filePath.startsWith(root) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      const ext = path.extname(filePath);
      const types = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.webmanifest': 'application/manifest+json; charset=utf-8',
        '.png': 'image/png'
      };
      res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const server = await startServer();
const port = server.address().port;
const url = `http://127.0.0.1:${port}/?qa=1`;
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

const shot = async (name) => {
  await page.screenshot({ path: `/tmp/astartes-qa-${name}.png` });
  console.log('SHOT', name);
};
const snap = () => page.evaluate(() => window.__qa.snapshot());
const qa = (fn, ...args) => page.evaluate(({ fn, args }) => window.__qa[fn](...args), { fn, args });

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gameReady === true || window.__gameError, null, { timeout: 60000 });
const ready = await page.evaluate(() => ({ ready: window.__gameReady, error: window.__gameError || null }));
console.log('READY', ready);
if (!ready.ready) throw new Error('Game failed to initialize: ' + ready.error);

await page.waitForTimeout(800);
await shot('title');
console.log('TITLE', await page.evaluate(() => ({
  title: document.getElementById('overlay-title').classList.contains('active'),
  loading: document.getElementById('overlay-loading').classList.contains('active'),
  text: document.getElementById('overlay-title').innerText.replace(/\s+/g, ' ').slice(0, 220)
})));

// Real click on start button.
await page.click('#btn-start');
await page.waitForTimeout(1200);
console.log('START', await snap());
await shot('gameplay-start');

// Third-person view toggle and screenshot.
await qa('setView', 'third');
await page.waitForTimeout(500);
console.log('THIRD', await snap());
await shot('third-person');
await qa('setView', 'first');
await page.waitForTimeout(200);

// Real keyboard movement + sprint.
const beforeMove = await snap();
await page.keyboard.down('KeyW');
await page.waitForTimeout(700);
await page.keyboard.up('KeyW');
const afterMove = await snap();
console.log('MOVE', { before: beforeMove.player, after: afterMove.player, moved: Math.hypot(afterMove.player.x - beforeMove.player.x, afterMove.player.z - beforeMove.player.z) });

// Real mouse click on canvas fires the bolter.
const beforeShot = await snap();
await page.mouse.move(720, 450);
await page.mouse.down({ button: 'left' });
await page.waitForTimeout(120);
await page.mouse.up({ button: 'left' });
await page.waitForTimeout(250);
const afterShot = await snap();
console.log('CLICK_FIRE', { beforeAmmo: beforeShot.ammo, afterAmmo: afterShot.ammo, shotsFired: afterShot.shotsFired });

// Wait for enemies to spawn, aim with QA helper, and fire repeatedly.
await page.waitForTimeout(1800);
const enemies = await qa('getEnemyPositions');
console.log('ENEMIES', enemies.length, enemies.slice(0, 3));
for (let i = 0; i < 6; i++) {
  const aim = await qa('aimAtNearestEnemy');
  if (!aim) break;
  await qa('fire');
  await page.waitForTimeout(180);
}
console.log('AFTER_FIRE', await snap());
await shot('gameplay-enemies');

// Reload with real R key.
await qa('setAmmo', 4, 120);
await page.keyboard.press('KeyR');
await page.waitForTimeout(300);
console.log('RELOAD_START', await snap());
await page.waitForTimeout(1700);
console.log('RELOAD_DONE', await snap());

// Pause with Escape, resume via real button.
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
console.log('PAUSE', await page.evaluate(() => ({
  mode: window.__game.snapshot().mode,
  active: document.getElementById('overlay-pause').classList.contains('active')
})));
await shot('paused');
await page.click('#btn-resume');
await page.waitForTimeout(500);
console.log('RESUMED', (await snap()).mode);

// Mute toggle.
await page.keyboard.press('KeyM');
await page.waitForTimeout(200);
console.log('MUTE', await page.evaluate(() => ({
  pressed: document.getElementById('btn-mute').getAttribute('aria-pressed'),
  label: document.getElementById('btn-mute').textContent
})));
await page.keyboard.press('KeyM');

// Boss wave: deterministic QA setup, then real aim/fire to kill it.
await qa('spawnBossNow');
await page.waitForTimeout(1400);
console.log('BOSS', await snap());
await shot('boss');
await qa('setBossHealth', 1);
await qa('teleport', 0, -15);
await qa('aimAtNearestEnemy');
await qa('fire');
await page.waitForTimeout(2600);
console.log('BOSS_DEAD', await snap());
await shot('gate-open');

// Walk to extraction using QA teleport, then wait for victory proximity check.
await qa('teleport', 0, -25);
await page.waitForTimeout(900);
const victory = await snap();
console.log('VICTORY', victory);
console.log('VICTORY_UI', await page.evaluate(() => ({
  active: document.getElementById('overlay-victory').classList.contains('active'),
  time: document.getElementById('victory-time').textContent,
  kills: document.getElementById('victory-kills').textContent,
  score: document.getElementById('victory-score').textContent
})));
await shot('victory');

// Restart via real button, then test defeat flow.
await page.click('#btn-victory-restart');
await page.waitForTimeout(900);
console.log('RESTART', await snap());
await qa('damagePlayer', 200);
await page.waitForTimeout(500);
console.log('DEFEAT', await snap());
console.log('DEFEAT_UI', await page.evaluate(() => ({
  active: document.getElementById('overlay-defeat').classList.contains('active'),
  time: document.getElementById('defeat-time').textContent,
  kills: document.getElementById('defeat-kills').textContent
})));
await shot('defeat');

// Retry button reloads and returns to title.
await page.click('#btn-defeat-restart');
await page.waitForTimeout(1200);
console.log('AFTER_RESTART', await snap());

// Mobile viewport layout.
await page.setViewportSize({ width: 390, height: 844 });
await qa('setMode', 'title');
await page.waitForTimeout(600);
await shot('mobile-title');
await page.click('#btn-start');
await page.waitForTimeout(1000);
await shot('mobile-gameplay');
console.log('MOBILE', await page.evaluate(() => ({
  overflowX: document.documentElement.scrollWidth > window.innerWidth,
  canvas: { w: document.getElementById('game-canvas').width, h: document.getElementById('game-canvas').height },
  hudVisible: document.getElementById('hud').classList.contains('active')
})));

// Frame-rate sample over 2 seconds.
const fps = await page.evaluate(() => new Promise((resolve) => {
  let frames = 0;
  const start = performance.now();
  function tick(now) {
    frames++;
    if (now - start >= 2000) resolve({ frames, seconds: (now - start) / 1000, fps: frames / ((now - start) / 1000) });
    else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}));
console.log('FPS', fps);
console.log('RENDER', await qa('renderInfo'));

// Check for leftover debug/test strings in visible UI.
const visibleText = await page.evaluate(() => document.body.innerText);
console.log('BAD_TEXT', {
  undefined: /undefined/i.test(visibleText),
  nan: /\bNaN\b/.test(visibleText),
  lorem: /lorem ipsum/i.test(visibleText),
  todo: /\bTODO\b/.test(visibleText)
});

console.log('WARNINGS', warnings.length, warnings.slice(0, 6));
console.log('ERRORS', errors.length, errors);
await browser.close();
server.close();
if (errors.length) process.exitCode = 1;
