import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, BOARD_SIZE, createGame, getGroup, isLegalMove,
  playMove, passTurn, isGameOver, scoreArea, pointToIndex,
  proposeDeadStones, resumePlayAfterDispute,
} from "../src/game.js";

const idx = (x, y) => pointToIndex(x, y);

test("creates an empty 19x19 board with 7.5 komi", () => {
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

test("calculates connected groups and distinct liberties", () => {
  let game = createGame();
  game = playMove(game, 3, 3);
  game = playMove(game, 10, 10);
  game = playMove(game, 3, 4);
  const group = getGroup(game.board, idx(3, 3));
  assert.equal(group.color, BLACK);
  assert.equal(group.stones.length, 2);
  assert.equal(group.liberties.size, 6);
});

test("captures a stone on the board edge", () => {
  const board = Array(361).fill(0);
  board[idx(0, 0)] = WHITE;
  board[idx(1, 0)] = BLACK;
  const game = createGame({ board, toPlay: BLACK });
  const next = playMove(game, 0, 1); // captures the corner stone
  assert.equal(next.board[idx(0, 0)], 0);
  assert.equal(next.captures[BLACK], 1);
});

test("captures an entire connected group, not just one stone", () => {
  const board = Array(361).fill(0);
  board[idx(1, 1)] = WHITE;
  board[idx(1, 2)] = WHITE;
  board[idx(0, 2)] = BLACK;
  board[idx(1, 0)] = BLACK;
  board[idx(1, 3)] = BLACK;
  board[idx(2, 1)] = BLACK;
  board[idx(2, 2)] = BLACK;
  const game = createGame({ board, toPlay: BLACK });
  const next = playMove(game, 0, 1);
  assert.equal(next.board[idx(1, 1)], EMPTY);
  assert.equal(next.board[idx(1, 2)], EMPTY);
  assert.equal(next.captures[BLACK], 2);
});

test("rejects suicide", () => {
  const board = Array(361).fill(0);
  board[idx(1, 0)] = WHITE;
  board[idx(0, 1)] = WHITE;
  board[idx(2, 1)] = WHITE;
  board[idx(1, 2)] = WHITE;
  const game = createGame({ board, toPlay: BLACK });
  assert.equal(isLegalMove(game, 1, 1), false);
});

test("allows a move that captures even if the played stone had no liberties before capture", () => {
  const board = Array(361).fill(0);
  board[idx(0, 1)] = WHITE;
  board[idx(1, 0)] = WHITE;
  board[idx(2, 1)] = WHITE;
  board[idx(0, 0)] = BLACK;
  board[idx(0, 2)] = BLACK;
  board[idx(2, 0)] = BLACK;
  board[idx(2, 2)] = BLACK;
  board[idx(3, 1)] = BLACK;
  const game = createGame({ board, toPlay: BLACK });
  assert.equal(isLegalMove(game, 1, 1), true);
  const next = playMove(game, 1, 1);
  assert.equal(next.board[idx(1, 1)], BLACK);
  assert.equal(next.captures[BLACK], 3);
});

test("prevents immediate ko recapture by situational superko", () => {
  const board = Array(361).fill(0);
  board[idx(1, 1)] = WHITE;
  board[idx(0, 1)] = BLACK;
  board[idx(1, 0)] = BLACK;
  board[idx(2, 1)] = BLACK;
  board[idx(0, 2)] = WHITE;
  board[idx(2, 2)] = WHITE;
  board[idx(1, 3)] = WHITE;
  const game = createGame({ board, toPlay: BLACK });
  const capture = playMove(game, 1, 2);
  assert.equal(capture.board[idx(1, 1)], EMPTY);
  assert.equal(isLegalMove(capture, 1, 1), false);
});

test("rejects a previously seen board-and-player situation (superko)", () => {
  const game = createGame();
  const repeatedBoard = game.board.slice();
  repeatedBoard[idx(3, 3)] = BLACK;
  game.history.add(repeatedBoard.join("") + ":" + WHITE);
  assert.equal(isLegalMove(game, 3, 3), false);
});

test("two passes enter scoring and prohibit further board moves", () => {
  let game = createGame();
  game = passTurn(game);
  assert.equal(game.phase, "playing");
  game = passTurn(game);
  assert.equal(game.phase, "scoring");
  assert.equal(isGameOver(game), true);
  assert.equal(isLegalMove(game, 3, 3), false);
  assert.throws(() => passTurn(game), /playing phase/);
});

test("passing is not rejected by the superko repetition table", () => {
  let game = createGame();
  game = passTurn(game);
  game = passTurn(game);
  assert.equal(game.phase, "scoring");
});

test("dead-stone agreement finalizes the game and removes agreed groups for scoring", () => {
  const board = Array(361).fill(0);
  board[idx(0, 0)] = BLACK;
  board[idx(18, 18)] = WHITE;
  board[idx(5, 5)] = WHITE; // proposed dead stone
  let game = createGame({ board });
  game = passTurn(game);
  game = passTurn(game);
  assert.throws(() => scoreArea(game), /agree on dead stones/);
  game = proposeDeadStones(game, BLACK, [idx(5, 5)]);
  assert.equal(game.phase, "scoring");
  game = proposeDeadStones(game, WHITE, [idx(5, 5)]);
  assert.equal(game.phase, "finished");
  assert.ok(isGameOver(game));
  assert.equal(game.agreedDeadStones.size, 1);
  const score = scoreArea(game);
  assert.equal(score.komi, 7.5);
  assert.equal(score.black, 180.5);
  assert.equal(score.white, 180.5);
});

test("a disagreement on dead stones can resume play", () => {
  const board = Array(361).fill(0);
  board[idx(5, 5)] = BLACK;
  board[idx(10, 10)] = WHITE;
  let game = createGame({ board });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, [idx(5, 5)]);
  game = proposeDeadStones(game, WHITE, []);
  assert.equal(game.phase, "scoring");
  game = resumePlayAfterDispute(game);
  assert.equal(game.phase, "playing");
  assert.equal(game.consecutivePasses, 0);
  assert.equal(game.toPlay, WHITE); // second passer moves first
});

test("area scoring counts surrounded territory, stones, neutral points, and komi", () => {
  const board = Array(361).fill(0);
  board[idx(0, 0)] = BLACK;
  board[idx(18, 18)] = WHITE;
  // Black controls (1,0), (0,1), and (1,1) only if surrounded region logic
  // reaches a single-color boundary; this minimal board intentionally leaves
  // almost all other points neutral.
  let game = createGame({ board });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, []);
  game = proposeDeadStones(game, WHITE, []);
  const score = scoreArea(game);
  assert.equal(score.black, 180.5);
  assert.equal(score.white, 180.5);
  assert.equal(score.blackMinusWhite, -7.5);
  assert.equal(score.winner, WHITE);
});


