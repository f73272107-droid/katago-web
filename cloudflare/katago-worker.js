const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== env.ALLOWED_ORIGIN) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "600",
    "vary": "Origin",
  };
}

function validateGame(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "棋局必须是 JSON 对象。";
  if (!Array.isArray(value.moves) || value.moves.length > 1000) return "moves 必须是最多 1000 手的数组。";
  if (value.nextPlayer !== "B" && value.nextPlayer !== "W") return "nextPlayer 必须是 B 或 W。";
  let expected = "B";
  for (const move of value.moves) {
    if (!move || move.color !== expected || typeof move.vertex !== "string") return "棋谱颜色顺序或棋步格式错误。";
    const vertex = move.vertex.toUpperCase();
    if (vertex !== "PASS" && !/^[A-HJ-T](?:[1-9]|1[0-9])$/.test(vertex)) return "棋步坐标无效：" + vertex;
    move.vertex = vertex;
    expected = expected === "B" ? "W" : "B";
  }
  if (value.nextPlayer !== expected) return "nextPlayer 与棋谱手数不一致。";
  return null;
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    const origin = request.headers.get("Origin");
    if (origin && origin !== env.ALLOWED_ORIGIN) return json({ error: "Origin not allowed" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        ok: true,
        originAllowed: !origin || origin === env.ALLOWED_ORIGIN,
        hasJobsBinding: !!env.JOBS,
        hasAllowedOrigin: !!env.ALLOWED_ORIGIN,
        hasGitHubRepository: !!env.GITHUB_REPOSITORY,
        hasGitHubWorkflowFile: !!env.GITHUB_WORKFLOW_FILE,
        hasGitHubRef: !!env.GITHUB_REF,
        hasGitHubToken: !!env.GITHUB_TOKEN,
        hasCallbackSecret: !!env.CALLBACK_SECRET,
      }, 200, cors);
    }
    if (["/api/katago/request", "/api/katago/review"].includes(url.pathname) && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return json({ error: "请求必须是有效 JSON。" }, 400, cors); }
      const error = validateGame(body);
      if (error) return json({ error }, 400, cors);
      const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientIp));
      const ipHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const rateKey = "rate:" + ipHash;
      const now = Date.now();
      const lastRequest = Number(await env.JOBS.get(rateKey) || 0);
      if (now - lastRequest < 10000) return json({ error: "请求过于频繁，请稍后再试。" }, 429, cors);
      const dailyKey = rateKey + ":" + new Date().toISOString().slice(0, 10);
      const dailyCount = Number(await env.JOBS.get(dailyKey) || 0);
      if (dailyCount >= 200) return json({ error: "今日 KataGo 请求次数已达到限制（200 次）。" }, 429, cors);
      await env.JOBS.put(rateKey, String(now), { expirationTtl: 60 });
      await env.JOBS.put(dailyKey, String(dailyCount + 1), { expirationTtl: 86400 });
      const requestId = crypto.randomUUID();
      const mode = url.pathname === "/api/katago/review" ? "review" : "move";
      const state = { mode, moves: body.moves, nextPlayer: body.nextPlayer, createdAt: new Date().toISOString() };
      await env.JOBS.put("job:" + requestId, JSON.stringify({ status: "queued", requestId, mode, moveCount: body.moves.length, createdAt: state.createdAt }), { expirationTtl: 86400 });
      const dispatchUrl = `https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/workflows/${env.GITHUB_WORKFLOW_FILE}/dispatches`;
      const response = await fetch(dispatchUrl, {
        method: "POST",
        headers: {
          "authorization": "Bearer " + env.GITHUB_TOKEN,
          "accept": "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "content-type": "application/json",
          "user-agent": "katago-web-worker",
        },
        body: JSON.stringify({ ref: env.GITHUB_REF || "main", inputs: { request_id: requestId, state_json: JSON.stringify(state) } }),
      });
      if (!response.ok) {
        await env.JOBS.put("job:" + requestId, JSON.stringify({ status: "failed", requestId, error: "GitHub Actions 触发失败，HTTP " + response.status }), { expirationTtl: 86400 });
        return json({ error: "无法启动 KataGo 任务。", status: response.status }, 502, cors);
      }
      return json({ requestId, status: "queued" }, 202, cors);
    }
    const statusMatch = /^\/api\/katago\/result\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (statusMatch && request.method === "GET") {
      const record = await env.JOBS.get("job:" + statusMatch[1]);
      if (!record) return json({ error: "任务不存在或已过期。" }, 404, cors);
      return json(JSON.parse(record), 200, cors);
    }
    if (url.pathname === "/internal/katago/result" && request.method === "POST") {
      if (!env.CALLBACK_SECRET || request.headers.get("authorization") !== "Bearer " + env.CALLBACK_SECRET) {
        return json({ error: "Unauthorized" }, 401);
      }
      let result;
      try { result = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      if (typeof result.requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(result.requestId)) return json({ error: "Invalid requestId" }, 400);
      if (!["completed", "failed"].includes(result.status)) return json({ error: "Invalid status" }, 400);
      const existing = await env.JOBS.get("job:" + result.requestId);
      if (!existing) return json({ error: "Unknown job" }, 404);
      const existingJob = JSON.parse(existing);
      if (existingJob.mode === "review" && result.status === "completed") {
        const expectedLength = existingJob.moveCount + 1;
        if (result.reviewPerspective !== "BLACK" || !Array.isArray(result.review) || result.review.length !== expectedLength) {
          return json({ error: "Review callback must contain every turn in BLACK perspective." }, 422);
        }
        for (let index = 0; index < expectedLength; index += 1) {
          const item = result.review[index];
          if (!item || item.turnNumber !== index || !["B", "W"].includes(item.currentPlayer)
            || !Number.isFinite(item.blackWinrate) || item.blackWinrate < 0 || item.blackWinrate > 1
            || !Number.isFinite(item.blackScoreLead) || !Number.isInteger(item.visits) || item.visits < 1
            || (item.rawBlackWinrate != null && !Number.isFinite(item.rawBlackWinrate))
            || (item.rawBlackLead != null && !Number.isFinite(item.rawBlackLead))) {
            return json({ error: "Review callback contains invalid data at turn " + index + "." }, 422);
          }
        }
      }
      const safe = result.status === "completed"
        ? {
            status: "completed",
            requestId: result.requestId,
            ...(typeof result.move === "string" ? { move: result.move } : {}),
            ...(result.analysis && typeof result.analysis === "object" ? { analysis: result.analysis } : {}),
            ...(result.reviewPerspective === "BLACK" && Array.isArray(result.review) && result.review.length <= 1001 ? {
              reviewPerspective: "BLACK",
              review: result.review.map((item) => ({
                turnNumber: Number.isInteger(item.turnNumber) ? item.turnNumber : null,
                currentPlayer: ["B", "W"].includes(item.currentPlayer) ? item.currentPlayer : null,
                blackWinrate: Number.isFinite(item.blackWinrate) && item.blackWinrate >= 0 && item.blackWinrate <= 1 ? item.blackWinrate : null,
                blackScoreLead: Number.isFinite(item.blackScoreLead) ? item.blackScoreLead : null,
                visits: Number.isInteger(item.visits) && item.visits > 0 ? item.visits : null,
                rawBlackWinrate: Number.isFinite(item.rawBlackWinrate) ? item.rawBlackWinrate : null,
                rawBlackLead: Number.isFinite(item.rawBlackLead) ? item.rawBlackLead : null,
              })),
            } : {}),
            elapsedMs: result.elapsedMs,
            completedAt: new Date().toISOString(),
          }
        : { status: "failed", requestId: result.requestId, error: String(result.error || "KataGo task failed").slice(0, 1000), elapsedMs: result.elapsedMs, completedAt: new Date().toISOString() };
      await env.JOBS.put("job:" + result.requestId, JSON.stringify(safe), { expirationTtl: 86400 });
      return json({ ok: true });
    }
    return json({ error: "Not found" }, 404, cors);
  },
};

export { validateGame };
