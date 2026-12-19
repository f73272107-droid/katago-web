import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE, EMPTY, createGame, playMove, isLegalMove } from "../src/game.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parseSgfCollection, parseSgfBytes, replaySgfMainLine } from "../src/sgf.js";

test("parses and replays a 19x19 SGF main line with captures and passes", () => {
  const sgf = "(;FF[4]GM[1]SZ[19]KM[7.5]PB[Black]PW[White];B[aa];W[bb];B[];W[tt])";
  const [tree] = parseSgfCollection(sgf);
  const result = replaySgfMainLine(tree);
  assert.equal(result.moves.length, 4);
  assert.equal(result.moves[2].pass, true);
  assert.equal(result.moves[3].pass, true);
  assert.equal(result.game.consecutivePasses, 2);
  assert.equal(result.game.komi, 7.5);
});

test("rejects move properties in the SGF root node instead of silently dropping them", () => {
  const [blackMove] = parseSgfCollection("(;FF[4]SZ[19]B[aa])");
  const [bothMoves] = parseSgfCollection("(;FF[4]SZ[19]B[aa]W[bb])");
  assert.throws(() => replaySgfMainLine(blackMove), /root node cannot contain move properties/);
  assert.throws(() => replaySgfMainLine(bothMoves), /root node cannot contain move properties/);
});

test("decodes FF[4] SGF UTF-8 text using the root CA property", () => {
  const bytes = new TextEncoder().encode("(;FF[4]CA[UTF-8]SZ[19]PB[赵治勋]C[棋谱注释])");
  const [tree] = parseSgfBytes(bytes);
  assert.equal(tree.sequence[0].PB[0], "赵治勋");
  assert.equal(tree.sequence[0].C[0], "棋谱注释");
});

test("uses ISO-8859-1 as the default SGF charset when CA is absent", () => {
  const prefix = new TextEncoder().encode("(;FF[4]SZ[19]PB[Caf");
  const suffix = new TextEncoder().encode("])");
  const bytes = new Uint8Array(prefix.length + 1 + suffix.length);
  bytes.set(prefix);
  bytes[prefix.length] = 0xe9;
  bytes.set(suffix, prefix.length + 1);
  const [tree] = parseSgfBytes(bytes);
  assert.equal(tree.sequence[0].PB[0], "Café");
});

test("rejects empty declared SGF character encodings", () => {
  assert.throws(
    () => parseSgfBytes(new TextEncoder().encode("(;FF[4]CA[]SZ[19])")),
    /CA character encoding must not be empty/
  );
  assert.throws(
    () => parseSgfBytes(new TextEncoder().encode("(;FF[4]CA[   ]SZ[19])")),
    /CA character encoding must not be empty/
  );
});

test("rejects unsupported or malformed declared SGF character encodings", () => {
  assert.throws(
    () => parseSgfBytes(new TextEncoder().encode("(;FF[4]CA[not-a-real-charset]SZ[19])")),
    /Unsupported or invalid SGF character encoding/,
  );
  const prefix = new TextEncoder().encode("(;FF[4]CA[UTF-8]SZ[19]C[");
  const suffix = new TextEncoder().encode("])");
  const bytes = new Uint8Array(prefix.length + 1 + suffix.length);
  bytes.set(prefix);
  bytes[prefix.length] = 0xff;
  bytes.set(suffix, prefix.length + 1);
  assert.throws(() => parseSgfBytes(bytes), /Unsupported or invalid SGF character encoding/);
});

test("applies FF[4] Text and SimpleText whitespace and soft-linebreak semantics", () => {
  const sgf = "(;FF[4]SZ[19]PB[Alpha\r\nBeta\\\nGamma]C[first\tsecond\r\nthird\\\nfourth])";
  const [tree] = parseSgfCollection(sgf);
  const root = tree.sequence[0];
  assert.equal(root.PB[0], "Alpha BetaGamma");
  assert.equal(root.C[0], "first second\nthirdfourth");
});

test("preserves repeated spaces while normalizing Text and SimpleText line endings", () => {
  const tab = String.fromCharCode(9);
  const crlf = "\r\n";
  const sgf = "(;FF[4]SZ[19]PB[Alpha  Beta" + tab + "Gamma" + crlf +
    "Delta]C[Alpha  Beta" + tab + "Gamma" + crlf + "Delta]XX[unknown][second])";
  const [tree] = parseSgfCollection(sgf);
  const root = tree.sequence[0];
  assert.equal(root.PB[0], "Alpha  Beta Gamma Delta");
  assert.equal(root.C[0], "Alpha  Beta Gamma\nDelta");
  assert.deepEqual(root.XX, ["unknown", "second"]);
});

test("unescapes closing brackets, backslashes, and composed-value colons", () => {
  const sgf = "(;FF[4]SZ[19]C[escaped\\] bracket and \\\\ slash \\: colon])";
  const [tree] = parseSgfCollection(sgf);
  assert.equal(tree.sequence[0].C[0], "escaped] bracket and \\ slash : colon");
});

