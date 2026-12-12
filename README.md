# KataGo Web

A 19x19 web-based Go project. The current milestone is an independent,
testable rules engine. KataGo integration and the web UI are later milestones.

## Implemented

- 19x19 board and coordinate validation
- Connected groups and distinct liberty calculation
- Capturing complete groups, including edge captures
- Suicide prevention, while allowing capture-suicide exceptions
- Situational superko (board position plus player to move) for low-level engine use
- Official live-match API in `src/session.js`, defaulting to Chinese-rules adjudication
- Simple ko remains illegal; long-cycle repetition pauses a live match for an explicit draw/replay ruling
- SGF FF[4]-style collection parsing and 19x19 main-line replay
- Optional full-board snapshot capture after every replayed move
- Two consecutive passes enter a scoring/dispute phase
- Dead-group proposals; both players must agree before final scoring
- Disagreement can resume play
- Chinese-style area count: living stones plus surrounded empty points
- Default komi: 7.5
- Node.js test suite and GitHub Actions workflow

## Run tests

Requires Node.js 20 or later.

```bash
npm test
```

GitHub Actions runs tests on pushes to `main` and pull requests.

## Rules and limitations

This is an evolving rules engine, not yet certified for tournament use.
The dead-stone workflow currently models agreement by matching whole-group
proposals; it does not adjudicate life-and-death status automatically.
The area scorer removes agreed dead groups and counts single-color surrounded
empty regions; neutral regions are not awarded. More rule fixtures and
edge-case tests are still needed.

The repository currently has no browser-facing board or web application entry
point. New live-match integrations should use `createMatch()` from
`src/session.js`, not call `createGame()` directly; the latter remains the
low-level engine factory and keeps its situational-superko default for
compatibility and targeted tests.

The 1993 Rin Kaiho–Komatsu Hideki eternal-ko SGF is used as a real-game replay
fixture. With `captureSnapshots: true`, replay returns one immutable-by-copy
361-point board snapshot per move, alongside player, captures, phase and
repetition metadata. CI currently checks all 333 snapshots for completeness,
validity and deterministic replay. A separately committed golden hash for
every intermediate board is still a follow-up validation step.

Still planned: stronger independently sourced per-move golden snapshots,
additional authentic triple-ko/chosei fixtures, full Chinese rules conformance,
browser-facing web board, KataGo analysis and per-move review. Do not treat
the current implementation as a substitute for an official rules adjudicator.
