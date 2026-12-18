import test from "node:test";
import assert from "node:assert/strict";
import {
  requestKataGoReview, fetchKataGoReviewResult, validateKataGoReviewResult,
} from "../src/katago-review-client.js";

const validReview = [
  { turnNumber: 0, currentPlayer: "B", blackWinrate: 0.5, blackScoreLead: 0, visits: 1001 },
  { turnNumber: 1, currentPlayer: "W", blackWinrate: 0.61, blackScoreLead: 2.1, visits: 1001 },
];

test("submits a full-review request and returns every BLACK-perspective turn", async () => {
  const calls = [];
  const queuedIds = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith("/api/katago/review")) {
      return new Response(JSON.stringify({ requestId: "review-1", status: "queued" }), { status: 202 });
    }
    return new Response(JSON.stringify({ status: "completed", reviewPerspective: "BLACK", review: validReview }));
  };
  const result = await requestKataGoReview("https://worker.example/", {
    nextPlayer: "W", moves: [{ color: "B", vertex: "D4" }],
  }, { fetchImpl, pollIntervalMs: 0, timeoutMs: 1000, onQueued: (id) => queuedIds.push(id) });
  assert.equal(result.requestId, "review-1");
  assert.deepEqual(queuedIds, ["review-1"]);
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

test("recovers a completed review by its saved request ID", async () => {
  const requestId = "d0897eee-6aa6-43fd-a0a7-adf81e903b46";
  const fetchImpl = async (url, options) => {
    assert.match(url, new RegExp(requestId));
    assert.equal(options.cache, "no-store");
    return new Response(JSON.stringify({
      status: "completed", reviewPerspective: "BLACK", review: validReview,
    }));
  };
  const result = await fetchKataGoReviewResult(
    "https://worker.example", requestId, 2, fetchImpl,
  );
  assert.equal(result.requestId, requestId);
  assert.equal(result.review.length, 2);
  assert.equal(validateKataGoReviewResult(result, 2, requestId).review[1].turnNumber, 1);
});

test("does not treat an unfinished saved request as a completed review", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ status: "running" }));
  const result = await fetchKataGoReviewResult(
    "https://worker.example", "d0897eee-6aa6-43fd-a0a7-adf81e903b46", 2, fetchImpl,
  );
  assert.equal(result, null);
});
