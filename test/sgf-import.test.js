import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../src/game.js";
import { buildImportedSgf } from "../src/sgf-import.js";

const run109Sgf = "(;FF[4]GM[1]CA[UTF-8]AP[KataGo Web]SZ[19]RU[Chinese]KM[7.5];B[qd];W[dp];B[dc];W[qp];B[df];W[op];B[od];W[nd];B[ne];W[oc];B[oe];W[pc];B[md];W[nc];B[qc];W[mc];B[cq];W[dq];B[cp];W[do];B[bn];W[jq])";

test("imports Run 109 SGF as a 22-move referee-aware live match", () => {
  const imported = buildImportedSgf(new TextEncoder().encode(run109Sgf));
  assert.equal(imported.match.moveNumber, 22);
  assert.equal(imported.engineMoves.length, 22);
  assert.equal(imported.undoHistory.length, 22);
  assert.equal(imported.engineMoves[0].color, "B");
  assert.equal(imported.engineMoves[0].vertex, "R16");
  assert.equal(imported.engineMoves[1].color, "W");
  assert.equal(imported.engineMoves[1].vertex, "D4");
  assert.equal(imported.match.board.length, 361);
  assert.ok(imported.match.board.some((stone) => stone === BLACK));
  assert.ok(imported.match.board.some((stone) => stone === WHITE));
  assert.equal(imported.match.komi, 7.5);
  assert.equal(imported.match.toPlay, BLACK);
  assert.equal(imported.lastMove, 16 * 19 + 9);
});

test("rejects non-19x19, non-Chinese, wrong-komi, and setup-position SGFs", () => {
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[13])")), /19 路/);
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[19]RU[Japanese])")), /中国规则/);
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[19]KM[6.5])")), /贴目 7.5/);
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[19]AB[aa])")), /初始摆子/);
});

test("rejects illegal SGF without returning a partially imported state", () => {
  const sgf = new TextEncoder().encode("(;FF[4]SZ[19]RU[Chinese]KM[7.5];B[aa];W[aa])");
  assert.throws(() => buildImportedSgf(sgf), /Illegal move/);
});
