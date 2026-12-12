import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { replaySgf } from "../scripts/historical-replay-audit.js";

const read = (path) => readFile(new URL(path, import.meta.url));
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const moveSequence = (data) => [...data.toString("utf8").matchAll(/;([BW])\[([a-s]{2})?\]/g)]
  .map((m) => [m[1], m[2] || ""]);

test("preserved 1975 SGF from CWI archive mirror retains exact extracted bytes and 156-move sequence", async () => {
  const [source, project] = await Promise.all([
    read("../test/fixtures/source-copies/cwi-archive-mirror/triple_ko_4.sgf"),
    read("../test/fixtures/kato-masao-cho-chikun-triple-ko-1975.sgf"),
  ]);
  assert.equal(source.length, 1090);
  assert.equal(sha256(source), "b61ee2c43c9c008ed5a90b977683ef77cc355147b8ac8beaeb6adc0433981544");
  assert.equal(moveSequence(source).length, 156);
  assert.deepEqual(moveSequence(source), moveSequence(project));
  const sourceReplay = replaySgf(source.toString("utf8"));
  const projectReplay = replaySgf(project.toString("utf8"));
  assert.equal(sourceReplay.moveCount, 156);
  assert.equal(projectReplay.moveCount, 156);
  assert.ok(sourceReplay.moves.every((move) => move.legal));
  assert.ok(projectReplay.moves.every((move) => move.legal));
  // This replay checks whole-board repetition. The triple-ko fight is a local cycle,
  // so do not mislabel the absence of a repeated whole-board snapshot as "no ko".
  assert.deepEqual(sourceReplay.repeats, []);
  assert.deepEqual(projectReplay.repeats, []);
  assert.deepEqual(
    sourceReplay.moves.slice(141).map(({ move, color, coord, captured }) => ({ move, color, coord, captured })),
    [
      { move: 142, color: "W", coord: "sc", captured: ["sd", "se"] },
      { move: 143, color: "B", coord: "sd", captured: ["sc"] },
      { move: 144, color: "W", coord: "se", captured: [] },
      { move: 145, color: "B", coord: "ja", captured: ["ia"] },
      { move: 146, color: "W", coord: "sc", captured: ["sd"] },
      { move: 147, color: "B", coord: "sa", captured: ["ra", "rb"] },
      { move: 148, color: "W", coord: "ia", captured: ["ja"] },
      { move: 149, color: "B", coord: "sd", captured: ["sc"] },
      { move: 150, color: "W", coord: "rb", captured: [] },
      { move: 151, color: "B", coord: "ra", captured: ["rb"] },
      { move: 152, color: "W", coord: "sc", captured: ["sd"] },
      { move: 153, color: "B", coord: "ja", captured: ["ia"] },
      { move: 154, color: "W", coord: "pa", captured: ["oa"] },
      { move: 155, color: "B", coord: "sd", captured: ["sc"] },
      { move: 156, color: "W", coord: "ia", captured: ["ja"] },
    ],
  );
  assert.deepEqual(sourceReplay.errors, []);
  assert.deepEqual(projectReplay.errors, []);
  assert.deepEqual(sourceReplay.moves.map(({ color, coord, captured }) => ({ color, coord, captured })), projectReplay.moves.map(({ color, coord, captured }) => ({ color, coord, captured })));
  assert.deepEqual(sourceReplay.snapshots, projectReplay.snapshots);
  assert.deepEqual(sourceReplay.repeats, projectReplay.repeats);
  assert.notDeepEqual(source, project);
});

test("preserved 1993 SGF from CWI archive mirror retains exact extracted bytes and 333-move sequence", async () => {
  const [source, project] = await Promise.all([
    read("../test/fixtures/source-copies/cwi-archive-mirror/eternal_life_2.sgf"),
    read("../test/fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf"),
  ]);
  assert.equal(source.length, 2207);
  assert.equal(sha256(source), "5d69508ad74379d2622a16dee6099867518815f9f5eaf0a54eb9c91e053077bf");
  assert.equal(moveSequence(source).length, 333);
  assert.deepEqual(moveSequence(source), moveSequence(project));
  const sourceReplay = replaySgf(source.toString("utf8"));
  const projectReplay = replaySgf(project.toString("utf8"));
  assert.equal(sourceReplay.moveCount, 333);
  assert.equal(projectReplay.moveCount, 333);
  assert.ok(sourceReplay.moves.every((move) => move.legal));
  assert.ok(projectReplay.moves.every((move) => move.legal));
  assert.deepEqual(sourceReplay.repeats, [
    { priorMove: 322, repeatAtMove: 328, period: 6 },
    { priorMove: 323, repeatAtMove: 329, period: 6 },
    { priorMove: 324, repeatAtMove: 330, period: 6 },
    { priorMove: 325, repeatAtMove: 331, period: 6 },
    { priorMove: 326, repeatAtMove: 332, period: 6 },
    { priorMove: 327, repeatAtMove: 333, period: 6 },
  ]);
  assert.deepEqual(sourceReplay.errors, []);
  assert.deepEqual(projectReplay.errors, []);
  assert.deepEqual(sourceReplay.moves.map(({ color, coord, captured }) => ({ color, coord, captured })), projectReplay.moves.map(({ color, coord, captured }) => ({ color, coord, captured })));
  assert.deepEqual(sourceReplay.snapshots, projectReplay.snapshots);
  assert.deepEqual(sourceReplay.repeats, projectReplay.repeats);
  assert.notDeepEqual(source, project);
});
