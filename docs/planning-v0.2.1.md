# ShopeeLin v0.2.1 — Viewer Visual Refresh

Status: In progress; not release-ready  
Planning date: 2026-12-03  
Baseline: `main` / deployed `release/v0.2.0` at `7b4dc56`  
Current feature branch: `feature/v020-viewer-visual-refresh` (based on `origin/main`)  
Scope: Make the Viewer experience visibly more polished and coherent while preserving all product and financial behavior. Admin UI remains unchanged.

This is the single prioritized backlog and release record for v0.2.1. Distinguish code present, QA verified, production data resolved, and deployed; one state does not imply another.

## User story

As Bé Lin, when I open ShopeeLin, I want the amounts I need to pay and their payment actions to be immediately clear, visually distinct, and easy to scan on my phone. When I need history, I can reach Orders and each installment plan’s contribution history without confusing one debt or QR with another.

The customer explicitly asked for a visible visual change after v0.2.0 still felt close to v0.1. The release therefore refreshes the Viewer visual language across Overview, navigation, Orders, and Installments. Viewer Reports are retired because the customer says Bé Lin does not use them; Admin Reports remain unchanged.

## Confirmed scope and constraints

- Refresh **Viewer only**. Keep the Admin navigation, screens, actions, and authorization behavior visually and functionally unchanged.
- Preserve the existing ShopeeLin orange, white, and neutral identity. UI UX Pro Max is supplementary guidance, pinned at the source recorded in `docs/third-party-resources.md`; do not copy a suggested palette blindly or create a second persisted design system.
- Keep Shopee debt and every installment plan balance separate. Each plan's balance, progress, QR, and action remain bound to that plan's stable record ID.
- Keep the fixed installment QR amount at 1,800,000 VND, all existing overage/missing-QR/zero-balance wording and behavior, and the read-only Viewer role. Showing or downloading a QR never records a payment.
- Preserve direct tab query links, refresh, Back/Forward, and “Xem chi tiết” navigation to Orders and Installments. Admin retains Reports; a Viewer opening `?tab=reports` is redirected to Orders and the URL is normalized to the Orders tab.
- No database/schema/RLS/RPC change, new dependency, new metric, decorative chart/feed, automatic payment behavior, or change to financial calculations is in scope.
- The S25 Ultra QR reportedly uploaded before v0.2.0 is missing from the current per-plan association. This is a separate production-data issue and release gate; do not infer a plan mapping, copy the legacy singleton image automatically, expose the QR publicly, or mutate production data during this visual feature.

## Visual direction

- Make the Overview read as a focused payment dashboard: clear section hierarchy; strong Shopee debt card; visually distinct warm-neutral installment cards; consistent icon family; legible whole-VND values; restrained elevation and spacing.
- Use progress only where it explains an existing installment plan: `total_paid / total_amount`, clamped for presentation. Do not animate money/counts or alter stored/calculated VND values.
- Keep installment plans separate and readable when more than one exists. Treat missing QR, loading/error, fixed-amount overage, and zero remaining as visible semantic states.
- Give Viewer navigation a compact, intentional active state. Detail pages should share the new type, spacing, card, and status hierarchy while preserving their existing controls and data.
- Motion, if used, provides brief press/transition feedback only; honor `prefers-reduced-motion`, retain focus rings, and do not animate layout dimensions.

## Acceptance criteria

### Product and visual

1. Side-by-side screenshots of v0.2.0 and v0.2.1 show a clear Viewer-only visual change across Overview, Orders, and Installments. It must include a changed visual hierarchy and surface treatment, not only new copy or a subtle tint. The Shopee and installment balances remain visually distinct.
2. The first Overview screen shows the current Shopee balance and its ordinary payment action, plus a distinct balance/action for each active installment plan. The fixed QR amount and remaining balance are never conflated. The user can reach Orders and Installments through a visible “Xem chi tiết” navigation area; Viewer Reports are absent.
3. Installment progress uses existing integer `total_paid` and `total_amount` values only; displayed progress is clamped to 0–100%, and a non-positive total omits the progress bar. It has an accessible name and amount-valuetext. No VND amount is calculated using floating-point arithmetic or altered by presentation code.
4. Plan identity and QR selection remain keyed to the plan record ID. Distinct test plans never share a QR, note, balance, or CTA. Existing missing-QR, QR-load-error, overage, zero-balance, and retry states remain truthful and actionable.
5. Admin screenshots and behavior for Overview, Orders, Installments, Reports, Accounts, and Payment Settings remain unchanged except for shared browser-level behavior that is not role-specific. Admin Reports remain accessible. Viewer Reports are inaccessible from navigation and direct URL; a Viewer deep link `?tab=reports` redirects to Orders and normalizes URL state. No financial or Supabase request contract changes.

### Responsive, accessibility, and state matrix

