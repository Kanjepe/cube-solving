'use strict';
// Stage 2 browser checks: compact wake button, Pro filters, progress data,
// random scrambles, timer, visual drill and the 3D demo.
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
  try { browser = await chromium.launch({ headless: true, channel: 'msedge' }); }
  catch (e) { browser = await chromium.launch({ headless: true, channel: 'chrome' }); }
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open(hash, width) {
  const page = await browser.newPage({ viewport: { width: width || 360, height: 800 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  await page.goto(base + (hash || ''), { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(250);
  page._errors = errors;
  return page;
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const width of [320, 360]) {
  test('compact wake button stays on one topbar row at ' + width, async () => {
    const page = await open('', width);
    const home = await page.evaluate(() => {
      const wake = document.getElementById('tb-wake');
      const r = wake.getBoundingClientRect();
      const tops = [...document.querySelector('.tb-row').children].filter(e => !e.hidden && e.getBoundingClientRect().width > 0).map(e => Math.round(e.getBoundingClientRect().top));
      return { w: r.width, text: wake.textContent.trim(), label: wake.getAttribute('aria-label'), title: wake.getAttribute('title'), tops, scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    assert.ok(home.w <= 36.5, 'wake width ' + home.w);
    assert.equal(home.label, 'Ekrāns nomodā');
    assert.equal(home.title, 'Ekrāns nomodā');
    assert.equal(home.text, '💡');
    assert.equal(home.scroll, 0);
    assert.ok(Math.max(...home.tops) - Math.min(...home.tops) < 8, 'wrapped ' + home.tops);
    await page.evaluate(() => { location.hash = '#a3-s1'; });
    await page.waitForTimeout(250);
    const step = await page.evaluate(() => {
      const tops = [...document.querySelector('.tb-row').children].filter(e => !e.hidden && e.getBoundingClientRect().width > 0).map(e => Math.round(e.getBoundingClientRect().top));
      return { back: !document.getElementById('tb-back').hidden, tops, scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    assert.equal(step.back, true);
    assert.equal(step.scroll, 0);
    assert.ok(Math.max(...step.tops) - Math.min(...step.tops) < 12, 'wrapped with back ' + step.tops);
    assert.deepEqual(page._errors, []);
    await page.close();
  });
}

test('Pro search and unlearned filter work on 2x2, 3x3 and Pyraminx', async () => {
  const page = await open('');
  const cases = [
    { cube: 'a2', guide: '.guide2pro', hash: '#a2-cheat-pro' },
    { cube: 'a3', guide: '.guide3pro', hash: '#a3-algs' },
    { cube: 'py', guide: '.guidepypro', hash: '#py-cheat-pro' }
  ];
  for (const c of cases) {
    await page.evaluate((hash) => { location.hash = hash; }, c.hash);
    await page.waitForTimeout(250);
    const bar = page.locator(c.guide + ' .s2-filter').locator('visible=true').first();
    const totalText = await bar.locator('.s2-filter-count').textContent();
    const total = Number((totalText.match(/\/\s*(\d+)/) || [])[1]);
    assert.ok(total > 3, c.cube + ' total ' + totalText);
    await bar.locator('input').fill('zzzz-nav-gadijuma');
    const none = await bar.locator('.s2-filter-count').textContent();
    assert.match(none, /^Redzami: 0 \//);
    assert.equal(await bar.locator('.s2-filter-clear').isVisible(), true);
    await bar.locator('.s2-filter-clear').click();
    assert.equal(await bar.locator('.s2-filter-count').textContent(), 'Redzami: ' + total + ' / ' + total);
    await bar.locator('.s2-filter-chip').click();
    assert.equal(await bar.locator('.s2-filter-chip').getAttribute('aria-pressed'), 'true');
    const unlearned = await bar.locator('.s2-filter-count').textContent();
    assert.match(unlearned, new RegExp('^Redzami: ' + total + ' / ' + total));
    await bar.locator('.s2-filter-clear').click();
  }
  assert.deepEqual(page._errors, []);
  await page.close();
});

test('progress export, import and confirmed reset', async () => {
  const page = await open('');
  await page.evaluate(() => {
    localStorage.setItem('cube3-pro-v1', JSON.stringify({ learned: { 'f2l-1': true } }));
    localStorage.setItem('cube-solving-timer-a3', JSON.stringify([1200, 1500]));
  });
  await page.locator('.guide3 .s2-progress-open').click();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.s2-progress').evaluate(d => d.open), true);
  const text = await page.locator('.s2-progress').innerText();
  assert.match(text, /šajā pārlūkā/);
  assert.match(text, /localStorage/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-s2-export]').click()]);
  assert.equal(download.suggestedFilename(), 'cube-solving-progress.json');
  const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  assert.equal(exported.app, 'cube-solving');
  assert.ok(exported.data['cube3-pro-v1'].includes('f2l-1'));
  assert.ok(exported.data['cube-solving-timer-a3']);

  await page.locator('[data-s2-reset]').click();
  assert.equal(await page.locator('[data-s2-confirm]').isVisible(), true);
  assert.equal(await page.evaluate(() => localStorage.getItem('cube3-pro-v1') !== null), true);
  await page.locator('[data-s2-reset-no]').click();
  assert.equal(await page.locator('[data-s2-confirm]').isVisible(), false);
  assert.equal(await page.evaluate(() => localStorage.getItem('cube3-pro-v1') !== null), true);

  const bad = path.join('/tmp', 'cube-bad-progress.json');
  fs.writeFileSync(bad, '{not json');
  await page.locator('[data-s2-file]').setInputFiles(bad);
  await page.waitForTimeout(150);
  assert.match(await page.locator('[data-s2-msg]').textContent(), /nav derīgs JSON/);

  const good = path.join('/tmp', 'cube-good-progress.json');
  fs.writeFileSync(good, JSON.stringify({ app: 'cube-solving', version: 1, data: { 'cube3-pro-v1': JSON.stringify({ learned: { 'pll-1': true } }) } }));
  await page.locator('[data-s2-file]').setInputFiles(good);
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cube3-pro-v1')).learned['pll-1']), true);

  if (await page.locator('.s2-progress').evaluate(d => d.open)) await page.locator('.s2-progress-close').click();
  await page.locator('.guide3 .s2-progress-open').click();
  await page.locator('[data-s2-reset]').click();
  await page.locator('[data-s2-reset-yes]').click();
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('cube3-pro-v1') || '{}'));
  assert.deepEqual(after.learned || {}, {});
  assert.equal(await page.evaluate(() => localStorage.getItem('cube-solving-timer-a3')), null);
  assert.deepEqual(page._errors, []);
  await page.close();
});

test('random scrambles and solve timer', async () => {
  const page = await open('');
  const specs = [
    { cube: 'a2', guide: '.guide2', hash: '#a2-scramble' },
    { cube: 'a3', guide: '.guide3', hash: '#a3-scramble' },
    { cube: 'py', guide: '.guidepy', hash: '#py-scramble' }
  ];
  for (const s of specs) {
    await page.evaluate((cube) => { document.querySelector('.cubebtn[data-cube="' + cube + '"]').click(); }, s.cube);
    await page.evaluate((hash) => { location.hash = hash; }, s.hash);
    await page.waitForTimeout(250);
    const btn = page.locator(s.guide + ' .s2-random-btn');
    assert.equal(await btn.isVisible(), true, s.cube + ' random button');
    await btn.click();
    const alg = await page.locator(s.guide + ' .s2-random-out').getAttribute('data-alg');
    const moves = alg.trim().split(/\s+/);
    if (s.cube === 'a2') {
      assert.ok(moves.length >= 9 && moves.length <= 11, alg);
      moves.forEach(m => assert.match(m, /^[RUF](2|')?$/));
    } else if (s.cube === 'a3') {
      assert.equal(moves.length, 20, alg);
      moves.forEach(m => assert.match(m, /^[RLUDFB](2|')?$/));
    } else {
      const axial = moves.filter(m => m[0] === m[0].toUpperCase());
      assert.ok(axial.length >= 8 && axial.length <= 10, alg);
      moves.forEach(m => assert.match(m, /^[ULRBulrb]'?$/));
    }
    const timer = page.locator(s.guide + ' .s2-timer');
    assert.equal(await timer.isVisible(), true, s.cube + ' timer');
    assert.equal(await timer.locator('.s2-timer-display').textContent(), '00.00');
    await timer.locator('.s2-timer-display').click();
    await page.waitForTimeout(250);
    await timer.locator('.s2-timer-display').click();
    const last = await timer.locator('[data-s2-last]').textContent();
    assert.notEqual(last, '—');
    const stored = await page.evaluate((cube) => JSON.parse(localStorage.getItem('cube-solving-timer-' + cube) || '[]'), s.cube);
    assert.ok(stored.length >= 1);
  }
  assert.deepEqual(page._errors, []);
  await page.close();
});

test('visual drill hides setup and reveals the algorithm', async () => {
  const page = await open('#a3-drill');
  const toggle = page.locator('.guide3pro .s2-visual-toggle');
  assert.equal(await toggle.isVisible(), true);
  await toggle.click();
  const on = await page.evaluate(() => {
    const d = document.querySelector('.guide3pro [data-g3p-drill]');
    return {
      pressed: document.querySelector('.guide3pro .s2-visual-toggle').getAttribute('aria-pressed'),
      setupHidden: d.querySelector('[data-g3p-drill-setup]').hidden,
      figure: !!d.querySelector('[data-g3p-drill-figure]').offsetParent,
      algHidden: d.querySelector('[data-g3p-drill-alg]').hidden,
      reveal: d.querySelector('[data-g3p-drill-reveal]').textContent,
      stored: localStorage.getItem('cube-solving-visual-drill')
    };
  });
  assert.equal(on.pressed, 'true');
  assert.equal(on.setupHidden, true);
  assert.equal(on.figure, true);
  assert.equal(on.algHidden, true);
  assert.equal(on.reveal, 'Parādīt algoritmu');
  assert.equal(on.stored, 'true');
  await page.locator('.guide3pro [data-g3p-drill-reveal]').click();
  await page.waitForTimeout(80);
  const rev = await page.evaluate(() => {
    const d = document.querySelector('.guide3pro [data-g3p-drill]');
    return { algHidden: d.querySelector('[data-g3p-drill-alg]').hidden, text: d.querySelector('[data-g3p-drill-alg]').textContent.trim() };
  });
  assert.equal(rev.algHidden, false);
  assert.ok(rev.text.length > 0);
  assert.deepEqual(page._errors, []);
  await page.close();
});

test('3D demo opens, steps, drags and closes on Back for all three puzzles', async () => {
  const page = await open('');
  const specs = [
    { cube: 'a2', guide: '.guide2' },
    { cube: 'a3', guide: '.guide3' },
    { cube: 'py', guide: '.guidepy' }
  ];
  for (const s of specs) {
    await page.evaluate((cube) => {
      document.querySelector('.cubebtn[data-cube="' + cube + '"]').click();
      document.querySelector('.lvlbtn[data-level="beginner"]').click();
    }, s.cube);
    await page.waitForTimeout(150);
    await page.evaluate((guide) => {
      const b = [...document.querySelectorAll(guide + ' .s2-3d-open')].find(x => x.offsetParent) || document.querySelector(guide + ' .s2-3d-open');
      b.click();
    }, s.guide);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.CubeStage2Demo.isOpen()), true, s.cube);
    let st = await page.evaluate(() => window.CubeStage2Demo.state());
    assert.equal(st.step, 0);
    assert.ok(st.polys > 5, s.cube + ' blank canvas ' + st.polys);
    const painted = await page.evaluate(() => {
      const cv = document.querySelector('.s2-3d-canvas');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    });
    assert.ok(painted > 200, s.cube + ' painted ' + painted);
    await page.click('[data-s2-next]');
    await page.waitForTimeout(450);
    st = await page.evaluate(() => window.CubeStage2Demo.state());
    assert.equal(st.step, 1, s.cube + ' next');
    await page.click('[data-s2-prev]');
    await page.waitForTimeout(450);
    st = await page.evaluate(() => window.CubeStage2Demo.state());
    assert.equal(st.step, 0, s.cube + ' prev');
    await page.click('[data-s2-play]');
    await page.waitForTimeout(700);
    st = await page.evaluate(() => window.CubeStage2Demo.state());
    assert.ok(st.step >= 1, s.cube + ' play ' + st.step);
    const box = await page.locator('.s2-3d-canvas').boundingBox();
    const yaw = st.yaw;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 20, { steps: 6 });
    await page.mouse.up();
    st = await page.evaluate(() => window.CubeStage2Demo.state());
    assert.notEqual(st.yaw, yaw, s.cube + ' drag');
    await page.goBack();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.CubeStage2Demo.isOpen()), false, s.cube + ' back');
  }
  assert.deepEqual(page._errors, []);
  await page.close();
});

for (const width of [320, 360]) {
  test('no horizontal overflow on main views at ' + width, async () => {
    const page = await open('', width);
    for (const hash of ['', '#a2-intro', '#a3-algs', '#py-scramble', '#a3-drill']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(200);
      assert.equal(await overflow(page), 0, hash + ' at ' + width);
    }
    assert.deepEqual(page._errors, []);
    await page.close();
  });
}
