import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createKataGoProcess } from "../src/engine/katago-process.js";

function fakeSpawn({ respond, exit } = {}) {
  const children = [];
  function spawn(executable, args, options) {
    const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
    child.killed = false; child.kill = () => { child.killed = true; queueMicrotask(() => child.emit("close", null, "SIGTERM")); return true; };
    child.input = []; child.spawnArgs = { executable, args, options };
    child.stdin.on("data", (buf) => { const line = buf.toString("utf8").trim(); child.input.push(line); respond?.(line, child); if (exit) queueMicrotask(() => child.emit("close", 2, null)); });
    children.push(child); return child;
  }
  return { spawn, children };
}

test("validates executable, args and timeout", () => {
  assert.throws(() => createKataGoProcess({ executable: "katago" }), /绝对路径/);
  assert.throws(() => createKataGoProcess({ executable: "/bin/katago", args: [2] }), /字符串数组/);
  assert.throws(() => createKataGoProcess({ executable: "/bin/katago", commandTimeoutMs: 0 }), /超时/);
});

test("starts safely and exchanges GTP stdin/stdout frames", async () => {
  const fake = fakeSpawn({ respond(line, child) { child.stdout.write("= " + (line === "name" ? "KataGo" : "ok") + "\n\n"); } });
  const proc = createKataGoProcess({ executable: "/opt/katago", args: ["gtp"], spawnImpl: fake.spawn });
  assert.equal(await proc.command("name"), "KataGo"); assert.equal(await proc.command("boardsize 19"), "ok");
  assert.deepEqual(fake.children[0].input, ["name", "boardsize 19"]);
  assert.equal(fake.children[0].spawnArgs.options.shell, false); assert.deepEqual(fake.children[0].spawnArgs.options.stdio, ["pipe", "pipe", "pipe"]); proc.stop();
});

test("serializes concurrent commands", async () => {
  const fake = fakeSpawn({ respond(line, child) { setTimeout(() => child.stdout.write("= " + line.toUpperCase() + "\n\n"), 3); } });
  const proc = createKataGoProcess({ executable: "/opt/katago", spawnImpl: fake.spawn });
  assert.deepEqual(await Promise.all([proc.command("name"), proc.command("version")]), ["NAME", "VERSION"]); proc.stop();
});

test("rejects malformed commands and GTP error frames", async () => {
  const fake = fakeSpawn({ respond(_line, child) { child.stdout.write("? unknown command\n\n"); } });
  const proc = createKataGoProcess({ executable: "/opt/katago", spawnImpl: fake.spawn });
  await assert.rejects(proc.command(""), /单行非空文本/); await assert.rejects(proc.command("bad"), /拒绝 GTP 命令/); proc.stop();
});

test("times out, kills child and rejects later commands", async () => {
  const fake = fakeSpawn(); const proc = createKataGoProcess({ executable: "/opt/katago", commandTimeoutMs: 10, spawnImpl: fake.spawn });
  await assert.rejects(proc.command("name"), /命令超时/); assert.equal(fake.children[0].killed, true);
  await assert.rejects(proc.command("version"), /超时|不可用/);
});

test("reports unexpected exit and captures stderr", async () => {
  const fake = fakeSpawn({ respond(_line, child) { child.stderr.write("model load failed"); queueMicrotask(() => child.emit("close", 1, null)); } });
  const proc = createKataGoProcess({ executable: "/opt/katago", spawnImpl: fake.spawn });
  await assert.rejects(proc.command("name"), /异常退出/); assert.match(proc.stderr, /model load failed/); assert.equal(proc.status, "failed");
});