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

test("read-only export produces all 22 moves without changing either stored archive or live board", async ({ page }) => {
  await import22MoveGame(page);
  const before = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
  }));
  const archive = page.locator("#game-archive-select");
  const archive22 = await archive.locator("option").filter({ hasText: /^22 手/ }).getAttribute("value");
  await archive.selectOption(archive22);
  await page.locator("#export-archive-sgf").click();

  const output = page.locator("#archive-sgf-output");
  await expect(output).toHaveAttribute("readonly", "");
  const sgf = await output.inputValue();
  expect(sgf).toMatch(/^\(;FF\[4\]GM\[1\].*RU\[Chinese\]KM\[7\.5\]/);
  expect((sgf.match(/;[BW]\[/g) || []).length).toBe(22);
  await expect(page.locator("#move-number")).toHaveText("22");
  const after = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
  }));
  expect(after).toEqual(before);
});

test("selected archive SGF export uses the selected record, not the live board", async ({ page }) => {
  await import22MoveGame(page);

  // Create a distinct 21-move archive while keeping the live board at 21 moves.
  await page.locator("#undo").click();
  await expect(page.locator("#move-number")).toHaveText("21");
  await page.locator("#save-game-archive").click();
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^21 手/ })).toHaveCount(1);

  const archive = page.locator("#game-archive-select");
  const output = page.locator("#archive-sgf-output");
  const exportSelected = page.locator("#export-archive-sgf");

  const archive21 = await archive.locator("option").filter({ hasText: /^21 手/ }).getAttribute("value");
  await archive.selectOption(archive21);
  await exportSelected.click();
  let sgf = await output.inputValue();
  expect((sgf.match(/;[BW]\[/g) || []).length).toBe(21);
  await expect(page.locator("#message")).toContainText("共 21 手");

  const archive22 = await archive.locator("option").filter({ hasText: /^22 手/ }).getAttribute("value");
  await archive.selectOption(archive22);
  await exportSelected.click();
  sgf = await output.inputValue();
  expect((sgf.match(/;[BW]\[/g) || []).length).toBe(22);
  await expect(page.locator("#message")).toContainText("共 22 手");

  // Selecting/exporting an archive must not replace the live 21-move board.
  await expect(page.locator("#move-number")).toHaveText("21");
});


test("failed pre-import archive write preserves the existing live game", async ({ page }) => {
  await import22MoveGame(page);

  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "katago-web:game-archives:v1") {
        throw new DOMException("Simulated archive storage failure", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await page.locator("#import-sgf").setInputFiles({
    name: "replacement-one-move.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from("(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5];B[qd])", "utf8"),
  });

  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(22);
  await expect(page.locator("#message")).toContainText("当前棋局存档失败");
});


test("failed imported-game archive write rolls back without leaving a partial archive", async ({ page }) => {
  await import22MoveGame(page);
  await page.locator("#save-game-archive").click();
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^22 手/ })).toHaveCount(1);

  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    let archiveWrites = 0;
    Storage.prototype.setItem = function (key, value) {
      if (key === "katago-web:game-archives:v1") {
        archiveWrites += 1;
        if (archiveWrites === 2) {
          throw new DOMException("Simulated imported archive failure", "QuotaExceededError");
        }
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await page.locator("#import-sgf").setInputFiles({
    name: "replacement-one-move.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from("(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5];B[qd])", "utf8"),
  });

  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(22);
  await expect(page.locator("#message")).toContainText("导入棋局存档失败");
  await expect(page.locator("#message")).toContainText("已恢复导入前的棋局");
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^22 手/ })).toHaveCount(1);
  await expect(page.locator("#game-archive-select option").filter({ hasText: /^1 手/ })).toHaveCount(0);
});


test("failed archive write cancels new game and preserves the live board", async ({ page }) => {
  await import22MoveGame(page);
  const archivesBefore = await page.evaluate(() => localStorage.getItem("katago-web:game-archives:v1"));

  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "katago-web:game-archives:v1") {
        throw new DOMException("Simulated archive storage failure", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  });

  await page.locator("#new-game").click();
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(22);
  await expect(page.locator("#message")).toContainText("新建棋局已取消");
  await expect(page.locator("#message")).toContainText("原棋局保持不变");
  const archivesAfter = await page.evaluate(() => localStorage.getItem("katago-web:game-archives:v1"));
  expect(archivesAfter).toBe(archivesBefore);
});


