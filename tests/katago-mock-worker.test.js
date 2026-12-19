import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/katago-mock-worker.js";

const origin = "https://a00ab05e-katago-web.f73272107.workers.dev";
const game = { moves: [], nextPlayer: "B" };

test("mock Worker is stateless and advertises no production integrations", async () => {
  const response = await worker.fetch(new Request("https://mock.example/health", {
    headers: { origin },
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    mode: "mock-only",
    usesKV: false,
    dispatchesGitHubActions: false,
    acceptsCallbacks: false,
  });
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("mock move request returns a synthetic job without external dispatch", async () => {
  const response = await worker.fetch(new Request("https://mock.example/api/katago/request", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(game),
  }));
  assert.equal(response.status, 202);
  const queued = await response.json();
  assert.match(queued.requestId, /^[0-9a-f-]{36}$/i);
  assert.equal(queued.status, "queued");

  const resultResponse = await worker.fetch(new Request(
    `https://mock.example/api/katago/result/${queued.requestId}`,
    { headers: { origin } },
  ));
  assert.equal(resultResponse.status, 200);
  const result = await resultResponse.json();
  assert.equal(result.status, "completed");
  assert.equal(result.move, "Q16");
  assert.match(result.analysis.source, /MOCK ONLY/);
});

test("mock Worker rejects malformed and inconsistent game requests", async () => {
  const cases = [
    { body: "{", expected: 400 },
    { body: JSON.stringify({ moves: [], nextPlayer: "X" }), expected: 400 },
    { body: JSON.stringify({ moves: [{ color: "W", vertex: "Q16" }], nextPlayer: "B" }), expected: 400 },
    { body: JSON.stringify({ moves: [{ color: "B", vertex: "A20" }], nextPlayer: "W" }), expected: 400 },
    { body: JSON.stringify({ moves: Array(1001).fill({ color: "B", vertex: "Q16" }), nextPlayer: "B" }), expected: 400 },
  ];
  for (const item of cases) {
    const response = await worker.fetch(new Request("https://mock.example/api/katago/request", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: item.body,
    }));
    assert.equal(response.status, item.expected);
  }
});

test("mock Worker enforces CORS preflight and rejects unapproved origins", async () => {
  const preflight = await worker.fetch(new Request("https://mock.example/api/katago/request", {
    method: "OPTIONS",
    headers: { origin, "access-control-request-method": "POST" },
  }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);

  const deniedPreflight = await worker.fetch(new Request("https://mock.example/api/katago/request", {
    method: "OPTIONS",
    headers: { origin: "https://untrusted.example" },
  }));
  assert.equal(deniedPreflight.status, 403);

  const denied = await worker.fetch(new Request("https://mock.example/health", {
    headers: { origin: "https://untrusted.example" },
  }));
  assert.equal(denied.status, 403);
});

test("mock Worker rejects review and unsupported methods", async () => {
  const review = await worker.fetch(new Request("https://mock.example/api/katago/review", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(game),
  }));
  assert.equal(review.status, 501);

  const unsupported = await worker.fetch(new Request("https://mock.example/api/katago/request", {
    method: "GET",
    headers: { origin },
  }));
  assert.equal(unsupported.status, 404);
});
