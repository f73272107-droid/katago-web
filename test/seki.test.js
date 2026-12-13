import test from "node:test";

// Independent seki (双活) acceptance-test contract.
//
// The production rules engine currently exposes group/liberty analysis and
// scoring, but does not expose an independent seki adjudicator. These TODOs
// are intentionally NOT counted as passing behavior. They must be converted
// into executable assertions when a rules-based adjudicator is implemented.
//
// Do not use the cropped diagrams 5-15/5-16 as full-board fixtures: their
// outside-board intersections are unknown. Do not fill unknown intersections
// with EMPTY. The original diagrams' documented seki result is not enough to
// reconstruct their missing 19x19 surroundings.

test.todo("classifies a fully specified, independently reviewed mutual-life position as seki");
test.todo("verifies both opposing groups' stones and exact distinct liberties on the full 19x19 board");
test.todo("rejects a false seki when either group has a legal capturing continuation");
test.todo("distinguishes seki from a group that is independently alive by two eyes");
test.todo("distinguishes seki from a dead group that can be captured by continued play");
test.todo("covers edge and corner seki without treating off-board points as liberties");
test.todo("blocks final seki adjudication when any required surrounding intersection is unknown");
test.todo("keeps seki adjudication separate from dead-stone proposal agreement and area scoring");