test("repeated undo restores referee dispute actions and pass history in reverse order", async ({ page }) => {
  await page.goto("/");
  await page.locator("#import-sgf").setInputFiles({
    name: "two-stones.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from("(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5];B[qd];W[dp])", "utf8"),
  });
  await expect(page.locator("#move-number")).toHaveText("2");
  await expect(page.locator("#board .stone")).toHaveCount(2);

  // Two passes enter scoring. Proposals intentionally disagree because Black
  // marks one stone dead while White accepts the empty dead-stone set.
  await page.locator('#actions [data-action="pass"]').click();
  await page.locator('#actions [data-action="pass"]').click();
  await expect(page.locator("#move-number")).toHaveText("4");
  await expect(page.locator("#phase")).toHaveText("终局死子确认");

  await page.locator("#board button:has(.stone.black)").click();
  await page.locator('#actions [data-action="black-proposal"]').click();
  // Clear the selection before White submits, so the two proposals differ.
  await page.locator("#board button:has(.stone.black)").click();
  await page.locator('#actions [data-action="white-proposal"]').click();
  await page.locator('#actions [data-action="resume-black"]').click();
  await expect(page.locator("#phase")).toHaveText("对局进行中");
  await expect(page.locator("#move-number")).toHaveText("4");

  // Each undo must restore the exact preceding referee state, not merely the
  // board and move count. The first three undos traverse resume/proposals.
  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("终局死子确认");
  await expect(page.locator("#move-number")).toHaveText("4");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("终局死子确认");
  await expect(page.locator("#move-number")).toHaveText("4");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("终局死子确认");
  await expect(page.locator("#move-number")).toHaveText("4");
  await expect(page.locator("#board .stone")).toHaveCount(2);

  // The next two undos reverse the two passes and return to the imported
  // two-move position with the original side to play.
  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("对局进行中");
  await expect(page.locator("#move-number")).toHaveText("3");
  await expect(page.locator("#turn")).toHaveText("白棋行棋");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("对局进行中");
  await expect(page.locator("#move-number")).toHaveText("2");
  await expect(page.locator("#turn")).toHaveText("黑棋行棋");
  await expect(page.locator("#board .stone")).toHaveCount(2);
});


test("archive restore survives refresh and preserves referee undo history", async ({ page }) => {
  await page.goto("/");
  await page.locator("#import-sgf").setInputFiles({
    name: "two-stones.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from("(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5];B[qd];W[dp])", "utf8"),
  });
  await expect(page.locator("#move-number")).toHaveText("2");

  await page.locator('#actions [data-action="pass"]').click();
  await page.locator('#actions [data-action="pass"]').click();
  await expect(page.locator("#phase")).toHaveText("终局死子确认");

  await page.locator("#board button:has(.stone.black)").click();
  await page.locator('#actions [data-action="black-proposal"]').click();
  await page.locator("#board button:has(.stone.black)").click();
  await page.locator('#actions [data-action="white-proposal"]').click();
  await expect(page.locator('#actions [data-action="resume-black"]')).toBeVisible();
  await page.locator('#actions [data-action="resume-black"]').click();
  await expect(page.locator("#phase")).toHaveText("对局进行中");

  await page.locator("#save-game-archive").click();
  await expect(page.locator("#message")).toContainText("已保存当前棋局为存档");
  // Capture the exact archive identity while the save action has selected it.
  const savedArchiveId = await page.locator("#game-archive-select").inputValue();
  expect(savedArchiveId).toBeTruthy();

  // Move away from the saved position, then reload so the archive must be
  // recovered from persistent storage rather than in-memory state.
  await page.locator("#new-game").click();
  await expect(page.locator("#move-number")).toHaveText("0");
  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("0");
  // Restore the exact archive created above, independent of list ordering
  // and any other archives with the same move count.
  await page.locator("#game-archive-select").selectOption(savedArchiveId);
  await page.locator("#restore-game-archive").click();
  await expect(page.locator("#message")).toContainText("已恢复 4 手棋局");
  await expect(page.locator("#phase")).toHaveText("对局进行中");
  await expect(page.locator("#board .stone")).toHaveCount(2);

  // A second refresh exercises startup deserialization of the restored live
  // state before any undo operation is attempted.
  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("4");
  await expect(page.locator("#phase")).toHaveText("对局进行中");
  await expect(page.locator("#board .stone")).toHaveCount(2);
  await expect(page.locator("#game-storage-diagnostic")).toContainText("自动保存正常（4 手）");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("终局死子确认");
  await expect(page.locator("#move-number")).toHaveText("4");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("终局死子确认");
  await expect(page.locator("#move-number")).toHaveText("4");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("终局死子确认");
  await expect(page.locator("#move-number")).toHaveText("4");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("对局进行中");
  await expect(page.locator("#move-number")).toHaveText("3");
  await expect(page.locator("#turn")).toHaveText("白棋行棋");

  await page.locator("#undo").click();
  await expect(page.locator("#phase")).toHaveText("对局进行中");
  await expect(page.locator("#move-number")).toHaveText("2");
  await expect(page.locator("#turn")).toHaveText("黑棋行棋");
  await expect(page.locator("#board .stone")).toHaveCount(2);
});


