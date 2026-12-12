# Chinese-rules conformance review

Review basis: the published Chinese rules text linked below, plus the 1988
Chinese Weiqi Association rules translation hosted by Carnegie Mellon. This is
a source comparison, not a claim of tournament certification.

## Rule-to-code comparison

| Topic | Rule text | Current implementation | Status |
|---|---|---|---|
| Board and liberties | 19x19; adjacent same-color stones form groups; groups without liberties are removed. | 361-point board, group/liberty traversal, capture and suicide tests. | Covered by engine tests. |
| Ordinary ko | Article 20.1 forbids immediate recapture without a ko threat; the referee rule also specifies loss of turn and a warning. | The engine rejects immediate recapture; a ko recapture is legal after an intervening turn sequence. It does not yet model referee warnings or forfeited turns. | Board legality covered; tournament penalty workflow partial. |
| Long cycles | Article 20.3 names triple ko, quadruple ko, eternal life and two-stone ko; tournament supplements may choose no-result, draw or additional competition. | The engine records move coordinates and exact captured intersections, then looks for reciprocal local ko exchanges in the repeated cycle. It emits conservative candidate labels for triple ko, quadruple ko, eternal life and two-stone ko; ambiguous cycles remain unclassified. | Candidate recognition tested with synthetic signatures; not yet a certified shape recognizer or independent reference-diagram suite. |
| End of game | Both sides agree there are no more moves; two consecutive passes are the normal signal. | Two passes enter the scoring phase. A dispute can resume play. | Covered by session tests. |
| Life and death | Article 21.4 requires agreement; if disputed, play resumes and the player who thinks the stones are dead plays first. | Whole-group proposals must match; the match API requires the first player to be specified, and the browser offers Black-first or White-first. | Covered at API level; more life-and-death reference positions are needed. |
| Area scoring | Remove agreed dead stones, count living stones and enclosed points; points between both colors are shared equally. | The scorer removes agreed dead stones, counts stones and single-color regions, and splits mixed-boundary regions 50/50. | Covered by neutral-region and tie tests. |
| Result | Article 9 compares each side with 180.5; Article 11 in the cited 2002 translation specifies a 3¾-stone compensation for Black. | The project deliberately retains the user-confirmed 7.5-point komi setting; exact adjusted ties return a null winner. | Area-count mechanics covered; compensation differs from the cited 2002 Article 11 and must be treated as a configurable competition setting. |

## Important long-cycle policy limitation

The current Chinese Weiqi Association rules page (Article 20) says whole-board
repetition is in principle prohibited. For rare cases such as triple ko,
quadruple ko, eternal life and two-stone ko, tournament-specific supplementary
rules may choose no-result, a draw or an additional competition. The 1988
translation separately describes a referee draw/replay option and notes a
tension with its general repetition prohibition.

The app exposes no-result, draw and extra-game outcomes in its browser
adjudication panel. Each match stores its permitted outcomes; the UI shows only
those options, and the session API rejects a ruling not enabled for that match.
Replay remains a compatibility option for older rule variants. The event
organizer's published supplementary rules must determine which outcomes are
available in a particular competition. The classifier uses capture/recapture
signatures and intentionally labels its results as candidates. It does not yet
prove that a candidate matches every official diagram, distinguish all
round-robin/cyclic-ko variants, or replace referee confirmation. The SGF
professional-game fixture remains a replay regression test, not an independently
annotated per-move shape-label oracle.

The project's configured 7.5-point komi is an explicit product requirement.
It is not identical to the 3¾-stone compensation stated in Article 11 of the
cited 2002 English translation. The compensation setting should therefore be
selected from the ruleset and tournament configuration rather than described
as a universal feature of Chinese rules.

The engine also models illegal moves by rejecting them. It does not yet
implement all referee penalties described in Articles 18–20, such as a warning
and loss of turn for an improper ko recapture or an invalid move on a forbidden
intersection.

## Sources

1. Chinese Weiqi Association rules page (Chinese), especially Articles 6–9,
   20–21: https://wqwh.weiqi.org.cn/rules/
2. 2002 Chinese Rules of Weiqi translation, approved by the Chinese Weiqi
   Association and hosted by the Singapore Weiqi Association:
   https://weiqi.org.sg/wp-content/uploads/2025/09/The-Chinese-Rules-of-Weiqi.pdf
3. 1988 Chinese Weiqi Association rules translation, hosted by Carnegie
   Mellon: https://www.cs.cmu.edu/afs/cs.cmu.edu/Web/People/wjh/go/rules/Chinese.html

## Automated checks

- test/game.test.js: captures, suicide, ordinary ko, passes, dead-stone
  agreement, resumed play, territory, shared dame and exact score ties.
- test/repetition.test.js: simple ko versus long-cycle detection, candidate
  signatures for triple/quadruple ko, eternal life and two-stone ko, ambiguous
  fallback, and explicit adjudication outcomes.
- test/session.test.js: official match API lifecycle and the 333-move
  professional SGF snapshot manifest.
