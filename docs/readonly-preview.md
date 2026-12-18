# Isolated read-only Preview

This preview is separate from the production GitHub Pages deployment and the
production `katago-worker`.

## Isolation model

- The `katago-preview-readonly` Worker serves the board UI and static modules.
- The HTML Worker URL is rewritten at response time to the preview Worker
  origin. The checked-in production `index.html` is not modified.
- The only data endpoint is
  `GET /api/katago/result/{requestId}`, which reads an existing KV value.
- `POST`, `PUT`, `PATCH`, and `DELETE` are rejected with HTTP 405.
- Unknown `/api/` and `/internal/` paths return 404.
- The Worker has no GitHub token, workflow-dispatch logic, callback secret,
  KV binding, or KV write operation.

The Worker reads the existing production KV namespace through the Cloudflare
KV REST API using a separate runtime API token scoped to **Workers KV Storage:
Read** only. Unlike a normal KV binding, this token cannot write to the
namespace. The existing production Worker and namespace are not redeployed or
modified.

## Required configuration (for a future, explicitly approved deployment)

The deployment workflow would require these GitHub Actions repository secrets:

- `CLOUDFLARE_API_TOKEN`: deployment token for the Cloudflare account.
- `CLOUDFLARE_ACCOUNT_ID`: account ID used by Wrangler.
- `PREVIEW_KV_READ_TOKEN`: runtime token scoped to **Workers KV Storage: Read** only; Wrangler uploads it to the isolated preview Worker after deployment.

The `katago-preview-readonly` Worker runtime would require:

- Variable `PREVIEW_ACCOUNT_ID`: the Cloudflare account ID.
- Variable `PREVIEW_KV_NAMESPACE_ID`: configured by `wrangler.preview.jsonc`.
- Secret `PREVIEW_KV_READ_TOKEN`: a separate API token with the
  **Workers KV Storage: Read** permission for the account.

Do not reuse the production Worker callback secret or the deployment token as
the runtime KV read token. Never place token values in source control.

## Deployment status: disabled

The workflow currently runs `npm test` and checks Preview Worker syntax on
pushes to `preview/pr13-readonly` and `fix/review-refresh-recovery`.

**Deployment is hard-disabled in the workflow with `if: false`.**
Setting a repository variable or adding secrets does not enable deployment.
A separate code change to the workflow and explicit user approval are required
before any deployment can occur.

If deployment is later approved and enabled, it must deploy only
`wrangler.preview.jsonc`; it must never invoke `deploy-pages.yml` or modify
the production `katago-worker`.

After a future deployment, the resulting URL is normally shaped like:

`https://katago-preview-readonly.<account-subdomain>.workers.dev`

Open `/health` first. It should report `mode: read-only-preview`,
`canSubmitAnalysis: false`, and all three configuration checks as true.
