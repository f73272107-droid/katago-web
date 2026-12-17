import test from "node:test";
import assert from "node:assert/strict";
import { recoverMovesFromUndoHistory } from "../src/game-history-recovery.js";

const emptyBoard = () => Array(361).fill(0);
const snapshot = (match, engineMoves) => ({ match, ...(engineMoves === undefined ? {} : { engineMoves }) });

test("recovers consecutive placements from saved undo snapshots", () => {
  const start = { board: emptyBoard(), toPlay: 1, moveNumber: 0, consecutivePasses: 0 };
  const afterBlack = { ...start, board: start.board.slice(), toPlay: 2, moveNumber: 1 };
  afterBlack.board[60] = 1;
  const afterWhite = { ...afterBlack, board: afterBlack.board.slice(), toPlay: 1, moveNumber: 2 };
  afterWhite.board[61] = 2;

  const history = [
    snapshot(start, []),
    snapshot(afterBlack, [{ color: "B", vertex: "D16" }]),
  ];
  assert.deepEqual(recoverMovesFromUndoHistory(history, afterWhite), [
    { color: "B", vertex: "D16" },
    { color: "W", vertex: "E16" },
  ]);
});

test("recovers a pass only when the pass counter proves it", () => {
  const start = { board: emptyBoard(), toPlay: 1, moveNumber: 0, consecutivePasses: 0 };
  const afterPass = { ...start, toPlay: 2, moveNumber: 1, consecutivePasses: 1 };
  const afterWhite = { ...afterPass, board: afterPass.board.slice(), toPlay: 1, moveNumber: 2, consecutivePasses: 0 };
  afterWhite.board[20] = 2;

  const history = [
    snapshot(start, []),
    snapshot(afterPass, [{ color: "B", vertex: "PASS" }]),
  ];
  assert.deepEqual(recoverMovesFromUndoHistory(history, afterWhite), [
    { color: "B", vertex: "PASS" },
    { color: "W", vertex: "B18" },
  ]);
});

test("recovers legacy snapshots that do not contain engineMoves", () => {
  const start = { board: emptyBoard(), toPlay: 1, moveNumber: 0, consecutivePasses: 0 };
  const afterBlack = { ...start, board: start.board.slice(), toPlay: 2, moveNumber: 1 };
  afterBlack.board[60] = 1;
  const afterWhite = { ...afterBlack, board: afterBlack.board.slice(), toPlay: 1, moveNumber: 2 };
  afterWhite.board[61] = 2;

  assert.deepEqual(
    recoverMovesFromUndoHistory([snapshot(start), snapshot(afterBlack)], afterWhite),
    [
      { color: "B", vertex: "D16" },
      { color: "W", vertex: "E16" },
    ],
  );
});

test("refuses incomplete or ambiguous history instead of inventing moves", () => {
  const start = { board: emptyBoard(), toPlay: 1, moveNumber: 0, consecutivePasses: 0 };
  const changed = { ...start, board: start.board.slice(), toPlay: 2, moveNumber: 1 };
  changed.board[60] = 1;
  changed.board[61] = 1;
  assert.equal(recoverMovesFromUndoHistory([snapshot(start, [])], changed), null);
});
