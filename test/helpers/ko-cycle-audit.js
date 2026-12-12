import { createMatch, playMatchMove, BLACK } from "../../src/session.js";
import { getGroup } from "../../src/game.js";
import { extractLocalBoardHistory } from "../../src/local-ko-evidence.js";

/**
 * Replay a coordinate sequence through the official match API and retain
 * enough evidence to review every transition. This is an audit aid, not a
 * double-ko classifier: a closed board and local windows do not prove that
 * two ko fights are topologically connected.
 */
export function auditMatchSequence({ board, toPlay = BLACK, moves, localAnchors = [] }) {
  if (!Array.isArray(board) || board.length !== 361 ||
      !Array.isArray(moves) || !Array.isArray(localAnchors)) {
    throw new TypeError("A 19x19 board, move list, and local-anchor list are required.");
  }

  let match = createMatch({ board, toPlay });
  const snapshots = [match.board.join("")];
  const steps = [];

  for (const [index, move] of moves.entries()) {
    const x = Array.isArray(move) ? move[0] : move?.x;
    const y = Array.isArray(move) ? move[1] : move?.y;
    const color = match.toPlay;
    const previousCaptureCount = match.captures[color];
    const next = playMatchMove(match, x, y);
    const point = y * 19 + x;
    const group = getGroup(next.board, point);
    const record = next.moveHistory.at(-1);
    const snapshot = next.board.join("");

    steps.push({
      ply: index + 1,
      moveNumber: next.moveNumber,
      color,
      x,
      y,
      point,
      capturedPoints: record.capturedPoints.slice(),
      capturesDelta: next.captures[color] - previousCaptureCount,
      liberties: [...group.liberties].sort((a, b) => a - b),
      libertyCount: group.liberties.size,
      toPlayAfter: next.toPlay,
      phaseAfter: next.phase,
      boardKey: snapshot,
    });
    match = next;
    snapshots.push(snapshot);
  }

  const local = localAnchors.map((anchor) => {
    const history = extractLocalBoardHistory(snapshots, 19, anchor, 2);
    return {
      anchor,
      initialKey: history[0].key,
      finalKey: history.at(-1).key,
      closed: history[0].key === history.at(-1).key,
      history,
    };
  });
  const initialBoardKey = snapshots[0];
  const finalBoardKey = snapshots.at(-1);

  return {
    match,
    steps,
    snapshots,
    initialBoardKey,
    finalBoardKey,
    wholeBoardClosed: initialBoardKey === finalBoardKey,
    local,
    repetition: match.repetition,
  };
}
