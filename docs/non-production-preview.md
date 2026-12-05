# ShopeeLin isolated preview build

## Current behavior

`.github/workflows/preview.yml` creates a short-lived **build artifact only**. It does not deploy a website, use GitHub Pages, access the production Pages environment, provision Supabase, or run database migrations. The artifact is retained for three days and is downloadable by repository users; it is not yet a customer-accessible preview URL.

The workflow can be started manually only from a `feature/*` or `preview/*` branch. It uses a dedicated GitHub Environment named `v021-preview` and requires these **environment variables**:

- `PREVIEW_SUPABASE_URL`
- `PREVIEW_SUPABASE_PUBLISHABLE_KEY`
- `PREVIEW_BASE_PATH`

The configured Supabase URL must be HTTPS and point to a project other than production project ref `wrcaejfcifbvmzcuukrd`. The publishable key is embedded in browser code by design; privileged/service-role keys are rejected. No production variables or secrets are read by the workflow.

## Required owner setup before a shareable URL

1. Create a separate non-production Supabase project. Do not branch from or restore production data. Apply only reviewed schema/migrations and seed synthetic Admin/Viewer accounts, orders, installment plans, report data, and non-personal QR fixtures.
2. In GitHub repository settings, create the `v021-preview` Environment and set the three variables above to the isolated preview project's URL/key and the preview host's base path. Never copy values from the `github-pages` environment. Do not add any service-role key.
3. Configure the isolated Supabase Auth site's Site URL and allowed redirect URLs for the chosen preview host. Keep production Auth redirect configuration untouched.
4. Provision a **separate hosting site/project** before sharing a URL. GitHub Pages for this repository is the production site and must not be reused. Configure hosting to serve the matching `PREVIEW_BASE_PATH`; use `/` for a separate root host or a path such as `/shopee-lin/` when the host requires it.
5. Only after host provisioning, add a reviewed preview-host deployment step or use the chosen host's PR-preview integration with its own preview environment. Do not grant this workflow `pages:write` or use `actions/deploy-pages`.

## Isolation checks

The preview workflow validates the preview-only variables before building, rejects the production project ref and privileged keys, and checks the generated `dist` bundle for the configured preview URL/key and base path while rejecting the production project ref. Before making any preview URL available to a customer, also verify that Auth succeeds only against synthetic users, all app network calls target the preview project, and no production rows or personal payment/QR evidence are present.

The `build:preview` command runs the environment guard before compiling and scans the finished artifact afterward. Use synthetic values for local artifact-only builds; this verifies Vite path handling and the guard, but does not prove the preview project exists, that Auth/RLS works, or that a customer can access the artifact from a phone.

For an offline artifact check before GitHub Environment variables or a host exist, use synthetic values only (PowerShell):

```powershell
$env:PREVIEW_SUPABASE_URL = 'https://synthetic-preview-123.supabase.co'
$env:PREVIEW_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_synthetic-not-a-real-key'
$env:PREVIEW_BASE_PATH = '/'
$env:VITE_SUPABASE_URL = $env:PREVIEW_SUPABASE_URL
$env:VITE_SUPABASE_PUBLISHABLE_KEY = $env:PREVIEW_SUPABASE_PUBLISHABLE_KEY
$env:VITE_BASE_PATH = $env:PREVIEW_BASE_PATH
node scripts/qa/verify-preview-build-env.mjs
pnpm build:preview
node scripts/qa/verify-preview-artifact.mjs dist
```

This produces a non-authenticating local artifact. Never upload or host it as a customer preview.
