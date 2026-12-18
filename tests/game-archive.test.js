import test from "node:test";
import assert from "node:assert/strict";
import {
  GAME_ARCHIVES_KEY,
  loadGameArchives,
  loadGameArchive,
  saveGameArchive,
} from "../src/game-storage.js";
import { createMatch, attemptMatchMove, BLACK } from "../src/session.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

function gameState(moveCount = 0) {
  return {
    match: {
      board: Array(361).fill(0),
      toPlay: 1,
      moveNumber: moveCount,
      repetition: { seen: new Set(["position-a"]) },
    },
    selectedDead: [12],
    lastMove: moveCount ? 12 : null,
    undoHistory: [],
    engineMoves: Array.from({ length: moveCount }, (_, i) => ({
      color: i % 2 ? "W" : "B",
      vertex: i % 2 ? "Q16" : "D4",
    })),
  };
}

function playedGameState(moveCount) {
  let match = createMatch();
  const engineMoves = [];
  let lastMove = null;
  for (let move = 0; move < moveCount; move += 1) {
    let accepted = false;
    for (let y = 0; y < 19 && !accepted; y += 1) {
      for (let x = 0; x < 19 && !accepted; x += 1) {
        try {
          const color = match.toPlay;
          const attempt = attemptMatchMove(match, x, y);
          if (!attempt.accepted) continue;
          match = attempt.game;
          engineMoves.push({
            color: color === BLACK ? "B" : "W",
            vertex: String.fromCharCode(65 + x + (x >= 8 ? 1 : 0)) + (19 - y),
          });
          lastMove = y * 19 + x;
          accepted = true;
        } catch {
          // Try the next intersection.
        }
      }
    }
    assert.equal(accepted, true, `could not generate legal move ${move + 1}`);
  }
  return { match, selectedDead: [], lastMove, undoHistory: [], engineMoves };
}

test("archives a played 22-move game and restores its actual board and review result", () => {
  const storage = memoryStorage();
  const state = playedGameState(22);
  const reviewResult = { review: [{ turnNumber: 0, blackWinrate: 0.5 }] };
  const occupiedBefore = state.match.board.filter((stone) => stone !== 0).length;

  assert.equal(occupiedBefore, 22);
  assert.equal(saveGameArchive(state, reviewResult, storage), true);
  const [saved] = loadGameArchives(storage);
  const restored = loadGameArchive(saved.id, storage);

  assert.equal(restored.state.engineMoves.length, 22);
  assert.equal(restored.state.match.moveNumber, 22);
  assert.equal(restored.state.match.board.filter((stone) => stone !== 0).length, 22);
  assert.deepEqual(restored.state.match.board, state.match.board);
  assert.deepEqual(restored.state.match.history, state.match.history);
  assert.deepEqual(restored.reviewResult, reviewResult);
  assert.equal(storage.getItem(GAME_ARCHIVES_KEY) !== null, true);
});

test("keeps separate archives for different game records", () => {
  const storage = memoryStorage();
  saveGameArchive(gameState(22), null, storage);
  saveGameArchive(gameState(300), null, storage);

  const archives = loadGameArchives(storage);
  assert.equal(archives.length, 2);
  assert.deepEqual(archives.map((item) => item.moveCount), [300, 22]);
});

test("caps the archive list at twenty records", () => {
  const storage = memoryStorage();
  for (let count = 1; count <= 21; count += 1) {
    const state = gameState(count);
    state.engineMoves.push({ color: "B", vertex: "C3" });
    saveGameArchive(state, null, storage);
  }

  assert.equal(loadGameArchives(storage).length, 20);
});
