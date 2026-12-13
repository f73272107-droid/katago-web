import { buildMockReply } from "./assistant.js";

export function validateAssistantQuestion(value) {
  if (typeof value !== "string") return { ok: false, error: "问题必须是文本。" };
  const question = value.trim();
  if (!question) return { ok: false, error: "请先输入问题。" };
  if (question.length > 500) return { ok: false, error: "问题不能超过500个字符。" };
  return { ok: true, question };
}

export function createAssistantService({
  ollamaUrl = process.env.GEMMA_URL ?? "",
  model = process.env.GEMMA_MODEL ?? "gemma3:1b",
  timeoutMs = Number(process.env.GEMMA_TIMEOUT_MS ?? 30000),
  fetchImpl = fetch,
} = {}) {
  return {
    async answer(question) {
      if (!ollamaUrl) {
        return { answer: buildMockReply(question), mode: "mock", warning: "Gemma服务尚未配置，当前使用模拟回答。" };
      }
      try {
        const response = await fetchImpl(ollamaUrl.replace(/\/$/, "") + "/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            model,
            stream: false,
            messages: [{ role: "user", content: question }],
            options: { temperature: 0.2, num_predict: 384 }
          })
        });
        if (!response.ok) throw new Error("Gemma服务返回 HTTP " + response.status);
        const data = await response.json();
        const answer = data.message?.content?.trim();
        if (!answer) throw new Error("Gemma返回了空回答。");
        return { answer, mode: "gemma", warning: "" };
      } catch (error) {
        return {
          answer: buildMockReply(question),
          mode: "mock",
          warning: error?.name === "TimeoutError" || error?.name === "AbortError"
            ? "Gemma请求超时，已切换为模拟回答。"
            : "Gemma暂时不可用，已切换为模拟回答。"
        };
      }
    }
  };
}

export async function handleAssistantRequest(body, service) {
  const checked = validateAssistantQuestion(body?.question);
  if (!checked.ok) return { status: 400, body: { error: checked.error } };
  const result = await service.answer(checked.question);
  return { status: 200, body: result };
}
