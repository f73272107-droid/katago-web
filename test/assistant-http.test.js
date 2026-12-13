import test from "node:test";
import assert from "node:assert/strict";
import { createHttpServer } from "../scripts/serve.js";

async function withServer(t, assistant) {
  const server = createHttpServer(assistant);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return "http://127.0.0.1:" + address.port;
}

test("HTTP assistant endpoint returns the service answer", async (t) => {
  const base = await withServer(t, {
    answer: async (question) => ({ answer: "收到：" + question, mode: "gemma", warning: "" })
  });
  const response = await fetch(base + "/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "解释中国规则" })
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    answer: "收到：解释中国规则",
    mode: "gemma",
    warning: ""
  });
});

test("HTTP assistant endpoint rejects empty input without calling the model", async (t) => {
  const base = await withServer(t, {
    answer: async () => assert.fail("model must not be called for empty input")
  });
  const response = await fetch(base + "/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "   " })
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /输入/);
});

test("HTTP assistant endpoint rejects non-POST methods", async (t) => {
  const base = await withServer(t, { answer: async () => assert.fail("must not call model") });
  const response = await fetch(base + "/api/assistant");
  assert.equal(response.status, 405);
});

test("HTTP assistant endpoint rejects malformed JSON", async (t) => {
  const base = await withServer(t, { answer: async () => assert.fail("must not call model") });
  const response = await fetch(base + "/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{bad json"
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /有效的 JSON/);
});


test("web page serves the assistant module wired to the Node.js API", async (t) => {
  const base = await withServer(t, {
    answer: async (question) => ({
      answer: "联调成功：" + question,
      mode: "gemma",
      warning: ""
    })
  });

  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /src="\.\/src\/assistant-ui\.js"/);
  assert.match(html, /id="assistant-form"/);
  assert.match(html, /id="assistant-messages"/);

  const moduleResponse = await fetch(base + "/src/assistant-ui.js");
  assert.equal(moduleResponse.status, 200);
  assert.match(moduleResponse.headers.get("content-type"), /javascript/);
  const moduleSource = await moduleResponse.text();
  assert.match(moduleSource, /fetch\("\/api\/assistant"/);
  assert.match(moduleSource, /buildMockReply\(question\)/);
  assert.doesNotMatch(moduleSource, /GEMMA_URL|GEMMA_MODEL|OLLAMA_URL/);

  const apiResponse = await fetch(base + "/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "网页与后端联调" })
  });
  assert.equal(apiResponse.status, 200);
  assert.deepEqual(await apiResponse.json(), {
    answer: "联调成功：网页与后端联调",
    mode: "gemma",
    warning: ""
  });
});
