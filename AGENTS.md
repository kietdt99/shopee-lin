# Shopee Lin

Before changing application code, read `docs/product-spec.md`, `docs/decisions.md`, `docs/implementation-notes.md`, and `PLANS.md`.

## Working agreement

- Use `main` as the integration branch. Build one application feature on one `feature/...` branch. Test-only infrastructure and QA changes use a `test/...` branch.
- Resolve every pull request within 24 hours of opening by merging it once required checks/review pass, or closing it with the reason and any replacement PR linked. The owner monitors checks and review blockers; do not leave stale PRs open silently.
- Production deploys only from immutable `release/vX.Y.Z` branches. Do not add features directly to a release branch.
- Urgent production fixes follow [`docs/production-hotfix-process.md`](docs/production-hotfix-process.md); do not patch an already deployed release branch in place.
- Do not commit `.env*` files containing real values, Supabase secrets, user credentials, or personal payment evidence.
- Money is stored and calculated as whole VND integers. Do not use floating point amounts.
- The app is mobile-first. Check narrow and desktop layouts for every UI change.
- Enforce roles in Supabase Row Level Security. Hiding an interface control is never authorization.

## Agent skill playbooks

Before starting delegated work, read the matching reusable playbook in `.agents/skills/`:

- Frontend and interaction work: `.agents/skills/frontend-ui/SKILL.md`
- Database schema, RLS, RPC, migration, or data safety: `.agents/skills/database-security/SKILL.md`
- Workbook/import work: `.agents/skills/data-migration/SKILL.md`
- Tests, visual QA, and release verification: `.agents/skills/qa-playwright/SKILL.md`
- Lead integration and review: `.agents/skills/tech-lead-review/SKILL.md`
- UI/UX design guidance: `.agents/skills/ui-ux-pro-max/SKILL.md`; follow the ShopeeLin-specific limits in [`docs/ui-ux-pro-max-adoption.md`](docs/ui-ux-pro-max-adoption.md).
- Independently developed frontend/backend or consumer/provider work: `.agents/skills/contract-first/SKILL.md`. Use at the boundary-design and integration stages; for Supabase RPC/Storage, make the shared typed contract explicit (inputs, outputs, errors, authorization assumptions, and storage object behavior). Do not add formal contract tooling when one atomic change has no independent consumer.
- Feature design/review involving authentication, authorization, user input, uploads, payments, credentials, or external inputs: `.agents/skills/security-review/SKILL.md`, alongside `.agents/skills/database-security/SKILL.md` for Supabase/RLS/database work. Use this as a focused security checklist at those stages, not as a replacement for the project playbooks.
- Bugs, failing checks, build errors, or unexpected behavior before proposing a fix: `.agents/skills/systematic-debugging/SKILL.md` and its required ShopeeLin overlay `.agents/skills/systematic-debugging/SHOPEELIN.md`. Use reproduce → safe evidence → trace → hypothesis → minimal fix; the overlay overrides incompatible upstream mandates.
- Choosing/reviewing tests for a scoped change, or an explicitly requested audit of slow/flaky/brittle/redundant tests: `.agents/skills/test-value/SKILL.md` with its bundled references. Use it to choose proportionate checks; never weaken financial, authorization, security, accessibility, or required release protection to reduce runtime.
- Before every release planning cycle and before adopting a third-party skill, the Tech Lead must inventory repo-local skills; check candidate relevance and overlap; verify official source, pinned version/commit, license, and upstream maintenance; decide adopt/adapt/reject; and record status/rationale in `docs/third-party-resources.md`. Pin and retain attribution/license for adopted skills; review before retiring stale/duplicate entries and update the skill index. This is a manual review process: do not add automatic installs, periodic hooks, or runtime update checks.

Agents use the same repository and shared tool permissions. A playbook is a repeatable workflow and definition of done, not a separate credential or an authorization grant. The Tech Lead reviews every diff, checks shared-file conflicts, and reports unverified external gates explicitly.

ShopeeLin product specifications, approved decisions, implementation notes, database/security rules, and release gates take precedence over general or example guidance in third-party skills. Third-party skills do not authorize production actions, introduce blanket test-coverage targets, or require a full test suite for every scoped change; follow the project QA strategy.

Do not add or run tests, scripts, or diagnostic instrumentation solely because a skill instructs it; follow the user's authorization and project test strategy. Never place personal, order, payment, QR, credential, or secret data in logs or test artifacts.

QA is responsible for end-to-end product quality: requirements, business logic, data integrity, security/RLS/Auth, migration safety, UI/responsive/accessibility, regression, and release readiness. QA reports findings with severity and evidence to the Tech Lead. The Tech Lead decides whether to fix directly, assign an implementation task, or ask the customer for a consolidated product decision.

