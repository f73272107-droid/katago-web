import {
  BLACK, WHITE, KOMI, createGame, playMove, passTurn, adjudicateRepetition,
  getMoveRejectionReason, proposeDeadStones, resumePlayAfterDispute, scoreArea,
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
    refereeEvents: [],
    refereeWarnings: { [BLACK]: 0, [WHITE]: 0 },
    refereePenaltyPolicy: "chinese-2002",
    matchInitial: { komi, toPlay, ...(board === undefined ? {} : { board: [...board] }), repetitionOutcomes: [...repetitionOutcomes] },
    matchActions: [],
  };
}

function appendMatchAction(previous, next, action) {
  return { ...next, matchInitial: previous.matchInitial, matchActions: [...(previous.matchActions ?? []), action] };
}

function assertMatch(game) {
  if (game?.repetitionMode !== "chinese-adjudication") {
    throw new TypeError("A live match must be created with createMatch().");
  }
}

export function playMatchMove(game, x, y) {
  assertMatch(game);
  return appendMatchAction(game, playMove(game, x, y), { type: "move", x, y });
}

/**
 * Submit a move through the referee-aware match entrance.
 * Article 18.3: immediate ko recapture is ineffective, loses the turn,
 * and earns a warning. Article 19: suicide on a forbidden intersection is
 * ineffective and loses the turn, without an automatic warning.
 * Other malformed attempts are rejected without changing the match.
 */
function recordRefereeEvent(game, event) {
  const warnings = { ...game.refereeWarnings };
  if (event.warningIssued) warnings[event.color] = (warnings[event.color] ?? 0) + 1;
  const events = [...(game.refereeEvents ?? []), {
    ...event,
    eventNumber: (game.refereeEvents?.length ?? 0) + 1,
    warningCountAfter: warnings[event.color] ?? 0,
  }];
  const next = { ...game, refereeEvents: events, refereeWarnings: warnings };
  if (event.warningIssued && warnings[event.color] >= 2) {
    next.phase = "finished";
    next.result = {
      type: "forfeit",
      reason: "two-warnings",
      loser: event.color,
      winner: event.color === BLACK ? WHITE : BLACK,
    };
  }
  return next;
}

/** Record a referee-issued warning (for example, a take-back or false capture). */
export function issueMatchWarning(game, color, reason, details = {}) {
  assertMatch(game);
  if (game.phase !== "playing" && game.phase !== "scoring") {
    throw new Error("A warning can only be recorded during an active match.");
  }
  if (color !== BLACK && color !== WHITE) throw new TypeError("Invalid warning recipient.");
  if (typeof reason !== "string" || !reason.trim()) throw new TypeError("A warning reason is required.");
  const event = {
    type: "warning",
    reason,
    color,
    atMoveNumber: game.moveNumber,
    warningIssued: true,
    turnForfeited: false,
    details: { ...details },
  };
  return appendMatchAction(game, recordRefereeEvent(game, event), { type: "warning", color, reason, details: { ...details } });
}

export function attemptMatchMove(game, x, y) {
  assertMatch(game);
  const color = game.toPlay;
  const reason = getMoveRejectionReason(game, x, y, color);
  if (reason === null) {
    return { game: appendMatchAction(game, playMove(game, x, y), { type: "move", x, y }), accepted: true, event: null };
  }
  if (!["immediate-ko-recapture", "forbidden-intersection"].includes(reason)) {
    throw new Error(`Move rejected: ${reason}.`);
  }
  const warningIssued = reason === "immediate-ko-recapture";
  const event = {
    type: reason,
    color,
    point: Number.isInteger(x) && Number.isInteger(y) &&
      x >= 0 && y >= 0 && x < 19 && y < 19 ? y * 19 + x : null,
    atMoveNumber: game.moveNumber + 1,
    warningIssued,
    turnForfeited: true,
  };
  const penalized = recordRefereeEvent({
    ...game,
    toPlay: color === BLACK ? WHITE : BLACK,
    moveNumber: game.moveNumber + 1,
    consecutivePasses: 0,
  }, event);
  return { accepted: false, event, game: appendMatchAction(game, penalized, { type: "move", x, y, penalized: true }) };
}

export function passMatchTurn(game) {
  assertMatch(game);
  return appendMatchAction(game, passTurn(game), { type: "pass" });
}

export function ruleOnMatchRepetition(game, ruling) {
  assertMatch(game);
  if (!game.repetitionOutcomes?.includes(ruling)) {
    throw new Error("This repetition outcome is not enabled by the match's tournament rules.");
  }
  return appendMatchAction(game, adjudicateRepetition(game, ruling), { type: "repetition", ruling });
}

export function submitDeadStoneProposal(game, color, points) {
  assertMatch(game);
  return appendMatchAction(game, proposeDeadStones(game, color, points), { type: "dead-stones", color, points: [...points] });
}

export function resumeDisputedMatch(game, options) {
  assertMatch(game);
  if (!options || (options.toPlay !== BLACK && options.toPlay !== WHITE)) {
    throw new TypeError("The side to play first after a dead-stone dispute must be specified.");
  }
  return appendMatchAction(game, resumePlayAfterDispute(game, options), { type: "resume-dispute", options: { ...options } });
}

export function replayMatchActions(actions, initial = {}) {
  if (!Array.isArray(actions)) throw new TypeError("Match action log must be an array.");
  let match = createMatch(initial);
  for (const action of actions) {
    if (!action || typeof action.type !== "string") throw new TypeError("Invalid match action.");
    switch (action.type) {
      case "move": {
        const result = attemptMatchMove(match, action.x, action.y);
        if (Boolean(action.penalized) === result.accepted) throw new TypeError("Match action acceptance mismatch.");
        match = result.game;
        break;
      }
      case "pass": match = passMatchTurn(match); break;
      case "warning": match = issueMatchWarning(match, action.color, action.reason, action.details); break;
      case "repetition": match = ruleOnMatchRepetition(match, action.ruling); break;
      case "dead-stones": match = submitDeadStoneProposal(match, action.color, action.points); break;
      case "resume-dispute": match = resumeDisputedMatch(match, action.options); break;
      default: throw new TypeError("Unknown match action type.");
    }
  }
  return match;
}

export function getMatchScore(game) {
  assertMatch(game);
  if (game.result?.type === "forfeit") {
    throw new Error("A forfeited match cannot be area-scored.");
  }
  const raw = scoreArea(game);
  const blackWarnings = game.refereeWarnings?.[BLACK] ?? 0;
  const whiteWarnings = game.refereeWarnings?.[WHITE] ?? 0;
  const blackPenalty = blackWarnings === 1 ? 1 : 0;
  const whitePenalty = whiteWarnings === 1 ? 1 : 0;
  const black = raw.black - blackPenalty;
  const white = raw.white - whitePenalty;
  const blackMinusWhite = black - white - raw.komi;
  return {
    ...raw,
    blackBeforeWarningPenalty: raw.black,
    whiteBeforeWarningPenalty: raw.white,
    warningPenalties: { [BLACK]: blackPenalty, [WHITE]: whitePenalty },
    black,
    white,
    blackMinusWhite,
    winner: blackMinusWhite > 0 ? BLACK : blackMinusWhite < 0 ? WHITE : null,
  };
}

export { BLACK, WHITE };
