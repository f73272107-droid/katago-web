const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extra },
  });
}

function corsHeaders(request, origin) {
  const requestOrigin = request.headers.get("Origin");
  if (!requestOrigin || requestOrigin !== origin) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "600",
    "vary": "Origin",
  };
}

async function serveAsset(request, env, origin) {
  if (!env.ASSETS) return json({ error: "Preview assets are not configured." }, 503);
  const response = await env.ASSETS.fetch(request);
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;

  // The preview site and its read-only API share one Worker origin. Rewrite the
  // normal production Worker URL in HTML without changing the checked-in site.
  const html = await response.text();
  const rewritten = html.replace(
    /(<meta\s+name=["']katago-worker-url["']\s+content=["'])[^"']*(["'][^>]*>)/i,
    (_match, prefix, suffix) => prefix + origin + suffix,
  );
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(rewritten, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = url.origin;
    const requestOrigin = request.headers.get("Origin");
    const cors = corsHeaders(request, origin);

    if (requestOrigin && requestOrigin !== origin) {
      return json({ error: "Origin not allowed" }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    // This Worker is intentionally read-only. No POST, PUT, PATCH, or DELETE
    // route exists, and it has no GitHub token or callback secret.
    if (request.method !== "GET") {
      return json({ error: "Read-only preview: method not allowed." }, 405, {
        ...cors,
        allow: "GET, OPTIONS",
      });
    }

    if (url.pathname === "/health") {
      return json({
        ok: true,
        mode: "read-only-preview",
        canSubmitAnalysis: false,
        hasJobsBinding: !!env.JOBS,
      }, 200, cors);
    }

    const resultMatch = /^\/api\/katago\/result\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (resultMatch) {
      if (!env.JOBS) return json({ error: "Preview result storage is not configured." }, 503, cors);
      const record = await env.JOBS.get("job:" + resultMatch[1]);
      if (!record) return json({ error: "任务不存在或已过期。" }, 404, cors);
      try {
        return json(JSON.parse(record), 200, cors);
      } catch {
        return json({ error: "Stored task result is invalid JSON." }, 502, cors);
      }
    }

    // Do not let unknown API paths fall through to static-asset routing.
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/internal/")) {
      return json({ error: "Not found" }, 404, cors);
    }

    return serveAsset(request, env, origin);
  },
};
