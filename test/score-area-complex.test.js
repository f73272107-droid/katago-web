import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, createGame, passTurn, scoreArea, pointToIndex,
  proposeDeadStones,
} from "../src/game.js";

const idx = (x, y) => pointToIndex(x, y);

function finishWithNoDeadStones(board, komi = 7.5) {
  let game = createGame({ board, komi });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, []);
  game = proposeDeadStones(game, WHITE, []);
  return game;
}

test("known-answer scoring separates Black territory, White territory, and a multi-point dame region", () => {
  // A mostly Black board with a three-column White area. The three empty
  // intersections at x=15, y=8..10 form one connected dame region touching
  // both colors. The two isolated empty points are single-color territory.
  const board = Array(361).fill(BLACK);
  for (let y = 0; y < 19; y += 1) {
    for (let x = 16; x < 19; x += 1) board[idx(x, y)] = WHITE;
  }
  board[idx(1, 1)] = EMPTY; // surrounded only by Black
  board[idx(17, 1)] = EMPTY; // surrounded only by White
  for (let y = 8; y <= 10; y += 1) board[idx(15, y)] = EMPTY;

  const score = scoreArea(finishWithNoDeadStones(board));

  // 300 Black stones + 1 Black point + 1.5 shared dame points.
  // 56 White stones + 1 White point + 1.5 shared dame points.
  assert.equal(score.black, 302.5);
  assert.equal(score.white, 58.5);
  assert.equal(score.komi, 7.5);
  assert.equal(score.blackMinusWhite, 236.5);
  assert.equal(score.winner, BLACK);
  assert.equal(score.black + score.white, 361);
});

test("a connected dame region is shared equally regardless of its size", () => {
  const board = Array(361).fill(EMPTY);
  for (let y = 0; y < 19; y += 1) {
    for (let x = 0; x < 9; x += 1) board[idx(x, y)] = BLACK;
    for (let x = 10; x < 19; x += 1) board[idx(x, y)] = WHITE;
  }

  const score = scoreArea(finishWithNoDeadStones(board, 0));

  // The full middle column is a 19-point connected dame region.
  assert.equal(score.black, 180.5);
  assert.equal(score.white, 180.5);
  assert.equal(score.black + score.white, 361);
  assert.equal(score.blackMinusWhite, 0);
  assert.equal(score.winner, null);
});

test("an entirely empty board has no single-color territory", () => {
  const score = scoreArea(finishWithNoDeadStones(Array(361).fill(EMPTY), 0));

  assert.equal(score.black, 0);
  assert.equal(score.white, 0);
  assert.equal(score.blackMinusWhite, 0);
  assert.equal(score.winner, null);
});
