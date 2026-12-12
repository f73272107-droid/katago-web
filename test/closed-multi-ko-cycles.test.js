import test from "node:test";
import assert from "node:assert/strict";
import {
  createMatch, playMatchMove, attemptMatchMove, ruleOnMatchRepetition, BLACK, WHITE,
} from "../src/session.js";
import { getGroup, classifyRepetitionCycle } from "../src/game.js";
import { extractLocalBoardHistory } from "../src/local-ko-evidence.js";

const at = (x, y) => y * 19 + x;
const opponent = (color) => color === BLACK ? WHITE : BLACK;

// Each site is a complete, isolated one-stone ko. The capturer color is
// configurable so alternating players can exchange captures at separate sites.
function koSite(x, y, capturer) {
  const board = Array(361).fill(0);
  const target = capturer === BLACK ? WHITE : BLACK;
  const other = capturer;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    board[at(x + dx, y + dy)] = target;
  }
  for (const [dx, dy] of [[-1, 1], [1, 1], [0, 2]]) {
    board[at(x + dx, y + dy)] = other;
  }
  return { board, capture: at(x, y), target: at(x, y + 1), x, y, capturer };
}

function composeSites(sites) {
  const board = Array(361).fill(0);
  for (const site of sites) {
    const local = koSite(site.x, site.y, site.capturer);
    for (let point = 0; point < 361; point += 1) {
      if (!local.board[point]) continue;
      assert.equal(board[point], 0, "fixture ko sites must not overlap");
      board[point] = local.board[point];
    }
  }
  return board;
}

function snapshot(board) {
  return board.join("");
}

function playAndCheck(match, site, color, point, expectedCaptured) {
  assert.equal(match.toPlay, color);
  assert.equal(match.board[point], 0);
  const beforeTarget = getGroup(match.board, expectedCaptured);
  assert.equal(beforeTarget.liberties.size, 1, "the target group must have exactly one liberty before capture");
  assert.deepEqual([...beforeTarget.liberties], [point]);
  const next = playMatchMove(match, point % 19, Math.floor(point / 19));
  assert.equal(next.board[expectedCaptured], 0, "the expected target stone must be captured");
  assert.equal(next.board[point], color);
  assert.equal(next.captures[color], match.captures[color] + 1);
  assert.deepEqual(next.moveHistory.at(-1).capturedPoints, [expectedCaptured]);
  assert.deepEqual([...getGroup(next.board, point).liberties], [expectedCaptured],
    "the capturing stone must have exactly the ko recapture point as its liberty");
  return next;
}

function runClosedCycle(count) {
  const sites = Array.from({ length: count }, (_, i) => ({
    x: 3 + i * 6, y: 8, capturer: i % 2 === 0 ? BLACK : WHITE,
  })).map((site) => koSite(site.x, site.y, site.capturer));
  const initial = composeSites(sites);
  const initialKey = snapshot(initial);
  let match = createMatch({ board: initial, toPlay: BLACK, repetitionOutcomes: ["no-result"] });
  const history = [match.board.slice()];

  // First each player takes a separate ko; then each ko is recaptured in
  // the same order. Every individual exchange is delayed by intervening
  // moves at other ko sites, so it is not an immediate illegal recapture.
  for (const site of sites) {
    const before = match;
    match = playAndCheck(match, site, site.capturer, site.capture, site.target);
    assert.equal(match.phase, "playing");
    history.push(match.board.slice());
    assert.equal(match.moveNumber, before.moveNumber + 1);
  }
  const recaptureOrder = count % 2 === 0 ? [...sites].reverse() : sites;
  for (const site of recaptureOrder) {
    const recapturer = opponent(site.capturer);
    match = playAndCheck(match, site, recapturer, site.target, site.capture);
    history.push(match.board.slice());
    if (history.length <= count * 2) assert.equal(match.phase, "playing");
  }

  assert.equal(match.moveNumber, count * 2);
  assert.equal(snapshot(match.board), initialKey, "the complete 19x19 board must close exactly");
  assert.equal(match.phase, "repetition-adjudication");
  assert.equal(match.repetition?.cycleLength, count * 2);
  assert.equal(match.repetition?.classification?.kind,
    "unclassified-long-cycle");

  for (const site of sites) {
    const coord = String.fromCharCode(97 + site.x) + String.fromCharCode(97 + site.y);
    const local = extractLocalBoardHistory(history.map(snapshot), 19, coord, 2);
    assert.equal(local[0].key, local.at(-1).key, `local window at ${coord} must close`);
  }

  const ruled = ruleOnMatchRepetition(match, "no-result");
  assert.equal(ruled.phase, "finished");
  assert.equal(ruled.result.type, "no-result");
  return { match, sites, history };
}

test("a naive four-ply two-ko exchange is rejected when it recreates an earlier whole-board position", () => {
  const sites = [
    koSite(3, 8, BLACK),
    koSite(9, 8, WHITE),
  ];
  const board = composeSites(sites);
  let match = createMatch({ board, toPlay: BLACK });
  match = playMatchMove(match, sites[0].x, sites[0].y);
  match = playMatchMove(match, sites[1].x, sites[1].y);

  // Black's recapture at the second site would recreate the complete board
  // from immediately after move 1. The referee must reject it rather than
  // mislabel the short sequence as a completed double-ko cycle.
  const rejected = attemptMatchMove(match, sites[1].x, sites[1].y + 1);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.event.type, "immediate-ko-recapture");
  assert.equal(rejected.event.warningIssued, true);
  assert.equal(rejected.game.phase, "playing");
  assert.equal(rejected.game.moveNumber, 3);
  assert.equal(rejected.game.repetition, null);
});

test("three independent ko exchanges can close the board but remain unclassified as triple ko", () => {
  const { match } = runClosedCycle(3);
  assert.equal(match.repetition.classification.koPoints.length, 3);
  assert.equal(match.repetition.classification.koPairs, 3);
  assert.equal(match.repetition.classification.kind, "unclassified-long-cycle");
  assert.equal(match.phase, "repetition-adjudication");
  const ruled = ruleOnMatchRepetition(match, "no-result");
  assert.equal(ruled.phase, "finished");
  assert.equal(ruled.result.type, "no-result");
});

test("independent ko sites without a closed sequence are not classified as a multi-ko cycle", () => {
  const sites = [
    koSite(3, 8, BLACK),
    koSite(9, 8, WHITE),
    koSite(15, 8, BLACK),
  ];
  const initial = composeSites(sites);
  let match = createMatch({ board: initial, toPlay: BLACK });
  match = playMatchMove(match, sites[0].x, sites[0].y);
  match = playMatchMove(match, sites[1].x, sites[1].y);
  // Stop before any recaptures: there are several ko-shaped regions, but no
  // full-board return and no completed reciprocal cycle.
  assert.equal(match.phase, "playing");
  assert.equal(match.repetition, null);
  assert.equal(match.moveNumber, 2);
  assert.equal(classifyRepetitionCycle(match.moveHistory, match.moveHistory.length).kind,
    "unclassified-long-cycle");
});
