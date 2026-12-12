# Rules evidence audit — 2026-12-12

This report inventories the evidence already present in the repository and separates verified facts from open verification work. Passing automated tests do not, by themselves, establish historical source authenticity or independent referee review.

## 1. Historical ko game records and provenance

| Case | Stored record | Source/provenance evidence | Current confidence | Remaining gap |
|---|---|---|---|---|
| Kato Masao–Cho Chikun, 1975-07-10, triple ko | `test/fixtures/kato-masao-cho-chikun-triple-ko-1975.sgf` (156 moves); attributed CWI archive copy at `test/fixtures/source-copies/cwi-archive-mirror/triple_ko_4.sgf` | CWI specialist game page, British Go Journal No. 62, a pinned public game-database mirror, and a third-party CWI-archive mirror are recorded in `test/fixtures/historical-repetition-provenance.json`. The archive-mirror copy and project fixture have identical 156 color/coordinate move tokens. | Historical identity and result are externally corroborated; move sequence is cross-matched across mirrors. | Raw bytes from the direct CWI endpoint have not been obtained. The two stored files are not byte-identical. A human referee has not independently certified the local triple-ko topology. |
| Rin Kaiho–Komatsu Hideki, 1993-09-02, eternal life | `test/fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf` (333 moves); attributed CWI archive copy also stored | Nihon Ki-in official historical pages, CWI specialist record, and a pinned Professional Go Dataset mirror are recorded in the provenance ledger. The public dataset mirror has the same Git blob as the project fixture. | Public-mirror byte identity and programmatic replay are recorded; official no-result outcome is corroborated. | Direct Nihon Ki-in/CWI archival master bytes have not been verified. The six-move local cycle has not received a second-person referee annotation. |
| Triple-ko and quadruple-ko candidates from the 1838 and 1963 games | Source notes in `docs/diagram-4-source-hunt-2026-12-12.md` | Specialist commentary identifies candidate games and local features. | Research leads only. | Original SGF bytes and complete independently checked move sequences remain unavailable. Do not label these as replay-verified. |

The 2002 Chinese rules Diagram 4 remains a separate, blocked evidence item. Its four regions have not been independently transcribed and mapped to historical games. See `docs/diagram-4-evidence-audit-followup-2026-12-12.md`.

## 2. SGF replay and local-cycle report

Existing automated replay tests are in `test/historical-repetition-replay.test.js`; the helper is `scripts/historical-replay-audit.js`.

### 1975 Kato–Cho

- Parsed main-line move tokens: 156.
- Reported replay errors: none.
- Whole-board repeated snapshots: none.
- The British Go Journal cross-check identifies ko-capture moves 145, 146, 148, 149, 152, 153, 155, and 156; the replay helper reports one captured stone at each of these moves.
- Interpretation: the whole-board repetition detector does not identify this local triple-ko fight as a whole-board repeat. This is not evidence that the local ko sequence is absent.

### 1993 Rin–Komatsu

- Parsed main-line move tokens: 333.
- Reported replay errors: none.
- Six-move whole-board repeat intervals: 322→328, 323→329, 324→330, 325→331, 326→332, and 327→333.
- Repeating six-move cycle in the stored SGF coordinate convention:
  - 323 B[ar], captures [aq]
  - 324 W[es], captures []
  - 325 B[cs], captures [ds, es]
  - 326 W[aq], captures [ar]
  - 327 B[bs], captures []
  - 328 W[ds], captures [cs, bs]

Coordinate conventions must be stated whenever these coordinates are compared with printed diagrams. The repository's local replay helper uses SGF coordinates with row index increasing downward; do not silently mix this with published Go coordinates where A1 is conventionally at the lower-left.

### Replay-auditor limitations

The current helper is a lightweight independent board-transition checker, not yet a complete SGF rules referee. It extracts move tokens with a regular expression and does not fully parse SGF game trees/variations or setup properties such as AB/AW/AE and PL. It records suicide as an error but continues replay; it does not enforce ko/superko legality. Therefore its snapshots and capture reports are useful audit evidence, but they must not be described as a complete legal replay certification. The next implementation step is a proper main-line SGF parser, explicit setup/pass handling, strict illegal-move stopping, and separate local-region cycle tracking.

## 3. Dead-stone dispute test record

The acceptance tests in `test/rules-engine-acceptance.test.js` currently cover:

1. Both players agree on a connected dead group; the complete group is removed before Chinese area scoring.
2. Different dead-stone proposals prevent scoring; resuming play clears both proposals.
3. A player may revise a proposal, and scoring proceeds only after agreement.

These are automated state-transition tests using constructed boards. They are not a collection of independently adjudicated professional-game life-and-death disputes. A stronger evidence set still needs sourced positions, expected status, independent review, and records for seki, unsettled groups, disputed status, and resumed-play outcomes.

## 4. Independent scoring table

The current fixture is `test/fixtures/independent-rules-benchmark.json`; the comparison test is `test/independent-scoring-benchmark.test.js`.

| Benchmark | Independently authored expected Black area | Expected White area | Komi | Expected result |
|---|---:|---:|---:|---|
| Empty board, no owned area | 0 | 0 | 7.5 | White by 7.5 |
| Nine full Black columns, one neutral center column, nine full White columns | 180.5 | 180.5 | 7.5 | White by 7.5 |
| One agreed dead White stone enclosed by Black | 361 | 0 | 7.5 | Black by 353.5 |

The automated test compares the engine output with these expected values. These are hand-authored synthetic benchmark cases, not yet an independent expert-certified scoring corpus. The next scoring audit should add per-intersection ledgers (stone points, single-color territory, dame, agreed dead stones, and komi) and a second implementation or independent human calculation for every benchmark. In particular, the current fixture's fractional half-point areas are expected values for its constructed dame region and should be checked against an independently documented region-by-region ledger before being treated as gold data.

## 5. Acceptance gates before KataGo integration

- [ ] Retrieve and preserve direct primary-source SGF bytes where available; record URL, retrieval date, byte length, SHA-256, and source identity separately from mirror identity.
- [ ] Upgrade the SGF parser/replayer to handle setup properties, passes, main-line selection, strict legality, and complete snapshots.
- [ ] Independently annotate the local cycle intervals and captures; obtain a second reviewer for the historical classification.
- [ ] Add sourced dead/alive/seki/dispute examples with independent expected outcomes.
- [ ] Publish point-by-point scoring ledgers and compare them with both the engine and an independent calculation.
- [ ] Keep unresolved cases explicitly blocked or referee-adjudicated; do not infer a result from an unclassified repetition.

Until these gates are met, the current automated suite is a useful regression baseline, not a claim of complete Chinese-rules conformance.
