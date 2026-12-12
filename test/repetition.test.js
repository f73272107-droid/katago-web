import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, createGame, isLegalMove, playMove, passTurn,
  proposeDeadStones, resumePlayAfterDispute, scoreArea, pointToIndex, adjudicateRepetition,
  classifyRepetitionCycle,
} from "../src/game.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parseSgfCollection, replaySgfMainLine } from "../src/sgf.js";

const at = (x, y) => pointToIndex(x, y);
const situation = (board, nextPlayer) => board.join("") + ":" + nextPlayer;
const fixturePath = resolve(dirname(fileURLToPath(import.meta.url)),
  "fixtures/kato-masao-cho-chikun-triple-ko-1975.sgf");
const eternalKoFixturePath = resolve(dirname(fileURLToPath(import.meta.url)),
  "fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");

test("professional triple-ko record replays without inventing a whole-board repetition", async () => {
  // The authentic 1975 game is a triple-ko record, but its recorded main line
  // does not repeat an identical whole-board + next-player situation.
  // Local ko recurrences must not be confused with global superko.
  const { parseSgfCollection, replaySgfMainLine } = await import("../src/sgf.js");
  const source = readFileSync(fixturePath, "utf8");
  const [tree] = parseSgfCollection(source);
  const { game, moves } = replaySgfMainLine(tree);
  assert.equal(moves.length, 156);
  assert.equal(game.history.size, 157);
  assert.equal(game.history.size, new Set(game.history).size);
  assert.equal(tree.sequence[0].GC[0], "Triple ko");
  assert.equal(tree.sequence[0].RE[0], "Void");
});

test("a repeated whole-board situation from a multi-ko cycle is rejected", () => {
  const board = Array(361).fill(EMPTY);
  board[at(3, 3)] = BLACK;
  board[at(15, 15)] = WHITE;
  const game = createGame({ board, toPlay: BLACK });
  const repeated = game.board.slice();
  // Model the exact global situation reached after a multi-ko cycle.
  game.history.add(situation(repeated, BLACK));
  assert.equal(isLegalMove(game, 0, 0), true);
  // A legal move cannot be accepted if its resulting board and next player
  // match a previously recorded point in the game.
  const candidate = repeated.slice();
  candidate[at(0, 0)] = BLACK;
  game.history.add(situation(candidate, WHITE));
  assert.equal(isLegalMove(game, 0, 0), false);
});

test("long-cycle repetition is detected across intervening moves, not just immediate ko", () => {
  let game = createGame();
  const historicalBoard = game.board.slice();
  historicalBoard[at(4, 4)] = BLACK;
  historicalBoard[at(12, 12)] = WHITE;
  // A long cycle may return to an old position many moves later. The history
  // set must retain earlier situations rather than checking only the last move.
  game.history.add(situation(historicalBoard, BLACK));
  game = playMove(game, 4, 4);
  assert.equal(game.history.has(situation(historicalBoard, BLACK)), true);
  assert.equal(isLegalMove(game, 12, 12), false);
});

test("a pass is allowed but does not erase the repetition history", () => {
  let game = createGame();
  const prior = game.board.slice();
  prior[at(7, 7)] = WHITE;
  game.history.add(situation(prior, BLACK));
  game = passTurn(game);
  assert.equal(game.toPlay, WHITE);
  assert.equal(isLegalMove(game, 7, 7), false);
});

test("Chinese-rules terminal flow requires agreement on dead stones before area scoring", () => {
  const board = Array(361).fill(EMPTY);
  board[at(0, 0)] = BLACK;
  board[at(18, 18)] = WHITE;
  board[at(5, 5)] = WHITE;
  let game = createGame({ board, komi: 7.5 });
  game = passTurn(game);
  game = passTurn(game);
  assert.equal(game.phase, "scoring");
  assert.throws(() => scoreArea(game), /agree on dead stones/);

  game = proposeDeadStones(game, BLACK, [at(5, 5)]);
  game = proposeDeadStones(game, WHITE, [at(5, 5)]);
  assert.equal(game.phase, "finished");
  const score = scoreArea(game);
  assert.equal(score.black, 180.5);
  assert.equal(score.white, 180.5);
  assert.equal(score.komi, 7.5);
  assert.equal(score.blackMinusWhite, -7.5);
  assert.equal(score.winner, WHITE);
});

test("a disputed life-and-death position resumes play instead of being auto-scored", () => {
  const board = Array(361).fill(EMPTY);
  board[at(5, 5)] = BLACK;
  board[at(10, 10)] = WHITE;
  let game = createGame({ board });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, [at(5, 5)]);
  game = proposeDeadStones(game, WHITE, []);
  assert.equal(game.phase, "scoring");
  assert.throws(() => scoreArea(game), /agree on dead stones/);
  game = resumePlayAfterDispute(game);
  assert.equal(game.phase, "playing");
  assert.equal(game.consecutivePasses, 0);
  assert.equal(game.toPlay, WHITE);
});

