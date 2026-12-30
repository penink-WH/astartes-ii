import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  write: false,
  minify: true,
  target: 'es2020',
  logLevel: 'info'
});
const js = result.outputFiles[0].text;
const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
const out = html.replace('/*__CSS__*/', () => css).replace('/*__BUNDLE__*/', () => safeJs);
fs.writeFileSync(path.join(root, 'index.html'), out);
console.log(`Built index.html (${Buffer.byteLength(out)} bytes)`);
