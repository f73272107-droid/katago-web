import {
  BOARD_SIZE, EMPTY, BLACK, WHITE, getGroup,
} from "./game.js";
import { requestKataGoMove } from "./katago-client.js";
import { requestKataGoReview } from "./katago-review-client.js";
import { loadGameState, saveGameState, loadGameArchives, loadGameArchiveList, loadGameArchive, saveGameArchive, inspectGameArchiveStorage, inspectCurrentGameStorage, inspectRelatedStorageKeys } from "./game-storage.js";
import { recoverMovesFromUndoHistory } from "./game-history-recovery.js";
import { buildImportedSgf } from "./sgf-import.js";
import {
  createMatch, attemptMatchMove, passMatchTurn, ruleOnMatchRepetition,
  submitDeadStoneProposal, resumeDisputedMatch, getMatchScore, issueMatchWarning,
} from "./session.js";

const boardElement = document.querySelector("#board");
const columnLabelsElement = document.querySelector("#column-labels");
const rowLabelsElement = document.querySelector("#row-labels");
const phaseElement = document.querySelector("#phase");
const turnElement = document.querySelector("#turn");
const moveElement = document.querySelector("#move-number");
const blackCapturesElement = document.querySelector("#black-captures");
const whiteCapturesElement = document.querySelector("#white-captures");
const actionsElement = document.querySelector("#actions");
const messageElement = document.querySelector("#message");
const archiveWarningElement = document.querySelector("#archive-warning");
const scoreElement = document.querySelector("#score-result");
const refereeLogElement = document.querySelector("#referee-log");
const refereeWarningForm = document.querySelector("#referee-warning-form");
const refereeWarningColor = document.querySelector("#referee-warning-color");
const refereeWarningReason = document.querySelector("#referee-warning-reason");
const refereeWarningSubmit = document.querySelector("#record-referee-warning");
const undoButton = document.querySelector("#undo");
const exportSgfButton = document.querySelector("#export-sgf");
const reviewButton = document.querySelector("#review-game");
const reviewPanel = document.querySelector("#review-panel");
const reviewStatusElement = document.querySelector("#review-status");
const reviewBoardElement = document.querySelector("#review-board");
const reviewDetailsElement = document.querySelector("#review-details");
const reviewListElement = document.querySelector("#review-list");
const importSgfInput = document.querySelector("#import-sgf");
const archiveSelect = document.querySelector("#game-archive-select");
const restoreArchiveButton = document.querySelector("#restore-game-archive");
const saveArchiveButton = document.querySelector("#save-game-archive");
const inspectArchivesButton = document.querySelector("#inspect-game-archives");
const archiveInspectionElement = document.querySelector("#archive-inspection");
const inspectCurrentGameButton = document.querySelector("#inspect-current-game");
const currentGameInspectionElement = document.querySelector("#current-game-inspection");
const inspectRelatedStorageButton = document.querySelector("#inspect-related-storage");
const relatedStorageInspectionElement = document.querySelector("#related-storage-inspection");

// Independent capture-phase diagnostic: confirms whether the browser click reaches the page,
// even if the restore button's own handler does not run.
const archiveRestoreDiagnosticElement = document.querySelector("#archive-restore-diagnostic");
document.addEventListener?.("click", (event) => {
  if (!event.target?.closest?.("#restore-game-archive")) return;
  if (archiveRestoreDiagnosticElement) {
    archiveRestoreDiagnosticElement.textContent = "恢复诊断：页面已收到「恢复存档」点击事件。";
  }
}, true);

let match = createMatch();
let selectedDead = new Set();
let lastMove = null;
const undoHistory = [];
const engineMoves = [];
const refereeActions = [];
const workerUrl = document.querySelector('meta[name="katago-worker-url"]')?.content ?? "";
let recoveredMovesCount = 0;
let engineBusy = false;
let reviewBusy = false;
let reviewResult = null;
let selectedReviewTurn = 0;
let reviewedMovesKey = null;

// Restore the complete match, including Sets used by repetition and scoring rules.
const restoredGame = loadGameState();
if (restoredGame) {
  match = restoredGame.match;
  selectedDead = new Set(restoredGame.selectedDead);
  lastMove = restoredGame.lastMove ?? null;
  undoHistory.push(...restoredGame.undoHistory);
  engineMoves.push(...restoredGame.engineMoves);
  refereeActions.push(...(restoredGame.refereeActions ?? []));
  if (engineMoves.length === 0 && undoHistory.length > 0) {
    const recoveredMoves = recoverMovesFromUndoHistory(undoHistory, match);
    if (recoveredMoves) {
      engineMoves.push(...recoveredMoves);
      recoveredMovesCount = recoveredMoves.length;
    }
  }
}

