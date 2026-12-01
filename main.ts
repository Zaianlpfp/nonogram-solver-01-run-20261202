import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, readPuzzle, gridText } from './solver.ts';

type Puzzle = ReturnType<typeof readPuzzle>;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const ids = readdirSync(I).sort();
const puzzles: { id: string; p: Puzzle }[] = ids.map((id) => ({
  id,
  p: readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8')),
}));
// Smallest first: bank the cheap wins, spend the leftover budget on the big ones.
puzzles.sort((a, b) => a.p.width * a.p.height - b.p.width * b.p.height);

const maxSide = Math.max(...puzzles.map(({ p }) => Math.max(p.width, p.height)));
const maxBlocks = Math.max(
  ...puzzles.flatMap(({ p }) => [...p.rows, ...p.cols].map((c) => c.length)),
);
const solver = new Solver(maxSide, Math.max(1, maxBlocks));

// Global work pool, split over two passes. Pass 1 gives every puzzle a modest
// cap; pass 2 spends what is left on the still-unsolved ones, smallest first.
const GLOBAL_BUDGET = 600000;
let remaining = GLOBAL_BUDGET;
const solved = new Map<string, Int8Array>();
const unsolved: { id: string; p: Puzzle }[] = [];


const DEBUG = process.env.NONO_DEBUG === '1';
const dbg = (s: string): void => {
  if (DEBUG) process.stderr.write(s + '\n');
};

for (const { id, p } of puzzles) {
  if (remaining <= 0) {
    unsolved.push({ id, p });
    continue;
  }
  const cap = Math.min(120000, remaining);
  const found = solver.search(p, cap); // search() counts work from 0 per puzzle
  dbg(`${id} pass1 solved=${found ? 1 : 0} work=${solver.work} remaining=${remaining - solver.work}`);
  remaining -= solver.work;
  if (found) solved.set(id, found);
  else unsolved.push({ id, p });
}

for (const { id, p } of unsolved) {
  if (remaining <= 0) break;
  const found = solver.search(p, remaining);
  dbg(`${id} pass2 solved=${found ? 1 : 0} work=${solver.work} remaining=${remaining - solver.work}`);
  remaining -= solver.work;
  if (found) solved.set(id, found);
}

for (const { id, p } of puzzles) {
  const grid = solved.get(id) ?? new Int8Array(p.width * p.height);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(p, grid));
}
