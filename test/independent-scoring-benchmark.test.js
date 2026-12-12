import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  BLACK, WHITE, EMPTY, createGame, passTurn, proposeDeadStones, scoreArea,
} from "../src/game.js";

const fixturePath = resolve(dirname(fileURLToPath(import.meta.url)),
  "fixtures/independent-rules-benchmark.json");
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const colorFromCell = (cell) => cell === "B" ? BLACK : cell === "W" ? WHITE : EMPTY;

for (const benchmark of fixture.scoringBenchmarks.cases) {
  test(`manual scoring benchmark: ${benchmark.caseId}`, () => {
    const board = [...benchmark.board].map(colorFromCell);
    assert.equal(board.length, 361, "benchmark must define all 361 intersections");

    let game = createGame({
      board,
      komi: benchmark.komi,
    });
    game = passTurn(game);
    game = passTurn(game);
    game = proposeDeadStones(game, BLACK, benchmark.agreedDeadStones);
    game = proposeDeadStones(game, WHITE, benchmark.agreedDeadStones);

    const actual = scoreArea(game);
    assert.deepEqual(actual, {
      ...benchmark.expected,
      winner: benchmark.expected.winner === "B"
        ? BLACK
        : benchmark.expected.winner === "W" ? WHITE : null,
    });
  });
}