function currentGameSnapshot() { return { match, selectedDead: [...selectedDead], lastMove, undoHistory, engineMoves, refereeActions }; }

function refreshArchiveControls() {
  if (!archiveSelect) return;
  const selected = archiveSelect.value;
  const { archives, invalidCount } = loadGameArchiveList();
  archiveSelect.replaceChildren(new Option("选择已存档棋局", ""));
  for (const item of archives) {
    archiveSelect.add(new Option(`${item.moveCount} 手 · ${new Date(item.savedAt).toLocaleString()}`, item.id));
  }
  if (archives.some((item) => item.id === selected)) archiveSelect.value = selected;
  if (restoreArchiveButton) restoreArchiveButton.disabled = !archiveSelect.value;
  if (archiveWarningElement) {
    archiveWarningElement.hidden = invalidCount === 0;
    archiveWarningElement.textContent = invalidCount > 0
      ? `已隐藏 ${invalidCount} 个无效或损坏的存档；有效存档仍保留，原始数据未自动删除。`
      : "";
  }
}

function archiveCurrentGame() {
  const saved = saveGameArchive(currentGameSnapshot(), reviewResult);
  refreshArchiveControls();
  return saved;
}

function startNewGame() {
  if (!archiveCurrentGame()) {
    messageElement.textContent = "当前棋局自动存档失败，已取消新建；原棋局保持不变。请先检查浏览器存储空间或权限。";
    return false;
  }
  undoHistory.length = 0;
  engineMoves.length = 0;
  refereeActions.length = 0;
  match = createMatch();
  selectedDead = new Set();
  lastMove = null;
  return true;
}

function persistCurrentGame() {
  saveGameState({
    match,
    selectedDead: [...selectedDead],
    lastMove,
    undoHistory,
    engineMoves,
    refereeActions,
  });
}

function escapeSgfValue(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/\]/g, "\\]");
}

