import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { createAssistantService, handleAssistantRequest } from "../src/assistant-service.js";

const root = resolve(process.cwd());
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

async function readJson(request) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 8192) throw new Error("请求内容过大。");
  }
  try { return JSON.parse(raw); }
  catch { throw new Error("请求必须是有效的 JSON。"); }
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

export function createHttpServer(assistant = createAssistantService()) {
  return createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, "http://localhost").pathname;
      if (pathname === "/api/assistant") {
        if (request.method !== "POST") {
          sendJson(response, 405, { error: "请使用 POST 请求。" });
          return;
        }
        try {
          const result = await handleAssistantRequest(await readJson(request), assistant);
          sendJson(response, result.status, result.body);
        } catch (error) {
          sendJson(response, 400, { error: error.message || "请求格式错误。" });
        }
        return;
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405).end("Method not allowed");
        return;
      }
      const relative = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\\/+/, "");
      const file = resolve(root, relative);
      if (file !== root && !file.startsWith(root + sep)) {
        response.writeHead(403).end("Forbidden");
        return;
      }
      const body = await readFile(file);
      response.writeHead(200, {
        "Content-Type": types[extname(file)] ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 4173);
  createHttpServer().listen(port, "0.0.0.0", () => {
    process.stdout.write("KataGo Web listening on port " + port + "\\n");
  });
}
