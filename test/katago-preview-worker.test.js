import test from "node:test";
import assert from "node:assert/strict";
import previewWorker from "../cloudflare/katago-preview-worker.js";

const requestId = "34b07415-71ca-4b08-ab2c-17e07c1963b3";
const origin = "https://preview.example.workers.dev";

function makeEnv({ record = null, assetResponse = null } = {}) {
  const calls = { get: [], writes: 0, assetFetch: 0 };
  return {
    calls,
    env: {
      JOBS: {
        async get(key) {
          calls.get.push(key);
          return record;
        },
      },
      ASSETS: {
        async fetch() {
          calls.assetFetch += 1;
          return assetResponse ?? new Response("<html><head><meta name=\"katago-worker-url\" content=\"https://production.example.workers.dev\"></head></html>", {
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        },
      },
    },
  };
}

test("GET result returns the existing record and only reads KV", async () => {
  const record = JSON.stringify({ status: "completed", requestId, reviewPerspective: "BLACK", review: [{ turnNumber: 0 }] });
  const { env, calls } = makeEnv({ record });
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/result/" + requestId), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), JSON.parse(record));
  assert.deepEqual(calls.get, ["job:" + requestId]);
  assert.equal(calls.writes, 0);
  assert.equal(calls.assetFetch, 0);
});

test("POST review and request endpoints are rejected without touching KV", async () => {
  const { env, calls } = makeEnv();
  for (const path of ["/api/katago/review", "/api/katago/request", "/internal/katago/result"]) {
    const response = await previewWorker.fetch(new Request(origin + path, { method: "POST", body: "{}" }), env);
    assert.equal(response.status, 405);
    assert.match((await response.json()).error, /Read-only preview/);
  }
  assert.deepEqual(calls.get, []);
  assert.equal(calls.writes, 0);
});

test("GET result returns 404 when the old task is absent", async () => {
  const { env, calls } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/result/" + requestId), env);
  assert.equal(response.status, 404);
  assert.deepEqual(calls.get, ["job:" + requestId]);
});

test("foreign Origin is rejected", async () => {
  const { env, calls } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/result/" + requestId, {
    headers: { Origin: "https://f73272107-droid.github.io" },
  }), env);
  assert.equal(response.status, 403);
  assert.deepEqual(calls.get, []);
});

test("preview HTML points its Worker client at the preview origin", async () => {
  const { env } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/"), env);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, new RegExp('name="katago-worker-url" content="' + origin.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&") + '"'));
  assert.doesNotMatch(html, /production\\.example\\.workers\\.dev/);
});

test("unsupported API GET is not routed to an analysis handler", async () => {
  const { env, calls } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/review"), env);
  assert.equal(response.status, 404);
  assert.equal(calls.get.length, 0);
  assert.equal(calls.assetFetch, 1);
});
