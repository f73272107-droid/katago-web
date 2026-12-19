import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, attemptMatchMove, passMatchTurn, submitDeadStoneProposal, resumeDisputedMatch, issueMatchWarning, BLACK, WHITE } from "../src/session.js";
import {
  GAME_STORAGE_KEY,
  serializeGameState,
  deserializeGameState,
  saveGameState,
  loadGameState,
  restoreGameStateSafely,
  GAME_ARCHIVES_KEY,
  loadGameArchives,
  saveGameArchive,
  loadGameArchive,
} from "../src/game-storage.js";

function makeStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

function sampleState() {
  const initialMatch = createMatch();
  let match = initialMatch;
  const engineMoves = [];
  const undoHistory = [{
    match: initialMatch,
    selectedDead: new Set(),
    lastMove: null,
    engineMoves: [],
  }];
  for (const [x, y] of [[16, 2], [3, 3]]) {
    const color = match.toPlay;
    const result = attemptMatchMove(match, x, y);
    assert.equal(result.accepted, true);
    match = result.game;
    engineMoves.push({
      color: color === BLACK ? "B" : "W",
      vertex: String.fromCharCode(65 + x + (x >= 8 ? 1 : 0)) + (19 - y),
    });
  }
  return {
    match,
    selectedDead: [41],
    lastMove: 3 * 19 + 3,
    undoHistory,
    engineMoves,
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
  assert.ok(restored.match.agreedDeadStones instanceof Set);
  assert.deepEqual([...restored.match.agreedDeadStones], [...state.match.agreedDeadStones]);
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
  assert.equal(restored.match.board[2 * 19 + 16], 1);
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

test("corrupt current-game data is preserved and automatic writes are blocked", () => {
  const storage = makeStorage();
  const raw = "{broken";
  storage.setItem(GAME_STORAGE_KEY, raw);

  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.game, null);
  assert.equal(restored.blocked, true);
  assert.equal(restored.reason, "invalid-data");
  assert.equal(restored.raw, raw);
  assert.equal(storage.getItem(GAME_STORAGE_KEY), raw);
});

test("unavailable current-game storage is reported as blocked", () => {
  const storage = {
    getItem() { throw new Error("storage disabled"); },
    setItem() { throw new Error("storage disabled"); },
  };
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.game, null);
  assert.equal(restored.blocked, true);
  assert.equal(restored.reason, "storage-unavailable");
  assert.equal(saveGameState(sampleState(), storage), false);
});

test("valid current-game data restores without blocking future saves", () => {
  const storage = makeStorage();
  const state = sampleState();
  assert.equal(saveGameState(state, storage), true);
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.blocked, false);
  assert.equal(restored.reason, "restored");
  assert.deepEqual(restored.game.engineMoves, state.engineMoves);
});


test("22-move archive restoration rejects a board that does not match its move record", () => {
  const storage = makeStorage();
  const state = sampleState();
  assert.equal(saveGameArchive(state, null, storage), true);
  const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
  const archiveId = archives[0].id;

  // The archive remains listed by its move count, but its board is corrupted.
  archives[0].state.match.board = Array(361).fill(0);
  storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));

  assert.equal(loadGameArchives(storage)[0].moveCount, 2);
  assert.equal(loadGameArchive(archiveId, storage), null);
});

test("archive restoration accepts a board that exactly matches replayed moves", () => {
  const storage = makeStorage();
  const state = sampleState();
  assert.equal(saveGameArchive(state, null, storage), true);
  const archive = loadGameArchive(loadGameArchives(storage)[0].id, storage);
  assert.ok(archive);
  assert.equal(archive.state.match.moveNumber, 2);
  assert.deepEqual(archive.state.match.board, state.match.board);
});


test("archive restoration rejects a tampered undo-history snapshot", () => {
  const storage = makeStorage();
  assert.equal(saveGameArchive(sampleState(), null, storage), true);
  const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
  const archiveId = archives[0].id;
  archives[0].state.undoHistory[0].match.board[0] = 2;
  storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));
  assert.equal(loadGameArchive(archiveId, storage), null);
});

