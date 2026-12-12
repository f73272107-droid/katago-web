import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { replaySgf } from "../scripts/historical-replay-audit.js";
import {
  extractLocalBoardHistory,
  findLocalBoardRepetitions,
} from "../src/local-repetition-audit.js";
import { createMatch, playMatchMove, BLACK, WHITE } from "../src/session.js";

const readFixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test("1975 triple-ko audit independently extracts every state around all four source topology anchors", async () => {
  const [sgf, saved] = await Promise.all([
    readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf"),
    readFixture("historical-local-board-audit.json"),
  ]);
  const replay = replaySgf(sgf);
  const audit = JSON.parse(saved);
  const anchors = audit.tripleKo1975.cwiTopologyAnchors.anchors;
  assert.equal(replay.moveCount, 156);
  assert.deepEqual(replay.errors, []);
  assert.equal(anchors.length, 4);

  for (const anchor of anchors) {
    const history = extractLocalBoardHistory(replay.snapshots, replay.size, anchor.pointSgf, 3);
    assert.equal(history.length, 157, `${anchor.pointGo} must include the initial state and all 156 moves`);
    assert.deepEqual(history[anchor.stateAfterMove].rows, anchor.window.rows);
    assert.equal(history[anchor.stateAfterMove].key, anchor.window.rows.join("/"));
    const repeats = findLocalBoardRepetitions(history);
    assert.ok(repeats.every((item) => item.anchor === anchor.pointSgf));
    assert.ok(repeats.every((item) => item.period > 0));
    // Repeated local windows must be exact byte-for-byte row matches.
    for (const item of repeats) {
      assert.equal(history[item.priorMove].key, history[item.repeatAtMove].key);
    }
  }
});

test("1975 historical game does not trigger a false whole-board referee ruling", async () => {
  const sgf = await readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf");
  const parsed = [...sgf.matchAll(/;([BW])\[([a-s]{2})?\]/g)].map((m) => ({
    color: m[1] === "B" ? BLACK : WHITE,
    coord: m[2] || "",
  }));
  let match = createMatch();
  for (let i = 0; i < parsed.length; i += 1) {
    const move = parsed[i];
    assert.equal(move.color, i % 2 === 0 ? BLACK : WHITE);
    const x = move.coord.charCodeAt(0) - 97;
    const y = move.coord.charCodeAt(1) - 97;
    match = playMatchMove(match, x, y);
  }
  assert.equal(match.moveNumber, 156);
  assert.equal(match.phase, "playing");
  assert.equal(match.repetition, null);
  assert.equal(match.result, null);
  // The local audit must not silently promote a candidate to a final ruling.
});