function exportSgf() {
  const nodes = [];
  const appendActionsAt = (afterMoveCount) => {
    for (const action of refereeActions) {
      if (action.afterMoveCount !== afterMoveCount) continue;
      const payload = `KATAGO_REFEREE_ACTION:${JSON.stringify(action.event)}`;
      nodes.push(`;C[${escapeSgfValue(payload)}]`);
    }
  };
  appendActionsAt(0);
  for (let index = 0; index < engineMoves.length; index += 1) {
    const { color, vertex, refereeEvent } = engineMoves[index];
    if (refereeEvent) {
      const payload = `KATAGO_REFEREE_EVENT:${JSON.stringify(refereeEvent)}`;
      nodes.push(`;C[${escapeSgfValue(payload)}]`);
    } else if (vertex === "PASS") {
      nodes.push(`;${color}[]`);
    } else {
      const x = "ABCDEFGHJKLMNOPQRST".indexOf(vertex[0]);
      const y = 19 - Number(vertex.slice(1));
      nodes.push(`;${color}[${String.fromCharCode(97 + x)}${String.fromCharCode(97 + y)}]`);
    }
    appendActionsAt(index + 1);
  }
  const sgf = `(;FF[4]GM[1]CA[UTF-8]AP[KataGo Web]SZ[19]RU[Chinese]KM[7.5]${nodes.join("")})`;
  const blob = new Blob([sgf], { type: "application/x-go-sgf;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `katago-game-${new Date().toISOString().slice(0,10)}.sgf`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  messageElement.textContent = `已导出 SGF 棋谱，共 ${engineMoves.length} 手、${refereeActions.length} 条人工裁判事件。`;
}

function toGtpVertex(index) {
  const { x, y } = indexToPoint(index);
  return String.fromCharCode(65 + x + (x >= 8 ? 1 : 0)) + (BOARD_SIZE - y);
}

function saveUndoState() {
  undoHistory.push({ match, selectedDead: new Set(selectedDead), lastMove, engineMoves: [...engineMoves], refereeActions: [...refereeActions] });
  undoButton.disabled = false;
}

function undoMove() {
  const previous = undoHistory.pop();
  if (!previous) return;
  match = previous.match;
  selectedDead = new Set(previous.selectedDead);
  lastMove = previous.lastMove;
  engineMoves.splice(0, engineMoves.length, ...previous.engineMoves);
  refereeActions.splice(0, refereeActions.length, ...(previous.refereeActions ?? []));
  messageElement.textContent = "已悔棋，恢复到上一步之前的局面。";
  render();
  undoButton.disabled = undoHistory.length === 0;
  if (exportSgfButton) exportSgfButton.disabled = engineMoves.length === 0 && refereeActions.length === 0;
}

const colorName = (color) => color === BLACK ? "黑棋" : "白棋";
const indexToPoint = (index) => ({ x: index % BOARD_SIZE, y: Math.floor(index / BOARD_SIZE) });
const koShapeLabels = {
  "triple-ko-candidate": "三劫候选",
  "quadruple-ko-candidate": "四劫候选",
  "eternal-life-candidate": "长生候选",
  "two-stone-ko-candidate": "双子劫候选",
  "unclassified-long-cycle": "未分类长循环",
};

function addAction(label, action, className = "secondary", wide = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.action = action;
  button.className = wide ? className + " wide" : className;
  actionsElement.append(button);
}

function renderCoordinates() {
  const columns = Array.from({ length: BOARD_SIZE }, (_, x) =>
    String.fromCharCode(65 + x + (x >= 8 ? 1 : 0)));
  columnLabelsElement.replaceChildren(...columns.map((label) => {
    const span = document.createElement("span");
    span.textContent = label;
    return span;
  }));
  rowLabelsElement.replaceChildren(...Array.from({ length: BOARD_SIZE }, (_, y) => {
    const span = document.createElement("span");
    span.textContent = String(BOARD_SIZE - y);
    return span;
  }));
}

function renderBoard() {
  boardElement.replaceChildren();
  for (let index = 0; index < match.board.length; index += 1) {
    const { x, y } = indexToPoint(index);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "point";
    button.dataset.index = String(index);
    if ([3, 9, 15].includes(x) && [3, 9, 15].includes(y)) button.classList.add("hoshi");
    if (button.style) {
      button.style.left = `${(x / (BOARD_SIZE - 1)) * 100}%`;
      button.style.top = `${(y / (BOARD_SIZE - 1)) * 100}%`;
    }
    button.setAttribute("role", "gridcell");
    button.setAttribute("aria-label", `${String.fromCharCode(65 + x + (x >= 8 ? 1 : 0))}${19-y}`);
    if (lastMove === index) button.classList.add("last");
    if (selectedDead.has(index)) button.classList.add("selected");
    const stone = match.board[index];
    if (stone !== EMPTY) {
      const span = document.createElement("span");
      span.className = "stone " + (stone === BLACK ? "black" : "white");
      button.append(span);
    }
    boardElement.append(button);
  }
}

function renderActions() {
  actionsElement.replaceChildren();
  if (match.phase === "playing") {
    addAction("停着", "pass", "secondary");
    addAction(engineBusy ? "KataGo 计算中…" : "KataGo AI 落子", "katago", "primary", true);
    actionsElement.querySelector('[data-action="katago"]').disabled = engineBusy;
  } else if (match.phase === "repetition-adjudication") {
    const labels = { draw: "裁决为和棋", "no-result": "裁决为无胜负", "extra-game": "裁决为加赛", replay: "裁决为重赛" };
    for (const ruling of match.repetitionOutcomes) {
      addAction(labels[ruling], ruling, ruling === "draw" ? "primary" : "secondary");
    }
  } else if (match.phase === "scoring") {
    addAction("黑方确认死子", "black-proposal", "primary");
    addAction("白方确认死子", "white-proposal", "secondary");
    addAction("黑方认为有死子：黑先续弈", "resume-black", "secondary", true);
    addAction("白方认为有死子：白先续弈", "resume-white", "secondary", true);
  } else if (match.phase === "finished" && !["no-result", "forfeit"].includes(match.result?.type)) {
    addAction("计算中国规则数子结果", "score", "primary", true);
  } else if (match.phase === "replay-required") {
    addAction("开始新一局", "new", "primary", true);
  }
}

function render() {
  if (reviewResult && reviewedMovesKey !== JSON.stringify(engineMoves)) {
    reviewResult = null;
    reviewedMovesKey = null;
    if (reviewPanel) reviewPanel.hidden = true;
  }
  persistCurrentGame();
  renderBoard();
  renderActions();
  moveElement.textContent = String(match.moveNumber);
  blackCapturesElement.textContent = String(match.captures[BLACK]);
  whiteCapturesElement.textContent = String(match.captures[WHITE]);
  turnElement.textContent = match.phase === "playing" ? colorName(match.toPlay) + "行棋" : "当前阶段： " + match.phase;
  phaseElement.textContent = ({
    playing: "对局进行中",
    scoring: "终局死子确认",
    finished: "对局已结束",
    "repetition-adjudication": "长循环待裁决",
    "replay-required": "需要加赛或重赛",
  })[match.phase] ?? match.phase;
  scoreElement.hidden = true;
  undoButton.disabled = undoHistory.length === 0;
  if (exportSgfButton) exportSgfButton.disabled = engineMoves.length === 0 && refereeActions.length === 0;
  if (reviewButton) {
    reviewButton.disabled = engineMoves.length === 0 || reviewBusy || engineBusy;
    reviewButton.textContent = reviewBusy ? "复盘计算中…" : "完整复盘";
  }
  const canRecordRefereeWarning = match.phase === "playing" || match.phase === "scoring";
  if (refereeWarningColor) refereeWarningColor.disabled = !canRecordRefereeWarning;
  if (refereeWarningReason) refereeWarningReason.disabled = !canRecordRefereeWarning;
  if (refereeWarningSubmit) refereeWarningSubmit.disabled = !canRecordRefereeWarning;
  refereeLogElement.textContent = [
    `警告：黑 ${match.refereeWarnings[BLACK] ?? 0} 次 · 白 ${match.refereeWarnings[WHITE] ?? 0} 次`,
    ...(match.refereeEvents ?? []).map((item) =>
      `#${item.eventNumber} 手数 ${item.atMoveNumber} · ${colorName(item.color)} · ${item.type === "warning" ? item.reason : item.type} · 警告累计 ${item.warningCountAfter}`),
  ].join("\n");
  if (match.phase === "repetition-adjudication") {
    const shape = match.repetition.classification;
    const label = koShapeLabels[shape?.kind] ?? "未分类长循环";
    const points = shape?.koPoints?.length
      ? `；识别到疑似劫点 ${shape.koPoints.map((index) => {
          const { x, y } = indexToPoint(index);
          return `${String.fromCharCode(65 + x + (x >= 8 ? 1 : 0))}${19-y}`;
        }).join("、")}`
      : "";
    messageElement.textContent = `检测到长循环（${match.repetition.cycleLength} 手）；棋形分析：${label}${points}。这只是候选识别，不是自动裁决；请按本场赛事补充规定核实后裁决。`;
  } else if (match.phase === "scoring") {
    messageElement.textContent = "请在棋盘上点击死棋棋块进行选择，再分别提交黑方和白方的死子提议。双方提议一致后结束对局。";
  } else if (match.phase === "finished") {
    if (match.result?.type === "forfeit") {
      messageElement.textContent = `${colorName(match.result.loser)}累计两次警告，按2002年规则译本第24.2条判负。`;
    } else messageElement.textContent = match.result?.type === "draw"
      ? "长循环裁决：和棋。"
      : match.result?.type === "no-result"
        ? "赛事裁决：本局无胜负。"
        : "双方已确认死子，等待最终数子。";
  } else if (match.phase === "replay-required") {
    messageElement.textContent = match.result?.type === "extra-game"
      ? "赛事裁决要求加赛。当前局面不进行计分。"
      : "长循环裁决要求重赛。当前局面不进行计分。";
  } else {
    messageElement.textContent = "中国规则裁决模式已启用。双方连续停着后进入死子确认。";
  }
}

function toggleDeadGroup(index) {
  const group = getGroup(match.board, index);
  if (group.stones.length === 0) return;
  const allSelected = group.stones.every((stone) => selectedDead.has(stone));
  for (const stone of group.stones) {
    if (allSelected) selectedDead.delete(stone);
    else selectedDead.add(stone);
  }
}

importSgfInput?.addEventListener("change", async () => {
  const file = importSgfInput.files?.[0];
  if (!file) return;
  try {
    const imported = buildImportedSgf(new Uint8Array(await file.arrayBuffer()));
    // Never replace the live game unless its archive was safely persisted.
    if ((engineMoves.length > 0 || refereeActions.length > 0) && !archiveCurrentGame()) {
      throw new Error("当前棋局自动存档失败，已取消导入；原棋局保持不变。请先检查浏览器存储空间或权限。");
    }
    match = imported.match;
    selectedDead = imported.selectedDead;
    lastMove = imported.lastMove;
    undoHistory.splice(0, undoHistory.length, ...imported.undoHistory);
    engineMoves.splice(0, engineMoves.length, ...imported.engineMoves);
    refereeActions.splice(0, refereeActions.length, ...(imported.refereeActions ?? []));
    reviewResult = null;
    reviewedMovesKey = null;
    // Archive the newly imported game as well as protecting the game it replaced.
    // This makes the imported SGF immediately available in the restore selector.
    const importedArchiveSaved = archiveCurrentGame();
    if (reviewPanel) reviewPanel.hidden = true;
    render();
    messageElement.textContent = importedArchiveSaved
      ? `已导入并存档 ${file.name}，共 ${engineMoves.length} 手；未启动 KataGo 分析。`
      : `已导入 ${file.name}，共 ${engineMoves.length} 手；但自动存档失败，请勿刷新页面。`;
  } catch (error) {
    messageElement.textContent = `SGF 导入失败：${error.message}`;
  } finally {
    importSgfInput.value = "";
  }
});


refereeWarningForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (match.phase !== "playing" && match.phase !== "scoring") {
    messageElement.textContent = "当前对局阶段不能记录人工警告。";
    return;
  }
  const reason = refereeWarningReason?.value.trim() ?? "";
  if (!reason) {
    messageElement.textContent = "请填写警告原因。";
    refereeWarningReason?.focus();
    return;
  }
  const color = refereeWarningColor?.value === "white" ? WHITE : BLACK;
  try {
    const nextMatch = issueMatchWarning(match, color, reason, { source: "manual-ui" });
    const recordedEvent = nextMatch.refereeEvents.at(-1);
    saveUndoState();
    refereeActions.push({
      afterMoveCount: engineMoves.length,
      event: { ...recordedEvent, details: { ...recordedEvent.details } },
    });
    match = nextMatch;
    refereeWarningReason.value = "";
    render();
    if (match.phase !== "finished") {
      messageElement.textContent = `已记录${colorName(color)}一次裁判警告。`;
    }
  } catch (error) {
    messageElement.textContent = error.message;
  }
});

