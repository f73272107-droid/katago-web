const GTP_COLUMNS = "ABCDEFGHJKLMNOPQRST";

function parseVertex(vertex) {
  const value = String(vertex).toUpperCase();
  if (value === "PASS") return { type: "pass" };
  const match = /^([A-HJ-T])(1[0-9]|[1-9])$/.exec(value);
  if (!match) throw new Error("KataGo 返回了无效坐标：" + value);
  return { type: "move", x: GTP_COLUMNS.indexOf(match[1]), y: 19 - Number(match[2]) };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function requestKataGoMove(baseUrl, game, {
  fetchImpl = fetch,
  pollIntervalMs = 2500,
  timeoutMs = 180000,
  onProgress = () => {},
} = {}) {
  if (typeof baseUrl !== "string" || !/^https:\/\//.test(baseUrl)) {
    throw new TypeError("请先配置 HTTPS 版 KataGo Worker 地址。");
  }
  if (!game || !Array.isArray(game.moves) || !["B", "W"].includes(game.nextPlayer)) {
    throw new TypeError("棋局状态无效。");
  }
  const root = baseUrl.replace(/\/$/, "");
  const submitted = await fetchImpl(root + "/api/katago/request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(game),
  });
  const queued = await submitted.json();
  if (!submitted.ok || !queued.requestId) throw new Error(queued.error || "无法提交 KataGo 任务。");\n  onProgress({ stage: "queued", status: queued.status || "queued", requestId: queued.requestId });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(pollIntervalMs);
    const response = await fetchImpl(root + "/api/katago/result/" + encodeURIComponent(queued.requestId), {
      headers: { "accept": "application/json" },
      cache: "no-store",
    });
    const result = await response.json();
    onProgress({ stage: "polling", status: result.status || "unknown", requestId: queued.requestId, result });
    if (!response.ok) throw new Error(result.error || "查询 KataGo 任务失败。");
    if (result.status === "failed") throw new Error(result.error || "KataGo 计算失败。");
    if (result.status === "completed") {
      if (typeof result.move !== "string") throw new Error("任务已完成，但 Worker 返回内容中没有有效的 move 字段。");
      return { requestId: queued.requestId, ...parseVertex(result.move), vertex: result.move, analysis: result.analysis };
    }
  }
  throw new Error("KataGo 任务等待超时；可稍后检查 GitHub Actions 运行记录。");
}
