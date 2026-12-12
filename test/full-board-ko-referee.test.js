import test from "node:test";
import assert from "node:assert/strict";
import {
  createMatch, playMatchMove, attemptMatchMove, passMatchTurn,
  ruleOnMatchRepetition, issueMatchWarning, BLACK, WHITE,
} from "../src/session.js";

const at = (x, y) => y * 19 + x;

// A complete 19x19 board: one white stone has exactly one liberty at (x,y).
// The surrounding three black stones make the capturing black stone's
// post-capture group have exactly one liberty, so the reverse move is a
// genuine immediate-ko recapture rather than an arbitrary reciprocal array.
function singleKoBoard(x, y) {
  const board = Array(19 * 19).fill(0);
  const a = [x, y], b = [x, y + 1];
  const neighbors = ([px, py]) => [[px - 1, py], [px + 1, py], [px, py - 1], [px, py + 1]]
    .filter(([nx, ny]) => nx >= 0 && nx < 19 && ny >= 0 && ny < 19);
  const black = new Set([
    ...neighbors(a).filter(([px, py]) => px !== b[0] || py !== b[1]),
    ...neighbors(b).filter(([px, py]) => px !== a[0] || py !== a[1]),
  ].map(([px, py]) => at(px, py)));
  const white = new Set([at(...b)]);
  for (const point of black) {
    const px = point % 19, py = Math.floor(point / 19);
    for (const [nx, ny] of neighbors([px, py])) {
      const next = at(nx, ny);
      if (next !== at(...a) && next !== at(...b) && !black.has(next)) white.add(next);
    }
  }
  for (const point of black) board[point] = BLACK;
  for (const point of white) board[point] = WHITE;
  return board;
}

test("full-board single-ko fixtures pass through the official match/referee API", () => {
  for (const [x, y] of [[4, 4], [9, 9], [14, 14]]) {
    const game = createMatch({ board: singleKoBoard(x, y), toPlay: BLACK });
    assert.equal(game.repetitionMode, "chinese-adjudication");
    assert.equal(game.phase, "playing");

    const afterCapture = playMatchMove(game, x, y);
    assert.equal(afterCapture.moveNumber, 1);
    assert.equal(afterCapture.toPlay, WHITE);
    assert.equal(afterCapture.board[at(x, y)], BLACK);
    assert.equal(afterCapture.board[at(x, y + 1)], 0);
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
