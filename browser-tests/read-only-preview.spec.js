import { test, expect } from "@playwright/test";
import { createMatch, attemptMatchMove } from "../src/session.js";
import { BLACK } from "../src/game.js";
import { createPreviewTransferPayload } from "../src/game-storage.js";
import { createReviewSnapshotKey } from "../src/katago-review-client.js";

test("read-only preview imports an old game, blocks game mutations, and restores review by GET only", async ({ page }) => {
  const columns = "ABCDEFGHJKLMNOPQRST";
  let match = createMatch();
  const engineMoves = [];
  for (const [x, y] of [[3, 3], [15, 15]]) {
    const color = match.toPlay === BLACK ? "B" : "W";
    const result = attemptMatchMove(match, x, y);
    expect(result.accepted).toBe(true);
    match = result.game;
    engineMoves.push({ color, vertex: columns[x] + (19 - y) });
  }

  const requestId = "00000000-0000-4000-8000-000000000014";
  const snapshot = {
    nextPlayer: match.toPlay === BLACK ? "B" : "W",
    moves: engineMoves,
  };
  const payload = createPreviewTransferPayload({
    version: 1, match, selectedDead: [], lastMove: 15 * 19 + 15,
    undoHistory: [{ placeholder: true }], engineMoves,
    reviewRequestId: requestId,
    reviewRequestSnapshotKey: createReviewSnapshotKey(snapshot),
    reviewResult: null, reviewedMovesKey: null, selectedReviewTurn: 0,
  });

  const review = Array.from({ length: 3 }, (_, turnNumber) => ({
    turnNumber,
    currentPlayer: turnNumber % 2 === 0 ? "B" : "W",
    blackWinrate: 0.55 - turnNumber * 0.02,
    blackScoreLead: 1.5 - turnNumber,
    visits: 1200,
  }));
  let resultGets = 0;
  let postRequests = 0;

  await page.route("http://127.0.0.1:4173/", async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(
      "</head>",
      '<meta name="katago-readonly-preview" content="true"></head>',
    );
    await route.fulfill({ response, body: html });
  });
  await page.route("**/api/katago/**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") postRequests += 1;
    if (request.method() === "GET" && request.url().includes("/api/katago/result/" + requestId)) {
      resultGets += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "completed", reviewPerspective: "BLACK", review }),
      });
      return;
    }
    await route.fulfill({ status: 405, contentType: "application/json", body: '{"error":"read-only"}' });
  });

  await page.goto("/");
  await expect(page.locator("#preview-readonly-notice")).toBeVisible();
  await page.locator("#preview-state-data").fill(payload);
  await page.locator("#import-preview-state").click();

  await expect(page.locator("#review-panel")).toBeVisible();
  await expect(page.locator(".review-turn")).toHaveCount(3);
  await expect(page.locator(".review-turn").last()).toContainText("第 2 局面");

  await expect(page.locator("#board button[data-index='0']")).toBeDisabled();
  await expect(page.locator("#undo")).toBeDisabled();
  await expect(page.locator("#new-game")).toBeDisabled();
  await expect(page.locator("#review-game")).toBeDisabled();
  await expect(page.locator("#export-sgf")).toBeEnabled();
  await expect(page.locator("#actions button")).toHaveCount(1);
  await expect(page.locator("#actions button")).toBeDisabled();

  await page.locator("#board button[data-index='0']").click({ force: true });
  await expect(page.locator("#move-number")).toHaveText("2");
  await page.locator("#review-turn").count();
  await page.locator(".review-turn").nth(1).click();
  await expect(page.locator("#review-details")).toContainText("第 1 个局面");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-sgf").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.sgf$/);

  expect(resultGets).toBe(1);
  expect(postRequests).toBe(0);
});
