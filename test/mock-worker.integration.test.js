import test from "node:test";
import assert from "node:assert/strict";

const baseUrl = (process.env.MOCK_WORKER_URL || "").replace(/\/$/, "");
const allowedOrigin = "https://abc123-katago-web.f73272107.workers.dev";

async function request(path, options = {}) {
  assert.ok(baseUrl, "MOCK_WORKER_URL must be configured");
  return fetch(new URL(path, baseUrl), options);
}

test("health exposes all mock-only safety flags", { skip: !baseUrl }, async () => {
  const response = await request("/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    mode: "mock-only",
    usesKV: false,
    dispatchesGitHubActions: false,
    acceptsCallbacks: false
  });
});

test("valid move request returns a queued request ID", { skip: !baseUrl }, async () => {
  const response = await request("/api/katago/request", {
    method: "POST",
    headers: { "content-type": "application/json", Origin: allowedOrigin },
    body: JSON.stringify({
      moves: [
        { color: "B", vertex: "D4" },
        { color: "W", vertex: "Q16" }
      ],
      nextPlayer: "B"
    })
  });
  assert.equal(response.status, 202);
  const body = await response.json();
  assert.equal(body.status, "queued");
  assert.match(body.requestId, /^[0-9a-f-]{36}$/i);
});

test("result endpoint returns an explicitly labelled mock result", { skip: !baseUrl }, async () => {
  const requestId = "123e4567-e89b-12d3-a456-426614174000";
  const response = await request(`/api/katago/result/${requestId}`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.requestId, requestId);
  assert.equal(body.status, "completed");
  assert.equal(body.analysis.source, "MOCK ONLY — not KataGo analysis");
});

test("queued request ID can be used to retrieve its mock result", { skip: !baseUrl }, async () => {
  const submit = await request("/api/katago/request", {
    method: "POST",
    headers: { "content-type": "application/json", Origin: allowedOrigin },
    body: JSON.stringify({
      moves: [
        { color: "B", vertex: "D4" },
        { color: "W", vertex: "Q16" }
      ],
      nextPlayer: "B"
    })
  });

  assert.equal(submit.status, 202);
  const queued = await submit.json();
  assert.equal(queued.status, "queued");
  assert.match(queued.requestId, /^[0-9a-f-]{36}$/i);

  const result = await request(`/api/katago/result/${queued.requestId}`);
  assert.equal(result.status, 200);
  const completed = await result.json();
  assert.equal(completed.requestId, queued.requestId);
  assert.equal(completed.status, "completed");
  assert.equal(completed.analysis.source, "MOCK ONLY — not KataGo analysis");
  assert.equal(completed.move, "Q16");
});

test("invalid move payload is rejected", { skip: !baseUrl }, async () => {
  const response = await request("/api/katago/request", {
    method: "POST",
    headers: { "content-type": "application/json", Origin: allowedOrigin },
    body: JSON.stringify({ moves: [{ color: "W", vertex: "D4" }], nextPlayer: "B" })
  });
  assert.equal(response.status, 400);
  assert.ok((await response.json()).error);
});

test("review endpoint remains disabled", { skip: !baseUrl }, async () => {
  const response = await request("/api/katago/review", {
    method: "POST",
    headers: { "content-type": "application/json", Origin: allowedOrigin },
    body: JSON.stringify({ moves: [], nextPlayer: "B" })
  });
  assert.equal(response.status, 501);
});

test("allowed preview origin receives CORS permission", { skip: !baseUrl }, async () => {
  const response = await request("/health", {
    method: "OPTIONS",
    headers: {
      Origin: allowedOrigin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type"
    }
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), allowedOrigin);
});

test("unapproved origin is rejected", { skip: !baseUrl }, async () => {
  const response = await request("/health", {
    headers: { Origin: "https://untrusted.example" }
  });
  assert.equal(response.status, 403);
});
