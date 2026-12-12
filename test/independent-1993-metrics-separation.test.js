import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const replay = JSON.parse(readFileSync(
  new URL("./fixtures/rin-kaiho-komatsu-hideki-1993-independent-replay.json", import.meta.url),
  "utf8",
));
const metrics = JSON.parse(readFileSync(
  new URL("./fixtures/rin-kaiho-komatsu-hideki-1993-metrics.json", import.meta.url),
  "utf8",
));

test("local-shape labels and whole-board repetition metrics use separate denominators", () => {
  const moves = replay.replay.moves;
  const repeated = moves.filter((move) => move.repeatOf !== null);
  const nonRepeating = moves.filter((move) => move.repeatOf === null);

  assert.equal(metrics.wholeBoardRepetitionDetection.replayedMoveCount, moves.length);
  assert.equal(metrics.wholeBoardRepetitionDetection.repeatedBoardSnapshots, repeated.length);
  assert.equal(metrics.wholeBoardRepetitionDetection.nonRepeatingMoveSnapshots, nonRepeating.length);
  assert.equal(metrics.wholeBoardRepetitionDetection.uniqueBoardSnapshotsIncludingInitialPosition,
    replay.replay.uniqueBoardSnapshots);

  assert.equal(metrics.localShapeAnnotations.moveLevel.positive, 0);
  assert.equal(metrics.localShapeAnnotations.moveLevel.negative, 0);
  assert.equal(metrics.localShapeAnnotations.moveLevel.unclassified, repeated.length);
  assert.equal(metrics.localShapeAnnotations.excludedFromLocalShapeDenominator, nonRepeating.length);
  assert.equal(metrics.localShapeAnnotations.precision, null);
  assert.equal(metrics.localShapeAnnotations.recall, null);
});

test("six repeated snapshots are counted as one sustained episode, not six games", () => {
  assert.equal(metrics.wholeBoardRepetitionDetection.repeatIntervals.length, 6);
  assert.equal(metrics.wholeBoardRepetitionDetection.sustainedEpisodes, 1);
  assert.equal(metrics.localShapeAnnotations.episodeLevel.positive, 1);
  assert.equal(metrics.localShapeAnnotations.episodeLevel.label, "eternal-ko-episode");
});
