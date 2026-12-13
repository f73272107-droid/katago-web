const BOARD_SIZE = 19;
const COLORS = new Set(["B", "W"]);

function assertColor(color) {
  if (!COLORS.has(color)) throw new TypeError("颜色必须是 B 或 W。");
}

function toGtpVertex(x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y) ||
      x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) {
    throw new RangeError("落子坐标超出 19×19 棋盘。");
  }
  const column = String.fromCharCode(65 + x + (x >= 8 ? 1 : 0));
  return column + (BOARD_SIZE - y);
}

function fromGtpVertex(vertex) {
  const value = String(vertex).trim().toUpperCase();
  if (value === "PASS") return { type: "pass" };
  if (value === "RESIGN") return { type: "resign" };
  const match = /^([A-HJ-T])(\\d{1,2})$/.exec(value);
  if (!match) throw new Error("KataGo 返回了无效的 GTP 坐标：" + value);
  const columnCode = match[1].charCodeAt(0);
  const x = columnCode - 65 - (columnCode > 73 ? 1 : 0);
  const row = Number(match[2]);
  if (row < 1 || row > BOARD_SIZE) {
    throw new Error("KataGo 返回的 GTP 行号超出棋盘：" + value);
  }
  return { type: "move", x, y: BOARD_SIZE - row };
}

function responseText(value, command) {
  if (typeof value !== "string") {
    throw new TypeError("GTP 命令 " + command + " 必须返回文本。");
  }
  return value.trim();
}

/**
 * Thin, testable adapter around a GTP-compatible KataGo client.
 * The client contract is { command(commandText): Promise<string> }.
 * Match state remains owned by src/session.js; this adapter never mutates it.
 */
export function createKataGoAdapter({
  client,
  boardSize = BOARD_SIZE,
  komi = 7.5,
  rules = "chinese",
} = {}) {
  if (!client || typeof client.command !== "function") {
    throw new TypeError("必须提供具有 command(text) 方法的 GTP client。");
  }
  if (boardSize !== BOARD_SIZE) {
    throw new RangeError("当前项目只支持 19 路棋盘。");
  }
  if (!Number.isFinite(komi)) throw new TypeError("贴目必须是有限数字。");
  if (rules !== "chinese") throw new TypeError("当前适配层只配置中国规则。");

  let initialized = false;

  async function send(command) {
    return responseText(await client.command(command), command);
  }

  async function initialize() {
    await send("boardsize 19");
    await send("kata-set-rules chinese");
    await send("komi " + komi);
    await send("clear_board");
    initialized = true;
    return { boardSize, komi, rules };
  }

  function requireInitialized() {
    if (!initialized) throw new Error("请先初始化 KataGo 适配层。");
  }

  return Object.freeze({
    initialize,

    async playMove(color, x, y) {
      requireInitialized();
      assertColor(color);
      const vertex = toGtpVertex(x, y);
      await send("play " + color + " " + vertex);
      return { color, x, y, vertex };
    },

    async pass(color) {
      requireInitialized();
      assertColor(color);
      await send("play " + color + " pass");
      return { color, type: "pass" };
    },

    async genMove(color) {
      requireInitialized();
      assertColor(color);
      const response = await send("genmove " + color);
      return { color, ...fromGtpVertex(response), vertex: response.toUpperCase() };
    },

    async undo() {
      requireInitialized();
      await send("undo");
    },

    async reset() {
      initialized = false;
      return initialize();
    },
  });
}
