import { test, expect } from "@playwright/test";

const run109Sgf = "(;FF[4]GM[1]CA[UTF-8]AP[KataGo Web]SZ[19]RU[Chinese]KM[7.5];B[qd];W[dp];B[dc];W[qp];B[df];W[op];B[od];W[nd];B[ne];W[oc];B[oe];W[pc];B[md];W[nc];B[qc];W[mc];B[cq];W[dq];B[cp];W[do];B[bn];W[jq])";

async function import22MoveGame(page) {
  await page.goto("/");
  await page.locator("#import-sgf").setInputFiles({
    name: "run109-22-moves.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from(run109Sgf, "utf8"),
  });
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#message")).toContainText("已导入并存档");
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^22 手/ })).toHaveCount(1);
}

test("restore button restores the selected 22-move SGF archive in a real browser", async ({ page }) => {
  await import22MoveGame(page);

  // Start a fresh board only inside this isolated Playwright browser context.
  await page.locator("#new-game").click();
  await expect(page.locator("#move-number")).toHaveText("0");

  const archive = page.locator("#game-archive-select");
  const archive22 = await archive.locator("option").filter({ hasText: /^22 手/ }).getAttribute("value");
  await archive.selectOption(archive22);
  const restore = page.locator("#restore-game-archive");
  await expect(restore).toBeEnabled();
  await restore.click();

  await expect(page.locator("#archive-restore-diagnostic")).toHaveText("恢复诊断：页面已收到「恢复存档」点击事件。");
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(22);
  await expect(page.locator("#message")).toHaveText("已恢复 22 手棋局。");
});

test("restoring a zero-move archive does not destroy the saved 22-move archive", async ({ page }) => {
  await import22MoveGame(page);

  await page.locator("#new-game").click();
  await page.locator("#new-game").click();

  const archive = page.locator("#game-archive-select");
  const archive0 = await archive.locator("option").filter({ hasText: /^0 手/ }).getAttribute("value");
  await archive.selectOption(archive0);
  await page.locator("#restore-game-archive").click();
  await expect(page.locator("#move-number")).toHaveText("0");
  await expect(page.locator("#message")).toHaveText("已恢复 0 手棋局。");

  const archive22 = await archive.locator("option").filter({ hasText: /^22 手/ }).getAttribute("value");
  await archive.selectOption(archive22);
  await page.locator("#restore-game-archive").click();
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(22);
  await expect(page.locator("#message")).toHaveText("已恢复 22 手棋局。");
});


test("manual referee warnings survive reload and independent archive restore", async ({ page }) => {
  await page.goto("/");
  await page.locator("#referee-warning-color").selectOption("white");
  await page.locator("#referee-warning-reason").fill("测试：裁判记录白方警告");
  await page.locator("#record-referee-warning").click();

  await expect(page.locator("#referee-log")).toContainText("黑 0 次 · 白 1 次");
  await expect(page.locator("#referee-log")).toContainText("测试：裁判记录白方警告");
  await expect(page.locator("#message")).toContainText("已记录白棋一次裁判警告");

  await page.reload();
  await expect(page.locator("#referee-log")).toContainText("黑 0 次 · 白 1 次");
  await expect(page.locator("#referee-log")).toContainText("测试：裁判记录白方警告");

  await page.locator("#new-game").click();
  await expect(page.locator("#referee-log")).toContainText("黑 0 次 · 白 0 次");
  const archive = page.locator("#game-archive-select");
  const warningArchive = archive.locator("option").filter({ hasText: /^0 手/ }).last();
  await archive.selectOption(await warningArchive.getAttribute("value"));
  await page.locator("#restore-game-archive").click();

  await expect(page.locator("#referee-log")).toContainText("黑 0 次 · 白 1 次");
  await expect(page.locator("#referee-log")).toContainText("测试：裁判记录白方警告");
});


test("manual referee warning survives SGF export and re-import", async ({ page }) => {
  await page.goto("/");
  const reason = "SGF round-trip warning ] with \\ slash";
  await page.locator("#referee-warning-color").selectOption("black");
  await page.locator("#referee-warning-reason").fill(reason);
  await page.locator("#record-referee-warning").click();
  await expect(page.locator("#referee-log")).toContainText("黑 1 次 · 白 0 次");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-sgf").click();
  const download = await downloadPromise;
  const filePath = await download.path();
  expect(filePath).toBeTruthy();

  await page.locator("#import-sgf").setInputFiles(filePath);
  await expect(page.locator("#message")).toContainText("已导入并存档");
  await expect(page.locator("#referee-log")).toContainText("黑 1 次 · 白 0 次");
  await expect(page.locator("#referee-log")).toContainText(reason);
});


test("automatic referee ruling exports and re-imports without becoming a pass", async ({ page }) => {
  await page.goto("/");
  for (const index of [19, 21, 1, 39]) {
    await page.locator(`#board button[data-index="${index}"]`).click();
    if (index !== 39) await page.locator('#actions button[data-action="pass"]').click();
  }
  await page.locator('#board button[data-index="20"]').click();
  await expect(page.locator("#referee-log")).toContainText("forbidden-intersection");
  await expect(page.locator("#move-number")).toHaveText("8");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-sgf").click();
  const download = await downloadPromise;
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  await page.locator("#import-sgf").setInputFiles(filePath);
  await expect(page.locator("#message")).toContainText("已导入并存档");
  await expect(page.locator("#referee-log")).toContainText("forbidden-intersection");
  await expect(page.locator("#move-number")).toHaveText("8");
  await expect(page.locator("#turn")).toContainText("黑棋行棋");
});


