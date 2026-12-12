import {
  BOARD_SIZE, EMPTY, BLACK, WHITE, getGroup,
} from "./game.js";
import {
  createMatch, attemptMatchMove, passMatchTurn, ruleOnMatchRepetition,
  submitDeadStoneProposal, resumeDisputedMatch, getMatchScore,
} from "./session.js";
import { requestKataGoMove } from "./katago-client.js";

const boardElement = document.querySelector("#board");
const phaseElement = document.querySelector("#phase");
const turnElement = document.querySelector("#turn");
const moveElement = document.querySelector("#move-number");
const blackCapturesElement = document.querySelector("#black-captures");
const whiteCapturesElement = document.querySelector("#white-captures");
const actionsElement = document.querySelector("#actions");
const messageElement = document.querySelector("#message");
const scoreElement = document.querySelector("#score-result");
const refereeLogElement = document.querySelector("#referee-log");\nconst playModeElement = document.querySelector("#play-mode");\nconst startAiGameButton = document.querySelector("#start-ai-game");\nconst aiStatusElement = document.querySelector("#ai-status");

let match = createMatch();
let selectedDead = new Set();
let lastMove = null;\nlet aiBusy = false;\nlet aiLoop = false;\nlet gameEpoch = 0;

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

function isAiTurn() {\n  return playModeElement?.value === "ai-vs-ai" ||\n    (playModeElement?.value === "human-black-ai-white" && match.toPlay === WHITE);\n}\n\nfunction renderBoard() {
  boardElement.replaceChildren();
  for (let index = 0; index < match.board.length; index += 1) {
    const { x, y } = indexToPoint(index);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "point";
    button.dataset.index = String(index);\n    button.disabled = aiBusy || isAiTurn();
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
    addAction("停着", "pass", "primary", true);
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

async function performAiMove() {\n  if (aiBusy || match.phase !== "playing" || !isAiTurn()) return false;\n  const epoch = gameEpoch;\n  aiBusy = true;\n  aiStatusElement.textContent = "KataGo 正在计算…";\n  renderBoard();\n  try {\n    const move = await requestKataGoMove(match);\n    if (epoch !== gameEpoch) return false;\n    if (move.resign) {\n      aiLoop = false;\n      aiStatusElement.textContent = "KataGo 请求认输；当前版本尚未启用认输裁判接口。";\n      return false;\n    }\n    if (move.pass) {\n      match = passMatchTurn(match);\n      lastMove = null;\n    } else {\n      const attempt = attemptMatchMove(match, move.x, move.y);\n      if (!attempt.accepted) throw new Error("KataGo 返回的棋步未通过正式规则入口，已拒绝落子。");\n      match = attempt.game;\n      lastMove = move.y * 19 + move.x;\n    }\n    render();\n    aiStatusElement.textContent = "KataGo 已完成落子。";\n    return match.phase === "playing";\n  } catch (error) {\n    aiLoop = false;\n    aiStatusElement.textContent = error.message;\n    return false;\n  } finally {\n    aiBusy = false;\n    renderBoard();\n  }\n}\n\nasync function runAiLoop() {\n  if (aiBusy) return;\n  aiLoop = true;\n  startAiGameButton.textContent = "停止 AI 自我对弈";\n  while (aiLoop && match.phase === "playing") {\n    const canContinue = await performAiMove();\n    if (!canContinue) break;\n  }\n  aiLoop = false;\n  startAiGameButton.textContent = "开始 AI 自我对弈";\n}\n\nasync function runAiResponseIfNeeded() {\n  if (playModeElement.value === "human-black-ai-white" && match.toPlay === WHITE && match.phase === "playing") {\n    await performAiMove();\n  }\n}\n\nfunction toggleDeadGroup(index) {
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
      const attempt = attemptMatchMove(match, x, y);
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
      void runAiResponseIfNeeded();
    } catch (error) {
      messageElement.textContent = error.message;
    }
  } else if (match.phase === "scoring") {
    toggleDeadGroup(index);
    renderBoard();
  }
});

actionsElement.addEventListener("click", (event) => {
  const action = event.target.closest("button[data-action]")?.dataset.action;
  if (!action) return;
  try {
    if (action === "pass") match = passMatchTurn(match);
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
      match = createMatch();
      selectedDead = new Set();
      lastMove = null;
    }
    if (match.phase !== "scoring") selectedDead.clear();
    render();
    void runAiResponseIfNeeded();
    if (action === "score") {
      const result = getMatchScore(match);
      scoreElement.hidden = false;
      scoreElement.textContent = `黑：${result.black} 目；白：${result.white} 目（贴目 ${result.komi}）。${result.winner === BLACK ? "黑胜" : "白胜"}。`;
    }
  } catch (error) {
    messageElement.textContent = error.message;
  }
});

document.querySelector("#new-game").addEventListener("click", () => {
  match = createMatch();
  selectedDead = new Set();
  lastMove = null;
  render();
});

render();
