import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  BLACK, WHITE, classifyRepetitionCycle, adjudicateRepetition, scoreArea,
} from "../src/game.js";
import { replaySgf } from "../scripts/historical-replay-audit.js";

const readFixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const point = (coord) => (coord.charCodeAt(1) - 97) * 19 + coord.charCodeAt(0) - 97;
const engineMoves = (moves) => moves.map((move) => ({
  color: move.color === "B" ? BLACK : WHITE,
  point: point(move.coord),
  capturedPoints: move.captured.map(point),
}));

test("1993 six-move whole-board cycle is recognized only as an eternal-life candidate", async () => {
  const sgf = await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
  const replay = replaySgf(sgf);
  const cycle = engineMoves(replay.moves.slice(322, 328));
  const classification = classifyRepetitionCycle(cycle, 6);
  assert.equal(classification.kind, "eternal-life-candidate");
  assert.equal(classification.confidence, "candidate");
  assert.equal(classification.koPoints.length, 1);
  assert.equal(classification.koPairs, 1);
});

test("six-move cycles without the reciprocal multi-stone exchange remain unclassified", () => {
  const cycle = [
    { color: BLACK, point: 100, capturedPoints: [10] },
    { color: WHITE, point: 200, capturedPoints: [] },
    { color: BLACK, point: 300, capturedPoints: [] },
    { color: WHITE, point: 10, capturedPoints: [100] },
    { color: BLACK, point: 201, capturedPoints: [] },
    { color: WHITE, point: 301, capturedPoints: [] },
  ];
  assert.equal(classifyRepetitionCycle(cycle, 6).kind, "unclassified-long-cycle");
});

test("a three-pair six-move exchange remains unclassified without topology proof", () => {
  const cycle = [
    { color: BLACK, point: 100, capturedPoints: [10] },
    { color: WHITE, point: 101, capturedPoints: [11] },
    { color: BLACK, point: 102, capturedPoints: [12] },
    { color: WHITE, point: 10, capturedPoints: [100] },
    { color: BLACK, point: 11, capturedPoints: [101] },
    { color: WHITE, point: 12, capturedPoints: [102] },
  ];
  const result = classifyRepetitionCycle(cycle, 6);
  assert.equal(result.kind, "unclassified-long-cycle");
  assert.equal(result.confidence, "unclassified");
  assert.equal(result.koPairs, 3);
});


test("two independent reciprocal ko exchanges in crossed order remain unclassified", () => {
  // This shape can arise from two separate one-stone ko sites. Move order
  // alone is not evidence of an eternal-life or double-ko topology.
  const cycle = [
    { color: BLACK, point: 100, capturedPoints: [10] },
    { color: WHITE, point: 200, capturedPoints: [20] },
    { color: BLACK, point: 20, capturedPoints: [200] },
    { color: WHITE, point: 10, capturedPoints: [100] },
  ];
  const result = classifyRepetitionCycle(cycle, 4);
  assert.equal(result.kind, "unclassified-long-cycle");
  assert.equal(result.confidence, "unclassified");
  assert.equal(result.koPairs, 2);
});

test("historical no-result is an explicit referee action and cannot be area-scored", () => {
  const pending = {
    phase: "repetition-adjudication",
    repetition: { kind: "eternal-life-candidate" },
    result: null,
  };
  const ruled = adjudicateRepetition(pending, "no-result");
  assert.equal(ruled.phase, "finished");
  assert.equal(ruled.result.type, "no-result");
  assert.throws(() => scoreArea(ruled), /repetition ruling cannot be area-scored/);
});
