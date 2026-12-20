import { BLACK, WHITE } from "./game.js";
import { createMatch, attemptMatchMove, passMatchTurn, issueMatchWarning } from "./session.js";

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

export function inspectCurrentGameStorage(storage) {
  let raw;
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    raw = targetStorage.getItem(GAME_STORAGE_KEY);
  } catch {
    return { storageAvailable: false, rawPresent: false, parseError: false, valid: false, moveCount: null, reason: "无法读取浏览器本地存储。" };
  }
  if (raw === null) {
    return { storageAvailable: true, rawPresent: false, parseError: false, valid: false, moveCount: null, reason: "当前棋局键不存在。" };
  }
  let state;
  try {
    const rawState = JSON.parse(raw);
    state = deserializeGameState(raw);
    var archiveSourceState = rawState;
  } catch (error) {
    return { storageAvailable: true, rawPresent: true, parseError: true, valid: false, moveCount: null, reason: error.message };
  }
  const archiveCheck = validateGameArchive({ id: "current-game-diagnostic", state: archiveSourceState });
  if (!archiveCheck) {
    return { storageAvailable: true, rawPresent: true, parseError: false, valid: false, moveCount: state.engineMoves.length, reason: "当前棋局数据未通过完整规则回放或状态一致性验证。" };
  }
  return {
    storageAvailable: true,
    rawPresent: true,
    parseError: false,
    valid: true,
    moveCount: state.engineMoves.length,
    moveNumber: state.match.moveNumber,
    toPlay: state.match.toPlay,
    boardStoneCount: state.match.board.filter((stone) => stone !== 0).length,
    reason: "结构检查及完整规则回放验证通过。",
  };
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

function readRawGameArchives(storage) {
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

export function loadGameArchives(storage) {
  const archives = [];
  for (const item of readRawGameArchives(storage)) {
    const validated = validateGameArchive(item);
    if (validated) archives.push(validated);
  }
  return archives;
}

export function loadGameArchiveList(storage) {
  const rawArchives = readRawGameArchives(storage);
  const archives = [];
  for (const item of rawArchives) {
    const validated = validateGameArchive(item);
    if (validated) archives.push(validated);
  }
  return { archives, invalidCount: rawArchives.length - archives.length };
}

export function inspectGameArchiveStorage(storage) {
  let raw;
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    raw = targetStorage.getItem(GAME_ARCHIVES_KEY);
  } catch {
    return { storageAvailable: false, rawPresent: false, parseError: false, rawEntryCount: null, invalidCount: null, entries: [] };
  }
  if (raw === null) {
    return { storageAvailable: true, rawPresent: false, parseError: false, rawEntryCount: 0, invalidCount: 0, entries: [] };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { storageAvailable: true, rawPresent: true, parseError: true, rawEntryCount: null, invalidCount: null, entries: [] };
  }
  if (!Array.isArray(parsed)) {
    return { storageAvailable: true, rawPresent: true, parseError: false, rawEntryCount: null, invalidCount: null, entries: [] };
  }
  const entries = parsed.map((item, index) => {
    const moves = Array.isArray(item?.state?.engineMoves) ? item.state.engineMoves.length : null;
    const valid = Boolean(validateGameArchive(item));
    return { index: index + 1, moveCount: moves, valid };
  });
  return {
    storageAvailable: true,
    rawPresent: true,
    parseError: false,
    rawEntryCount: parsed.length,
    invalidCount: entries.filter((entry) => !entry.valid).length,
    entries,
  };
}

