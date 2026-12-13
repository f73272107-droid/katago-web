const canned = [
  { keys: ["劫", "循环", "三劫", "长循环"], answer: "劫争与长循环由规则引擎和裁判流程处理。助手不能自行裁定规则结果；复杂循环仍需依据赛事规则核验。" },
  { keys: ["胜率", "复盘", "分析"], answer: "逐手胜率与专业棋力分析应由 KataGo 提供。当前是模拟模式，不会伪造胜率，也不会代替 KataGo 落子。" },
  { keys: ["规则", "计分", "贴目", "中国"], answer: "本项目当前设置为中国规则、贴目 7.5。合法性、提子、终局和计分仍以独立规则引擎为准。" },
  { keys: ["gemini", "gemma", "模型"], answer: "Gemini 通过服务端 API 密钥接入；Gemma 可通过独立 Ollama 服务运行。两者都不替代围棋棋力引擎。" }
];
export function buildMockReply(question, context = {}) {
  const q = String(question ?? "").trim();
  if (!q) return "请先输入一个围棋问题。";
  const match = canned.find((item) => item.keys.some((key) => q.toLowerCase().includes(key)));
  const prefix = context.moveNumber == null ? "" : "当前记录手数：" + context.moveNumber + "。 ";
  return prefix + (match?.answer ?? "这是网页助手的模拟回答。可以询问围棋规则、对局阶段或 KataGo 的职责。当前回答不读取或修改棋盘，也不代表真实模型输出。");
}
