# Independent evidence workplan — 2026-12-13

## Purpose and evidence standard

This register tracks evidence that cannot be established by a passing unit test alone. It supplements, and does not replace, `docs/rules-evidence-audit-2026-12-12.md` and the four-week validation log.

Evidence labels:

- **Automated regression**: a reproducible test of this repository's implementation.
- **Source corroboration**: a claim supported by an identifiable external source.
- **Independent review**: a second person performs the check without using the first person's result as their answer key.
- **Primary-byte verification**: the actual bytes retrieved from the claimed primary source are preserved and hashed.
- **Blocked**: the evidence has not been obtained. A template, model re-reading, mirror, or passing test does not change this status.

No item is promoted to independently verified until its required evidence artifacts are attached or linked and the reviewer identity/date are recorded.

## Priority register

| ID | Evidence gap | Required independent evidence | Current status | Promotion gate |
|---|---|---|---|---|
| E-01 | 1975 Kato–Cho triple-ko source bytes | Retrieve the linked direct CWI SGF if accessible; preserve unmodified bytes, exact URL, retrieval UTC, byte length, SHA-256, and response metadata. Compare headers and every move token with the project fixture and mirror. | Primary bytes not obtained; mirror move sequence corroborated, not byte-identical. | Direct-source bytes and hash recorded; move-by-move comparison report reviewed. If unavailable, retain as blocked and state the retrieval limitation. |
| E-02 | 1993 Rin–Komatsu eternal-life source bytes and topology | Preserve bytes from an authoritative archival endpoint if obtainable; independently replay all 333 moves and annotate the six-move cycle with before/after board snapshots and captures. | Public-mirror byte identity and program replay recorded; direct archival master and second-person local-cycle annotation remain open. | Source provenance, byte hash, replay artifact, and independent topology review all present. |
| E-03 | 1838/1963 candidate records | Locate a complete original record or authoritative facsimile; document the exact source and complete move sequence. Do not infer a historical game from a diagram or a partial reconstruction. | Research leads only; original records not established. | Original/authoritative record, full replay, and independent classification. Otherwise remain research-only. |
| E-04 | 2002 Chinese rules Diagram 4 | Reviewer A transcribes each of the four regions from the primary PDF into separate coordinate tables. Reviewer B independently inspects the original figure without seeing A's tables, records coordinates and orientation, then the two tables are compared point-by-point. | Primary figure located; no second-person transcription completed. | Both signed/date-stamped transcriptions, resolved discrepancy log, coordinate convention, and source page/image reference. |
| E-05 | Special-cycle labels | For every candidate: full-board move sequence, per-move board states, capture ledger, local-window history, and a referee/source-backed label. Keep ambiguous cycles unclassified. | Program emits conservative candidates; independent referee annotation is missing. | Two independent reviewers agree on local topology and the source basis; disagreements remain explicitly unresolved. |
| E-06 | SGF semantic completeness | Add fixtures for root and non-root setup properties, PL, passes, multiple game trees, sibling variations, escaped values, unknown properties, malformed nodes, and illegal move/repetition handling. Compare parser/replayer behavior with the FF[4] specification and an independent SGF implementation. | Parser supports collection/tree syntax and selected root setup; replay currently selects the first variation path and rejects non-root setup. Full rules legality is not certified. | Test matrix and differential results published; unsupported semantics rejected explicitly rather than silently ignored. |
| E-07 | Life-and-death, seki, and disputes | Build a sourced reference set with initial position, play sequence or diagram, expected status, adjudication basis, and source citation. A second reviewer independently labels each position before seeing engine output. | Current tests mainly verify proposal/agreement state transitions; independent reference corpus is insufficient. | Reviewed examples cover alive, dead, seki, unsettled/disputed, resume-play, and agreed-dead removal. |
| E-08 | Independent area-scoring ledger | For each benchmark, independently enumerate all 361 intersections as Black stone, White stone, Black-owned empty, White-owned empty, shared/dame, or agreed-dead removal. Have a second person calculate totals and komi without seeing engine output. | **Three 361-intersection review CSVs created** under `docs/scoring-review-*.csv`. They include input positions but leave independent category/count fields blank. Human review and second calculation remain pending. | Two ledgers agree point-by-point and arithmetically; fixture status updated with reviewer/date and source/rule basis. |
| E-09 | Android/browser referee workflow | Record device/browser version, viewport, steps, screenshots or screen recording, expected result, observed result, and defects for move, pass, ko warning, dispute/resume, scoring, and reset. | Automated DOM smoke exists; physical-device session outstanding. | Reproducible real-device checklist completed; automation and manual evidence remain separately labeled. |

## Reviewer independence protocol

1. Assign a reviewer who did not author the first transcription/calculation.
2. Give the reviewer the primary source and the blank template only. Do not provide the first answer table, expected program output, or prior classification.
3. Record reviewer name or agreed identifier, role/qualification, date, source revision, and exact scope reviewed.
4. Preserve the reviewer's original unedited result before reconciliation.
5. Record every disagreement with location, both proposed values, resolution basis, and who approved the resolution.
6. A second pass by the same person is useful quality control but is not a second independent reviewer.

