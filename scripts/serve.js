import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { KataGoGtp } from "./katago-gtp.js";

const root = resolve(process.cwd());
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};
const katago = new KataGoGtp();

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error("Request body too large.");
  }
  return JSON.parse(body || "{}");
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/api/katago/health" && request.method === "GET") {
      sendJson(response, 200, { configured: katago.configured(), ready: Boolean(katago.child && katago.child.exitCode === null) });
      return;
    }
    if (url.pathname === "/api/katago/genmove" && request.method === "POST") {
      const input = await readJson(request);
      if (!Array.isArray(input.history) || input.history.length > 2000 ||
          !["B", "W"].includes(input.color) || !Number.isFinite(input.komi)) {
        sendJson(response, 400, { error: "Invalid position request." });
        return;
      }
      const move = await katago.genmove(input);
      sendJson(response, 200, { move });
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    const pathname = decodeURIComponent(url.pathname);
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\\/+/, "");
    const file = resolve(root, relative);
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    if (request.url?.startsWith("/api/katago/")) {
      sendJson(response, 503, { error: error.message || "KataGo unavailable." });
    } else {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
  }
}).listen(Number(process.env.PORT ?? 4173), process.env.HOST ?? "0.0.0.0", () => {
  process.stdout.write(`KataGo Web: http://localhost:${process.env.PORT ?? 4173}\\n`);
});

process.on("SIGINT", async () => { await katago.close(); server.close(); });
process.on("SIGTERM", async () => { await katago.close(); server.close(); });
