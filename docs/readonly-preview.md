# Isolated read-only Preview

This preview is deliberately separate from the production Pages deployment and
from the production `katago-worker`.

## What it does

- Deploys the checked-out preview branch as the `katago-preview-readonly` Worker.
- Serves the board UI and its static modules from the same Worker origin.
- Rewrites the HTML Worker URL meta tag to the preview Worker origin at response
  time, so the browser uses the preview service rather than production.
- Reads existing job records through the existing `JOBS` KV namespace.
- Exposes only `GET /health` and
  `GET /api/katago/result/{requestId}` as API endpoints.
- Rejects every non-GET method with HTTP 405. It has no GitHub token, workflow
  dispatch code, callback secret, or KV write calls.

The shared KV namespace is intentional: it lets the preview read the already
completed Request ID without creating or copying a job. The preview Worker
source contains no KV mutation operations. Do not add write routes to it.

## One-time GitHub setup

Add these repository Actions secrets:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token scoped to deploy Workers and
  access the target account.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.

The deploy job is opt-in. It runs only when the workflow is manually dispatched
with `deploy=true`, or when the repository variable
`PREVIEW_DEPLOY_ENABLED` is set to the literal string `true`.

## Deploy

Run **Deploy isolated read-only Go Preview** on branch
`preview/pr13-readonly` and select `deploy=true`. The Worker is published at
the workers.dev URL printed by Wrangler, normally
`https://katago-preview-readonly.<account-subdomain>.workers.dev`.

The production Pages workflow and production Worker configuration are not used.