boardElement.addEventListener("click", (event) => {
  const point = event.target.closest("button[data-index]");
  if (!point) return;
  const index = Number(point.dataset.index);
  if (match.phase === "playing") {
    const { x, y } = indexToPoint(index);
    try {
      const color = match.toPlay;
      const attempt = attemptMatchMove(match, x, y);
      if (attempt.accepted) {
        saveUndoState();
        engineMoves.push({ color: color === BLACK ? "B" : "W", vertex: toGtpVertex(index) });
      } else if (attempt.event?.turnForfeited) {
        saveUndoState();
        // Keep the rejected point and referee ruling; this is not an ordinary pass.
        engineMoves.push({
          color: color === BLACK ? "B" : "W",
          vertex: toGtpVertex(index),
          refereeEvent: { ...attempt.event },
        });
      }
      match = attempt.game;
      if (attempt.accepted) {
        lastMove = index;
        messageElement.textContent = "";
      } else {
        const event = attempt.event;
        messageElement.textContent = event.type === "immediate-ko-recapture"
          ? "裁判判罚：单劫未找劫材即回提，本手无效，失去本次着手权并警告一次。"
          : "裁判判罚：禁入点着手无效，失去本次着手权。";
      }
      render();
    } catch (error) {
      messageElement.textContent = error.message;
    }
  } else if (match.phase === "scoring") {
    toggleDeadGroup(index);
    persistCurrentGame();
    renderBoard();
  }
});