export function saveGameArchive(state, reviewResult = null, storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    const archives = readRawGameArchives(targetStorage);
    const moves = Array.isArray(state.engineMoves) ? state.engineMoves : [];
    const refereeActions = Array.isArray(state.refereeActions) ? state.refereeActions : [];
    const signature = JSON.stringify({ moves, refereeActions });
    const existing = archives.findIndex((item) => item.signature === signature);
    const archive = {
      id: existing >= 0 ? archives[existing].id : `game-${Date.now()}-${moves.length}-${archives.length}`,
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

function replayArchiveMoves(moves, refereeActions = []) {
  let match = createMatch();
  let actionIndex = 0;
  const applyActionsAt = (afterMoveCount) => {
    while (actionIndex < refereeActions.length &&
        refereeActions[actionIndex]?.afterMoveCount === afterMoveCount) {
      const action = refereeActions[actionIndex];
      const expected = action.event;
      if (!expected || expected.type !== "warning" ||
          ![BLACK, WHITE].includes(expected.color) ||
          typeof expected.reason !== "string" || !expected.reason.trim() ||
          expected.atMoveNumber !== match.moveNumber ||
          expected.warningIssued !== true || expected.turnForfeited !== false) {
        throw new TypeError(`Archived referee action ${actionIndex + 1} is invalid at this move boundary.`);
      }
      match = issueMatchWarning(
        match,
        expected.color,
        expected.reason,
        expected.details ?? {},
      );
      const actual = match.refereeEvents.at(-1);
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new TypeError(`Archived referee action ${actionIndex + 1} does not match the referee engine.`);
      }
      actionIndex += 1;
    }
    if (actionIndex < refereeActions.length &&
        refereeActions[actionIndex]?.afterMoveCount < afterMoveCount) {
      throw new TypeError("Archived referee actions are not in chronological order.");
    }
  };
  for (let index = 0; index < moves.length; index += 1) {
    applyActionsAt(index);
    const move = moves[index];
    const expectedColor = match.toPlay === BLACK ? "B" : "W";
    if (!move || move.color !== expectedColor ||
        typeof move.vertex !== "string") {
      throw new TypeError(`Archived move ${index + 1} has an invalid player or vertex.`);
    }
    if (move.vertex === "PASS" && !move.refereeEvent) {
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
    if (move.refereeEvent) {
      const expected = move.refereeEvent;
      if (result.accepted || !result.event ||
          result.event.type !== expected.type ||
          result.event.color !== expected.color ||
          result.event.point !== expected.point ||
          result.event.warningIssued !== expected.warningIssued ||
          result.event.turnForfeited !== expected.turnForfeited) {
        throw new TypeError(`Archived referee event ${index + 1} does not match the rules engine.`);
      }
    } else if (!result.accepted) {
      throw new TypeError(`Archived move ${index + 1} is rejected by the rules engine.`);
    }
    match = result.game;
    applyActionsAt(index + 1);
  }
  applyActionsAt(moves.length);
  if (actionIndex !== refereeActions.length) {
    throw new TypeError("Archived referee actions contain an invalid move boundary.");
  }
  return match;
}

function sameBoard(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === 361 &&
    b.length === 361 && a.every((stone, index) => stone === b[index]);
}

function validateGameArchive(archive) {
  if (!archive || typeof archive.id !== "string" || !archive.state ||
      !archive.state.match || !Array.isArray(archive.state.engineMoves)) return null;
  try {
    const state = deserializeGameState(JSON.stringify(archive.state));
    const refereeActions = Array.isArray(state.refereeActions) ? state.refereeActions : [];
    const replayedMatch = replayArchiveMoves(state.engineMoves, refereeActions);
    // Verify every match field that can be deterministically reconstructed
    // from the recorded move stream. Scoring proposals and external tournament
    // rulings are intentionally not inferred from moves and remain separate.
    if (((replayedMatch.result?.type === "forfeit" || state.match.result?.type === "forfeit") &&
        (replayedMatch.phase !== state.match.phase ||
         JSON.stringify(replayedMatch.result ?? null) !== JSON.stringify(state.match.result ?? null))) ||
        replayedMatch.moveNumber !== state.match.moveNumber ||
        replayedMatch.toPlay !== state.match.toPlay ||
        replayedMatch.komi !== state.match.komi ||
        replayedMatch.consecutivePasses !== state.match.consecutivePasses ||
        !sameBoard(replayedMatch.board, state.match.board) ||
        JSON.stringify(replayedMatch.captures) !== JSON.stringify(state.match.captures) ||
        JSON.stringify([...replayedMatch.history]) !== JSON.stringify([...state.match.history]) ||
        JSON.stringify(replayedMatch.positionHistory) !== JSON.stringify(state.match.positionHistory) ||
        JSON.stringify(replayedMatch.moveHistory) !== JSON.stringify(state.match.moveHistory) ||
        JSON.stringify(replayedMatch.repetition) !== JSON.stringify(state.match.repetition) ||
        JSON.stringify(replayedMatch.refereeWarnings) !== JSON.stringify(state.match.refereeWarnings) ||
        JSON.stringify(replayedMatch.refereeEvents) !== JSON.stringify(state.match.refereeEvents)) {
      throw new TypeError("Archived match state does not match its saved move and referee-event record.");
    }
    return { ...archive, state };
  } catch {
    return null;
  }
}

export function loadGameArchive(id, storage) {
  return loadGameArchives(storage).find((item) => item.id === id) ?? null;
}


// Inventory only this application's namespaced localStorage entries. Values are never returned.
export function inspectRelatedStorageKeys(storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    const entries = [];
    for (let index = 0; index < targetStorage.length; index += 1) {
      const key = targetStorage.key(index);
      if (typeof key !== "string" || !key.startsWith("katago-web:")) continue;
      let raw;
      try { raw = targetStorage.getItem(key); }
      catch { entries.push({ key, readable: false, characterCount: null, jsonStatus: "unreadable", recordCount: null, moveCounts: [] }); continue; }
      const entry = { key, readable: true, characterCount: typeof raw === "string" ? raw.length : 0, jsonStatus: "not-json", recordCount: null, moveCounts: [] };
      if (typeof raw === "string") {
        try {
          const parsed = JSON.parse(raw);
          entry.jsonStatus = "valid-json";
          if (Array.isArray(parsed)) {
            entry.recordCount = parsed.length;
            entry.moveCounts = parsed.map((item) => Array.isArray(item?.state?.engineMoves) ? item.state.engineMoves.length : Array.isArray(item?.engineMoves) ? item.engineMoves.length : null);
          } else if (Array.isArray(parsed?.engineMoves)) {
            entry.recordCount = 1;
            entry.moveCounts = [parsed.engineMoves.length];
          }
        } catch { entry.jsonStatus = "invalid-json"; }
      }
      entries.push(entry);
    }
    return { storageAvailable: true, entries };
  } catch { return { storageAvailable: false, entries: [] }; }
}
