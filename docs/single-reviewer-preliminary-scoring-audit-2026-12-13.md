# Single-reviewer preliminary scoring audit — 2026-12-13

**Overall status: single-reviewer preliminary only; independent review pending.**
**Reviewer:** current project record-keeper (single reviewer; no second reviewer available).
**Method:** coordinate-by-coordinate classification of the three existing 361-intersection synthetic scoring fixtures. Original blank review templates were preserved unchanged. New first-pass CSVs are separate derivative records.

## Results

| Fixture | Black area | White area | Neutral / unowned | Komi | Preliminary result |
|---|---:|---:|---:|---:|---|
| Empty board | 0 | 0 | 361 | 7.5 to White | White ahead by 7.5 |
| Two-sided columns | 171 | 171 | 19 shared neutral points | 7.5 to White | White ahead by 7.5 |
| Agreed dead White stone enclosed by Black | 9 | 0 | 352 open exterior points | 7.5 to White | Black ahead by 1.5 |

## Coordinate-level accounting

1. **Empty board:** all 361 intersections are empty and unowned. Neither player has stones or enclosed territory.
2. **Two-sided columns:** Black occupies 9 complete columns (171 stones); White occupies 9 complete columns (171 stones); the middle column K1–K19 contains 19 empty points adjacent to both colors and is classified as dame / neutral.
3. **Agreed dead stone:** the fixture contains eight Black stones forming a closed ring around one White stone at K10. Given the fixture's explicit agreed-dead input, the White stone is removed for scoring and K10 is counted as one Black territory point. Black therefore has 8 living stones + 1 territory point = 9. The other 352 empty intersections are in the open exterior and are not counted as territory.

## Files

- `scoring-first-pass-single-reviewer-empty-board-2026-12-13.csv`
- `scoring-first-pass-single-reviewer-two-sided-neutral-2026-12-13.csv`
- `scoring-first-pass-single-reviewer-agreed-dead-stone-2026-12-13.csv`

Each file contains 361 coordinate rows, a first-pass category, the side credited, a note, and the explicit status `single-reviewer preliminary; independent review pending`.

## Diagram 4 transcription status

**Not completed.** The source PDF page is located, but no point-by-point coordinate transcription is being claimed in this audit. The four-corner diagram must be enlarged/cropped at adequate resolution and transcribed point by point; uncertain intersections must remain marked uncertain. The absence of a second reviewer remains explicit. No region-to-category mapping (triple ko, quadruple ko, eternal life ko, two-stone ko) is inferred from the drawing.

## Limitations and next gate

- These are three synthetic fixtures, not a broad independent scoring benchmark.
- The calculations are a first-pass application of the project's configured Chinese area-scoring model and 7.5 komi; they are not a formal ruling or independent certification.
- A second reviewer has not checked any of the three tables.
- Diagram 4 has not yet received a first-pass coordinate transcription.
- Do not describe these results as independently verified or as completion of E-04 / E-08. Independent review and dispute resolution remain open.