6. Inspect at **320×568**, **384×854**, **390×844**, **1366×768**, and **2560×1440**. At all sizes there is no horizontal page overflow, clipped balance/action, card overlap, or focus obscured by navigation. At desktop widths (1366 and 2560), debt cards form a balanced row; at narrow widths they stack with amount and CTA alignment intact.
7. Verify populated (one and multiple installment plans), no-plan, missing QR, QR loading/error, zero remaining, positive balance below 1,800,000 VND, empty and populated Orders, and per-plan contribution history. Verify Viewer Reports are inaccessible by navigation/direct `?tab=reports` link and Admin Reports remain accessible and unchanged. Multiple plans remain individually reachable by scrolling; no aggregate total is labelled as one plan's balance.
8. Verify keyboard order and visible focus; all primary touch targets are at least 44×44 CSS px; normal text meets 4.5:1 contrast; icons are decorative only when the adjacent text supplies the name; reduced-motion removes nonessential transitions. No payment CTA implies that payment was received.
9. Direct query-tab navigation, refresh, and browser Back/Forward restore allowed Viewer destinations. A Viewer request for Reports always resolves to Orders, including after refresh or Back/Forward; an Admin may still open Reports. Viewer remains read-only; Admin-only access is not granted by route or styling.

### Release evidence

10. QA evidence identifies browser, role, viewport, data-state fixture, screenshot/artifact, and result. Mocked UI, local-live, physical-device, and production evidence are labelled separately. A green mock suite is not evidence of hosted QR association, RLS, Storage, or payment reconciliation.
11. No unresolved P0/P1 defect. The S25 Ultra production QR data issue is resolved through an authorized, auditable path or remains an explicit no-go. `CHANGELOG.md`, implementation notes, and coverage map reflect the delivered scope and exact checks.

## Engineering and QA backlog