test("Chinese area scoring shares neutral points equally", () => {
  const board = Array(361).fill(EMPTY);
  for (let y = 0; y < 19; y += 1) {
    for (let x = 0; x < 9; x += 1) board[at(x, y)] = BLACK;
    for (let x = 10; x < 19; x += 1) board[at(x, y)] = WHITE;
  }
  let game = createGame({ board, komi: 7.5 });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, []);
  game = proposeDeadStones(game, WHITE, []);
  const score = scoreArea(game);
  assert.equal(score.black, 180.5);
  assert.equal(score.white, 180.5);
  assert.equal(score.blackMinusWhite, -7.5);
});


function makeKoFixture() {
  const board = Array(361).fill(EMPTY);
  const put = (x, y, color) => { board[at(x, y)] = color; };
  put(1, 1, WHITE);
  put(0, 2, WHITE);
  put(2, 2, WHITE);
  put(1, 3, WHITE);
  put(0, 1, BLACK);
  put(2, 1, BLACK);
  put(1, 0, BLACK);
  return board;
}

test("Chinese repetition policy distinguishes simple ko from a long cycle", async () => {
  const { adjudicateRepetition } = await import("../src/game.js");
  const board = makeKoFixture();
  const seed = createGame({ board, repetitionMode: "chinese-adjudication" });
  const captured = playMove(createGame({ board }), 1, 2).board;
  const key = captured.join("");

  // Two-ply return is ordinary ko and remains illegal.
  const simpleKo = createGame({ board, repetitionMode: "chinese-adjudication" });
  simpleKo.positionHistory = [key, board.join("")];
  assert.equal(isLegalMove(simpleKo, 1, 2), false);

  // A four-ply cycle is a long repetition; it is played to the repetition
  // point, then stopped for a referee ruling rather than silently scored.
  const chosei = createGame({ board, repetitionMode: "chinese-adjudication" });
  chosei.positionHistory = [key, "intervening-A", "intervening-B", board.join("")];
  const repeated = playMove(chosei, 1, 2);
  assert.equal(repeated.phase, "repetition-adjudication");
  assert.equal(repeated.repetition.kind, "long-cycle");
  assert.equal(repeated.repetition.cycleLength, 4);
  assert.throws(() => playMove(repeated, 1, 1), /Illegal move/);

  const drawn = adjudicateRepetition(repeated, "draw");
  assert.equal(drawn.phase, "finished");
  assert.deepEqual(drawn.result, { type: "draw", reason: "long-cycle" });
  assert.throws(() => scoreArea(drawn), /cannot be area-scored/);

  const replay = adjudicateRepetition(repeated, "replay");
  assert.equal(replay.phase, "replay-required");
  assert.deepEqual(replay.result, { type: "replay", reason: "long-cycle" });
  assert.throws(() => adjudicateRepetition(replay, "draw"), /no pending repetition/);
});

test("Chinese repetition policy flags a six-ply repeat for adjudication without guessing its shape", () => {
  const board = makeKoFixture();
  const captured = playMove(createGame({ board }), 1, 2).board;
  const game = createGame({ board, repetitionMode: "chinese-adjudication" });
  game.positionHistory = [captured.join(""), "p1", "p2", "p3", "p4", board.join("")];
  const repeated = playMove(game, 1, 2);
  assert.equal(repeated.phase, "repetition-adjudication");
  assert.equal(repeated.repetition.kind, "long-cycle");
  assert.equal(repeated.repetition.cycleLength, 6);
});


test("authentic 1993 Rin Kaiho–Komatsu Hideki eternal-ko SGF replays all 333 moves and records long cycles", () => {
  const source = readFileSync(eternalKoFixturePath, "utf8");
  const [tree] = parseSgfCollection(source);
  assert.equal(tree.sequence[0].PB[0], "林海峰Rin Kaiho");
  assert.equal(tree.sequence[0].PW[0], "小松英树Komatsu Hideki");
  assert.equal(tree.sequence[0].DT[0], "1993-09-02");
  assert.equal(tree.sequence[0].RE[0], "和棋");

  const replay = replaySgfMainLine(tree, {
    repetitionMode: "chinese-adjudication",
    continueAfterRepetition: true,
  });
  assert.equal(replay.moves.length, 333);
  assert.ok(replay.repetitions.length > 0, "the professional record must contain a repeated board");
  assert.ok(replay.repetitions.some((cycle) => cycle.cycleLength > 2),
    "the eternal-ko record must expose a long cycle, not only an immediate ko");
  assert.equal(replay.game.moveNumber, 333);
});

