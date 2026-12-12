import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sgf = readFileSync(new URL("./fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf", import.meta.url), "utf8");
const ledger = JSON.parse(readFileSync(
  new URL("./fixtures/rin-kaiho-komatsu-hideki-1993-independent-replay.json", import.meta.url),
  "utf8",
));

const SIZE = 19;
const neighbors = (point) => {
  const x = point % SIZE;
  const y = Math.floor(point / SIZE);
  const result = [];
  if (x > 0) result.push(point - 1);
  if (x + 1 < SIZE) result.push(point + 1);
  if (y > 0) result.push(point - SIZE);
  if (y + 1 < SIZE) result.push(point + SIZE);
  return result;
};

function connectedGroup(board, start) {
  const color = board[start];
  const stack = [start];
  const visited = new Set([start]);
  const stones = [];
  const liberties = new Set();
  while (stack.length) {
    const point = stack.pop();
    stones.push(point);
    for (const next of neighbors(point)) {
      if (board[next] === 0) liberties.add(next);
      else if (board[next] === color && !visited.has(next)) {
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return { stones, liberties };
}

function coord(point) {
  return String.fromCharCode(65 + point % SIZE) + (Math.floor(point / SIZE) + 1);
}

function replayIndependently(record) {
  const board = Array(SIZE * SIZE).fill(0);
  const firstSeen = new Map([[board.join(""), 0]]);
  const moves = [];
  const tokens = [...record.matchAll(/;([BW])\[([a-s]{2})\]/g)];

  for (let index = 0; index < tokens.length; index += 1) {
    const [, colorText, sgfPoint] = tokens[index];
    const color = colorText === "B" ? 1 : 2;
    const point = (sgfPoint.charCodeAt(1) - 97) * SIZE + sgfPoint.charCodeAt(0) - 97;
    assert.equal(board[point], 0, `occupied intersection on move ${index + 1}`);
    board[point] = color;

    const captured = [];
    for (const adjacent of neighbors(point)) {
      if (board[adjacent] !== (color === 1 ? 2 : 1)) continue;
      const group = connectedGroup(board, adjacent);
      if (group.liberties.size === 0) {
        for (const stone of group.stones) {
          board[stone] = 0;
          captured.push(stone);
        }
      }
    }
    assert.ok(connectedGroup(board, point).liberties.size > 0,
      `suicide on move ${index + 1}`);

    const snapshot = board.map((stone) => stone === 1 ? "B" : stone === 2 ? "W" : ".").join("");
    const repeatOf = firstSeen.get(snapshot) ?? null;
    if (repeatOf === null) firstSeen.set(snapshot, index + 1);

    moves.push({
      move: index + 1,
      color: colorText,
      coord: coord(point),
      captured: captured.map(coord).sort(),
      snapshot,
      repeatOf,
    });
  }
  return { moves, uniqueBoardSnapshots: firstSeen.size };
}

test("1993 professional SGF independently replays every move and board snapshot", () => {
  const replay = replayIndependently(sgf);
  assert.equal(replay.moves.length, 333);
  assert.equal(ledger.replay.replayedMoveCount, 333);
  assert.equal(replay.uniqueBoardSnapshots, ledger.replay.uniqueBoardSnapshots);
  assert.deepEqual(replay.moves, ledger.replay.moves);
});

test("1993 long-cycle intervals are one six-move sustained episode", () => {
  const replay = replayIndependently(sgf);
  const intervals = replay.moves
    .filter((move) => move.repeatOf !== null)
    .map((move) => ({
      start: move.repeatOf,
      end: move.move,
      period: move.move - move.repeatOf,
    }));
  assert.deepEqual(intervals, [
    { start: 322, end: 328, period: 6 },
    { start: 323, end: 329, period: 6 },
    { start: 324, end: 330, period: 6 },
    { start: 325, end: 331, period: 6 },
    { start: 326, end: 332, period: 6 },
    { start: 327, end: 333, period: 6 },
  ]);
  assert.equal(ledger.episodeAnnotations.length, 1);
  assert.equal(ledger.episodeAnnotations[0].expectedClass, "eternal-ko-episode");
  assert.equal(ledger.episodeAnnotations[0].scope, "episode-only");
});

test("unannotated local ko topology remains explicitly unclassified", () => {
  assert.equal(ledger.perMoveAnnotations.length, 0);
  assert.equal(ledger.unclassifiedSamples.length, 6);
  assert.ok(ledger.unclassifiedSamples.every((sample) => sample.localKoTopology === "unclassified"));
});