actionsElement.addEventListener("click", async (event) => {
  const action = event.target.closest("button[data-action]")?.dataset.action;
  if (!action) return;
  try {
    if (action === "katago") {
      if (engineBusy) return;
      if (!workerUrl) throw new Error("尚未配置 KataGo Worker 地址，请先完成部署配置。");
      engineBusy = true;
      renderActions();
      messageElement.textContent = "已提交 GitHub Actions，正在启动 KataGo 并分析当前局面…";
      try {
        const submittedMatch = match;
        const color = match.toPlay;
        const result = await requestKataGoMove(workerUrl, {
          nextPlayer: color === BLACK ? "B" : "W",
          moves: engineMoves,
        }, { timeoutMs: 1800000 });
        if (match !== submittedMatch || match.phase !== "playing" || match.toPlay !== color) throw new Error("棋局在 AI 思考期间发生变化，请重新请求。");
        saveUndoState();
        if (result.type === "pass") match = passMatchTurn(match);
        else {
          const attempt = attemptMatchMove(match, result.x, result.y);
          if (!attempt.accepted) throw new Error("KataGo 返回的着法未通过规则引擎校验，已拒绝落子。");
          match = attempt.game;
          lastMove = result.y * BOARD_SIZE + result.x;
        }
        engineMoves.push({ color: color === BLACK ? "B" : "W", vertex: result.vertex });
        const analysis = result.analysis ?? {};
        messageElement.textContent = `KataGo 已落子 ${result.vertex}；访问量 ${analysis.visits ?? "未知"}；胜率字段 ${analysis.winrate ?? "未提供"}；领先目数 ${analysis.scoreLead ?? "未提供"}。`;
      } finally { engineBusy = false; renderActions(); }
    }
    else if (action === "pass") {
      const color = match.toPlay;
      saveUndoState();
      match = passMatchTurn(match);
      engineMoves.push({ color: color === BLACK ? "B" : "W", vertex: "PASS" });
    }
    else if (["draw", "no-result", "extra-game", "replay"].includes(action)) match = ruleOnMatchRepetition(match, action);
    else if (action === "black-proposal") match = submitDeadStoneProposal(match, BLACK, [...selectedDead]);
    else if (action === "white-proposal") match = submitDeadStoneProposal(match, WHITE, [...selectedDead]);
    else if (action === "resume-black") match = resumeDisputedMatch(match, { toPlay: BLACK });
    else if (action === "resume-white") match = resumeDisputedMatch(match, { toPlay: WHITE });
    else if (action === "score") {
      const result = getMatchScore(match);
      scoreElement.hidden = false;
      scoreElement.textContent = `黑：${result.black} 目；白：${result.white} 目（贴目 ${result.komi}）；警告扣分：黑 ${result.warningPenalties[BLACK]}、白 ${result.warningPenalties[WHITE]}。 ${result.winner === BLACK ? "黑胜" : result.winner === WHITE ? "白胜" : "和棋"}。`;
    } else if (action === "new") {
      if (!startNewGame()) return;
    }
    if (match.phase !== "scoring") selectedDead.clear();
    render();
    if (action === "score") {
      const result = getMatchScore(match);
      scoreElement.hidden = false;
      scoreElement.textContent = `黑：${result.black} 目；白：${result.white} 目（贴目 ${result.komi}）。${result.winner === BLACK ? "黑胜" : "白胜"}。`;
    }
  } catch (error) {
    messageElement.textContent = error.message;
  }
});


