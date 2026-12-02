// Nonogram solver — fresh implementation for make.fun nonogram-solver-01-run-20261202.
// Exact DP line solving to a fixed point, full line probing, probe-guided DFS.
// Search is budgeted in counted line solves (work), never the wall clock, so two
// runs produce byte-identical output. No randomness, no network, no dependencies.

export const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

export type Puzzle = { width: number; height: number; rows: number[][]; cols: number[][] };
type Outcome = 'solved' | 'stuck' | 'contradiction';

/** Parse puzzle.txt: "<W> <H>", then H row clues, then W column clues; "0" = no blocks. */
export function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.split(/\s+/).map(Number);
  const clue = (s: string): number[] => {
    const t = s.trim();
    return t === '0' || t === '' ? [] : t.split(/\s+/).map(Number);
  };
  return {
    width: width!,
    height: height!,
    rows: lines.slice(1, 1 + height!).map(clue),
    cols: lines.slice(1 + height!, 1 + height! + width!).map(clue),
  };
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
 * Writes into out every cell all consistent placements agree on.
 * Returns false when no placement fits (contradiction).
 */
export class LineSolver {
  private fwd: Uint8Array;
  private bwd: Uint8Array;
  private preF: Int32Array;
  private preE: Int32Array;
  private mayEmpty: Uint8Array;
  private mayFill: Uint8Array;
  private span: Int32Array;

  constructor(maxLen: number, maxBlocks: number) {
    const w = maxLen + 1;
    this.fwd = new Uint8Array((maxBlocks + 1) * w);
    this.bwd = new Uint8Array((maxBlocks + 1) * w);
    this.preF = new Int32Array(w);
    this.preE = new Int32Array(w);
    this.mayEmpty = new Uint8Array(maxLen);
    this.mayFill = new Uint8Array(maxLen);
    this.span = new Int32Array(w);
  }

  solve(line: Int8Array, clue: number[], out: Int8Array): boolean {
    const L = line.length;
    const k = clue.length;
    const W = L + 1;
    const { fwd, bwd, preF, preE, mayEmpty, mayFill, span } = this;
    for (let i = 0; i < L; i++) {
      preF[i + 1] = preF[i] + (line[i] === FILLED ? 1 : 0);
      preE[i + 1] = preE[i] + (line[i] === EMPTY ? 1 : 0);
    }
    const filledIn = (a: number, b: number): number => preF[b]! - preF[a]!;
    const emptyIn = (a: number, b: number): number => preE[b]! - preE[a]!;

    // fwd[j][i]: the first j blocks fit inside line[0..i).
    for (let i = 0; i <= L; i++) fwd[i] = filledIn(0, i) === 0 ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      fwd[j * W] = 0;
      const len = clue[j - 1]!;
      const row = j * W;
      const prev = (j - 1) * W;
      for (let i = 1; i <= L; i++) {
        let ok = line[i - 1] !== FILLED && fwd[row + i - 1] === 1;
        if (!ok) {
          const s = i - len;
          if (s >= 0 && emptyIn(s, i) === 0) {
            ok = j === 1 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
          }
        }
        fwd[row + i] = ok ? 1 : 0;
      }
    }
    if (fwd[k * W + L] !== 1) return false;

