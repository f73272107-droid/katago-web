import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, BOARD_SIZE, createGame, getGroup, isLegalMove,
  playMove, passTurn, pointToIndex,
} from "../src/game.js";

const index = (x, y) => pointToIndex(x, y);

// Fixed-seed PRNG: failures are reproducible from the seed printed in the
// assertion context, unlike Math.random()-based fuzz tests.
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function assertBoardInvariants(game, context) {
  assert.equal(game.board.length, BOARD_SIZE * BOARD_SIZE, context);
  assert.ok(game.board.every((stone) =>
    stone === EMPTY || stone === BLACK || stone === WHITE), context);

  const visited = new Set();
  for (let point = 0; point < game.board.length; point += 1) {
    if (game.board[point] === EMPTY || visited.has(point)) continue;
    const group = getGroup(game.board, point);
    for (const stone of group.stones) visited.add(stone);
    assert.ok(group.liberties.size > 0,
      `${context}: group at ${point} has no liberties`);
  }
}

test("deterministic random legal games preserve board and group invariants", () => {
  const seeds = [1, 7, 19, 2026, 0xC0FFEE, 0xDEADBEEF, 314159, 271828];
  for (const seed of seeds) {
    const rng = makeRng(seed);
    let game = createGame();
    for (let ply = 0; ply < 120 && game.consecutivePasses < 2; ply += 1) {
      const candidates = [];
      for (let point = 0; point < game.board.length; point += 1) {
        if (game.board[point] === EMPTY) candidates.push(point);
      }
      // Shuffle a bounded prefix to avoid scanning the full board repeatedly
      // while still sampling legal moves throughout the board.
      for (let i = candidates.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      let selected = null;
      for (const point of candidates) {
        const x = point % BOARD_SIZE;
        const y = Math.floor(point / BOARD_SIZE);
        if (isLegalMove(game, x, y)) {
          selected = [x, y];
          break;
        }
      }
      if (selected) game = playMove(game, selected[0], selected[1]);
      else game = passTurn(game);

      assertBoardInvariants(game, `seed=${seed}, ply=${ply}`);
    }
  }
});

test("randomized legal-move probes never mutate the source position", () => {
  const rng = makeRng(8675309);
  let game = createGame();
  for (let ply = 0; ply < 80; ply += 1) {
    const beforeBoard = game.board.slice();
    const beforeHistory = new Set(game.history);
    const x = Math.floor(rng() * BOARD_SIZE);
    const y = Math.floor(rng() * BOARD_SIZE);
    const legal = isLegalMove(game, x, y);
    assert.deepEqual(game.board, beforeBoard);
    assert.deepEqual(game.history, beforeHistory);
    if (legal) game = playMove(game, x, y);
    else if (rng() < 0.08) game = passTurn(game);
    assertBoardInvariants(game, `probe ply=${ply}`);
  }
});

test("all four corners and all four board edges map to valid unique indices", () => {
  const edgePoints = [
    [0, 0], [18, 0], [0, 18], [18, 18],
    [0, 9], [18, 9], [9, 0], [9, 18],
  ];
  const indices = edgePoints.map(([x, y]) => pointToIndex(x, y));
  assert.equal(new Set(indices).size, edgePoints.length);
  assert.ok(indices.every((point) => point >= 0 && point < 361));
  for (const [x, y] of [[-1, 0], [0, -1], [19, 0], [0, 19]]) {
    assert.throws(() => pointToIndex(x, y), RangeError);
  }
});
