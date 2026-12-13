import { test, expect } from "@playwright/test";

test.use({
  viewport: { width: 360, height: 800 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2
});

test("mobile layout fits the screen and supports touch moves", async ({ page }) => {
  await page.goto("/");

  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    board: document.querySelector("#board").getBoundingClientRect().toJSON(),
    columns: document.querySelectorAll("#column-labels span").length,
    rows: document.querySelectorAll("#row-labels span").length
  }));

  expect(dimensions.pageWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  expect(dimensions.board.width).toBeGreaterThan(250);
  expect(dimensions.board.right).toBeLessThanOrEqual(dimensions.viewportWidth);
  expect(dimensions.columns).toBe(19);
  expect(dimensions.rows).toBe(19);

  await page.locator('#board button[data-index="0"]').tap();
  await expect(page.locator("#move-number")).toHaveText("1");
  await expect(page.locator('#board button[data-index="0"] .stone.black')).toBeVisible();

  await page.locator("#undo").tap();
  await expect(page.locator("#move-number")).toHaveText("0");
});

test("mobile assistant form remains usable without horizontal overflow", async ({ page }) => {
  await page.goto("/");

  const form = page.locator("#assistant-form");
  await expect(page.locator("#assistant-input")).toBeVisible();
  await expect(form.locator('button[type="submit"]')).toBeVisible();

  await page.locator("#assistant-input").fill("手机页面测试");
  await form.locator('button[type="submit"]').tap();

  await expect(page.locator("#assistant-messages .user-question").last())
    .toHaveText("手机页面测试");
  await expect(page.locator("#assistant-messages .assistant-reply").last()).toBeVisible();

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(hasHorizontalOverflow).toBe(false);
});
