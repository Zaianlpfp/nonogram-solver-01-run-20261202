// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Own implementation (written for this bounty): exact DP line solving to a fixed
// point, line probing, and depth-first search, all budgeted in counted work
// (line solves) so two runs agree byte for byte. No clock reads, no randomness,
// no network, no dependencies. Node 22, erasable TypeScript only.
//
// Usage (local): MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
// Grader: node /bot/main.ts with /input and /output mounted.

export const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

type Puzzle = { width: number; height: number; rows: number[][]; cols: number[][] };
type Status = 'solved' | 'stuck' | 'contradiction';

/** Parse puzzle.txt: "<W> <H>", then H row clues, then W column clues; "0" = no blocks. */
export function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.split(' ').map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

/** solution.txt text for a grid: '#' filled, '.' anything else, one line a row. */
export function gridText(p: Puzzle, grid: Int8Array): string {
  const out: string[] = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

/**
 * Exact line solver with reusable scratch buffers.
 * line: cells (0 unknown, 1 filled, 2 empty); clue: block lengths.
 * Writes the cells every consistent placement agrees on into out.
 * Returns false when no placement fits (contradiction).
 */
export class LineSolver {
  private fwd: Uint8Array;
  private bwd: Uint8Array;
  private preF: Int32Array;
  private preE: Int32Array;
  private canEmpty: Uint8Array;
  private canFill: Uint8Array;
  private diff: Int32Array;

  constructor(maxL: number, maxK: number) {
    this.fwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.bwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.preF = new Int32Array(maxL + 1);
    this.preE = new Int32Array(maxL + 1);
    this.canEmpty = new Uint8Array(maxL);
    this.canFill = new Uint8Array(maxL);
    this.diff = new Int32Array(maxL + 1);
  }

  solve(line: Int8Array, clue: number[], out: Int8Array): boolean {
    const L = line.length;
    const k = clue.length;
    const W = L + 1;
    const { fwd, bwd, preF, preE, canEmpty, canFill, diff } = this;
    for (let i = 0; i < L; i++) {
      preF[i + 1] = preF[i] + (line[i] === FILLED ? 1 : 0);
      preE[i + 1] = preE[i] + (line[i] === EMPTY ? 1 : 0);
    }
    const noFilled = (a: number, b: number): boolean => preF[b] - preF[a] === 0;
    const noEmpty = (a: number, b: number): boolean => preE[b] - preE[a] === 0;
    // fwd[j*W+i]: blocks 0..j-1 fit in [0, i).
    for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
    // Boundary cells the loops below never write: no blocks fit in an empty
    // prefix. (Scratch is reused across calls, so stale values must not leak.)
    for (let j = 1; j <= k; j++) fwd[j * W] = 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1]!;
      const base = j * W;
      const prev = (j - 1) * W;
      for (let i = 1; i <= L; i++) {
        let ok = fwd[base + i - 1] === 1 && line[i - 1] !== FILLED;
        const s = i - len;
        if (!ok && s >= 0 && noEmpty(s, i)) {
          if (j === 1) ok = fwd[s] === 1;
          else ok = s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
        }
        fwd[base + i] = ok ? 1 : 0;
      }
    }
    if (fwd[k * W + L] !== 1) return false;
    // bwd[j*W+i]: blocks j..k-1 fit in [i, L).
    for (let i = 0; i <= L; i++) bwd[k * W + i] = noFilled(i, L) ? 1 : 0;
    // Boundary cells the loops below never write: blocks cannot fit in an
    // empty suffix (same stale-scratch reason as fwd above).
    for (let j = 0; j < k; j++) bwd[j * W + L] = 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j]!;
      const base = j * W;
      const next = (j + 1) * W;
      for (let i = L - 1; i >= 0; i--) {
        let ok = line[i] !== FILLED && bwd[base + i + 1] === 1;
        const e = i + len;
        if (!ok && e <= L && noEmpty(i, e)) {
          if (j === k - 1) ok = bwd[k * W + e] === 1;
          else ok = e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
        }
        bwd[base + i] = ok ? 1 : 0;
      }
    }
    canEmpty.fill(0, 0, L);
    canFill.fill(0, 0, L);
    diff.fill(0, 0, L + 1);
    for (let c = 0; c < L; c++) {
      if (line[c] === FILLED) continue;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W + c] === 1 && bwd[j * W + c + 1] === 1) {
          canEmpty[c] = 1;
          break;
        }
      }
    }
    for (let j = 0; j < k; j++) {
      const len = clue[j]!;
      for (let s = 0; s + len <= L; s++) {
        if (!noEmpty(s, s + len)) continue;
        const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W + s - 1] === 1;
        if (!left) continue;
        const e = s + len;
        const right = j === k - 1 ? bwd[k * W + e] === 1 : e < L && line[e] !== FILLED && bwd[(j + 1) * W + e + 1] === 1;
        if (!right) continue;
        diff[s]++;
        diff[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += diff[c];
      canFill[c] = run > 0 ? 1 : 0;
      const f = canFill[c] === 1;
      const e = canEmpty[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
    }
    return true;
  }
}

