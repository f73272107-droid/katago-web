import {
  BOARD_SIZE, EMPTY, BLACK, WHITE, getGroup,
} from "./game.js";
import { requestKataGoMove } from "./katago-client.js";
import { getKataGoCandidates, formatKataGoWinrate, formatKataGoScoreLead } from "./katago-analysis.js";
import { loadGameState, saveGameState } from "./game-storage.js";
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
const analysisStatusElement = document.querySelector("#analysis-status");
const analysisWinrateElement = document.querySelector("#analysis-winrate");
const analysisScoreLeadElement = document.querySelector("#analysis-score-lead");
const analysisVisitsElement = document.querySelector("#analysis-visits");
const analysisCandidatesElement = document.querySelector("#analysis-candidates");

const refereeLogElement = document.querySelector("#referee-log");
const undoButton = document.querySelector("#undo");

let match = createMatch();
let selectedDead = new Set();
let lastMove = null;
const undoHistory = [];
const engineMoves = [];
const workerUrl = document.querySelector('meta[name="katago-worker-url"]')?.content ?? "";
let engineBusy = false;
let latestKataGoAnalysis = null;

// Restore the complete match, including Sets used by repetition and scoring rules.
const restoredGame = loadGameState();
if (restoredGame) {
  match = restoredGame.match;
  selectedDead = new Set(restoredGame.selectedDead);
  lastMove = restoredGame.lastMove ?? null;
  undoHistory.push(...restoredGame.undoHistory);
  engineMoves.push(...restoredGame.engineMoves);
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
  latestKataGoAnalysis = null;
  engineMoves.splice(0, engineMoves.length, ...previous.engineMoves);
  messageElement.textContent = "已悔棋，恢复到上一步之前的局面。";
  render();
  undoButton.disabled = undoHistory.length === 0;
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

function renderKataGoAnalysis() {
  // Keep the module compatible with lightweight DOM harnesses that omit the optional panel.
  if (!analysisStatusElement) return;
  if (!latestKataGoAnalysis) {
    analysisStatusElement.textContent = "尚无分析记录";
    analysisWinrateElement.textContent = "—";
    analysisScoreLeadElement.textContent = "—";
    analysisVisitsElement.textContent = "—";
    analysisCandidatesElement.replaceChildren();
    const empty = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "analysis-empty";
    cell.textContent = "等待 KataGo 完成分析。";
    empty.append(cell);
    analysisCandidatesElement.append(empty);
    return;
  }

  const { analysis, player, move, moveNumber } = latestKataGoAnalysis;
  analysisStatusElement.textContent = `第 ${moveNumber} 手落子前分析 · ${colorName(player)} · AI 落子 ${move}`;
  analysisWinrateElement.textContent = formatKataGoWinrate(analysis.winrate);
  analysisScoreLeadElement.textContent = formatKataGoScoreLead(analysis.scoreLead);
  analysisVisitsElement.textContent = Number.isFinite(analysis.visits)
    ? Number(analysis.visits).toLocaleString("zh-CN")
    : "—";

  const candidates = getKataGoCandidates(analysis);
  analysisCandidatesElement.replaceChildren();
  if (candidates.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "analysis-empty";
    cell.textContent = "本次回传结果没有候选着法数据。";
    row.append(cell);
    analysisCandidatesElement.append(row);
    return;
  }

  for (const [index, candidate] of candidates.entries()) {
    const row = document.createElement("tr");
    const values = [
      String(index + 1),
      String(candidate.move ?? "—"),
      Number.isFinite(candidate.visits) ? Number(candidate.visits).toLocaleString("zh-CN") : "—",
      formatKataGoWinrate(candidate.winrate),
      formatKataGoScoreLead(candidate.scoreLead),
    ];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    analysisCandidatesElement.append(row);
  }
}

function render() {
  persistCurrentGame();
  renderKataGoAnalysis();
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
        latestKataGoAnalysis = {
          analysis: result.analysis ?? {},
          player: color,
          move: result.vertex,
          moveNumber: match.moveNumber,
        };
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
      latestKataGoAnalysis = null;
    }
    if (match.phase !== "scoring") selectedDead.clear();
    render();
    if (action === "katago" && latestKataGoAnalysis) {
      messageElement.textContent = `KataGo 已落子 ${latestKataGoAnalysis.move}；分析结果已更新到下方专用面板。`;
    }
    if (action === "score") {
      const result = getMatchScore(match);
      scoreElement.hidden = false;
      scoreElement.textContent = `黑：${result.black} 目；白：${result.white} 目（贴目 ${result.komi}）。${result.winner === BLACK ? "黑胜" : "白胜"}。`;
    }
  } catch (error) {
    messageElement.textContent = error.message;
  }
});

document.querySelector("#undo").addEventListener("click", undoMove);

document.querySelector("#new-game").addEventListener("click", () => {
  undoHistory.length = 0;
  engineMoves.length = 0;
  match = createMatch();
  selectedDead = new Set();
  lastMove = null;
  latestKataGoAnalysis = null;
  render();
});

renderCoordinates();
render();
