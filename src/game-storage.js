import { BLACK, WHITE } from "./game.js";
import { createMatch, attemptMatchMove, passMatchTurn, replayMatchActions } from "./session.js";

export const GAME_STORAGE_KEY = "katago-web:current-game:v1";

function reviveSet(key, value) {
  if (value && typeof value === "object" && value.__katagoStoredType === "Set" &&
      Array.isArray(value.values)) {
    return new Set(value.values);
  }
  return value;
}

export function serializeGameState(state) {
  return JSON.stringify(state, (_key, value) =>
    value instanceof Set
      ? { __katagoStoredType: "Set", values: [...value] }
      : value
  );
}

export function deserializeGameState(raw) {
  const saved = JSON.parse(raw, reviveSet);
  if (!saved || saved.version !== 1 || !saved.match ||
      !Array.isArray(saved.match.board) || saved.match.board.length !== 361 ||
      saved.match.board.some((stone) => ![0, 1, 2].includes(stone)) ||
      ![1, 2].includes(saved.match.toPlay) ||
      !Array.isArray(saved.engineMoves) ||
      !Array.isArray(saved.undoHistory) ||
      !Array.isArray(saved.selectedDead)) {
    throw new TypeError("Saved Go game data is invalid.");
  }
  if (!validateCurrentGameState(saved)) {
    throw new TypeError("Saved Go game state does not match its move and undo history.");
  }
  return saved;
}

export function saveGameState(state, storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    targetStorage.setItem(GAME_STORAGE_KEY, serializeGameState({
      version: 1,
      ...state,
    }));
    return true;
  } catch {
    return false;
  }
}

export function loadGameState(storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    const raw = targetStorage.getItem(GAME_STORAGE_KEY);
    return raw ? deserializeGameState(raw) : null;
  } catch {
    return null;
  }
}

export function restoreGameStateSafely(storage) {
  let targetStorage;
  let raw = null;
  try {
    targetStorage = storage ?? globalThis.localStorage;
    raw = targetStorage.getItem(GAME_STORAGE_KEY);
  } catch {
    return { game: null, blocked: true, reason: "storage-unavailable", raw: null };
  }
  if (!raw) return { game: null, blocked: false, reason: "empty", raw: null };
  try {
    return { game: deserializeGameState(raw), blocked: false, reason: "restored", raw };
  } catch {
    return { game: null, blocked: true, reason: "invalid-data", raw };
  }
}


export const GAME_ARCHIVES_KEY = "katago-web:game-archives:v1";

export function loadGameArchives(storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    const raw = targetStorage.getItem(GAME_ARCHIVES_KEY);
    if (!raw) return [];
    const archives = JSON.parse(raw);
    return Array.isArray(archives) ? archives.filter((item) =>
      item && typeof item.id === "string" && item.state &&
      item.state.match && Array.isArray(item.state.engineMoves)
    ) : [];
  } catch {
    return [];
  }
}

export function saveGameArchive(state, reviewResult = null, storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    const archives = loadGameArchives(targetStorage);
    const moves = Array.isArray(state.engineMoves) ? state.engineMoves : [];
    // A move sequence alone is not a complete game identity: referee warnings,
    // scoring proposals, and dispute resumptions can differ without adding moves.
    const signature = JSON.stringify({
      moves,
      matchInitial: state.match?.matchInitial ?? null,
      matchActions: state.match?.matchActions ?? null,
    });
    const existing = archives.findIndex((item) => item.signature === signature);
    let archiveId = existing >= 0 ? archives[existing].id : `game-${Date.now()}-${moves.length}`;
    while (existing < 0 && archives.some((item) => item.id === archiveId)) {
      archiveId += "-copy";
    }
    const archive = {
      id: archiveId,
      signature,
      savedAt: new Date().toISOString(),
      moveCount: moves.length,
      state: JSON.parse(serializeGameState({ version: 1, ...state })),
      reviewResult,
    };
    if (existing >= 0) archives.splice(existing, 1);
    archives.unshift(archive);
    targetStorage.setItem(GAME_ARCHIVES_KEY, JSON.stringify(archives.slice(0, 20)));
    return true;
  } catch {
    return false;
  }
}

function replayArchiveMoves(moves) {
  let match = createMatch();
  for (let index = 0; index < moves.length; index += 1) {
    const move = moves[index];
    const expectedColor = match.toPlay === BLACK ? "B" : "W";
    if (!move || move.color !== expectedColor ||
        typeof move.vertex !== "string") {
      throw new TypeError(`Archived move ${index + 1} has an invalid player or vertex.`);
    }
    if (move.vertex === "PASS") {
      match = passMatchTurn(match);
      continue;
    }
    const columns = "ABCDEFGHJKLMNOPQRST";
    const found = /^([A-HJ-T])(\d{1,2})$/.exec(move.vertex);
    if (!found) throw new TypeError(`Archived move ${index + 1} has an invalid vertex.`);
    const x = columns.indexOf(found[1]);
    const y = 19 - Number(found[2]);
    if (x < 0 || y < 0 || y >= 19) {
      throw new TypeError(`Archived move ${index + 1} is outside the board.`);
    }
    const result = attemptMatchMove(match, x, y);
    if (!result.accepted) {
      throw new TypeError(`Archived move ${index + 1} is rejected by the rules engine.`);
    }
    match = result.game;
  }
  return match;
}

