import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, attemptMatchMove, issueMatchWarning, BLACK, WHITE } from "../src/session.js";
import {
  GAME_STORAGE_KEY,
  serializeGameState,
  deserializeGameState,
  saveGameState,
  loadGameState,
  GAME_ARCHIVES_KEY,
  loadGameArchives,
  loadGameArchiveList,
  saveGameArchive,
  loadGameArchive,
  inspectRelatedStorageKeys,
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
  match.deadStoneProposals = { 1: new Set([41]), 2: null };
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

test("invalid archives are filtered from the list when their board does not match the move record", () => {
  const storage = makeStorage();
  const state = sampleState();
  assert.equal(saveGameArchive(state, null, storage), true);
  const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
  const archiveId = archives[0].id;

  // Corrupt the replay-derived board while keeping the archive record in storage.
  archives[0].state.match.board = Array(361).fill(0);
  storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));

  assert.deepEqual(loadGameArchives(storage), []);
  assert.deepEqual(loadGameArchiveList(storage), { archives: [], invalidCount: 1 });
  assert.equal(loadGameArchive(archiveId, storage), null);
  assert.equal(JSON.parse(storage.getItem(GAME_ARCHIVES_KEY)).length, 1);
});

test("archive restoration rejects tampered replay-derived match state", () => {
  const corruptions = [
    (match) => { match.toPlay = match.toPlay === BLACK ? 2 : BLACK; },
    (match) => { match.captures[BLACK] += 1; },
    (match) => { match.consecutivePasses += 1; },
    (match) => { match.positionHistory[0] = "corrupted-position"; },
    (match) => { match.moveHistory[0].point += 1; },
  ];

  for (const corrupt of corruptions) {
    const storage = makeStorage();
    assert.equal(saveGameArchive(sampleState(), null, storage), true);
    const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
    const archiveId = archives[0].id;
    corrupt(archives[0].state.match);
    storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));
    assert.equal(loadGameArchive(archiveId, storage), null);
  }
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

test("archive storage write failures are reported without throwing", () => {
  const blockedStorage = {
    getItem() { return null; },
    setItem() { throw new Error("storage disabled"); },
  };
  assert.equal(saveGameArchive(sampleState(), null, blockedStorage), false);
});

test("archive replay preserves a referee penalty instead of converting it to a pass", () => {
  const storage = makeStorage();
  let match = createMatch();
  const engineMoves = [];
  const columns = "ABCDEFGHJKLMNOPQRST";
  const play = (x, y) => {
    const color = match.toPlay === BLACK ? "B" : "W";
    const result = attemptMatchMove(match, x, y);
    assert.equal(result.accepted, true);
    match = result.game;
    engineMoves.push({
      color,
      vertex: columns[x] + String(19 - y),
    });
  };

  // Build the ko shape through ordinary legal moves from an empty board.
  play(0, 1); play(1, 1);
  play(2, 1); play(0, 2);
  play(1, 0); play(2, 2);
  play(10, 10); play(1, 3);
  play(1, 2); // Black captures at B17.
  const recapture = attemptMatchMove(match, 1, 1);
  assert.equal(recapture.accepted, false);
  engineMoves.push({
    color: "W",
    vertex: "B18",
    refereeEvent: { ...recapture.event },
  });
  match = recapture.game;

  const state = {
    match, selectedDead: [], lastMove: null, undoHistory: [], engineMoves,
  };
  assert.equal(saveGameArchive(state, null, storage), true);
  const restored = loadGameArchive(loadGameArchives(storage)[0].id, storage);
  assert.ok(restored);
  assert.equal(restored.state.match.refereeWarnings[2], 1);
  assert.equal(restored.state.match.refereeEvents.length, 1);
  assert.equal(restored.state.match.refereeEvents[0].type, "immediate-ko-recapture");
  assert.equal(restored.state.match.toPlay, 1);
});


