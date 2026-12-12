import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, createGame, playMove, getGroup, pointToIndex,
} from "../src/game.js";

const at = (x, y) => pointToIndex(x, y);

test("board setup is copied and invalid board configurations are rejected", () => {
  const setup = Array(361).fill(EMPTY);
  setup[at(0, 0)] = BLACK;
  const game = createGame({ board: setup });
  setup[at(0, 0)] = WHITE;
  assert.equal(game.board[at(0, 0)], BLACK);

  assert.throws(() => createGame({ board: Array(360).fill(EMPTY) }), /361 points/);
  const invalidStone = Array(361).fill(EMPTY);
  invalidStone[at(3, 3)] = 3;
  assert.throws(() => createGame({ board: invalidStone }), /361 points/);
  assert.throws(() => createGame({ toPlay: EMPTY }), /Color/);
  assert.throws(() => createGame({ komi: Number.NaN }), /finite number/);
  assert.throws(() => createGame({ repetitionMode: "unknown" }), /Unknown repetition mode/);
});

test("point indexing handles all four board corners and rejects fractional coordinates", () => {
  assert.equal(at(0, 0), 0);
  assert.equal(at(18, 0), 18);
  assert.equal(at(0, 18), 342);
  assert.equal(at(18, 18), 360);
  assert.throws(() => pointToIndex(1.5, 2), RangeError);
  assert.throws(() => pointToIndex(2, -1), RangeError);
});

test("one move can capture two distinct adjacent groups simultaneously", () => {
  const board = Array(361).fill(EMPTY);
  board[at(0, 0)] = BLACK;
  board[at(0, 2)] = BLACK;
  board[at(2, 0)] = BLACK;
  board[at(2, 2)] = BLACK;
  board[at(3, 1)] = BLACK; // remove the right group’s outside liberty
  board[at(0, 1)] = WHITE;
  board[at(2, 1)] = WHITE;

  const before = createGame({ board, toPlay: BLACK });
  const next = playMove(before, 1, 1);

  assert.equal(next.board[at(0, 1)], EMPTY);
  assert.equal(next.board[at(2, 1)], EMPTY);
  assert.equal(next.board[at(1, 1)], BLACK);
  assert.equal(next.captures[BLACK], 2);
  assert.deepEqual(
    [getGroup(next.board, at(1, 1)).stones.length, getGroup(next.board, at(1, 1)).liberties.size],
    [1, 4],
  );
});

test("a move returns a new state without mutating the prior board or history", () => {
  const before = createGame();
  const boardBefore = before.board.slice();
  const historyBefore = new Set(before.history);
  const positionsBefore = before.positionHistory.slice();

  const after = playMove(before, 3, 3);

  assert.notEqual(after, before);
  assert.notEqual(after.board, before.board);
  assert.notEqual(after.history, before.history);
  assert.deepEqual(before.board, boardBefore);
  assert.deepEqual(before.history, historyBefore);
  assert.deepEqual(before.positionHistory, positionsBefore);
  assert.equal(after.board[at(3, 3)], BLACK);
});
