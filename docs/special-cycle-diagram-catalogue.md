# Official special-cycle diagram catalogue and validation ledger

## Primary rule source

The primary reference for this project is the 2002 Chinese Rules of Weiqi,
approved by the Chinese Weiqi Association and translated by Guo Juan 5p.
The Singapore Weiqi Association hosts the complete PDF:

https://weiqi.org.sg/wp-content/uploads/2025/09/The-Chinese-Rules-of-Weiqi.pdf

Relevant official clauses in that edition:

- Article 5, Diagram 2: forbidden intersections (suicide without capture).
- Article 20.2, Diagram 3: false multiple rotational ko; the marked Black A
  move is identified as a false ko.
- Article 20.3, Diagram 4: examples of triple ko, quadruple ko, eternal-life
  ko and two-stone ko. The article allows tournament supplements such as
  no-result, draw or additional competition.
- Article 18.3: immediate ko recapture before a ko threat is ineffective,
  forfeits one turn and receives a warning.
- Article 19: a move on a forbidden intersection is invalid and forfeits one
  turn.

The Chinese Weiqi Association's online rules page also publishes the Chinese
text of Articles 6–9 and 20–21:
https://cwqa.qilue.com/rules/

## Diagram inventory

| Pattern | Official reference | Independent fixture status |
|---|---|---|
| False multiple rotational ko | 2002 Article 20.2, Diagram 3 | Source identified; diagram transcription and move-by-move fixture still pending. |
| Triple ko | 2002 Article 20.3, Diagram 4 | Source identified; diagram transcription and move-by-move fixture still pending. |
| Quadruple ko | 2002 Article 20.3, Diagram 4 | Source identified; diagram transcription and move-by-move fixture still pending. |
| Eternal-life ko | 2002 Article 20.3, Diagram 4 | Source identified; diagram transcription and move-by-move fixture still pending. |
| Two-stone ko | 2002 Article 20.3, Diagram 4 | Source identified; diagram transcription and move-by-move fixture still pending. |

Important: Diagram 4 is a combined figure in the official PDF. Do not infer
board coordinates from text labels or synthetic move signatures. Each board
must be transcribed from the actual printed diagram, reviewed independently,
and stored with its source page, coordinate convention, side to move, expected
cycle and expected ruling before it can be called a standard fixture.

## Professional-record validation ledger

| Record | What is verified | What is not yet verified |
|---|---|---|
| Kato Masao–Cho Chikun, 1975, triple-ko SGF | Main line replays all 156 moves; metadata identifies the game as triple ko. | The main line does not contain a repeated complete-board position, so it is not a positive whole-board cycle-classifier fixture. |
| Rin Kaiho–Komatsu Hideki, 1993, eternal-ko SGF | Main line replays all 333 moves. The SGF game comment states that the result was no-result due to eternal ko. Engine replay exposes six overlapping 6-move repeated-position detections: 322–328 through 327–333. | The six detections form one sustained period-6 episode, not six independent ko fights. The current classifier now leaves this professional cycle unclassified rather than incorrectly calling it a two-stone-ko candidate. The game-level SGF comment is not an independent move-by-move referee annotation. |

A professional SGF is not automatically a gold-standard classification oracle.
For every positive and negative sample, the validation record must include
independently reviewed board state, move number, side to play, full-board hash,
cycle start/end, local ko exchanges, expected label and reviewer/source.
Report false positives, false negatives and unclassified cases separately.

## Recognition status

The current runtime recognizer is deliberately conservative and emits
candidate labels only. Synthetic unit tests verify its current capture /
recapture signatures; they do not certify the official diagrams. The next
acceptance gate is to transcribe each official diagram into a fixture, replay
its cycle, and validate each intermediate board before comparing the
classifier output.

## Referee penalty implementation status

The referee-aware match API now applies the directly specified Article 18.3
and Article 19 consequences. Article 24.1 applies a one-point deduction to
the warned player's final area count; Article 24.2 ends the game as a forfeit
when that player receives a second warning. The UI displays the warning totals
and event history. Automated tests include a lightweight DOM smoke harness;
real mobile-browser testing remains outstanding.

The referee-aware match API now applies these Article 18.3
and Article 19 consequences:

- Immediate ko recapture: attempted move has no board effect; turn is
  forfeited; a warning event is recorded.
- Forbidden intersection (suicide without capture): attempted move has no
  board effect; turn is forfeited; no automatic warning is added by Article 19.
- Occupied points, out-of-board coordinates and wrong-phase attempts are
  rejected as input errors and are not treated as referee penalties.

Warning events can also be recorded through the explicit referee API, which
supports events such as take-back or false-capture rulings when a human referee
has determined the facts. The current UI logs events produced by the live
match flow; a full referee control panel for manually entering every Article
17/18 warning type remains outstanding.


## Move-by-move professional review ledger

The 1993 SGF contains six shifted whole-board repetition detections with a
period of six moves: 322 to 328, 323 to 329, 324 to 330, 325 to 331, 326 to
332 and 327 to 333. These are one sustained endgame repetition episode, not
six independent fights. The SGF's own game comment calls the result an
eternal-ko no-result. The engine now conservatively reports the move-level
pattern as unclassified, because its earlier two-stone-ko heuristic also
matched this known eternal-ko record. That was treated as a false-positive
risk and the heuristic was narrowed.

The machine-readable review ledger is
[test/fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.review.json](../test/fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.review.json).
The game-level SGF comment is not a move-by-move independent annotation.
Consequently, false-positive and false-negative counts for this professional
record remain null; six move-level detections are currently unclassified.
The audit helper and its synthetic confusion-matrix tests are available in
src/repetition-audit.js and test/repetition-audit.test.js.

## Diagram 4 transcription limitation

The 2002 edition presents Diagram 4 as one composite 19x19 board containing
multiple separated corner/edge formations. Article 20.3 names four pattern
types but does not label each formation with its corresponding type in the
figure text. The source image is available at
https://home.snafu.de/~jasiek/c2002.pdf#page=23.
Until each formation has been transcribed into coordinates and the type-to-
formation mapping has been independently confirmed, the project does not
claim four official gold-standard board fixtures. Synthetic candidate tests
remain separate from these official-diagram fixtures.


## Machine-readable Diagram 4 transcription ledger

The initial audit ledger is
[test/fixtures/chinese-rules-diagram-4-transcription-ledger.json](../test/fixtures/chinese-rules-diagram-4-transcription-ledger.json).
It records the four spatial regions and the coordinate convention, while
leaving pattern labels, stone coordinates, side-to-move, move sequences and
expected rulings explicitly null. This is intentional: the printed figure is
a static composite board and does not provide chronological move numbers or
a type-to-quadrant key. A complete sequence reconstructed from the final
diagram alone would not be uniquely determined and must not be presented as
the historical sequence.

The ledger acceptance gate distinguishes a primary-source historical
sequence from a constructed legal demonstration. Both may be useful, but
they must never be mixed in the same gold-standard accuracy denominator.
