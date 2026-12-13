import test from "node:test";
import assert from "node:assert/strict";
import { requestKataGoMove } from "../src/katago-client.js";

test("submits a game, polls the result, and converts GTP coordinates", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith("/api/katago/request")) return new Response(JSON.stringify({ requestId: "job-1", status: "queued" }), { status: 202 });
    return new Response(JSON.stringify({ status: "completed", move: "Q16", analysis: { visits: 1000 } }));
  };
  const result = await requestKataGoMove("https://worker.example", {
    nextPlayer: "B", moves: [{ color: "B", vertex: "D4" }],
  }, { fetchImpl, pollIntervalMs: 0, timeoutMs: 1000 });
  assert.equal(result.type, "move");
  assert.equal(result.x, 15);
  assert.equal(result.y, 3);
  assert.equal(result.analysis.visits, 1000);
  assert.equal(calls.length, 2);
});

test("accepts pass and rejects malformed configuration or coordinates", async () => {
  const fetchImpl = async (url) => url.endsWith("/api/katago/request")
    ? new Response(JSON.stringify({ requestId: "job-2" }), { status: 202 })
    : new Response(JSON.stringify({ status: "completed", move: "PASS" }));
  const result = await requestKataGoMove("https://worker.example/", { nextPlayer: "W", moves: [] }, {
    fetchImpl, pollIntervalMs: 0, timeoutMs: 1000,
  });
  assert.equal(result.type, "pass");
  await assert.rejects(() => requestKataGoMove("http://insecure.example", { nextPlayer: "B", moves: [] }), /HTTPS/);
});

test("surfaces failed workflow results", async () => {
  const fetchImpl = async (url) => url.endsWith("/api/katago/request")
    ? new Response(JSON.stringify({ requestId: "job-3" }), { status: 202 })
    : new Response(JSON.stringify({ status: "failed", error: "engine failed" }));
  await assert.rejects(() => requestKataGoMove("https://worker.example", { nextPlayer: "B", moves: [] }, {
    fetchImpl, pollIntervalMs: 0, timeoutMs: 1000,
  }), /engine failed/);
});
