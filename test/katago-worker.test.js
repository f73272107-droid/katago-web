import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { validateGame } from "../cloudflare/katago-worker.js";

function makeEnv() {
  const values = new Map();
  return {
    JOBS: {
      async put(key, value) { values.set(key, value); },
      async get(key) { return values.get(key) ?? null; },
    },
    GITHUB_TOKEN: "test-token",
    GITHUB_REPOSITORY: "owner/repo",
    GITHUB_WORKFLOW_FILE: "katago-request.yml",
    GITHUB_REF: "main",
    CALLBACK_SECRET: "callback-secret",
    ALLOWED_ORIGIN: "https://example.pages.dev",
    values,
  };
}

test("workflow exposes the review mode and fixes analysis values to Black perspective", () => {
  const workflow = readFileSync(new URL("../.github/workflows/katago-request.yml", import.meta.url), "utf8");
  assert.match(workflow, /      mode:\n[\s\S]*?options:\n[\s\S]*?- move[\s\S]*?- review/);
  assert.ok(workflow.includes("reportAnalysisWinratesAs = BLACK"));
  assert.ok(workflow.includes('grep -Fqx "reportAnalysisWinratesAs = BLACK"'));
  assert.match(workflow, /"reviewPerspective": "BLACK"/);
  assert.match(workflow, /root_info\.get\("winrate"\)/);
  assert.match(workflow, /root_info\.get\("scoreLead"\)/);
  assert.match(workflow, /"blackWinrate": wr/);
  assert.match(workflow, /"blackScoreLead": lead/);
  assert.match(workflow, /"currentPlayer": player/);
});

test("validates complete alternating move history", () => {
  assert.equal(validateGame({ nextPlayer: "B", moves: [] }), null);
  assert.equal(validateGame({ nextPlayer: "B", moves: [
    { color: "B", vertex: "d4" }, { color: "W", vertex: "Q16" },
  ] }), null);
  assert.match(validateGame({ nextPlayer: "W", moves: [] }), /不一致/);
  assert.match(validateGame({ nextPlayer: "B", moves: [{ color: "W", vertex: "D4" }] }), /顺序/);
  assert.match(validateGame({ nextPlayer: "W", moves: [{ color: "B", vertex: "I4" }] }), /坐标/);
  assert.match(validateGame({ nextPlayer: "W", moves: Array(1001).fill({ color: "B", vertex: "PASS" }) }), /1000/);
});

test("dispatches an Actions workflow without exposing the GitHub token in the response", async () => {
  const env = makeEnv();
  let dispatch;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    dispatch = { url, options };
    return new Response(null, { status: 204 });
  };
  try {
    const request = new Request("https://worker.example/api/katago/request", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://example.pages.dev" },
      body: JSON.stringify({ nextPlayer: "W", moves: [{ color: "B", vertex: "D4" }] }),
    });
    const response = await worker.fetch(request, env);
    assert.equal(response.status, 202);
    const payload = await response.json();
    assert.match(payload.requestId, /^[0-9a-f-]{36}$/i);
    assert.equal(payload.status, "queued");
    assert.match(dispatch.url, /actions\/workflows\/katago-request.yml\/dispatches$/);
    assert.equal(dispatch.options.headers.authorization, "Bearer test-token");
    assert.equal(dispatch.options.headers["x-github-api-version"], "2022-11-28");
    assert.equal((await env.JOBS.get("job:" + payload.requestId)).includes("queued"), true);
    assert.equal(JSON.stringify(payload).includes("test-token"), false);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://example.pages.dev");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects malformed game state before dispatch", async () => {
  const env = makeEnv();
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response(null, { status: 204 }); };
  try {
    const response = await worker.fetch(new Request("https://worker.example/api/katago/request", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ nextPlayer: "W", moves: [] }),
    }), env);
    assert.equal(response.status, 400);
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test("stores a callback result and serves it to the browser", async () => {
  const env = makeEnv();
  const requestId = "123e4567-e89b-42d3-a456-426614174000";
  await env.JOBS.put("job:" + requestId, JSON.stringify({ status: "queued", requestId }));
  const callback = await worker.fetch(new Request("https://worker.example/internal/katago/result", {
    method: "POST",
    headers: { authorization: "Bearer callback-secret", "content-type": "application/json" },
    body: JSON.stringify({ requestId, status: "completed", move: "Q16", analysis: { visits: 1000, winrate: 0.52 } }),
  }), env);
  assert.equal(callback.status, 200);
  const status = await worker.fetch(new Request("https://worker.example/api/katago/result/" + requestId), env);
  assert.equal(status.status, 200);
  const result = await status.json();
  assert.equal(result.status, "completed");
  assert.equal(result.move, "Q16");
  assert.equal(result.analysis.visits, 1000);
});

