# KataGo Web

A 19x19 web-based Go project. The first milestone is an independent, testable
rules engine; KataGo integration comes later.

## Current first milestone

- 19x19 board representation
- Black/White turns and move validation
- Connected groups and liberty calculation
- Capture and suicide prevention
- Situational superko repetition check
- Passes and two-pass game end
- Basic Chinese-style area scoring with 7.5 komi
- Node.js automated tests and GitHub Actions CI

## Run tests

Requires Node.js 20 or later.

```bash
npm test
```

GitHub Actions runs the same test suite on pushes to `main` and pull requests.

## Rules-engine scope and known limitations

This is the initial rules-engine milestone, not yet a complete tournament
implementation. Area scoring counts stones and single-color surrounded empty
regions. It does not yet provide a negotiated dead-stone confirmation phase,
full end-of-game adjudication, SGF import/export, a web board, or KataGo
integration. These will be developed and tested as separate milestones.

The repetition check uses situational superko (board position plus player to
move). Rule details and edge cases will be expanded through dedicated tests
before connecting an AI engine.
