# Diagram 4 historical-source hunt — 2026-12-12

## What the primary diagram actually proves

The 2002 *Rules of Weiqi (Go)*, approved by the Chinese Weiqi Association, places four spatially separated formations in Diagram 4. Article 20.3 names triple ko, quadruple ko, eternal-life ko, two-stone ko, and other rare whole-board repetitions, but it does not label the four quadrants individually, number moves, show arrows, or cite the games from which the formations were taken.

Primary PDF: https://home.snafu.de/~jasiek/c2002.pdf
Relevant printed page: 23 (PDF page index 22), Article 20.3 and Diagram 4.

Therefore the four quadrants must remain identified only by location (upper-left, upper-right, lower-left, lower-right) until an independent source establishes their type. It is not safe to assign the four named categories to the four corners by visual guess.

## Historical candidate sources located

### Triple-ko candidate: Sugiyama Chiyosaburo vs. Toya Dowa, 1838-04-13

Source: A. E. Brouwer, “Triple Ko”, https://homepages.cwi.nl/~aeb/go/rules/triple_ko.html

The commentary identifies a local shape with two groups sharing a ko and a further false eye. It states that Black has just captured at O19 and gives the following *probable cycle reconstruction*:

1. White S19
2. Black L15
3. White N19
4. Black R19
5. White L16
6. Black O19 — the position repeats

The page links an SGF for the historical game and a local position diagram:
- SGF link target: https://homepages.cwi.nl/~aeb/go/rules/triple_ko_1.sgf
- Position image: https://homepages.cwi.nl/~aeb/go/rules/triple_ko_1.png

Evidence status:
- Historical game and named players/date: sourced.
- Six-move cycle: explicitly described by the secondary commentary, but qualified by the author as “probably”.
- Full historical game SGF bytes and full initial setup have not yet been independently ingested in this project.
- This candidate is NOT yet mapped to any one of the four 2002 Diagram 4 regions.
- No independent replay result is claimed for this candidate yet.

### Quadruple-ko candidate: Hashimoto Yoshimi vs. Isogawa Masao, 1963-07-04

Source: A. E. Brouwer, “Quadruple Ko”, https://homepages.cwi.nl/~aeb/go/rules/quadruple_ko.html

The commentary identifies four active ko points:
- E12
- O18
- R8
- S6

It explains the strategic relation between these kos and the dead group at S10. The page links the historical SGF:
https://homepages.cwi.nl/~aeb/go/rules/quadruple_ko_1.sgf

Evidence status:
- Historical game/date and four ko coordinates: sourced.
- Complete chronological cycle sequence and exact move range: not present in the cited commentary excerpt and not yet independently transcribed from the SGF.
- This candidate is NOT yet mapped to any one of the four 2002 Diagram 4 regions.
- No independent replay result is claimed for this candidate yet.

A second quadruple-ko candidate is the old Chinese game Ku Shen-yi vs. Seng Kuan-ju, circa 1740. The same source gives the tactical points N2, N3, O4, A12 and A7, A12, and links an SGF, but the date is approximate and a complete move sequence still needs source verification.

### Eternal-life candidate: Rin Kaiho vs. Komatsu Hideki, 1993-09-02

Source record already stored in this repository:
- SGF: test/fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf
- Independent replay: test/fixtures/rin-kaiho-komatsu-hideki-1993-independent-replay.json
- Historical discussion: https://giveitago.io/library/eternal-ko

The independent replay covers all 333 main-line moves. The repeated full-board snapshots give six overlapping intervals in one sustained six-move-period episode. The move cycle at the end of the record, expressed in standard Go coordinates (A1 at the lower-left; I omitted), is:

322 White G8
323 Black A2
324 White E1
325 Black C1
326 White A3
327 Black B1
328 White D1 — repeats the board position after move 322
329 Black A2
330 White E1
331 Black C1
332 White A3
333 Black B1 — repeats the board position after move 327

The existing independent fixture uses a different explicit convention: A1 is the upper-left intersection and row numbers increase downward. Do not mix the two coordinate conventions.

