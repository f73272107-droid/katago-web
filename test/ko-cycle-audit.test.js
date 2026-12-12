import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../src/session.js";
import { auditMatchSequence } from "./helpers/ko-cycle-audit.js";

const at = (x, y) => y * 19 + x;

function koSite(x, y, capturer) {
  const board = Array(361).fill(0);
  const target = capturer === BLACK ? WHITE : BLACK;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    board[at(x + dx, y + dy)] = target;
  }
  for (const [dx, dy] of [[-1, 1], [1, 1], [0, 2]]) {
    board[at(x + dx, y + dy)] = capturer;
  }
  return { x, y, capturer, capture: at(x, y), target: at(x, y + 1), board };
}

function composeSites(sites) {
  const board = Array(361).fill(0);
  for (const site of sites) {
    for (let point = 0; point < 361; point += 1) {
      if (!site.board[point]) continue;
      assert.equal(board[point], 0);
      board[point] = site.board[point];
    }
  }
  return board;
}

test("audit tool records each legal transition and exposes independent-ko closure without classifying it", () => {
  const sites = [
    koSite(3, 8, BLACK),
    koSite(9, 8, WHITE),
    koSite(15, 8, BLACK),
  ];
  const board = composeSites(sites);
  const moves = [
    [3, 8], [9, 8], [15, 8],
    [3, 9], [9, 9], [15, 9],
  ];
  const audit = auditMatchSequence({
    board,
    moves,
    localAnchors: ["di", "ji", "pi"],
  });

  assert.equal(audit.steps.length, 6);
  assert.deepEqual(audit.steps.map((step) => step.color),
    [BLACK, WHITE, BLACK, WHITE, BLACK, WHITE]);
  for (const step of audit.steps) {
    assert.equal(step.capturesDelta, 1);
    assert.equal(step.capturedPoints.length, 1);
    assert.equal(step.libertyCount, 1);
    assert.equal(step.toPlayAfter, step.color === BLACK ? WHITE : BLACK);
    assert.equal(step.moveNumber, step.ply);
    assert.equal(typeof step.boardKey, "string");
  }

  assert.equal(audit.wholeBoardClosed, true);
  assert.equal(audit.local.length, 3);
  assert.ok(audit.local.every((entry) => entry.closed));
  assert.equal(audit.match.phase, "repetition-adjudication");
  assert.equal(audit.repetition.classification.kind, "unclassified-long-cycle");
  assert.equal(audit.repetition.classification.koPairs, 3);
});
