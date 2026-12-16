import { test, expect } from "@playwright/test";

test("shows KataGo win rate, score lead, visits, and top five candidates", async ({ page }) => {
  const worker = "https://katago-worker.f73272107.workers.dev";
  await page.route(worker + "/api/katago/request", async (route) => {
    await route.fulfill({
      status: 202,
      headers: { "access-control-allow-origin": "http://127.0.0.1:4173" },
      contentType: "application/json",
      body: JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000001", status: "queued" })
    });
  });
  await page.route(worker + "/api/katago/result/**", async (route) => {
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "http://127.0.0.1:4173" },
      contentType: "application/json",
      body: JSON.stringify({
        status: "completed",
        move: "D4",
        analysis: {
          visits: 1200,
          winrate: 0.625,
          scoreLead: 4.25,
          "候选着法": [
            { move: "D4", visits: 1200, winrate: 0.625, scoreLead: 4.25 },
            { move: "Q16", visits: 900, winrate: 0.601, scoreLead: 3.1 },
            { move: "C3", visits: 700, winrate: 0.588, scoreLead: 2.4 },
            { move: "R17", visits: 500, winrate: 0.57, scoreLead: 1.8 },
            { move: "D16", visits: 300, winrate: 0.55, scoreLead: 1.1 },
            { move: "K10", visits: 100, winrate: 0.51, scoreLead: 0.2 }
          ]
        }
      })
    });
  });

  await page.goto("/");
  await expect(page.locator("#katago-analysis")).toBeVisible();
  await page.locator('[data-action="katago"]').click();

  await expect(page.locator("#analysis-status")).toContainText("AI 落子 D4", { timeout: 15000 });
  await expect(page.locator("#analysis-winrate")).toHaveText("62.5%");
  await expect(page.locator("#analysis-score-lead")).toHaveText("+4.25 目");
  await expect(page.locator("#analysis-visits")).toHaveText("1,200");
  await expect(page.locator("#analysis-candidates tr")).toHaveCount(5);
  await expect(page.locator("#analysis-candidates")).toContainText("Q16");
  await expect(page.locator("#analysis-candidates")).not.toContainText("K10");
  await expect(page.locator("#message")).toContainText("分析结果已更新");
});
