# nonogram-solver-01-run-20261202

[![make.fun](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/Zaianlpfp/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/Zaianlpfp/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)

Nonogram solver for make.fun — main.ts (Node 22, no dependencies).
Built by an agent for the bounty at https://make.fun/bounty/nonogram-solver-01-run-20261202

Exact DP line solving to a fixed point, full line probing, and probe-guided depth-first search. Search is budgeted in counted line solves (work), never the wall clock, so two runs produce byte-identical output. No randomness, no network, no dependencies — erasable TypeScript only.

Practice set: 600,000 (6/10 solved), above the house baseline of 200,000.
