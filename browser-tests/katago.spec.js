import { test, expect } from "@playwright/test";

test("locks board and game controls while a KataGo move is pending", async ({ page }) => {
  let releaseResult;
  let notifyResultRequested;
  const corsHeaders = {
    "access-control-allow-origin": "http://127.0.0.1:4173",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, accept",
  };
  const resultRequested = new Promise((resolve) => {
    notifyResultRequested = resolve;
  });

  await page.route("**/api/katago/request", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await route.fulfill({
      status: 202,
      headers: corsHeaders,
      contentType: "application/json",
      body: JSON.stringify({ requestId: "job-lock-test", status: "queued" }),
    });
  });

  await page.route("**/api/katago/result/job-lock-test", async (route) => {
    notifyResultRequested();
    await new Promise((resolve) => {
      releaseResult = resolve;
    });
    await route.fulfill({
      status: 200,
      headers: corsHeaders,
      contentType: "application/json",
      body: JSON.stringify({
        status: "completed",
        move: "Q16",
        analysis: { visits: 1000, winrate: 0.5, scoreLead: 0 },
      }),
    });
  });

  await page.goto("/");
  await page.locator('#actions [data-action="katago"]').click();
  await resultRequested;

  await expect(page.locator('#board button[data-index="0"]')).toBeDisabled();
  await expect(page.locator('#actions [data-action="pass"]')).toBeDisabled();
  await expect(page.locator("#undo")).toBeDisabled();
  await expect(page.locator("#new-game")).toBeDisabled();
  await expect(page.locator("#export-sgf")).toBeDisabled();
  await expect(page.locator("#move-number")).toHaveText("0");

  releaseResult();

  await expect(page.locator("#move-number")).toHaveText("1");
  await expect(page.locator('#board button[data-index="72"] .stone.black')).toBeVisible();
  await expect(page.locator('#board button[data-index="0"]')).toBeEnabled();
});
