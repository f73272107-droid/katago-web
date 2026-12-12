const COORDINATES = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function parseCollection(source) {
  let index = 0;
  const trees = [];
  const skip = () => { while (/\\s/.test(source[index] || "")) index += 1; };
  const readValue = () => {
    if (source[index] !== "[") throw new Error(`Expected '[' at SGF offset ${index}`);
    index += 1;
    let value = "";
    while (index < source.length) {
      const char = source[index++];
      if (char === "]") return value;
      if (char === "\\\\") {
        if (index < source.length) {
          const escaped = source[index++];
          if (escaped === "\\r") {
            if (source[index] === "\\n") index += 1;
          } else if (escaped !== "\\n") value += escaped;
        }
      } else value += char;
    }
    throw new Error("Unterminated SGF property value");
  };
  const readTree = () => {
    skip();
    if (source[index++] !== "(") throw new Error(`Expected '(' at SGF offset ${index - 1}`);
    skip();
    if (source[index++] !== ";") throw new Error("SGF game tree must begin with a node");
    const nodes = [];
    const variations = [];
    while (index < source.length) {
      skip();
      if (source[index] === ";") {
        index += 1;
        const properties = {};
        while (index < source.length) {
          skip();
          const match = source.slice(index).match(/^([A-Z]+)(?=\\s*\\[)/);
          if (!match) break;
          const name = match[1];
          index += name.length;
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

function mainLine(tree) {
  const nodes = [...tree.nodes];
  let branch = tree;
  while (branch.variations.length) {
    branch = branch.variations[0];
    nodes.push(...branch.nodes);
  }
  return nodes;
}

function expandSetupValue(value, size) {
  const [start, end] = value.split(":");
  const decode = (coord) => {
    if (!coord || coord.length !== 2) throw new Error(`Invalid setup coordinate: ${value}`);
    const x = COORDINATES.indexOf(coord[0]);
    const y = COORDINATES.indexOf(coord[1]);
    if (x < 0 || y < 0 || x >= size || y >= size) throw new Error(`Setup coordinate out of bounds: ${coord}`);
    return { x, y };
  };
  const a = decode(start);
  const b = decode(end || start);
  const points = [];
  for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y += 1) {
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x += 1) points.push(y * size + x);
  }
  return points;
}

export function parseSgfMoves(sgf) {
  const tree = parseCollection(sgf)[0];
  const nodes = mainLine(tree);
  const root = nodes[0] || {};
  const size = Number(root.SZ?.[0] || 19);
  if (!Number.isInteger(size) || size < 2 || size > 52) throw new Error("Unsupported board size");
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
  return { size, moves, nodes, root };
}

export function replaySgf(sgf, options = {}) {
  const { size, moves, nodes, root } = parseSgfMoves(sgf);
  const stopOnError = options.stopOnError === true;
  const board = Array(size * size).fill(".");
  const errors = [];
  const setupEvents = [];
  const neighbors = (point) => {
    const x = point % size;
    const y = Math.floor(point / size);
    return [x > 0 ? point - 1 : -1, x + 1 < size ? point + 1 : -1,
      y > 0 ? point - size : -1, y + 1 < size ? point + size : -1].filter((p) => p >= 0);
  };
  const coordOf = (point) => COORDINATES[point % size] + COORDINATES[Math.floor(point / size)];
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
        for (const point of expandSetupValue(value, size)) assignments.push({ point, color, property });
      }
    }
    for (const item of assignments) board[item.point] = item.color;
    if (assignments.length) setupEvents.push({ nodeIndex, points: assignments.map(({ point, color, property }) => ({ coord: coordOf(point), color, property })) });
  };

  for (const property of ["AE", "AB", "AW"]) {
    if (root[property]) applySetup({ [property]: root[property] }, 0);
  }
  let nextColor = root.PL?.[0] === "W" ? "W" : "B";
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
      if (node.PL?.[0] === "B" || node.PL?.[0] === "W") nextColor = node.PL[0];
      continue;
    }
    moveNumber += 1;
    const color = node.B ? "B" : "W";
    const coord = node[color][0];
    const moveErrors = [];
    if (color !== nextColor) moveErrors.push({ move: moveNumber, node: nodeIndex, type: "turn-order", expected: nextColor, actual: color });
    const captured = [];
    let pass = coord === "" || (coord === "tt" && size <= 19);
    let point = -1;
    if (!pass) {
      if (coord.length !== 2) moveErrors.push({ move: moveNumber, node: nodeIndex, type: "invalid-coordinate", coord });
      else {
        const x = COORDINATES.indexOf(coord[0]), y = COORDINATES.indexOf(coord[1]);
        if (x < 0 || y < 0 || x >= size || y >= size) moveErrors.push({ move: moveNumber, node: nodeIndex, type: "out-of-bounds", coord });
        else point = y * size + x;
      }
    }
    if (point >= 0 && !moveErrors.some((e) => e.type === "out-of-bounds" || e.type === "invalid-coordinate")) {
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
  return { size, moveCount: replayedMoves.length, errors, moves: replayedMoves, snapshots, repeats,
    setupEvents, selectedVariation: "first", stoppedOnError: stopped, finalNextColor: nextColor };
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