test("manually saves a continued 25-move game and restores it from the archive list", async ({ page }) => {
  const sgf24 = "(;FF[4]GM[1]CA[UTF-8]AP[KataGo Web]SZ[19]RU[Chinese]KM[7.5];B[qd];W[dp];B[dc];W[qp];B[df];W[op];B[od];W[nd];B[ne];W[oc];B[oe];W[pc];B[md];W[nc];B[qc];W[mc];B[cq];W[dq];B[cp];W[do];B[bn];W[jq];B[lc];W[cm])";
  await page.goto("/");
  await page.locator("#import-sgf").setInputFiles({
    name: "game-24-moves.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from(sgf24, "utf8"),
  });
  await expect(page.locator("#move-number")).toHaveText("24");
  await page.locator('#board button[data-index="0"]').click();
  await expect(page.locator("#move-number")).toHaveText("25");

  await page.locator("#save-game-archive").click();
  await expect(page.locator("#message")).toContainText("已保存当前棋局，共 25 手");
  const archive = page.locator("#game-archive-select");
  await expect(archive.locator("option").filter({ hasText: /^25 手/ })).toHaveCount(1);
  const archive25 = await archive.locator("option").filter({ hasText: /^25 手/ }).getAttribute("value");

  await page.locator("#new-game").click();
  await archive.selectOption(archive25);
  await page.locator("#restore-game-archive").click();
  await expect(page.locator("#move-number")).toHaveText("25");
  await expect(page.locator("#board .stone")).toHaveCount(25);
  await expect(page.locator("#turn")).toContainText("白棋行棋");
});

test("new game is cancelled and the current position is preserved when archive storage fails", async ({ page }) => {
  await page.goto("/");
  await page.locator('#board button[data-index="0"]').click();
  await expect(page.locator("#move-number")).toHaveText("1");
  await expect(page.locator("#board .stone")).toHaveCount(1);

  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "katago-web:game-archives:v1") {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await page.locator("#new-game").click();
  await expect(page.locator("#move-number")).toHaveText("1");
  await expect(page.locator("#board .stone")).toHaveCount(1);
  await expect(page.locator("#message")).toContainText("已取消新建");
  await expect(page.locator("#message")).toContainText("原棋局保持不变");
});


test("invalid archives are hidden after replay validation while valid archives remain available", async ({ page }) => {
  await page.goto("/");
  await page.locator('#board button[data-index="0"]').click();
  await expect(page.locator("#move-number")).toHaveText("1");
  await page.locator("#save-game-archive").click();
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^1 手/ })).toHaveCount(1);

  await page.locator("#new-game").click();
  await page.locator("#save-game-archive").click();
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^0 手/ })).toHaveCount(1);

  await page.evaluate(() => {
    const key = "katago-web:game-archives:v1";
    const archives = JSON.parse(localStorage.getItem(key));
    const oneMove = archives.find((archive) => archive.moveCount === 1);
    if (!oneMove) throw new Error("Expected one-move archive was not found.");
    oneMove.state.match.board[0] = oneMove.state.match.board[0] === 1 ? 2 : 1;
    localStorage.setItem(key, JSON.stringify(archives));
  });

  await page.reload();
  const archive = page.locator("#game-archive-select");
  await expect(archive.locator("option").filter({ hasText: /^1 手/ })).toHaveCount(0);
  await expect(archive.locator("option").filter({ hasText: /^0 手/ })).toHaveCount(1);
  await expect(page.locator("#archive-warning")).toBeVisible();
  await expect(page.locator("#archive-warning")).toContainText("已隐藏 1 个无效或损坏的存档");
  await expect(page.locator("#archive-warning")).toContainText("原始数据未自动删除");

  const validArchive = await archive.locator("option").filter({ hasText: /^0 手/ }).getAttribute("value");
  await archive.selectOption(validArchive);
  await page.locator("#restore-game-archive").click();
  await expect(page.locator("#move-number")).toHaveText("0");
  await expect(page.locator("#message")).toHaveText("已恢复 0 手棋局。");
});


test("22-move imported game survives a real browser reload through current-game autosave", async ({ page }) => {
  await import22MoveGame(page);

  await page.reload();

  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(22);
  await expect(page.locator("#turn")).toContainText("黑棋行棋");
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^22 手/ })).toHaveCount(1);
});

test("24-move archive remains restorable after starting a new game and reloading", async ({ page }) => {
  const sgf24 = "(;FF[4]GM[1]CA[UTF-8]AP[KataGo Web]SZ[19]RU[Chinese]KM[7.5];B[qd];W[dp];B[dc];W[qp];B[df];W[op];B[od];W[nd];B[ne];W[oc];B[oe];W[pc];B[md];W[nc];B[qc];W[mc];B[cq];W[dq];B[cp];W[do];B[bn];W[jq];B[lc];W[cm])";
  await page.goto("/");
  await page.locator("#import-sgf").setInputFiles({
    name: "game-24-moves.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from(sgf24, "utf8"),
  });
  await expect(page.locator("#move-number")).toHaveText("24");
  await expect(page.locator("#message")).toContainText("已导入并存档");

  await page.locator("#new-game").click();
  await expect(page.locator("#move-number")).toHaveText("0");
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^24 手/ })).toHaveCount(1);

  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("0");
  const archive = page.locator("#game-archive-select");
  const archive24 = await archive.locator("option").filter({ hasText: /^24 手/ }).getAttribute("value");
  await archive.selectOption(archive24);
  await page.locator("#restore-game-archive").click();

  await expect(page.locator("#move-number")).toHaveText("24");
  await expect(page.locator("#board .stone")).toHaveCount(24);
  await expect(page.locator("#turn")).toContainText("黑棋行棋");
  await expect(page.locator("#message")).toHaveText("已恢复 24 手棋局。");
});
