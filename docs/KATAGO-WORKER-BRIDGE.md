# GitHub Actions KataGo bridge

This is an asynchronous prototype. GitHub Pages remains static; a Cloudflare Worker is the only public API gateway; KataGo runs only in a short-lived GitHub-hosted CPU Actions runner.

## Cloudflare Worker

Create a Cloudflare KV namespace, then create a Worker from `cloudflare/katago-worker.js` and bind that namespace as `JOBS`. Configure these Worker secrets/variables:

- `GITHUB_TOKEN` (secret): fine-grained token for this repository with Actions: write and Contents: read. Do not put it in browser code.
- `GITHUB_REPOSITORY`: `f73272107-droid/katago-web`
- `GITHUB_WORKFLOW_FILE`: `katago-request.yml`
- `GITHUB_REF`: `main`
- `CALLBACK_SECRET` (secret): long random value shared with the Actions secret.
- `ALLOWED_ORIGIN`: exact published Pages origin, e.g. `https://f73272107-droid.github.io`.

Set the Actions repository secrets:

- `KATAGO_WORKER_CALLBACK_URL`: Worker URL plus `/internal/katago/result`.
- `KATAGO_WORKER_CALLBACK_SECRET`: same value as Worker `CALLBACK_SECRET`.

The Worker must be deployed over HTTPS. After deployment, set the `content` of the `meta[name="katago-worker-url"]` tag in `index.html` to the Worker base URL (for example, `https://your-worker.your-subdomain.workers.dev`) and publish the Pages site again. The browser calls only the Worker; the GitHub token is never sent to the browser. Restrict the token to this repository and rotate it if exposed.

In GitHub, add the two callback values under repository Settings → Secrets and variables → Actions → New repository secret. Do not paste tokens or secret values into chat, source files, or the browser. Account creation and credential setup should be handled by a parent or guardian with the account holder.

## API

POST `/api/katago/request` with a complete alternating move history:

```json
{
  "nextPlayer": "B",
  "moves": [
    {"color":"B","vertex":"D4"},
    {"color":"W","vertex":"Q16"}
  ]
}
```

Coordinates use GTP notation (columns omit I, rows 1–19). The first move must be Black. Pass is `PASS`. The Worker returns HTTP 202 with `requestId`.

Poll GET `/api/katago/result/{requestId}` until status is `completed` or `failed`. Completed responses contain the selected move and up to ten KataGo candidate evaluations. Jobs expire after 24 hours.

## Limitations and safety

- This prototype accepts a move history, not a trusted board snapshot. The production UI must serialize the complete legal history from the rules engine and apply a returned move through the same rules engine before displaying it.
- The Worker validates shape and alternation, but it does not replace the formal rules engine's legality checks. Do not accept arbitrary external move histories as authoritative.
- GitHub-hosted runners are ephemeral. Each request downloads the engine/model and may take tens of seconds or longer; there is no real-time SLA.
- The current analysis budget is 1,000 visits and is not a professional-strength benchmark. Analysis winrate fields are returned as KataGo reports them; UI must not relabel their perspective without verifying it.
- The Worker currently has a basic hashed-IP cooldown and daily cap. KV counters are best-effort and are not a substitute for per-user authentication, robust quotas, or abuse monitoring. Origin checking is not authentication and does not prevent non-browser clients from calling the Worker.
- A free Cloudflare account or GitHub token setup may require an adult account holder/guardian to handle account creation and credential setup.
