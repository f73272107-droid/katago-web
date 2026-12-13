# Four-week rules-engine validation log

## Scope and control

- Repository: `f73272107-droid/katago-web`
- Validation branch: `qa/four-week-validation`
- Baseline branch: `main`
- Baseline commit: `5fe4d920153ba26c790cfb1d6a93561bf296bed8`
- Planned window: 2026-12-13 through 2027-01-10 (four calendar weeks).
- Product target: 19x19, Chinese rules, configured komi 7.5.
- This log is the single record for the four-week validation. Each entry must identify commit SHA, workflow run, outcome, failures, fixes, and remaining blockers.
- Do not describe CI success as proof of full rules conformity or tournament certification.

## Baseline CI evidence

- Latest inspected run: GitHub Actions run #280, run ID `49033217579`.
- Commit: `5fe4d920153ba26c790cfb1d6a93561bf296bed8`.
- Workflow job `test`: completed successfully; step `Run automated tests`: completed successfully.
- Workflow command: `npm test`, Node.js 20 on Ubuntu.
- Run URL: https://github.com/f73272107-droid/katago-web/actions/runs/49033217579
- Test log: 148 tests, 148 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo (duration about 2.85 seconds).
- Coverage run #1: [Coverage run](https://github.com/f73272107-droid/katago-web/actions/runs/49049940991), commit `099607c4a34882023282324252e43361ddc5ca72`, completed successfully: 148/148 tests.
- Coverage run #2 after adding a browser-flow test: [Coverage run #2](https://github.com/f73272107-droid/katago-web/actions/runs/49050156221), commit `3174fc7a94b4d26d8ad2ccd94703f8a605b874b2`, completed successfully: 149/149 tests.
- Latest all-instrumented-files report: lines 96.13%, branches 88.77%, functions 97.84%. This aggregate includes tests, helper files, and scripts; it is not production-source-only coverage.
- Core source highlights in latest report: `src/game.js` lines 99.05%, branches 95.24%; `src/session.js` lines 98.86%, branches 75.81%; `src/sgf.js` lines 96.42%, branches 84.80%; `src/local-repetition-audit.js` lines 86.11%, branches 60.00%. The new browser-flow import of `src/main.js` reports 82.10% lines / 59.74% branches; the earlier independent import instance reports 64.98% / 54.76%. `src/main.js` remains a coverage priority.
- `test/browser-dom-smoke.test.js` now exercises a board move, two passes, dead-stone agreement, scoring, and new-game reset. The first attempt failed because the test expected internal English phase names while the UI displays Chinese labels; the assertion was corrected and both workflows then passed.

## Existing automated coverage inventory

- Core engine and invariants: `test/game.test.js`, `test/engine-invariants.test.js`.
- Session/referee lifecycle: `test/session.test.js`, `test/full-board-ko-referee.test.js`, `test/rules-engine-acceptance.test.js`.
- Repetition and ko cycles: `test/repetition.test.js`, `test/repetition-audit.test.js`, `test/ko-cycle-audit.test.js`, `test/closed-multi-ko-cycles.test.js`, `test/historical-special-repetition-rules.test.js`, `test/historical-repetition-classification.test.js`, `test/historical-triple-ko-prelude.test.js`, `test/historical-triple-ko-topology-anchors.test.js`, `test/professional-repetition-inventory.test.js`, `test/local-ko-evidence.test.js`, `test/local-repetition-audit.test.js`.
- SGF parsing/replay and historical evidence: `test/sgf.test.js`, `test/historical-repetition-replay.test.js`, `test/historical-cwi-archive-mirror.test.js`, `test/historical-local-board-audit.test.js`, `test/historical-local-pattern-report.test.js`, `test/independent-1993-replay.test.js`, `test/independent-1993-metrics-separation.test.js`.
- Scoring: `test/independent-scoring-benchmark.test.js`, `test/score-area-complex.test.js`.
- Randomized regression: `test/randomized.test.js`, `test/randomized-regression.test.js`.
- Browser smoke: `test/browser-dom-smoke.test.js`.

## Known gaps and blocked evidence at baseline

