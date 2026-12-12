import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, BOARD_SIZE, createGame, getGroup, isLegalMove,
  playMove, passTurn, isGameOver, scoreArea, pointToIndex,
} from "../src/game.js";

test("creates an empty 19x19 board with Chinese-rule komi", () => {
  const game = createGame();
  assert.equal(game.board.length, BOARD_SIZE * BOARD_SIZE);
  assert.ok(game.board.every((point) => point === 0));
  assert.equal(game.komi, 7.5);
  assert.equal(game.toPlay, BLACK);
});

test("rejects out-of-range, occupied, and out-of-turn moves", () => {
  const game = createGame();
  assert.equal(isLegalMove(game, -1, 0), false);
  assert.equal(isLegalMove(game, 19, 0), false);
  assert.equal(isLegalMove(game, 3, 3, WHITE), false);
  const after = playMove(game, 3, 3);
  assert.equal(isLegalMove(after, 3, 3), false);
});

test("joins adjacent same-color stones into one group", () => {
  let game = createGame();
  game = playMove(game, 3, 3);
  game = playMove(game, 10, 10);
  game = playMove(game, 3, 4);
  const group = getGroup(game.board, pointToIndex(3, 3));
  assert.equal(group.color, BLACK);
  assert.equal(group.stones.length, 2);
  assert.ok(group.liberties.size > 0);
});

test("captures a surrounded stone and records the capture", () => {
  let game = createGame();
  game = playMove(game, 1, 0); // B
  game = playMove(game, 0, 0); // W
  game = playMove(game, 10, 10); // B
  game = playMove(game, 0, 1); // W
  game = playMove(game, 1, 1); // B captures W at (0,0)
  assert.equal(game.board[pointToIndex(0, 0)], 0);
  assert.equal(game.captures[BLACK], 1);
});

test("rejects suicide", () => {
  let game = createGame();
  game = playMove(game, 1, 0); // B
  game = playMove(game, 10, 10); // W
  game = playMove(game, 0, 1); // B
  game = playMove(game, 10, 11); // W
  assert.equal(isLegalMove(game, 0, 0), false);
});

test("two consecutive passes end the game", () => {
  let game = createGame();
  game = passTurn(game);
  assert.equal(isGameOver(game), false);
  game = passTurn(game);
  assert.equal(isGameOver(game), true);
  assert.throws(() => passTurn(game), /ended/);
});

test("area scoring counts stones, surrounded empty points, and komi", () => {
  const game = createGame();
  const result = scoreArea(game);
  assert.equal(result.black, 0);
  assert.equal(result.white, 0);
  assert.equal(result.komi, 7.5);
  assert.equal(result.winner, WHITE);
});

test("pointToIndex validates coordinates", () => {
  assert.equal(pointToIndex(18, 18), 360);
  assert.throws(() => pointToIndex(19, 0), RangeError);
});
