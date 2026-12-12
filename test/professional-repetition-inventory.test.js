import test from "node:test";
import assert from "node:assert/strict";
import { groupRepetitionEpisodes } from "../src/repetition-audit.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parseSgfCollection, replaySgfMainLine } from "../src/sgf.js";

test("emit reproducible 1993 professional-record repetition interval inventory", () => {
  const path = resolve(dirname(fileURLToPath(import.meta.url)),
    "fixtures/rin-kaiho-komatsu-hideki-eternal-ko-1993.sgf");
  const [tree] = parseSgfCollection(readFileSync(path, "utf8"));
  const replay = replaySgfMainLine(tree, {
    repetitionMode: "chinese-adjudication",
    continueAfterRepetition: true,
  });
  const inventory = replay.repetitions.map((cycle) => ({
    cycleStartMoveNumber: cycle.cycleStartMoveNumber,
    repeatedAtMove: cycle.repeatedAtMove,
    cycleLength: cycle.cycleLength,
    classification: cycle.classification,
    koPoints: cycle.classification?.koPoints ?? [],
  }));
  const episodes = groupRepetitionEpisodes(inventory);
  console.log("1993_REPETITION_INTERVAL_INVENTORY", JSON.stringify(inventory));
  console.log("1993_REPETITION_EPISODES", JSON.stringify(episodes));
  console.log("1993_REPETITION_COUNTS", JSON.stringify({
    total: inventory.length,
    unclassified: inventory.filter((x) => x.classification === "unclassified-long-cycle").length,
    candidates: inventory.filter((x) => x.classification !== "unclassified-long-cycle").length,
  }));
  assert.equal(replay.moves.length, 333);
  assert.equal(inventory.length, 6);
  assert.equal(episodes.length, 1);
  assert.deepEqual(episodes[0], {
    cycleStartMoveNumber: 322,
    repeatedAtMove: 328,
    lastRepeatedAtMove: 333,
    lastDetectedStartMoveNumber: 327,
    cycleLength: 6,
    classification: "unclassified-long-cycle",
    repetitionCount: 6,
  });
});
