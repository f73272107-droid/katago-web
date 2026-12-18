import { test, expect } from "@playwright/test";
import { createMatch, attemptMatchMove } from "../src/session.js";
import { BLACK } from "../src/game.js";
import { serializeGameState, GAME_STORAGE_KEY } from "../src/game-storage.js";
import { createReviewSnapshotKey } from "../src/katago-review-client.js";

test("browser refresh restores all 23 review positions without a new review POST", async ({ page }) => {
  const moves = [];
  let match = createMatch();
  const columns = "ABCDEFGHJKLMNOPQRST";
  const points = [];
  for (let y = 0; y < 19; y += 2) {
    for (let x = 0; x < 19; x += 2) points.push({ x, y });
  }
  for (const { x, y } of points.slice(0, 22)) {
    const color = match.toPlay === BLACK ? "B" : "W";
    const attempt = attemptMatchMove(match, x, y);
    expect(attempt.accepted).toBe(true);
    match = attempt.game;
    moves.push({ color, vertex: columns[x] + (19 - y) });
  }
  const requestId = "00000000-0000-4000-8000-000000000022";
  const saved = serializeGameState({
    version: 1,
    match, selectedDead: [], lastMove: null, undoHistory: [], engineMoves: moves,
    reviewRequestId: requestId,\n    reviewRequestSnapshotKey: createReviewSnapshotKey({\n      nextPlayer: match.toPlay === BLACK ? "B" : "W", moves,\n    }),\n    reviewResult: null, reviewedMovesKey: null,
    selectedReviewTurn: 0,
  });
  const review = Array.from({ length: 23 }, (_, turnNumber) => ({
    turnNumber, currentPlayer: turnNumber % 2 === 0 ? "B" : "W",
    blackWinrate: 0.5 + turnNumber / 100, blackScoreLead: turnNumber / 4, visits: 1001,
  }));
  let resultGets = 0;
  let reviewPosts = 0;
  await page.route("https://katago-worker.f73272107.workers.dev/api/katago/**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") reviewPosts += 1;
    if (request.url().endsWith("/api/katago/result/" + requestId)) {
      resultGets += 1;
      await route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ status: "completed", reviewPerspective: "BLACK", review }) });
      return;
    }
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Unexpected KataGo endpoint" }) });
  });
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
    key: GAME_STORAGE_KEY, value: saved,
  });
  await page.goto("/");
  await expect(page.locator("#review-panel")).toBeVisible();
  await expect(page.locator(".review-turn")).toHaveCount(23);
  await expect(page.locator(".review-turn").last()).toContainText("第 22 局面");
  await expect(page.locator("#review-board .review-point")).toHaveCount(361);
  await page.reload();
  await expect(page.locator("#review-panel")).toBeVisible();
  await expect(page.locator(".review-turn")).toHaveCount(23);
  expect(resultGets).toBe(1);
  expect(reviewPosts).toBe(0);
});
