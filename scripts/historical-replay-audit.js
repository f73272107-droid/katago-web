export function parseSgfMoves(sgf) {
  const sizeMatch = sgf.match(/SZ\\[(\\d+)\\]/);
  const size = sizeMatch ? Number(sizeMatch[1]) : 19;
  if (!Number.isInteger(size) || size < 2 || size > 52) throw new Error("Unsupported board size");
  const moves = [...sgf.matchAll(/;([BW])\\[([a-s]{2})?\\]/g)].map((match) => ({
    color: match[1],
    coord: match[2] || "",
  }));
  return { size, moves };
}

export function replaySgf(sgf) {
  const { size, moves } = parseSgfMoves(sgf);
  const board = Array(size * size).fill(".");
  const snapshots = [board.join("")];
  const replayedMoves = [];
  const errors = [];
  const neighbors = (point) => {
    const x = point % size;
    const y = Math.floor(point / size);
    return [
      x > 0 ? point - 1 : -1,
      x + 1 < size ? point + 1 : -1,
      y > 0 ? point - size : -1,
      y + 1 < size ? point + size : -1,
    ].filter((point) => point >= 0);
  };
  const coordOf = (point) =>
    String.fromCharCode(97 + (point % size)) +
    String.fromCharCode(97 + Math.floor(point / size));
  const groupAt = (start) => {
    const color = board[start];
    const stack = [start];
    const stones = new Set([start]);
    const liberties = new Set();
    while (stack.length) {
      const point = stack.pop();
      for (const next of neighbors(point)) {
        if (board[next] === ".") liberties.add(next);
        else if (board[next] === color && !stones.has(next)) {
          stones.add(next);
          stack.push(next);
        }
      }
    }
    return { stones, liberties };
  };

  for (let index = 0; index < moves.length; index += 1) {
    const moveNumber = index + 1;
    const { color, coord } = moves[index];
    const expectedColor = index % 2 === 0 ? "B" : "W";
    if (color !== expectedColor) {
      errors.push({ move: moveNumber, type: "turn-order", expected: expectedColor, actual: color });
    }
    const captured = [];
    if (coord) {
      const x = coord.charCodeAt(0) - 97;
      const y = coord.charCodeAt(1) - 97;
      const point = y * size + x;
      if (x >= size || y >= size) {
        errors.push({ move: moveNumber, type: "out-of-bounds", coord });
      } else if (board[point] !== ".") {
        errors.push({ move: moveNumber, type: "occupied-point", coord, occupant: board[point] });
      } else {
        board[point] = color;
        for (const next of neighbors(point)) {
          if (board[next] !== "." && board[next] !== color) {
            const group = groupAt(next);
            if (group.liberties.size === 0) {
              for (const stone of group.stones) {
                board[stone] = ".";
                captured.push(coordOf(stone));
              }
            }
          }
        }
        if (groupAt(point).liberties.size === 0) {
          errors.push({ move: moveNumber, type: "suicide", coord });
        }
      }
    }
    replayedMoves.push({ move: moveNumber, color, coord, captured });
    snapshots.push(board.join(""));
  }

  const firstSeen = new Map([[snapshots[0], 0]]);
  const repeats = [];
  for (let moveNumber = 1; moveNumber < snapshots.length; moveNumber += 1) {
    const state = snapshots[moveNumber];
    if (firstSeen.has(state)) {
      const priorMove = firstSeen.get(state);
      repeats.push({ priorMove, repeatAtMove: moveNumber, period: moveNumber - priorMove });
    } else {
      firstSeen.set(state, moveNumber);
    }
  }
  return { size, moveCount: moves.length, errors, moves: replayedMoves, snapshots, repeats };
}

export function changedCoordinatesBetween(snapshots, fromMove, toMove, size) {
  const before = snapshots[fromMove];
  const after = snapshots[toMove];
  const changed = [];
  for (let point = 0; point < before.length; point += 1) {
    if (before[point] !== after[point]) {
      changed.push(String.fromCharCode(97 + (point % size)) +
        String.fromCharCode(97 + Math.floor(point / size)));
    }
  }
  return changed;
}
