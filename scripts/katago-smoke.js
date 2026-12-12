import test from "node:test";
import assert from "node:assert/strict";
import { KataGoGtp } from "./katago-gtp.js";
import {
  BLACK, WHITE, createMatch, attemptMatchMove, passMatchTurn,
  submitDeadStoneProposal, getMatchScore,
} from "../src/session.js";

test("real KataGo CPU engine: GTP, 19x19, Chinese rules, replay, referee and AI-vs-AI", async () => {
  const engine = new KataGoGtp();
  try {
    const protocol = await engine.command("protocol_version");
    const name = await engine.command("name");
    assert.ok(protocol.trim().length > 0, "GTP protocol_version responds");
    assert.match(name, /KataGo/i, "real KataGo process responds to GTP name");

    await engine.command("boardsize 19");
    await engine.command("clear_board");
    await engine.command("komi 7.5");
    assert.equal(Number(await engine.command("get_komi")), 7.5, "GTP komi is 7.5");

    const opening = await engine.genmove({ history: [], color: "B", komi: 7.5 });
    assert.equal(opening.resign, undefined, "KataGo should not resign at the start");
    if (!opening.pass) {
      assert.ok(Number.isInteger(opening.x) && opening.x >= 0 && opening.x < 19);
      assert.ok(Number.isInteger(opening.y) && opening.y >= 0 && opening.y < 19);
    }

    // A pass in the replay stream must be accepted before the next side generates.
    const afterPass = await engine.genmove({
      history: [{ color: "B", pass: true }],
      color: "W",
      komi: 7.5,
    });
    assert.notEqual(afterPass.resign, true, "GTP replay of pass is accepted");

    // Black D4 is surrounded and captured by White's four surrounding plays.
    // Every request rebuilds the engine position from the complete color-tagged history.
    const captureHistory = [
      { color: "B", x: 3, y: 15 },  // D4
      { color: "W", x: 2, y: 15 },  // C4
      { color: "B", x: 15, y: 3 },  // Q16
      { color: "W", x: 4, y: 15 },  // E4
      { color: "B", x: 15, y: 15 }, // Q4
      { color: "W", x: 3, y: 16 },  // D3
      { color: "B", x: 15, y: 9 },  // Q10
      { color: "W", x: 3, y: 14 },  // D5 captures D4
    ];
    const afterCapture = await engine.genmove({
      history: captureHistory,
      color: "B",
      komi: 7.5,
    });
    assert.notEqual(afterCapture.resign, true);
    const renderedBoard = await engine.command("showboard");
    const row4 = renderedBoard.split("\n").find((line) => /^\s*4\s+/.test(line));
    assert.ok(row4, "showboard includes row 4 on a 19x19 board");
    const rowCells = row4.trim().split(/\s+/).slice(1);
    assert.equal(rowCells[3], ".", "captured D4 is empty after history replay");

    // An occupied-point move in the replay must be rejected by the real engine.
    await assert.rejects(
      engine.genmove({
        history: [
          { color: "B", x: 3, y: 3 },
          { color: "W", x: 3, y: 3 },
        ],
        color: "B",
        komi: 7.5,
      }),
      /failed|illegal|occupied/i,
      "KataGo rejects an illegal replay move",
    );

    // The formal referee remains authoritative even when an engine candidate exists.
    let refereeProbe = createMatch();
    const first = attemptMatchMove(refereeProbe, 3, 3);
    assert.equal(first.accepted, true);
    refereeProbe = first.game;
    assert.throws(
      () => attemptMatchMove(refereeProbe, 3, 3),
      /occupied/i,
      "the official match entry rejects an occupied point",
    );

    // Play a short real engine-vs-engine sequence. Every candidate is committed
    // only through the same official referee entry used by the web UI.
    let match = createMatch({ komi: 7.5 });
    let plies = 0;
    for (; plies < 8 && match.phase === "playing"; plies += 1) {
      const history = (match.gtpHistory ?? []).map((move) => ({
        color: move.color === BLACK ? "B" : "W",
        pass: move.pass === true,
        ...(move.pass ? {} : {
          x: move.point % 19,
          y: Math.floor(move.point / 19),
        }),
      }));
      const color = match.toPlay === BLACK ? "B" : "W";
      const candidate = await engine.genmove({ history, color, komi: match.komi });
      assert.notEqual(candidate.resign, true, "early CPU smoke game should not resign");
      if (candidate.pass) {
        match = passMatchTurn(match);
      } else {
        const accepted = attemptMatchMove(match, candidate.x, candidate.y);
        assert.equal(accepted.accepted, true, "AI candidate passes the official referee");
        match = accepted.game;
      }
      assert.ok(
        match.phase === "playing" || match.phase === "scoring",
        "no unresolved repetition or unexpected terminal state during short AI game",
      );
    }
    assert.ok(plies >= 6, "both colors generated several consecutive AI moves");

    // Deterministically exercise the real two-pass -> agreement -> Chinese area-score path.
    while (match.phase === "playing" && match.consecutivePasses < 2) {
      match = passMatchTurn(match);
    }
    assert.equal(match.phase, "scoring", "two passes enter scoring");
    match = submitDeadStoneProposal(match, BLACK, []);
    match = submitDeadStoneProposal(match, WHITE, []);
    assert.equal(match.phase, "finished", "matching dead-stone proposals finish the game");
    const score = getMatchScore(match);
    assert.equal(score.komi, 7.5);
    assert.ok(Number.isFinite(score.black) && Number.isFinite(score.white));
  } finally {
    await engine.close();
  }
});