function sameBoard(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === 361 &&
    b.length === 361 && a.every((stone, index) => stone === b[index]);
}

function deriveEngineMovesFromActions(actions, initial) {
  const columns = "ABCDEFGHJKLMNOPQRST";
  let toPlay = initial.toPlay ?? BLACK;
  const moves = [];
  for (const action of actions) {
    if (action.type !== "move" && action.type !== "pass") continue;
    let vertex = "PASS";
    if (action.type === "move" && !action.penalized) {
      if (!Number.isInteger(action.x) || !Number.isInteger(action.y) ||
          action.x < 0 || action.x >= 19 || action.y < 0 || action.y >= 19) {
        throw new TypeError("Match action contains an invalid board coordinate.");
      }
      vertex = columns[action.x] + (19 - action.y);
    }
    moves.push({ color: toPlay === BLACK ? "B" : "W", vertex });
    toPlay = toPlay === BLACK ? WHITE : BLACK;
  }
  return moves;
}

function replaySavedMatch(savedMatch, moves) {
  if (Array.isArray(savedMatch.matchActions) && savedMatch.matchInitial) {
    const derivedMoves = deriveEngineMovesFromActions(savedMatch.matchActions, savedMatch.matchInitial);
    if (JSON.stringify(derivedMoves) !== JSON.stringify(moves)) {
      throw new TypeError("Match action log does not match the saved SGF/KataGo move record.");
    }
    return replayMatchActions(savedMatch.matchActions, savedMatch.matchInitial);
  }
  return replayArchiveMoves(moves);
}

function canonicalMatchValue(value) {
  if (value instanceof Set) {
    const values = [...value].map(canonicalMatchValue);
    values.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return { __storedType: "Set", values };
  }
  if (Array.isArray(value)) return value.map(canonicalMatchValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [
      key,
      canonicalMatchValue(value[key]),
    ]));
  }
  return value;
}

function sameReplayedMatch(replayedMatch, savedMatch) {
  // Compare the entire referee-aware match, not only the board and visible
  // metadata. Repetition history, scoring proposals, and position history
  // can all change future legal moves or the final result.
  return JSON.stringify(canonicalMatchValue(replayedMatch)) ===
    JSON.stringify(canonicalMatchValue(savedMatch));
}

function validateUndoHistory(state) {
  if (!Array.isArray(state.undoHistory)) return false;
  let previousPrefixLength = -1;
  let previousActionLength = -1;
  const finalActions = state.match?.matchActions;
  for (const snapshot of state.undoHistory) {
    if (!snapshot || !snapshot.match ||
        !Array.isArray(snapshot.engineMoves) ||
        !Array.isArray(snapshot.selectedDead) &&
          !(snapshot.selectedDead instanceof Set) ||
        !(snapshot.lastMove === null ||
          Number.isInteger(snapshot.lastMove) && snapshot.lastMove >= 0 &&
          snapshot.lastMove < 361)) return false;
    const selectedDead = [...snapshot.selectedDead];
    if (selectedDead.some((index) =>
      !Number.isInteger(index) || index < 0 || index >= 361
    )) return false;
    const prefixLength = snapshot.engineMoves.length;
    if (prefixLength < previousPrefixLength ||
        prefixLength > state.engineMoves.length ||
        JSON.stringify(snapshot.engineMoves) !==
          JSON.stringify(state.engineMoves.slice(0, prefixLength))) return false;
    previousPrefixLength = prefixLength;

    // Referee/scoring actions can change a match without adding an SGF/KataGo move.
    // Validate their chronological prefix independently from the move-record prefix.
    if (Array.isArray(finalActions)) {
      const snapshotActions = snapshot.match.matchActions;
      if (!Array.isArray(snapshotActions) ||
          snapshotActions.length < previousActionLength ||
          snapshotActions.length > finalActions.length ||
          JSON.stringify(snapshotActions) !==
            JSON.stringify(finalActions.slice(0, snapshotActions.length))) return false;
      previousActionLength = snapshotActions.length;
    }
    try {
      const replayed = replaySavedMatch(snapshot.match, snapshot.engineMoves);
      if (!sameReplayedMatch(replayed, snapshot.match)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function validateCurrentGameState(state) {
  if (state.selectedDead.some((index) =>
    !Number.isInteger(index) || index < 0 || index >= 361
  )) return false;
  if (!(state.lastMove === null || state.lastMove === undefined ||
      Number.isInteger(state.lastMove) && state.lastMove >= 0 &&
      state.lastMove < 361)) return false;
  try {
    const replayedMatch = replaySavedMatch(state.match, state.engineMoves);
    return sameReplayedMatch(replayedMatch, state.match) &&
      validateUndoHistory(state);
  } catch {
    return false;
  }
}

export function loadGameArchive(id, storage) {
  const archive = loadGameArchives(storage).find((item) => item.id === id);
  if (!archive) return null;
  try {
    const state = deserializeGameState(JSON.stringify(archive.state));
    const replayedMatch = replaySavedMatch(state.match, state.engineMoves);
    if (!sameReplayedMatch(replayedMatch, state.match)) {
      throw new TypeError("Archived match state does not match its saved move record.");
    }
    if (!validateUndoHistory(state)) {
      throw new TypeError("Archived undo history does not match its saved move record.");
    }
    return { ...archive, state };
  } catch {
    return null;
  }
}
