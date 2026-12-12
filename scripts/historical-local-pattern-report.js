import { replaySgf } from "./historical-replay-audit.js";

const COLUMNS = "ABCDEFGHJKLMNOPQRST";
const sgfPoint = (coord) => ({
  x: coord.charCodeAt(0) - 97,
  y: coord.charCodeAt(1) - 97,
});
const goPoint = ({ x, y }) => `${COLUMNS[x]}${19 - y}`;

function renderRegion(snapshot, size, bounds) {
  const lines = [];
  const labels = [];
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) labels.push(COLUMNS[x]);
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    const row = [];
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      const value = snapshot[y * size + x];
      row.push(value === "B" ? "X" : value === "W" ? "O" : ".");
    }
    lines.push(`${19 - y} ${row.join(" ")}`);
  }
  return { columns: labels, rows: lines, text: lines.join("\\n") };
}

function boundsForPoints(points, margin, size) {
  return {
    minX: Math.max(0, Math.min(...points.map((p) => p.x)) - margin),
    maxX: Math.min(size - 1, Math.max(...points.map((p) => p.x)) + margin),
    minY: Math.max(0, Math.min(...points.map((p) => p.y)) - margin),
    maxY: Math.min(size - 1, Math.max(...points.map((p) => p.y)) + margin),
  };
}

export function buildHistoricalLocalPatternReport(sgf1975, sgf1993) {
  const triple = replaySgf(sgf1975);
  const eternal = replaySgf(sgf1993);
  const koMoves = [145, 146, 148, 149, 152, 153, 155, 156];
  const tripleKoEvents = koMoves.map((moveNumber) => {
    const move = triple.moves[moveNumber - 1];
    if (move.captured.length !== 1) {
      throw new Error(`1975 move ${moveNumber} did not capture exactly one stone`);
    }
    const played = sgfPoint(move.coord);
    const captured = sgfPoint(move.captured[0]);
    const bounds = boundsForPoints([played, captured], 2, triple.size);
    return {
      move: moveNumber,
      color: move.color,
      playedSgf: move.coord,
      playedGo: goPoint(played),
      capturedSgf: move.captured[0],
      capturedGo: goPoint(captured),
      region: {
        bounds: {
          left: COLUMNS[bounds.minX],
          right: COLUMNS[bounds.maxX],
          topRow: 19 - bounds.minY,
          bottomRow: 19 - bounds.maxY,
        },
        before: renderRegion(triple.snapshots[moveNumber - 1], triple.size, bounds),
        after: renderRegion(triple.snapshots[moveNumber], triple.size, bounds),
      },
    };
  });

  const cycleCoords = ["ar", "es", "cs", "aq", "bs", "ds"];
  const cycleMoves = eternal.moves.slice(322, 328);
  const cycleBounds = boundsForPoints(cycleCoords.map(sgfPoint), 0, eternal.size);
  const eternalCycleSnapshots = Array.from({ length: 7 }, (_, i) => {
    const moveNumber = 322 + i;
    return {
      afterMove: moveNumber,
      board: renderRegion(eternal.snapshots[moveNumber], eternal.size, cycleBounds),
    };
  });
  const expectedRepeats = Array.from({ length: 6 }, (_, i) => ({
    priorMove: 322 + i,
    repeatAtMove: 328 + i,
    period: 6,
  }));
  const actualRepeats = eternal.repeats.filter((r) => r.period === 6);
  if (JSON.stringify(actualRepeats) !== JSON.stringify(expectedRepeats)) {
    throw new Error("1993 six-move full-board repetition intervals differ from expected");
  }
  if (triple.errors.length || eternal.errors.length) {
    throw new Error("Historical replay has legality/turn errors");
  }
  return {
    schemaVersion: 1,
    description: "Programmatically reconstructed local snapshots from the project SGF fixtures. This is a reproducible computational audit, not independent human referee review.",
    tripleKo1975: {
      moveCount: triple.moveCount,
      koCaptureEvents: tripleKoEvents,
      fullBoardRepeats: triple.repeats,
      note: "The eight journal-annotated ko-capture moves are shown immediately before and after each move. The windows are local crops around the played and captured points; they are not a claim that the three ko points are one contiguous small region.",
    },
    eternalLife1993: {
      moveCount: eternal.moveCount,
      cycleCoordinatesSgf: cycleCoords,
      cycleCoordinatesGo: cycleCoords.map((c) => goPoint(sgfPoint(c))),
      cycleMoves: cycleMoves.map((m) => ({
        move: m.move, color: m.color, coordSgf: m.coord,
        coordGo: goPoint(sgfPoint(m.coord)), capturedSgf: m.captured,
        capturedGo: m.captured.map((c) => goPoint(sgfPoint(c))),
      })),
      localRegion: {
        bounds: {
          left: COLUMNS[cycleBounds.minX],
          right: COLUMNS[cycleBounds.maxX],
          topRow: 19 - cycleBounds.minY,
          bottomRow: 19 - cycleBounds.maxY,
        },
        snapshots: eternalCycleSnapshots,
      },
      fullBoardRepeats: actualRepeats,
      fullBoardRepeatVerified: actualRepeats.length === 6 &&
        actualRepeats.every((r) => eternal.snapshots[r.priorMove] === eternal.snapshots[r.repeatAtMove]),
    },
    sourceLimitations: {
      cwi1975ArchiveBytes: "not retrieved",
      cwi1993ArchiveBytes: "not retrieved",
      humanIndependentRefereeReview: "pending",
    },
  };
}