test("archive restoration rejects undo snapshots with a mismatched move prefix", () => {
  const storage = makeStorage();
  assert.equal(saveGameArchive(sampleState(), null, storage), true);
  const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
  const archiveId = archives[0].id;
  archives[0].state.undoHistory[0].engineMoves.push({ color: "B", vertex: "T19" });
  storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));
  assert.equal(loadGameArchive(archiveId, storage), null);
});

test("archive restoration rejects tampered turn, phase, or capture metadata", () => {
  for (const mutate of [
    (match) => { match.toPlay = match.toPlay === 1 ? 2 : 1; },
    (match) => { match.phase = "finished"; },
    (match) => { match.captures[1] += 1; },
  ]) {
    const storage = makeStorage();
    assert.equal(saveGameArchive(sampleState(), null, storage), true);
    const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
    const archiveId = archives[0].id;
    mutate(archives[0].state.match);
    storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));
    assert.equal(loadGameArchive(archiveId, storage), null);
  }
});

test("archive restoration rejects tampered repetition and scoring history", () => {
  const mutations = [
    (match) => { match.history.values.push("forged-superko-position"); },
    (match) => { match.positionHistory.push("forged-position"); },
    (match) => { match.repetition = { classification: "forged-cycle" }; },
    (match) => { match.deadStoneProposals[BLACK] = { __katagoStoredType: "Set", values: [41] }; },
    (match) => { match.agreedDeadStones.values.push(41); },
    (match) => { match.repetitionOutcomes = ["draw"]; },
    (match) => { match.refereePenaltyPolicy = "tampered-policy"; },
  ];

  for (const mutate of mutations) {
    const storage = makeStorage();
    assert.equal(saveGameArchive(sampleState(), null, storage), true);
    const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
    const archiveId = archives[0].id;
    mutate(archives[0].state.match);
    storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));
    assert.equal(loadGameArchive(archiveId, storage), null);
  }
});


test("current-game restoration accepts consecutive referee snapshots without new moves", () => {
  const initial = createMatch();
  const afterBlackWarning = issueMatchWarning(initial, BLACK, "first warning");
  const finalMatch = issueMatchWarning(afterBlackWarning, WHITE, "second warning");
  const state = {
    match: finalMatch,
    selectedDead: [],
    lastMove: null,
    engineMoves: [],
    undoHistory: [
      { match: initial, selectedDead: new Set(), lastMove: null, engineMoves: [] },
      { match: afterBlackWarning, selectedDead: new Set(), lastMove: null, engineMoves: [] },
    ],
  };

  assert.doesNotThrow(() => deserializeGameState(serializeGameState({
    version: 1,
    ...state,
  })));
});

test("archive restoration rejects undo snapshots stored out of chronological order", () => {
  const storage = makeStorage();
  const state = sampleState();
  const firstMove = state.engineMoves[0];
  const afterFirst = attemptMatchMove(createMatch(), 16, 2).game;
  const firstSnapshot = {
    match: afterFirst,
    selectedDead: new Set(),
    lastMove: 2 * 19 + 16,
    engineMoves: [firstMove],
  };
  state.undoHistory.push(firstSnapshot);
  state.undoHistory.reverse();
  assert.equal(saveGameArchive(state, null, storage), true);
  const archiveId = loadGameArchives(storage)[0].id;
  assert.equal(loadGameArchive(archiveId, storage), null);
});

test("archive restoration rejects out-of-range dead selections in undo snapshots", () => {
  const storage = makeStorage();
  const state = sampleState();
  state.undoHistory[0].selectedDead = [361];
  assert.equal(saveGameArchive(state, null, storage), true);
  const archiveId = loadGameArchives(storage)[0].id;
  assert.equal(loadGameArchive(archiveId, storage), null);
});


