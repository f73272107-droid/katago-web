import test from "node:test";
import assert from "node:assert/strict";
import { calculateRepetitionAudit } from "../src/repetition-audit.js";

test("repetition audit separates false positives, false negatives, unclassified and unreviewed", () => {
  const repetitions = [
    { cycleStartMoveNumber: 10, repeatedAtMove: 16, classification: "triple-ko-candidate" },
    { cycleStartMoveNumber: 20, repeatedAtMove: 24, classification: "unclassified-long-cycle" },
    { cycleStartMoveNumber: 30, repeatedAtMove: 38, classification: "quadruple-ko-candidate" },
    { cycleStartMoveNumber: 40, repeatedAtMove: 44, classification: "eternal-life-candidate" },
  ];
  const annotations = [
    { cycleStartMoveNumber: 10, repeatedAtMove: 16, expectedClass: "triple-ko-candidate", reviewer: "reviewer-A" },
    { cycleStartMoveNumber: 20, repeatedAtMove: 24, expectedClass: "eternal-life-candidate", reviewer: "reviewer-A" },
    { cycleStartMoveNumber: 30, repeatedAtMove: 38, expectedClass: "unclassified-long-cycle", reviewer: "reviewer-B" },
  ];
  const report = calculateRepetitionAudit(repetitions, annotations);
  assert.equal(report.totalDetected, 4);
  assert.equal(report.independentlyReviewed, 3);
  assert.equal(report.unreviewed, 1);
  assert.equal(report.falsePositives, 1);
  assert.equal(report.falseNegatives, 2);
  assert.equal(report.unclassified, 1);
  assert.equal(report.correct, 1);
  assert.equal(report.reviewCoverage, 0.75);
  assert.equal(report.accuracyOnReviewed, 1 / 3);
});
