import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { BLACK, WHITE, EMPTY } from "../src/game.js";
import { parseSgfCollection, replaySgfMainLine } from "../src/sgf.js";

const fixture = resolve(dirname(fileURLToPath(import.meta.url)),
  "fixtures/katago-game-2026-12-18.sgf");

test("replays the 2026-12-18 KataGo Run 109 SGF into 22 move snapshots", () => {
  const source = readFileSync(fixture, "utf8");
  const [tree] = parseSgfCollection(source);
  const root = tree.sequence[0];

  assert.equal(root.SZ[0], "19");
  assert.equal(root.RU[0], "Chinese");
  assert.equal(root.KM[0], "7.5");

  const result = replaySgfMainLine(tree, { captureSnapshots: true });
  assert.equal(result.moves.length, 22);
  assert.equal(result.snapshots.length, 22);
  assert.equal(result.game.moveNumber, 22);

  // SGF coordinates are zero-based from the upper-left corner.
  // The first four moves correspond to GTP R16, D4, D17, R4.
  const expectedPoints = [
    [16, 3], [3, 15], [3, 2], [16, 15], [3, 5], [14, 15],
    [14, 3], [13, 3], [13, 4], [14, 2], [14, 4], [15, 2],
    [12, 3], [13, 2], [16, 2], [12, 2], [2, 16], [3, 16],
    [2, 15], [3, 14], [1, 13], [9, 16],
  ];
  const initialBoard = Array(19 * 19).fill(EMPTY);
  // Independent expected board for this 22-move opening: no captures occur.
  // Update only the coordinate specified by the fixed SGF fixture, then
  // compare every intersection rather than checking only the new stone.
  const expectedBoard = initialBoard.slice();
  let previousBoard = initialBoard;
  let previousCaptures = { [BLACK]: 0, [WHITE]: 0 };

  for (let i = 0; i < result.moves.length; i += 1) {
    const move = result.moves[i];
    const snapshot = result.snapshots[i];
    const expectedColor = i % 2 === 0 ? BLACK : WHITE;
    const [x, y] = expectedPoints[i];
    const pointIndex = y * 19 + x;

    assert.equal(move.color, expectedColor, `move ${i + 1} color`);
    assert.equal(move.pass, false, `move ${i + 1} is not a pass`);
    assert.equal(move.x, x, `move ${i + 1} x coordinate`);
    assert.equal(move.y, y, `move ${i + 1} y coordinate`);
    assert.equal(snapshot.moveNumber, i + 1);
    assert.equal(snapshot.color, expectedColor);
    assert.equal(snapshot.pass, false);
    assert.equal(snapshot.board.length, 361);
    assert.ok(snapshot.board.every((stone) =>
      [EMPTY, BLACK, WHITE].includes(stone)));
    assert.equal(snapshot.board[pointIndex], expectedColor);
    expectedBoard[pointIndex] = expectedColor;
    assert.deepEqual(snapshot.board, expectedBoard,
      `move ${i + 1} complete 19x19 board`);
    assert.equal(snapshot.toPlay, expectedColor === BLACK ? WHITE : BLACK);

    // Check capture accounting against the actual board transition.
    let removedBlack = 0;
    let removedWhite = 0;
    for (let point = 0; point < 361; point += 1) {
      if (previousBoard[point] === BLACK && snapshot.board[point] === EMPTY) {
        removedBlack += 1;
      }
      if (previousBoard[point] === WHITE && snapshot.board[point] === EMPTY) {
        removedWhite += 1;
      }
    }
    const expectedBlackCaptures = previousCaptures[BLACK] +
      (expectedColor === WHITE ? removedBlack : 0);
    const expectedWhiteCaptures = previousCaptures[WHITE] +
      (expectedColor === BLACK ? removedWhite : 0);
    assert.equal(snapshot.captures[BLACK], expectedBlackCaptures,
      `move ${i + 1} black capture count`);
    assert.equal(snapshot.captures[WHITE], expectedWhiteCaptures,
      `move ${i + 1} white capture count`);

    previousBoard = snapshot.board;
    previousCaptures = snapshot.captures;
  }
});
