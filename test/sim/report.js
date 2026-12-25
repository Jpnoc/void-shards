'use strict';
// Prints win rates. Usage: npm run sim -- [levels] [games per level], e.g. npm run sim -- 16-20 400
const { loadLevels } = require('./harness');
const { simulate } = require('./pool');

(async () => {
  const [from, to = from] = (process.argv[2] || `1-${loadLevels().length}`).split('-').map(Number), games = Number(process.argv[3] || 400);
  const counts = {};
  for (let level = from; level <= to; level++) counts[level] = games;
  for (const [level, pending] of Object.entries(simulate(counts))) {
    const played = await pending, count = o => played.filter(g => g.outcome === o).length, problems = played.flatMap(g => g.problems);
    console.log(`Level ${level}: won ${(count('won') / games * 100).toFixed(0)}% (${count('won')}/${games}), lost to a bomb ${count('lost')}, out of moves ${count('offer')}, problems ${problems.length}`);
    for (const p of problems.slice(0, 3)) console.log('  ' + p);
  }
})();
