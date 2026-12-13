import { createKataGoAdapter } from "./engine-adapter.js";
import { createKataGoProcess } from "./katago-process.js";

/** Build the production GTP adapter around a managed KataGo child process. */
export function createKataGoEngine({
  executable = process.env.KATAGO_EXECUTABLE,
  args = process.env.KATAGO_ARGS_JSON ? JSON.parse(process.env.KATAGO_ARGS_JSON) : [],
  cwd = process.env.KATAGO_CWD,
  commandTimeoutMs = Number(process.env.KATAGO_COMMAND_TIMEOUT_MS || 30_000),
  komi = 7.5,
  rules = "chinese",
  spawnImpl,
} = {}) {
  if (!executable) throw new Error("请设置 KATAGO_EXECUTABLE 为 ARM64 主机上的 KataGo 绝对路径。");
  const processOptions = { executable, args, cwd, commandTimeoutMs };
  if (spawnImpl) processOptions.spawnImpl = spawnImpl;
  const processClient = createKataGoProcess(processOptions);
  const adapter = createKataGoAdapter({ client: processClient, boardSize: 19, komi, rules });
  let initialized = false;
  return Object.freeze({
    async initialize() {
      const config = await adapter.initialize();
      initialized = true;
      return config;
    },
    async playMove(color, x, y) { if (!initialized) throw new Error("请先初始化 KataGo 引擎。"); return adapter.playMove(color, x, y); },
    async pass(color) { if (!initialized) throw new Error("请先初始化 KataGo 引擎。"); return adapter.pass(color); },
    async genMove(color) { if (!initialized) throw new Error("请先初始化 KataGo 引擎。"); return adapter.genMove(color); },
    async undo() { if (!initialized) throw new Error("请先初始化 KataGo 引擎。"); return adapter.undo(); },
    async reset() { if (!initialized) throw new Error("请先初始化 KataGo 引擎。"); return adapter.reset(); },
    stop() { initialized = false; processClient.stop(); },
    get status() { return processClient.status; },
    get stderr() { return processClient.stderr; },
  });
}