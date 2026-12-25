'use strict';
// A greedy bot that plays one game of a level. It uses no boosters or continues, so its win rates
// only compare levels with each other; people win more often.
const { createGame, mulberry32 } = require('./harness');
const ROWS = 8, COLS = 8;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const onBoard = ([r, c]) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

function eachGem(vs, fn) { for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const g = vs.gemAt(r, c); if (g) fn(g, r, c); } }

function openGoals(vs) {
  const left = vs.goalRemaining(), need = { ice: false, stone: false, corrupt: false, bombs: false, collect: new Set() };
  vs.goals.forEach((g, i) => { if (left[i] > 0) { if (g.type === 'collect') need.collect.add(g.color); else need[g.type] = true; } });
  return need;
}

// Cells a special shard clears when it goes off at r, c.
function blastArea(vs, g, r, c) {
  const out = [];
  if (g.special === 'row') for (let i = 0; i < COLS; i++) out.push([r, i]);
  else if (g.special === 'col') for (let i = 0; i < ROWS; i++) out.push([i, c]);
  else if (g.special === 'nova') { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push([r + i, c + j]); }
  else if (g.special === 'prism') {
    const counts = new Array(6).fill(0); eachGem(vs, x => { if (!x.special) counts[x.color]++; });
    const color = counts.indexOf(Math.max(...counts));
    eachGem(vs, (x, rr, cc) => { if (x.color === color && !x.special) out.push([rr, cc]); });
  }
  return out.filter(onBoard);
}

// Cells cleared by swapping two specials, or a prism with anything.
function comboArea(vs, g1, g2, a, b) {
  const cells = [a, b], [r, c] = a;
  if (g1.special === 'prism' || g2.special === 'prism') {
    const other = g1.special === 'prism' ? g2 : g1;
    if (other.special === 'prism') { for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) cells.push([i, j]); return cells; }
    eachGem(vs, (x, i, j) => { if (x.color === other.color && !x.special) cells.push([i, j]); });
    if (other.special) {
      for (const [i, j] of cells.slice()) {
        if (other.special === 'nova') { for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) cells.push([i + y, j + x]); }
        else for (let x = 0; x < COLS; x++) cells.push([i, x]);
      }
    }
  } else {
    const novas = (g1.special === 'nova') + (g2.special === 'nova');
    if (novas === 2) { for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) cells.push([r + i, c + j]); }
    else for (let d = -(novas); d <= novas; d++) { for (let i = 0; i < COLS; i++) cells.push([r + d, i]); for (let i = 0; i < ROWS; i++) cells.push([i, c + d]); }
  }
  return cells.filter(onBoard);
}

// Worth of clearing these cells, given the goals still open.
function scoreCells(vs, need, cleared, matched, shatter) {
  const seen = new Set(), hitBlocks = new Set(), queue = cleared.slice(); let v = 0;
  while (queue.length) {
    const [r, c] = queue.shift(), k = r * COLS + c; if (seen.has(k)) continue; seen.add(k);
    const cell = vs.cellAt(r, c); if (!cell) continue;
    if (cell.block) { hitBlocks.add(k); continue; }
    const g = cell.gem; if (g && g.special && !g.locked) queue.push(...blastArea(vs, g, r, c));
  }
  for (const k of matched) {
    const r = Math.floor(k / COLS), c = k % COLS;
    for (const [dr, dc] of SIDES) { const n = vs.cellAt(r + dr, c + dc); if (n && n.block) hitBlocks.add((r + dr) * COLS + c + dc); }
  }
  for (const k of seen) {
    const r = Math.floor(k / COLS), cell = vs.cellAt(r, k % COLS); if (!cell || cell.block || !cell.gem) continue;
    const g = cell.gem;
    v += 1 + r * 0.05;
    if (cell.ice && need.ice) v += shatter ? 7 * cell.ice : 7;
    if (g.locked) v += 2;
    if (g.bomb) v += 12 + 60 / Math.max(1, g.bomb);
    if (need.collect.has(g.color) && g.special !== 'prism') v += 3;
  }
  let hitsCorruption = false;
  for (const k of hitBlocks) {
    const { block } = vs.cellAt(Math.floor(k / COLS), k % COLS);
    if (block.type === 'stone' && need.stone) v += 7;
    if (block.type === 'corrupt' && need.corrupt) { v += 9; hitsCorruption = true; }
  }
  return hitsCorruption ? v + 10 : v; // hitting any corruption stops it spreading this turn
}

function chooseMove(vs, rng) {
  const need = openGoals(vs);
  let best = null, bestV = -1;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!vs.swappable(r, c)) continue;
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const a = [r, c], b = [r + dr, c + dc]; if (!vs.swappable(...b)) continue;
      const g1 = vs.gemAt(...a), g2 = vs.gemAt(...b);
      let v = -1;
      if ((g1.special && g2.special) || g1.special === 'prism' || g2.special === 'prism') {
        const others = comboArea(vs, g1, g2, a, b).filter(([i, j]) => !((i === a[0] && j === a[1]) || (i === b[0] && j === b[1])));
        v = scoreCells(vs, need, others, [], true) + 15;
      } else {
        vs.rawSwap(a, b);
        if (vs.hasMatchAt(...a) || vs.hasMatchAt(...b)) {
          const cells = [], matched = new Set(); let bonus = 0;
          for (const group of vs.findMatches()) {
            for (const [i, j] of group.cells) { cells.push([i, j]); matched.add(i * COLS + j); }
            const longest = Math.max(...group.runs.map(x => x.cells.length));
            if (longest >= 5) bonus += 25; else if (new Set(group.runs.map(x => x.dir)).size === 2) bonus += 12; else if (longest === 4) bonus += 8;
          }
          v = scoreCells(vs, need, cells, matched, false) + bonus;
        }
        vs.rawSwap(a, b);
      }
      if (v < 0) continue;
      v += rng() * 0.5;
      if (v > bestV) { bestV = v; best = [a, b]; }
    }
  }
  return best;
}

// Plays one game. outcome: 'won', 'lost' (a bomb went off) or 'offer' (out of moves).
// problems lists anything that should never happen, whatever the outcome.
async function playGame(levelNo, seed) {
  const problems = [], { vs, frame, errors } = createGame(seed), rng = mulberry32(seed * 7 + 3);
  await frame();
  vs.startLevel(levelNo - 1);
  for (let i = 0; i < 40; i++) await frame();
  for (let turn = 1; vs.state === 'play'; turn++) {
    const move = chooseMove(vs, rng);
    if (!move) { problems.push(`no move available on turn ${turn}`); break; }
    vs.attemptSwap(...move);
    let frames = 0;
    do await frame(); while (vs.busy && vs.state === 'play' && ++frames < 6000);
    if (frames >= 6000) { problems.push(`board still busy 5 minutes after turn ${turn}`); break; }
    if (turn >= 200) { problems.push('level did not end within 200 turns'); break; }
  }
  const outcome = vs.state, goalsLeft = vs.goalRemaining();
  if (outcome === 'won') for (let i = 0; i < 400; i++) await frame(); // play out the win sequence
  let empty = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const cell = vs.cellAt(r, c); if (cell && !cell.block && !cell.gem) empty++; }
  if (empty) problems.push(`${empty} empty cells left on the board`);
  return { outcome, goalsLeft, problems: problems.concat(errors) };
}

module.exports = { playGame };
