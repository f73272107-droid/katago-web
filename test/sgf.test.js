import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE, EMPTY } from "../src/game.js";
import { parseSgfCollection, replaySgfMainLine } from "../src/sgf.js";

test("parses and replays a 19x19 SGF main line with captures and passes", () => {
  const sgf = "(;FF[4]GM[1]SZ[19]KM[7.5]PB[Black]PW[White];B[aa];W[bb];B[];W[tt])";
  const [tree] = parseSgfCollection(sgf);
  const result = replaySgfMainLine(tree);
  assert.equal(result.moves.length, 4);
  assert.equal(result.moves[2].pass, true);
  assert.equal(result.moves[3].pass, true);
  assert.equal(result.game.consecutivePasses, 2);
  assert.equal(result.game.komi, 7.5);
});

test("loads root setup stones and player-to-move", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19]KM[6.5]AB[aa][bb]AW[cc]PL[W])");
  const { game } = replaySgfMainLine(tree);
  assert.equal(game.board[0], BLACK);
  assert.equal(game.board[20], BLACK);
  assert.equal(game.board[40], WHITE);
  assert.equal(game.toPlay, WHITE);
  assert.equal(game.komi, 6.5);
});

test("parses SGF variations and replays the first branch", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19];B[aa](;W[bb])(;W[cc]))");
  assert.equal(tree.variations.length, 2);
  const result = replaySgfMainLine(tree);
  assert.deepEqual(result.moves.map((move) => [move.color, move.x, move.y]), [
    [BLACK, 0, 0], [WHITE, 1, 1],
  ]);
});

test("supports escaped property values and multiple games in a collection", () => {
  const trees = parseSgfCollection("(;FF[4]SZ[19]C[one\\]two]) (;FF[4]SZ[19]C[second])");
  assert.equal(trees.length, 2);
  assert.equal(trees[0].sequence[0].C[0], "one]two");
  assert.equal(trees[1].sequence[0].C[0], "second");
});

test("rejects malformed SGF, unsupported board sizes, and illegal move sequences", () => {
  assert.throws(() => parseSgfCollection("(;FF[4]SZ[19]"), SyntaxError);
  const [smallBoard] = parseSgfCollection("(;FF[4]SZ[13])");
  assert.throws(() => replaySgfMainLine(smallBoard), /19x19/);
  const [wrongTurn] = parseSgfCollection("(;FF[4]SZ[19];W[aa])");
  assert.throws(() => replaySgfMainLine(wrongTurn), /wrong player/);
  const [occupied] = parseSgfCollection("(;FF[4]SZ[19];B[aa];W[aa])");
  assert.throws(() => replaySgfMainLine(occupied), /Illegal move/);
});

test("SGF root setup stones cannot conflict", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19]AB[aa]AW[aa])");
  assert.throws(() => replaySgfMainLine(tree), /Conflicting/);
});

test("SGF replay preserves engine turn and board invariants", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19]AB[dd][ee]PL[W];W[ff];B[gg];W[];B[hh])");
  const { game } = replaySgfMainLine(tree);
  assert.equal(game.toPlay, WHITE);
  assert.equal(game.board.length, 361);
  assert.ok(game.board.every((stone) => [EMPTY, BLACK, WHITE].includes(stone)));
});
