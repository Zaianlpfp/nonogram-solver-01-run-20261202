// Nonogram solver entry: answers every instance of a set in one run.
// Usage (local): MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
// Grader: node /bot/main.ts with /input and /output mounted.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, readPuzzle, gridText } from './solver.ts';

const IN = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

type Item = { id: string; p: ReturnType<typeof readPuzzle> };

const ids = readdirSync(IN).sort();
const all: Item[] = ids.map((id) => ({
  id,
  p: readPuzzle(readFileSync(join(IN, id, 'puzzle.txt'), 'utf8')),
}));
// Smallest first: bank the cheap wins, spend the leftover budget on the big ones.
all.sort((a, b) => a.p.width * a.p.height - b.p.width * b.p.height);

const topSide = Math.max(1, ...all.map(({ p }) => Math.max(p.width, p.height)));
const topBlocks = Math.max(...all.flatMap(({ p }) => [...p.rows, ...p.cols].map((c) => c.length)));
const solver = new Solver(topSide, Math.max(1, topBlocks));

// One work pool across the set, split over two passes. Pass 1 gives every
// puzzle a modest cap; pass 2 spends what is left on the still-unsolved ones,
// smallest first. PASS1_CAP is deliberately below the whole pool: the big
// 60-70 puzzles can swallow a full pass-1 cap in root probing alone, so the
// remainder must stay available for a second attempt on them.
const TOTAL_WORK = 600000;
const PASS1_CAP = 120000;
let left = TOTAL_WORK;
const done = new Map<string, Int8Array>();
const todo: Item[] = [];

const DEBUG = process.env.NONO_DEBUG === '1';
const log = (s: string): void => {
  if (DEBUG) process.stderr.write(s + '\n');
};

for (const item of all) {
  if (left <= 0) {
    todo.push(item);
    continue;
  }
  const found = solver.search(item.p, Math.min(PASS1_CAP, left));
  log(`${item.id} pass1 solved=${found ? 1 : 0} work=${solver.work} left=${left - solver.work}`);
  left -= solver.work;
  if (found) done.set(item.id, found);
  else todo.push(item);
}

for (const item of todo) {
  if (left <= 0) break;
  const found = solver.search(item.p, left);
  log(`${item.id} pass2 solved=${found ? 1 : 0} work=${solver.work} left=${left - solver.work}`);
  left -= solver.work;
  if (found) done.set(item.id, found);
}

for (const { id, p } of all) {
  const grid = done.get(id) ?? new Int8Array(p.width * p.height);
  mkdirSync(join(OUT, id), { recursive: true });
  writeFileSync(join(OUT, id, 'solution.txt'), gridText(p, grid));
}
