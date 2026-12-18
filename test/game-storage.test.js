import test from "node:test";
import assert from "node:assert/strict";
import {
  GAME_STORAGE_KEY,
  serializeGameState,
  deserializeGameState,
  saveGameState,
  loadGameState,
  createPreviewTransferPayload,
  validatePreviewTransferPayload,
} from "../src/game-storage.js";

function makeStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

function sampleState() {
  const board = Array(361).fill(0);
  board[2 * 19 + 17] = 1; // R17
  board[3 * 19 + 3] = 2;  // D16
  return {
    match: {
      board,
      toPlay: 1,
      history: new Set(["initial", "after-two-moves"]),
      deadStoneProposals: { 1: new Set([41]), 2: null },
      agreedDeadStones: new Set(),
    },
    selectedDead: [41],
    lastMove: 60,
    undoHistory: [{
      match: { board: Array(361).fill(0), history: new Set(["initial"]) },
      selectedDead: new Set(),
      lastMove: null,
      engineMoves: [],
    }],
    engineMoves: [
      { color: "B", vertex: "R17" },
      { color: "W", vertex: "D16" },
    ],
  };
}

test("serialization round-trips match Sets and undo snapshots", () => {
  const state = sampleState();
  const restored = deserializeGameState(serializeGameState({
    version: 1,
    ...state,
  }));

  assert.deepEqual(restored.match.board, state.match.board);
  assert.ok(restored.match.history instanceof Set);
  assert.deepEqual([...restored.match.history], [...state.match.history]);
  assert.ok(restored.match.deadStoneProposals[1] instanceof Set);
  assert.deepEqual([...restored.match.deadStoneProposals[1]], [41]);
  assert.ok(restored.undoHistory[0].match.history instanceof Set);
  assert.ok(restored.undoHistory[0].selectedDead instanceof Set);
  assert.deepEqual(restored.engineMoves, state.engineMoves);
});

test("save and load use the stable browser storage key", () => {
  const storage = makeStorage();
  const state = sampleState();

  assert.equal(saveGameState(state, storage), true);
  assert.ok(storage.getItem(GAME_STORAGE_KEY));
  const restored = loadGameState(storage);

  assert.equal(restored.version, 1);
  assert.equal(restored.match.board[2 * 19 + 17], 1);
  assert.equal(restored.match.board[3 * 19 + 3], 2);
  assert.deepEqual(restored.engineMoves, state.engineMoves);
  assert.equal(restored.lastMove, state.lastMove);
});

test("invalid or missing saved data does not prevent a fresh game", () => {
  const storage = makeStorage();
  assert.equal(loadGameState(storage), null);

  storage.setItem(GAME_STORAGE_KEY, "{broken");
  assert.equal(loadGameState(storage), null);

  storage.setItem(GAME_STORAGE_KEY, JSON.stringify({
    version: 1,
    match: { board: [0], toPlay: 1 },
    selectedDead: [],
    undoHistory: [],
    engineMoves: [],
  }));
  assert.equal(loadGameState(storage), null);
});

test("storage write failures are reported without throwing", () => {
  const blockedStorage = {
    setItem() { throw new Error("storage disabled"); },
  };
  assert.equal(saveGameState(sampleState(), blockedStorage), false);
});

test("preview transfer preserves the original review identity but drops bulky undo and cached results", () => {
  const state = {
    version: 1,
    ...sampleState(),
    reviewRequestId: "34b07415-71ca-4b08-ab2c-17e07c1963b3",
    reviewRequestSnapshotKey: JSON.stringify({
      nextPlayer: "B",
      moves: [{ color: "B", vertex: "R17" }, { color: "W", vertex: "D16" }],
    }),
    reviewResult: { review: [{ turnNumber: 0 }] },
    reviewedMovesKey: "cached",
  };
  const restored = validatePreviewTransferPayload(createPreviewTransferPayload(state));
  assert.equal(restored.reviewRequestId, state.reviewRequestId);
  assert.equal(restored.reviewRequestSnapshotKey, state.reviewRequestSnapshotKey);
  assert.deepEqual(restored.engineMoves, state.engineMoves);
  assert.deepEqual(restored.undoHistory, []);
  assert.equal(restored.reviewResult, null);
  assert.equal(restored.reviewedMovesKey, null);
});

test("preview transfer rejects malformed and oversized payloads", () => {
  assert.throws(() => validatePreviewTransferPayload("{broken"));
  assert.throws(() => validatePreviewTransferPayload("x".repeat(2_000_001)));
});

test("exporting a loaded saved game preserves Sets, board, move order and the exact review snapshot identity", () => {
  const storage = makeStorage();
  const original = {
    version: 1,
    ...sampleState(),
    reviewRequestId: "43dc0000-0000-4000-8000-000000000001",
    reviewRequestSnapshotKey: JSON.stringify({
      nextPlayer: "B",
      moves: [{ color: "B", vertex: "R17" }, { color: "W", vertex: "D16" }],
    }),
    reviewResult: { review: [{ turnNumber: 0 }] },
    reviewedMovesKey: "cached",
  };

  assert.equal(saveGameState(original, storage), true);
  const loaded = loadGameState(storage);
  assert.ok(loaded.match.history instanceof Set);

  const exported = createPreviewTransferPayload(loaded);
  const imported = validatePreviewTransferPayload(exported);

  assert.deepEqual(imported.match.board, original.match.board);
  assert.ok(imported.match.history instanceof Set);
  assert.deepEqual([...imported.match.history], [...original.match.history]);
  assert.ok(imported.match.deadStoneProposals[1] instanceof Set);
  assert.deepEqual([...imported.match.deadStoneProposals[1]], [41]);
  assert.deepEqual(imported.engineMoves, original.engineMoves);
  assert.equal(imported.match.toPlay, original.match.toPlay);
  assert.equal(imported.reviewRequestId, original.reviewRequestId);
  assert.equal(imported.reviewRequestSnapshotKey, original.reviewRequestSnapshotKey);
  assert.deepEqual(imported.undoHistory, []);
  assert.equal(imported.reviewResult, null);
  assert.equal(imported.reviewedMovesKey, null);
});
