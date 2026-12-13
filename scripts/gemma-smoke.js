const base = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const model = process.env.GEMMA_MODEL ?? "gemma3:1b";
const health = await fetch(base + "/api/tags", { signal: AbortSignal.timeout(10000) });
if (!health.ok) throw new Error("Ollama unavailable: HTTP " + health.status);
const payload = await health.json();
const models = payload.models ?? [];
if (!models.some((item) => item.name === model || item.name.startsWith(model + ":"))) {
  throw new Error("Ollama is reachable, but " + model + " is not downloaded.");
}
const reply = await fetch(base + "/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json" },
  signal: AbortSignal.timeout(240000),
  body: JSON.stringify({
    model,
    stream: false,
    messages: [{ role: "user", content: "Reply with the exact token GEMMA_OK and no other text." }],
    options: { temperature: 0, num_predict: 32 }
  })
});
if (!reply.ok) throw new Error("Gemma inference failed: HTTP " + reply.status);
const result = await reply.json();
const answer = result.message?.content?.trim() ?? "";
if (!answer.includes("GEMMA_OK")) {
  throw new Error("Gemma inference returned no expected marker. Actual response: " + (answer || "<empty>"));
}
process.stdout.write("Gemma smoke test passed: Ollama API, downloaded model, and real inference are working.\n");
process.stdout.write("Model: " + model + "\n");
process.stdout.write("Response: " + answer + "\n");