1. Direct primary-source SGF bytes for the 1975 triple-ko and 1838/1963 candidate records have not been obtained; mirrored records must not be represented as byte-identical primary originals.
2. The 2002 rules Diagram 4 four-region point transcription has not been independently verified by a second reviewer; no region is promoted to a verified historical positive.
3. Long-cycle classification remains conservative candidate labeling. The 1993 Rin–Komatsu record replays, but local topology classification has not received independent second-person referee annotation.
4. The historical replay helper is not yet a complete SGF rules referee: it does not fully enforce all setup/variation/legality semantics or ko/superko legality as described in the evidence audit.
5. Dead-stone tests cover agreement/disagreement state transitions, but sourced independently adjudicated life-and-death, seki, and dispute reference positions remain insufficient.
6. Scoring benchmarks are synthetic hand-authored cases. Point-by-point ledgers and a second independent calculation are still required.
7. Real Android/mobile-browser validation and a full manual referee control workflow remain outstanding.
8. Coverage is now measured by the QA-branch `npm run test:coverage` workflow. The latest recorded aggregate is 96.13% lines, 88.77% branches, and 97.84% functions across all instrumented files; this includes tests, helpers, and scripts, not production source alone.

Source audit: `docs/chinese-rules-conformance.md`, `docs/rules-evidence-audit-2026-12-12.md`, and `docs/diagram-4-evidence-audit-followup-2026-12-12.md`.

## Four-week plan and acceptance gates

### Week 1 — 2026-12-13 to 2026-12-19: baseline and core rules
- Re-run full suite on this validation branch and record exact pass/fail counts.
- Run coverage command and record measured statement/branch/function/line coverage where Node reports it.
- Audit coordinates, edge/corner captures, multi-group captures, suicide exception, simple ko, situational superko, passes, and history immutability.
- Add a regression test for every confirmed defect.

### Week 2 — 2026-12-20 to 2026-12-26: ko, repetition, SGF evidence
- Verify immediate-ko referee behavior and warning/turn consequences.
- Exercise independent ko exchanges and closed whole-board cycles; ambiguous cases must remain unclassified.
- Improve SGF setup/pass/main-line handling and strict replay behavior where gaps are confirmed.
- Track original-source retrieval separately from mirror corroboration.

### Week 3 — 2026-12-27 to 2027-01-02: scoring and disputes
- Add documented point-by-point scoring ledgers.
- Independently calculate every benchmark and record reviewer/source.
- Add sourced life-and-death, seki, disagreement, and resume-play cases where reliable references are available.
- Verify configured 7.5 komi as a product setting, not a universal Chinese-rules claim.

### Week 4 — 2027-01-03 to 2027-01-10: regression and acceptance
- Run full deterministic and randomized regression suites repeatedly on the final candidate commit.
- Verify browser smoke tests and perform real mobile-browser checks when a human device session is available.
- Close or explicitly block every acceptance item; publish a final evidence-based report.
- KataGo integration remains gated on rules-engine acceptance; unresolved tournament-specific cases must remain explicit referee decisions.

## Run log

| Date (UTC) | Week | Commit | Workflow/run URL | Result | Failures and fixes | Remaining blockers |
|---|---|---|---|---|---|---|
| 2026-12-12 | Baseline before window | `5fe4d920153ba26c790cfb1d6a93561bf296bed8` | [Run #280](https://github.com/f73272107-droid/katago-web/actions/runs/49033217579) | PASS; 148/148 tests | No failure in this run | Evidence gaps listed above |

| 2026-12-13 | Week 1 baseline | `099607c4a34882023282324252e43361ddc5ca72` | [Coverage run #1](https://github.com/f73272107-droid/katago-web/actions/runs/49049940991) | PASS; 148/148 tests; all-file coverage 96.86% lines / 90.30% branches / 98.34% functions | Added dedicated native coverage workflow | Aggregate includes tests/scripts; evidence gaps open |
| 2026-12-13 | Week 1 UI-flow expansion | `3174fc7a94b4d26d8ad2ccd94703f8a605b874b2` | [Tests run](https://github.com/f73272107-droid/katago-web/actions/runs/49050156224) / [Coverage run](https://github.com/f73272107-droid/katago-web/actions/runs/49050156221) | PASS; 149/149 tests; all-instrumented coverage 96.13% lines / 88.77% branches / 97.84% functions | Added browser pass → scoring → dead-stone agreement → score → new-game test; corrected localized phase assertions after first run failed | `src/main.js` branch coverage remains low; historical source, independent review, and independent scoring gaps remain open |

## Status checklist

- [ ] Week 1 complete
- [ ] Week 2 complete
- [ ] Week 3 complete
- [ ] Week 4 complete
- [ ] Final rules-engine acceptance approved
- [ ] KataGo integration gate approved