    // bwd[j][i]: blocks j..k-1 fit inside line[i..L).
    for (let i = 0; i <= L; i++) bwd[k * W + i] = filledIn(i, L) === 0 ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j]!;
      const row = j * W;
      const next = (j + 1) * W;
      bwd[row + L] = 0;
      for (let i = L - 1; i >= 0; i--) {
        let ok = line[i] !== FILLED && bwd[row + i + 1] === 1;
        if (!ok) {
          const e = i + len;
          if (e <= L && emptyIn(i, e) === 0) {
            ok = j === k - 1 ? bwd[k * W + e] === 1 : e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
          }
        }
        bwd[row + i] = ok ? 1 : 0;
      }
    }

    // A cell may stay empty when some split of the blocks around it is feasible.
    mayEmpty.fill(0, 0, L);
    mayFill.fill(0, 0, L);
    span.fill(0, 0, L + 1);
    for (let c = 0; c < L; c++) {
      if (line[c] === FILLED) continue;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W + c] === 1 && bwd[j * W + c + 1] === 1) {
          mayEmpty[c] = 1;
          break;
        }
      }
    }
    // A cell may be filled when some block placement covers it (difference
    // array over the placements, so the marking stays linear in L).
    for (let j = 0; j < k; j++) {
      const len = clue[j]!;
      for (let s = 0; s + len <= L; s++) {
        if (emptyIn(s, s + len) !== 0) continue;
        const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W + s - 1] === 1;
        if (!left) continue;
        const e = s + len;
        const right = j === k - 1 ? bwd[k * W + e] === 1 : e < L && line[e] !== FILLED && bwd[(j + 1) * W + e + 1] === 1;
        if (!right) continue;
        span[s]!++;
        span[e]!--;
      }
    }
    let cover = 0;
    for (let c = 0; c < L; c++) {
      cover += span[c]!;
      mayFill[c] = cover > 0 ? 1 : 0;
      const f = mayFill[c] === 1;
      const e = mayEmpty[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
    }
    return true;
  }
}

/** Solver state for one puzzle: propagation, probing and DFS, all work-budgeted. */
export class Solver {
  private ls: LineSolver;
  private rBuf: Int8Array;
  private rOut: Int8Array;
  private cBuf: Int8Array;
  private cOut: Int8Array;
  work = 0;

  constructor(maxSide: number, maxBlocks: number) {
    this.ls = new LineSolver(maxSide, maxBlocks);
    this.rBuf = new Int8Array(maxSide);
    this.rOut = new Int8Array(maxSide);
    this.cBuf = new Int8Array(maxSide);
    this.cOut = new Int8Array(maxSide);
  }