function renderReviewPosition(turnNumber) {
  if (!reviewBoardElement) return;
  let position = createMatch();
  const columns = "ABCDEFGHJKLMNOPQRST";
  for (const move of engineMoves.slice(0, turnNumber)) {
    if (move.vertex === "PASS") {
      position = passMatchTurn(position);
      continue;
    }
    const x = columns.indexOf(move.vertex[0]);
    const y = 19 - Number(move.vertex.slice(1));
    if (x < 0 || !Number.isInteger(y) || y < 0 || y > 18) continue;
    try {
      position = attemptMatchMove(position, x, y).game;
    } catch {
      break;
    }
  }
  reviewBoardElement.replaceChildren();
  position.board.forEach((stone, index) => {
    const cell = document.createElement("div");
    cell.className = "review-point";
    cell.style.left = `${(index % 19) / 18 * 100}%`;
    cell.style.top = `${Math.floor(index / 19) / 18 * 100}%`;
    cell.setAttribute("aria-label", `${String.fromCharCode(65 + (index % 19) + ((index % 19) >= 8 ? 1 : 0))}${19 - Math.floor(index / 19)}`);
    if (stone !== EMPTY) {
      const piece = document.createElement("span");
      piece.className = "stone " + (stone === BLACK ? "black" : "white");
      cell.append(piece);
    }
    reviewBoardElement.append(cell);
  });
}

function renderReview() {
  if (!reviewResult || !reviewListElement || !reviewPanel) return;
  const review = reviewResult.review;
  selectedReviewTurn = Math.max(0, Math.min(selectedReviewTurn, review.length - 1));
  reviewPanel.hidden = false;
  reviewListElement.replaceChildren();
  review.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "review-turn" + (index === selectedReviewTurn ? " selected" : "");
    const black = item.blackWinrate * 100;
    const delta = index === 0 ? null : (item.blackWinrate - review[index - 1].blackWinrate) * 100;
    button.textContent = `第 ${item.turnNumber} 局面 · 黑 ${black.toFixed(1)}% · 白 ${(100 - black).toFixed(1)}%${delta === null ? "" : ` · 变化 ${delta >= 0 ? "+" : ""}${delta.toFixed(1)}%`}`;
    button.addEventListener("click", () => {
      selectedReviewTurn = index;
      renderReview();
    });
    reviewListElement.append(button);
  });
  const item = review[selectedReviewTurn];
  const delta = selectedReviewTurn === 0 ? null :
    (item.blackWinrate - review[selectedReviewTurn - 1].blackWinrate) * 100;
  const lead = item.blackScoreLead;
  reviewDetailsElement.textContent =
    `第 ${item.turnNumber} 个局面（已走 ${item.turnNumber} 手）｜下一手：${item.currentPlayer === "B" ? "黑棋" : "白棋"}｜黑胜率 ${(item.blackWinrate * 100).toFixed(1)}%｜白胜率 ${((1 - item.blackWinrate) * 100).toFixed(1)}%｜黑方目差 ${lead >= 0 ? "+" : ""}${lead.toFixed(1)}｜访问量 ${item.visits}${delta === null ? "" : `｜黑方胜率变化 ${delta >= 0 ? "+" : ""}${delta.toFixed(1)} 个百分点`}`;
  renderReviewPosition(item.turnNumber);
}


