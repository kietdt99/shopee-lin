# Production Hotfix Process

Use this path for a verified production issue that needs a fix ahead of the normal release train. It removes unrelated backlog work; it does not remove the production safety gates.

## When to use it

- **P0:** production is unavailable, user data is exposed or at risk, or a money/data-integrity invariant is failing.
- **P1:** a core user journey is broken for a real user and there is no reasonable workaround.
- **P2 and lower:** use the normal feature/release process unless the Product Manager reclassifies the incident with evidence.

The Tech Lead records the affected release, user impact, severity, reproduction, and whether the issue involves authentication, authorization, personal data, financial records, migrations, or Storage. Do not call an issue a hotfix only because it is urgent to one unfinished feature.

## Fast path

1. **Contain first when safer.** If disabling or rolling back the affected feature reduces harm faster than a code change, do that through the supported release mechanism. Do not change production data speculatively.
2. **Branch from production.** Create `hotfix/<version>-<short-issue>` from the exact deployed production tag/commit, never from a `main` that may contain unreleased features. Example: `hotfix/v0.2.1-restore-s25u-qr` from `v0.2.0`.
3. **Make one minimal fix.** Add a regression assertion for the reported failure. Update the patch version, changelog, and release evidence on the hotfix branch before CI. Do not include unrelated cleanup or features.
4. **Bootstrap CI on old production commits.** A hotfix branched from an older deployed tag inherits that tag's workflow files. Before pushing, backport the current `.github/workflows/quality.yml` (including `workflow_dispatch` and `hotfix/**` push filters) onto the hotfix branch, preserving the workflow's other triggers and checks. Confirm the exact hotfix commit starts the required `build-and-e2e` workflow; the PR merge queue alone does not prove that the production-based commit was checked.
5. **Review risk and test evidence.** Run focused tests for the defect and the full `build-and-e2e` CI on the hotfix commit. For database/auth/payment/Storage changes, require an independent security/data-safety review and direct invariant/authorization evidence. Verify migration ordering and ledger state; never run `db push` against an uncertain ledger. Prefer additive, forward-compatible database changes.
6. **Keep production authorization explicit.** A request to investigate or implement a hotfix is not by itself authorization to mutate production or deploy. Deploy when the user has explicitly authorized that release or a documented standing authorization covers it. If that authorization is absent, finish the reviewable candidate and wait only at the production-action boundary.
7. **Cut a new immutable release.** After required checks pass, create `release/vX.Y.Z` at the exact reviewed hotfix commit and push it once. The Pages workflow deploys only that release branch. Never push a second fix directly to that release branch; a follow-up uses the next patch version.
8. **Smoke and close.** Verify the deployed URL returns HTTP 200, sign in using the affected role, exercise the fixed flow and adjacent high-risk behavior, and confirm no unintended data changes. Tag the deployed commit only after smoke passes. Record CI, deploy run, smoke evidence, and any follow-up in the changelog/implementation notes.
9. **Forward-port.** Merge or cherry-pick the hotfix into `main` through the protected PR/check workflow, resolving conflicts with unreleased work. Do not allow another release from `main` to overtake the forward-port.

## Emergency CI exception

Skipping the full suite is exceptional, not the default. It requires a P0 incident where waiting for the full suite materially increases user or data harm, explicit user authorization for the production deploy, a green production build, passing focused regression and risk-specific tests, and a written Tech Lead + QA rationale naming the unrun checks, blast radius, rollback action, and post-deploy owner. Never waive required authorization/RLS, financial invariants, destructive migration review, or the immediate production smoke. Start the full suite as soon as the incident is contained and record its result before closing the incident.

## Database and rollback safeguards

- Verify the target project, current schema, existing QR/object/record references, and exact affected row count before a data repair. Use a transaction and guarded predicates; abort if assumptions do not match. Preserve old files and values unless deletion is explicitly part of the approved repair.
- Use the normal migration pipeline only when production migration history is reconciled. If it is not, use the approved authenticated SQL workflow with the exact reviewed script, then verify the result and separately reconcile the migration ledger. Do not expose tokens or place credentials/payment evidence in repository files or logs.
- For a frontend rollback, redeploy the prior immutable release through the release workflow. Treat database rollback separately; do not restore a whole-project snapshot to undo a small additive hotfix. Prefer a forward fix if production data has changed.

## Definition of done

- The exact production commit is linked to a reviewed hotfix, green required evidence or a documented emergency exception, a successful Pages deployment, and a passing production smoke.
- The prior release branch remains unchanged; the patch release is tagged after smoke; the correction is forward-ported to `main`; unresolved risks and any follow-up are recorded.