| ID | Priority | Task | Owner role | Status | Depends on | Definition of done / evidence |
|---|---|---|---|---|---|---|
| V021-01 | P0 | Record v0.2.1 Viewer-only scope, invariants, and acceptance contract | PO + PM | Complete | Customer request | This plan separates confirmed scope from recommendations, preserves finance/QR rules, and states Admin unchanged. |
| V021-02 | P0 | Refresh Viewer Overview visual hierarchy and debt cards | Frontend/UI Engineer | Implemented — QA pending | V021-01 | Strong Shopee hero, distinct installment card per plan, accessible progress, clear QR states and CTA. Code is in `src/App.tsx`, `src/components/v020/DebtSummaryCard.tsx`, `src/components/v020/DebtSummaryGrid.css`, `src/components/v020/v020-presentation.css`, and Viewer-scoped rules in `src/styles.css`. `pnpm build` passed; `git diff --check` is clean. Target viewport screenshots and QA state evidence are not yet supplied. |
| V021-03 | P1 | Refresh Viewer navigation and detail discovery | Frontend/UI Engineer | Implemented — QA pending | V021-01, V021-02 | Compact active-state styling and clear Orders/Installments access; preserve allowed query links, refresh, history, profile/sign-out access; remove Viewer Reports entry while leaving Admin navigation unchanged. Code is in Viewer-scoped selectors in `src/styles.css`; route/history regression and screenshots remain pending. |
| V021-04 | P1 | Apply visual hierarchy to Viewer Orders | Frontend/UI Engineer | Implemented — QA pending | V021-01, V021-03 | Viewer search/filter/results/status/date/amount hierarchy is coherent with the new system; long descriptions and empty states remain readable; no filter or data semantics change. Admin Orders remains unchanged. Code is scoped with a Viewer-only class in `src/App.tsx` and `src/styles.css`; viewport/state QA remains pending. |
| V021-05 | P1 | Apply visual hierarchy to Viewer Installments | Frontend/UI Engineer | Implemented — QA pending | V021-01, V021-02 | Each plan retains distinct progress, history, fixed QR amount/note and QR dialog entry; missing/loading/error/zero/overage states are clear; no plan is selected by display name. Admin installment controls remain unchanged. Presentation styles are scoped to Viewer in `src/App.tsx` and `src/styles.css`; state and viewport QA remains pending. |
| V021-06 | P1 | Retire Viewer Reports and redirect unauthorized deep links | Frontend/UI Engineer + QA Engineer | Implemented — browser QA passed; hosted/physical verification pending | V021-01, V021-03 | Viewer navigation and Overview detail links omit Reports. A Viewer on direct `?tab=reports` entry or history restoration is sent to Orders and the URL is normalized; a Viewer never renders or exports the report panel. Admin Reports remain accessible and visually/behaviorally unchanged. Focused redirect/Back-Forward and Admin Reports checks passed in QA PR #42, with 550/558 full E2E passing on the feature base. Hosted authorization and physical-device behavior remain separate verification gates. |
| V021-07 | P1 | Review motion, focus, contrast, touch targets, and layout stability | QA Engineer + Frontend/UI Engineer | Browser-emulated review passed; full contrast/device review pending | V021-02–06 | QA screenshots and responsive assertions cover 320×568, 384×854, 390×844, 1366×768, and 2560×1440 Overview layouts; Orders/Installments at 320×568, 390×844, and 1366×768; reduced-motion; keyboard focus order; and ≥44×44 CSS px targets at 320/390. WCAG scans pass for Viewer Installments and existing Admin Reports coverage. Physical S23 review and a complete contrast review across every changed Viewer surface remain unverified; keep those limitations explicit. Evidence/artifact paths and mocks-vs-hosted limits are recorded in `docs/test-plan.md`. |
| V021-08 | P1 | Add/update regression coverage for the changed Viewer surface | QA Engineer | Implemented — local QA passed; feature integration complete | V021-02–07 | Test-only work was completed on `test/v021-viewer-visual-refresh` and merged by QA PR [#42](https://github.com/kietdt99/shopee-lin/pull/42) into the feature branch as squash commit `98d2a7059ce9f252cb8607046bdc6d4ac0d1b571`. Coverage includes observable hierarchy, plan-to-QR isolation, amount/overage states, allowed-tab history, Viewer Reports direct/history redirect, Admin Reports availability, role visibility, responsive layouts, focus, reduced motion, and target sizing. Local results: E2E 550 passed / 8 skipped / 0 failed (558 total); focused visual 27/27 and Reports-history 3/3; adjacent Viewer navigation regression 6/6; unit 46/46; build passed. The coverage map and detailed evidence are in `docs/test-plan.md`; hosted security and physical-device behavior remain separate gates. |
| V021-09 | P1 | Resolve missing S25 Ultra production QR association safely | Tech Lead + Database/Security reviewer + Admin | Blocked: production-data verification/authorization | Read-only verification of current plan/path; no guessed mapping | No production mutation in the visual branch. Verify the existing object/association without exposing payment data; if absent or ambiguous, ask Admin to choose/re-upload the intended QR through the supported Admin UI. Any direct hosted change requires a reviewed, explicit authorization and auditable verification. Record the resulting plan ID association and Viewer-readable behavior without claiming destination/payment verification. |
| V021-10 | P1 | Integrate, review, and pass release CI | Tech Lead + QA Engineer | CI pending — GitHub Actions run [#47071964336](https://github.com/kietdt99/shopee-lin/actions/runs/47071964336); V021-09 remains blocked | V021-02–09 (QR data issue must be resolved or explicit go/no-go recorded) | QA PR #42 is integrated into the feature candidate at `98d2a70`. Local E2E/unit/build and focused regression results are recorded under V021-08 and in `docs/test-plan.md`. Await required protected PR CI run #47071964336; do not mark release CI complete until it succeeds and remaining P0/P1 review gates are closed. The missing S25 Ultra production QR association is still blocked under V021-09. |
| V021-11 | P1 | Cut immutable release branch and stage deployment | Tech Lead | Planned | V021-10 | Cut `release/v0.2.1` from exact green `main` commit; update changelog/version; deploy workflow is ready for that branch; record rollback target and smoke steps. No feature edits on release branch. |
| V021-12 | P1 | Production deploy and post-deploy smoke | PM + Tech Lead + QA | Blocked: explicit production authorization for v0.2.1 | V021-11 | Deploy only after explicit authorization for this version. Verify public Pages response and authenticated Viewer/Admin smoke as available; record hosted QR mapping, role visibility, and rollback decision. Tag only after successful deploy/smoke. |

## Integration and branch ownership

- Continue this feature on the existing isolated branch `feature/v020-viewer-visual-refresh`; integrate through PR to `main`. QA-only tests and coverage-map updates belong on `test/v021-viewer-visual-refresh`.
- Keep `src/App.tsx` and global `src/styles.css` with one integration owner. Component-scoped CSS may be independently reviewed, but no parallel agents edit the same worktree/file without explicit hunk ownership and isolated worktrees.
- Keep Admin selectors/markup outside Viewer-specific selectors. Review the compiled DOM and diffs for unintended Admin styling before approval.
- Do not edit immutable `release/v0.2.0`. Do not deploy or tag from the feature branch.
- UI UX Pro Max source pin/license and adoption scope are already recorded in `docs/third-party-resources.md` and `docs/ui-ux-pro-max-adoption.md`; no install, update command, dependency, or persisted design-system tokens are needed for this release.

## Release gates and known blockers

- **Production S25U QR:** current v0.2.0 Viewer screenshot showed “Admin chưa thiết lập QR cho khoản này” although the customer reports uploading the correct QR earlier. The existing v0.2.1 work has not verified or repaired production data. Do not infer the legacy singleton-to-plan mapping or write hosted data without an explicit reviewed task and authorization.
- **Responsive evidence:** browser-emulated viewport screenshots/state coverage are recorded in `docs/test-plan.md`; these do not establish physical S23 Ultra rendering or touch behavior. Keep physical-device verification separate and do not claim it passed.
- **Production deployment:** this planning request authorizes work toward release v0.2.1, not a production mutation by itself. Ask for explicit v0.2.1 deploy authorization after code, CI, QA, and release branch are reviewable.
- **No-go conditions:** any P0/P1 visual, data, accessibility, QR association, role, navigation, build, or CI failure; unresolved/ambiguous production QR; unreviewed changes on release branch; or missing production deploy authorization.

