const COORDINATES = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function parseCollection(source) {
  let index = 0;
  const trees = [];
  const skip = () => { while (/\s/.test(source[index] || "")) index += 1; };
  const readValue = () => {
    if (source[index] !== "[") throw new Error(`Expected '[' at SGF offset ${index}`);
    index += 1;
    let value = "";
    while (index < source.length) {
      const char = source[index++];
      if (char === "]") return value;
      if (char === "\\") {
        if (index < source.length) {
          const escaped = source[index++];
          if (escaped === "\r") {
            if (source[index] === "\n") index += 1;
          } else if (escaped !== "\n") value += escaped;
        }
      } else value += char;
    }
    throw new Error("Unterminated SGF property value");
  };
  const readTree = () => {
    skip();
    if (source[index++] !== "(") throw new Error(`Expected '(' at SGF offset ${index - 1}`);
    skip();
    if (source[index] !== ";") throw new Error("SGF game tree must begin with a node");
    const nodes = [];
    const variations = [];
    while (index < source.length) {
      skip();
      if (source[index] === ";") {
        index += 1;
        const properties = {};
        while (index < source.length) {
          skip();
          const match = source.slice(index).match(/^([A-Za-z]+)(?=\s*\[)/);
          if (!match) break;
          const name = match[1].replace(/[a-z]/g, "");
          if (!name) throw new Error(`Invalid SGF property identifier at offset ${index}`);
          index += match[1].length;
          const values = [];
          skip();
          while (source[index] === "[") {
            values.push(readValue());
            skip();
          }
          properties[name] = (properties[name] || []).concat(values);
        }
        nodes.push(properties);
      } else if (source[index] === "(") {
        variations.push(readTree());
      } else if (source[index] === ")") {
        index += 1;
        return { nodes, variations };
      } else if (index >= source.length) break;
      else throw new Error(`Unexpected SGF token at offset ${index}`);
    }
    throw new Error("Unterminated SGF game tree");
  };
  while (index < source.length) {
    skip();
    if (index >= source.length) break;
    trees.push(readTree());
  }
  if (!trees.length) throw new Error("No SGF game tree found");
  return trees;
}

function mainLine(tree, variationPath = []) {
  const nodes = [...tree.nodes];
  let branch = tree;
  let depth = 0;
  while (branch.variations.length) {
    const selected = variationPath[depth] ?? 0;
    if (!Number.isInteger(selected) || selected < 0 || selected >= branch.variations.length) throw new Error(`Variation index ${selected} is out of range at depth ${depth}`);
    branch = branch.variations[selected];
    nodes.push(...branch.nodes);
    depth += 1;
  }
  if (depth < variationPath.length) throw new Error("Variation path continues beyond available branches");
  return nodes;
}

function normalizePlayer(value) {
  if (["B", "1", "Black"].includes(value)) return "B";
  if (["W", "2", "White"].includes(value)) return "W";
  return null;
}

function expandSetupValue(value, width, height) {
  const [start, end] = value.split(":");
  const decode = (coord) => {
    if (!coord || coord.length !== 2) throw new Error(`Invalid setup coordinate: ${value}`);
    const x = COORDINATES.indexOf(coord[0]);
    const y = COORDINATES.indexOf(coord[1]);
    if (x < 0 || y < 0 || x >= width || y >= height) throw new Error(`Setup coordinate out of bounds: ${coord}`);
    return { x, y };
  };
  const a = decode(start);
  const b = decode(end || start);
  const points = [];
  for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y += 1) {
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x += 1) points.push(y * width + x);
  }
  return points;
}

export function parseSgfMoves(sgf, options = {}) {
  const trees = parseCollection(sgf);
  const gameIndex = options.gameIndex ?? 0;
  if (!Number.isInteger(gameIndex) || gameIndex < 0 || gameIndex >= trees.length) throw new Error(`Game index ${gameIndex} is out of range`);
  const tree = trees[gameIndex];
  const nodes = mainLine(tree, options.variationPath || []);
  const root = nodes[0] || {};
  if (root.GM?.[0] && root.GM[0] !== "1") throw new Error(`Unsupported SGF game type: ${root.GM[0]}`);
  const sizeValue = root.SZ?.[0] || "19";
  const sizeMatch = sizeValue.match(/^(\d+)(?::(\d+))?$/);
  if (!sizeMatch) throw new Error(`Invalid SGF board size: ${sizeValue}`);
  const width = Number(sizeMatch[1]);
  const height = Number(sizeMatch[2] || sizeMatch[1]);
  if (width < 2 || height < 2 || width > 52 || height > 52) throw new Error("Unsupported board size");
  const moves = [];
  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1) {
    const node = nodes[nodeIndex];
    if (node.B && node.W) throw new Error(`Node ${nodeIndex} contains both B and W moves`);
    if (node.B || node.W) {
      const color = node.B ? "B" : "W";
      const coord = node[color][0];
      if (node[color].length !== 1) throw new Error(`Node ${nodeIndex} has multiple move values`);
      moves.push({ color, coord, nodeIndex });
    }
  }
  return { size: width, width, height, moves, nodes, root, gameIndex, selectedVariationPath: options.variationPath || [] };
}

