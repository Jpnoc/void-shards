'use strict';
// A bot plays every level many times. Fails if a game crashes, freezes or leaves holes in the board,
// or if a level has become clearly easier or harder than the win rate listed here.
const test = require('node:test'), assert = require('node:assert/strict');
const { loadLevels } = require('./sim/harness');
const { simulate } = require('./sim/pool');

// Bot win rate per level in percent, measured over 400 games (npm run sim).
// After changing a level's difficulty on purpose, measure it again and update its number.
const WIN_RATE = {
  1: 100, 2: 100, 3: 100, 4: 89, 5: 99, 6: 81, 7: 30, 8: 96, 9: 42, 10: 54,
  11: 6, 12: 7, 13: 29, 14: 39, 15: 4, 16: 7, 17: 13, 18: 15, 19: 9, 20: 8,
};
// Rarely won levels need more games before "never won" means something.
const gamesFor = level => (WIN_RATE[level] >= 25 ? 60 : 200);

// Fewest and most wins that luck still explains at the listed rate. Anything outside has less than
// a 1 in 2000 chance on that side. A level that is never won always fails.
function allowedWins(percent, games) {
  const p = Math.min(0.99, Math.max(0.01, percent / 100)), RARE = 1 / 2000;
  const chance = [(1 - p) ** games]; // chance[k] = probability of exactly k wins
  for (let k = 1; k <= games; k++) chance[k] = chance[k - 1] * (games - k + 1) / k * p / (1 - p);
  let min = 0, max = games;
  for (let sum = chance[0]; sum < RARE; sum += chance[++min]);
  for (let sum = chance[games]; sum < RARE; sum += chance[--max]);
  return [Math.max(1, min), max];
}

const levels = loadLevels().map((_, i) => i + 1);
const results = simulate(Object.fromEntries(levels.map(l => [l, gamesFor(l)])));
for (const pending of Object.values(results)) pending.catch(() => {}); // reported by the level's own test

for (const level of levels) {
  test(`level ${level}`, async t => {
    const played = await results[level], games = played.length;
    const wins = played.filter(g => g.outcome === 'won').length;
    t.diagnostic(`level ${level}: bot won ${wins} of ${games} (${Math.round(wins / games * 100)}%)`);

    const broken = played.filter(g => g.problems.length);
    assert.equal(broken.length, 0, `${broken.length} of ${games} games broke. First one (seed ${broken[0]?.seed}): ${broken[0]?.problems[0]}`);

    assert.ok(level in WIN_RATE, `level ${level} is new: measure it with "npm run sim -- ${level}" and add it to WIN_RATE`);
    const [min, max] = allowedWins(WIN_RATE[level], games);
    assert.ok(wins >= min, `level ${level} got harder: ${wins} wins in ${games} games, expected ${min} to ${max}`);
    assert.ok(wins <= max, `level ${level} got easier: ${wins} wins in ${games} games, expected ${min} to ${max}`);
  });
}
