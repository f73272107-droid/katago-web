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

  // Keep the production site untouched; the preview HTML points back to this
  // same-origin Worker for result reads.
  const html = await response.text();
  const withPreviewWorker = html.replace(
    /(<meta\s+name=["']katago-worker-url["']\s+content=["'])[^"']*(["'][^>]*>)/i,
    (_match, prefix, suffix) => prefix + origin + suffix,
  );
  const rewritten = withPreviewWorker.replace(
    /<\/head>/i,
    '<meta name="katago-readonly-preview" content="true"></head>',
  );
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(rewritten, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function readExistingJob(requestId, env) {
  if (!env.PREVIEW_KV_READ_TOKEN || !env.PREVIEW_ACCOUNT_ID || !env.PREVIEW_KV_NAMESPACE_ID) {
    return { error: "Preview read-only KV credentials are not configured.", status: 503 };
  }

  const key = encodeURIComponent("job:" + requestId);
  const endpoint = "https://api.cloudflare.com/client/v4/accounts/"
    + encodeURIComponent(env.PREVIEW_ACCOUNT_ID)
    + "/storage/kv/namespaces/"
    + encodeURIComponent(env.PREVIEW_KV_NAMESPACE_ID)
    + "/values/" + key;

  // The runtime token must be scoped to Cloudflare KV Storage: Read only.
  const response = await fetch(endpoint, {
    method: "GET",
    headers: { authorization: "Bearer " + env.PREVIEW_KV_READ_TOKEN },
    cache: "no-store",
  });
  if (response.status === 404) return { error: "任务不存在或已过期。", status: 404 };
  if (!response.ok) return { error: "无法读取 Preview 复盘结果。", status: 502 };
  return { record: await response.text(), status: 200 };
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

    // No write methods or job-dispatch/callback routes exist in this Worker.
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
        hasReadOnlyKvToken: !!env.PREVIEW_KV_READ_TOKEN,
        hasAccountId: !!env.PREVIEW_ACCOUNT_ID,
        hasNamespaceId: !!env.PREVIEW_KV_NAMESPACE_ID,
      }, 200, cors);
    }

    const resultMatch = /^\/api\/katago\/result\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (resultMatch) {
      const result = await readExistingJob(resultMatch[1], env);
      if (result.status !== 200) return json({ error: result.error }, result.status, cors);
      try {
        return json(JSON.parse(result.record), 200, cors);
      } catch {
        return json({ error: "Stored task result is invalid JSON." }, 502, cors);
      }
    }

    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/internal/")) {
      return json({ error: "Not found" }, 404, cors);
    }

    return serveAsset(request, env, origin);
  },
};