test("imported 22-move SGF undo restores the real board and move history after refresh", async ({ page }) => {
  await import22MoveGame(page);

  const readLiveState = () => page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("katago-web:current-game:v1"));
    const stones = [...document.querySelectorAll("#board button[data-index]")].flatMap((point) => {
      const stone = point.querySelector(".stone");
      return stone ? [{ index: Number(point.dataset.index), color: stone.classList.contains("black") ? 1 : 2 }] : [];
    });
    return {
      moveNumber: saved.match.moveNumber,
      toPlay: saved.match.toPlay,
      board: saved.match.board,
      lastMove: saved.lastMove,
      engineMoves: saved.engineMoves,
      undoHistory: saved.undoHistory,
      stones,
      lastMarked: Number(document.querySelector("#board button.last")?.dataset.index ?? -1),
    };
  });

  const imported = await readLiveState();
  expect(imported.moveNumber).toBe(22);
  expect(imported.engineMoves).toHaveLength(22);
  expect(imported.undoHistory).toHaveLength(22);

  // Reload first: the subsequent undo operations must use restored persisted history.
  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(imported.stones.length);

  // Undo exactly one move and compare the visible board to the persisted referee snapshot.
  await page.locator("#undo").click();
  await expect(page.locator("#move-number")).toHaveText("21");
  const afterOneUndo = await readLiveState();
  expect(afterOneUndo.moveNumber).toBe(21);
  expect(afterOneUndo.toPlay).toBe(2);
  expect(afterOneUndo.engineMoves).toEqual(imported.engineMoves.slice(0, 21));
  expect(afterOneUndo.undoHistory).toHaveLength(21);
  expect(afterOneUndo.board).toEqual(imported.undoHistory[21].match.board);
  expect(afterOneUndo.stones).toEqual(afterOneUndo.board.flatMap((color, index) =>
    color === 0 ? [] : [{ index, color }]));
  expect(afterOneUndo.lastMarked).toBe(afterOneUndo.lastMove ?? -1);

  // Then undo four more moves to exercise repeated LIFO restoration, not just one pop.
  for (let expectedMove = 20; expectedMove >= 17; expectedMove -= 1) {
    await page.locator("#undo").click();
    await expect(page.locator("#move-number")).toHaveText(String(expectedMove));
  }
  const afterFiveUndos = await readLiveState();
  expect(afterFiveUndos.moveNumber).toBe(17);
  expect(afterFiveUndos.toPlay).toBe(2);
  expect(afterFiveUndos.engineMoves).toEqual(imported.engineMoves.slice(0, 17));
  expect(afterFiveUndos.undoHistory).toHaveLength(17);
  expect(afterFiveUndos.board).toEqual(imported.undoHistory[17].match.board);
  expect(afterFiveUndos.stones).toEqual(afterFiveUndos.board.flatMap((color, index) =>
    color === 0 ? [] : [{ index, color }]));
  expect(afterFiveUndos.lastMarked).toBe(afterFiveUndos.lastMove ?? -1);
  await expect(page.locator("#turn")).toHaveText("白棋行棋");

  // Continue real UI undo from move 17 all the way to the empty starting board.
  for (let expectedMove = 16; expectedMove >= 0; expectedMove -= 1) {
    await page.locator("#undo").click();
    await expect(page.locator("#move-number")).toHaveText(String(expectedMove));
  }
  const fullyUndone = await readLiveState();
  expect(fullyUndone.moveNumber).toBe(0);
  expect(fullyUndone.toPlay).toBe(1);
  expect(fullyUndone.board).toHaveLength(361);
  expect(fullyUndone.board.every((color) => color === 0)).toBe(true);
  expect(fullyUndone.stones).toEqual([]);
  expect(fullyUndone.engineMoves).toEqual([]);
  expect(fullyUndone.undoHistory).toEqual([]);
  expect(fullyUndone.lastMove).toBeNull();
  expect(fullyUndone.lastMarked).toBe(-1);
  await expect(page.locator("#board .stone")).toHaveCount(0);
  await expect(page.locator("#turn")).toHaveText("黑棋行棋");
  await expect(page.locator("#undo")).toBeDisabled();

  // The fully undone state must survive a reload, and a new move must
  // re-enable undo normally rather than retaining stale imported history.
  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("0");
  await expect(page.locator("#board .stone")).toHaveCount(0);
  await expect(page.locator("#undo")).toBeDisabled();
  const emptyStateAfterReload = await readLiveState();
  expect(emptyStateAfterReload.board.every((color) => color === 0)).toBe(true);
  expect(emptyStateAfterReload.engineMoves).toEqual([]);
  expect(emptyStateAfterReload.undoHistory).toEqual([]);
  await page.locator('#board button[data-index="0"]').click();
  await expect(page.locator("#move-number")).toHaveText("1");
  await expect(page.locator("#board .stone")).toHaveCount(1);
  await expect(page.locator("#undo")).toBeEnabled();
  await page.locator("#undo").click();
  await expect(page.locator("#move-number")).toHaveText("0");
  await expect(page.locator("#board .stone")).toHaveCount(0);
  await expect(page.locator("#undo")).toBeDisabled();
});



