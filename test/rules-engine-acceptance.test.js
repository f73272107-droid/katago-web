import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, createGame, passTurn, pointToIndex,
  proposeDeadStones, resumePlayAfterDispute, scoreArea,
  classifyRepetitionCycle, adjudicateRepetition,
} from "../src/game.js";
import {
  createMatch, passMatchTurn, submitDeadStoneProposal,
  resumeDisputedMatch, getMatchScore, ruleOnMatchRepetition,
} from "../src/session.js";

const idx = (x, y) => pointToIndex(x, y);

function enterScoring(game) {
  return passTurn(passTurn(game));
}

function agreeDeadStones(game, points = []) {
  game = proposeDeadStones(game, BLACK, points);
  return proposeDeadStones(game, WHITE, points);
}

test("dead-stone agreement removes the entire connected group before Chinese area scoring", () => {
  const board = Array(361).fill(EMPTY);
  board[idx(5, 5)] = BLACK;
  board[idx(5, 6)] = BLACK;
  board[idx(18, 18)] = WHITE;

  const finished = agreeDeadStones(enterScoring(createGame({ board, komi: 7.5 })), [idx(5, 5)]);
  assert.equal(finished.phase, "finished");
  assert.equal(finished.agreedDeadStones.size, 2);

  const score = scoreArea(finished);
  assert.equal(score.black, 0);
  assert.equal(score.white, 361);
  assert.equal(score.black + score.white, 361);
  assert.equal(score.blackMinusWhite, -368.5);
  assert.equal(score.winner, WHITE);
});

test("disputed dead groups cannot be scored and resume play clears both proposals", () => {
  const board = Array(361).fill(EMPTY);
  board[idx(4, 4)] = BLACK;
  board[idx(4, 5)] = BLACK;
  board[idx(14, 14)] = WHITE;

  let game = enterScoring(createGame({ board }));
  game = proposeDeadStones(game, BLACK, [idx(4, 4)]);
  game = proposeDeadStones(game, WHITE, []);
  assert.equal(game.phase, "scoring");
  assert.throws(() => scoreArea(game), /agree on dead stones/);

  game = resumePlayAfterDispute(game, { toPlay: BLACK });
  assert.equal(game.phase, "playing");
  assert.equal(game.toPlay, BLACK);
  assert.equal(game.consecutivePasses, 0);
  assert.equal(game.deadStoneProposals[BLACK], null);
  assert.equal(game.deadStoneProposals[WHITE], null);
});

test("a player may revise a dead-group proposal until both sides agree", () => {
  const board = Array(361).fill(EMPTY);
  board[idx(2, 2)] = BLACK;
  board[idx(2, 3)] = BLACK;
  board[idx(16, 16)] = WHITE;

  let match = createMatch({ board });
  match = passMatchTurn(passMatchTurn(match));
  match = submitDeadStoneProposal(match, BLACK, [idx(2, 2)]);
  match = submitDeadStoneProposal(match, WHITE, []);
  assert.equal(match.phase, "scoring");
  match = submitDeadStoneProposal(match, WHITE, [idx(2, 3)]);
  assert.equal(match.phase, "finished");
  assert.equal(match.agreedDeadStones.size, 2);

  const score = getMatchScore(match);
  assert.equal(score.black, 0);
  assert.equal(score.white, 361);
  assert.equal(score.winner, WHITE);
});

test("Chinese area totals conserve all 361 intersections across dame and territory regions", () => {
  const board = Array(361).fill(EMPTY);
  for (let y = 0; y < 19; y += 1) {
    for (let x = 0; x < 8; x += 1) board[idx(x, y)] = BLACK;
    for (let x = 11; x < 19; x += 1) board[idx(x, y)] = WHITE;
  }
  // Three connected dame columns, plus one enclosed single-color point.
  board[idx(3, 3)] = EMPTY;
  board[idx(9, 3)] = EMPTY;
  const game = agreeDeadStones(enterScoring(createGame({ board, komi: 0 })));
  const score = scoreArea(game);

  assert.equal(score.black + score.white, 361);
  assert.equal(score.black, 152.5);
  assert.equal(score.white, 208.5);
});

test("edge-connected empty regions are not territory unless bounded by one color", () => {
  const board = Array(361).fill(EMPTY);
  board[idx(0, 0)] = BLACK;
  board[idx(18, 18)] = WHITE;
  const game = agreeDeadStones(enterScoring(createGame({ board, komi: 0 })));
  const score = scoreArea(game);

  assert.equal(score.black, 180.5);
  assert.equal(score.white, 180.5);
  assert.equal(score.black + score.white, 361);
  assert.equal(score.winner, null);
});

test("an unclassified long cycle remains a referee decision, not an automatic result", () => {
  const cycle = [
    { color: BLACK, point: 40, capturedPoints: [20] },
    { color: WHITE, point: 80, capturedPoints: [] },
    { color: BLACK, point: 120, capturedPoints: [] },
    { color: WHITE, point: 20, capturedPoints: [40] },
    { color: BLACK, point: 81, capturedPoints: [] },
    { color: WHITE, point: 121, capturedPoints: [] },
  ];
  const classification = classifyRepetitionCycle(cycle, 6);
  assert.equal(classification.kind, "unclassified-long-cycle");
  assert.equal(classification.confidence, "unclassified");

  let match = createMatch();
  match.phase = "repetition-adjudication";
  match.repetition = { kind: classification.kind };
  assert.throws(() => ruleOnMatchRepetition(match, "replay"), /not enabled/);
  match = ruleOnMatchRepetition(match, "no-result");
  assert.equal(match.phase, "finished");
  assert.equal(match.result.type, "no-result");
  assert.throws(() => getMatchScore(match), /cannot be area-scored/);
});

test("long-cycle replay and extra-game rulings require another game rather than awarding area points", () => {
  for (const ruling of ["replay", "extra-game"]) {
    const pending = {
      phase: "repetition-adjudication",
      repetition: { kind: "long-cycle" },
      result: null,
    };
    const result = adjudicateRepetition(pending, ruling);
    assert.equal(result.phase, "replay-required");
    assert.equal(result.result.type, ruling);
    assert.throws(() => scoreArea(result), /cannot be area-scored/);
  }
});