Evidence status:
- Complete SGF main line and move-by-move independent whole-board replay: available in the repository.
- Whole-board repeat intervals: independently reproduced and tested.
- The game's result/comment identifies eternal ko at game level.
- The candidate local fight has not yet been proven to be one of the four printed 2002 Diagram 4 regions. The six whole-board repeat intervals do not, by themselves, provide six local-shape labels.

### Two-stone-ko candidate: unresolved

No independently verified historical game with a full move sequence and an unambiguous match to the “two-stone ko” wording in Article 20.3 has yet been located.

The 1988 Chinese rules translation has a separate Diagram 7 captioned “Double-ko seki with double ko stones”:
https://www.cs.cmu.edu/~wjh/go/rules/Chinese.html

This is related terminology, but it is a different rules edition and figure numbering. It must not be silently treated as the source of a 2002 Diagram 4 quadrant or as an exact synonym for “two-stone ko”.

## Four-region assignment table

| 2002 Diagram 4 region | Candidate historical source | Coordinate transcription | Chronological sequence | Independent replay | Assignment status |
|---|---|---|---|---|---|
| Upper-left | Triple-ko candidate (1838 Sugiyama–Toya) | Candidate local diagram exists; full setup transcription pending | Six-move cycle is a published probable reconstruction | Pending; SGF/setup not yet ingested | Unmapped |
| Upper-right | Quadruple-ko candidate (1963 Hashimoto–Isogawa) | Four ko points E12, O18, R8, S6 are documented | Full sequence pending SGF extraction | Pending | Unmapped |
| Lower-left | Eternal-life candidate (1993 Rin–Komatsu) | Full-board coordinates available in replay fixture; local-region extraction and visual match pending | Complete 333-move SGF; final repeated intervals listed above | Completed for full SGF and full-board snapshots | Unmapped |
| Lower-right | No verified candidate | Pending | Pending | Pending | Unresolved |

The candidate-to-quadrant placements above are search leads only, not asserted matches. They are intentionally marked “unmapped”.

## Coordinate and replay acceptance rules

For each quadrant, a record can be promoted to verified only after all of the following are present:

1. A source identifies the historical game or published move sequence, with author/publisher, date, page or game identifier, and stable URL/archive reference.
2. The source supplies the starting position and chronological moves. If a source gives only a final diagram, the sequence must remain unknown.
3. Coordinates are transcribed in a named convention. The project convention (A1 upper-left) and standard Go coordinates (A1 lower-left, I omitted) must never be mixed.
4. A second coordinate pass independently checks every occupied point and color.
5. A replay independent of the production rules engine applies every move, capture, and pass, and emits a snapshot after each move.
6. The replayed target position matches the corresponding printed quadrant under only a documented rotation/reflection.
7. A source-backed label identifies the local shape. The label must not be inferred from the quadrant's location.

## Retrieval verification update — 2026-12-12

The SGF anchors on the two CWI source pages were followed directly during this audit:
- Triple-ko anchor resolves to https://homepages.cwi.nl/~aeb/go/rules/triple_ko_1.sgf
- Quadruple-ko anchor resolves to https://homepages.cwi.nl/~aeb/go/rules/quadruple_ko_1.sgf

The web retrieval service returned an inaccessible-resource error for both SGF URLs. A direct runtime fetch attempt also failed at DNS resolution. Thus the linked SGF resources are confirmed as page targets, but their file bytes were **not** retrieved. No claim of original-file verification or replay is made. Note the corrected quadruple-ko filename suffix: the actual page anchor is `quadruple_ko_1.sgf`, not `quadruple_ko_0.sgf`.

A second coordinate reviewer is not available within this execution. The four-region ledger remains null by design; no coordinate list is marked independently reviewed. A repeat transcription by the same operator would not satisfy the independent second-person requirement.


- No evidence yet ties any of the three candidate historical records to a particular quadrant of the 2002 Diagram 4.
- The quadruple-ko and triple-ko candidate sequences have not yet been independently replayed from their original complete SGF records.
- The two-stone-ko source is still missing.
- Consequently, no quadrant is promoted to a verified historical-positive sample, and no local-shape precision/recall figure is reported from these candidates.
