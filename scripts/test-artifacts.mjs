import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const webRequire = createRequire(path.join(repoRoot, 'web', 'package.json'));
const { JSDOM } = webRequire('jsdom');

const distHtmlPath = path.join(repoRoot, 'web', 'dist', 'index.html');
const singleHtmlPath = path.join(repoRoot, 'web', 'dist-single', 'neo2-calendar.html');

console.log('[test:artifacts] Checking standard build (web/dist/)...');
assert.ok(fs.existsSync(distHtmlPath), 'web/dist/index.html must exist');
const distHtml = fs.readFileSync(distHtmlPath, 'utf8');
assert.ok(distHtml.includes("script-src 'self'"), 'Standard dist/index.html must enforce strict script-src self CSP');
assert.ok(distHtml.includes('./assets/'), 'Standard dist/index.html must use relative ./assets/ paths for subpath compatibility');

console.log('[test:artifacts] Checking self-contained singlefile build (web/dist-single/neo2-calendar.html)...');
assert.ok(fs.existsSync(singleHtmlPath), 'web/dist-single/neo2-calendar.html must exist');
const singleHtml = fs.readFileSync(singleHtmlPath, 'utf8');

// 1. No external scripts, stylesheets, or ESM module tags
assert.ok(!/<script[^>]+src=/i.test(singleHtml), 'Singlefile HTML must not contain external <script src>');
assert.ok(!/<script[^>]+type=["']module["']/i.test(singleHtml), 'Singlefile HTML must use classic <script>, not type="module"');
assert.ok(!/<link[^>]+rel=["']stylesheet["']/i.test(singleHtml), 'Singlefile HTML must inline all CSS');
assert.ok(!/fonts\.googleapis\.com/i.test(singleHtml), 'Singlefile HTML must not reference external fonts');

// 2. Verify SHA-256 CSP hash matches inline classic script body exactly
const scriptMatch = singleHtml.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'Singlefile HTML must contain inline <script>');
const inlineScript = scriptMatch[1];
const expectedHash = crypto.createHash('sha256').update(inlineScript, 'utf8').digest('base64');
assert.ok(
  singleHtml.includes(`script-src 'sha256-${expectedHash}'`),
  `Singlefile CSP SHA-256 mismatch; expected sha256-${expectedHash}`
);

// 3. Actually boot singlefile HTML inside offline JSDOM and test all 4 views
console.log('[test:artifacts] Booting singlefile HTML offline in JSDOM...');
const dom = new JSDOM(singleHtml, {
  url: 'http://localhost/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  beforeParse(window) {
    // Force offline behavior: no network fetch
    window.fetch = () => Promise.reject(new Error('offline test mode'));
    window.addEventListener('error', (e) => {
      throw e.error || new Error(e.message);
    });
  }
});

const { document } = dom.window;
const clockEl = document.querySelector('.clock-display');
assert.ok(clockEl, 'Clock display must render offline');

const cells = document.querySelectorAll('.cal-cell');
assert.equal(cells.length, 42, 'Calendar grid must always render 42 cells (6 rows x 7 cols)');

const cityEl = document.querySelector('.weather-city');
assert.ok(cityEl && cityEl.textContent.includes('武汉'), 'Default city must be 武汉');

// Allow offline weather fetch rejection microtask to settle and verify graceful fallback
await new Promise((r) => setTimeout(r, 30));
assert.ok(document.querySelector('.weather-temp')?.textContent.includes('--°'), 'Offline weather must fall back to --°');

// Click through all 4 navigation tabs and verify zero crash
const tabs = ['agenda', 'focus', 'gallery', 'calendar'];
for (const tabId of tabs) {
  const btn = document.querySelector(`[data-tab="${tabId}"]`);
  assert.ok(btn, `Nav tab ${tabId} must exist`);
  btn.click();
}
assert.ok(document.querySelector('.cal-view'), 'Returning to calendar tab must render cal-view');

dom.window.__neo2App?.destroy();
dom.window.close();
console.log('[test:artifacts] PASS: Standard dist & self-contained SHA-256 singlefile verified offline.');
