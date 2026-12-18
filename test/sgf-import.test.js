import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../src/game.js";
import { buildImportedSgf } from "../src/sgf-import.js";
import { createMatch, issueMatchWarning, attemptMatchMove, passMatchTurn } from "../src/session.js";

const run109Sgf = "(;FF[4]GM[1]CA[UTF-8]AP[KataGo Web]SZ[19]RU[Chinese]KM[7.5];B[qd];W[dp];B[dc];W[qp];B[df];W[op];B[od];W[nd];B[ne];W[oc];B[oe];W[pc];B[md];W[nc];B[qc];W[mc];B[cq];W[dq];B[cp];W[do];B[bn];W[jq])";

test("imports Run 109 SGF as a 22-move referee-aware live match", () => {
  const imported = buildImportedSgf(new TextEncoder().encode(run109Sgf));
  assert.equal(imported.match.moveNumber, 22);
  assert.equal(imported.engineMoves.length, 22);
  assert.equal(imported.undoHistory.length, 22);
  assert.equal(imported.engineMoves[0].color, "B");
  assert.equal(imported.engineMoves[0].vertex, "R16");
  assert.equal(imported.engineMoves[1].color, "W");
  assert.equal(imported.engineMoves[1].vertex, "D4");
  assert.equal(imported.match.board.length, 361);
  assert.ok(imported.match.board.some((stone) => stone === BLACK));
  assert.ok(imported.match.board.some((stone) => stone === WHITE));
  assert.equal(imported.match.komi, 7.5);
  assert.equal(imported.match.toPlay, BLACK);
  assert.equal(imported.lastMove, 16 * 19 + 9);
});

test("rejects non-19x19, non-Chinese, wrong-komi, and setup-position SGFs", () => {
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[13])")), /19 路/);
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[19]RU[Japanese])")), /中国规则/);
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[19]KM[6.5])")), /贴目 7.5/);
  assert.throws(() => buildImportedSgf(new TextEncoder().encode("(;SZ[19]AB[aa])")), /初始摆子/);
});

test("rejects illegal SGF without returning a partially imported state", () => {
  const sgf = new TextEncoder().encode("(;FF[4]SZ[19]RU[Chinese]KM[7.5];B[aa];W[aa])");
  assert.throws(() => buildImportedSgf(sgf), /Illegal move/);
});


test("imports independent referee warning comments at their exact move boundary", () => {
  const warned = issueMatchWarning(createMatch(), WHITE, "manual warning ] with \\ slash", {
    source: "sgf-round-trip",
  });
  const event = warned.refereeEvents.at(-1);
  const payload = `KATAGO_REFEREE_ACTION:${JSON.stringify(event)}`;
  const escaped = payload.replace(/\\/g, "\\\\").replace(/\]/g, "\\]");
  const sgf = `(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5];C[${escaped}];B[aa])`;
  const imported = buildImportedSgf(new TextEncoder().encode(sgf));

  assert.equal(imported.match.moveNumber, 1);
  assert.equal(imported.match.refereeWarnings[WHITE], 1);
  assert.deepEqual(imported.match.refereeEvents, [event]);
  assert.deepEqual(imported.refereeActions, [{
    afterMoveCount: 0,
    event,
  }]);
  assert.equal(imported.engineMoves.length, 1);
  assert.equal(imported.engineMoves[0].vertex, "A19");
});

test("imports multiple referee warnings in order and preserves a two-warning forfeit", () => {
  let warned = issueMatchWarning(createMatch(), BLACK, "first warning", { source: "sgf" });
  warned = issueMatchWarning(warned, BLACK, "second warning", { source: "sgf" });
  const comments = warned.refereeEvents.map((event) => {
    const payload = `KATAGO_REFEREE_ACTION:${JSON.stringify(event)}`;
    return `;C[${payload.replace(/\\/g, "\\\\").replace(/\]/g, "\\]")}]`;
  }).join("");
  const sgf = `(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5]${comments})`;
  const imported = buildImportedSgf(new TextEncoder().encode(sgf));

  assert.equal(imported.match.phase, "finished");
  assert.equal(imported.match.result.type, "forfeit");
  assert.equal(imported.match.result.reason, "two-warnings");
  assert.equal(imported.match.refereeWarnings[BLACK], 2);
  assert.deepEqual(imported.match.refereeEvents, warned.refereeEvents);
  assert.equal(imported.engineMoves.length, 0);
});


test("imports automatic forbidden-intersection rulings as non-move SGF comments", () => {
  let match = createMatch();
  const moveNodes = [];
  const play = (x, y, color) => {
    const attempt = attemptMatchMove(match, x, y);
    assert.equal(attempt.accepted, true);
    match = attempt.game;
    moveNodes.push(`;${color}[${String.fromCharCode(97+x)}${String.fromCharCode(97+y)}]`);
  };
  const pass = () => {
    const color = match.toPlay === BLACK ? "B" : "W";
    match = passMatchTurn(match);
    moveNodes.push(`;${color}[]`);
  };
  play(0, 1, "B"); pass();
  play(2, 1, "B"); pass();
  play(1, 0, "B"); pass();
  play(1, 2, "B");
  const rejected = attemptMatchMove(match, 1, 1);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.event.type, "forbidden-intersection");
  const payload = `KATAGO_REFEREE_EVENT:${JSON.stringify(rejected.event)}`;
  const sgf = `(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5]${moveNodes.join("")};C[${payload}];B[dd])`;
  const imported = buildImportedSgf(new TextEncoder().encode(sgf));

  assert.equal(imported.match.moveNumber, 9);
  assert.equal(imported.match.refereeEvents.length, 1);
  assert.equal(imported.match.refereeEvents[0].type, "forbidden-intersection");
  assert.equal(imported.match.refereeEvents[0].warningIssued, false);
  assert.equal(imported.match.toPlay, WHITE);
  assert.equal(imported.engineMoves.length, 9);
  assert.equal(imported.engineMoves[7].refereeEvent.type, "forbidden-intersection");
  assert.equal(imported.engineMoves[8].vertex, "D16");
});