test("superko history persists across intervening moves", () => {
  const game = createGame();
  const earlier = game.board.slice();
  earlier[idx(4, 4)] = BLACK;
  earlier[idx(5, 5)] = WHITE;
  const laterSituation = earlier.join("") + ":" + BLACK;
  game.history.add(laterSituation);
  const afterBlack = playMove(game, 4, 4);
  assert.equal(afterBlack.history.has(laterSituation), true);
  assert.equal(isLegalMove(afterBlack, 5, 5), false);
});

test("dead-stone proposals normalize any point in the same connected group", () => {
  const board = Array(361).fill(0);
  board[idx(5, 5)] = BLACK;
  board[idx(5, 6)] = BLACK;
  let game = createGame({ board });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, [idx(5, 5)]);
  game = proposeDeadStones(game, WHITE, [idx(5, 6)]);
  assert.equal(game.phase, "finished");
  assert.equal(game.agreedDeadStones.size, 2);
});

test("dead-stone proposals reject empty intersections and invalid indices", () => {
  let game = createGame();
  game = passTurn(game);
  game = passTurn(game);
  assert.throws(() => proposeDeadStones(game, BLACK, [idx(2, 2)]), /empty point/);
  assert.throws(() => proposeDeadStones(game, BLACK, [361]), RangeError);
});

test("players can revise a disputed dead-stone proposal and then agree", () => {
  const board = Array(361).fill(0);
  board[idx(5, 5)] = BLACK;
  board[idx(10, 10)] = WHITE;
  let game = createGame({ board });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, [idx(5, 5)]);
  game = proposeDeadStones(game, WHITE, []);
  assert.equal(game.phase, "scoring");
  game = proposeDeadStones(game, WHITE, [idx(5, 5)]);
  assert.equal(game.phase, "finished");
  assert.equal(game.agreedDeadStones.size, 1);
});

test("Chinese area scoring awards a fully surrounded single-point region", () => {
  const board = Array(361).fill(BLACK);
  board[idx(9, 9)] = EMPTY;
  let game = createGame({ board, komi: 7.5 });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, []);
  game = proposeDeadStones(game, WHITE, []);
  const score = scoreArea(game);
  assert.equal(score.black, 361);
  assert.equal(score.white, 0);
  assert.equal(score.blackMinusWhite, 353.5);
  assert.equal(score.winner, BLACK);
});

test("Chinese area scoring shares dame points equally between both sides", () => {
  const board = Array(361).fill(EMPTY);
  for (let y = 0; y < 19; y += 1) {
    for (let x = 0; x < 9; x += 1) board[idx(x, y)] = BLACK;
    for (let x = 10; x < 19; x += 1) board[idx(x, y)] = WHITE;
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

test("superko history remains enforced after a pass", () => {
  const game = createGame();
  const repeatedBoard = game.board.slice();
  repeatedBoard[idx(3, 3)] = WHITE;
  game.history.add(repeatedBoard.join("") + ":" + BLACK);
  const afterPass = passTurn(game);
  assert.equal(afterPass.toPlay, WHITE);
  assert.equal(isLegalMove(afterPass, 3, 3), false);
});


test("pointToIndex validates coordinates", () => {
  assert.equal(pointToIndex(18, 18), 360);
  assert.throws(() => pointToIndex(19, 0), RangeError);
});

test("Chinese area scoring reports an exact draw instead of assigning White the win", () => {
  const board = Array(361).fill(EMPTY);
  // Symmetric territory: one black stone and one white stone, with the
  // remaining connected neutral region split evenly.
  board[idx(0, 0)] = BLACK;
  board[idx(18, 18)] = WHITE;
  let game = createGame({ board, komi: 0 });
  game = passTurn(game);
  game = passTurn(game);
  game = proposeDeadStones(game, BLACK, []);
  game = proposeDeadStones(game, WHITE, []);
  const score = scoreArea(game);
  assert.equal(score.black, 180.5);
  assert.equal(score.white, 180.5);
  assert.equal(score.blackMinusWhite, 0);
  assert.equal(score.winner, null);
});
