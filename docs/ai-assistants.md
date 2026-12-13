# Optional Gemini and Gemma helpers

These integrations are separate from the Go rules engine and KataGo. They must
never validate moves, adjudicate repetition, score games, generate professional
moves, or claim win-rate analysis.

## A. Gemini CI review

The existing test workflow remains required. The optional
`gemini-review.yml` is manually triggered and runs `npm test` before asking
Gemini to summarize the captured output. Without credentials, Gemini is skipped.

To enable later, add Actions secret `GEMINI_API_KEY` and Actions variable
`GEMINI_MODEL` using a model identifier currently available to your Google
AI Studio project. Never put the key in source files, browser code, commits,
issue text, or logs. The script sends only the last 18,000 characters of test
output. The summary is advisory, not a CI pass/fail oracle.

## B. Browser assistant mock

The browser helper is a local mock with canned answers. It does not call a
remote model, inspect the board, or mutate a match. Keep future model calls
behind a server-side API; never expose credentials in browser JavaScript.

## C. Gemma local runtime

This repository includes an optional Ollama container, bound to localhost.
Start it with:

```sh
docker compose -f docker-compose.gemma.yml up -d
docker compose -f docker-compose.gemma.yml exec ollama ollama pull gemma3:1b
node scripts/gemma-smoke.js
```

The 1B model is a small-footprint initial smoke-test choice. Actual memory use
and speed depend on the host. This is a local runtime template, not a free
always-on GitHub-hosted service. Do not expose port 11434 publicly without an
authenticated gateway.

## C. GitHub Actions environment acceptance

The dedicated `Gemma Environment Acceptance` workflow starts an Ollama service
container on a GitHub-hosted Ubuntu runner, waits for its API, downloads
`gemma3:1b`, then runs `scripts/gemma-smoke.js` to verify that a real chat
inference returns the expected marker. It can be run manually from the Actions
tab and also runs when its workflow/configuration files change on `main`.
The job has a 30-minute limit and uses the temporary CI runner; it does not
create a persistent public model server.

A green result proves only that this small Gemma model ran on that CI runner.
It does not prove production capacity, GPU acceleration, or suitability for
Go move analysis.

## Boundary with KataGo

Gemini/Gemma are language assistants only. KataGo remains the planned engine
for move generation, win-rate estimates and per-move review. The rules modules
are not modified by these integrations.


## Server-side browser assistant

The browser posts questions to `POST /api/assistant`. The Node.js server validates
input and calls Ollama at the private `GEMMA_URL` address. The model endpoint is
never placed in browser JavaScript. If Gemma is not configured, unavailable, or
times out, the server returns the existing mock response and marks the mode as
`mock`. API tests cover successful model output, empty input, unavailable service,
and timeout fallback.

For a persistent host deployment, see
[gemma-server-deployment.md](gemma-server-deployment.md) and
`docker-compose.production.yml`. This is a deployment template only; a server
must still be provisioned and started by the project owner.
