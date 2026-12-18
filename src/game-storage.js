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

/**
 * Create a portable snapshot for moving a saved game between different
 * browser origins. Undo history and cached analysis are omitted; the original
 * review request ID and exact snapshot key are retained for GET-only recovery.
 */
export function createPreviewTransferPayload(state) {
  if (!state || typeof state !== "object") throw new TypeError("Game state is required.");
  return serializeGameState({
    version: 1,
    ...state,
    undoHistory: [],
    reviewResult: null,
    reviewedMovesKey: null,
  });
}

export function validatePreviewTransferPayload(raw) {
  if (typeof raw !== "string" || raw.length > 2_000_000) {
    throw new TypeError("Preview transfer data is missing or too large.");
  }
  return deserializeGameState(raw);
}
