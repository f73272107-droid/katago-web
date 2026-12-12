import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildHistoricalLocalPatternReport } from "../scripts/historical-local-pattern-report.js";

const readFixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test("1975 triple-ko report preserves before/after crops for all eight annotated ko captures", async () => {
  const report = buildHistoricalLocalPatternReport(
    await readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf"),
    await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf"),
  );
  const events = report.tripleKo1975.koCaptureEvents;
  assert.deepEqual(events.map((e) => e.move), [145, 146, 148, 149, 152, 153, 155, 156]);
  assert.deepEqual(events.map((e) => e.playedGo), ["K19", "T17", "J19", "T16", "T17", "K19", "T16", "J19"]);
  assert.deepEqual(events.map((e) => e.capturedGo), ["J19", "T16", "K19", "T17", "T16", "J19", "T17", "K19"]);
  for (const event of events) {
    assert.ok(event.region.before.text.length > 0);
    assert.ok(event.region.after.text.length > 0);
    assert.notEqual(event.region.before.text, event.region.after.text);
  }
});

test("1993 eternal-life report stores seven local cycle snapshots and verifies six full-board repeats", async () => {
  const report = buildHistoricalLocalPatternReport(
    await readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf"),
    await readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf"),
  );
  const cycle = report.eternalLife1993;
  assert.deepEqual(cycle.cycleMoves.map((m) => m.coordGo), ["A2", "E1", "C1", "A3", "B1", "D1"]);
  assert.deepEqual(cycle.fullBoardRepeats, [
    { priorMove: 322, repeatAtMove: 328, period: 6 },
    { priorMove: 323, repeatAtMove: 329, period: 6 },
    { priorMove: 324, repeatAtMove: 330, period: 6 },
    { priorMove: 325, repeatAtMove: 331, period: 6 },
    { priorMove: 326, repeatAtMove: 332, period: 6 },
    { priorMove: 327, repeatAtMove: 333, period: 6 },
  ]);
  assert.equal(cycle.localRegion.snapshots.length, 7);
  assert.equal(cycle.fullBoardRepeatVerified, true);
});

test("committed historical snapshot JSON matches the deterministic report generator", async () => {
  const [sgf1975, sgf1993, saved] = await Promise.all([
    readFixture("kato-masao-cho-chikun-triple-ko-1975.sgf"),
    readFixture("rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf"),
    readFile(new URL("./fixtures/historical-local-pattern-report.json", import.meta.url), "utf8"),
  ]);
  assert.deepEqual(JSON.parse(saved), buildHistoricalLocalPatternReport(sgf1975, sgf1993));
});
