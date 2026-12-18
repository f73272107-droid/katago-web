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
    const signature = JSON.stringify(moves);
    const existing = archives.findIndex((item) => item.signature === signature);
    const archive = {
      id: existing >= 0 ? archives[existing].id : `game-${Date.now()}-${moves.length}`,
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

export function loadGameArchive(id, storage) {
  const archive = loadGameArchives(storage).find((item) => item.id === id);
  if (!archive) return null;
  try {
    return {
      ...archive,
      state: deserializeGameState(JSON.stringify(archive.state)),
    };
  } catch {
    return null;
  }
}