reviewButton?.addEventListener("click", async () => {
  if (reviewBusy || engineMoves.length === 0) return;
  reviewBusy = true;
  reviewResult = null;
  if (reviewPanel) reviewPanel.hidden = false;
  if (reviewStatusElement) reviewStatusElement.textContent = "已提交完整复盘请求，正在分析整盘棋谱。";
  if (reviewListElement) reviewListElement.replaceChildren();
  if (reviewDetailsElement) reviewDetailsElement.textContent = "";
  render();
  try {
    const snapshot = {
      nextPlayer: match.toPlay === BLACK ? "B" : "W",
      // KataGo's SGF/GTP move stream represents an ineffective referee attempt as a pass.
      moves: engineMoves.map(({ color, vertex, refereeEvent }) => ({
        color, vertex: refereeEvent ? "PASS" : vertex,
      })),
    };
    const submittedMovesKey = JSON.stringify(engineMoves);
    reviewResult = await requestKataGoReview(workerUrl, snapshot, { timeoutMs: 12600000 });
    if (JSON.stringify(engineMoves) !== submittedMovesKey) {
      reviewResult = null;
      throw new Error("复盘期间棋谱发生变化，本次结果未显示。");
    }
    reviewedMovesKey = JSON.stringify(engineMoves);
    selectedReviewTurn = 0;
    if (reviewStatusElement) reviewStatusElement.textContent =
      `复盘完成：共 ${reviewResult.review.length} 个局面，统一采用黑方视角。点击下方局面可查看对应棋盘。`;
    renderReview();
  } catch (error) {
    if (reviewStatusElement) reviewStatusElement.textContent = "复盘失败：" + error.message;
  } finally {
    reviewBusy = false;
    render();
  }
});

exportSgfButton?.addEventListener("click", exportSgf);
inspectArchivesButton?.addEventListener("click", () => {
  if (!archiveInspectionElement) return;
  const report = inspectGameArchiveStorage();
  archiveInspectionElement.hidden = false;
  if (!report.storageAvailable) {
    archiveInspectionElement.textContent = "无法读取浏览器本地存储；数据未作任何修改。";
    return;
  }
  if (!report.rawPresent) {
    archiveInspectionElement.textContent = "存档键不存在：当前浏览器存储空间中没有存档数组。数据未作任何修改。";
    return;
  }
  if (report.parseError) {
    archiveInspectionElement.textContent = "存档数据存在 JSON 解析错误；原始数据未修改或删除。";
    return;
  }
  if (report.rawEntryCount === null) {
    archiveInspectionElement.textContent = "存档数据不是预期的数组格式；原始数据未修改或删除。";
    return;
  }
  const lines = [
    `原始存档条数：${report.rawEntryCount}`,
    `有效存档：${report.rawEntryCount - report.invalidCount}`,
    `无效或损坏：${report.invalidCount}`,
    ...report.entries.map((entry) => `第 ${entry.index} 条：${entry.moveCount === null ? "无法读取手数" : entry.moveCount + " 手"}；${entry.valid ? "通过回放验证" : "未通过回放验证"}`),
    "诊断只读；没有修改或删除任何存档。"
  ];
  archiveInspectionElement.textContent = lines.join("\n");
});


inspectRelatedStorageButton?.addEventListener("click", () => {
  if (!relatedStorageInspectionElement) return;
  const report = inspectRelatedStorageKeys();
  relatedStorageInspectionElement.hidden = false;
  if (!report.storageAvailable) { relatedStorageInspectionElement.textContent = "无法读取浏览器本地存储；没有修改或删除任何数据。"; return; }
  if (report.entries.length === 0) { relatedStorageInspectionElement.textContent = "没有发现 katago-web: 前缀的本地存储键。没有读取其他应用的数据，也没有修改或删除任何数据。"; return; }
  const lines = ["发现本系统相关存储键：" + report.entries.length + " 个"];
  for (const entry of report.entries) {
    const size = entry.characterCount === null ? "大小未知" : entry.characterCount + " 个字符";
    const records = entry.recordCount === null ? "记录数未识别" : entry.recordCount + " 条记录";
    const moves = entry.moveCounts.length ? "；棋谱手数：" + entry.moveCounts.map((count) => count === null ? "未知" : count + "手").join("、") : "";
    lines.push(entry.key + "｜" + (entry.readable ? size : "无法读取") + "｜" + entry.jsonStatus + "｜" + records + moves);
  }
  lines.push("安全范围：只检查 katago-web: 前缀键名及必要的结构摘要，不显示存储内容。", "诊断只读；没有修改或删除任何数据。");
  relatedStorageInspectionElement.textContent = lines.join("\n");
});

