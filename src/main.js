import {
  BOARD_SIZE, EMPTY, BLACK, WHITE, getGroup,
} from "./game.js";
import { requestKataGoMove } from "./katago-client.js";
import {
  requestKataGoReview, fetchKataGoReviewResult, validateKataGoReviewResult,
} from "./katago-review-client.js";
import { loadGameState, saveGameState } from "./game-storage.js";
import { recoverMovesFromUndoHistory } from "./game-history-recovery.js";
import { buildImportedSgf } from "./sgf-import.js";
import {
  createMatch, attemptMatchMove, passMatchTurn, ruleOnMatchRepetition,
  submitDeadStoneProposal, resumeDisputedMatch, getMatchScore,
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
const scoreElement = document.querySelector("#score-result");
const refereeLogElement = document.querySelector("#referee-log");
const undoButton = document.querySelector("#undo");
const exportSgfButton = document.querySelector("#export-sgf");
const reviewButton = document.querySelector("#review-game");
const reviewPanel = document.querySelector("#review-panel");
const reviewStatusElement = document.querySelector("#review-status");
const reviewBoardElement = document.querySelector("#review-board");
const reviewDetailsElement = document.querySelector("#review-details");
const reviewListElement = document.querySelector("#review-list");
const importSgfInput = document.querySelector("#import-sgf");

let match = createMatch();
let selectedDead = new Set();
let lastMove = null;
const undoHistory = [];
const engineMoves = [];
const workerUrl = document.querySelector('meta[name="katago-worker-url"]')?.content ?? "";
let recoveredMovesCount = 0;
let engineBusy = false;
let reviewBusy = false;
let reviewResult = null;
let selectedReviewTurn = 0;
let reviewedMovesKey = null;

const REVIEW_CACHE_KEY = "katago-web:review-cache:v1";
const LEGACY_22_MOVE_RECOVERY = {
  requestId: "d0897eee-6aa6-43fd-a0a7-adf81e903b46",
  snapshot: {
    nextPlayer: "B",
    moves: [
      ["B", "R16"], ["W", "D4"], ["B", "D17"], ["W", "R4"],
      ["B", "D14"], ["W", "P4"], ["B", "P16"], ["W", "O16"],
      ["B", "O15"], ["W", "P17"], ["B", "P15"], ["W", "Q17"],
      ["B", "N16"], ["W", "O17"], ["B", "R17"], ["W", "N17"],
      ["B", "C3"], ["W", "D3"], ["B", "C4"], ["W", "D5"],
      ["B", "B6"], ["W", "K3"],
    ].map(([color, vertex]) => ({ color, vertex })),
  },
};

function currentReviewSnapshot() {
  return {
    nextPlayer: match.toPlay === BLACK ? "B" : "W",
    moves: engineMoves.map(({ color, vertex }) => ({ color, vertex })),
  };
}

function reviewSnapshotKey(snapshot) {
  return JSON.stringify(snapshot);
}

function readReviewCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(REVIEW_CACHE_KEY) || "null");
    if (!saved || saved.version !== 1 || typeof saved.requestId !== "string" ||
        !saved.snapshot || !Array.isArray(saved.snapshot.moves)) return null;
    return saved;
  } catch {
    return null;
  }
}

function writeReviewCache(snapshot, requestId, result = null) {
  try {
    localStorage.setItem(REVIEW_CACHE_KEY, JSON.stringify({
      version: 1, snapshot, snapshotKey: reviewSnapshotKey(snapshot), requestId, result,
    }));
  } catch {
    if (reviewStatusElement) reviewStatusElement.textContent =
      "浏览器存储不可用；本次复盘结果可能无法在刷新后保留。";
  }
}

function clearReviewCache() {
  try { localStorage.removeItem(REVIEW_CACHE_KEY); } catch { /* storage may be disabled */ }
}