/** Solver state for one puzzle: propagation, probing and DFS, all work-budgeted. */
export class Solver {
  private ls: LineSolver;
  private rowBuf: Int8Array;
  private rowOut: Int8Array;
  private colBuf: Int8Array;
  private colOut: Int8Array;
  work = 0;

  constructor(maxSide: number, maxBlocks: number) {
    this.ls = new LineSolver(maxSide, maxBlocks);
    this.rowBuf = new Int8Array(maxSide);
    this.rowOut = new Int8Array(maxSide);
    this.colBuf = new Int8Array(maxSide);
    this.colOut = new Int8Array(maxSide);
  }

  /**
   * Line solving to a fixed point on grid (in place). Dirty rows/cols limit the
   * work; all dirty by default. Stops at the work budget with 'stuck'.
   */
  propagate(p: Puzzle, grid: Int8Array, budget: number, dirtyRows?: Uint8Array, dirtyCols?: Uint8Array): Status {
    const { width: W, height: H } = p;
    const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
    const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
    for (let more = true; more; ) {
      more = false;
      for (let y = 0; y < H; y++) {
        if (!rowDirty[y]) continue;
        rowDirty[y] = 0;
        let unknown = 0;
        for (let x = 0; x < W; x++) {
          this.rowBuf[x] = grid[y * W + x];
          if (this.rowBuf[x] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++this.work > budget) return 'stuck';
        if (!this.ls.solve(this.rowBuf.subarray(0, W), p.rows[y]!, this.rowOut)) return 'contradiction';
        for (let x = 0; x < W; x++) {
          if (this.rowOut[x] !== this.rowBuf[x]) {
            grid[y * W + x] = this.rowOut[x];
            colDirty[x] = 1;
            more = true;
          }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!colDirty[x]) continue;
        colDirty[x] = 0;
        let unknown = 0;
        for (let y = 0; y < H; y++) {
          this.colBuf[y] = grid[y * W + x];
          if (this.colBuf[y] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++this.work > budget) return 'stuck';
        if (!this.ls.solve(this.colBuf.subarray(0, H), p.cols[x]!, this.colOut)) return 'contradiction';
        for (let y = 0; y < H; y++) {
          if (this.colOut[y] !== this.colBuf[y]) {
            grid[y * W + x] = this.colOut[y];
            rowDirty[y] = 1;
            more = true;
          }
        }
      }
    }
    for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
    return this.verify(p, grid) ? 'solved' : 'contradiction';
  }

  verify(p: Puzzle, grid: Int8Array): boolean {
    const { width: W, height: H } = p;
    const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
    const clueOf = (cells: Int8Array): number[] => {
      const out: number[] = [];
      let run = 0;
      for (const c of cells) {
        if (c === FILLED) run++;
        else if (run > 0) {
          out.push(run);
          run = 0;
        }
      }
      if (run > 0) out.push(run);
      return out;
    };
    for (let y = 0; y < H; y++) if (!same(clueOf(grid.subarray(y * W, (y + 1) * W)), p.rows[y]!)) return false;
    for (let x = 0; x < W; x++) {
      const col = new Int8Array(H);
      for (let y = 0; y < H; y++) col[y] = grid[y * W + x]!;
      if (!same(clueOf(col), p.cols[x]!)) return false;
    }
    return true;
  }

  /** Trial: set one cell, propagate on a copy, from that cell's row/col only. */
  private trial(p: Puzzle, grid: Int8Array, cell: number, value: number, budget: number): { grid: Int8Array; status: Status } {
    const g = grid.slice();
    g[cell] = value;
    const { width: W, height: H } = p;
    const dr = new Uint8Array(H);
    const dc = new Uint8Array(W);
    dr[(cell / W) | 0] = 1;
    dc[cell % W] = 1;
    const status = this.propagate(p, g, budget, dr, dc);
    return { grid: g, status };
  }

  /**
   * Probing on grid (in place): line solving, then lines tried in
   * most-constrained order (fewest unknown cells first) — every unknown cell
   * of a line tried filled and empty; a value that contradicts is ruled out,
   * the cells both trials agree on are set. Passes repeat until a full pass
   * over every line moves nothing. {status} is 'solved' | 'stuck' |
   * 'contradiction'. Probing every line (not just the single most-constrained
   * one) matters: a forced cell can hide in any line.
   */
  probe(p: Puzzle, grid: Int8Array, budget: number): Status {
    let r = this.propagate(p, grid, budget);
    if (r !== 'stuck') return r;
    const { width: W, height: H } = p;
    for (let pass = 0; pass < 1000; pass++) {
      // Lines with unknown cells, most-constrained first (rows before columns
      // on ties, so the order is deterministic).
      const lines: { isRow: boolean; idx: number; n: number }[] = [];
      for (let y = 0; y < H; y++) {
        let n = 0;
        for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0) lines.push({ isRow: true, idx: y, n });
      }
      for (let x = 0; x < W; x++) {
        let n = 0;
        for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0) lines.push({ isRow: false, idx: x, n });
      }
      if (lines.length === 0) return this.verify(p, grid) ? 'solved' : 'contradiction';
      lines.sort((a, b) => a.n - b.n || (a.isRow === b.isRow ? a.idx - b.idx : a.isRow ? -1 : 1));
      let changed = false;
      for (const ln of lines) {
        if (this.work > budget) return 'stuck';
        const cells: number[] = [];
        if (ln.isRow) {
          for (let x = 0; x < W; x++) if (grid[ln.idx * W + x] === UNKNOWN) cells.push(ln.idx * W + x);
        } else {
          for (let y = 0; y < H; y++) if (grid[y * W + ln.idx] === UNKNOWN) cells.push(y * W + ln.idx);
        }
        for (const cell of cells) {
          if (grid[cell] !== UNKNOWN) continue;
          if (this.work > budget) return 'stuck';
          const a = this.trial(p, grid, cell, FILLED, budget);
          if (a.status === 'solved') {
            grid.set(a.grid);
            return 'solved';
          }
          if (this.work > budget) return 'stuck';
          const b = this.trial(p, grid, cell, EMPTY, budget);
          if (this.work > budget) return 'stuck';
          if (a.status === 'contradiction' && b.status === 'contradiction') return 'contradiction';
          if (b.status === 'solved' && a.status === 'contradiction') {
            grid.set(b.grid);
            return 'solved';
          }
          let cellChanged = false;
          if (a.status === 'contradiction') {
            grid.set(b.grid);
            cellChanged = true;
          } else if (b.status === 'contradiction') {
            grid.set(a.grid);
            cellChanged = true;
          } else {
            for (let i = 0; i < grid.length; i++) {
              if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
                grid[i] = a.grid[i];
                cellChanged = true;
              }
            }
          }
          if (cellChanged) {
            changed = true;
            const s = this.propagate(p, grid, budget);
            if (s !== 'stuck') return s;
            // Keep going through this pass (later lines/cells are re-read
            // from the current grid); a new pass starts only after the pass.
          }
        }
      }
      if (!changed) return 'stuck';
    }
    return 'stuck';
  }

  /** Branch cell: first unknown cell of the line with the fewest unknown cells. */
  private branchCell(p: Puzzle, grid: Int8Array): number {
    const { width: W, height: H } = p;
    let best = -1;
    let bestCount = Infinity;
    for (let y = 0; y < H; y++) {
      let n = 0;
      let first = -1;
      for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      let first = -1;
      for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    return best;
  }

  /**
   * Line probing on grid (in place): take the line (row or column) with the
   * fewest unknown cells and try each of its unknown cells both ways; a value
   * that contradicts is ruled out, the cells both trials agree on are set.
   * Repeats until a pass over the most-constrained line moves nothing.
   * Returns the outcome plus, on a 'stuck' outcome, the per-cell trial gains
   * of the final evaluation (cells settled by the FILLED trial and by the
   * EMPTY trial) for probe-guided branching. Lines with more than 16 unknown
   * cells are not probed: too many trials for the information gained.
   */
  private probeLine(p: Puzzle, grid: Int8Array, budget: number): {
    status: Status;
    gains: Map<number, { f: number; e: number }>;
  } {
    const { width: W, height: H } = p;
    const settled = (g: Int8Array): number => {
      let n = 0;
      for (let i = 0; i < g.length; i++) if (g[i] !== UNKNOWN) n++;
      return n;
    };
    for (let pass = 0; pass < 100; pass++) {
      let bestIsRow = true;
      let bestIdx = -1;
      let bestCount = Infinity;
      for (let y = 0; y < H; y++) {
        let n = 0;
        for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0 && n < bestCount) {
          bestCount = n;
          bestIdx = y;
          bestIsRow = true;
        }
      }
      for (let x = 0; x < W; x++) {
        let n = 0;
        for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0 && n < bestCount) {
          bestCount = n;
          bestIdx = x;
          bestIsRow = false;
        }
      }
      if (bestIdx < 0) return { status: this.verify(p, grid) ? 'solved' : 'contradiction', gains: new Map() };
      if (bestCount > 16) return { status: 'stuck', gains: new Map() };
      const cells: number[] = [];
      if (bestIsRow) {
        for (let x = 0; x < W; x++) if (grid[bestIdx * W + x] === UNKNOWN) cells.push(bestIdx * W + x);
      } else {
        for (let y = 0; y < H; y++) if (grid[y * W + bestIdx] === UNKNOWN) cells.push(y * W + bestIdx);
      }
      const gains = new Map<number, { f: number; e: number }>();
      let changed = false;
      for (const cell of cells) {
        if (grid[cell] !== UNKNOWN) continue;
        if (this.work > budget) return { status: 'stuck', gains };
        const a = this.trial(p, grid, cell, FILLED, budget);
        if (a.status === 'solved') {
          grid.set(a.grid);
          return { status: 'solved', gains };
        }
        if (this.work > budget) return { status: 'stuck', gains };
        const b = this.trial(p, grid, cell, EMPTY, budget);
        if (this.work > budget) return { status: 'stuck', gains };
        if (a.status === 'contradiction' && b.status === 'contradiction') return { status: 'contradiction', gains };
        if (b.status === 'solved' && a.status === 'contradiction') {
          grid.set(b.grid);
          return { status: 'solved', gains };
        }
        gains.set(cell, { f: settled(a.grid), e: settled(b.grid) });
        if (a.status === 'contradiction') {
          grid.set(b.grid);
          changed = true;
        } else if (b.status === 'contradiction') {
          grid.set(a.grid);
          changed = true;
        } else {
          for (let i = 0; i < grid.length; i++) {
            if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
              grid[i] = a.grid[i];
              changed = true;
            }
          }
        }
        if (changed) {
          const s = this.propagate(p, grid, budget);
          if (s !== 'stuck') return { status: s, gains };
          break;
        }
      }
      if (!changed) return { status: 'stuck', gains };
    }
    return { status: 'stuck', gains: new Map() };
  }

  /**
   * Depth-first search for one solution within the work budget.
   * Returns the solved grid, or null when the budget ran out or no solution
   * was found in the searched tree. Full probing runs at the root and its
   * children only; deeper nodes propagate (line solving) and line-probe, and
   * branch on the cell whose trials propagated the most (probe-guided
   * branching) — a blind first-unknown branch wastes the tree on random
   * 60-70 puzzles.
   */
  search(p: Puzzle, budget: number): Int8Array | null {
    this.work = 0;
    let out = false;
    const visit = (grid: Int8Array, depth: number): Int8Array | null => {
      if (out) return null;
      let status: Status;
      let gains: Map<number, { f: number; e: number }> | null = null;
      if (depth <= 1) {
        status = this.probe(p, grid, budget);
      } else {
        status = this.propagate(p, grid, budget);
        if (status === 'stuck') {
          const pl = this.probeLine(p, grid, budget);
          status = pl.status;
          gains = pl.gains;
        }
      }
      if (this.work > budget) {
        out = true;
        return null;
      }
      if (status === 'contradiction') return null;
      if (status === 'solved') return grid;
      // Branch: highest trial-gain cell first; its better-propagating value first.
      let cell = -1;
      let firstVal = FILLED;
      if (gains && gains.size > 0) {
        let bestScore = -1;
        for (const [c, g] of gains) {
          if (grid[c] !== UNKNOWN) continue;
          const score = g.f + g.e;
          if (score > bestScore) {
            bestScore = score;
            cell = c;
            firstVal = g.f >= g.e ? FILLED : EMPTY;
          }
        }
      }
      if (cell < 0) cell = this.branchCell(p, grid);
      if (cell < 0) return null;
      const order = firstVal === FILLED ? [FILLED, EMPTY] : [EMPTY, FILLED];
      for (const v of order) {
        const g = grid.slice();
        g[cell] = v;
        const found = visit(g, depth + 1);
        if (found) return found;
        if (out) return null;
      }
      return null;
    };
    return visit(new Int8Array(p.width * p.height), 0);
  }
}

