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

test("imports consecutive SGF passes into the scoring phase without losing pass records", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa];W[bb];B[];W[])"
  );
  const imported = buildImportedSgf(sgf);
  assert.equal(imported.match.moveNumber, 4);
  assert.equal(imported.match.phase, "scoring");
  assert.deepEqual(imported.engineMoves.slice(-2), [
    { color: "B", vertex: "PASS" },
    { color: "W", vertex: "PASS" },
  ]);
  assert.equal(imported.match.consecutivePasses, 2);
  assert.equal(imported.match.toPlay, BLACK);
});

test("imports only the first SGF variation as the selected main line", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa](;W[bb])(;W[cc]))"
  );
  const imported = buildImportedSgf(sgf);
  assert.equal(imported.match.moveNumber, 2);
  assert.deepEqual(imported.engineMoves, [
    { color: "B", vertex: "A19" },
    { color: "W", vertex: "B18" },
  ]);
  assert.equal(imported.match.board[1 * 19 + 1], WHITE);
  assert.equal(imported.match.board[2 * 19 + 2], 0);
});

test("rejects setup stones inside the selected SGF variation", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa](;AB[bb];W[cc]))"
  );
  assert.throws(() => buildImportedSgf(sgf), /Setup properties are currently supported only in the SGF root node/);
});

test("rejects a selected SGF variation node containing both colors", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa](;B[bb]W[cc]))"
  );
  assert.throws(() => buildImportedSgf(sgf), /cannot contain both B and W moves/);
});

test("rejects move properties in the SGF root node instead of silently dropping them", () => {
  assert.throws(
    () => buildImportedSgf(new TextEncoder().encode("(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5]B[aa])")),
    /根节点不能包含对局落子/
  );
  assert.throws(
    () => buildImportedSgf(new TextEncoder().encode("(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5]B[aa]W[bb])")),
    /根节点不能包含对局落子/
  );
});

test("rejects empty SGF root metadata instead of treating it as omitted", () => {
  const encode = (sgf) => new TextEncoder().encode(sgf);
  assert.throws(
    () => buildImportedSgf(encode("(;FF[]GM[1]SZ[19]RU[Chinese]KM[7.5])")),
    /只支持 FF\[4\] 格式/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[]SZ[19]RU[Chinese]KM[7.5])")),
    /只支持围棋/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[1]SZ[]RU[Chinese]KM[7.5])")),
    /19 路/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[1]SZ[19]RU[]KM[7.5])")),
    /中国规则/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[1]SZ[19]RU[Chinese]KM[])")),
    /贴目 7.5/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5]PL[])")),
    /白棋先行/
  );
});

test("rejects unsupported or ambiguous SGF root metadata", () => {
  const encode = (sgf) => new TextEncoder().encode(sgf);
  assert.throws(
    () => buildImportedSgf(encode("(;FF[3]GM[1]SZ[19]RU[Chinese]KM[7.5])")),
    /只支持 FF\[4\] 格式/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[2]SZ[19]RU[Chinese]KM[7.5])")),
    /只支持围棋/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[1]SZ[19]RU[Chinese]RU[Japanese]KM[7.5])")),
    /根节点属性 RU 必须且只能有一个值/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5]KM[6.5])")),
    /根节点属性 KM 必须且只能有一个值/
  );
  assert.throws(
    () => buildImportedSgf(encode("(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5]PL[W]PL[B])")),
    /根节点属性 PL 必须且只能有一个值/
  );
});

test("imports the first branch at every level of nested SGF variations", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa](;W[bb](;B[cc])(;B[dd]))(;W[ee]))"
  );
  const imported = buildImportedSgf(sgf);
  assert.equal(imported.match.moveNumber, 3);
  assert.deepEqual(imported.engineMoves, [
    { color: "B", vertex: "A19" },
    { color: "W", vertex: "B18" },
    { color: "B", vertex: "C17" },
  ]);
  assert.equal(imported.match.board[2 * 19 + 2], BLACK);
  assert.equal(imported.match.board[3 * 19 + 3], 0);
  assert.equal(imported.match.board[4 * 19 + 4], 0);
});

test("replays a branch sequence before descending into its nested variation", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa](;W[bb];B[cc](;W[dd])(;W[ee]))(;W[ff]))"
  );
  const imported = buildImportedSgf(sgf);
  assert.equal(imported.match.moveNumber, 4);
  assert.deepEqual(imported.engineMoves, [
    { color: "B", vertex: "A19" },
    { color: "W", vertex: "B18" },
    { color: "B", vertex: "C17" },
    { color: "W", vertex: "D16" },
  ]);
  assert.equal(imported.match.board[3 * 19 + 3], WHITE);
  assert.equal(imported.match.board[4 * 19 + 4], 0);
  assert.equal(imported.match.board[5 * 19 + 5], 0);
});



test("imports the legacy tt pass encoding inside the selected SGF variation", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa](;W[tt];B[bb])(;W[cc]))"
  );
  const imported = buildImportedSgf(sgf);
  assert.equal(imported.match.moveNumber, 3);
  assert.deepEqual(imported.engineMoves, [
    { color: "B", vertex: "A19" },
    { color: "W", vertex: "PASS" },
    { color: "B", vertex: "B18" },
  ]);
  assert.equal(imported.undoHistory[2].match.consecutivePasses, 1);
  assert.equal(imported.match.consecutivePasses, 0);
  assert.equal(imported.match.phase, "playing");
  assert.equal(imported.match.board[1 * 19 + 1], BLACK);
  assert.equal(imported.match.board[2 * 19 + 2], 0);
});


test("imported SGF undo history round-trips and restores every preceding move prefix", async () => {
  const { serializeGameState, deserializeGameState } = await import("../src/game-storage.js");
  const imported = buildImportedSgf(new TextEncoder().encode(run109Sgf));
  const restored = deserializeGameState(serializeGameState({
    version: 1,
    ...imported,
    selectedDead: [...imported.selectedDead],
  }));

  assert.equal(restored.match.moveNumber, 22);
  assert.equal(restored.undoHistory.length, 22);
  for (let index = 0; index < restored.undoHistory.length; index += 1) {
    const snapshot = restored.undoHistory[index];
    assert.equal(snapshot.match.moveNumber, index);
    assert.equal(snapshot.engineMoves.length, index);
    assert.deepEqual(snapshot.engineMoves, restored.engineMoves.slice(0, index));
  }

  // Undo is a LIFO walk over the imported pre-move snapshots.
  for (let moveNumber = 21; moveNumber >= 0; moveNumber -= 1) {
    const snapshot = restored.undoHistory.pop();
    assert.equal(snapshot.match.moveNumber, moveNumber);
    assert.equal(snapshot.engineMoves.length, moveNumber);
    assert.deepEqual(snapshot.engineMoves, restored.engineMoves.slice(0, moveNumber));
  }
  assert.equal(restored.undoHistory.length, 0);
});


test("rejects SGF collections containing multiple game trees without returning a partial game", () => {
  const sgf = new TextEncoder().encode(
    "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa])(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[bb])"
  );
  assert.throws(() => buildImportedSgf(sgf), /只包含一盘棋/);
});
