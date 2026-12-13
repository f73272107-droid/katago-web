export const BOARD_SIZE = 19;
export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;
export const KOMI = 7.5;

const opponentOf = (color) => (color === BLACK ? WHITE : BLACK);
const pointIndex = (x, y) => y * BOARD_SIZE + x;

function assertColor(color) {
  if (color !== BLACK && color !== WHITE) {
    throw new TypeError("Color must be BLACK (1) or WHITE (2).");
  }
}

function neighbors(index) {
  const x = index % BOARD_SIZE;
  const y = Math.floor(index / BOARD_SIZE);
  const result = [];
  if (x > 0) result.push(index - 1);
  if (x < BOARD_SIZE - 1) result.push(index + 1);
  if (y > 0) result.push(index - BOARD_SIZE);
  if (y < BOARD_SIZE - 1) result.push(index + BOARD_SIZE);
  return result;
}

// Situational superko: both board position and player to move are significant.
function positionKey(board, nextPlayer) {
  return board.join("") + ":" + nextPlayer;
}

function boardKey(board) {
  return board.join("");
}

function previousBoardIndex(game, key) {
  for (let i = game.positionHistory.length - 1; i >= 0; i -= 1) {
    if (game.positionHistory[i] === key) return i;
  }
  return -1;
}

function cloneSet(set) {
  return new Set(set ?? []);
}

export function createGame({ komi = KOMI, toPlay = BLACK, board: setup, repetitionMode = "situational-superko" } = {}) {
  assertColor(toPlay);
  if (!Number.isFinite(komi)) throw new TypeError("Komi must be a finite number.");
  if (!["situational-superko", "chinese-adjudication"].includes(repetitionMode)) {
    throw new TypeError("Unknown repetition mode.");
  }
  const board = setup === undefined
    ? Array(BOARD_SIZE * BOARD_SIZE).fill(EMPTY)
    : Array.from(setup);
  if (board.length !== BOARD_SIZE * BOARD_SIZE ||
      board.some((stone) => ![EMPTY, BLACK, WHITE].includes(stone))) {
    throw new TypeError("Board setup must contain 361 points with values 0, 1, or 2.");
  }
  return {
    board,
    toPlay,
    komi,
    captures: { [BLACK]: 0, [WHITE]: 0 },
    consecutivePasses: 0,
    moveNumber: 0,
    phase: "playing",
    history: new Set([positionKey(board, toPlay)]),
    repetitionMode,
    positionHistory: [boardKey(board)],
    // One record per non-pass move; this stays index-aligned with positionHistory.
    moveHistory: [],
    repetition: null,
    result: null,
    deadStoneProposals: { [BLACK]: null, [WHITE]: null },
    agreedDeadStones: new Set(),
  };
}

