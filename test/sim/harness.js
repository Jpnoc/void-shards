'use strict';
// Runs the real game code from www/ without a browser: DOM and audio are stubbed, the clock is
// fake (so games finish in milliseconds) and Math.random is seeded (so every run repeats exactly).
const fs = require('fs'), path = require('path'), vm = require('vm');

const WWW = path.join(__dirname, '..', '..', 'www');

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// An object that accepts any property, call or constructor and does nothing.
function makeStub() {
  const cache = new Map();
  return new Proxy(function () {}, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (!cache.has(k)) cache.set(k, makeStub());
      return cache.get(k);
    },
    set(t, k, v) { cache.set(k, v); return true; },
    apply() { return makeStub(); },
    construct() { return makeStub(); },
  });
}

function read(file) { return fs.readFileSync(path.join(WWW, file), 'utf8'); }

// Replaces text the simulator depends on, and says so clearly if game.js no longer contains it.
function patch(src, find, replacement) {
  if (!src.includes(find)) throw new Error(`test/sim/harness.js looks for "${find}" in www/game.js, but it is gone. Update the harness to match.`);
  return src.replace(find, () => replacement);
}

function loadLevels() {
  const ctx = vm.createContext({});
  vm.runInContext(read('levels.js') + '\nthis.LEVELS = LEVELS;', ctx);
  return ctx.LEVELS;
}

function createGame(seed) {
  let now = 0, timerId = 1, rafs = [];
  const timers = new Map(), store = {}, errors = [];
  const ctx = {
    console: { log() {}, warn() {}, error: (...a) => errors.push('console.error: ' + a.join(' ')) },
    setTimeout: (fn, ms) => { const id = timerId++; timers.set(id, { t: now + (ms || 0), fn }); return id; },
    clearTimeout: id => timers.delete(id),
    setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: fn => { rafs.push(fn); return 1; },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    navigator: { vibrate() {} },
    performance: { now: () => now },
    Date,
    document: makeStub(),
    Audio2: makeStub(),
    Ads: { init() {}, showRewarded: async () => false, isReady: () => false },
  };
  ctx.window = ctx; ctx.innerWidth = 400; ctx.innerHeight = 800; ctx.devicePixelRatio = 1;
  ctx.addEventListener = () => {};
  vm.createContext(ctx);
  vm.runInContext(`Math.random = (${mulberry32.toString()})(${seed >>> 0});`, ctx);
  // top-level const declarations stay script-scoped, so re-export them for the scripts that follow
  vm.runInContext(read('config.js') + '\nthis.CONFIG = CONFIG;', ctx);
  vm.runInContext(read('economy.js') + '\nthis.Economy = Economy;', ctx);
  vm.runInContext(read('levels.js') + '\nthis.LEVELS = LEVELS;', ctx);
  let src = read('game.js');
  // drawing is skipped here; test/browser.test.js covers it
  src = patch(src, 'function render() {', 'function render() { return;');
  // give the bot a view of the board
  src = patch(src, 'window.__vs = {', 'window.__vs = { get goals() { return goals; }, findMatches, rawSwap, swappable, gemAt, cellAt, hasMatchAt,');
  vm.runInContext(src, ctx, { filename: 'www/game.js' });

  async function frame(ms = 50) {
    now += ms;
    const due = rafs; rafs = [];
    for (const fn of due) fn(now);
    for (;;) { // fire due timers in time order
      let best = null, bestId = null;
      for (const [id, t] of timers) if (t.t <= now && (!best || t.t < best.t)) { best = t; bestId = id; }
      if (!best) break;
      timers.delete(bestId);
      best.fn();
      await null;
    }
    await new Promise(r => setImmediate(r));
  }
  return { vs: ctx.__vs, frame, errors };
}

module.exports = { createGame, loadLevels, mulberry32 };
