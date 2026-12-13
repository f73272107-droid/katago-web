import test from "node:test";
import assert from "node:assert/strict";
import { createAssistantService, handleAssistantRequest } from "../src/assistant-service.js";

const okResponse = (content) => ({
  ok: true,
  json: async () => ({ message: { content } })
});

test("Gemma service returns a real model response", async () => {
  const service = createAssistantService({
    ollamaUrl: "http://ollama:11434",
    model: "gemma3:1b",
    fetchImpl: async (url, options) => {
      assert.equal(url, "http://ollama:11434/api/chat");
      assert.equal(options.method, "POST");
      const payload = JSON.parse(options.body);
      assert.equal(payload.model, "gemma3:1b");
      assert.equal(payload.stream, false);
      return okResponse("这是 Gemma 的测试回答。");
    }
  });
  const result = await service.answer("请解释中国规则。");
  assert.equal(result.mode, "gemma");
  assert.equal(result.answer, "这是 Gemma 的测试回答。");
});

test("empty question is rejected by the API handler", async () => {
  const result = await handleAssistantRequest({ question: "   " }, { answer: async () => assert.fail("must not call model") });
  assert.equal(result.status, 400);
  assert.match(result.body.error, /输入/);
});

test("unavailable Gemma falls back to mock mode", async () => {
  const service = createAssistantService({
    ollamaUrl: "http://ollama:11434",
    fetchImpl: async () => { throw new Error("connection refused"); }
  });
  const result = await service.answer("请分析胜率");
  assert.equal(result.mode, "mock");
  assert.match(result.warning, /不可用/);
  assert.match(result.answer, /不会伪造胜率/);
});

test("Gemma timeout falls back to mock mode", async () => {
  const service = createAssistantService({
    ollamaUrl: "http://ollama:11434",
    fetchImpl: async () => { const error = new Error("timeout"); error.name = "TimeoutError"; throw error; }
  });
  const result = await service.answer("解释围棋规则");
  assert.equal(result.mode, "mock");
  assert.match(result.warning, /超时/);
});