// Restore the complete match, including Sets used by repetition and scoring rules.
const restoredGame = loadGameState();
if (restoredGame) {
  match = restoredGame.match;
  selectedDead = new Set(restoredGame.selectedDead);
  lastMove = restoredGame.lastMove ?? null;
  undoHistory.push(...restoredGame.undoHistory);
  engineMoves.push(...restoredGame.engineMoves);
  if (engineMoves.length === 0 && undoHistory.length > 0) {
    const recoveredMoves = recoverMovesFromUndoHistory(undoHistory, match);
    if (recoveredMoves) {
      engineMoves.push(...recoveredMoves);
      recoveredMovesCount = recoveredMoves.length;
    }
  }
} else {
  // Preview-only recovery for the already completed 22-move validation game.
  // Replay only from a truly fresh board; never replace a restored or active game.
  const recoveryMoves = LEGACY_22_MOVE_RECOVERY.snapshot.moves;
  if (match.moveNumber === 0 && engineMoves.length === 0 &&
      match.board.every((stone) => stone === EMPTY)) {
    let candidate = match;
    const candidateUndo = [];
    const candidateEngineMoves = [];
    let candidateLastMove = null;
    let validRecovery = true;
    for (const move of recoveryMoves) {
      const x = "ABCDEFGHJKLMNOPQRST".indexOf(move.vertex[0]);
      const y = 19 - Number(move.vertex.slice(1));
      if (x < 0 || y < 0 || y >= BOARD_SIZE) { validRecovery = false; break; }
      candidateUndo.push({
        match: candidate,
        selectedDead: new Set(),
        lastMove: candidateLastMove,
        engineMoves: [...candidateEngineMoves],
      });
      const attempt = attemptMatchMove(candidate, x, y);
      if (!attempt.accepted) { validRecovery = false; break; }
      candidate = attempt.game;
      candidateEngineMoves.push({ color: move.color, vertex: move.vertex });
      candidateLastMove = y * BOARD_SIZE + x;
    }
    if (validRecovery && candidateEngineMoves.length === 22 &&
        candidate.toPlay === (LEGACY_22_MOVE_RECOVERY.snapshot.nextPlayer === "B" ? BLACK : WHITE)) {
      match = candidate;
      undoHistory.push(...candidateUndo);
      engineMoves.push(...candidateEngineMoves);
      lastMove = candidateLastMove;
      recoveredMovesCount = candidateEngineMoves.length;
    }
  }
}

const restoredSnapshot = currentReviewSnapshot();
if (!readReviewCache() &&
    reviewSnapshotKey(restoredSnapshot) === reviewSnapshotKey(LEGACY_22_MOVE_RECOVERY.snapshot)) {
  // One-time recovery of the already completed 22-move review, matched to the exact Actions input.
  writeReviewCache(LEGACY_22_MOVE_RECOVERY.snapshot, LEGACY_22_MOVE_RECOVERY.requestId);
}

function persistCurrentGame() {
  saveGameState({
    match,
    selectedDead: [...selectedDead],
    lastMove,
    undoHistory,
    engineMoves,
  });
}