test("current-game restoration rejects a board that does not match its move record", () => {
  const storage = makeStorage();
  assert.equal(saveGameState(sampleState(), storage), true);
  const saved = JSON.parse(storage.getItem(GAME_STORAGE_KEY));
  saved.match.board[0] = 1;
  const raw = JSON.stringify(saved);
  storage.setItem(GAME_STORAGE_KEY, raw);

  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.game, null);
  assert.equal(restored.blocked, true);
  assert.equal(restored.reason, "invalid-data");
  assert.equal(restored.raw, raw);
  assert.equal(storage.getItem(GAME_STORAGE_KEY), raw);
});

test("current-game restoration rejects a tampered undo-history snapshot", () => {
  const storage = makeStorage();
  assert.equal(saveGameState(sampleState(), storage), true);
  const saved = JSON.parse(storage.getItem(GAME_STORAGE_KEY));
  saved.undoHistory[0].match.board[0] = 2;
  const raw = JSON.stringify(saved);
  storage.setItem(GAME_STORAGE_KEY, raw);

  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.game, null);
  assert.equal(restored.blocked, true);
  assert.equal(restored.reason, "invalid-data");
  assert.equal(restored.raw, raw);
});


function stateAfterPassesAndProposals({ resume = false } = {}) {
  let match = createMatch();
  const engineMoves = [];
  const undoHistory = [];
  for (let index = 0; index < 2; index += 1) {
    undoHistory.push({
      match,
      selectedDead: new Set(),
      lastMove: null,
      engineMoves: [...engineMoves],
    });
    const color = match.toPlay;
    match = passMatchTurn(match);
    engineMoves.push({ color: color === BLACK ? "B" : "W", vertex: "PASS" });
  }
  if (resume) {
    match = submitDeadStoneProposal(match, BLACK, []);
    match = submitDeadStoneProposal(match, WHITE, [/* deliberately empty board: no dead stones */]);
    // On an empty board identical proposals finish the game; resume is tested
    // separately below using an actual stone position.
  } else {
    match = submitDeadStoneProposal(match, BLACK, []);
    match = submitDeadStoneProposal(match, WHITE, []);
  }
  return { match, engineMoves, undoHistory, selectedDead: [], lastMove: null };
}

test("current-game restoration preserves a mutually agreed scoring result", () => {
  const storage = makeStorage();
  const state = stateAfterPassesAndProposals();
  assert.equal(state.match.phase, "finished");
  assert.equal(saveGameState(state, storage), true);
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.blocked, false);
  assert.equal(restored.game.match.phase, "finished");
  assert.deepEqual(restored.game.match.agreedDeadStones, new Set());
});

test("current-game restoration preserves a resumed scoring dispute", () => {
  const storage = makeStorage();
  let match = createMatch({ board: (() => {
    const board = Array(361).fill(0);
    board[5 * 19 + 5] = BLACK;
    board[10 * 19 + 10] = WHITE;
    return board;
  })() });
  const engineMoves = [];
  const undoHistory = [];
  for (let index = 0; index < 2; index += 1) {
    undoHistory.push({ match, selectedDead: new Set(), lastMove: null, engineMoves: [...engineMoves] });
    const color = match.toPlay;
    match = passMatchTurn(match);
    engineMoves.push({ color: color === BLACK ? "B" : "W", vertex: "PASS" });
  }
  match = submitDeadStoneProposal(match, BLACK, [5 * 19 + 5]);
  match = submitDeadStoneProposal(match, WHITE, []);
  assert.equal(match.phase, "scoring");
  match = resumeDisputedMatch(match, { toPlay: BLACK });
  const state = { match, engineMoves, undoHistory, selectedDead: [], lastMove: null };
  assert.equal(saveGameState(state, storage), true);
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.blocked, false);
  assert.equal(restored.game.match.phase, "playing");
  assert.equal(restored.game.match.toPlay, BLACK);
});