test("rejects callbacks without the shared secret", async () => {
  const env = makeEnv();
  const response = await worker.fetch(new Request("https://worker.example/internal/katago/result", {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}",
  }), env);
  assert.equal(response.status, 401);
});


test("dispatches full-game review mode separately from move selection", async () => {
  const env = makeEnv();
  let dispatch;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    dispatch = { url, options };
    return new Response(null, { status: 204 });
  };
  try {
    const response = await worker.fetch(new Request("https://worker.example/api/katago/review", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://example.pages.dev" },
      body: JSON.stringify({
        nextPlayer: "B",
        moves: [{ color: "B", vertex: "D4" }, { color: "W", vertex: "Q16" }],
      }),
    }), env);
    assert.equal(response.status, 202);
    const payload = await response.json();
    const dispatched = JSON.parse(dispatch.options.body);
    assert.equal(dispatched.ref, "main");
    assert.equal("mode" in dispatched.inputs, false);
    const state = JSON.parse(dispatched.inputs.state_json);
    assert.equal(state.mode, "review");
    assert.equal(state.moves.length, 2);
    assert.equal(payload.status, "queued");
    const queued = JSON.parse(await env.JOBS.get("job:" + payload.requestId));
    assert.equal(queued.mode, "review");
    assert.equal(queued.moveCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("persists per-turn review statistics from the KataGo callback", async () => {
  const env = makeEnv();
  const requestId = "123e4567-e89b-42d3-a456-426614174001";
  await env.JOBS.put("job:" + requestId, JSON.stringify({ status: "queued", requestId, mode: "review", moveCount: 2 }));
  const review = [
    { turnNumber: 0, currentPlayer: "B", blackWinrate: 0.51, blackScoreLead: 0.2, visits: 1000 },
    { turnNumber: 1, currentPlayer: "W", blackWinrate: 0.49, blackScoreLead: -0.4, visits: 1000 },
    { turnNumber: 2, currentPlayer: "B", blackWinrate: 0.53, blackScoreLead: 0.7, visits: 1000 },
  ];
  const callback = await worker.fetch(new Request("https://worker.example/internal/katago/result", {
    method: "POST",
    headers: { authorization: "Bearer callback-secret", "content-type": "application/json" },
    body: JSON.stringify({ requestId, status: "completed", reviewPerspective: "BLACK", review }),
  }), env);
  assert.equal(callback.status, 200);
  const status = await worker.fetch(new Request("https://worker.example/api/katago/result/" + requestId), env);
  const result = await status.json();
  assert.equal(result.reviewPerspective, "BLACK");
  assert.deepEqual(result.review, review.map((item) => ({
    ...item, rawBlackWinrate: null, rawBlackLead: null,
  })));
  assert.equal(result.status, "completed");
});

test("rejects incomplete or incorrectly ordered review callbacks", async () => {
  const env = makeEnv();
  const requestId = "123e4567-e89b-42d3-a456-426614174002";
  await env.JOBS.put("job:" + requestId, JSON.stringify({ status: "queued", requestId, mode: "review", moveCount: 2 }));
  const response = await worker.fetch(new Request("https://worker.example/internal/katago/result", {
    method: "POST",
    headers: { authorization: "Bearer callback-secret", "content-type": "application/json" },
    body: JSON.stringify({
      requestId,
      status: "completed",
      reviewPerspective: "BLACK",
      review: [{ turnNumber: 0, currentPlayer: "B", blackWinrate: 0.5, blackScoreLead: 0, visits: 1000 }],
    }),
  }), env);
  assert.equal(response.status, 422);
  const stored = JSON.parse(await env.JOBS.get("job:" + requestId));
  assert.equal(stored.status, "queued");
});
