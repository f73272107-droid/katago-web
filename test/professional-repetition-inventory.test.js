import test from "node:test";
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
    start: cycle.cycleStartMoveNumber,
    end: cycle.repeatedAtMove,
    length: cycle.cycleLength,
    classification: cycle.classification,
    koPoints: cycle.classification?.koPoints ?? [],
  }));
  console.log("1993_REPETITION_INTERVAL_INVENTORY", JSON.stringify(inventory));
  console.log("1993_REPETITION_COUNTS", JSON.stringify({
    total: inventory.length,
    unclassified: inventory.filter((x) => x.classification === "unclassified-long-cycle").length,
    candidates: inventory.filter((x) => x.classification !== "unclassified-long-cycle").length,
  }));
  assert.equal(replay.moves.length, 333);
  assert.ok(inventory.length > 0);
});
