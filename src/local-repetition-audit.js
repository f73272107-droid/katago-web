/**
 * Independent local-board extraction for historical repetition review.
 * This module does not decide tournament outcomes: local matches are evidence
 * for human review, not an automatic Chinese-rules referee ruling.
 */
const COORDS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function decodeSgfPoint(coord, size) {
  if (typeof coord !== "string" || coord.length !== 2) {
    throw new TypeError("A two-letter SGF coordinate is required.");
  }
  const x = COORDS.indexOf(coord[0]);
  const y = COORDS.indexOf(coord[1]);
  if (x < 0 || y < 0 || x >= size || y >= size) {
    throw new RangeError("SGF coordinate is outside the board.");
  }
  return { x, y };
}

export function extractLocalBoardHistory(snapshots, size, coord, radius = 3) {
  if (!Array.isArray(snapshots) || !Number.isInteger(size) || size < 2 ||
      !Number.isInteger(radius) || radius < 0) {
    throw new TypeError("Snapshots, board size, or radius are invalid.");
  }
  const { x, y } = decodeSgfPoint(coord, size);
  const bounds = {
    minX: Math.max(0, x - radius),
    maxX: Math.min(size - 1, x + radius),
    minY: Math.max(0, y - radius),
    maxY: Math.min(size - 1, y + radius),
  };
  return snapshots.map((snapshot, stateAfterMove) => {
    if (typeof snapshot !== "string" || snapshot.length !== size * size) {
      throw new TypeError("Every snapshot must contain exactly size × size points.");
    }
    const rows = [];
    for (let row = bounds.minY; row <= bounds.maxY; row += 1) {
      rows.push(snapshot.slice(row * size + bounds.minX, row * size + bounds.maxX + 1));
    }
    return {
      stateAfterMove,
      anchor: coord,
      bounds: { ...bounds },
      rows,
      key: rows.join("/"),
    };
  });
}

/** Exact repeated local windows; overlapping detections are retained verbatim. */
export function findLocalBoardRepetitions(localHistory) {
  if (!Array.isArray(localHistory)) throw new TypeError("Local history must be an array.");
  const firstSeen = new Map();
  const repetitions = [];
  for (const state of localHistory) {
    if (!state || typeof state.key !== "string" || !Number.isInteger(state.stateAfterMove)) {
      throw new TypeError("Malformed local state.");
    }
    if (firstSeen.has(state.key)) {
      const priorMove = firstSeen.get(state.key);
      repetitions.push({
        anchor: state.anchor,
        priorMove,
        repeatAtMove: state.stateAfterMove,
        period: state.stateAfterMove - priorMove,
      });
    } else {
      firstSeen.set(state.key, state.stateAfterMove);
    }
  }
  return repetitions;
}