test("multi-game SGF import preserves the live board, undo history, and saved archives", async ({ page }) => {
  await import22MoveGame(page);

  const before = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
    stones: [...document.querySelectorAll("#board .stone")].map((stone) => ({
      color: stone.classList.contains("black") ? "black" : "white",
      index: Number(stone.closest("button[data-index]").dataset.index),
    })).sort((a, b) => a.index - b.index),
  }));

  // A collection with two game trees is unsupported and must be rejected
  // transactionally instead of replacing the current game with either tree.
  await page.locator("#import-sgf").setInputFiles({
    name: "two-games.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from(
      "(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[aa])(;FF[4]GM[1]SZ[19]RU[Chinese]KM[7.5];B[bb])",
      "utf8",
    ),
  });

  await expect(page.locator("#message")).toContainText("SGF 导入失败");
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(before.stones.length);
  const after = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
    stones: [...document.querySelectorAll("#board .stone")].map((stone) => ({
      color: stone.classList.contains("black") ? "black" : "white",
      index: Number(stone.closest("button[data-index]").dataset.index),
    })).sort((a, b) => a.index - b.index),
  }));
  expect(after).toEqual(before);

  // The rejected multi-game collection must remain rejected across a reload:
  // verify the persisted live game, archive records, and rendered stones.
  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(before.stones.length);
  const afterReload = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
    stones: [...document.querySelectorAll("#board .stone")].map((stone) => ({
      color: stone.classList.contains("black") ? "black" : "white",
      index: Number(stone.closest("button[data-index]").dataset.index),
    })).sort((a, b) => a.index - b.index),
  }));
  expect(afterReload).toEqual(before);

  // The prior undo history must remain functional after rejecting the collection.
  await page.locator("#undo").click();
  await expect(page.locator("#move-number")).toHaveText("21");
  const currentAfterUndo = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("katago-web:current-game:v1"))
  );
  expect(currentAfterUndo.engineMoves).toHaveLength(21);
  expect(currentAfterUndo.undoHistory).toHaveLength(21);
});

