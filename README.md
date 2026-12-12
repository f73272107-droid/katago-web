# KataGo Web

A 19x19 web-based Go project. The current milestone is an independent,
testable rules engine. KataGo integration and the web UI are later milestones.

## Implemented

- 19x19 board and coordinate validation
- Connected groups and distinct liberty calculation
- Capturing complete groups, including edge captures
- Suicide prevention, while allowing capture-suicide exceptions
- Situational superko (board position plus player to move)
- Passes that are not blocked by the superko table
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

Still planned: exhaustive ko/superko fixtures, dispute/resumption edge cases,
full Chinese rules conformance, SGF, web board, KataGo analysis and per-move
review. Do not treat the current implementation as a substitute for an
official rules adjudicator.