function exportSgf() {
  const moves = engineMoves.map(({ color, vertex }) => {
    if (vertex === "PASS") return `;${color}[]`;
    const x = "ABCDEFGHJKLMNOPQRST".indexOf(vertex[0]);
    const y = 19 - Number(vertex.slice(1));
    return `;${color}[${String.fromCharCode(97 + x)}${String.fromCharCode(97 + y)}]`;
  }).join("");
  const sgf = `(;FF[4]GM[1]CA[UTF-8]AP[KataGo Web]SZ[19]RU[Chinese]KM[7.5]${moves})`;
  const blob = new Blob([sgf], { type: "application/x-go-sgf;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `katago-game-${new Date().toISOString().slice(0,10)}.sgf`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  messageElement.textContent = `已导出 SGF 棋谱，共 ${engineMoves.length} 手。`;
}

function toGtpVertex(index) {
  const { x, y } = indexToPoint(index);
  return String.fromCharCode(65 + x + (x >= 8 ? 1 : 0)) + (BOARD_SIZE - y);
}

function saveUndoState() {
  undoHistory.push({ match, selectedDead: new Set(selectedDead), lastMove, engineMoves: [...engineMoves] });
  undoButton.disabled = false;
}

function undoMove() {
  const previous = undoHistory.pop();
  if (!previous) return;
  match = previous.match;
  selectedDead = new Set(previous.selectedDead);
  lastMove = previous.lastMove;
  engineMoves.splice(0, engineMoves.length, ...previous.engineMoves);
  messageElement.textContent = "已悔棋，恢复到上一步之前的局面。";
  render();
  undoButton.disabled = undoHistory.length === 0;
  if (exportSgfButton) exportSgfButton.disabled = engineMoves.length === 0;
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
  const cachedReview = readReviewCache();
  if (cachedReview && cachedReview.snapshotKey !== reviewSnapshotKey(currentReviewSnapshot())) {
    clearReviewCache();
  }
  if (reviewResult && reviewedMovesKey !== JSON.stringify(engineMoves)) {
    reviewResult = null;
    reviewedMovesKey = null;
    clearReviewCache();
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
  if (exportSgfButton) exportSgfButton.disabled = engineMoves.length === 0;
  if (reviewButton) {
    reviewButton.disabled = engineMoves.length === 0 || reviewBusy || engineBusy;
    reviewButton.textContent = reviewBusy ? "复盘计算中…" : "完整复盘";
  }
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
    match = imported.match;
    selectedDead = imported.selectedDead;
    lastMove = imported.lastMove;
    undoHistory.splice(0, undoHistory.length, ...imported.undoHistory);
    engineMoves.splice(0, engineMoves.length, ...imported.engineMoves);
    reviewResult = null;
    reviewedMovesKey = null;
    if (reviewPanel) reviewPanel.hidden = true;
    render();
    messageElement.textContent = `已导入 ${file.name}，共 ${engineMoves.length} 手；未启动 KataGo 分析。`;
  } catch (error) {
    messageElement.textContent = `SGF 导入失败：${error.message}`;
  } finally {
    importSgfInput.value = "";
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
        engineMoves.push({ color: color === BLACK ? "B" : "W", vertex: "PASS" });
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
      undoHistory.length = 0;
      engineMoves.length = 0;
      match = createMatch();
      selectedDead = new Set();
      lastMove = null;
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
    const snapshot = currentReviewSnapshot();
    reviewResult = await requestKataGoReview(workerUrl, snapshot, {
      timeoutMs: 12600000,
      onQueued: (requestId) => writeReviewCache(snapshot, requestId),
    });
    if (JSON.stringify(engineMoves) !== JSON.stringify(snapshot.moves)) {
      reviewResult = null;
      throw new Error("复盘期间棋谱发生变化，本次结果未显示。");
    }
    reviewedMovesKey = JSON.stringify(engineMoves);
    writeReviewCache(snapshot, reviewResult.requestId, reviewResult);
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

document.querySelector("#undo").addEventListener("click", undoMove);

document.querySelector("#new-game").addEventListener("click", () => {
  undoHistory.length = 0;
  engineMoves.length = 0;
  match = createMatch();
  selectedDead = new Set();
  lastMove = null;
  render();
});

async function restoreSavedReview() {
  const saved = readReviewCache();
  const snapshot = currentReviewSnapshot();
  if (!saved || saved.snapshotKey !== reviewSnapshotKey(snapshot)) return;
  try {
    reviewStatusElement.textContent = "正在恢复已完成的复盘结果…";
    if (saved.result) {
      reviewResult = validateKataGoReviewResult(saved.result, snapshot.moves.length + 1, saved.requestId);
    } else {
      reviewResult = await fetchKataGoReviewResult(workerUrl, saved.requestId, snapshot.moves.length + 1);
      if (!reviewResult) {
        reviewStatusElement.textContent = "复盘任务仍在处理中；刷新恢复记录已保留。";
        return;
      }
      writeReviewCache(snapshot, saved.requestId, reviewResult);
    }
    if (reviewSnapshotKey(currentReviewSnapshot()) !== saved.snapshotKey) {
      reviewResult = null;
      return;
    }
    reviewedMovesKey = JSON.stringify(engineMoves);
    selectedReviewTurn = 0;
    reviewStatusElement.textContent =
      `已恢复复盘：共 ${reviewResult.review.length} 个局面，统一采用黑方视角。`;
    renderReview();
  } catch (error) {
    reviewStatusElement.textContent = "复盘恢复暂不可用：" + error.message +
      "；本地恢复记录仍保留，可稍后重试。";
  }
}

renderCoordinates();
render();
if (recoveredMovesCount > 0) {
  messageElement.textContent = `已从悔棋历史中恢复 ${recoveredMovesCount} 手棋谱；请导出 SGF 保存。`;
}
restoreSavedReview();
