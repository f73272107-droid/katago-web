import { BLACK, WHITE } from "./game.js";
import { createMatch, attemptMatchMove, passMatchTurn } from "./session.js";
import { parseSgfBytes, replaySgfMainLine } from "./sgf.js";

const COLUMNS = "ABCDEFGHJKLMNOPQRST";

function toVertex(x, y) {
  return COLUMNS[x] + (19 - y);
}

/**
 * Validate and replay an SGF into the live referee-aware match model.
 * Import is transactional: callers receive a complete state or an error,
 * never a partially applied game.
 */
export function buildImportedSgf(input) {
  const trees = parseSgfBytes(input);
  if (trees.length !== 1) throw new Error("请导入只包含一盘棋的 SGF 文件。");
  const tree = trees[0];
  const root = tree.sequence[0];
  const rootValue = (property) => {
    const values = root[property];
    if (!values) return undefined;
    if (values.length !== 1) {
      throw new Error(`SGF 根节点属性 ${property} 必须且只能有一个值。`);
    }
    return values[0];
  };
  const fileFormat = rootValue("FF");
  if (fileFormat !== undefined && fileFormat !== "4") {
    throw new Error("目前只支持 FF[4] 格式的 SGF 棋谱。");
  }
  const gameType = rootValue("GM");
  if (gameType !== undefined && gameType !== "1") {
    throw new Error("目前只支持围棋（GM[1]）SGF 棋谱。");
  }
  const boardSize = rootValue("SZ");
  if (boardSize !== undefined && boardSize !== "19") {
    throw new Error("目前只支持导入 19 路棋谱。");
  }
  const rules = rootValue("RU") ?? "Chinese";
  if (rules.trim().toLowerCase() !== "chinese") {
    throw new Error("目前只支持中国规则 SGF 棋谱。");
  }
  const komiValue = rootValue("KM");
  const komi = Number(komiValue ?? 7.5);
  if (!Number.isFinite(komi) || komi !== 7.5) {
    throw new Error("当前对局配置要求贴目 7.5，请选择匹配的棋谱。");
  }
  const playerToPlay = rootValue("PL");
  if (root.AB || root.AW || root.AE || (playerToPlay !== undefined && playerToPlay !== "B")) {
    throw new Error("暂不支持带初始摆子或指定白棋先行的 SGF。");
  }
  if (root.B || root.W) {
    throw new Error("SGF 根节点不能包含对局落子；请使用后续节点记录第一手棋。");
  }

  const replay = replaySgfMainLine(tree);
  let match = createMatch({ komi });
  const engineMoves = [];
  const undoHistory = [];
  let lastMove = null;
  for (const move of replay.moves) {
    const color = move.color === BLACK ? "B" : move.color === WHITE ? "W" : null;
    if (!color) throw new Error("SGF 中存在无效的行棋方。");
    undoHistory.push({
      match,
      selectedDead: new Set(),
      lastMove,
      engineMoves: [...engineMoves],
    });
    if (move.pass) {
      match = passMatchTurn(match);
    } else {
      const attempt = attemptMatchMove(match, move.x, move.y);
      if (!attempt.accepted) {
        throw new Error(`第 ${engineMoves.length + 1} 手未通过正式棋规裁判，已取消导入。`);
      }
      match = attempt.game;
      lastMove = move.y * 19 + move.x;
    }
    engineMoves.push({
      color,
      vertex: move.pass ? "PASS" : toVertex(move.x, move.y),
    });
  }

  if (match.moveNumber !== replay.moves.length) {
    throw new Error("SGF 手数与规则引擎复盘结果不一致，已取消导入。");
  }
  return { match, engineMoves, undoHistory, lastMove, selectedDead: new Set() };
}
