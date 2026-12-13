const base = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const model = process.env.GEMMA_MODEL ?? "gemma3:1b";
const health = await fetch(base + "/api/tags");
if (!health.ok) throw new Error("Ollama unavailable: HTTP " + health.status);
const payload = await health.json();
const models = payload.models ?? [];
if (!models.some((item) => item.name === model || item.name.startsWith(model + ":"))) {
  process.stderr.write("Ollama is reachable, but " + model + " is not downloaded. Pull it with the command in docs/ai-assistants.md.\n");
  process.exit(2);
}
const reply = await fetch(base + "/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model, stream: false, messages: [{ role: "user", content: "Reply with exactly: GEMMA_OK" }] })
});
if (!reply.ok) throw new Error("Gemma inference failed: HTTP " + reply.status);
const result = await reply.json();
if (!result.message?.content) throw new Error("Gemma returned an empty response.");
process.stdout.write("Gemma smoke test passed: Ollama API and model inference are responding.\n");
