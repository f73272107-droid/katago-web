const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function validateGame(game) {
  if (!game || !Array.isArray(game.moves) || !["B", "W"].includes(game.nextPlayer)) throw new TypeError("棋局状态无效，无法请求完整复盘。");
  if (game.moves.length > 1000) throw new RangeError("复盘棋谱不能超过 1000 手。");
}

export function validateReview(result, expectedTurns) {
  if (result.reviewPerspective !== "BLACK") throw new Error("复盘数据不是黑方统一视角，已拒绝显示。");
  if (!Array.isArray(result.review) || result.review.length !== expectedTurns) throw new Error(`复盘局面数量错误：预期 ${expectedTurns}，实际 ${result.review?.length ?? 0}。`);
  result.review.forEach((item, index) => {
    if (!item || item.turnNumber !== index || !["B", "W"].includes(item.currentPlayer)
      || !Number.isFinite(item.blackWinrate) || item.blackWinrate < 0 || item.blackWinrate > 1
      || !Number.isFinite(item.blackScoreLead) || !Number.isInteger(item.visits) || item.visits < 1) {
      throw new Error(`第 ${index} 个局面的复盘数据无效。`);
    }
  });
  return result.review;
}

async function readResult(root, requestId, expectedTurns, fetchImpl) {
  const response = await fetchImpl(root + "/api/katago/result/" + encodeURIComponent(requestId), {
    headers: { accept: "application/json" }, cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "查询复盘任务失败。");
  if (result.status === "failed") throw new Error(result.error || "KataGo 完整复盘失败。");
  if (result.status === "completed") return {
    requestId, reviewPerspective: result.reviewPerspective,
    review: validateReview(result, expectedTurns),
  };
  return null;
}

export async function recoverKataGoReview(baseUrl, requestId, expectedTurns, {
  fetchImpl = fetch, pollIntervalMs = 2500, timeoutMs = 1800000,
} = {}) {
  if (typeof baseUrl !== "string" || !/^https:\/\//.test(baseUrl)) throw new TypeError("请先配置 HTTPS 版 KataGo Worker 地址。");
  if (!requestId || typeof requestId !== "string") throw new TypeError("缺少原复盘任务 requestId。");
  const root = baseUrl.replace(/\/$/, "");
  const deadline = Date.now() + timeoutMs;
  do {
    const completed = await readResult(root, requestId, expectedTurns, fetchImpl);
    if (completed) return completed;
    if (Date.now() >= deadline) break;
    await sleep(pollIntervalMs);
  } while (Date.now() < deadline);
  throw new Error("原复盘任务尚未完成或查询超时；未重新提交分析。");
}

export async function requestKataGoReview(baseUrl, game, {
  fetchImpl = fetch, pollIntervalMs = 2500, timeoutMs = 1800000, onRequestId,
} = {}) {
  if (typeof baseUrl !== "string" || !/^https:\/\//.test(baseUrl)) throw new TypeError("请先配置 HTTPS 版 KataGo Worker 地址。");
  validateGame(game);
  const root = baseUrl.replace(/\/$/, "");
  const submitted = await fetchImpl(root + "/api/katago/review", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(game),
  });
  const queued = await submitted.json();
  if (!submitted.ok || !queued.requestId) throw new Error(queued.error || "无法提交完整复盘任务。");
  onRequestId?.(queued.requestId);
  return recoverKataGoReview(root, queued.requestId, game.moves.length + 1, { fetchImpl, pollIntervalMs, timeoutMs });
}

export function createReviewSnapshotKey(snapshot) {
  if (!snapshot || !["B", "W"].includes(snapshot.nextPlayer) || !Array.isArray(snapshot.moves)) {
    throw new TypeError("复盘快照无效。");
  }
  return JSON.stringify({
    nextPlayer: snapshot.nextPlayer,
    moves: snapshot.moves.map(({ color, vertex }) => ({ color, vertex })),
  });
}

export function matchesReviewSnapshot(savedKey, snapshot) {
  return typeof savedKey === "string" && savedKey === createReviewSnapshotKey(snapshot);
}