test("a pass followed by an intervening move permits a simple-ko recapture", () => {
  const board = Array(361).fill(EMPTY);
  board[at(1, 1)] = WHITE;
  board[at(0, 2)] = WHITE;
  board[at(2, 2)] = WHITE;
  board[at(1, 3)] = WHITE;
  board[at(0, 1)] = BLACK;
  board[at(2, 1)] = BLACK;
  board[at(1, 0)] = BLACK;

  let game = createGame({ board, repetitionMode: "chinese-adjudication" });
  game = playMove(game, 1, 2); // Black captures; White to play.
  assert.equal(isLegalMove(game, 1, 1), false); // immediate recapture is forbidden.

  game = passTurn(game); // White passes.
  game = playMove(game, 10, 10); // Black uses an intervening move.
  assert.equal(game.toPlay, WHITE);
  assert.equal(isLegalMove(game, 1, 1), true);
  game = playMove(game, 1, 1);
  assert.equal(game.phase, "playing");
  assert.equal(game.board[at(1, 1)], WHITE);
  assert.equal(game.board[at(1, 2)], EMPTY);
  assert.equal(game.captures[WHITE], 1);
});

test("long-cycle adjudication supports Chinese tournament no-result and extra-game outcomes", () => {
  const board = makeKoFixture();
  const captured = playMove(createGame({ board }), 1, 2).board;
  const seed = createGame({ board, repetitionMode: "chinese-adjudication" });
  seed.positionHistory = [captured.join(""), "p1", "p2", board.join("")];
  const repeated = playMove(seed, 1, 2);

  const noResult = adjudicateRepetition(repeated, "no-result");
  assert.equal(noResult.phase, "finished");
  assert.deepEqual(noResult.result, { type: "no-result", reason: "long-cycle" });
  assert.throws(() => scoreArea(noResult), /cannot be area-scored/);

  const extraGame = adjudicateRepetition(repeated, "extra-game");
  assert.equal(extraGame.phase, "replay-required");
  assert.deepEqual(extraGame.result, { type: "extra-game", reason: "long-cycle" });
  assert.throws(() => scoreArea(extraGame), /cannot be area-scored/);
});

function koMove(color, point, capturedPoints = []) {
  return { color, point, capturedPoints };
}

function koCycle(pairCount) {
  const moves = [];
  for (let i = 0; i < pairCount; i += 1) {
    const firstPoint = 40 + i * 2;
    const koPoint = firstPoint + 1;
    moves.push(koMove(BLACK, firstPoint, [koPoint]));
    moves.push(koMove(WHITE, koPoint, [firstPoint]));
  }
  return moves;
}

test("independent reciprocal ko pairs are not enough to classify triple or quadruple ko", () => {
  const triple = classifyRepetitionCycle(koCycle(3), 6);
  assert.equal(triple.kind, "unclassified-long-cycle");
  assert.equal(triple.confidence, "unclassified");
  assert.equal(triple.koPoints.length, 3);
  assert.equal(triple.koPairs, 3);

  const quadruple = classifyRepetitionCycle(koCycle(4), 8);
  assert.equal(quadruple.kind, "unclassified-long-cycle");
  assert.equal(quadruple.confidence, "unclassified");
  assert.equal(quadruple.koPoints.length, 4);
  assert.equal(quadruple.koPairs, 4);
});

test("cycle classifier identifies eternal-life and two-stone-ko candidates", () => {
  const eternalLife = classifyRepetitionCycle([
    koMove(BLACK, 40, [41]),
    koMove(WHITE, 42, [43]),
    koMove(BLACK, 43, [42]),
    koMove(WHITE, 41, [40]),
  ], 4);
  assert.equal(eternalLife.kind, "eternal-life-candidate");
  assert.equal(eternalLife.confidence, "candidate");

  // Two unrelated sequential ko exchanges are not enough to call a shape
  // eternal life; keep that ambiguous cycle unclassified.
  assert.equal(classifyRepetitionCycle(koCycle(2), 4).kind, "unclassified-long-cycle");

  const twoStone = [
    koMove(BLACK, 100, [101, 102]),
    koMove(WHITE, 150, []),
    koMove(BLACK, 160, []),
    koMove(WHITE, 101, [100, 151]),
  ];
  assert.equal(classifyRepetitionCycle(twoStone, 4).kind, "two-stone-ko-candidate");
});

test("cycle classifier leaves ambiguous repetitions unclassified and validates history shape", () => {
  const ambiguous = [
    koMove(BLACK, 10, []),
    koMove(WHITE, 11, []),
    koMove(BLACK, 12, []),
    koMove(WHITE, 13, []),
  ];
  assert.deepEqual(classifyRepetitionCycle(ambiguous, 4), {
    kind: "unclassified-long-cycle",
    confidence: "unclassified",
    koPoints: [],
    koPairs: 0,
  });
  assert.equal(classifyRepetitionCycle(ambiguous, 6).kind, "unclassified-long-cycle");
});

test("played move history preserves exact capture intersections for referee review", () => {
  const board = makeKoFixture();
  const game = createGame({ board, repetitionMode: "chinese-adjudication" });
  const after = playMove(game, 1, 2);
  assert.equal(after.moveHistory.length, 1);
  assert.equal(after.moveHistory[0].color, BLACK);
  assert.equal(after.moveHistory[0].point, at(1, 2));
  assert.deepEqual(after.moveHistory[0].capturedPoints, [at(1, 1)]);
});
