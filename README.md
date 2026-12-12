# KataGo Web

A 19x19 web-based Go project with a browser board connected to a shared,
testable Chinese-rules match API. KataGo integration is a later milestone.

## Implemented

- 19x19 board and coordinate validation
- Connected groups and distinct liberty calculation
- Capturing complete groups, including edge captures
- Suicide prevention, while allowing capture-suicide exceptions
- Situational superko (board position plus player to move) for low-level engine use
- Official live-match API in `src/session.js`, defaulting to Chinese-rules adjudication
- Responsive browser board in `index.html` / `src/main.js`, using only the official match API for moves, passes, repetition rulings, dead-stone proposals, resumption and scoring
- Dependency-free local server: `npm run dev` (open `http://localhost:4173`)
- Simple ko remains illegal; long-cycle repetition pauses a live match for an explicit tournament ruling (default choices: no-result, draw or extra game)
- Move history retains exact captured intersections; a conservative classifier displays triple-ko, quadruple-ko, eternal-life and two-stone-ko candidates for referee review, leaving ambiguous cycles unclassified
- SGF FF[4]-style collection parsing and 19x19 main-line replay
- Optional full-board snapshot capture after every replayed move
- Two consecutive passes enter a scoring/dispute phase
- Dead-group proposals; both players must agree before final scoring
- Disagreement can resume play
- Chinese-style area count: living stones plus surrounded empty points
- Project default komi: 7.5 (an explicit product setting, not a claim that every Chinese tournament uses this compensation)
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
The area scorer removes agreed dead groups, counts single-color surrounded
empty regions, and splits points bordered by both living colors equally, as
specified by Chinese rules. Independent source comparison and known long-cycle
policy limits are documented in `docs/chinese-rules-conformance.md`.

The browser board is a lightweight hot-seat interface. New live-match
integrations should use `createMatch()` and the action wrappers from
`src/session.js`, not call `createGame()` or mutate game state directly; the
low-level factory retains its situational-superko default for compatibility
and targeted tests. During scoring, the local interface lets the two sides
submit their dead-stone proposals on the same device.

The 1993 Rin Kaiho–Komatsu Hideki eternal-ko SGF is used as a real-game replay
fixture. With `captureSnapshots: true`, replay returns one immutable-by-copy
361-point board snapshot per move, alongside player, captures, phase and
repetition metadata. CI checks all 333 snapshots against a committed per-move SHA-256 golden manifest, as well as completeness, validity and deterministic replay.

Still planned: diagram-validated topology classification for triple-ko/chosei
and other long cycles, independent professional-game move annotations, fuller
life-and-death reference positions, KataGo analysis and per-move review. Do not
treat the current implementation as a substitute for an official rules adjudicator.


## Referee penalties and special-cycle references

The referee-aware match entry point applies the 2002 rules translation's
Article 18.3 penalty for an immediate ko recapture (ineffective move, lost
turn, warning) and Article 19 penalty for a forbidden intersection (invalid
move, lost turn). See
[the official special-cycle diagram catalogue](docs/special-cycle-diagram-catalogue.md)
for the cited diagram inventory and the still-open professional-record
annotation work. Article 24 warning consequences are implemented for the configured 2002
translation: one warning deducts one point from the offender's final count;
two warnings forfeit the game. Referee events and warning totals are displayed
in the browser. Automated DOM smoke tests cover board mounting and a board
click; this is not a substitute for manual testing in a real mobile browser.


## KataGo runtime configuration

The browser can request a KataGo move through the Node server. Install a KataGo executable and obtain a compatible GTP config and neural-network model, then set these environment variables before starting the server:

- `KATAGO_PATH`: path to the KataGo executable
- `KATAGO_CONFIG`: path to the GTP configuration file
- `KATAGO_MODEL`: path to the neural-network model file

Run `npm run dev`. The server exposes `/api/katago/health` and `/api/katago/genmove`; each request rebuilds the engine position from the complete move/pass history before asking for `genmove`. KataGo output is only a candidate move: the browser submits it through `attemptMatchMove()` or `passMatchTurn()` before changing the official match. Without all three environment variables the board and local rules remain usable, while the AI controls report that KataGo is not configured. Do not expose this development server directly to the public internet; production deployment needs authentication, TLS, resource limits and managed engine processes.
