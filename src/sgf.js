import {
  BOARD_SIZE, EMPTY, BLACK, WHITE, createGame, playMove, passTurn,
  pointToIndex,
} from "./game.js";

const COLOR = { B: BLACK, W: WHITE };

function syntax(message, offset) {
  return new SyntaxError(`Invalid SGF at character ${offset}: ${message}`);
}

/** Parse an FF[4]-style SGF collection into game-tree objects. */
export function parseSgfCollection(source) {
  if (typeof source !== "string") throw new TypeError("SGF source must be a string.");
  let i = 0;

  const skipWhitespace = () => {
    while (i < source.length && /\s/.test(source[i])) i += 1;
  };

  const parseValue = () => {
    if (source[i] !== "[") throw syntax("Expected '[' to begin property value", i);
    i += 1;
    let value = "";
    while (i < source.length) {
      const ch = source[i++];
      if (ch === "]") return value;
      if (ch === "\\") {
        if (i >= source.length) break;
        const escaped = source[i++];
        // FF[4]: escaped line breaks are removed; other escaped chars survive.
        if (escaped === "\r") {
          if (source[i] === "\n") i += 1;
        } else if (escaped !== "\n") value += escaped;
      } else {
        value += ch;
      }
    }
    throw syntax("Unterminated property value", i);
  };

  const parseNode = () => {
    if (source[i] !== ";") throw syntax("Expected ';' node", i);
    i += 1;
    const properties = Object.create(null);
    while (true) {
      skipWhitespace();
      const match = /^[A-Z]+/.exec(source.slice(i));
      if (!match) break;
      const id = match[0];
      i += id.length;
      skipWhitespace();
      if (source[i] !== "[") throw syntax(`Property ${id} has no value`, i);
      const values = [];
      while (source[i] === "[") values.push(parseValue());
      if (Object.hasOwn(properties, id)) properties[id].push(...values);
      else properties[id] = values;
    }
    return properties;
  };

  const parseTree = () => {
    skipWhitespace();
    if (source[i] !== "(") throw syntax("Expected '(' game tree", i);
    i += 1;
    skipWhitespace();
    const sequence = [];
    while (source[i] === ";") {
      sequence.push(parseNode());
      skipWhitespace();
    }
    if (sequence.length === 0) throw syntax("Game tree must contain at least one node", i);
    const variations = [];
    while (source[i] === "(") {
      variations.push(parseTree());
      skipWhitespace();
    }
    if (source[i] !== ")") throw syntax("Expected ')' to close game tree", i);
    i += 1;
    return { sequence, variations };
  };

  const trees = [];
  skipWhitespace();
  while (i < source.length) {
    trees.push(parseTree());
    skipWhitespace();
  }
  if (trees.length === 0) throw syntax("SGF collection is empty", i);
  return trees;
}

function one(properties, key) {
  const values = properties[key];
  if (!values) return undefined;
  if (values.length !== 1) throw new Error(`SGF property ${key} must have exactly one value.`);
  return values[0];
}

function coordinate(value, size) {
  if (value === "") return null;
  if (value.length !== 2) throw new Error(`Invalid SGF move coordinate: ${value}`);
  const x = value.charCodeAt(0) - 97;
  const y = value.charCodeAt(1) - 97;
  if (x < 0 || y < 0 || x >= size || y >= size) {
    // "tt" is the legacy pass encoding on boards up to 19x19.
    if (value === "tt" && size <= 19) return null;
    throw new RangeError(`SGF coordinate is outside the ${size}x${size} board: ${value}`);
  }
  return { x, y };
}

function buildRootGame(root, { repetitionMode = "situational-superko" } = {}) {
  const size = Number(one(root, "SZ") ?? BOARD_SIZE);
  if (size !== BOARD_SIZE) {
    throw new Error(`This rules engine supports 19x19 SGF only; received SZ[${size}].`);
  }
  const komi = Number(one(root, "KM") ?? 7.5);
  if (!Number.isFinite(komi)) throw new Error("SGF KM must be a finite number.");

  const board = Array(BOARD_SIZE * BOARD_SIZE).fill(EMPTY);
  for (const [property, color] of [["AB", BLACK], ["AW", WHITE]]) {
    for (const value of root[property] ?? []) {
      const point = coordinate(value, BOARD_SIZE);
      if (!point) throw new Error(`Invalid setup point in ${property}: ${value}`);
      const index = pointToIndex(point.x, point.y);
      if (board[index] !== EMPTY) throw new Error("Conflicting SGF root setup stones.");
      board[index] = color;
    }
  }
  for (const value of root.AE ?? []) {
    const point = coordinate(value, BOARD_SIZE);
    if (!point) throw new Error(`Invalid empty setup point: ${value}`);
    board[pointToIndex(point.x, point.y)] = EMPTY;
  }
  const player = one(root, "PL");
  const toPlay = player === undefined ? BLACK : COLOR[player];
  if (toPlay !== BLACK && toPlay !== WHITE) throw new Error(`Invalid SGF player to play: ${player}`);
  return createGame({ board, toPlay, komi, repetitionMode });
}

