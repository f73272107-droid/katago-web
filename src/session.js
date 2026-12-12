import { BLACK, WHITE, KOMI, createGame, playMove, passTurn, adjudicateRepetition } from "./game.js";

/**
 * Official live-match entry point.
 *
 * SGF imports and low-level rules tests may explicitly select another policy,
 * but new user-facing matches use the Chinese-rules adjudication flow.
 */
export function createMatch({ komi = KOMI, toPlay = BLACK, board } = {}) {
  return createGame({
    komi,
    toPlay,
    ...(board === undefined ? {} : { board }),
    repetitionMode: "chinese-adjudication",
  });
}

function assertMatch(game) {
  if (game?.repetitionMode !== "chinese-adjudication") {
    throw new TypeError("A live match must be created with createMatch().");
  }
}

export function playMatchMove(game, x, y) {
  assertMatch(game);
  return playMove(game, x, y);
}

export function passMatchTurn(game) {
  assertMatch(game);
  return passTurn(game);
}

export function ruleOnMatchRepetition(game, ruling) {
  assertMatch(game);
  return adjudicateRepetition(game, ruling);
}

export { BLACK, WHITE };
