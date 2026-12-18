import test from "node:test";
import assert from "node:assert/strict";
import previewWorker from "../cloudflare/katago-preview-worker.js";

const requestId = "34b07415-71ca-4b08-ab2c-17e07c1963b3";
const origin = "https://preview.example.workers.dev";

function makeEnv({ assetResponse = null, token = "read-only-token" } = {}) {
  const calls = { assetFetch: 0 };
  return {
    calls,
    env: {
      PREVIEW_KV_READ_TOKEN: token,
      PREVIEW_ACCOUNT_ID: "account-id",
      PREVIEW_KV_NAMESPACE_ID: "972fb040f3454d9b81402f604d089975",
      ASSETS: {
        async fetch() {
          calls.assetFetch += 1;
          return assetResponse ?? new Response('<html><head><meta name="katago-worker-url" content="https://production.example.workers.dev"></head></html>', {
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        },
      },
    },
  };
}

test("GET result reads the existing KV value using an HTTP GET and read token", async (t) => {
  const record = JSON.stringify({ status: "completed", requestId, reviewPerspective: "BLACK", review: [{ turnNumber: 0 }] });
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async (url, options) => {
    called = true;
    assert.match(String(url), /\/values\/job%3A34b07415-71ca-4b08-ab2c-17e07c1963b3$/);
    assert.equal(options.method, "GET");
    assert.equal(options.headers.authorization, "Bearer read-only-token");
    return new Response(record, { status: 200 });
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  const { env } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/result/" + requestId), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), JSON.parse(record));
  assert.equal(called, true);
});

test("POST review, move, and callback routes are rejected before any fetch", async (t) => {
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected network call"); };
  t.after(() => { globalThis.fetch = previousFetch; });

  const { env } = makeEnv();
  for (const path of ["/api/katago/review", "/api/katago/request", "/internal/katago/result"]) {
    const response = await previewWorker.fetch(new Request(origin + path, { method: "POST", body: "{}" }), env);
    assert.equal(response.status, 405);
    assert.match((await response.json()).error, /Read-only preview/);
  }
  assert.equal(called, false);
});

test("GET result returns 404 when the old KV key is absent", async (t) => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("not found", { status: 404 });
  t.after(() => { globalThis.fetch = previousFetch; });
  const { env } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/result/" + requestId), env);
  assert.equal(response.status, 404);
});

test("missing read credentials fail closed", async () => {
  const { env } = makeEnv({ token: "" });
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/result/" + requestId), env);
  assert.equal(response.status, 503);
});

test("foreign Origin is rejected before reading KV", async (t) => {
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected network call"); };
  t.after(() => { globalThis.fetch = previousFetch; });
  const { env } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/result/" + requestId, {
    headers: { Origin: "https://f73272107-droid.github.io" },
  }), env);
  assert.equal(response.status, 403);
  assert.equal(called, false);
});

test("preview HTML points its Worker client at the preview origin", async () => {
  const { env } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/"), env);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(html.includes('name="katago-worker-url" content="' + origin + '"'));
  assert.ok(html.includes('name="katago-readonly-preview" content="true"'));
  assert.doesNotMatch(html, /production\.example\.workers\.dev/);
});

test("unsupported API GET is rejected and never reaches asset routing", async () => {
  const { env, calls } = makeEnv();
  const response = await previewWorker.fetch(new Request(origin + "/api/katago/review"), env);
  assert.equal(response.status, 404);
  assert.equal(calls.assetFetch, 0);
});
