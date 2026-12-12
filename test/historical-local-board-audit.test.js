import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { replaySgf } from "../scripts/historical-replay-audit.js";

const readFixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const readJson = async (name) => JSON.parse(await readFixture(name));
const goColumn = (x) => String.fromCharCode(65 + x + (x >= 8 ? 1 : 0));
const goCoord = (sgf) => {
  const x = sgf.charCodeAt(0) - 97;
  const y = sgf.charCodeAt(1) - 97;
  return `${goColumn(x)}${19 - y}`;
};
const localPatch = (snapshot, center, radius = 3) => {
  const x0 = center.charCodeAt(0) - 97;
  const y0 = center.charCodeAt(1) - 97;
  const rows = [];
  for (let y = Math.max(0, y0 - radius); y <= Math.min(18, y0 + radius); y += 1) {
    let row = "";
    for (let x = Math.max(0, x0 - radius); x <= Math.min(18, x0 + radius); x += 1) {
      row += snapshot[y * 19 + x];
    }
    rows.push(row);
  }
  const left = Math.max(0, x0 - radius);
  const top = Math.max(0, y0 - radius);
  return { origin: `${goColumn(left)}${19 - top}`, rows };
};

test("1975 triple-ko audit stores before/after local boards for all eight annotated ko captures", async () => {
  const report = await readJson("historical-local-board-audit.json");
  const sgf = await readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf");
  const replay = replaySgf(sgf);
  const expected = [
    [145, "ja", "ia"], [146, "sc", "sd"], [148, "ia", "ja"], [149, "sd", "sc"],
    [152, "sc", "sd"], [153, "ja", "ia"], [155, "sd", "sc"], [156, "ia", "ja"],
  ];
  assert.equal(report.tripleKo1975.moves.length, 8);
  for (const [index, [moveNumber, played, captured]] of expected.entries()) {
    const item = report.tripleKo1975.moves[index];
    const move = replay.moves[moveNumber - 1];
    assert.equal(item.move, moveNumber);
    assert.equal(move.coord, played);
    assert.deepEqual(move.captured, [captured]);
    assert.equal(item.playedGo, goCoord(played));
    assert.equal(item.capturedGo, goCoord(captured));
    assert.deepEqual(item.before, localPatch(replay.snapshots[moveNumber - 1], captured));
    assert.deepEqual(item.after, localPatch(replay.snapshots[moveNumber], captured));
  }
});

test("1993 eternal-life audit stores six local and full-board cycle snapshots", async () => {
  const report = await readJson("historical-local-board-audit.json");
  const sgf = await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
  const replay = replaySgf(sgf);
  assert.equal(report.eternalLife1993.snapshots.length, 6);
  for (let index = 0; index < 6; index += 1) {
    const stateAfterMove = 322 + index;
    const nextMove = stateAfterMove + 1;
    const item = report.eternalLife1993.snapshots[index];
    assert.equal(item.stateAfterMove, stateAfterMove);
    assert.equal(item.fullBoardSnapshot, replay.snapshots[stateAfterMove]);
    assert.equal(item.nextMoveGo, goCoord(replay.moves[nextMove - 1].coord));
    assert.deepEqual(item.nextMoveCapturedSgf, replay.moves[nextMove - 1].captured);
    assert.equal(replay.snapshots[stateAfterMove], replay.snapshots[stateAfterMove + 6]);
  }
  assert.equal(report.eternalLife1993.allSixFullBoardPairsIdentical, true);
  assert.deepEqual(
    report.eternalLife1993.fullBoardRepeatPairs.map(({ firstMove, repeatMove, identical }) => [firstMove, repeatMove, identical]),
    Array.from({ length: 6 }, (_, i) => [322 + i, 328 + i, true]),
  );
});