test("illegal SGF import preserves the live board, undo history, and saved archives", async ({ page }) => {
  await import22MoveGame(page);

  const before = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
    stones: [...document.querySelectorAll("#board .stone")].map((stone) => ({
      color: stone.classList.contains("black") ? "black" : "white",
      index: Number(stone.closest("button[data-index]").dataset.index),
    })).sort((a, b) => a.index - b.index),
  }));

  // The second move illegally repeats the occupied point. Parsing/replay must
  // fail before the importer can replace or archive the current live game.
  await page.locator("#import-sgf").setInputFiles({
    name: "illegal-replacement.sgf",
    mimeType: "application/x-go-sgf",
    buffer: Buffer.from(
      "(;FF[4]GM[1]CA[UTF-8]SZ[19]RU[Chinese]KM[7.5];B[aa];W[aa])",
      "utf8",
    ),
  });

  await expect(page.locator("#message")).toContainText("SGF 导入失败");
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(before.stones.length);

  const after = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
    stones: [...document.querySelectorAll("#board .stone")].map((stone) => ({
      color: stone.classList.contains("black") ? "black" : "white",
      index: Number(stone.closest("button[data-index]").dataset.index),
    })).sort((a, b) => a.index - b.index),
  }));
  expect(after).toEqual(before);

  // Reload after the failed import: the original live game and archive
  // records must still be the persisted state, not just the in-memory DOM.
  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(before.stones.length);
  const afterReload = await page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
    stones: [...document.querySelectorAll("#board .stone")].map((stone) => ({
      color: stone.classList.contains("black") ? "black" : "white",
      index: Number(stone.closest("button[data-index]").dataset.index),
    })).sort((a, b) => a.index - b.index),
  }));
  expect(afterReload).toEqual(before);

  // A successful undo proves the original 22-step history remains usable
  // after the failed import and subsequent reload.
  await page.locator("#undo").click();
  await expect(page.locator("#move-number")).toHaveText("21");
  await expect(page.locator("#board .stone")).toHaveCount(before.stones.length - 1);
  const currentAfterUndo = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("katago-web:current-game:v1"))
  );
  expect(currentAfterUndo.engineMoves).toHaveLength(21);
  expect(currentAfterUndo.undoHistory).toHaveLength(21);
});


test("empty and invalid UTF-8 SGF files preserve the live game, undo history, and archives", async ({ page }) => {
  await import22MoveGame(page);

  const readPersistedState = () => page.evaluate(() => ({
    current: localStorage.getItem("katago-web:current-game:v1"),
    archives: localStorage.getItem("katago-web:game-archives:v1"),
    stones: [...document.querySelectorAll("#board .stone")].map((stone) => ({
      color: stone.classList.contains("black") ? "black" : "white",
      index: Number(stone.closest("button[data-index]").dataset.index),
    })).sort((a, b) => a.index - b.index),
  }));

  const before = await readPersistedState();
  const malformedFiles = [
    {
      name: "empty.sgf",
      buffer: Buffer.alloc(0),
    },
    {
      name: "invalid-utf8.sgf",
      buffer: Buffer.concat([
        Buffer.from("(;FF[4]CA[UTF-8]SZ[19]C[", "utf8"),
        Buffer.from([0xff]),
        Buffer.from("])", "utf8"),
      ]),
    },
  ];

  for (const file of malformedFiles) {
    await page.locator("#import-sgf").setInputFiles({
      name: file.name,
      mimeType: "application/x-go-sgf",
      buffer: file.buffer,
    });
    await expect(page.locator("#message")).toContainText("SGF 导入失败");
    await expect(page.locator("#move-number")).toHaveText("22");
    await expect(page.locator("#board .stone")).toHaveCount(before.stones.length);
    expect(await readPersistedState()).toEqual(before);
  }

  // Rejected byte streams must not damage persisted state or the imported
  // undo stack after a browser reload.
  await page.reload();
  await expect(page.locator("#move-number")).toHaveText("22");
  await expect(page.locator("#board .stone")).toHaveCount(before.stones.length);
  expect(await readPersistedState()).toEqual(before);

  await page.locator("#undo").click();
  await expect(page.locator("#move-number")).toHaveText("21");
  const afterUndo = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("katago-web:current-game:v1"))
  );
  expect(afterUndo.engineMoves).toHaveLength(21);
  expect(afterUndo.undoHistory).toHaveLength(21);
});