/**
 * Replay the main line (first variation at each branch) of one parsed SGF tree.
 * Returns the final engine state and the ordered move list.
 */
export function replaySgfMainLine(tree, options = {}) {
  if (!tree || !Array.isArray(tree.sequence) || tree.sequence.length === 0) {
    throw new TypeError("A parsed SGF game tree is required.");
  }
  const root = tree.sequence[0];
  const game = buildRootGame(root, options);
  let state = game;
  const moves = [];
  const repetitions = [];
  const snapshots = [];
  const captureSnapshots = options.captureSnapshots === true;
  const continueAfterRepetition = options.continueAfterRepetition === true;
  const pushSnapshot = (move) => {
    if (!captureSnapshots) return;
    snapshots.push({
      moveNumber: state.moveNumber,
      color: move.color,
      pass: move.pass,
      x: move.x,
      y: move.y,
      board: state.board.slice(),
      toPlay: state.toPlay,
      captures: { ...state.captures },
      phase: state.phase,
      repetition: state.repetition ? { ...state.repetition } : null,
    });
  };
  const recordRepetition = () => {
    if (state.phase !== "repetition-adjudication") return;
    repetitions.push({
      ...state.repetition,
      cycleStartMoveNumber: state.repetition.cycleStartMoveNumber,
      repeatedAtMove: state.repetition.repeatedAtMove,
      classification: state.repetition.classification?.kind ?? "unclassified-long-cycle",
    });
    // Historical SGF analysis may need to inspect the recorded continuation
    // after the first rules event. This reset is replay-only; live games stop.
    if (continueAfterRepetition) state = { ...state, phase: "playing", repetition: null };
  };

  const nodes = tree.sequence.slice(1);
  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1) {
    const node = nodes[nodeIndex];
    if (node.AB || node.AW || node.AE) {
      throw new Error("Setup properties are currently supported only in the SGF root node.");
    }
    const hasBlack = Object.hasOwn(node, "B");
    const hasWhite = Object.hasOwn(node, "W");
    if (hasBlack === hasWhite) {
      if (hasBlack) throw new Error("An SGF node cannot contain both B and W moves.");
      continue; // comments, annotations, clocks, and other metadata
    }
    const color = hasBlack ? BLACK : WHITE;
    if (state.toPlay !== color) {
      throw new Error(`SGF move ${nodeIndex + 1} has the wrong player; expected ${state.toPlay === BLACK ? "B" : "W"}.`);
    }
    const value = one(node, hasBlack ? "B" : "W");
    const point = coordinate(value, BOARD_SIZE);
    if (point === null) {
      state = passTurn(state);
      const move = { color, pass: true };
      moves.push(move);
      pushSnapshot(move);
    } else {
      state = playMove(state, point.x, point.y);
      const move = { color, pass: false, x: point.x, y: point.y };
      moves.push(move);
      pushSnapshot(move);
      recordRepetition();
    }
  }

  let mainTree = tree;
  while (mainTree.variations?.length) {
    const variation = mainTree.variations[0];
    for (const node of variation.sequence) {
      const hasBlack = Object.hasOwn(node, "B");
      const hasWhite = Object.hasOwn(node, "W");
      if (hasBlack === hasWhite) continue;
      const color = hasBlack ? BLACK : WHITE;
      if (state.toPlay !== color) throw new Error("SGF variation has an out-of-turn move.");
      const point = coordinate(one(node, hasBlack ? "B" : "W"), BOARD_SIZE);
      let move;
      if (point === null) {
        state = passTurn(state);
        move = { color, pass: true };
      } else {
        state = playMove(state, point.x, point.y);
        move = { color, pass: false, x: point.x, y: point.y };
      }
      moves.push(move);
      pushSnapshot(move);
      if (point !== null) recordRepetition();
    }
    mainTree = variation;
  }
  return captureSnapshots
    ? { game: state, moves, repetitions, snapshots }
    : { game: state, moves, repetitions };
}
