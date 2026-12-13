import test from "node:test";
import assert from "node:assert/strict";
import { createKataGoAdapter } from "../src/engine/engine-adapter.js";

function createFakeClient(responses = {}) {
  const commands = [];
  return {
    commands,
    async command(command) {
      commands.push(command);
      const value = responses[command];
      if (value instanceof Error) throw value;
      return value ?? "";
    },
  };
}

test("requires a GTP client and supports only the configured 19x19 Chinese-rules game", () => {
  assert.throws(() => createKataGoAdapter(), /GTP client/);
  const client = createFakeClient();
  assert.throws(() => createKataGoAdapter({ client, boardSize: 13 }), /19 路/);
  assert.throws(() => createKataGoAdapter({ client, rules: "japanese" }), /中国规则/);
  assert.throws(() => createKataGoAdapter({ client, komi: Infinity }), /有限数字/);
});

test("initializes board size, Chinese rules, komi and a clean board", async () => {
  const client = createFakeClient();
  const engine = createKataGoAdapter({ client });
  assert.deepEqual(await engine.initialize(), {
    boardSize: 19, komi: 7.5, rules: "chinese",
  });
  assert.deepEqual(client.commands, [
    "boardsize 19",
    "kata-set-rules chinese",
    "komi 7.5",
    "clear_board",
  ]);
});

test("does not send game commands before initialization", async () => {
  const engine = createKataGoAdapter({ client: createFakeClient() });
  await assert.rejects(engine.genMove("B"), /先初始化/);
  await assert.rejects(engine.playMove("B", 3, 3), /先初始化/);
  await assert.rejects(engine.pass("W"), /先初始化/);
});

test("converts board coordinates to GTP coordinates and sends both colors", async () => {
  const client = createFakeClient();
  const engine = createKataGoAdapter({ client });
  await engine.initialize();
  assert.deepEqual(await engine.playMove("B", 0, 0), {
    color: "B", x: 0, y: 0, vertex: "A19",
  });
  assert.deepEqual(await engine.playMove("W", 8, 18), {
    color: "W", x: 8, y: 18, vertex: "J1",
  });
  assert.deepEqual(client.commands.slice(-2), ["play B A19", "play W J1"]);
});

test("rejects invalid colors and out-of-board coordinates without sending commands", async () => {
  const client = createFakeClient();
  const engine = createKataGoAdapter({ client });
  await engine.initialize();
  const count = client.commands.length;
  await assert.rejects(engine.playMove("X", 3, 3), /颜色/);
  await assert.rejects(engine.playMove("B", -1, 3), /坐标/);
  await assert.rejects(engine.playMove("W", 19, 3), /坐标/);
  await assert.rejects(engine.pass("black"), /颜色/);
  assert.equal(client.commands.length, count);
});

test("parses generated moves including columns after the skipped I column", async () => {
  const client = createFakeClient({
    "genmove B": "J10",
    "genmove W": "T1",
    "genmove B": "J10",
  });
  const engine = createKataGoAdapter({ client });
  await engine.initialize();
  assert.deepEqual(await engine.genMove("B"), {
    color: "B", type: "move", x: 8, y: 9, vertex: "J10",
  });
  client.command = async (command) => command === "genmove W" ? "T1" : "";
  assert.deepEqual(await engine.genMove("W"), {
    color: "W", type: "move", x: 18, y: 18, vertex: "T1",
  });
});

test("represents pass and resignation distinctly", async () => {
  const client = createFakeClient({ "genmove B": "pass" });
  const engine = createKataGoAdapter({ client });
  await engine.initialize();
  assert.deepEqual(await engine.genMove("B"), {
    color: "B", type: "pass", vertex: "PASS",
  });
  client.command = async () => "resign";
  assert.deepEqual(await engine.genMove("W"), {
    color: "W", type: "resign", vertex: "RESIGN",
  });
});

test("supports pass, undo and reset", async () => {
  const client = createFakeClient();
  const engine = createKataGoAdapter({ client });
  await engine.initialize();
  assert.deepEqual(await engine.pass("W"), { color: "W", type: "pass" });
  await engine.undo();
  await engine.reset();
  assert.deepEqual(client.commands.slice(-6), [
    "play W pass", "undo", "boardsize 19",
    "kata-set-rules chinese", "komi 7.5", "clear_board",
  ]);
});

test("propagates GTP transport errors and rejects malformed engine responses", async () => {
  const client = createFakeClient({ "genmove B": "not-a-coordinate" });
  const engine = createKataGoAdapter({ client });
  await engine.initialize();
  await assert.rejects(engine.genMove("B"), /无效的 GTP 坐标/);

  client.command = async () => { throw new Error("engine stopped"); };
  await assert.rejects(engine.pass("B"), /engine stopped/);
});

test("rejects non-text GTP responses", async () => {
  const client = createFakeClient();
  const engine = createKataGoAdapter({ client });
  await engine.initialize();
  client.command = async () => ({ move: "D4" });
  await assert.rejects(engine.genMove("B"), /必须返回文本/);
});
