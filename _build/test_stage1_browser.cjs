'use strict';
// Stage 1 browser checks for the unified guide: history/Back navigation, deep links,
// URL sync, deduplicated Pro pages, accessibility and PWA files.
// Needs HTTP (service worker), so a tiny static server with the Vercel root rewrite is started here.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.CUBE_PLAYWRIGHT || 'playwright');

const rootPath = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/vnd.microsoft.icon', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
let browser, server, base;

before(async () => {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/cube-solving.html';
    const file = path.join(rootPath, p);
    if (!file.startsWith(rootPath) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/';
  // Same browser as the other suites (Edge); fall back to Chrome where Edge is not installed.
  if (process.env.CUBE_BROWSER_CHANNEL) {
    browser = await chromium.launch({ headless: true, channel: process.env.CUBE_BROWSER_CHANNEL });
  } else {
    try { browser = await chromium.launch({ headless: true, channel: 'msedge' }); }
    catch (e) { browser = await chromium.launch({ headless: true, channel: 'chrome' }); }
  }
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open(url = base, width = 360, storage) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [], bad = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  if (storage) {
    await page.goto(base);
    await page.evaluate(s => { for (const k in s) localStorage.setItem(k, s[k]); }, storage);
  }
  await page.goto(url);
  await page.waitForSelector('.guide3', { state: 'attached' });
  await page.waitForTimeout(150);
  return { context, page, errors, bad };
}

const snap = page => page.evaluate(() => ({
  hash: location.hash,
  cube: document.body.dataset.cube,
  level: document.body.dataset.level,
  depth: history.state && history.state.cs ? history.state.depth : null,
  backHidden: document.getElementById('tb-back').hidden,
  dialogs: document.querySelectorAll('dialog[open]').length,
  visible: [...document.querySelectorAll('[data-g2-page],[data-g2p-page],[data-g3-page],[data-g3p-page],[data-gpy-page],[data-gpp-page]')]
    .filter(n => !n.hidden && n.getClientRects().length)
    .map(n => [...n.attributes].find(a => /^data-g.*-page$/.test(a.name)).value),
}));

test('deep link #a2-s2 opens 2x2 beginner step 2 even when 3x3 was saved', async () => {
  const { context, page } = await open(base, 360, { 'cubes-state-v1': JSON.stringify({ cube: 'a3', level: 'beginner' }) });
  try {
    await page.goto(base + '#a2-s2');
    await page.reload();
    await page.waitForTimeout(150);
    const s = await snap(page);
    assert.equal(s.cube, 'a2');
    assert.equal(s.level, 'beginner');
    assert.deepEqual(s.visible, ['2']);
    assert.equal(s.depth, 1);
    assert.equal(s.backHidden, false);
  } finally { await context.close(); }
});

test('deep link #a3-s4 and Pro deep links select the right puzzle and level', async () => {
  const { context, page } = await open(base + '#a2-s2');
  try {
    for (const [hash, cube, level, pg] of [['#a3-s4', 'a3', 'beginner', '4'], ['#a2-cll', 'a2', 'pro', '4'],
      ['#py-l4e', 'py', 'pro', '2'], ['#py-s3', 'py', 'beginner', '3'], ['#a3-pll', 'a3', 'pro', '4']]) {
      await page.goto(base + hash);
      await page.reload();
      await page.waitForTimeout(150);
      const s = await snap(page);
      assert.equal(s.cube, cube, hash);
      assert.equal(s.level, level, hash);
      assert.deepEqual(s.visible, [pg], hash);
    }
  } finally { await context.close(); }
});

test('deep link puts home underneath: Back goes to intro, next Back leaves the app', async () => {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await context.newPage();
  try {
    await page.goto('about:blank');
    await page.goto(base + '#a2-s2');
    await page.waitForTimeout(150);
    await page.goBack();
    await page.waitForTimeout(150);
    let s = await snap(page);
    assert.equal(page.url().startsWith(base), true);
    assert.deepEqual(s.visible, ['intro']);
    assert.equal(s.cube, 'a2');
    assert.equal(s.depth, 0);
    assert.equal(s.backHidden, true);
    await page.goBack();
    await page.waitForTimeout(150);
    assert.equal(page.url(), 'about:blank');
  } finally { await context.close(); }
});

test('step navigation updates the URL and Back returns one step', async () => {
  const { context, page } = await open(base);
  try {
    let s = await snap(page);
    assert.equal(s.hash, '');
    assert.equal(s.backHidden, true);
    await page.locator('[data-g3-next]').click();
    s = await snap(page);
    assert.equal(s.hash, '#a3-s1');
    assert.equal(s.backHidden, false);
    await page.locator('[data-g3-next]').click();
    s = await snap(page);
    assert.equal(s.hash, '#a3-s2');
    await page.reload();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.equal(s.hash, '#a3-s2', 'reload keeps the current step, not a stale hash');
    assert.deepEqual(s.visible, ['2']);
    await page.goBack();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.deepEqual(s.visible, ['intro']);
    await page.goForward();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.deepEqual(s.visible, ['2']);
    const box = await page.locator('#tb-back').boundingBox();
    assert.ok(box && box.width >= 40 && box.height >= 40, 'back arrow touch target');
    await page.locator('#tb-back').click();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.deepEqual(s.visible, ['intro']);
  } finally { await context.close(); }
});

test('puzzle and level switches are history steps', async () => {
  const { context, page } = await open(base);
  try {
    await page.locator('.tabbtn[data-cube="py"]').click();
    await page.locator('.tabbtn[data-level="pro"]').click();
    let s = await snap(page);
    assert.equal(s.hash, '#py-cfop');
    await page.goBack();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.equal(s.cube, 'py');
    assert.equal(s.level, 'beginner');
    await page.goBack();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.equal(s.cube, 'a3');
    assert.equal(s.level, 'beginner');
    assert.equal(s.depth, 0);
  } finally { await context.close(); }
});

test('Back closes the steps menu and the move explanation dialog', async () => {
  const { context, page } = await open(base + '#a3-s2');
  try {
    await page.locator('[data-g3-menu]').click();
    let s = await snap(page);
    assert.equal(s.dialogs, 1);
    await page.goBack();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.equal(s.dialogs, 0);
    assert.deepEqual(s.visible, ['2']);
    await page.locator('[data-g3-page="2"] [data-alg] button').first().click();
    s = await snap(page);
    assert.equal(s.dialogs, 1);
    await page.goBack();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.equal(s.dialogs, 0);
    assert.deepEqual(s.visible, ['2']);
    // Closing with the dialog button removes the dialog history entry too.
    await page.locator('[data-g3-menu]').click();
    await page.locator('[data-g3-close]').click();
    await page.waitForTimeout(200);
    s = await snap(page);
    assert.equal(s.dialogs, 0);
    await page.goBack();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.deepEqual(s.visible, ['intro']);
    // Choosing another step in the menu replaces the dialog entry.
    await page.locator('[data-g3-next]').click();
    await page.locator('[data-g3-menu]').click();
    await page.locator('.g3-menu-list button').filter({ hasText: '5.' }).click();
    await page.waitForTimeout(100);
    s = await snap(page);
    assert.equal(s.hash, '#a3-s5');
    await page.goBack();
    await page.waitForTimeout(150);
    s = await snap(page);
    assert.deepEqual(s.visible, ['1']);
    assert.equal(s.dialogs, 0);
  } finally { await context.close(); }
});

for (const width of [320, 360]) {
  test('no overflow, no errors, no 404s on all 40 pages at ' + width + 'px', async () => {
    const { context, page, errors, bad } = await open(base, width);
    try {
      const guides = [['a2', 'beginner', 'g2'], ['a2', 'pro', 'g2p'], ['a3', 'beginner', 'g3'],
        ['a3', 'pro', 'g3p'], ['py', 'beginner', 'gpy'], ['py', 'pro', 'gpp']];
      let count = 0;
      for (const [cube, level, ns] of guides) {
        await page.locator('.tabbtn[data-cube="' + cube + '"]').click();
        await page.locator('.tabbtn[data-level="' + level + '"]').click();
        const pages = await page.evaluate(ns => [...document.querySelectorAll('[data-' + ns + '-page]')].map(n => n.getAttribute('data-' + ns + '-page')), ns);
        for (const pg of pages) {
          await page.evaluate(([ns, pg]) => document.querySelector('[data-' + ns + '-page]').parentElement.cubeGuide.show(pg), [ns, pg]);
          await page.evaluate(() => document.querySelectorAll('details').forEach(d => { if (d.closest('[class$="-page"]:not([hidden])')) d.open = true; }));
          count++;
          const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert.ok(over <= 0, cube + '/' + level + '/' + pg + ' overflow ' + over);
          const unnamed = await page.evaluate(() => [...document.querySelectorAll('svg')].filter(s =>
            (s.getAttribute('role') === 'img' && !s.getAttribute('aria-label') && !s.getAttribute('aria-labelledby')) ||
            (s.getAttribute('aria-hidden') !== 'true' && !s.getAttribute('aria-label') && !s.getAttribute('aria-labelledby'))).length);
          assert.equal(unnamed, 0, cube + '/' + level + '/' + pg + ' unnamed svg');
          const h1 = await page.evaluate(() => [...document.querySelectorAll('h1')].filter(h => h.getClientRects().length).length);
          assert.equal(h1, 1, cube + '/' + level + '/' + pg + ' visible h1 count');
          const legacy = await page.evaluate(() => [...document.querySelectorAll('#a2-cheat, #a2-padomi, #py-padomi')].length);
          assert.equal(legacy, 0);
        }
      }
      assert.equal(count, 40);
      assert.deepEqual(errors, []);
      assert.deepEqual(bad, []);
    } finally { await context.close(); }
  });
}

test('aria-pressed follows puzzle/level switches and Back', async () => {
  const { context, page } = await open(base);
  const pressed = () => page.evaluate(() => [...document.querySelectorAll('.cubebtn, .lvlbtn')]
    .filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.cube || b.dataset.level).sort());
  try {
    assert.deepEqual(await pressed(), ['a3', 'beginner']);
    await page.locator('.tabbtn[data-cube="a2"]').click();
    await page.locator('.tabbtn[data-level="pro"]').click();
    assert.deepEqual(await pressed(), ['a2', 'pro']);
    await page.goBack();
    await page.waitForTimeout(150);
    assert.deepEqual(await pressed(), ['a2', 'beginner']);
  } finally { await context.close(); }
});

test('service worker registers, manifest and icons load, wake lock toggle works', async () => {
  const { context, page, errors, bad } = await open(base);
  try {
    await page.waitForTimeout(800);
    const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return r && r.active ? r.active.state : null; });
    assert.equal(sw, 'activated');
    for (const f of ['manifest.webmanifest', 'sw.js', 'favicon.ico', 'icon.svg', 'icon-192.png', 'icon-512.png']) {
      const res = await page.request.get(base + f);
      assert.equal(res.status(), 200, f);
    }
    const wake = page.locator('#tb-wake');
    assert.equal(await wake.isVisible(), true);
    await wake.click();
    assert.equal(await wake.getAttribute('aria-pressed'), 'true');
    await wake.click();
    assert.equal(await wake.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(errors, []);
    assert.deepEqual(bad, []);
  } finally { await context.close(); }
});

test('offline reload works after the service worker cached the shell', async () => {
  const { context, page } = await open(base);
  try {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForTimeout(500);
    await context.setOffline(true);
    await page.goto(base + '#a3-s3');
    await page.waitForSelector('.guide3', { state: 'attached' });
    const s = await snap(page);
    assert.equal(s.cube, 'a3');
    assert.deepEqual(s.visible, ['3']);
  } finally { await context.setOffline(false); await context.close(); }
});
