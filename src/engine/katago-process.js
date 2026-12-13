import { spawn as nodeSpawn } from "node:child_process";
import { isAbsolute } from "node:path";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_CHARS = 1_000_000;

export function createKataGoProcess({
  executable, args = [], cwd, env,
  commandTimeoutMs = DEFAULT_TIMEOUT_MS,
  spawnImpl = nodeSpawn,
} = {}) {
  if (typeof executable !== "string" || !isAbsolute(executable)) throw new TypeError("KataGo executable 必须使用绝对路径。");
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string")) throw new TypeError("KataGo args 必须是字符串数组。");
  if (cwd !== undefined && (typeof cwd !== "string" || !isAbsolute(cwd))) throw new TypeError("KataGo cwd 必须是绝对路径。");
  if (!Number.isFinite(commandTimeoutMs) || commandTimeoutMs <= 0) throw new RangeError("命令超时时间必须是正数。");
  if (typeof spawnImpl !== "function") throw new TypeError("spawnImpl 必须是函数。");

  let child, state = "stopped", output = "", stderr = "", pending = null;
  let queue = Promise.resolve(), terminalError = null;
  const makeError = (message, cause) => { const e = new Error(message); if (cause !== undefined) e.cause = cause; if (stderr) e.stderr = stderr; return e; };

  function fail(error) {
    if (state === "failed" || state === "stopped") return;
    state = "failed"; terminalError = error;
    if (pending) { const p = pending; pending = null; clearTimeout(p.timer); p.reject(error); }
  }

  function onStdout(chunk) {
    if (state !== "running") return;
    output += chunk.toString("utf8");
    if (output.length > MAX_RESPONSE_CHARS) { const e = makeError("KataGo GTP 响应超过大小限制。"); fail(e); child.kill(); return; }
    while (pending) {
      const match = /\r?\n\r?\n/.exec(output);
      if (!match) break;
      const frame = output.slice(0, match.index); output = output.slice(match.index + match[0].length);
      const lines = frame.split(/\r?\n/); const header = (lines.shift() || "").trim();
      if (!header) continue;
      if (header[0] !== "=" && header[0] !== "?") { const e = makeError("KataGo 返回格式错误的 GTP 响应。"); fail(e); child.kill(); return; }
      const p = pending; pending = null; clearTimeout(p.timer);
      const body = [header.slice(1).replace(/^\d+\s*/, ""), ...lines].join("\n").trim();
      if (header[0] === "?") p.reject(makeError("KataGo 拒绝 GTP 命令：" + body)); else p.resolve(body);
    }
  }

  function start() {
    if (state === "running") return;
    if (state === "failed") throw terminalError;
    if (state !== "stopped") throw new Error("KataGo 进程正在启动。");
    output = ""; stderr = ""; terminalError = null; state = "starting";
    try { child = spawnImpl(executable, args, { cwd, env, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }); }
    catch (cause) { state = "failed"; terminalError = makeError("无法启动 KataGo 子进程。", cause); throw terminalError; }
    child.stdout.on("data", onStdout);
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk.toString("utf8")).slice(-16_384); });
    child.on("error", (cause) => fail(makeError("KataGo 子进程发生错误。", cause)));
    child.on("close", (code, signal) => { if (state === "running" || state === "starting") fail(makeError("KataGo 子进程异常退出（code=" + code + ", signal=" + signal + "）。")); else if (state !== "failed") state = "stopped"; });
    state = "running";
  }

  function command(text) {
    if (typeof text !== "string" || !text.trim() || /[\r\n\0]/.test(text)) return Promise.reject(new TypeError("GTP 命令必须是单行非空文本。"));
    const run = async () => {
      if (state === "stopped") start();
      if (state !== "running") throw terminalError || makeError("KataGo 子进程不可用。");
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { const e = makeError("KataGo GTP 命令超时：" + text); fail(e); child.kill(); }, commandTimeoutMs);
        pending = { resolve, reject, timer };
        child.stdin.write(text + "\n", "utf8", (cause) => {
          if (!cause) return;
          const e = makeError("写入 KataGo stdin 失败。", cause);
          if (pending) { const p = pending; pending = null; clearTimeout(p.timer); p.reject(e); }
          fail(e); child.kill();
        });
      });
    };
    const result = queue.then(run); queue = result.catch(() => {}); return result;
  }

  function stop() {
    if (!child || state === "stopped") { state = "stopped"; return; }
    if (state === "running" || state === "starting") fail(makeError("KataGo 子进程由调用方停止。"));
    child.kill();
  }

  return Object.freeze({ start, command, stop, get status() { return state; }, get stderr() { return stderr; } });
}
