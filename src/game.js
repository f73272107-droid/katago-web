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

  // Each adjacent opposing group is visited once. Removing a captured group
  // immediately also prevents counting it again through another neighbor.
  for (const next of neighbors(point)) {
    if (board[next] !== opponent) continue;
    const group = getGroup(board, next);
    if (group.liberties.size === 0) {
      captured += group.stones.length;
      for (const stone of group.stones) board[stone] = EMPTY;
    }
  }

  if (getGroup(board, point).liberties.size === 0) return null;
  return { board, captured };
}

export function isLegalMove(game, x, y, color = game.toPlay) {
  assertColor(color);
  if (!Number.isInteger(x) || !Number.isInteger(y) ||
      x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) return false;
  if (game.phase !== "playing" || color !== game.toPlay) return false;
  const point = pointIndex(x, y);
  if (game.board[point] !== EMPTY) return false;

  const result = simulateMove(game, x, y, color);
  if (!result) return false;
  if (game.repetitionMode === "chinese-adjudication") {
    const previous = previousBoardIndex(game, boardKey(result.board));
    // The ordinary immediate ko is illegal. Longer positional cycles are
    // played to the repetition point and then sent to referee adjudication.
    return previous < 0 || game.positionHistory.length - previous > 2;
  }
  return !game.history.has(positionKey(result.board, opponentOf(color)));
}

export function playMove(game, x, y) {
  if (!isLegalMove(game, x, y)) throw new Error("Illegal move.");

  const color = game.toPlay;
  const opponent = opponentOf(color);
  const { board, captured } = simulateMove(game, x, y, color);
  const captures = { ...game.captures, [color]: game.captures[color] + captured };
  const history = cloneSet(game.history);
  history.add(positionKey(board, opponent));
  const nextPositionHistory = [...game.positionHistory, boardKey(board)];
  const previous = game.repetitionMode === "chinese-adjudication"
    ? previousBoardIndex(game, boardKey(board)) : -1;
  const cycleLength = previous < 0 ? null : game.positionHistory.length - previous;
  const repetition = cycleLength !== null && cycleLength > 2
    ? { cycleLength, firstPositionIndex: previous, repeatedAtMove: game.moveNumber + 1,
        // Cycle length alone cannot distinguish triple-ko, chosei, and other
        // shapes. Leave the shape unclassified for the referee/UI to identify.
        kind: "long-cycle" }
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
    repetition,
    phase: repetition ? "repetition-adjudication" : "playing",
  };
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
    // A pass is a real intervening turn for simple-ko purposes. Keep it in
    // the board-position timeline used by Chinese adjudication, while leaving
    // the situational-superko move-history set unchanged.
    positionHistory: [...game.positionHistory, boardKey(game.board)],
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
