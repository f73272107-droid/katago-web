import {
  BLACK, WHITE, KOMI, createGame, playMove, passTurn, adjudicateRepetition,
  proposeDeadStones, resumePlayAfterDispute, scoreArea,
} from "./game.js";

/**
 * Official live-match entry point. Browser UI and other clients should use
 * this module rather than calling the low-level game functions directly.
 */
export function createMatch({
  komi = KOMI,
  toPlay = BLACK,
  board,
  repetitionOutcomes = ["no-result", "draw", "extra-game"],
} = {}) {
  const allowed = ["no-result", "draw", "extra-game", "replay"];
  if (!Array.isArray(repetitionOutcomes) || repetitionOutcomes.length === 0 ||
      repetitionOutcomes.some((outcome) => !allowed.includes(outcome)) ||
      new Set(repetitionOutcomes).size !== repetitionOutcomes.length) {
    throw new TypeError("repetitionOutcomes must be a non-empty unique list of supported tournament outcomes.");
  }
  return {
    ...createGame({
      komi,
      toPlay,
      ...(board === undefined ? {} : { board }),
      repetitionMode: "chinese-adjudication",
    }),
    repetitionOutcomes: [...repetitionOutcomes],
  };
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
  if (!game.repetitionOutcomes?.includes(ruling)) {
    throw new Error("This repetition outcome is not enabled by the match's tournament rules.");
  }
  return adjudicateRepetition(game, ruling);
}

export function submitDeadStoneProposal(game, color, points) {
  assertMatch(game);
  return proposeDeadStones(game, color, points);
}

export function resumeDisputedMatch(game, options) {
  assertMatch(game);
  if (!options || (options.toPlay !== BLACK && options.toPlay !== WHITE)) {
    throw new TypeError("The side to play first after a dead-stone dispute must be specified.");
  }
  return resumePlayAfterDispute(game, options);
}

export function getMatchScore(game) {
  assertMatch(game);
  return scoreArea(game);
}

export { BLACK, WHITE };
