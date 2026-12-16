import test from "node:test";
import assert from "node:assert/strict";
import {
  getKataGoCandidates,
  formatKataGoWinrate,
  formatKataGoScoreLead,
} from "../src/katago-analysis.js";

test("reads the Worker callback candidate field and limits the panel to five", () => {
  const candidates = Array.from({ length: 7 }, (_, index) => ({ move: `A${index + 1}` }));
  assert.equal(getKataGoCandidates({ "候选着法": candidates }).length, 5);
  assert.equal(getKataGoCandidates({ candidates: [{ move: "D4" }] })[0].move, "D4");
  assert.deepEqual(getKataGoCandidates({}), []);
});

test("formats winrate and score lead without inventing missing values", () => {
  assert.equal(formatKataGoWinrate(0.973), "97.3%");
  assert.equal(formatKataGoWinrate(null), "—");
  assert.equal(formatKataGoScoreLead(7.5), "+7.50 目");
  assert.equal(formatKataGoScoreLead(-1.25), "−1.25 目");
  assert.equal(formatKataGoScoreLead(undefined), "—");
});
