const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });
}

// This Worker is intentionally stateless. It has no KV binding, GitHub token,
// workflow dispatch, callback endpoint, rate counter, or production secret.
function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = /^https:\/\/[a-f0-9]+-katago-web\.f73272107\.workers\.dev$/.test(origin)
    || origin === "http://127.0.0.1:4173";
  if (!allowed) return { allowed: false, headers: {} };
  return {
    allowed: true,
    headers: {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, accept",
      "access-control-max-age": "600",
      "vary": "Origin",
    },
  };
}

function validateGame(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "棋局必须是 JSON 对象。";
  if (!Array.isArray(body.moves) || body.moves.length > 1000) return "moves 必须是最多 1000 手的数组。";
  if (!["B", "W"].includes(body.nextPlayer)) return "nextPlayer 必须是 B 或 W。";
  let expected = "B";
  for (const move of body.moves) {
    if (!move || move.color !== expected || typeof move.vertex !== "string") return "棋谱颜色顺序或棋步格式错误。";
    const vertex = move.vertex.toUpperCase();
    if (vertex !== "PASS" && !/^[A-HJ-T](?:[1-9]|1[0-9])$/.test(vertex)) return "棋步坐标无效。";
    expected = expected === "B" ? "W" : "B";
  }
  if (body.nextPlayer !== expected) return "nextPlayer 与棋谱手数不一致。";
  return null;
}

function makeReview(moveCount) {
  return Array.from({ length: moveCount + 1 }, (_, turnNumber) => ({
    turnNumber,
    currentPlayer: turnNumber % 2 === 0 ? "B" : "W",
    blackWinrate: 0.5,
    blackScoreLead: 0,
    visits: 1,
    rawBlackWinrate: 0.5,
    rawBlackLead: 0,
  }));
}

export default {
  async fetch(request) {
    const { allowed, headers } = corsHeaders(request);
    const origin = request.headers.get("Origin");
    if (origin && !allowed) return json({ error: "Origin not allowed" }, 403);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: allowed ? 204 : 403, headers });
    }

    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        ok: true,
        mode: "mock-only",
        usesKV: false,
        dispatchesGitHubActions: false,
        acceptsCallbacks: false,
      }, 200, headers);
    }

    if (["/api/katago/request", "/api/katago/review"].includes(url.pathname) && request.method === "POST") {
      let body;
      try { body = await request.json(); }
      catch { return json({ error: "请求必须是有效 JSON。" }, 400, headers); }
      const error = validateGame(body);
      if (error) return json({ error }, 400, headers);
      const requestId = crypto.randomUUID();
      return json({ requestId, status: "queued" }, 202, headers);
    }

    const match = /^\/api\/katago\/result\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (match && request.method === "GET") {
      // Fixed synthetic output. No job lookup, network call, or persistent write.
      if (url.searchParams.get("mode") === "review") {
        return json({
          requestId: match[1],
          status: "completed",
          reviewPerspective: "BLACK",
          review: makeReview(0),
        }, 200, headers);
      }
      return json({
        requestId: match[1],
        status: "completed",
        move: "Q16",
        analysis: {
          visits: 1,
          winrate: 0.5,
          scoreLead: 0,
          source: "MOCK ONLY — not KataGo analysis",
        },
      }, 200, headers);
    }

    return json({ error: "Not found" }, 404, headers);
  },
};
