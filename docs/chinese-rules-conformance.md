# Chinese-rules conformance review

Review basis: the published Chinese rules text linked below, plus the 1988
Chinese Weiqi Association rules translation hosted by Carnegie Mellon. This is
a source comparison, not a claim of tournament certification.

## Rule-to-code comparison

| Topic | Rule text | Current implementation | Status |
|---|---|---|---|
| Board and liberties | 19x19; adjacent same-color stones form groups; groups without liberties are removed. | 361-point board, group/liberty traversal, capture and suicide tests. | Covered by engine tests. |
| Ordinary ko | Immediate recapture is forbidden. | Chinese-adjudication mode rejects a board repetition at distance 2. | Covered by repetition tests. |
| Long cycles | 2002 Article 20 treats triple-ko, four-ko, eternal-life and similar full-board repetitions as exceptional cases, with event-specific supplementary outcomes. The 1988 text lists referee draw/replay as possible outcomes. | A repeated board after a longer cycle is applied provisionally, then the live match pauses for a draw/replay ruling. | Partial; not a universal tournament ruling. |
| End of game | Both sides agree there are no more moves; two consecutive passes are the normal signal. | Two passes enter the scoring phase. A dispute can resume play. | Covered by session tests. |
| Life and death | Players agree on dead groups; disagreement is settled by further actual play. | Whole-group proposals must match; a dispute resumes play, with the side asserting the dead group choosing who plays first in the browser UI. | Covered at API level; tournament referee workflows remain future work. |
| Area scoring | Remove agreed dead stones, count living stones and enclosed points; points between both colors are shared equally. | The scorer removes agreed dead stones, counts stones and single-color regions, and splits mixed-boundary regions 50/50. | Covered by neutral-region and tie tests. |
| Result | Compare each side's total with 180.5; exact equality is a draw before any compensation/komi adjustment. | Scores are compared after the configured 7.5-point komi; an exact adjusted tie returns a null winner. | Covered by tests. |

## Important long-cycle policy limitation

The current Chinese Weiqi Association rules page (Article 20) says whole-board
repetition is in principle prohibited. For rare cases such as triple ko,
quadruple ko, eternal life and two-stone ko, tournament-specific supplementary
rules may choose no-result, a draw or an additional competition. The 1988
translation separately describes a referee draw/replay option and notes a
tension with its general repetition prohibition.

The app now exposes no-result, draw and extra-game outcomes in its browser
adjudication panel, while retaining replay as a compatibility option in the
engine API. The event organizer's published supplementary rules must determine
which outcomes are available in a particular competition. The engine still
does not classify exact repetition topology; it detects a long-cycle board
repeat and pauses for an explicit ruling.

## Sources

1. Chinese Weiqi Association rules page (Chinese), especially Articles 6–9,
   20–21: https://wqwh.weiqi.org.cn/rules/
2. 1988 Chinese Weiqi Association rules translation, hosted by Carnegie
   Mellon: https://www.cs.cmu.edu/afs/cs.cmu.edu/Web/People/wjh/go/rules/Chinese.html
3. 2002 Chinese Go Competition Rules text (reproduced copy), especially
   Articles 6–9 and 20–21:
   https://m.sohu.com/a/664574520_100152520/

## Automated checks

- test/game.test.js: captures, suicide, ordinary ko, passes, dead-stone
  agreement, resumed play, territory, shared dame and exact score ties.
- test/repetition.test.js: simple ko versus long-cycle detection and
  explicit adjudication outcomes.
- test/session.test.js: official match API lifecycle and the 333-move
  professional SGF snapshot manifest.
