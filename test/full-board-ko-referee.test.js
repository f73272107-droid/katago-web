import test from "node:test";
import assert from "node:assert/strict";
import {
  createMatch, playMatchMove, attemptMatchMove, passMatchTurn,
  ruleOnMatchRepetition, issueMatchWarning, BLACK, WHITE,
} from "../src/session.js";
import { getGroup } from "../src/game.js";

const at = (x, y) => y * 19 + x;

// A complete 19x19 board with a genuine one-stone ko shape.
function singleKoBoard(x, y) {
  const board = Array(19 * 19).fill(0);
  // White surrounds the empty capture point on three sides; Black surrounds
  // the white target on its other three sides. The color groups are diagonal,
  // not connected, so each recapture removes exactly one stone.
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    board[at(x + dx, y + dy)] = WHITE;
  }
  for (const [dx, dy] of [[-1, 1], [1, 1], [0, 2]]) {
    board[at(x + dx, y + dy)] = BLACK;
  }
  return board;
}

test("full-board single-ko fixtures pass through the official match/referee API", () => {
  for (const [x, y] of [[4, 4], [9, 9], [14, 14]]) {
    const game = createMatch({ board: singleKoBoard(x, y), toPlay: BLACK });
    assert.equal(game.repetitionMode, "chinese-adjudication");
    assert.equal(game.phase, "playing");
    assert.deepEqual([...getGroup(game.board, at(x, y + 1)).liberties], [at(x, y)]);

    const afterCapture = playMatchMove(game, x, y);
    assert.equal(afterCapture.moveNumber, 1);
    assert.equal(afterCapture.toPlay, WHITE);
    assert.equal(afterCapture.board[at(x, y)], BLACK);
    assert.equal(afterCapture.board[at(x, y + 1)], 0);
    assert.deepEqual([...getGroup(afterCapture.board, at(x, y)).liberties], [at(x, y + 1)]);
    assert.equal(afterCapture.phase, "playing");

    const attempt = attemptMatchMove(afterCapture, x, y + 1);
    assert.equal(attempt.accepted, false);
    assert.equal(attempt.event.type, "immediate-ko-recapture");
    assert.equal(attempt.event.warningIssued, true);
    assert.equal(attempt.event.turnForfeited, true);
    assert.equal(attempt.game.toPlay, BLACK);
    assert.equal(attempt.game.refereeWarnings[WHITE], 1);
    assert.equal(attempt.game.board[at(x, y)], BLACK);
    assert.equal(attempt.game.board[at(x, y + 1)], 0);
    assert.deepEqual(attempt.game.board, afterCapture.board);
  }
});

test("official match entry rejects unsupported or premature repetition rulings", () => {
  const game = createMatch();
  assert.throws(() => ruleOnMatchRepetition(game, "no-result"), /not enabled|pending repetition/i);
  const configured = createMatch({ repetitionOutcomes: ["draw"] });
  assert.throws(() => ruleOnMatchRepetition(configured, "no-result"), /not enabled/);
  assert.throws(() => ruleOnMatchRepetition(configured, "draw"), /pending repetition/i);
});

test("pass and warning operations preserve the official match state transitions", () => {
  const game = createMatch();
  const passed = passMatchTurn(game);
  assert.equal(passed.toPlay, WHITE);
  assert.equal(passed.consecutivePasses, 1);
  assert.equal(passed.phase, "playing");

  const warned = issueMatchWarning(game, BLACK, "test warning", { fixture: "full-board" });
  assert.equal(warned.refereeWarnings[BLACK], 1);
  assert.equal(warned.refereeEvents.length, 1);
  assert.equal(warned.refereeEvents[0].reason, "test warning");
});


function compositeKoBoard(sites) {
  const board = Array(19 * 19).fill(0);
  for (const { x, y, capturer } of sites) {
    const local = singleKoBoard(x, y);
    for (let point = 0; point < local.length; point += 1) {
      if (local[point] === 0) continue;
      const color = capturer === BLACK
        ? local[point]
        : local[point] === BLACK ? WHITE : BLACK;
      assert.equal(board[point], 0, "ko-site fixtures must not overlap");
      board[point] = color;
    }
  }
  return board;
}

for (const count of [2, 3]) {
  test(`full 19x19 composite board contains ${count} independently verified ko sites`, () => {
    const sites = Array.from({ length: count }, (_, index) => ({
      x: 3 + index * 6,
      y: 7,
      capturer: index % 2 === 0 ? BLACK : WHITE,
    }));
    const board = compositeKoBoard(sites);
    let match = createMatch({ board, toPlay: BLACK });
    for (let index = 0; index < sites.length; index += 1) {
      const { x, y, capturer } = sites[index];
      assert.equal(match.toPlay, capturer);
      const target = at(x, y + 1);
      const capturePoint = at(x, y);
      assert.deepEqual([...getGroup(match.board, target).liberties], [capturePoint]);
      match = playMatchMove(match, x, y);
      assert.equal(match.board[target], 0);
      assert.equal(match.board[capturePoint], capturer);
      assert.equal(match.phase, "playing");
    }
    assert.equal(match.moveNumber, count);
    assert.equal(match.phase, "playing");
  });
}