inspectCurrentGameButton?.addEventListener("click", () => {
  if (!currentGameInspectionElement) return;
  const report = inspectCurrentGameStorage();
  currentGameInspectionElement.hidden = false;
  if (!report.storageAvailable) {
    currentGameInspectionElement.textContent = "无法读取浏览器本地存储；数据未作任何修改。";
    return;
  }
  if (!report.rawPresent) {
    currentGameInspectionElement.textContent = "当前棋局键不存在；当前存储空间中没有自动保存的当前棋局。数据未作任何修改。";
    return;
  }
  if (report.parseError) {
    currentGameInspectionElement.textContent = `当前棋局 JSON 或数据结构解析失败：${report.reason} 原始数据未修改或删除。`;
    return;
  }
  currentGameInspectionElement.textContent = [
    `当前棋局数据：存在`,
    `棋谱手数：${report.moveCount}`,
    `棋局内部手数：${report.moveNumber}`,
    `当前行棋方：${report.toPlay === 1 ? "黑棋" : "白棋"}`,
    `棋盘棋子数：${report.boardStoneCount}`,
    `完整规则回放：${report.valid ? "通过" : "未通过"}`,
    report.reason,
    "诊断只读；没有修改或删除任何数据。"
  ].join("\\n");
});

saveArchiveButton?.addEventListener("click", () => {
  const saved = archiveCurrentGame();
  if (saved) {
    messageElement.textContent = `已保存当前棋局，共 ${engineMoves.length} 手；可在「已存档棋局」中选择恢复。`;
  } else {
    messageElement.textContent = "当前棋局存档失败；原有存档未主动删除。请检查浏览器存储空间或权限。";
  }
});

document.querySelector("#undo").addEventListener("click", undoMove);

document.querySelector("#new-game").addEventListener("click", () => {
  if (startNewGame()) render();
});

restoreArchiveButton?.addEventListener("click", () => {
  messageElement.textContent = "已触发恢复操作，正在读取所选存档…";
  try {
    const archived = loadGameArchive(archiveSelect?.value);
    if (!archived) {
      messageElement.textContent = "找不到有效的棋局存档；原棋局未更改。";
      return;
    }
    match = archived.state.match;
    selectedDead = new Set(archived.state.selectedDead);
    lastMove = archived.state.lastMove ?? null;
    undoHistory.splice(0, undoHistory.length, ...archived.state.undoHistory);
    engineMoves.splice(0, engineMoves.length, ...archived.state.engineMoves);
    refereeActions.splice(0, refereeActions.length, ...(archived.state.refereeActions ?? []));
    reviewResult = archived.reviewResult ?? null;
    reviewedMovesKey = reviewResult ? JSON.stringify(engineMoves) : null;

    // Render the restored game before attempting to render optional review data.
    render();
    if (reviewResult && Array.isArray(reviewResult.review) && reviewResult.review.length > 0) {
      selectedReviewTurn = 0;
      try {
        renderReview();
      } catch {
        reviewPanel.hidden = true;
        reviewStatusElement.textContent = "棋局已恢复，但存档中的复盘数据无法显示。";
      }
    } else {
      if (reviewPanel) reviewPanel.hidden = true;
      if (reviewStatusElement) reviewStatusElement.textContent = "棋局已恢复；此存档没有可显示的完整复盘数据。";
    }
    refreshArchiveControls();
    messageElement.textContent = `已恢复 ${engineMoves.length} 手棋局。`;
  } catch (error) {
    messageElement.textContent = `恢复存档失败：${error.message}。当前页面状态可能未完全恢复。`;
  }
});
archiveSelect?.addEventListener("change", () => { if (restoreArchiveButton) restoreArchiveButton.disabled = !archiveSelect.value; });
refreshArchiveControls();
renderCoordinates();
render();
if (recoveredMovesCount > 0) {
  messageElement.textContent = `已从悔棋历史中恢复 ${recoveredMovesCount} 手棋谱；请导出 SGF 保存。`;
}