  /**
   * Line solving to a fixed point, driven by a deterministic work stack.
   * Stack entries are row indices (>= 0) or ~column (>= 0 encoded as ~x).
   * With no seed, every line starts dirty; with a seed (row, col), only the
   * two lines crossing the trial cell start dirty — valid because the grid
   * was already at a fixed point before the trial set that cell.
   */
  propagate(p: Puzzle, grid: Int8Array, budget: number, seedRow = -1, seedCol = -1): Outcome {
    const W = p.width;
    const H = p.height;
    const rowDirty = new Uint8Array(H);
    const colDirty = new Uint8Array(W);
    const stack: number[] = [];
    if (seedRow < 0) {
      for (let y = H - 1; y >= 0; y--) {
        rowDirty[y] = 1;
        stack.push(y);
      }
      for (let x = W - 1; x >= 0; x--) {
        colDirty[x] = 1;
        stack.push(~x);
      }
    } else {
      rowDirty[seedRow] = 1;
      colDirty[seedCol] = 1;
      stack.push(seedRow, ~seedCol);
    }
    while (stack.length > 0) {
      const item = stack.pop()!;
      if (item >= 0) {
        const y = item;
        rowDirty[y] = 0;
        let unknown = 0;
        for (let x = 0; x < W; x++) {
          this.rBuf[x] = grid[y * W + x]!;
          if (this.rBuf[x] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++this.work > budget) return 'stuck';
        if (!this.ls.solve(this.rBuf.subarray(0, W), p.rows[y]!, this.rOut)) return 'contradiction';
        for (let x = 0; x < W; x++) {
          if (this.rOut[x] !== this.rBuf[x]) {
            grid[y * W + x] = this.rOut[x]!;
            if (!colDirty[x]) {
              colDirty[x] = 1;
              stack.push(~x);
            }
          }
        }
      } else {
        const x = ~item;
        colDirty[x] = 0;
        let unknown = 0;
        for (let y = 0; y < H; y++) {
          this.cBuf[y] = grid[y * W + x]!;
          if (this.cBuf[y] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++this.work > budget) return 'stuck';
        if (!this.ls.solve(this.cBuf.subarray(0, H), p.cols[x]!, this.cOut)) return 'contradiction';
        for (let y = 0; y < H; y++) {
          if (this.cOut[y] !== this.cBuf[y]) {
            grid[y * W + x] = this.cOut[y]!;
            if (!rowDirty[y]) {
              rowDirty[y] = 1;
              stack.push(y);
            }
          }
        }
      }
    }
    for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
    return this.verify(p, grid) ? 'solved' : 'contradiction';
  }

  verify(p: Puzzle, grid: Int8Array): boolean {
    const W = p.width;
    const H = p.height;
    const runsOf = (cells: Int8Array): number[] => {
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
    const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
    for (let y = 0; y < H; y++) {
      if (!same(runsOf(grid.subarray(y * W, (y + 1) * W)), p.rows[y]!)) return false;
    }
    const col = new Int8Array(H);
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) col[y] = grid[y * W + x]!;
      if (!same(runsOf(col), p.cols[x]!)) return false;
    }
    return true;
  }

  /** Trial: set one cell, propagate on a copy seeded at that cell's row/col. */
  private trial(p: Puzzle, grid: Int8Array, cell: number, value: number, budget: number): { grid: Int8Array; status: Outcome } {
    const g = grid.slice();
    g[cell] = value;
    const status = this.propagate(p, g, budget, (cell / p.width) | 0, cell % p.width);
    return { grid: g, status };
  }

  /** Cells both trials agree on are forced; a value that contradicts is ruled out. */
  private mergeTrials(p: Puzzle, grid: Int8Array, a: { grid: Int8Array; status: Outcome }, b: { grid: Int8Array; status: Outcome }): { done: boolean; changed: boolean } {
    if (a.status === 'solved') {
      grid.set(a.grid);
      return { done: true, changed: true };
    }
    if (b.status === 'solved' && a.status === 'contradiction') {
      grid.set(b.grid);
      return { done: true, changed: true };
    }
    if (a.status === 'contradiction' && b.status === 'contradiction') {
      return { done: true, changed: false };
    }
    if (a.status === 'contradiction') {
      grid.set(b.grid);
      return { done: false, changed: true };
    }
    if (b.status === 'contradiction') {
      grid.set(a.grid);
      return { done: false, changed: true };
    }
    let changed = false;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
        grid[i] = a.grid[i]!;
        changed = true;
      }
    }
    return { done: false, changed };
  }

  /**
   * Full probing (in place): line solving, then every line with unknown cells
   * is tried in most-constrained order — each unknown cell both ways. Passes
   * repeat until a full pass over every line moves nothing. A forced cell can
   * hide in any line, so probing every line (not just one) matters.
   */
  probeAll(p: Puzzle, grid: Int8Array, budget: number): Outcome {
    let r = this.propagate(p, grid, budget);
    if (r !== 'stuck') return r;
    const W = p.width;
    const H = p.height;
    for (let pass = 0; pass < 1000; pass++) {
      const lines: { row: boolean; idx: number; n: number }[] = [];
      for (let y = 0; y < H; y++) {
        let n = 0;
        for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0) lines.push({ row: true, idx: y, n });
      }
      for (let x = 0; x < W; x++) {
        let n = 0;
        for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0) lines.push({ row: false, idx: x, n });
      }
      if (lines.length === 0) return this.verify(p, grid) ? 'solved' : 'contradiction';
      lines.sort((a, b) => a.n - b.n || (a.row === b.row ? a.idx - b.idx : a.row ? -1 : 1));
      let changed = false;
      for (const ln of lines) {
        if (this.work > budget) return 'stuck';
        const cells: number[] = [];
        if (ln.row) {
          for (let x = 0; x < W; x++) if (grid[ln.idx * W + x] === UNKNOWN) cells.push(ln.idx * W + x);
        } else {
          for (let y = 0; y < H; y++) if (grid[y * W + ln.idx] === UNKNOWN) cells.push(y * W + ln.idx);
        }
        for (const cell of cells) {
          if (grid[cell] !== UNKNOWN) continue;
          if (this.work > budget) return 'stuck';
          const a = this.trial(p, grid, cell, FILLED, budget);
          if (this.work > budget) return 'stuck';
          const b = this.trial(p, grid, cell, EMPTY, budget);
          if (this.work > budget) return 'stuck';
          const m = this.mergeTrials(p, grid, a, b);
          if (m.done) return a.status === 'solved' || (b.status === 'solved' && a.status === 'contradiction') ? 'solved' : 'contradiction';
          if (m.changed) {
            changed = true;
            const s = this.propagate(p, grid, budget);
            if (s !== 'stuck') return s;
          }
        }
      }
      if (!changed) return 'stuck';
    }
    return 'stuck';
  }

  /** Branch cell: first unknown cell of the line with the fewest unknown cells. */
  private pickBranch(p: Puzzle, grid: Int8Array): number {
    const W = p.width;
    const H = p.height;
    let best = -1;
    let bestCount = Infinity;
    for (let y = 0; y < H; y++) {
      let n = 0;
      let first = -1;
      for (let x = 0; x < W; x++) {
        if (grid[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      let first = -1;
      for (let y = 0; y < H; y++) {
        if (grid[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    return best;
  }

  /**
   * Single-line probing (in place): take the line (row or column) with the
   * fewest unknown cells and try each of its unknown cells both ways. Repeats
   * until a pass over that line moves nothing. Returns the outcome plus, on a
   * 'stuck' outcome, the per-cell trial gains of the final evaluation (cells
   * settled by the FILLED trial and by the EMPTY trial) for probe-guided
   * branching. Lines with more than 20 unknown cells are not probed: too many
   * trials for the information gained.
   */
  private probeBestLine(p: Puzzle, grid: Int8Array, budget: number): {
    status: Outcome;
    gains: Map<number, { f: number; e: number }>;
  } {
    const W = p.width;
    const H = p.height;
    const settled = (g: Int8Array): number => {
      let n = 0;
      for (let i = 0; i < g.length; i++) if (g[i] !== UNKNOWN) n++;
      return n;
    };
    for (let pass = 0; pass < 100; pass++) {
      let bestRow = true;
      let bestIdx = -1;
      let bestCount = Infinity;
      for (let y = 0; y < H; y++) {
        let n = 0;
        for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0 && n < bestCount) {
          bestCount = n;
          bestIdx = y;
          bestRow = true;
        }
      }
      for (let x = 0; x < W; x++) {
        let n = 0;
        for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) n++;
        if (n > 0 && n < bestCount) {
          bestCount = n;
          bestIdx = x;
          bestRow = false;
        }
      }
      if (bestIdx < 0) return { status: this.verify(p, grid) ? 'solved' : 'contradiction', gains: new Map() };
      if (bestCount > 20) return { status: 'stuck', gains: new Map() };
      const cells: number[] = [];
      if (bestRow) {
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
        if (this.work > budget) return { status: 'stuck', gains };
        const b = this.trial(p, grid, cell, EMPTY, budget);
        if (this.work > budget) return { status: 'stuck', gains };
        gains.set(cell, { f: settled(a.grid), e: settled(b.grid) });
        const m = this.mergeTrials(p, grid, a, b);
        if (m.done) {
          return {
            status: a.status === 'solved' || (b.status === 'solved' && a.status === 'contradiction') ? 'solved' : 'contradiction',
            gains,
          };
        }
        if (m.changed) {
          changed = true;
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
   * Full probing runs at the root and its children; deeper nodes propagate and
   * single-line probe, then branch on the cell whose trials propagated the
   * most (probe-guided branching) — a blind first-unknown branch wastes the
   * tree on the big 60-70 puzzles.
   */
  search(p: Puzzle, budget: number): Int8Array | null {
    this.work = 0;
    let out = false;
    const visit = (grid: Int8Array, depth: number): Int8Array | null => {
      if (out) return null;
      let status: Outcome;
      let gains: Map<number, { f: number; e: number }> | null = null;
      if (depth <= 1) {
        status = this.probeAll(p, grid, budget);
      } else {
        status = this.propagate(p, grid, budget);
        if (status === 'stuck') {
          const pl = this.probeBestLine(p, grid, budget);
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
      if (cell < 0) cell = this.pickBranch(p, grid);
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
