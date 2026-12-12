import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BLACK, WHITE, EMPTY, createGame, playMove } from "../src/game.js";
import {
  createMatch, playMatchMove, attemptMatchMove, issueMatchWarning, passMatchTurn, ruleOnMatchRepetition,
  submitDeadStoneProposal, resumeDisputedMatch, getMatchScore,
} from "../src/session.js";
import { parseSgfCollection, replaySgfMainLine } from "../src/sgf.js";

const requireHash = (board) => createHash("sha256").update(board).digest("hex");

const fixture = resolve(dirname(fileURLToPath(import.meta.url)),
  "fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
const snapshotManifest = resolve(dirname(fileURLToPath(import.meta.url)),
  "fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.snapshots.json");

test("official match entry defaults to Chinese-rules adjudication", () => {
  const match = createMatch();
  assert.equal(match.repetitionMode, "chinese-adjudication");
  assert.equal(match.komi, 7.5);
  assert.equal(match.phase, "playing");
  assert.deepEqual(match.repetitionOutcomes, ["no-result", "draw", "extra-game"]);

  const next = playMatchMove(match, 3, 3);
  assert.equal(next.moveNumber, 1);
  assert.equal(next.toPlay, WHITE);
  assert.equal(next.repetitionMode, "chinese-adjudication");
  assert.throws(() => playMatchMove(createGame(), 3, 3), /createMatch/);
});

test("official match entry supports passes and exposes explicit repetition ruling", () => {
  const passed = passMatchTurn(createMatch());
  assert.equal(passed.toPlay, WHITE);
  assert.equal(passed.consecutivePasses, 1);

  const board = Array(361).fill(EMPTY);
  board[3 * 19 + 3] = BLACK;
  const seed = createMatch({ board });
  const after = playMatchMove(seed, 4, 3);
  assert.equal(after.phase, "playing");

  // A referee decision is accepted only for an actual pending long cycle.
  assert.throws(() => ruleOnMatchRepetition(after, "draw"), /no pending repetition/);
});

test("1993 professional eternal-ko record emits a complete deterministic snapshot after every move", () => {
  const source = readFileSync(fixture, "utf8");
  const [tree] = parseSgfCollection(source);
  const options = {
    repetitionMode: "chinese-adjudication",
    continueAfterRepetition: true,
    captureSnapshots: true,
  };
  const first = replaySgfMainLine(tree, options);
  const second = replaySgfMainLine(tree, options);

  assert.equal(first.moves.length, 333);
  assert.equal(first.snapshots.length, 333);
  assert.equal(first.game.moveNumber, 333);
  assert.ok(first.repetitions.length > 0);
  assert.deepEqual(first.snapshots, second.snapshots);
  const golden = JSON.parse(readFileSync(snapshotManifest, "utf8"));
  assert.equal(golden.moveCount, 333);
  assert.equal(golden.algorithm, "sha256");
  assert.deepEqual(first.snapshots.map((s) => s.board.join("")).map((board) =>
    // Hash the exact 361-point board serialization, preserving every move.
    requireHash(board)), golden.hashes);

  for (let i = 0; i < first.snapshots.length; i += 1) {
    const snapshot = first.snapshots[i];
    assert.equal(snapshot.moveNumber, i + 1, `snapshot ${i + 1} move number`);
    assert.equal(snapshot.board.length, 361, `snapshot ${i + 1} board size`);
    assert.ok(snapshot.board.every((stone) => [EMPTY, BLACK, WHITE].includes(stone)),
      `snapshot ${i + 1} contains only valid stones`);
    assert.equal(snapshot.color, first.moves[i].color);
    assert.equal(snapshot.pass, first.moves[i].pass);
    assert.ok(Object.values(snapshot.captures).every((count) => Number.isInteger(count) && count >= 0));
  }
  assert.deepEqual(first.snapshots.at(-1).board, first.game.board);
  assert.equal(first.snapshots.at(-1).toPlay, first.game.toPlay);
});

test("official match API routes pass, scoring agreement, dispute and area scoring", () => {
  let game = createMatch();
  game = passMatchTurn(game);
  game = passMatchTurn(game);
  assert.equal(game.phase, "scoring");

  game = submitDeadStoneProposal(game, BLACK, []);
  assert.equal(game.phase, "scoring");
  game = submitDeadStoneProposal(game, WHITE, []);
  assert.equal(game.phase, "finished");
  const score = getMatchScore(game);
  assert.equal(score.black, 0);
  assert.equal(score.white, 0);
  assert.equal(score.komi, 7.5);
  assert.equal(score.winner, WHITE);

  let disputed = createMatch();
  disputed = passMatchTurn(disputed);
  disputed = passMatchTurn(disputed);
  disputed = submitDeadStoneProposal(disputed, BLACK, []);
  // A different empty/non-empty proposal cannot be made on an empty board;
  // disagreement/resumption is exercised by the engine's existing unit tests.
  assert.throws(() => resumeDisputedMatch(disputed), /must be specified/);
  disputed = resumeDisputedMatch(disputed, { toPlay: BLACK });
  assert.equal(disputed.phase, "playing");
  assert.equal(disputed.consecutivePasses, 0);
});

test("match API lets the side claiming a dead group take the first dispute move", () => {
  const board = Array(361).fill(EMPTY);
  board[5 * 19 + 5] = BLACK;
  board[10 * 19 + 10] = WHITE;
  let game = createMatch({ board });
  game = passMatchTurn(game);
  game = passMatchTurn(game);
  game = submitDeadStoneProposal(game, BLACK, [5 * 19 + 5]);
  game = submitDeadStoneProposal(game, WHITE, []);
  assert.equal(game.phase, "scoring");
  game = resumeDisputedMatch(game, { toPlay: BLACK });
  assert.equal(game.phase, "playing");
  assert.equal(game.toPlay, BLACK);
});

test("official match API enforces the tournament's configured repetition outcomes", () => {
  const match = createMatch({ repetitionOutcomes: ["no-result"] });
  assert.deepEqual(match.repetitionOutcomes, ["no-result"]);
  assert.throws(() => createMatch({ repetitionOutcomes: ["draw", "draw"] }), /non-empty unique list/);
  assert.throws(() => createMatch({ repetitionOutcomes: ["replay", "invalid"] }), /non-empty unique list/);
});

test("official match API rejects repetition outcomes excluded by tournament settings", () => {
  const board = Array(361).fill(EMPTY);
  const put = (x, y, color) => { board[y * 19 + x] = color; };
  put(1, 1, WHITE);
  put(0, 2, WHITE);
  put(2, 2, WHITE);
  put(1, 3, WHITE);
  put(0, 1, BLACK);
  put(2, 1, BLACK);
  put(1, 0, BLACK);

  const capturedBoard = playMove(createGame({ board }), 1, 2).board.join("");
  let match = createMatch({ board, repetitionOutcomes: ["no-result"] });
  match.positionHistory = [capturedBoard, "intervening-1", "intervening-2", board.join("")];
  match = playMatchMove(match, 1, 2);
  assert.equal(match.phase, "repetition-adjudication");
  assert.throws(() => ruleOnMatchRepetition(match, "draw"), /not enabled/);
  match = ruleOnMatchRepetition(match, "no-result");
  assert.equal(match.result.type, "no-result");
});


test("referee-aware match entrance penalizes an immediate ko recapture with warning and lost turn", () => {
  const board = Array(361).fill(EMPTY);
  const at = (x, y) => y * 19 + x;
  board[at(1, 1)] = WHITE;
  board[at(0, 2)] = WHITE;
  board[at(2, 2)] = WHITE;
  board[at(1, 3)] = WHITE;
  board[at(0, 1)] = BLACK;
  board[at(2, 1)] = BLACK;
  board[at(1, 0)] = BLACK;
  let match = createMatch({ board });
  const capture = attemptMatchMove(match, 1, 2);
  assert.equal(capture.accepted, true);
  match = capture.game;
  const boardAfterCapture = match.board.slice();
  const illegalRecapture = attemptMatchMove(match, 1, 1);
  assert.equal(illegalRecapture.accepted, false);
  assert.equal(illegalRecapture.event.type, "immediate-ko-recapture");
  assert.equal(illegalRecapture.event.warningIssued, true);
  assert.equal(illegalRecapture.event.turnForfeited, true);
  assert.deepEqual(illegalRecapture.game.board, boardAfterCapture);
  assert.equal(illegalRecapture.game.toPlay, BLACK);
  assert.equal(illegalRecapture.game.refereeWarnings[WHITE], 1);
  assert.equal(illegalRecapture.game.refereeEvents.length, 1);
});

test("referee-aware match entrance treats suicide as a forbidden intersection and forfeits the turn", () => {
  const board = Array(361).fill(EMPTY);
  const at = (x, y) => y * 19 + x;
  board[at(0, 1)] = BLACK;
  board[at(2, 1)] = BLACK;
  board[at(1, 0)] = BLACK;
  board[at(1, 2)] = BLACK;
  const match = createMatch({ board, toPlay: WHITE });
  const attempt = attemptMatchMove(match, 1, 1);
  assert.equal(attempt.accepted, false);
  assert.equal(attempt.event.type, "forbidden-intersection");
  assert.equal(attempt.event.warningIssued, false);
  assert.equal(attempt.event.turnForfeited, true);
  assert.equal(attempt.game.toPlay, BLACK);
  assert.equal(attempt.game.refereeWarnings[WHITE], 0);
  assert.deepEqual(attempt.game.board, board);
});

test("referee-aware match entrance does not penalize occupied or out-of-board clicks", () => {
  const board = Array(361).fill(EMPTY);
  board[0] = BLACK;
  const match = createMatch({ board, toPlay: WHITE });
  assert.throws(() => attemptMatchMove(match, 0, 0), /occupied/);
  assert.throws(() => attemptMatchMove(match, -1, 0), /out-of-bounds/);
  assert.equal(match.refereeEvents.length, 0);
  assert.equal(match.toPlay, WHITE);
});


test("one warning deducts one point from the offender's final area score", () => {
  let match = createMatch({ komi: 0 });
  match = issueMatchWarning(match, BLACK, "test-warning");
  match = passMatchTurn(match);
  match = passMatchTurn(match);
  match = submitDeadStoneProposal(match, BLACK, []);
  match = submitDeadStoneProposal(match, WHITE, []);
  const score = getMatchScore(match);
  assert.equal(score.blackBeforeWarningPenalty, 0);
  assert.equal(score.black, -1);
  assert.equal(score.white, 0);
  assert.equal(score.warningPenalties[BLACK], 1);
  assert.equal(score.winner, WHITE);
});

test("a second warning ends the game by forfeit and preserves both referee events", () => {
  let match = createMatch();
  match = issueMatchWarning(match, WHITE, "first-warning");
  match = issueMatchWarning(match, WHITE, "second-warning");
  assert.equal(match.phase, "finished");
  assert.deepEqual(match.result, {
    type: "forfeit", reason: "two-warnings", loser: WHITE, winner: BLACK,
  });
  assert.equal(match.refereeWarnings[WHITE], 2);
  assert.equal(match.refereeEvents.length, 2);
  assert.throws(() => getMatchScore(match), /cannot be area-scored/);
});


test("official match keeps a complete color-tagged GTP history including passes", () => {
  let match = createMatch();
  match = playMatchMove(match, 3, 3);
  match = passMatchTurn(match);
  match = playMatchMove(match, 4, 4);
  assert.deepEqual(match.gtpHistory, [
    { color: BLACK, point: 3 * 19 + 3, pass: false },
    { color: WHITE, pass: true },
    { color: BLACK, point: 4 * 19 + 4, pass: false },
  ]);
});
