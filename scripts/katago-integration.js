import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { KataGoGtp } from "./katago-gtp.js";
import {
  BLACK, WHITE, createMatch, attemptMatchMove, passMatchTurn,
  submitDeadStoneProposal, getMatchScore,
} from "../src/session.js";

function toEngineHistory(match) {
  return (match.gtpHistory ?? []).map((move) => ({
    color: move.color === BLACK ? "B" : "W",
    pass: move.pass === true,
    ...(move.pass ? {} : {
      x: move.point % 19,
      y: Math.floor(move.point / 19),
    }),
  }));
}

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startWebServer() {
  const port = await unusedPort();
  const child = spawn(process.execPath, ["scripts/serve.js"], {
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const base = `http://127.0.0.1:${port}`;
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk.toString(); });
  child.stderr.on("data", (chunk) => { output += chunk.toString(); });
  try {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`Web server exited early: ${output}`);
      try {
        const response = await fetch(`${base}/api/katago/health`);
        if (response.ok) return { child, base };
      } catch {}
      await delay(200);
    }
    throw new Error(`Web server did not become ready: ${output}`);
  } catch (error) {
    child.kill("SIGTERM");
    throw error;
  }
}

test("full natural 19x19 KataGo-vs-KataGo game reaches real two-pass scoring", {
  timeout: 50 * 60 * 1000,
}, async () => {
  const engine = new KataGoGtp();
  let match = createMatch({ komi: 7.5 });
  const maxMoves = 600;
  let aiMoves = 0;
  try {
    while (match.phase === "playing" && match.moveNumber < maxMoves) {
      const color = match.toPlay === BLACK ? "B" : "W";
      const candidate = await engine.genmove({
        history: toEngineHistory(match),
        color,
        komi: match.komi,
      });
      assert.notEqual(candidate.resign, true, `KataGo resigned at move ${match.moveNumber + 1}`);
      if (candidate.pass) {
        match = passMatchTurn(match);
      } else {
        assert.ok(Number.isInteger(candidate.x) && candidate.x >= 0 && candidate.x < 19);
        assert.ok(Number.isInteger(candidate.y) && candidate.y >= 0 && candidate.y < 19);
        const committed = attemptMatchMove(match, candidate.x, candidate.y);
        assert.equal(committed.accepted, true,
          `formal referee rejected AI move ${match.moveNumber + 1}: ${candidate.x},${candidate.y}`);
        match = committed.game;
      }
      aiMoves += 1;
      assert.notEqual(match.phase, "repetition-adjudication",
        `AI self-play reached an unresolved long-cycle adjudication at move ${match.moveNumber}`);
      assert.ok(match.phase === "playing" || match.phase === "scoring",
        `unexpected match phase: ${match.phase}`);
    }

    assert.equal(match.phase, "scoring",
      `game did not naturally reach two consecutive passes within ${maxMoves} moves (phase=${match.phase}, moves=${match.moveNumber})`);
    assert.ok(aiMoves >= 20, `expected a substantial natural game, got ${aiMoves} plies`);
    assert.equal(match.consecutivePasses, 2, "both colors passed naturally");
    match = submitDeadStoneProposal(match, BLACK, []);
    assert.equal(match.phase, "scoring", "first side's dead-stone proposal waits for opponent");
    match = submitDeadStoneProposal(match, WHITE, []);
    assert.equal(match.phase, "finished", "matching proposals complete terminal adjudication");
    const score = getMatchScore(match);
    assert.equal(score.komi, 7.5);
    assert.ok(Number.isFinite(score.black) && Number.isFinite(score.white));
    assert.ok([BLACK, WHITE, null].includes(score.winner));
    console.log(`Natural AI-vs-AI completed: ${aiMoves} plies; score B ${score.black} - W ${score.white}; komi ${score.komi}.`);
  } finally {
    await engine.close();
  }
});