test("current-game restoration preserves referee warning metadata", () => {
  const storage = makeStorage();
  const initial = createMatch();
  const match = issueMatchWarning(initial, WHITE, "test-warning");
  const state = {
    match,
    engineMoves: [],
    undoHistory: [],
    selectedDead: [],
    lastMove: null,
  };
  assert.equal(saveGameState(state, storage), true);
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.blocked, false);
  assert.equal(restored.game.match.refereeWarnings[WHITE], 1);
  assert.equal(restored.game.match.refereeEvents.length, 1);
});

test("current-game restoration rejects a move record that differs from the referee action log", () => {
  const storage = makeStorage();
  assert.equal(saveGameState(sampleState(), storage), true);
  const saved = JSON.parse(storage.getItem(GAME_STORAGE_KEY));
  saved.engineMoves[0].vertex = "T19";
  storage.setItem(GAME_STORAGE_KEY, JSON.stringify(saved));
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.game, null);
  assert.equal(restored.blocked, true);
});

test("referee action log replays warning and scoring transitions", () => {
  const storage = makeStorage();
  const state = stateAfterPassesAndProposals();
  assert.ok(state.match.matchActions.some((action) => action.type === "dead-stones"));
  assert.equal(saveGameState(state, storage), true);
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.blocked, false);
  assert.deepEqual(restored.game.match.matchActions, state.match.matchActions);
});


test("current-game restoration validates chronological undo snapshots across scoring dispute and resume actions", () => {
  const storage = makeStorage();
  const board = Array(361).fill(0);
  board[5 * 19 + 5] = BLACK;
  board[10 * 19 + 10] = WHITE;
  let match = createMatch({ board });
  const engineMoves = [];
  const undoHistory = [];
  const snapshot = () => undoHistory.push({
    match,
    selectedDead: new Set(),
    lastMove: null,
    engineMoves: [...engineMoves],
  });

  snapshot();
  match = passMatchTurn(match);
  engineMoves.push({ color: "B", vertex: "PASS" });
  snapshot();
  match = passMatchTurn(match);
  engineMoves.push({ color: "W", vertex: "PASS" });

  snapshot();
  match = submitDeadStoneProposal(match, BLACK, [5 * 19 + 5]);
  snapshot();
  match = submitDeadStoneProposal(match, WHITE, []);
  assert.equal(match.phase, "scoring");

  snapshot();
  match = resumeDisputedMatch(match, { toPlay: BLACK });
  assert.equal(match.phase, "playing");
  assert.equal(undoHistory.length, 5);
  assert.deepEqual(
    undoHistory.map((item) => item.match.matchActions.length),
    [0, 1, 2, 3, 4],
  );
  assert.deepEqual(
    undoHistory.map((item) => item.engineMoves.length),
    [0, 1, 2, 2, 2],
  );

  const state = {
    match,
    selectedDead: [],
    lastMove: null,
    engineMoves,
    undoHistory,
  };
  assert.equal(saveGameState(state, storage), true);
  const restored = restoreGameStateSafely(storage);
  assert.equal(restored.blocked, false);
  assert.equal(restored.game.match.phase, "playing");
  assert.deepEqual(restored.game.match.matchActions, match.matchActions);
  assert.deepEqual(
    restored.game.undoHistory.map((item) => item.match.matchActions.length),
    [0, 1, 2, 3, 4],
  );
});


test("archives with identical moves but different referee histories remain distinct", () => {
  const storage = makeStorage();
  const first = sampleState();
  const second = sampleState();
  second.match = issueMatchWarning(second.match, WHITE, "distinct-referee-history");

  assert.deepEqual(first.engineMoves, second.engineMoves);
  assert.equal(saveGameArchive(first, null, storage), true);
  assert.equal(saveGameArchive(second, null, storage), true);

  const archives = loadGameArchives(storage);
  assert.equal(archives.length, 2);
  const restored = archives.map((archive) => loadGameArchive(archive.id, storage));
  assert.ok(restored.every(Boolean));
  assert.notDeepEqual(
    restored[0].state.match.matchActions,
    restored[1].state.match.matchActions,
  );
});
