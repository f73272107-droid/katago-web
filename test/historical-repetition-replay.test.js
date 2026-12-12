import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { replaySgf } from "../scripts/historical-replay-audit.js";

const readFixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test("1975 Kato–Cho triple-ko SGF replays all 156 alternating legal placements", async () => {
  const sgf = await readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf");
  const replay = replaySgf(sgf);
  assert.equal(replay.size, 19);
  assert.equal(replay.moveCount, 156);
  assert.deepEqual(replay.errors, []);
  assert.equal(replay.repeats.length, 0);

  // Move numbers independently cross-checked against British Go Journal No. 62:
  // these eight moves are annotated as ko captures in its final diagram.
  const koCaptureMoves = [145, 146, 148, 149, 152, 153, 155, 156];
  for (const moveNumber of koCaptureMoves) {
    const move = replay.moves[moveNumber - 1];
    assert.equal(move.captured.length, 1, `move ${moveNumber} should capture one stone`);
  }
});

test("1993 Rin–Komatsu eternal-life SGF replays 333 moves and its six-move board cycle", async () => {
  const sgf = await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
  const replay = replaySgf(sgf);
  assert.equal(replay.size, 19);
  assert.equal(replay.moveCount, 333);
  assert.deepEqual(replay.errors, []);
  assert.deepEqual(
    replay.repeats.filter((repeat) => repeat.period === 6),
    [
      { priorMove: 322, repeatAtMove: 328, period: 6 },
      { priorMove: 323, repeatAtMove: 329, period: 6 },
      { priorMove: 324, repeatAtMove: 330, period: 6 },
      { priorMove: 325, repeatAtMove: 331, period: 6 },
      { priorMove: 326, repeatAtMove: 332, period: 6 },
      { priorMove: 327, repeatAtMove: 333, period: 6 },
    ],
  );
  assert.equal(replay.snapshots[322], replay.snapshots[328]);
  assert.equal(replay.snapshots[327], replay.snapshots[333]);

  const cycleMoves = replay.moves.slice(322, 328);
  assert.deepEqual(cycleMoves.map((move) => move.coord), ["ar", "es", "cs", "aq", "bs", "ds"]);
  assert.deepEqual(cycleMoves.map((move) => move.captured), [
    ["aq"], [], ["ds", "es"], ["ar"], [], ["cs", "bs"],
  ]);
});