export function getGroup(board, start) {
  if (!Number.isInteger(start) || start < 0 || start >= board.length) {
    throw new RangeError("Point is outside the board.");
  }
  const color = board[start];
  if (color === EMPTY) return { color: EMPTY, stones: [], liberties: new Set() };

  const stones = [];
  const liberties = new Set();
  const visited = new Set([start]);
  const stack = [start];

  while (stack.length) {
    const current = stack.pop();
    stones.push(current);
    for (const next of neighbors(current)) {
      if (board[next] === EMPTY) liberties.add(next);
      else if (board[next] === color && !visited.has(next)) {
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return { color, stones, liberties };
}

function simulateMove(game, x, y, color) {
  const point = pointIndex(x, y);
  const board = game.board.slice();
  board[point] = color;
  const opponent = opponentOf(color);
  let captured = 0;
  const capturedPoints = [];

  // Each adjacent opposing group is visited once. Removing a captured group
  // immediately also prevents counting it again through another neighbor. Keep
  // the exact captured intersections so later cycle analysis can inspect ko exchanges.

  for (const next of neighbors(point)) {
    if (board[next] !== opponent) continue;
    const group = getGroup(board, next);
    if (group.liberties.size === 0) {
      captured += group.stones.length;
      capturedPoints.push(...group.stones);
      for (const stone of group.stones) board[stone] = EMPTY;
    }
  }

  if (getGroup(board, point).liberties.size === 0) return null;
  return { board, captured, capturedPoints };
}

export function getMoveRejectionReason(game, x, y, color = game.toPlay) {
  if (color !== BLACK && color !== WHITE) return "invalid-color";
  if (!Number.isInteger(x) || !Number.isInteger(y) ||
      x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) return "out-of-bounds";
  if (game.phase !== "playing") return "game-not-playing";
  if (color !== game.toPlay) return "wrong-player";
  const point = pointIndex(x, y);
  if (game.board[point] !== EMPTY) return "occupied";
  const result = simulateMove(game, x, y, color);
  if (!result) return "forbidden-intersection";
  if (game.repetitionMode === "chinese-adjudication") {
    const previous = previousBoardIndex(game, boardKey(result.board));
    // The ordinary immediate ko is illegal; Article 18.3 prescribes an
    // ineffective move, loss of turn and warning for this referee offence.
    if (previous >= 0 && game.positionHistory.length - previous <= 2) return "immediate-ko-recapture";
    return null;
  }
  return game.history.has(positionKey(result.board, opponentOf(color)))
    ? "superko-repetition" : null;
}

export function isLegalMove(game, x, y, color = game.toPlay) {
  return getMoveRejectionReason(game, x, y, color) === null;
}

export function playMove(game, x, y) {
  if (!isLegalMove(game, x, y)) throw new Error("Illegal move.");

  const color = game.toPlay;
  const opponent = opponentOf(color);
  const { board, captured, capturedPoints } = simulateMove(game, x, y, color);
  const captures = { ...game.captures, [color]: game.captures[color] + captured };
  const history = cloneSet(game.history);
  history.add(positionKey(board, opponent));
  const nextPositionHistory = [...game.positionHistory, boardKey(board)];
  const previous = game.repetitionMode === "chinese-adjudication"
    ? previousBoardIndex(game, boardKey(board)) : -1;
  const cycleLength = previous < 0 ? null : game.positionHistory.length - previous;
  const moveRecord = {
    moveNumber: game.moveNumber + 1,
    color,
    point: pointIndex(x, y),
    capturedPoints,
  };
  const moveHistory = [...(game.moveHistory ?? []), moveRecord];
  const cycleMoves = previous < 0 ? [] : moveHistory.slice(previous);
  const classification = cycleLength !== null && cycleLength > 2
    ? classifyRepetitionCycle(cycleMoves, cycleLength)
    : null;
  const repetition = cycleLength !== null && cycleLength > 2
    ? { cycleLength, firstPositionIndex: previous,
        cycleStartMoveNumber: previous === 0 ? 0 : game.moveHistory[previous - 1]?.moveNumber ?? 0,
        repeatedAtMove: game.moveNumber + 1,
        kind: "long-cycle", classification }
    : null;

  return {
    ...game,
    board,
    toPlay: opponent,
    captures,
    consecutivePasses: 0,
    moveNumber: game.moveNumber + 1,
    history,
    positionHistory: nextPositionHistory,
    moveHistory,
    repetition,
    phase: repetition ? "repetition-adjudication" : "playing",
  };
}

/**
 * Conservatively classify the local ko exchanges inside one repeated-board
 * cycle. This is a structural hint for the referee, not an automatic ruling:
 * complex shapes can resemble one another and require diagram-level review.
 */
export function classifyRepetitionCycle(cycleMoves, cycleLength = cycleMoves.length) {
  if (!Array.isArray(cycleMoves) || cycleLength !== cycleMoves.length ||
      cycleMoves.some((move) => !move || !Number.isInteger(move.point) ||
        ![BLACK, WHITE].includes(move.color) || !Array.isArray(move.capturedPoints))) {
    return { kind: "unclassified-long-cycle", confidence: "unclassified", koPoints: [], koPairs: 0 };
  }

  const pairs = [];
  for (let i = 0; i < cycleMoves.length; i += 1) {
    const first = cycleMoves[i];
    if (first.capturedPoints.length !== 1) continue;
    const koPoint = first.capturedPoints[0];
    for (let j = i + 1; j < cycleMoves.length; j += 1) {
      const recapture = cycleMoves[j];
      if (recapture.color === first.color || recapture.point !== koPoint) continue;
      if (recapture.capturedPoints.includes(first.point)) {
        pairs.push({ koPoint, firstMove: i, recaptureMove: j });
        break;
      }
    }
  }

  const koPoints = [...new Set(pairs.map((pair) => pair.koPoint))].sort((a, b) => a - b);
  const multiStoneRecapture = cycleMoves.some((first, i) => {
    if (first.capturedPoints.length !== 2) return false;
    return cycleMoves.slice(i + 1).some((next) =>
      next.color !== first.color &&
      first.capturedPoints.includes(next.point) &&
      next.capturedPoints.length === 2 &&
      next.capturedPoints.includes(first.point));
  });

  let kind = "unclassified-long-cycle";
  let confidence = "unclassified";
  if (cycleLength === 4 && multiStoneRecapture) {
    kind = "two-stone-ko-candidate";
    confidence = "candidate";
  } else if (cycleLength === 6 && koPoints.length === 1 && pairs.length === 1 &&
      multiStoneRecapture) {
    // The 1993 Rin-Komatsu record has a six-move whole-board period, one
    // reciprocal single-stone ko exchange, and one reciprocal two-stone
    // exchange. Treat this as a structural eternal-life candidate only;
    // it is not a referee ruling and must not be used as a generic proof.
    kind = "eternal-life-candidate";
    confidence = "candidate";
  }

  return { kind, confidence, koPoints, koPairs: pairs.length };
}

/** Referee ruling for a Chinese-rules long-cycle repetition. */
export function adjudicateRepetition(game, ruling) {
  if (game.phase !== "repetition-adjudication" || !game.repetition) {
    throw new Error("There is no pending repetition to adjudicate.");
  }
  if (!["draw", "no-result", "extra-game", "replay"].includes(ruling)) {
    throw new TypeError("Ruling must be draw, no-result, extra-game, or replay.");
  }
  if (ruling === "draw" || ruling === "no-result") {
    return { ...game, phase: "finished", result: { type: ruling, reason: game.repetition.kind } };
  }
  return { ...game, phase: "replay-required", result: { type: ruling, reason: game.repetition.kind } };
}

export function passTurn(game) {
  if (game.phase !== "playing") throw new Error("The game is not in the playing phase.");
  if (game.consecutivePasses >= 2) throw new Error("The game has ended.");
  const nextPlayer = opponentOf(game.toPlay);
  // Passing is always permitted; pass positions are deliberately not added
  // to the superko history.
  return {
    ...game,
    toPlay: nextPlayer,
    consecutivePasses: game.consecutivePasses + 1,
    moveNumber: game.moveNumber + 1,
    phase: game.consecutivePasses + 1 === 2 ? "scoring" : "playing",
    deadStoneProposals: { [BLACK]: null, [WHITE]: null },
    agreedDeadStones: new Set(),
  };
}

export function isGameOver(game) {
  return game.phase !== "playing";
}

function normalizeDeadStonePoints(board, points) {
  if (!Array.isArray(points)) throw new TypeError("Dead-stone points must be an array.");
  const dead = new Set();
  for (const point of points) {
    if (!Number.isInteger(point) || point < 0 || point >= board.length) {
      throw new RangeError("Dead-stone point is outside the board.");
    }
    if (board[point] === EMPTY) throw new Error("An empty point cannot be marked dead.");
    for (const stone of getGroup(board, point).stones) dead.add(stone);
  }
  return dead;
}

function sameSet(a, b) {
  return a.size === b.size && [...a].every((value) => b.has(value));
}

/**
 * During scoring, each player proposes dead groups using board-point indices.
 * A proposal marks whole connected groups. Scoring is finalized only when
 * both players submit identical proposals.
 */
export function proposeDeadStones(game, color, points) {
  assertColor(color);
  if (game.phase !== "scoring") throw new Error("Dead stones can only be proposed during scoring.");
  const proposal = normalizeDeadStonePoints(game.board, points);
  const proposals = {
    ...game.deadStoneProposals,
    [color]: proposal,
  };
  const bothSubmitted = proposals[BLACK] !== null && proposals[WHITE] !== null;
  const agreed = bothSubmitted && sameSet(proposals[BLACK], proposals[WHITE]);

  return {
    ...game,
    deadStoneProposals: proposals,
    agreedDeadStones: agreed ? new Set(proposal) : new Set(),
    phase: agreed ? "finished" : "scoring",
  };
}

/**
 * If players disagree about dead groups, resume play. The player who made
 * the second pass gets the first move after resumption; callers may override
 * this explicitly when applying a different dispute procedure.
 */
export function resumePlayAfterDispute(game, { toPlay = opponentOf(game.toPlay) } = {}) {
  if (game.phase !== "scoring") throw new Error("Only a scoring game can resume after a dispute.");
  assertColor(toPlay);
  return {
    ...game,
    toPlay,
    consecutivePasses: 0,
    phase: "playing",
    deadStoneProposals: { [BLACK]: null, [WHITE]: null },
    agreedDeadStones: new Set(),
  };
}

/**
 * Chinese-style area count: surviving stones plus single-color surrounded
 * empty regions. Requires agreement on dead stones before final scoring.
 */
export function scoreArea(game) {
  if (["draw", "no-result", "extra-game", "replay"].includes(game.result?.type)) {
    throw new Error("A repetition ruling cannot be area-scored.");
  }
  if (game.phase !== "finished") {
    throw new Error("Final scoring requires both players to agree on dead stones.");
  }

  const board = game.board.slice();
  for (const point of game.agreedDeadStones) board[point] = EMPTY;

  const visited = new Set();
  let black = board.filter((stone) => stone === BLACK).length;
  let white = board.filter((stone) => stone === WHITE).length;

  for (let start = 0; start < board.length; start += 1) {
    if (board[start] !== EMPTY || visited.has(start)) continue;
    const region = [];
    const borderingColors = new Set();
    const stack = [start];
    visited.add(start);

    while (stack.length) {
      const current = stack.pop();
      region.push(current);
      for (const next of neighbors(current)) {
        if (board[next] === EMPTY && !visited.has(next)) {
          visited.add(next);
          stack.push(next);
        } else if (board[next] !== EMPTY) {
          borderingColors.add(board[next]);
        }
      }
    }

    if (borderingColors.size === 1) {
      const owner = borderingColors.values().next().value;
      if (owner === BLACK) black += region.length;
      else white += region.length;
    } else if (borderingColors.size === 2) {
      // Chinese Rules Article 9: points between living Black and White
      // groups are shared equally rather than discarded as neutral.
      black += region.length / 2;
      white += region.length / 2;
    }
  }

  const blackMinusWhite = black - white - game.komi;
  return {
    black,
    white,
    komi: game.komi,
    blackMinusWhite,
    winner: blackMinusWhite > 0 ? BLACK : blackMinusWhite < 0 ? WHITE : null,
  };
}

export function pointToIndex(x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y) ||
      x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) {
    throw new RangeError("Point is outside the board.");
  }
  return pointIndex(x, y);
}


/**
 * Find conservative simple-seki structural candidates on a complete 19x19 board.
 *
 * This is deliberately NOT a general life-and-death solver. A pair is reported
 * only when two adjacent, opposite-colour groups have exactly the same set of
 * at least two liberties (no private liberties for either group). Ko threats,
 * outside liberties, approach-move tactics, and game history are not solved.
 * Callers must treat results as candidates for review, not a final referee
 * ruling. A complete board is required; unknown values are rejected.
 */
export function findSimpleSekiCandidates(board) {
  if (!Array.isArray(board) || board.length !== BOARD_SIZE * BOARD_SIZE ||
      board.some((stone) => ![EMPTY, BLACK, WHITE].includes(stone))) {
    throw new TypeError("Seki analysis requires a complete 361-point board with values 0, 1, or 2; unknown points are not allowed.");
  }

  const groups = [];
  const visited = new Set();
  for (let point = 0; point < board.length; point += 1) {
    if (board[point] === EMPTY || visited.has(point)) continue;
    const group = getGroup(board, point);
    for (const stone of group.stones) visited.add(stone);
    groups.push(group);
  }

  const candidates = [];
  for (let i = 0; i < groups.length; i += 1) {
    const first = groups[i];
    if (first.liberties.size < 2) continue;
    for (let j = i + 1; j < groups.length; j += 1) {
      const second = groups[j];
      if (first.color === second.color || !sameSet(first.liberties, second.liberties)) continue;

      const secondStones = new Set(second.stones);
      const adjacent = first.stones.some((stone) =>
        neighbors(stone).some((next) => secondStones.has(next)));
      if (!adjacent) continue;

      candidates.push({
        kind: "simple-seki-candidate",
        confidence: "structural-only",
        blackStones: (first.color === BLACK ? first.stones : second.stones).slice().sort((a, b) => a - b),
        whiteStones: (first.color === WHITE ? first.stones : second.stones).slice().sort((a, b) => a - b),
        sharedLiberties: [...first.liberties].sort((a, b) => a - b),
      });
    }
  }
  return candidates;
}
