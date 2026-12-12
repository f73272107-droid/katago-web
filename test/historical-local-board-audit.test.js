import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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


test("attributed CWI archive-mirror copies preserve the same move sequences but are not byte-identical to project fixtures", async () => {
  const cases = [
    {
      project: "kato-masao-cho-chikun-triple-ko-1975.sgf",
      mirror: "source-copies/cwi-archive-mirror/triple_ko_4.sgf",
      projectBytes: 1081,
      mirrorBytes: 1090,
      projectSha256: "2151c45cb392597d2dc75cb0c6ecae75e842f1a578d40fdd465d27a0984f3803",
      mirrorSha256: "b61ee2c43c9c008ed5a90b977683ef77cc355147b8ac8beaeb6adc0433981544",
      moves: 156,
    },
    {
      project: "rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf",
      mirror: "source-copies/cwi-archive-mirror/eternal_life_2.sgf",
      projectBytes: 2411,
      mirrorBytes: 2207,
      projectSha256: "37361ef6b40747de57965753a59674d2a475f3bdc1f613abafe927f8c50d6c3e",
      mirrorSha256: "5d69508ad74379d2622a16dee6099867518815f9f5eaf0a54eb9c91e053077bf",
      moves: 333,
    },
  ];
  const moveTokens = (sgf) => [...sgf.matchAll(/;([BW])\\[([a-s]{2})?\\]/g)].map((m) => `${m[1]}[${m[2] || ""}]`);
  const hash = (data) => createHash("sha256").update(data).digest("hex");
  for (const item of cases) {
    const project = await readFixture(item.project);
    const mirror = await readFixture(item.mirror);
    assert.equal(Buffer.byteLength(project), item.projectBytes);
    assert.equal(Buffer.byteLength(mirror), item.mirrorBytes);
    assert.equal(hash(project), item.projectSha256);
    assert.equal(hash(mirror), item.mirrorSha256);
    assert.equal(moveTokens(project).length, item.moves);
    assert.equal(moveTokens(mirror).length, item.moves);
    assert.deepEqual(moveTokens(project), moveTokens(mirror));
    assert.notEqual(project, mirror);
  }
});
