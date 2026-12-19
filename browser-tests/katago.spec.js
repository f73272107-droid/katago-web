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

test("restores previously available controls and preserves the board when a KataGo result fails", async ({ page }) => {
  let releaseResult;
  let notifyResultRequested;
  let requestCount = 0;
  let resultCount = 0;
  const corsHeaders = {
    "access-control-allow-origin": "http://127.0.0.1:4173",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, accept",
  };
  const resultRequested = new Promise((resolve) => {
    notifyResultRequested = resolve;
  });

  // Intercept both endpoints: this test must never submit a real KataGo job.
  await page.route("**/api/katago/request", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    requestCount += 1;
    await route.fulfill({
      status: 202,
      headers: corsHeaders,
      contentType: "application/json",
      body: JSON.stringify({ requestId: "job-lock-failure-test", status: "queued" }),
    });
  });

  await page.route("**/api/katago/result/job-lock-failure-test", async (route) => {
    resultCount += 1;
    notifyResultRequested();
    await new Promise((resolve) => {
      releaseResult = resolve;
    });
    await route.fulfill({
      status: 200,
      headers: corsHeaders,
      contentType: "application/json",
      body: JSON.stringify({
        status: "failed",
        error: "Mock KataGo failure for browser test",
      }),
    });
  });

  await page.goto("/");
  // Create a real move first so undo and SGF export are initially available.
  await page.locator('#board button[data-index="0"]').click();
  await expect(page.locator("#move-number")).toHaveText("1");
  await expect(page.locator("#undo")).toBeEnabled();
  await expect(page.locator("#export-sgf")).toBeEnabled();

  await page.locator('#actions [data-action="katago"]').click();
  await resultRequested;

  // All controls, including previously usable undo/export, must lock while pending.
  await expect(page.locator('#board button[data-index="1"]')).toBeDisabled();
  await expect(page.locator('#actions [data-action="pass"]')).toBeDisabled();
  await expect(page.locator("#undo")).toBeDisabled();
  await expect(page.locator("#new-game")).toBeDisabled();
  await expect(page.locator("#export-sgf")).toBeDisabled();
  await expect(page.locator("#move-number")).toHaveText("1");

  releaseResult();

  await expect(page.locator("#message")).toContainText("Mock KataGo failure for browser test");
  await expect(page.locator("#move-number")).toHaveText("1");
  await expect(page.locator("#board .stone")).toHaveCount(1);
  await expect(page.locator('#board button[data-index="0"] .stone.black')).toBeVisible();

  // Restore the controls to their pre-request state after the failed result.
  await expect(page.locator('#board button[data-index="1"]')).toBeEnabled();
  await expect(page.locator('#actions [data-action="pass"]')).toBeEnabled();
  await expect(page.locator("#new-game")).toBeEnabled();
  await expect(page.locator("#undo")).toBeEnabled();
  await expect(page.locator("#export-sgf")).toBeEnabled();
  expect(requestCount).toBe(1);
  expect(resultCount).toBe(1);
});


test("uses an explicit mock Worker override without changing the production default", async ({ page }) => {
  const mockWorker = "https://katago-worker-mock.f73272107.workers.dev";
  const observedUrls = [];
  await page.route("**/api/katago/**", async (route) => {
    const request = route.request();
    observedUrls.push(request.url());
    if (request.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "http://127.0.0.1:4173",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type, accept",
        },
      });
      return;
    }
    if (request.url().endsWith("/api/katago/request")) {
      await route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000001", status: "queued" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        requestId: "00000000-0000-4000-8000-000000000001",
        status: "completed",
        move: "Q16",
        analysis: { visits: 1, winrate: 0.5, scoreLead: 0, source: "MOCK ONLY" },
      }),
    });
  });

  await page.goto("/?katagoMockWorker=" + encodeURIComponent(mockWorker));
  await page.locator('#actions [data-action="katago"]').click();
  await expect(page.locator("#move-number")).toHaveText("1");
  expect(observedUrls.length).toBeGreaterThanOrEqual(2);
  expect(observedUrls.every((url) => url.startsWith(mockWorker + "/"))).toBe(true);
});

test("rejects a mock Worker override using a non-default port", async ({ page }) => {
  const invalidWorker = "https://katago-worker-mock.f73272107.workers.dev:8443";
  const productionDefault = "https://katago-worker.f73272107.workers.dev";
  const observedUrls = [];
  await page.route("**/api/katago/**", async (route) => {
    const request = route.request();
    observedUrls.push(request.url());
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "http://127.0.0.1:4173",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, accept",
      } });
      return;
    }
    if (request.url().endsWith("/api/katago/request")) {
      await route.fulfill({ status: 202, contentType: "application/json",
        body: JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000003", status: "queued" }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ status: "completed", move: "Q16",
        analysis: { visits: 1, winrate: 0.5, scoreLead: 0, source: "INTERCEPTED TEST" } }) });
  });

  await page.goto("/?katagoMockWorker=" + encodeURIComponent(invalidWorker));
  await page.locator('#actions [data-action="katago"]').click();
  await expect(page.locator("#move-number")).toHaveText("1");
  expect(observedUrls.length).toBeGreaterThanOrEqual(2);
  expect(observedUrls.every((url) => url.startsWith(productionDefault + "/"))).toBe(true);
  expect(observedUrls.every((url) => !url.startsWith(invalidWorker + "/"))).toBe(true);
});

test("rejects a mock Worker override outside the project Cloudflare account", async ({ page }) => {
  const rejectedWorker = "https://katago-worker-mock.attacker.workers.dev";
  const productionDefault = "https://katago-worker.f73272107.workers.dev";
  const observedUrls = [];
  await page.route("**/api/katago/**", async (route) => {
    const request = route.request();
    observedUrls.push(request.url());
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "http://127.0.0.1:4173",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, accept",
      } });
      return;
    }
    if (request.url().endsWith("/api/katago/request")) {
      await route.fulfill({ status: 202, contentType: "application/json",
        body: JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000002", status: "queued" }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ status: "completed", move: "Q16",
        analysis: { visits: 1, winrate: 0.5, scoreLead: 0, source: "INTERCEPTED TEST" } }) });
  });

  await page.goto("/?katagoMockWorker=" + encodeURIComponent(rejectedWorker));
  await page.locator('#actions [data-action="katago"]').click();
  await expect(page.locator("#move-number")).toHaveText("1");
  expect(observedUrls.length).toBeGreaterThanOrEqual(2);
  expect(observedUrls.every((url) => url.startsWith(productionDefault + "/"))).toBe(true);
  expect(observedUrls.every((url) => !url.startsWith(rejectedWorker + "/"))).toBe(true);
});
