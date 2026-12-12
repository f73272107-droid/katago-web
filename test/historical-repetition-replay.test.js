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


test("SGF parser follows the first variation and unescapes property values", () => {
  const sgf = "(;GM[1]SZ[5]C[escaped \\] bracket \\\\ slash];B[aa](;W[bb])(;W[cc]))";
  const replay = replaySgf(sgf);
  assert.equal(replay.moveCount, 2);
  assert.deepEqual(replay.moves.map((move) => move.coord), ["aa", "bb"]);
  assert.equal(replay.selectedVariation, "first");
  assert.deepEqual(replay.errors, []);
});

test("SGF setup stones, rectangular ranges, PL and pass nodes are replayed", () => {
  const replay = replaySgf("(;SZ[5]AB[aa:bb]AW[cc]PL[W];W[];B[dd])");
  assert.equal(replay.moveCount, 2);
  assert.equal(replay.moves[0].pass, true);
  assert.equal(replay.snapshots[0][0], "B");
  assert.equal(replay.snapshots[0][1], "B");
  assert.equal(replay.snapshots[0][5], "B");
  assert.equal(replay.snapshots[0][6], "B");
  assert.equal(replay.snapshots[0][12], "W");
  assert.equal(replay.snapshots[2][18], "B");
  assert.deepEqual(replay.errors, []);
});

test("illegal suicide is reported and the board is rolled back", () => {
  // White stones occupy all four orthogonal neighbors; Black has no adjacent
  // friendly group to connect to and cannot capture any of the White stones.
  const replay = replaySgf("(;SZ[3]AW[ba][ab][bc][cb];B[bb])");
  assert.deepEqual(replay.errors.map((error) => error.type), ["suicide"]);
  assert.equal(replay.moves[0].legal, false);
  assert.equal(replay.snapshots[0], replay.snapshots[1]);
});

test("stopOnError halts before replaying later SGF moves", () => {
  const replay = replaySgf("(;SZ[5];B[aa];W[aa];B[bb])", { stopOnError: true });
  assert.equal(replay.stoppedOnError, true);
  assert.equal(replay.moveCount, 2);
  assert.deepEqual(replay.errors.map((error) => error.type), ["occupied-point"]);
});

test("invalid coordinates and out-of-turn moves are explicitly reported", () => {
  const replay = replaySgf("(;SZ[5];W[aa];B[zz])");
  assert.deepEqual(replay.errors.map((error) => error.type), ["turn-order", "out-of-bounds"]);
  assert.equal(replay.moves[0].legal, false);
  assert.equal(replay.moves[1].legal, false);
  assert.equal(replay.snapshots[0], replay.snapshots[1], "out-of-turn move must not change the board");
  assert.equal(replay.snapshots[1], replay.snapshots[2], "invalid-coordinate move must not change the board");
});


test("supports rectangular SGF boards and width-based coordinate indexing", () => {
  const replay = replaySgf("(;GM[1]FF[4]SZ[3:5];B[cb])");
  assert.equal(replay.width, 3);
  assert.equal(replay.height, 5);
  assert.equal(replay.snapshots[1].length, 15);
  assert.equal(replay.snapshots[1][5], "B");
  assert.deepEqual(replay.errors, []);
});

test("allows explicit selection of a non-first variation", () => {
  const sgf = "(;SZ[5];B[aa](;W[bb])(;W[cc]))";
  const replay = replaySgf(sgf, { variationPath: [1] });
  assert.deepEqual(replay.moves.map((move) => move.coord), ["aa", "cc"]);
  assert.deepEqual(replay.errors, []);
});

test("selects a requested game from an SGF collection", () => {
  const sgf = "(;GM[1]SZ[5];B[aa])(;GM[1]SZ[3:5];B[cb])";
  const replay = replaySgf(sgf, { gameIndex: 1 });
  assert.equal(replay.gameIndex, 1);
  assert.equal(replay.width, 3);
  assert.equal(replay.height, 5);
  assert.deepEqual(replay.moves.map((move) => move.coord), ["cb"]);
});

test("normalizes historical mixed-case SGF property identifiers", () => {
  const replay = replaySgf("(;GaMe[1]SiZe[5];Black[aa])");
  assert.equal(replay.moveCount, 1);
  assert.deepEqual(replay.errors, []);
});

test("recognizes legacy tt pass only for FF3, not FF4", () => {
  const legacy = replaySgf("(;FF[3]SZ[19];B[tt])");
  assert.equal(legacy.moves[0].pass, true);
  assert.deepEqual(legacy.errors, []);

  const modern = replaySgf("(;FF[4]SZ[19];B[tt])");
  assert.equal(modern.moves[0].pass, false);
  assert.deepEqual(modern.errors.map((error) => error.type), ["out-of-bounds"]);
});
