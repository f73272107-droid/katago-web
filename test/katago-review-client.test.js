import test from "node:test";
import assert from "node:assert/strict";
import { requestKataGoReview, recoverKataGoReview, createReviewSnapshotKey, matchesReviewSnapshot } from "../src/katago-review-client.js";

const validReview = [
  { turnNumber: 0, currentPlayer: "B", blackWinrate: 0.5, blackScoreLead: 0, visits: 1001 },
  { turnNumber: 1, currentPlayer: "W", blackWinrate: 0.61, blackScoreLead: 2.1, visits: 1001 },
];

test("submits a full-review request and returns every BLACK-perspective turn", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith("/api/katago/review")) {
      return new Response(JSON.stringify({ requestId: "review-1", status: "queued" }), { status: 202 });
    }
    return new Response(JSON.stringify({ status: "completed", reviewPerspective: "BLACK", review: validReview }));
  };
  const result = await requestKataGoReview("https://worker.example/", {
    nextPlayer: "W", moves: [{ color: "B", vertex: "D4" }],
  }, { fetchImpl, pollIntervalMs: 0, timeoutMs: 1000 });
  assert.equal(result.requestId, "review-1");
  assert.equal(result.review.length, 2);
  assert.equal(result.review[1].blackWinrate, 0.61);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /api\/katago\/review$/);
  assert.equal(calls[1].options.cache, "no-store");
});

test("rejects incomplete, wrong-perspective, and malformed review data", async () => {
  const makeFetch = (result) => async (url) => url.endsWith("/api/katago/review")
    ? new Response(JSON.stringify({ requestId: "review-2" }), { status: 202 })
    : new Response(JSON.stringify(result));
  const game = { nextPlayer: "W", moves: [{ color: "B", vertex: "D4" }] };
  await assert.rejects(() => requestKataGoReview("https://worker.example", game, {
    fetchImpl: makeFetch({ status: "completed", reviewPerspective: "WHITE", review: validReview }),
    pollIntervalMs: 0, timeoutMs: 1000,
  }), /黑方统一视角/);
  await assert.rejects(() => requestKataGoReview("https://worker.example", game, {
    fetchImpl: makeFetch({ status: "completed", reviewPerspective: "BLACK", review: validReview.slice(0, 1) }),
    pollIntervalMs: 0, timeoutMs: 1000,
  }), /数量错误/);
  const invalid = [{ ...validReview[0] }, { ...validReview[1], blackWinrate: 1.2 }];
  await assert.rejects(() => requestKataGoReview("https://worker.example", game, {
    fetchImpl: makeFetch({ status: "completed", reviewPerspective: "BLACK", review: invalid }),
    pollIntervalMs: 0, timeoutMs: 1000,
  }), /数据无效/);
});

test("surfaces failed tasks and rejects non-HTTPS configuration", async () => {
  const fetchImpl = async (url) => url.endsWith("/api/katago/review")
    ? new Response(JSON.stringify({ requestId: "review-3" }), { status: 202 })
    : new Response(JSON.stringify({ status: "failed", error: "engine unavailable" }));
  await assert.rejects(() => requestKataGoReview("https://worker.example", { nextPlayer: "B", moves: [] }, {
    fetchImpl, pollIntervalMs: 0, timeoutMs: 1000,
  }), /engine unavailable/);
  await assert.rejects(() => requestKataGoReview("http://worker.example", { nextPlayer: "B", moves: [] }), /HTTPS/);
});

test("refresh recovery queries the original requestId without submitting another analysis", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    assert.match(url, /\/api\/katago\/result\/original-request$/);
    return new Response(JSON.stringify({
      status: "completed", reviewPerspective: "BLACK", review: validReview,
    }));
  };
  const result = await recoverKataGoReview("https://worker.example/", "original-request", 2, {
    fetchImpl, pollIntervalMs: 0, timeoutMs: 1000,
  });
  assert.equal(result.requestId, "original-request");
  assert.equal(result.review.length, 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls.some(({ url }) => url.endsWith("/api/katago/review")), false);
});

test("new review persists its requestId immediately after queue acceptance", async () => {
  let savedId = null;
  const fetchImpl = async (url) => url.endsWith("/api/katago/review")
    ? new Response(JSON.stringify({ requestId: "persist-me" }), { status: 202 })
    : new Response(JSON.stringify({ status: "completed", reviewPerspective: "BLACK", review: validReview }));
  await requestKataGoReview("https://worker.example", {
    nextPlayer: "W", moves: [{ color: "B", vertex: "D4" }],
  }, { fetchImpl, pollIntervalMs: 0, timeoutMs: 1000, onRequestId: (id) => { savedId = id; } });
  assert.equal(savedId, "persist-me");
});

const complete23Review = Array.from({ length: 23 }, (_, turnNumber) => ({
  turnNumber,
  currentPlayer: turnNumber % 2 === 0 ? "B" : "W",
  blackWinrate: Math.min(0.95, 0.5 + turnNumber * 0.01),
  blackScoreLead: turnNumber * 0.25,
  visits: 1001,
}));

test("recovers all 23 review positions from the existing task result", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({
      status: "completed", reviewPerspective: "BLACK", review: complete23Review,
    }));
  };
  const result = await recoverKataGoReview(
    "https://worker.example", "34b07415-71ca-4b08-ab2c-17e07c1963b3", 23,
    { fetchImpl, pollIntervalMs: 0, timeoutMs: 1000 },
  );
  assert.equal(result.review.length, 23);
  assert.deepEqual(result.review.map((item) => item.turnNumber),
    Array.from({ length: 23 }, (_, index) => index));
  assert.equal(result.review[22].visits, 1001);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/katago\/result\/34b07415-71ca-4b08-ab2c-17e07c1963b3$/);
  assert.notEqual(calls[0].options.method, "POST");
});

test("review recovery identity requires the exact ordered moves and next player", () => {
  const snapshot = {
    nextPlayer: "B",
    moves: [{ color: "B", vertex: "D4" }, { color: "W", vertex: "Q16" }],
  };
  const key = createReviewSnapshotKey(snapshot);
  assert.equal(matchesReviewSnapshot(key, snapshot), true);
  assert.equal(matchesReviewSnapshot(key, {
    ...snapshot, moves: [{ color: "B", vertex: "D4" }, { color: "W", vertex: "Q17" }],
  }), false);
  assert.equal(matchesReviewSnapshot(key, { ...snapshot, nextPlayer: "W" }), false);
  assert.equal(matchesReviewSnapshot(null, snapshot), false);
});
