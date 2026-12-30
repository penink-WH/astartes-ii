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
const url = `http://127.0.0.1:${port}/?qa=1&touch=1`;
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal']
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
const warnings = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
  if (m.type() === 'warning') warnings.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));

const shot = async (name) => {
  await page.screenshot({ path: `/tmp/astartes-touch-${name}.png` });
  console.log('SHOT', name);
};
const snap = () => page.evaluate(() => window.__qa.snapshot());
const qa = (fn, ...args) => page.evaluate(({ fn, args }) => window.__qa[fn](...args), { fn, args });
const center = async (selector) => {
  const box = await page.locator(selector).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gameReady === true || window.__gameError, null, { timeout: 60000 });
const ready = await page.evaluate(() => ({ ready: window.__gameReady, error: window.__gameError || null }));
console.log('READY', ready);
if (!ready.ready) throw new Error('Game failed to initialize: ' + ready.error);

await page.waitForTimeout(800);
console.log('TOUCH_MODE', await page.evaluate(() => ({
  bodyTouch: document.body.classList.contains('touch'),
  controlsDisplay: getComputedStyle(document.getElementById('touch-controls')).display,
  titleControlsDisplay: getComputedStyle(document.querySelector('.title-controls')).display,
  touchNoteDisplay: getComputedStyle(document.querySelector('.touch-note')).display,
  overflowX: document.documentElement.scrollWidth > window.innerWidth
})));
await shot('title');

await page.click('#btn-start');
await page.waitForTimeout(1200);
console.log('START', await snap());
console.log('CONTROLS_BOX', await page.evaluate(() => {
  const ids = ['touch-joystick', 'touch-fire', 'touch-aim', 'touch-jump', 'touch-reload', 'touch-crouch', 'touch-view', 'touch-pause'];
  const out = {};
  for (const id of ids) {
    const r = document.getElementById(id).getBoundingClientRect();
    out[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }
  return out;
}));
await shot('gameplay');

// Joystick: push up to move forward.
const joy = await center('#touch-joystick');
const beforeMove = await snap();
await page.mouse.move(joy.x, joy.y);
await page.mouse.down();
await page.mouse.move(joy.x, joy.y - 45);
await page.waitForTimeout(700);
const moving = await snap();
await page.mouse.up();
await page.waitForTimeout(200);
console.log('JOYSTICK', {
  beforeZ: beforeMove.player.z,
  afterZ: moving.player.z,
  movedForward: moving.player.z < beforeMove.player.z,
  sprint: moving.sprint
});

// Fire button: hold to fire.
const fire = await center('#touch-fire');
const beforeFire = await snap();
await page.mouse.move(fire.x, fire.y);
await page.mouse.down();
await page.waitForTimeout(400);
const firing = await snap();
await page.mouse.up();
console.log('FIRE', {
  beforeAmmo: beforeFire.ammo,
  afterAmmo: firing.ammo,
  shotsFired: firing.shotsFired,
  fired: firing.ammo < beforeFire.ammo
});

// Aim button: hold to aim.
const aim = await center('#touch-aim');
await page.mouse.move(aim.x, aim.y);
await page.mouse.down();
await page.waitForTimeout(300);
const aiming = await snap();
await page.mouse.up();
console.log('AIM', { ads: aiming.ads, adsAmount: aiming.adsAmount });

// Jump button.
const jump = await center('#touch-jump');
await page.mouse.move(jump.x, jump.y);
await page.mouse.down();
await page.waitForTimeout(150);
const jumping = await snap();
await page.mouse.up();
console.log('JUMP', { jumpY: jumping.jumpY, jumped: jumping.jumpY > 0 });

// Reload button.
await qa('setAmmo', 4, 120);
const reload = await center('#touch-reload');
await page.mouse.move(reload.x, reload.y);
await page.mouse.down();
await page.waitForTimeout(150);
const reloading = await snap();
await page.mouse.up();
console.log('RELOAD', { reloading: reloading.reloading, reloadProgress: reloading.reloadProgress });

// Crouch toggle.
const crouch = await center('#touch-crouch');
await page.mouse.move(crouch.x, crouch.y);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(150);
const crouched = await snap();
console.log('CROUCH', { crouch: crouched.crouch });

// View toggle.
const view = await center('#touch-view');
await page.mouse.move(view.x, view.y);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(150);
const third = await snap();
console.log('VIEW', { view: third.view });
await shot('third-person');

// Touch look via CDP touch drag on the canvas.
const client = await page.context().newCDPSession(page);
const beforeLook = await snap();
await client.send('Input.dispatchTouchEvent', {
  type: 'touchStart',
  touchPoints: [{ x: 300, y: 380, id: 1 }]
});
await page.waitForTimeout(60);
await client.send('Input.dispatchTouchEvent', {
  type: 'touchMove',
  touchPoints: [{ x: 345, y: 380, id: 1 }]
});
await page.waitForTimeout(60);
await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(150);
const looked = await snap();
console.log('TOUCH_LOOK', {
  beforeYaw: beforeLook.player.yaw,
  afterYaw: looked.player.yaw,
  changed: Math.abs(looked.player.yaw - beforeLook.player.yaw) > 0.01,
  beforeAmmo: beforeLook.ammo,
  afterAmmo: looked.ammo,
  accidentalFire: looked.ammo < beforeLook.ammo
});

// Pause button.
const pause = await center('#touch-pause');
await page.mouse.move(pause.x, pause.y);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(300);
const paused = await snap();
console.log('PAUSE', { mode: paused.mode });
await shot('paused');
await page.click('#btn-resume');
await page.waitForTimeout(300);
console.log('RESUME', { mode: (await snap()).mode });

console.log('WARNINGS', warnings.length, warnings.slice(0, 5));
console.log('ERRORS', errors.length, errors.slice(0, 5));

await browser.close();
server.close();
if (errors.length > 0) process.exit(1);
