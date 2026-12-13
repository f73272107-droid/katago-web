import { test, expect } from "@playwright/test";

test("browser sends a question to the Node.js assistant and renders its response", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#assistant-title")).toHaveText("围棋 AI 助手");

  await page.locator("#assistant-input").fill("中国规则如何计分？");
  await page.locator("#assistant-form button[type=submit]").click();

  await expect(page.locator("#assistant-messages .user-question").last())
    .toHaveText("中国规则如何计分？");
  await expect(page.locator("#assistant-messages .assistant-reply").last())
    .toContainText("中国规则、贴目 7.5");
  await expect(page.locator("#assistant-mode")).toContainText("模拟备用模式");
  await expect(page.locator("#assistant-input")).toBeEnabled();
});

test("browser rejects an empty assistant question without making a request", async ({ page }) => {
  let apiRequests = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/assistant")) apiRequests += 1;
  });

  await page.goto("/");
  await page.locator("#assistant-form button[type=submit]").click();

  await expect(page.locator("#assistant-messages .assistant-warning").last())
    .toHaveText("请先输入问题。");
  expect(apiRequests).toBe(0);
});
