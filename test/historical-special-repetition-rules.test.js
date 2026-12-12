import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  BLACK,
  WHITE,
  adjudicateRepetition,
  classifyRepetitionCycle,
  createGame,
  playMove,
} from "../src/game.js";
import { replaySgf } from "../scripts/historical-replay-audit.js";
import { createMatch, playMatchMove, ruleOnMatchRepetition } from "../src/session.js";

const readFixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const sgfMoves = (sgf) => [...sgf.matchAll(/;([BW])\x5B([a-s]{2})?\x5D/g)].map((m) => ({
  color: m[1] === "B" ? BLACK : WHITE,
  coord: m[2] || "",
}));
const xy = (coord) => ({ x: coord.charCodeAt(0) - 97, y: coord.charCodeAt(1) - 97 });

test("three reciprocal one-stone exchanges alone do not prove a triple-ko topology", () => {
  const cycle = [
    { color: BLACK, point: 100, capturedPoints: [101] },
    { color: WHITE, point: 200, capturedPoints: [201] },
    { color: BLACK, point: 300, capturedPoints: [301] },
    { color: WHITE, point: 101, capturedPoints: [100] },
    { color: BLACK, point: 201, capturedPoints: [200] },
    { color: WHITE, point: 301, capturedPoints: [300] },
  ];
  assert.deepEqual(classifyRepetitionCycle(cycle, 6), {
    kind: "unclassified-long-cycle",
    confidence: "unclassified",
    koPoints: [101, 201, 301],
    koPairs: 3,
  });

  const incomplete = cycle.slice(0, 4);
  assert.equal(classifyRepetitionCycle(incomplete, 4).kind, "unclassified-long-cycle");
});

test("1975 historical triple-ko record retains all eight annotated one-stone captures without claiming full-board repetition", async () => {
  const sgf = await readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf");
  const parsed = sgfMoves(sgf);
  const audit = replaySgf(sgf);
  assert.equal(audit.moveCount, 156);
  assert.deepEqual(audit.errors, []);
  assert.deepEqual(audit.repeats, []);

  const expected = [
    [145, "ja", "ia"], [146, "sc", "sd"], [148, "ia", "ja"], [149, "sd", "sc"],
    [152, "sc", "sd"], [153, "ja", "ia"], [155, "sd", "sc"], [156, "ia", "ja"],
  ];
  for (const [moveNumber, played, captured] of expected) {
    assert.equal(parsed[moveNumber - 1].coord, played);
    assert.deepEqual(audit.moves[moveNumber - 1].captured, [captured]);
  }
  // This is deliberately a coverage assertion, not a proof of triple-ko adjudication:
  // the SGF's full-board position does not repeat and the full local topology needs
  // its own complete point-by-point rule fixture and referee corroboration.
});

test("1993 six-move eternal-life record reaches repetition-adjudication and accepts explicit no-result ruling", async () => {
  const sgf = await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
  const parsed = sgfMoves(sgf);
  const replay = replaySgf(sgf);
  assert.equal(replay.moveCount, 333);
  assert.deepEqual(replay.errors, []);
  assert.equal(replay.snapshots[322], replay.snapshots[328]);

  let game = createGame({ repetitionMode: "chinese-adjudication" });
  for (let index = 0; index < 328; index += 1) {
    const move = parsed[index];
    assert.equal(move.color, index % 2 === 0 ? BLACK : WHITE);
    const { x, y } = xy(move.coord);
    assert.doesNotThrow(() => { game = playMove(game, x, y); }, `historical move ${index + 1}`);
  }
  assert.equal(game.moveNumber, 328);
  assert.equal(game.phase, "repetition-adjudication");
  assert.equal(game.repetition?.cycleLength, 6);

  const ruled = adjudicateRepetition(game, "no-result");
  assert.equal(ruled.phase, "finished");
  assert.deepEqual(ruled.result, { type: "no-result", reason: "long-cycle" });
});


test("1993 six-move cycle is replayed through the official match API and requires an explicit referee ruling", async () => {
  const sgf = await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
  const parsed = sgfMoves(sgf);
  let match = createMatch({ repetitionOutcomes: ["no-result"] });
  for (let index = 0; index < 328; index += 1) {
    const move = parsed[index];
    const { x, y } = xy(move.coord);
    assert.doesNotThrow(() => { match = playMatchMove(match, x, y); }, `official match move ${index + 1}`);
  }
  assert.equal(match.phase, "repetition-adjudication");
  assert.equal(match.repetition?.cycleLength, 6);
  assert.equal(match.repetition?.classification?.kind, "eternal-life-candidate");
  const ruled = ruleOnMatchRepetition(match, "no-result");
  assert.equal(ruled.phase, "finished");
  assert.equal(ruled.result.type, "no-result");
});

test("the historical six-move episode is a full-board closed cycle, not six independent cycles", async () => {
  const sgf = await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
  const replay = replaySgf(sgf);
  const repeated = replay.repeats.filter((entry) => entry.period === 6);
  assert.equal(repeated.length, 6);
  assert.deepEqual(repeated.map((entry) => entry.repeatAtMove - entry.priorMove), [6, 6, 6, 6, 6, 6]);
  assert.equal(replay.snapshots[322], replay.snapshots[328]);
  assert.equal(replay.snapshots[327], replay.snapshots[333]);
});