test("archive restoration replays independent referee warnings in event order", () => {
  const storage = makeStorage();
  const state = sampleState();
  state.refereeActions = [];
  state.match = issueMatchWarning(state.match, WHITE, "first manual warning", { source: "test-a" });
  state.refereeActions.push({
    afterMoveCount: state.engineMoves.length,
    event: { ...state.match.refereeEvents.at(-1) },
  });
  state.match = issueMatchWarning(state.match, WHITE, "second manual warning", { source: "test-b" });
  state.refereeActions.push({
    afterMoveCount: state.engineMoves.length,
    event: { ...state.match.refereeEvents.at(-1) },
  });

  assert.equal(state.match.phase, "finished");
  assert.equal(state.match.result.type, "forfeit");
  assert.equal(saveGameArchive(state, null, storage), true);
  const restored = loadGameArchive(loadGameArchives(storage)[0].id, storage);
  assert.ok(restored);
  assert.deepEqual(restored.state.refereeActions, state.refereeActions);
  assert.deepEqual(restored.state.match.refereeEvents, state.match.refereeEvents);
  assert.deepEqual(restored.state.match.refereeWarnings, state.match.refereeWarnings);
  assert.deepEqual(restored.state.match.result, state.match.result);
});

test("archive identity includes independent referee actions, not only board moves", () => {
  const storage = makeStorage();
  const first = sampleState();
  const second = sampleState();
  first.refereeActions = [];
  second.refereeActions = [];
  second.match = issueMatchWarning(second.match, BLACK, "manual warning", { source: "test" });
  second.refereeActions.push({
    afterMoveCount: second.engineMoves.length,
    event: { ...second.match.refereeEvents.at(-1) },
  });

  assert.equal(saveGameArchive(first, null, storage), true);
  assert.equal(saveGameArchive(second, null, storage), true);
  const archives = loadGameArchives(storage);
  assert.equal(archives.length, 2);
  assert.notEqual(archives[0].id, archives[1].id);
});

test("archive restoration rejects a tampered independent referee action", () => {
  const storage = makeStorage();
  const state = sampleState();
  state.refereeActions = [];
  state.match = issueMatchWarning(state.match, BLACK, "manual warning", { source: "test" });
  state.refereeActions.push({
    afterMoveCount: state.engineMoves.length,
    event: { ...state.match.refereeEvents.at(-1) },
  });
  assert.equal(saveGameArchive(state, null, storage), true);
  const archives = JSON.parse(storage.getItem(GAME_ARCHIVES_KEY));
  const archiveId = archives[0].id;
  archives[0].state.refereeActions[0].event.reason = "tampered warning";
  storage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives));
  assert.equal(loadGameArchive(archiveId, storage), null);
});


test("related storage inventory lists only namespaced keys and never exposes values", () => {
  const values = new Map([
    ["katago-web:current-game:v1", JSON.stringify({ engineMoves: [{}, {}] })],
    ["katago-web:game-archives:v1", JSON.stringify([{ state: { engineMoves: [{}, {}, {}] } }, { state: { engineMoves: [] } }])],
    ["unrelated:private-data", "do not inspect"],
    ["katago-web:legacy-backup", "{broken"],
  ]);
  const storage = { get length() { return values.size; }, key(index) { return [...values.keys()][index] ?? null; }, getItem(key) { return values.get(key) ?? null; }, setItem(key, value) { values.set(key, String(value)); } };
  const before = JSON.stringify([...values.entries()]);
  const report = inspectRelatedStorageKeys(storage);
  assert.equal(report.storageAvailable, true);
  assert.deepEqual(report.entries.map((entry) => entry.key), ["katago-web:current-game:v1", "katago-web:game-archives:v1", "katago-web:legacy-backup"]);
  assert.deepEqual(report.entries[0].moveCounts, [2]);
  assert.deepEqual(report.entries[1].moveCounts, [3, 0]);
  assert.equal(report.entries[2].jsonStatus, "invalid-json");
  assert.equal(JSON.stringify([...values.entries()]), before);
  assert.equal(JSON.stringify(report).includes("do not inspect"), false);
  assert.equal(JSON.stringify(report).includes("private-data"), false);
});

test("related storage inventory reports unavailable storage without throwing", () => {
  assert.deepEqual(inspectRelatedStorageKeys({ get length() { throw new Error("blocked"); } }), { storageAvailable: false, entries: [] });
});
