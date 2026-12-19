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

test("mock Worker rejects review and unapproved origins", async () => {
  const review = await worker.fetch(new Request("https://mock.example/api/katago/review", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(game),
  }));
  assert.equal(review.status, 501);

  const denied = await worker.fetch(new Request("https://mock.example/health", {
    headers: { origin: "https://untrusted.example" },
  }));
  assert.equal(denied.status, 403);
});
