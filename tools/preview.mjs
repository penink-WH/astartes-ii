import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const bundlePath = path.join(here, 'preview.bundle.js');
await build({
  entryPoints: [path.join(here, 'preview.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: false,
  write: true,
  outfile: bundlePath,
  logLevel: 'info'
});

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.css': 'text/css; charset=utf-8'
};

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/tools/preview.html';
    if (rel === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    const filePath = path.resolve(root, '.' + rel);
    if (!filePath.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    res.writeHead(500);
    res.end(String(err));
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
console.log(`Preview server: ${base}`);

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal']
});

const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') {
    console.log(`CONSOLE ${msg.type()}: ${msg.text()}`);
    if (msg.type() === 'error') errors.push(msg.text());
  }
});
page.on('pageerror', (err) => {
  console.log(`PAGEERROR: ${err.message}`);
  errors.push(err.message);
});

const models = [
  { name: 'bolter', views: ['hero', 'side', 'muzzle', 'top', 'grip'] },
  { name: 'xenos', views: ['hero', 'front', 'side', 'back', 'top'] },
  { name: 'marine', views: ['hero', 'front', 'side', 'back', 'top'] }
];

for (const model of models) {
  await page.goto(`${base}/tools/preview.html?model=${model.name}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 45000 });
  const state = await page.evaluate(() => ({ ready: window.__ready, error: window.__error, info: window.__modelInfo }));
  console.log(`\n=== ${model.name} ===`);
  console.log(JSON.stringify(state, null, 2));
  if (!state.ready || state.error) {
    console.error(`Model ${model.name} failed to load: ${state.error}`);
    continue;
  }
  for (const view of model.views) {
    await page.evaluate((v) => window.__setView(v), view);
    await page.waitForTimeout(350);
    const out = `/tmp/astartes-preview-${model.name}-${view}.png`;
    await page.screenshot({ path: out });
    console.log(`Screenshot: ${out}`);
  }
}

await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log(`\nErrors: ${errors.length}`);
if (errors.length) process.exitCode = 1;