test("normalizes historical mixed-case property identifiers without corrupting parser offsets", () => {
  const [tree] = parseSgfCollection("(;GaMe[1]SiZe[19]Black[aa])");
  const root = tree.sequence[0];
  assert.equal(root.GM[0], "1");
  assert.equal(root.SZ[0], "19");
  assert.deepEqual(root.B, ["aa"]);
});

test("rejects property identifiers that contain no uppercase identifier letters", () => {
  assert.throws(() => parseSgfCollection("(;ff[4]sz[19])"), /Invalid property identifier/);
  assert.throws(() => parseSgfCollection("(;lowercase[1])"), /Invalid property identifier/);
});

test("loads root setup stones and player-to-move", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19]KM[6.5]AB[aa][bb]AW[cc]PL[W])");
  const { game } = replaySgfMainLine(tree);
  assert.equal(game.board[0], BLACK);
  assert.equal(game.board[20], BLACK);
  assert.equal(game.board[40], WHITE);
  assert.equal(game.toPlay, WHITE);
  assert.equal(game.komi, 6.5);
});

test("parses SGF variations and replays the first branch", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19];B[aa](;W[bb])(;W[cc]))");
  assert.equal(tree.variations.length, 2);
  const result = replaySgfMainLine(tree);
  assert.deepEqual(result.moves.map((move) => [move.color, move.x, move.y]), [
    [BLACK, 0, 0], [WHITE, 1, 1],
  ]);
});

test("replays the first nested variation after the shared sequence and ignores sibling branches", () => {
  const [tree] = parseSgfCollection(
    "(;FF[4]SZ[19];B[aa](;W[bb];B[cc](;W[dd])(;W[ee]))(;W[ff]))"
  );
  const result = replaySgfMainLine(tree);
  assert.deepEqual(result.moves.map((move) => [move.color, move.x, move.y]), [
    [BLACK, 0, 0], [WHITE, 1, 1], [BLACK, 2, 2], [WHITE, 3, 3],
  ]);
});

test("replays passes in the selected variation without entering sibling branches", () => {
  const [tree] = parseSgfCollection(
    "(;FF[4]SZ[19];B[aa](;W[];B[bb])(;W[cc]))"
  );
  const result = replaySgfMainLine(tree);
  assert.equal(result.moves.length, 3);
  assert.deepEqual(result.moves[0], { color: BLACK, pass: false, x: 0, y: 0 });
  assert.deepEqual(result.moves[1], { color: WHITE, pass: true });
  assert.deepEqual(result.moves[2], { color: BLACK, pass: false, x: 1, y: 1 });
});

test("rejects malformed moves and setup properties inside the selected SGF variation", () => {
  const cases = [
    {
      sgf: "(;FF[4]SZ[19];B[aa](;W[bb]B[cc]))",
      pattern: /cannot contain both B and W moves/,
    },
    {
      sgf: "(;FF[4]SZ[19];B[aa](;B[bb]))",
      pattern: /out-of-turn move/,
    },
    {
      sgf: "(;FF[4]SZ[19];B[aa](;W[bb]AB[cc]))",
      pattern: /Setup properties are currently supported only in the SGF root node/,
    },
  ];
  for (const { sgf, pattern } of cases) {
    const [tree] = parseSgfCollection(sgf);
    assert.throws(() => replaySgfMainLine(tree), pattern, sgf);
  }
});

test("metadata-only nodes do not alter move order or snapshot numbering across nested branches", () => {
  const [tree] = parseSgfCollection(
    "(;FF[4]SZ[19];C[root];B[aa];C[branch](;C[first];W[bb];C[after];B[cc](;C[nested];W[])(;W[dd]))(;W[ee]))"
  );
  const result = replaySgfMainLine(tree, { captureSnapshots: true });
  assert.deepEqual(result.moves.map((move) => [move.color, move.pass, move.x, move.y]), [
    [BLACK, false, 0, 0],
    [WHITE, false, 1, 1],
    [BLACK, false, 2, 2],
    [WHITE, true, undefined, undefined],
  ]);
  assert.deepEqual(result.snapshots.map((snapshot) => snapshot.moveNumber), [1, 2, 3, 4]);
  assert.equal(result.game.consecutivePasses, 1);
  assert.equal(result.game.toPlay, BLACK);
});

test("supports escaped property values and multiple games in a collection", () => {
  const trees = parseSgfCollection("(;FF[4]SZ[19]C[one\\]two]) (;FF[4]SZ[19]C[second])");
  assert.equal(trees.length, 2);
  assert.equal(trees[0].sequence[0].C[0], "one]two");
  assert.equal(trees[1].sequence[0].C[0], "second");
});

test("rejects malformed SGF, unsupported board sizes, and illegal move sequences", () => {
  assert.throws(() => parseSgfCollection("(;FF[4]SZ[19]"), SyntaxError);
  const [smallBoard] = parseSgfCollection("(;FF[4]SZ[13])");
  assert.throws(() => replaySgfMainLine(smallBoard), /19x19/);
  const [wrongTurn] = parseSgfCollection("(;FF[4]SZ[19];W[aa])");
  assert.throws(() => replaySgfMainLine(wrongTurn), /wrong player/);
  const [occupied] = parseSgfCollection("(;FF[4]SZ[19];B[aa];W[aa])");
  assert.throws(() => replaySgfMainLine(occupied), /Illegal move/);
});

