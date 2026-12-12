import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, createGame, getGroup, isLegalMove, playMove,
  passTurn, pointToIndex,
} from "../src/game.js";
import { parseSgfCollection, replaySgfMainLine } from "../src/sgf.js";

const at = (x, y) => pointToIndex(x, y);
const other = (color) => color === BLACK ? WHITE : BLACK;

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function assertBoardInvariants(game) {
  assert.equal(game.board.length, 361);
  assert.ok(game.board.every((v) => v === EMPTY || v === BLACK || v === WHITE));
  assert.ok(game.toPlay === BLACK || game.toPlay === WHITE);
  assert.equal(game.positionHistory.length, game.moveNumber + 1 -
    game.consecutivePasses);
  assert.equal(game.moveHistory.length, game.positionHistory.length - 1);
  const visited = new Set();
  for (let point = 0; point < 361; point += 1) {
    if (game.board[point] === EMPTY || visited.has(point)) continue;
    const group = getGroup(game.board, point);
    for (const stone of group.stones) visited.add(stone);
    assert.ok(group.liberties.size > 0, `zero-liberty group at point ${point}`);
  }
  assert.ok(game.captures[BLACK] >= 0 && game.captures[WHITE] >= 0);
}

test("deterministic randomized legal games preserve board, group, capture, and history invariants", () => {
  const seeds = [1, 7, 19, 42, 2026, 65537, 0xabcdef01, 0xffffffff];
  for (const seed of seeds) {
    const random = seededRandom(seed);
    let game = createGame();
    assertBoardInvariants(game);

    for (let ply = 0; ply < 180 && game.phase === "playing"; ply += 1) {
      const candidates = Array.from({ length: 361 }, (_, point) => point)
        .filter((point) => isLegalMove(game, point % 19, Math.floor(point / 19)));
      if (candidates.length === 0 || random() < 0.025) {
        game = passTurn(game);
      } else {
        const point = candidates[Math.floor(random() * candidates.length)];
        game = playMove(game, point % 19, Math.floor(point / 19));
      }
      assertBoardInvariants(game);
    }
  }
});

test("randomized move selection never changes the player or board after an illegal move", () => {
  const random = seededRandom(9137);
  let game = createGame();
  for (let i = 0; i < 80; i += 1) {
    const x = Math.floor(random() * 19);
    const y = Math.floor(random() * 19);
    if (!isLegalMove(game, x, y)) {
      const beforeBoard = game.board.slice();
      const beforePlayer = game.toPlay;
      assert.throws(() => playMove(game, x, y), /Illegal move/);
      assert.deepEqual(game.board, beforeBoard);
      assert.equal(game.toPlay, beforePlayer);
    } else {
      game = playMove(game, x, y);
    }
  }
});

test("SGF replay snapshots are one-per-move and retain exact intermediate boards", () => {
  const sgf = "(;FF[4]GM[1]SZ[19]KM[7.5];B[aa];W[bb];B[cc];W[])";
  const [tree] = parseSgfCollection(sgf);
  const replay = replaySgfMainLine(tree, { captureSnapshots: true });

  assert.equal(replay.moves.length, 4);
  assert.equal(replay.snapshots.length, 4);
  assert.deepEqual(replay.snapshots.map((s) => s.moveNumber), [1, 2, 3, 4]);
  assert.equal(replay.snapshots[0].board[at(0, 0)], BLACK);
  assert.equal(replay.snapshots[0].board[at(1, 1)], EMPTY);
  assert.equal(replay.snapshots[1].board[at(1, 1)], WHITE);
  assert.equal(replay.snapshots[2].board[at(2, 2)], BLACK);
  assert.equal(replay.snapshots[3].board[at(2, 2)], BLACK);
  assert.equal(replay.snapshots[3].toPlay, BLACK);
  assert.equal(replay.snapshots[3].phase, "playing");
});

test("SGF parser rejects empty collections, incomplete values, and invalid coordinates", () => {
  assert.throws(() => parseSgfCollection("   "), /empty/);
  assert.throws(() => parseSgfCollection("(;FF[4]SZ[19]C[unfinished)"), SyntaxError);
  const [badCoordinate] = parseSgfCollection("(;FF[4]SZ[19];B[zz])");
  assert.throws(() => replaySgfMainLine(badCoordinate), /outside/);
  const [conflictingMove] = parseSgfCollection("(;FF[4]SZ[19];B[aa]W[bb])");
  assert.throws(() => replaySgfMainLine(conflictingMove), /both B and W/);
});

test("randomized group traversal reports unique stones and liberties at edges and corners", () => {
  const board = Array(361).fill(EMPTY);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [18, 18], [17, 18]]) {
    board[at(x, y)] = BLACK;
  }
  const topLeft = getGroup(board, at(0, 0));
  const bottomRight = getGroup(board, at(18, 18));
  assert.equal(new Set(topLeft.stones).size, topLeft.stones.length);
  assert.equal(new Set(bottomRight.stones).size, bottomRight.stones.length);
  assert.deepEqual([...topLeft.liberties].sort((a,b)=>a-b),
    [at(2,0), at(1,1), at(0,2)].sort((a,b)=>a-b));
  assert.equal(bottomRight.liberties.size, 3);
});
