import { BLACK, WHITE } from "./game.js";
import { createMatch, attemptMatchMove, passMatchTurn, issueMatchWarning } from "./session.js";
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
  if (Number(root.SZ?.[0] ?? 19) !== 19) {
    throw new Error("目前只支持导入 19 路棋谱。");
  }
  if ((root.RU?.[0] ?? "Chinese").toLowerCase() !== "chinese") {
    throw new Error("目前只支持中国规则 SGF 棋谱。");
  }
  const komi = Number(root.KM?.[0] ?? 7.5);
  if (!Number.isFinite(komi) || komi !== 7.5) {
    throw new Error("当前对局配置要求贴目 7.5，请选择匹配的棋谱。");
  }
  if (root.AB || root.AW || root.AE || (root.PL && root.PL[0] !== "B")) {
    throw new Error("暂不支持带初始摆子或指定白棋先行的 SGF。");
  }

  const replay = replaySgfMainLine(tree, { repetitionMode: "chinese-adjudication" });
  let match = createMatch({ komi });
  const engineMoves = [];
  const undoHistory = [];
  const refereeActions = [];
  let lastMove = null;
  let moveIndex = 0;
  let replayMoveIndex = 0;
  const applyRefereeComment = (node) => {
    for (const comment of node.C ?? []) {
      const eventPrefix = "KATAGO_REFEREE_EVENT:";
      if (comment.startsWith(eventPrefix)) {
        let expected;
        try { expected = JSON.parse(comment.slice(eventPrefix.length)); }
        catch { throw new Error("SGF 中的规则裁判事件注释格式无效。"); }
        if (!["immediate-ko-recapture", "forbidden-intersection"].includes(expected?.type) ||
            expected.color !== match.toPlay || expected.atMoveNumber !== match.moveNumber + 1 ||
            !Number.isInteger(expected.point) || expected.point < 0 || expected.point >= 361 ||
            expected.turnForfeited !== true ||
            expected.warningIssued !== (expected.type === "immediate-ko-recapture")) {
          throw new Error("SGF 中的规则裁判事件与当前局面不匹配。");
        }
        const x = expected.point % 19;
        const y = Math.floor(expected.point / 19);
        const attempt = attemptMatchMove(match, x, y);
        if (attempt.accepted || !attempt.event || attempt.event.type !== expected.type ||
            attempt.event.color !== expected.color || attempt.event.point !== expected.point ||
            attempt.event.atMoveNumber !== expected.atMoveNumber ||
            attempt.event.warningIssued !== expected.warningIssued ||
            attempt.event.turnForfeited !== expected.turnForfeited) {
          throw new Error("SGF 中的规则裁判事件未通过正式棋规复核。");
        }
        undoHistory.push({ match, selectedDead: new Set(), lastMove, engineMoves: [...engineMoves], refereeActions: [...refereeActions] });
        match = attempt.game;
        engineMoves.push({ color: expected.color === BLACK ? "B" : "W", vertex: toVertex(x, y), refereeEvent: { ...attempt.event } });
        moveIndex += 1;
        continue;
      }
      const prefix = "KATAGO_REFEREE_ACTION:";
      if (!comment.startsWith(prefix)) continue;
      let event;
      try {
        event = JSON.parse(comment.slice(prefix.length));
      } catch {
        throw new Error("SGF 中的人工裁判事件注释格式无效。");
      }
      if (event?.type !== "warning" || ![BLACK, WHITE].includes(event.color) ||
          typeof event.reason !== "string" || !event.reason.trim() ||
          event.atMoveNumber !== match.moveNumber || event.warningIssued !== true ||
          event.turnForfeited !== false) {
        throw new Error("SGF 中的人工裁判事件与当前手数或事件类型不匹配。");
      }
      const nextMatch = issueMatchWarning(match, event.color, event.reason, event.details ?? {});
      const actual = nextMatch.refereeEvents.at(-1);
      if (JSON.stringify(actual) !== JSON.stringify(event)) {
        throw new Error("SGF 中的人工裁判事件编号或警告累计次数不匹配。");
      }
      match = nextMatch;
      refereeActions.push({
        afterMoveCount: moveIndex,
        event: { ...actual, details: { ...actual.details } },
      });
    }
  };
  for (const node of tree.sequence.slice(1)) {
    const hasBlack = Object.hasOwn(node, "B");
    const hasWhite = Object.hasOwn(node, "W");
    if (hasBlack === hasWhite) {
      if (hasBlack) throw new Error("SGF 节点不能同时包含黑棋和白棋。");
      applyRefereeComment(node);
      continue;
    }
    const move = replay.moves[replayMoveIndex];
    if (!move) throw new Error("SGF 节点与主变化棋步数量不一致。");
    if (match.phase === "finished") throw new Error("裁判判负后不能继续导入后续棋步。");
    const color = move.color === BLACK ? "B" : move.color === WHITE ? "W" : null;
    if (!color) throw new Error("SGF 中存在无效的行棋方。");
    undoHistory.push({
      match,
      selectedDead: new Set(),
      lastMove,
      engineMoves: [...engineMoves],
      refereeActions: [...refereeActions],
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
    moveIndex += 1;
    replayMoveIndex += 1;
    // A comment may share the move node as well as appear in its own node.
    applyRefereeComment(node);
  }
  if (replayMoveIndex !== replay.moves.length) {
    throw new Error("SGF 主变化中的棋步数量与规则引擎复盘结果不一致。");
  }

  if (match.moveNumber !== replay.game.moveNumber) {
    throw new Error("SGF 手数与规则引擎复盘结果不一致，已取消导入。");
  }
  return { match, engineMoves, refereeActions, undoHistory, lastMove, selectedDead: new Set() };
}