test("SGF root setup stones cannot conflict", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19]AB[aa]AW[aa])");
  assert.throws(() => replaySgfMainLine(tree), /Conflicting/);
});

test("SGF root setup points cannot be duplicated or overlap AB, AW, and AE", () => {
  for (const sgf of [
    "(;FF[4]SZ[19]AB[aa][aa])",
    "(;FF[4]SZ[19]AW[bb][bb])",
    "(;FF[4]SZ[19]AE[cc][cc])",
    "(;FF[4]SZ[19]AB[dd]AE[dd])",
    "(;FF[4]SZ[19]AW[ee]AE[ee])",
    "(;FF[4]SZ[19]AB[ff]AW[ff])",
  ]) {
    const [tree] = parseSgfCollection(sgf);
    assert.throws(() => replaySgfMainLine(tree), /Conflicting SGF root setup points/);
  }
});

test("SGF replay preserves engine turn and board invariants", () => {
  const [tree] = parseSgfCollection("(;FF[4]SZ[19]AB[dd][ee]PL[W];W[ff];B[gg];W[];B[hh])");
  const { game } = replaySgfMainLine(tree);
  assert.equal(game.toPlay, WHITE);
  assert.equal(game.board.length, 361);
  assert.ok(game.board.every((stone) => [EMPTY, BLACK, WHITE].includes(stone)));
});


test("replays the authentic 1975 Kato–Cho professional triple-ko SGF move by move", () => {
  const fixture = resolve(dirname(fileURLToPath(import.meta.url)),
    "fixtures/kato-masao-cho-chikun-triple-ko-1975.sgf");
  const source = readFileSync(fixture, "utf8");
  const [tree] = parseSgfCollection(source);
  assert.equal(tree.sequence[0].PB[0], "Kato Masao");
  assert.equal(tree.sequence[0].PW[0], "Cho Chikun");
  assert.equal(tree.sequence[0].DT[0], "1975-07-10");
  assert.equal(tree.sequence[0].GC[0], "Triple ko");
  assert.equal(tree.sequence[0].RE[0], "Void");
  assert.equal(tree.sequence[0].KM[0], "5.5"); // Preserve historical SGF komi.

  const result = replaySgfMainLine(tree);
  assert.equal(result.moves.length, 156);
  assert.equal(result.game.moveNumber, 156);
  assert.equal(result.game.board.length, 361);
  assert.equal(result.game.history.size, 157);
  assert.deepEqual(result.moves.at(-1), { color: WHITE, pass: false, x: 8, y: 0 });
});

test("situational superko rejects a move that restores the exact prior board and player", () => {
  const board = Array(361).fill(EMPTY);
  const at = (x, y) => y * 19 + x;
  board[at(9, 9)] = BLACK;
  for (const [x, y] of [[8, 9], [9, 8], [9, 10]]) board[at(x, y)] = WHITE;
  for (const [x, y] of [[11, 9], [10, 8], [10, 10]]) board[at(x, y)] = BLACK;

  const initial = createGame({ board, toPlay: WHITE });
  const capture = playMove(initial, 10, 9);
  assert.equal(capture.captures[WHITE], 1);
  assert.equal(isLegalMove(capture, 9, 9), false);
});

test("rejects malformed SGF delimiters, dangling escapes, and trailing garbage", () => {
  const malformed = [
    "(;FF[4]SZ[19]",                 // unclosed game tree
    "(;FF[4]SZ[19]C[unfinished" + String.fromCharCode(92), // dangling escape
    "(;FF[4]SZ[19]))",               // unmatched closing delimiter
    "(;FF[4]SZ[19]) trailing",       // non-whitespace after collection
    "(;FF[4]SZ[19]( ))",             // empty nested game tree
    "(;FF[4]SZ[19];B[aa](;W[bb])",   // unclosed nested variation
    "(;FF[4]SZ[19]CA)",              // property without a value
  ];
  for (const source of malformed) {
    assert.throws(() => parseSgfCollection(source), SyntaxError, source);
  }
});


test("rejects move properties with multiple values on both main line and selected variation", () => {
  for (const sgf of [
    "(;FF[4]SZ[19];B[aa][bb])",
    "(;FF[4]SZ[19];B[aa](;W[bb][cc]))",
  ]) {
    const [tree] = parseSgfCollection(sgf);
    assert.throws(() => replaySgfMainLine(tree), /must have exactly one value/, sgf);
  }
});

test("rejects SGF continuation after two consecutive passes on main line and variation", () => {
  for (const sgf of [
    "(;FF[4]SZ[19];B[];W[];B[aa])",
    "(;FF[4]SZ[19];B[aa](;W[];B[];W[cc]))",
  ]) {
    const [tree] = parseSgfCollection(sgf);
    assert.throws(() => replaySgfMainLine(tree), /Illegal move|not in the playing phase/, sgf);
  }
});
