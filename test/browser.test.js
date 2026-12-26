'use strict';
// Opens the game in a real browser, plays a few moves on every level and fails on any error.
// This covers what the simulated games skip: drawing, sound, the page itself.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright-core');
const { loadLevels } = require('./sim/harness');

const WWW = path.join(__dirname, '..', 'www');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const MOVES = 3, TABS = 4;

function serve() {
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname, file = path.join(WWW, name === '/' ? 'index.html' : name);
    fs.readFile(file, (err, data) => {
      if (err && name !== '/favicon.ico') { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data || '');
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Playwright's own Chromium if it is installed, otherwise the computer's Chrome or Edge.
async function openBrowser() {
  const tried = [];
  for (const options of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { return await chromium.launch(options); } catch (e) { tried.push(e.message.split('\n')[0]); }
  }
  throw new Error('No browser found. Install Chrome or Edge.\n' + tried.join('\n'));
}

async function playLevel(browser, url, level) {
  const page = await browser.newPage({ viewport: { width: 400, height: 800 } }), errors = [];
  page.on('pageerror', e => errors.push(e.stack || e.message));
  const crashed = new Promise((_, reject) => page.once('pageerror', reject)); crashed.catch(() => {}); // stops waiting on a dead game
  page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()} ${m.location().url}`); });
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__vs);
    await page.click('#btn-play'); // sound only starts after a tap on a button
    await page.evaluate(l => __vs.startLevel(l - 1), level);
    await page.waitForTimeout(1000); // shards drop in
    const start = await page.evaluate(() => __vs.moves);
    let played = 0;
    for (; played < MOVES && await page.evaluate(() => __vs.state === 'play'); played++) {
      await page.evaluate(() => { __vs.attemptSwap(...__vs.findValidMove()); });
      await Promise.race([crashed, page.waitForFunction(() => !__vs.busy || __vs.state !== 'play', null, { timeout: 30000 })]);
    }
    await page.waitForTimeout(100);
    const end = await page.evaluate(() => {
      const cv = document.getElementById('game'), px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, colors = new Set();
      for (let i = 0; i < px.length; i += 4 * 97) if (px[i + 3]) colors.add(px[i] >> 4 << 8 | px[i + 1] >> 4 << 4 | px[i + 2] >> 4);
      return { moves: __vs.moves, score: __vs.score, colors: colors.size };
    });
    assert.equal(errors.length, 0);
    assert.ok(end.moves <= start - played, `${played} moves were played but the counter went from ${start} to ${end.moves}`);
    assert.ok(end.score > 0, `no score after ${played} moves`);
    assert.ok(end.colors > 50, `the board was not drawn (${end.colors} colors on screen)`);
  } catch (e) {
    if (errors.length) throw new Error(errors.join('\n'));
    throw e;
  } finally { await page.close(); }
}

test('every level plays in a real browser without errors', async t => {
  const server = await serve(); t.after(() => server.close());
  const browser = await openBrowser(); t.after(() => browser.close());
  const url = `http://127.0.0.1:${server.address().port}/`, queue = loadLevels().map((_, i) => i + 1), failures = [];
  await Promise.all(Array.from({ length: TABS }, async () => {
    while (queue.length) { const level = queue.shift(); try { await playLevel(browser, url, level); } catch (e) { failures.push(`level ${level}: ${e.message}`); } }
  }));
  assert.equal(failures.length, 0, `${failures.length} levels failed:\n${failures.join('\n')}`);
});