test("imports immediate-ko recapture ruling and restores its warning and lost turn", () => {
  let match = createMatch();
  const nodes = [];
  const play = (x, y, color) => {
    const attempt = attemptMatchMove(match, x, y);
    assert.equal(attempt.accepted, true);
    match = attempt.game;
    nodes.push(`;${color}[${String.fromCharCode(97+x)}${String.fromCharCode(97+y)}]`);
  };
  play(0, 1, "B");
  play(1, 1, "W");
  play(2, 1, "B");
  play(0, 2, "W");
  play(1, 0, "B");
  play(2, 2, "W");
  match = passMatchTurn(match);
  nodes.push(";B[]");
  play(1, 3, "W");
  play(1, 2, "B");
  const rejected = attemptMatchMove(match, 1, 1);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.event.type, "immediate-ko-recapture");
  const payload = `KATAGO_REFEREE_EVENT:${JSON.stringify(rejected.event)}`;
  const sgf = `(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5]${nodes.join("")};C[${payload}];B[dd])`;
  assert.ok(sgf.includes(";B[ab]"), sgf);
  let imported;
  try { imported = buildImportedSgf(new TextEncoder().encode(sgf)); }
  catch (error) { throw new Error(`${error.message}; SGF=${sgf}`); }

  assert.equal(imported.match.moveNumber, 11);
  assert.equal(imported.match.refereeWarnings[WHITE], 1);
  assert.equal(imported.match.refereeEvents[0].type, "immediate-ko-recapture");
  assert.equal(imported.match.refereeEvents[0].turnForfeited, true);
  assert.equal(imported.engineMoves[9].refereeEvent.type, "immediate-ko-recapture");
  assert.equal(imported.engineMoves[10].vertex, "D16");
  assert.equal(imported.match.toPlay, WHITE);
});


test("round-trips interleaved manual warnings and automatic referee rulings in SGF order", () => {
  let match = createMatch();
  const nodes = [];
  const expectedActions = [];
  const escapeComment = (value) => value.replaceAll("\\", "\\\\").replaceAll("]", "\\]");
  const appendManualWarning = (color, reason) => {
    const next = issueMatchWarning(match, color, reason, { source: "sgf-mixed-round-trip" });
    const event = next.refereeEvents.at(-1);
    nodes.push(`;C[${escapeComment(`KATAGO_REFEREE_ACTION:${JSON.stringify(event)}`)}]`);
    expectedActions.push({ afterMoveCount: engineMoveCount, event });
    match = next;
  };
  let engineMoveCount = 0;
  const play = (x, y, color) => {
    const attempt = attemptMatchMove(match, x, y);
    assert.equal(attempt.accepted, true);
    match = attempt.game;
    nodes.push(`; ${color}[${String.fromCharCode(97+x)}${String.fromCharCode(97+y)}]`.replace("; ", ";"));
    engineMoveCount += 1;
  };
  const pass = () => {
    const color = match.toPlay === BLACK ? "B" : "W";
    match = passMatchTurn(match);
    nodes.push(`; ${color}[]`.replace("; ", ";"));
    engineMoveCount += 1;
  };

  play(0, 1, "B");
  appendManualWarning(WHITE, "white warning before automatic ruling");
  pass();
  play(2, 1, "B");
  pass();
  play(1, 0, "B");
  pass();
  play(1, 2, "B");

  const rejected = attemptMatchMove(match, 1, 1);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.event.type, "forbidden-intersection");
  const automaticEvent = rejected.event;
  nodes.push(`;C[KATAGO_REFEREE_EVENT:${JSON.stringify(automaticEvent)}]`);
  match = rejected.game;
  engineMoveCount += 1;

  appendManualWarning(BLACK, "black warning after automatic ruling");
  play(3, 3, "B");

  const sgf = `(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5]${nodes.join("")})`;
  const imported = buildImportedSgf(new TextEncoder().encode(sgf));

  assert.equal(imported.match.moveNumber, match.moveNumber);
  assert.equal(imported.match.toPlay, match.toPlay);
  assert.deepEqual(imported.match.refereeEvents, match.refereeEvents);
  assert.deepEqual(imported.refereeActions.map(({ afterMoveCount, event }) => ({ afterMoveCount, event })), [
    { afterMoveCount: 1, event: expectedActions[0].event },
    { afterMoveCount: 8, event: expectedActions[1].event },
  ]);
  assert.equal(imported.engineMoves.length, engineMoveCount);
  assert.equal(imported.engineMoves[7].refereeEvent.type, "forbidden-intersection");
  assert.equal(imported.engineMoves[8].vertex, "D16");
  assert.equal(imported.match.refereeWarnings[WHITE], 1);
  assert.equal(imported.match.refereeWarnings[BLACK], 1);
});
