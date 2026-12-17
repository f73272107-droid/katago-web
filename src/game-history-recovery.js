const BOARD_SIZE = 19;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

function sameMoves(a, b) {
  return Array.isArray(a) && Array.isArray(b) &&
    a.length === b.length &&
    a.every((move, index) =>
      move?.color === b[index]?.color && move?.vertex === b[index]?.vertex);
}

function toVertex(index) {
  const x = index % BOARD_SIZE;
  const y = Math.floor(index / BOARD_SIZE);
  return String.fromCharCode(65 + x + (x >= 8 ? 1 : 0)) + (BOARD_SIZE - y);
}

function recoverTransition(previous, next) {
  if (!previous || !next ||
      !Array.isArray(previous.board) || !Array.isArray(next.board) ||
      previous.board.length !== 361 || next.board.length !== 361 ||
      previous.moveNumber + 1 !== next.moveNumber ||
      (previous.toPlay !== BLACK && previous.toPlay !== WHITE) ||
      next.toPlay !== (previous.toPlay === BLACK ? WHITE : BLACK)) return null;

  const added = [];
  let invalidRemoval = false;
  for (let point = 0; point < 361; point += 1) {
    const before = previous.board[point];
    const after = next.board[point];
    if (before === after) continue;
    if (before === EMPTY && after === previous.toPlay) added.push(point);
    else if (before === (previous.toPlay === BLACK ? WHITE : BLACK) && after === EMPTY) {
      // Captured opposing stones are expected.
    } else {
      invalidRemoval = true;
      break;
    }
  }
  if (invalidRemoval) return null;

  if (added.length === 1) {
    return { color: previous.toPlay === BLACK ? "B" : "W", vertex: toVertex(added[0]) };
  }

  if (added.length === 0 &&
      previous.board.every((stone, index) => stone === next.board[index]) &&
      next.consecutivePasses === previous.consecutivePasses + 1) {
    return { color: previous.toPlay === BLACK ? "B" : "W", vertex: "PASS" };
  }
  return null;
}

/**
 * Rebuild a missing move list only when every transition in the saved undo
 * stack can be proven from consecutive match snapshots. Returns null rather
 * than guessing when the stack is incomplete or a transition is ambiguous.
 */
export function recoverMovesFromUndoHistory(undoHistory, currentMatch) {
  if (!Array.isArray(undoHistory) || undoHistory.length === 0 || !currentMatch) return null;

  const first = undoHistory[0];
  const firstMatch = first?.match;
  if (!firstMatch || !Array.isArray(firstMatch.board) ||
      firstMatch.board.length !== 361 ||
      !Array.isArray(first.engineMoves) ||
      first.engineMoves.length !== firstMatch.moveNumber) return null;

  const moves = first.engineMoves.map((move) => ({ color: move.color, vertex: move.vertex }));
  if (moves.some((move) =>
    !["B", "W"].includes(move.color) ||
    !(move.vertex === "PASS" || /^[A-HJ-T](?:[1-9]|1[0-9])$/.test(move.vertex)))) return null;

  let previous = firstMatch;
  for (let index = 1; index <= undoHistory.length; index += 1) {
    const next = index < undoHistory.length ? undoHistory[index]?.match : currentMatch;
    const recovered = recoverTransition(previous, next);
    if (!recovered) return null;
    moves.push(recovered);

    if (index < undoHistory.length) {
      const savedMoves = undoHistory[index]?.engineMoves;
      if (!Array.isArray(savedMoves) || !sameMoves(savedMoves, moves)) return null;
    }
    previous = next;
  }

  if (moves.length !== currentMatch.moveNumber) return null;
  return moves;
}
