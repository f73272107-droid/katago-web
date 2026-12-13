import test from "node:test";
import assert from "node:assert/strict";
import {
  BLACK, WHITE, EMPTY, BOARD_SIZE, createGame, getGroup, pointToIndex,
  findSimpleSekiCandidates,
} from "../src/game.js";

const idx = (x, y) => pointToIndex(x, y);

// A fully specified 7x7 local pattern embedded well inside the 19x19 board.
// The two target groups and their two shared liberties are independently
// identifiable; the surrounding 19x19 intersections are explicitly empty.
const fixtureRows = [
  ".B.WW.B",
  "BWBW.WB",
  "B.BBB.B",
  "B.WWB..",
  "WBB.WW.",
  "BWW...W",
  "..WWW.W",
];

function makeSekiFixture() {
  const board = Array(BOARD_SIZE * BOARD_SIZE).fill(EMPTY);
  for (let y = 0; y < fixtureRows.length; y += 1) {
    for (let x = 0; x < fixtureRows[y].length; x += 1) {
      const value = fixtureRows[y][x] === "B" ? BLACK :
        fixtureRows[y][x] === "W" ? WHITE : EMPTY;
      board[idx(x + 6, y + 6)] = value;
    }
  }
  return board;
}

test("classifies a complete, independently specified mutual-liberty shape as a simple seki candidate", () => {
  const candidates = findSimpleSekiCandidates(makeSekiFixture());
  assert.ok(candidates.length >= 1);
  assert.ok(candidates.some((candidate) =>
    candidate.blackStones.length === 2 &&
    candidate.whiteStones.length === 2 &&
    candidate.sharedLiberties.length === 2));
  assert.ok(candidates.every((candidate) => candidate.confidence === "structural-only"));
});

test("reports exact stones and distinct shared liberties for the target groups", () => {
  const board = makeSekiFixture();
  const targetBlack = new Set([idx(8, 9), idx(9, 9)]);
  const targetWhite = new Set([idx(7, 10), idx(8, 10)]);
  const targetLiberties = new Set([idx(7, 9), idx(9, 10)]);
  const candidate = findSimpleSekiCandidates(board).find((item) =>
    item.blackStones.length === 2 &&
    item.blackStones.every((point) => targetBlack.has(point)) &&
    item.whiteStones.length === 2 &&
    item.whiteStones.every((point) => targetWhite.has(point)));
  assert.ok(candidate, "expected target black and white groups");
  assert.deepEqual(new Set(candidate.sharedLiberties), targetLiberties);
  assert.deepEqual(getGroup(board, idx(8, 9)).liberties, targetLiberties);
  assert.deepEqual(getGroup(board, idx(7, 10)).liberties, targetLiberties);
});

test("rejects a false seki candidate when one group gains a private liberty", () => {
  const board = makeSekiFixture();
  const before = findSimpleSekiCandidates(board);
  const target = before.find((item) => item.blackStones.length === 2 && item.whiteStones.length === 2);
  assert.ok(target);
  const opponent = board[target.blackStones[0]] === BLACK ? WHITE : BLACK;
  const targetStones = new Set(target.blackStones);
  const targetWhite = new Set(target.whiteStones);
  const allTarget = new Set([...targetStones, ...targetWhite]);
  const frontier = targetStones.size ? [...targetStones] : [];
  let opened = false;
  for (const stone of frontier) {
    const x = stone % BOARD_SIZE, y = Math.floor(stone / BOARD_SIZE);
    const ns = [x > 0 ? stone - 1 : -1, x < 18 ? stone + 1 : -1,
      y > 0 ? stone - 19 : -1, y < 18 ? stone + 19 : -1].filter((p) => p >= 0);
    const point = ns.find((p) => board[p] === opponent && !allTarget.has(p));
    if (point !== undefined) { board[point] = EMPTY; opened = true; break; }
  }
  assert.equal(opened, true, "fixture must permit opening a private liberty");
  const after = findSimpleSekiCandidates(board);
  assert.equal(after.some((item) =>
    item.blackStones.some((p) => targetStones.has(p)) &&
    item.whiteStones.some((p) => targetWhite.has(p))), false);
});

test("does not label independently spacious groups with private liberties as seki", () => {
  const board = Array(BOARD_SIZE * BOARD_SIZE).fill(EMPTY);
  board[idx(5, 5)] = BLACK;
  board[idx(12, 12)] = WHITE;
  assert.deepEqual(findSimpleSekiCandidates(board), []);
});

test("does not label a surrounded zero-liberty group as seki", () => {
  const board = Array(BOARD_SIZE * BOARD_SIZE).fill(WHITE);
  board[idx(9, 9)] = BLACK;
  assert.deepEqual(getGroup(board, idx(9, 9)).liberties.size, 0);
  assert.deepEqual(findSimpleSekiCandidates(board), []);
});

test("counts only on-board liberties at a corner and does not invent off-board liberties", () => {
  const board = Array(BOARD_SIZE * BOARD_SIZE).fill(WHITE);
  board[idx(0, 0)] = BLACK;
  const group = getGroup(board, idx(0, 0));
  assert.deepEqual([...group.liberties], []);
  assert.deepEqual(findSimpleSekiCandidates(board), []);
});

test("refuses incomplete boards and unknown intersection values", () => {
  assert.throws(() => findSimpleSekiCandidates(Array(360).fill(EMPTY)), /complete 361-point board/);
  const board = makeSekiFixture();
  board[idx(0, 0)] = null;
  assert.throws(() => findSimpleSekiCandidates(board), /unknown points are not allowed/);
});

test("seki candidate analysis is separate from dead-stone agreement and final scoring", () => {
  const board = makeSekiFixture();
  const game = createGame({ board });
  const candidates = findSimpleSekiCandidates(game.board);
  assert.ok(candidates.length >= 1);
  assert.equal(game.phase, "playing");
  assert.equal(game.agreedDeadStones.size, 0);
});
