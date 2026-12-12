import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, createGame, isLegalMove, playMove, passTurn,
  proposeDeadStones, resumePlayAfterDispute, scoreArea, pointToIndex,
} from "../src/game.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const at = (x, y) => pointToIndex(x, y);
const situation = (board, nextPlayer) => board.join("") + ":" + nextPlayer;
const fixturePath = resolve(dirname(fileURLToPath(import.meta.url)),
  "fixtures/kato-masao-cho-chikun-triple-ko-1975.sgf");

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

test("three-ko whole-board repetition is rejected when the prior situation is present", () => {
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
  game.history.add(situation(historicalBoard, WHITE));
  game = playMove(game, 4, 4);
  assert.equal(game.history.has(situation(historicalBoard, WHITE)), true);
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
  assert.equal(score.black, 1);
  assert.equal(score.white, 1);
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

test("Chinese area scoring leaves shared neutral points unassigned", () => {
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
  assert.equal(score.black, 171);
  assert.equal(score.white, 171);
  assert.equal(score.blackMinusWhite, -7.5);
});