## Required artifact templates

### Primary-source byte manifest

| Field | Value |
|---|---|
| Case ID | |
| Source owner/archive | |
| Exact URL | |
| Retrieval timestamp (UTC) | |
| HTTP status/content type (if available) | |
| Raw byte length | |
| SHA-256 of raw bytes | |
| Local filename | |
| Project fixture byte length/SHA-256 | |
| Byte-identical? | |
| Move-token-identical? | |
| Differences and reviewer | |

Hash the exact downloaded bytes before decoding, newline conversion, SGF normalization, or metadata edits. A Git blob SHA is not a SHA-256 of the raw file and must be labelled separately.

### Independent board transcription

| Field | Value |
|---|---|
| Source and page/figure | |
| Board orientation and coordinate convention | |
| Reviewer | |
| Review date | |
| Black coordinates | |
| White coordinates | |
| Markers/labels (A, B, triangles, etc.) | |
| Empty/uncertain intersections | |
| Image crop/hash | |

### Point-by-point scoring ledger

| Coordinate | Original occupant | Agreed-dead? | Final category | Counted for |
|---|---|---|---|---|
| A1 … T19 | | | | |

Include separate totals for living Black stones, living White stones, Black-owned empty points, White-owned empty points, shared/dame points, removed agreed-dead stones, komi, final margin, and result. Explain how each region's boundary was determined.

### Move-by-move replay record

| Move | Color | SGF coordinate | Board hash/snapshot | Captures | Legality | Whole-board repeat | Local-cycle note |
|---:|---|---|---|---|---|---|---|

State the coordinate convention and hash algorithm. Keep parser output, independent replay output, and human annotations as separate artifacts.

## SGF and rules reference basis

- The 2002 Rules of Weiqi translation identifies itself as approved by the Chinese Weiqi Association. Its Article 20.3 names triple ko, quadruple ko, eternal-life ko, and two-stone ko, while noting tournament-specific alternatives. It is the primary textual basis for this project's Diagram 4 audit: https://weiqi.org.sg/wp-content/uploads/2025/09/The-Chinese-Rules-of-Weiqi.pdf
- The 2002 rules PDF mirror is also available at https://home.snafu.de/~jasiek/c2002.pdf. The four regions on Diagram 4 must be transcribed from the figure itself; the article's text does not by itself identify which corner is which.
- The FF[4] SGF specification describes SGF as a tree-based format with variations and setup/game-record properties: https://www.red-bean.com/sgf/ and https://cvsbook.red-bean.com/sgf/sgf4.html
- The Chinese Weiqi Association rules page is a useful current rule-text cross-check: https://wqwh.weiqi.org.cn/rules/

These references support rule/format interpretation. They do not prove that a particular historical SGF is an original archival byte stream or that a particular local shape has been independently classified.

## Immediate execution order

1. E-04: deliver the Diagram 4 packet and blank transcription template to a genuinely independent second reviewer; obtain both independent transcriptions.
2. E-08: give the three point-by-point scoring CSVs to an independent reviewer; obtain category assignments and an independent arithmetic total for each case.
3. E-01/E-02: continue primary-byte retrieval and preserve each source attempt without substituting a mirror for an original.
4. E-06: extend SGF semantic tests around the already identified setup/variation limitations.
5. E-05/E-07/E-09: collect independent expert, life-and-death, and real-device evidence as reviewers and device access become available.

## Current conclusion

This register is a workplan and evidence-control record, not proof that the gaps have been closed. At creation, E-01 through E-09 remain open to the extent stated in the status column. Do not mark any item complete merely because this document or another automated test has been added.


## 2026-12-13 single-reviewer update

- Three 361-point preliminary scoring CSVs have been completed by the current single record-keeper and committed separately. Summary: empty board 0–0 with 361 unowned points; two-sided columns 171–171 with 19 dame; agreed-dead-stone fixture Black 9, White 0, 352 open exterior points unowned. With project komi 7.5 to White, preliminary outcomes are White +7.5, White +7.5, and Black +1.5 respectively.
- Files: `docs/scoring-first-pass-single-reviewer-empty-board-2026-12-13.csv`, `docs/scoring-first-pass-single-reviewer-two-sided-neutral-2026-12-13.csv`, `docs/scoring-first-pass-single-reviewer-agreed-dead-stone-2026-12-13.csv`.
- Audit note: `docs/single-reviewer-preliminary-scoring-audit-2026-12-13.md`.
- All three are explicitly marked **single-reviewer preliminary; independent review pending**. Original blank templates remain unchanged.
- Diagram 4 point-by-point transcription is still not complete; no coordinates or corner classifications are being guessed. E-04 remains open. E-08 remains open pending independent scoring review.
- Latest observed CI at this update: Tests #291 and Coverage #10 were still in progress on commit `581f4fa728297188f15d07b06fb535ef348a0746`; earlier Tests #290 and Coverage #9 passed on `6712e5c30f22fcdede823593d994e043537efd82`. Do not treat #291/#10 as passed until their final status is checked.
