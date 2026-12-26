'use strict';
// Spreads simulated games over the CPU cores, leaving one free.
const os = require('os');
const { Worker, isMainThread, parentPort } = require('worker_threads');

const BATCH = 20;
const seedFor = (level, game) => 1000 + game * 101 + level * 7919;

if (!isMainThread) {
  const { playGame } = require('./bot');
  let stray = [];
  process.on('unhandledRejection', e => stray.push('unhandled error: ' + (e && e.stack || e)));
  parentPort.on('message', async ({ level, from, to }) => {
    const games = [];
    for (let i = from; i < to; i++) {
      const seed = seedFor(level, i); stray = [];
      let game;
      try { game = await playGame(level, seed); } catch (e) { game = { outcome: 'crashed', goalsLeft: [], problems: ['crash: ' + (e && e.stack || e)] }; }
      games.push({ seed, ...game, problems: game.problems.concat(stray) });
    }
    parentPort.postMessage(games);
  });
}

// counts: { levelNumber: games }. Returns { levelNumber: Promise<games[]> }.
function simulate(counts) {
  const queue = [], results = {};
  for (const [level, total] of Object.entries(counts)) {
    const batches = [];
    for (let from = 0; from < total; from += BATCH) {
      batches.push(new Promise((resolve, reject) => queue.push({ job: { level: +level, from, to: Math.min(total, from + BATCH) }, resolve, reject })));
    }
    results[level] = Promise.all(batches).then(b => b.flat());
  }
  const size = Math.min(queue.length, Math.max(1, os.availableParallelism() - 1));
  for (let i = 0; i < size; i++) {
    const worker = new Worker(__filename); let current;
    const next = () => { current = queue.shift(); if (current) worker.postMessage(current.job); else worker.terminate(); };
    worker.on('message', games => { current.resolve(games); next(); });
    worker.on('error', e => { if (current) current.reject(e); for (const q of queue.splice(0)) q.reject(e); });
    next();
  }
  return results;
}

module.exports = { simulate };
