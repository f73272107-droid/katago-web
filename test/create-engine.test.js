import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createKataGoEngine } from "../src/engine/create-engine.js";

function fakeSpawn() {
  const calls = [];
  const spawnImpl = () => {
    const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
    child.kill = () => { queueMicrotask(() => child.emit("close", null, "SIGTERM")); return true; };
    child.stdin.on("data", (data) => {
      const command = data.toString("utf8").trim(); calls.push(command);
      const reply = command.startsWith("genmove ") ? "= D4\n\n" : "=\n\n";
      queueMicrotask(() => child.stdout.write(reply));
    });
    return child;
  };
  return { spawnImpl, calls };
}

test("wires the managed process to the 19x19 Chinese-rules adapter", async () => {
  const fake = fakeSpawn();
  const engine = createKataGoEngine({ executable: "/opt/katago/bin/katago", args: ["gtp"], spawnImpl: fake.spawnImpl });
  await assert.rejects(engine.genMove("B"), /先初始化/);
  assert.deepEqual(await engine.initialize(), { boardSize: 19, komi: 7.5, rules: "chinese" });
  assert.deepEqual(await engine.genMove("B"), { color: "B", type: "move", x: 3, y: 15, vertex: "D4" });
  assert.deepEqual(fake.calls, ["boardsize 19", "kata-set-rules chinese", "komi 7.5", "clear_board", "genmove B"]);
  engine.stop();
});

test("requires an explicit executable path", () => {
  assert.throws(() => createKataGoEngine({ executable: "" }), /KATAGO_EXECUTABLE/);
});