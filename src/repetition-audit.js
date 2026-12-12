/**
 * Collapse overlapping one-step-shifted repetitions into one sustained cycle
 * episode. Individual detections remain available in the SGF replay result.
 */
export function groupRepetitionEpisodes(repetitions) {
  if (!Array.isArray(repetitions)) throw new TypeError("Repetitions must be an array.");
  const episodes = [];
  for (const item of repetitions) {
    const previous = episodes.at(-1);
    const sameRun = previous &&
      previous.cycleLength === item.cycleLength &&
      previous.classification === item.classification &&
      item.cycleStartMoveNumber === previous.lastDetectedStartMoveNumber + 1 &&
      item.repeatedAtMove === previous.lastRepeatedAtMove + 1;
    if (sameRun) {
      previous.lastRepeatedAtMove = item.repeatedAtMove;
      previous.lastDetectedStartMoveNumber = item.cycleStartMoveNumber;
      previous.repetitionCount += 1;
    } else {
      episodes.push({
        cycleStartMoveNumber: item.cycleStartMoveNumber,
        repeatedAtMove: item.repeatedAtMove,
        lastRepeatedAtMove: item.repeatedAtMove,
        lastDetectedStartMoveNumber: item.cycleStartMoveNumber,
        cycleLength: item.cycleLength,
        classification: item.classification ?? "unclassified-long-cycle",
        repetitionCount: 1,
      });
    }
  }
  return episodes;
}

/**
 * Compare machine cycle classifications with independently reviewed labels.
 * A missing annotation is never treated as a correct prediction.
 */
export function calculateRepetitionAudit(repetitions, annotations = []) {
  if (!Array.isArray(repetitions) || !Array.isArray(annotations)) {
    throw new TypeError("Repetitions and annotations must be arrays.");
  }
  const key = (item) => `${item.cycleStartMoveNumber}:${item.repeatedAtMove}`;
  const byInterval = new Map(annotations.map((item) => [key(item), item]));
  const seen = new Set();
  const report = {
    totalDetected: repetitions.length,
    independentlyReviewed: 0,
    unreviewed: 0,
    falsePositives: 0,
    falseNegatives: 0,
    unclassified: 0,
    correct: 0,
    cases: [],
  };
  for (const repetition of repetitions) {
    const predicted = repetition.classification ?? "unclassified-long-cycle";
    if (predicted === "unclassified-long-cycle") report.unclassified += 1;
    const annotation = byInterval.get(key(repetition));
    if (!annotation) {
      report.unreviewed += 1;
      report.cases.push({ ...repetition, status: "unreviewed" });
      continue;
    }
    seen.add(key(repetition));
    report.independentlyReviewed += 1;
    const expected = annotation.expectedClass;
    const isCorrect = predicted === expected;
    if (isCorrect) report.correct += 1;
    else if (predicted === "unclassified-long-cycle") report.falseNegatives += 1;
    else if (expected === "unclassified-long-cycle") report.falsePositives += 1;
    else {
      report.falsePositives += 1;
      report.falseNegatives += 1;
    }
    report.cases.push({
      ...repetition,
      expected,
      reviewer: annotation.reviewer ?? null,
      status: isCorrect ? "correct" : "mismatch",
    });
  }
  report.annotationsWithoutDetectedCycle = annotations.filter((item) => !seen.has(key(item))).length;
  report.reviewCoverage = report.totalDetected === 0
    ? 0 : report.independentlyReviewed / report.totalDetected;
  report.accuracyOnReviewed = report.independentlyReviewed === 0
    ? null : report.correct / report.independentlyReviewed;
  return report;
}
