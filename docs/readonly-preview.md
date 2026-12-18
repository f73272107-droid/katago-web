# Isolated read-only Preview

This preview is separate from the production GitHub Pages deployment and the
production \`katago-worker\`.

## Isolation model

- The \`katago-preview-readonly\` Worker serves the board UI and static modules.
- The HTML Worker URL is rewritten at response time to the preview Worker
  origin. The checked-in production \`index.html\` is not modified.
- The only data endpoint is
  \`GET /api/katago/result/{requestId}\`, which reads an existing KV value.
- \`POST\`, \`PUT\`, \`PATCH\`, and \`DELETE\` are rejected with HTTP 405.
- Unknown \`/api/\` and \`/internal/\` paths return 404.
- The Worker has no GitHub token, workflow-dispatch logic, callback secret,
  KV binding, or KV write operation.

The Worker reads the existing production KV namespace through the Cloudflare
KV REST API using a separate runtime API token scoped to **Workers KV Storage:
Read** only. Unlike a normal KV binding, this token cannot write to the
namespace. The existing production Worker and namespace are not redeployed or
modified.

## One-time setup

Add these GitHub Actions repository secrets:

- \`CLOUDFLARE_API_TOKEN\`: deployment token for the Cloudflare account.
- \`CLOUDFLARE_ACCOUNT_ID\`: account ID used by Wrangler.

In Cloudflare, configure the \`katago-preview-readonly\` Worker:

- Variable \`PREVIEW_ACCOUNT_ID\`: the Cloudflare account ID.
- Variable \`PREVIEW_KV_NAMESPACE_ID\`: already set by \`wrangler.preview.jsonc\`.
- Secret \`PREVIEW_KV_READ_TOKEN\`: a separate API token with the
  **Workers KV Storage: Read** permission for the account.

Do not reuse the production Worker callback secret or the deployment token as
the runtime KV read token.

## Deployment

The workflow runs \`npm test\` and checks Preview Worker syntax on pushes to
\`preview/pr13-readonly\` and \`fix/review-refresh-recovery\`. Deployment is
opt-in: set the repository variable \`PREVIEW_DEPLOY_ENABLED=true\`, add the
two deployment secrets above, configure the Worker runtime variable and
read-only token, then push a change to either branch. The workflow deploys only
\`wrangler.preview.jsonc\`; it never invokes \`deploy-pages.yml\`.

The resulting URL is printed by Wrangler and normally has this shape:

\`https://katago-preview-readonly.<account-subdomain>.workers.dev\`

Open \`/health\` first. It should report \`mode: read-only-preview\`,
\`canSubmitAnalysis: false\`, and all three configuration checks as true.