test("real HTTP API and browser board operations use the live KataGo service", {
  timeout: 10 * 60 * 1000,
}, async () => {
  const { child, base } = await startWebServer();
  let browser;
  try {
    const healthResponse = await fetch(`${base}/api/katago/health`);
    assert.equal(healthResponse.status, 200);
    const health = await healthResponse.json();
    assert.equal(health.configured, true);
    assert.equal(health.ready, false, "server starts the engine lazily");

    const pageResponse = await fetch(base);
    assert.equal(pageResponse.status, 200);
    assert.match(await pageResponse.text(), /19路围棋棋盘/);
    const appResponse = await fetch(`${base}/src/main.js`);
    assert.equal(appResponse.status, 200);
    assert.match(await appResponse.text(), /runAiLoop/);

    const malformed = await fetch(`${base}/api/katago/genmove`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ history: [], color: "X", komi: 7.5 }),
    });
    assert.equal(malformed.status, 400, "HTTP layer rejects malformed requests");

    const apiMoveResponse = await fetch(`${base}/api/katago/genmove`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ history: [], color: "B", komi: 7.5 }),
    });
    assert.equal(apiMoveResponse.status, 200);
    const apiPayload = await apiMoveResponse.json();
    assert.ok(apiPayload.move.pass === true ||
      (Number.isInteger(apiPayload.move.x) && apiPayload.move.x >= 0 && apiPayload.move.x < 19 &&
       Number.isInteger(apiPayload.move.y) && apiPayload.move.y >= 0 && apiPayload.move.y < 19),
    "HTTP API returns a valid GTP move");

    const illegalReplay = await fetch(`${base}/api/katago/genmove`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        history: [
          { color: "B", x: 3, y: 3 },
          { color: "W", x: 3, y: 3 },
        ],
        color: "B",
        komi: 7.5,
      }),
    });
    assert.equal(illegalReplay.status, 503,
      "an illegal historical move is rejected by the real GTP engine, not silently replayed");

    browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    const page = await browser.newPage();
    await page.goto(base, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.querySelector("#ai-status")?.textContent.includes("已配置"));
    assert.equal(await page.locator("#board .point").count(), 361,
      "actual browser renders all 361 intersections");

    // Human Black plays at the center; the browser sends the complete history
    // to the real HTTP endpoint and the live KataGo engine replies as White.
    await page.locator("#board .point").nth(180).click();
    await page.waitForFunction(() => document.querySelector("#move-number")?.textContent === "2",
      null, { timeout: 180000 });
    assert.equal(await page.locator("#board .stone").count(), 2,
      "the real browser board displays both the human and KataGo stones");

    // Wait until the human-vs-AI response has fully released the UI,
    // then start AI-vs-AI from a clean board to avoid racing the prior request.
    await page.waitForFunction(() =>
      !document.querySelector("#board .point")?.disabled,
      null, { timeout: 30000 });
    await page.locator("#new-game").click();
    await page.locator("#play-mode").selectOption("ai-vs-ai");
    await page.locator("#start-ai-game").click();
    await page.waitForFunction(() => Number(document.querySelector("#move-number")?.textContent) >= 4,
      null, { timeout: 240000 });
    await page.locator("#start-ai-game").click();
    await page.waitForFunction(() =>
      document.querySelector("#start-ai-game")?.textContent.includes("开始 AI 自我对弈"),
      null, { timeout: 180000 });
    const finalMoveText = await page.locator("#move-number").evaluate((element) => element.textContent?.trim() ?? "");
    const finalMoveNumber = Number.parseInt(finalMoveText, 10);
    const finalAiStatus = (await page.locator("#ai-status").innerText()).trim();
    assert.match(finalMoveText, /^\\d+$/, `browser move counter must be numeric; received "${finalMoveText}"`);
    assert.ok(Number.isFinite(finalMoveNumber) && finalMoveNumber >= 4,
      `actual web UI AI-vs-AI loop made consecutive referee-approved moves (moves=${finalMoveText}, status=${finalAiStatus})`);
  } finally {
    if (browser) await browser.close();
    child.kill("SIGTERM");
    await delay(300);
    if (child.exitCode === null) child.kill("SIGKILL");
  }
});