export function replaySgf(sgf, options = {}) {
  const { size, width, height, moves, nodes, root, gameIndex, selectedVariationPath } = parseSgfMoves(sgf, options);
  const stopOnError = options.stopOnError === true;
  const board = Array(width * height).fill(".");
  const errors = [];
  const setupEvents = [];
  const neighbors = (point) => {
    const x = point % width;
    const y = Math.floor(point / width);
    return [x > 0 ? point - 1 : -1, x + 1 < width ? point + 1 : -1,
      y > 0 ? point - width : -1, y + 1 < height ? point + width : -1].filter((p) => p >= 0);
  };
  const coordOf = (point) => COORDINATES[point % width] + COORDINATES[Math.floor(point / width)];
  const groupAt = (start) => {
    const color = board[start];
    const stack = [start], stones = new Set([start]), liberties = new Set();
    while (stack.length) {
      const point = stack.pop();
      for (const next of neighbors(point)) {
        if (board[next] === ".") liberties.add(next);
        else if (board[next] === color && !stones.has(next)) { stones.add(next); stack.push(next); }
      }
    }
    return { stones, liberties };
  };
  const report = (error) => {
    errors.push(error);
    return !stopOnError;
  };
  const applySetup = (node, nodeIndex) => {
    const assignments = [];
    for (const [property, color] of [["AE", "."], ["AB", "B"], ["AW", "W"]]) {
      for (const value of node[property] || []) {
        for (const point of expandSetupValue(value, width, height)) assignments.push({ point, color, property });
      }
    }
    for (const item of assignments) board[item.point] = item.color;
    if (assignments.length) setupEvents.push({ nodeIndex, points: assignments.map(({ point, color, property }) => ({ coord: coordOf(point), color, property })) });
  };

  for (const property of ["AE", "AB", "AW"]) {
    if (root[property]) applySetup({ [property]: root[property] }, 0);
  }
  let nextColor = normalizePlayer(root.PL?.[0]) || "B";
  const snapshots = [board.join("")];
  const replayedMoves = [];
  let moveNumber = 0;
  let stopped = false;

  for (let nodeIndex = 0; nodeIndex < nodes.length && !stopped; nodeIndex += 1) {
    const node = nodes[nodeIndex];
    if (nodeIndex > 0 && (node.AE || node.AB || node.AW)) {
      applySetup(node, nodeIndex);
      snapshots[snapshots.length - 1] = board.join("");
    }
    const hasMove = Boolean(node.B || node.W);
    if (!hasMove) {
      if (normalizePlayer(node.PL?.[0])) nextColor = normalizePlayer(node.PL[0]);
      continue;
    }
    moveNumber += 1;
    const color = node.B ? "B" : "W";
    const coord = node[color][0];
    const moveErrors = [];
    if (color !== nextColor) moveErrors.push({ move: moveNumber, node: nodeIndex, type: "turn-order", expected: nextColor, actual: color });
    const captured = [];
    const formatVersion = Number(root.FF?.[0] || 3);
    let pass = coord === "" || (coord === "tt" && formatVersion <= 3 && width <= 19 && height <= 19);
    let point = -1;
    if (!pass) {
      if (coord.length !== 2) moveErrors.push({ move: moveNumber, node: nodeIndex, type: "invalid-coordinate", coord });
      else {
        const x = COORDINATES.indexOf(coord[0]), y = COORDINATES.indexOf(coord[1]);
        if (x < 0 || y < 0 || x >= width || y >= height) moveErrors.push({ move: moveNumber, node: nodeIndex, type: "out-of-bounds", coord });
        else point = y * width + x;
      }
    }
    if (point >= 0 && !moveErrors.some((e) => ["out-of-bounds", "invalid-coordinate", "turn-order"].includes(e.type))) {
      if (board[point] !== ".") moveErrors.push({ move: moveNumber, node: nodeIndex, type: "occupied-point", coord, occupant: board[point] });
      else {
        const before = board.slice();
        board[point] = color;
        for (const next of neighbors(point)) {
          if (board[next] !== "." && board[next] !== color) {
            const group = groupAt(next);
            if (group.liberties.size === 0) for (const stone of group.stones) {
              board[stone] = ".";
              captured.push(coordOf(stone));
            }
          }
        }
        if (groupAt(point).liberties.size === 0) {
          board.splice(0, board.length, ...before);
          captured.length = 0;
          moveErrors.push({ move: moveNumber, node: nodeIndex, type: "suicide", coord });
        }
      }
    }
    for (const error of moveErrors) if (!report(error)) { stopped = true; break; }
    replayedMoves.push({ move: moveNumber, node: nodeIndex, color, coord, pass, captured, legal: moveErrors.length === 0 });
    if (!moveErrors.length) nextColor = color === "B" ? "W" : "B";
    if (normalizePlayer(node.PL?.[0])) nextColor = normalizePlayer(node.PL[0]);
    snapshots.push(board.join(""));
  }

  const firstSeen = new Map([[snapshots[0], 0]]);
  const repeats = [];
  for (let number = 1; number < snapshots.length; number += 1) {
    const state = snapshots[number];
    if (firstSeen.has(state)) {
      const priorMove = firstSeen.get(state);
      repeats.push({ priorMove, repeatAtMove: number, period: number - priorMove });
    } else firstSeen.set(state, number);
  }
  return { size, width, height, gameIndex, moveCount: replayedMoves.length, errors, moves: replayedMoves, snapshots, repeats,
    setupEvents, selectedVariation: selectedVariationPath.length ? selectedVariationPath : "first", stoppedOnError: stopped, finalNextColor: nextColor };
}

export function changedCoordinatesBetween(snapshots, fromMove, toMove, size) {
  const before = snapshots[fromMove], after = snapshots[toMove];
  if (!before || !after || before.length !== after.length) throw new Error("Snapshot index out of range");
  const changed = [];
  for (let point = 0; point < before.length; point += 1) if (before[point] !== after[point]) {
    changed.push(COORDINATES[point % size] + COORDINATES[Math.floor(point / size)]);
  }
  return changed;
}
