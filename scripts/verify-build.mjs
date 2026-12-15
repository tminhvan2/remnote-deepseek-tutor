import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';
import { loadEnv } from '../proxy/server.mjs';

const require = createRequire(import.meta.url);
const config = require('../playwright.config.cjs');
const root = path.resolve('dist');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
assert.equal(manifest.name, 'RemNote DeepSeek Tutor');
assert.equal(manifest.version.major, 1);
loadEnv();
const key = process.env.DEEPSEEK_API_KEY;
for (const file of fs.readdirSync(root)) {
  assert.ok(!file.startsWith('.env'), 'Build must not contain environment files');
  if (key) assert.ok(!fs.readFileSync(path.join(root, file)).includes(Buffer.from(key)), 'A secret was detected in the build');
}
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const target = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
  if (target !== root && !target.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  const file = target === root ? path.join(root, 'index.html') : target;
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'text/plain' }); res.end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true, ...config.use.launchOptions });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?preview=1`);
  await page.getByRole('heading', { name: 'DeepSeek Tutor', exact: true }).waitFor();
  assert.equal(await page.locator('.source strong').textContent(), '504 Absolutely Essential Words · Practice lesson');
  assert.equal(await page.locator('.tutor').evaluate(element => getComputedStyle(element).fontSize), '14px');
  assert.deepEqual(errors, []);
  console.log('Production preview: rendered, CSS loaded, no runtime error, no API key in dist.');
} finally {
  await browser?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
}
