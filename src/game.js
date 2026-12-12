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

function positionKey(board, nextPlayer) {
  return board.join("") + ":" + nextPlayer;
}

export function createGame({ komi = KOMI, toPlay = BLACK } = {}) {
  assertColor(toPlay);
  if (!Number.isFinite(komi)) throw new TypeError("Komi must be a finite number.");
  const board = Array(BOARD_SIZE * BOARD_SIZE).fill(EMPTY);
  return {
    board,
    toPlay,
    komi,
    captures: { [BLACK]: 0, [WHITE]: 0 },
    consecutivePasses: 0,
    moveNumber: 0,
    history: new Set([positionKey(board, toPlay)]),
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

export function isLegalMove(game, x, y, color = game.toPlay) {
  assertColor(color);
  if (!Number.isInteger(x) || !Number.isInteger(y) ||
      x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) return false;
  if (color !== game.toPlay || game.consecutivePasses >= 2) return false;
  const point = pointIndex(x, y);
  if (game.board[point] !== EMPTY) return false;

  const board = game.board.slice();
  board[point] = color;
  const opponent = opponentOf(color);

  for (const next of neighbors(point)) {
    if (board[next] === opponent) {
      const group = getGroup(board, next);
      if (group.liberties.size === 0) {
        for (const stone of group.stones) board[stone] = EMPTY;
      }
    }
  }

  if (getGroup(board, point).liberties.size === 0) return false;
  return !game.history.has(positionKey(board, opponent));
}

export function playMove(game, x, y) {
  if (!isLegalMove(game, x, y)) {
    throw new Error("Illegal move.");
  }

  const color = game.toPlay;
  const opponent = opponentOf(color);
  const point = pointIndex(x, y);
  const board = game.board.slice();
  const captures = { ...game.captures };
  board[point] = color;

  for (const next of neighbors(point)) {
    if (board[next] === opponent) {
      const group = getGroup(board, next);
      if (group.liberties.size === 0) {
        captures[color] += group.stones.length;
        for (const stone of group.stones) board[stone] = EMPTY;
      }
    }
  }

  const nextPlayer = opponent;
  const history = new Set(game.history);
  history.add(positionKey(board, nextPlayer));

  return {
    ...game,
    board,
    toPlay: nextPlayer,
    captures,
    consecutivePasses: 0,
    moveNumber: game.moveNumber + 1,
    history,
  };
}

export function passTurn(game) {
  if (game.consecutivePasses >= 2) throw new Error("The game has ended.");
  const nextPlayer = opponentOf(game.toPlay);
  const history = new Set(game.history);
  history.add(positionKey(game.board, nextPlayer));
  return {
    ...game,
    toPlay: nextPlayer,
    consecutivePasses: game.consecutivePasses + 1,
    moveNumber: game.moveNumber + 1,
    history,
  };
}

export function isGameOver(game) {
  return game.consecutivePasses >= 2;
}

/**
 * Chinese-style area count: stones plus single-color surrounded empty regions.
 * This function does not adjudicate dead stones; that requires an agreed
 * dead-stone confirmation phase before final scoring.
 */
export function scoreArea(game) {
  const visited = new Set();
  let black = game.board.filter((stone) => stone === BLACK).length;
  let white = game.board.filter((stone) => stone === WHITE).length;

  for (let start = 0; start < game.board.length; start += 1) {
    if (game.board[start] !== EMPTY || visited.has(start)) continue;

    const region = [];
    const borderingColors = new Set();
    const stack = [start];
    visited.add(start);

    while (stack.length) {
      const current = stack.pop();
      region.push(current);
      for (const next of neighbors(current)) {
        if (game.board[next] === EMPTY && !visited.has(next)) {
          visited.add(next);
          stack.push(next);
        } else if (game.board[next] !== EMPTY) {
          borderingColors.add(game.board[next]);
        }
      }
    }

    if (borderingColors.size === 1) {
      const owner = borderingColors.values().next().value;
      if (owner === BLACK) black += region.length;
      else white += region.length;
    }
  }

  return {
    black,
    white,
    komi: game.komi,
    blackMinusWhite: black - white - game.komi,
    winner: black - white - game.komi > 0 ? BLACK : WHITE,
  };
}

export function pointToIndex(x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y) ||
      x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) {
    throw new RangeError("Point is outside the board.");
  }
  return pointIndex(x, y);
}
