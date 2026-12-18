const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function validateGame(game) {
  if (!game || !Array.isArray(game.moves) || !["B", "W"].includes(game.nextPlayer)) {
    throw new TypeError("棋局状态无效，无法请求完整复盘。");
  }
  if (game.moves.length > 1000) throw new RangeError("复盘棋谱不能超过 1000 手。");
}

function validateReview(result, expectedTurns) {
  if (result.reviewPerspective !== "BLACK") {
    throw new Error("复盘数据不是黑方统一视角，已拒绝显示。");
  }
  if (!Array.isArray(result.review) || result.review.length !== expectedTurns) {
    throw new Error(`复盘局面数量错误：预期 ${expectedTurns}，实际 ${result.review?.length ?? 0}。`);
  }
  result.review.forEach((item, index) => {
    if (!item || item.turnNumber !== index || !["B", "W"].includes(item.currentPlayer)
      || !Number.isFinite(item.blackWinrate) || item.blackWinrate < 0 || item.blackWinrate > 1
      || !Number.isFinite(item.blackScoreLead)
      || !Number.isInteger(item.visits) || item.visits < 1) {
      throw new Error(`第 ${index} 个局面的复盘数据无效。`);
    }
  });
  return result.review;
}

export function validateKataGoReviewResult(result, expectedTurns, requestId = result?.requestId) {
  return {
    requestId,
    reviewPerspective: result.reviewPerspective,
    review: validateReview(result, expectedTurns),
  };
}

export async function fetchKataGoReviewResult(baseUrl, requestId, expectedTurns, fetchImpl = fetch) {
  if (typeof baseUrl !== "string" || !/^https:\\/\\//.test(baseUrl)) {
    throw new TypeError("请先配置 HTTPS 版 KataGo Worker 地址。");
  }
  if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) {
    throw new TypeError("复盘任务编号无效。");
  }
  const root = baseUrl.replace(/\\/$/, "");
  const response = await fetchImpl(root + "/api/katago/result/" + encodeURIComponent(requestId), {
    headers: { "accept": "application/json" },
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "查询复盘任务失败。");
  if (result.status === "failed") throw new Error(result.error || "KataGo 完整复盘失败。");
  if (result.status !== "completed") return null;
  return {
    requestId,
    reviewPerspective: result.reviewPerspective,
    review: validateReview(result, expectedTurns),
  };
}

export async function requestKataGoReview(baseUrl, game, {
  fetchImpl = fetch,
  pollIntervalMs = 2500,
  timeoutMs = 1800000,
  onQueued,
} = {}) {
  if (typeof baseUrl !== "string" || !/^https:\/\//.test(baseUrl)) {
    throw new TypeError("请先配置 HTTPS 版 KataGo Worker 地址。");
  }
  validateGame(game);
  const root = baseUrl.replace(/\/$/, "");
  const submitted = await fetchImpl(root + "/api/katago/review", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(game),
  });
  const queued = await submitted.json();
  if (!submitted.ok || !queued.requestId) {
    throw new Error(queued.error || "无法提交完整复盘任务。");
  }

  if (typeof onQueued === "function") onQueued(queued.requestId);

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(pollIntervalMs);
    const result = await fetchKataGoReviewResult(baseUrl, queued.requestId, game.moves.length + 1, fetchImpl);
    if (result) return result;
  }
  throw new Error("完整复盘等待超时；可稍后检查 GitHub Actions 运行记录。");
}
