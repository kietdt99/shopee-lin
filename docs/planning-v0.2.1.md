# ShopeeLin v0.2.1 — Viewer Visual Refresh

Status: In progress; release gates remain open
Planning date: 2026-12-03
Baseline: deployed `release/v0.2.0` at `7b4dc56`
Integrated candidate: `main` at `f302dce` (PR #41; GitHub Actions run [#47075658718](https://github.com/kietdt99/shopee-lin/actions/runs/47075658718) passed)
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
| V021-02 | P0 | Refresh Viewer Overview visual hierarchy and debt cards | Frontend/UI Engineer | Implemented + merged to `main`; browser QA passed | V021-01 | `tests/e2e/v021-viewer-visual.spec.ts` passed 27/27 on the feature candidate; Overview coverage includes 320×568, 384×854, 390×844, 1366×768, and 2560×1440 with synthetic data and mocked Supabase. Main CI run #47075658718 passed the full E2E suite (550 passed, 8 skipped) and bundle check. Browser-emulated evidence only; supplemental contrast scan and physical S23 review remain under V021-07. |
| V021-03 | P1 | Refresh Viewer navigation and detail discovery | Frontend/UI Engineer | Implemented + merged to `main`; browser QA passed | V021-01, V021-02 | Focused Viewer navigation regression passed 6/6; legacy Viewer Reports history redirect passed 3/3. Full main CI run #47075658718 passed (550 E2E passed, 8 skipped). Covers allowed Viewer destinations, detail navigation, refresh/history behavior, role-specific navigation, and Admin Reports availability using mocked browser flows; physical device remains open under V021-07. |
| V021-04 | P1 | Apply visual hierarchy to Viewer Orders | Frontend/UI Engineer | Implemented + merged to `main`; browser QA passed | V021-01, V021-03 | Viewer Orders responsive smoke is included in the 27/27 focused visual suite at 320×568, 390×844, and 1366×768; full main CI run #47075658718 passed (550 E2E passed, 8 skipped). Coverage uses synthetic orders and mocked requests; supplemental cross-surface contrast scan and physical S23 review remain open under V021-07. Admin Orders remain outside Viewer-scoped styling. |
| V021-05 | P1 | Apply visual hierarchy to Viewer Installments | Frontend/UI Engineer | Implemented + merged to `main`; browser QA passed | V021-01, V021-02 | Viewer Installments responsive/detail states are included in the 27/27 focused visual suite; focused installment navigation/QR mocked coverage and full main CI run #47075658718 passed (550 E2E passed, 8 skipped). Tests cover plan-specific identity/QR mapping, fixed amount vs remaining balance, missing/error/zero/overage states, keyboard/reduced-motion behavior, and responsive layouts. This does not verify hosted QR association or physical S23 behavior. |
| V021-06 | P1 | Retire Viewer Reports and redirect unauthorized deep links | Frontend/UI Engineer + QA Engineer | Implemented + merged to `main`; browser QA passed | V021-01, V021-03 | Focused Viewer Reports route/history regression passed 3/3, adjacent Viewer navigation regression passed 6/6, and Admin Reports accessibility/availability coverage is included in the feature suite. Main run #47075658718 passed the full E2E suite (550 passed, 8 skipped). Viewer `?tab=reports` resolves to Orders; Admin Reports remain accessible. Evidence is mocked browser coverage; no hosted authorization claim. |
| V021-07 | P1 | Review motion, focus, contrast, touch targets, and layout stability | QA Engineer + Frontend/UI Engineer | Focused progress contrast fixed and verified; remaining manual state/screen-reader and physical S23 checks open | V021-02–06 | Existing browser-emulated screenshots/assertions cover 320×568, 384×854, 390×844, 1366×768, and 2560×1440 Overview layouts; Orders/Installments at 320×568, 390×844, and 1366×768; reduced-motion, keyboard focus, and ≥44×44 CSS px targets. Axe WCAG 2.1 A/AA passed 6/6 on loaded synthetic Overview, Orders, and Installments states. PR #47 merged the progress fill/track colors to `main` at `bd3358d`; independent QA calculated 5.0242:1 in both Viewer Overview and Installments and focused progress/viewport tests passed 9/9 on Chrome desktop, 390px, and 320px emulation. Screenshots and exact command are recorded in `docs/test-plan.md`; PR CI run [#47108464906](https://github.com/kietdt99/shopee-lin/actions/runs/47108464906) passed. The 0% neutral track remains faint against its warm card (about 1.13:1 Overview and 1.15:1 Installments), recorded as optional non-blocking polish because amount and accessible progress values remain explicit. Full manual contrast/state review, screen-reader usability, delayed/loading/error state manual review, and physical S23 layout/touch/QR-import verification remain open. |
| V021-08 | P1 | Add/update regression coverage for the changed Viewer surface | QA Engineer | Implemented + merged to `main`; CI/browser QA passed | V021-02–07 | QA test changes from `test/v021-viewer-visual-refresh` were integrated through QA PR #42 and feature PR #41. Main run [#47075658718](https://github.com/kietdt99/shopee-lin/actions/runs/47075658718) completed successfully on `main` SHA `f302dce088a2879cee177e295312ce53668894f2`: `pnpm test:bundle` passed and `pnpm test:e2e` reported 550 passed, 8 skipped, 0 failed. Local recorded evidence: focused visual 27/27, Reports history 3/3, adjacent navigation 6/6, units 46/46, build passed. Coverage is synthetic/mock-based; hosted security/QR association and physical-device behavior remain separate gates. |
| V021-09 | P1 | Resolve missing S25 Ultra production QR association safely | Tech Lead + Database/Security reviewer + Admin | Open — production QR association not verified | Read-only verification of current plan/path; no guessed mapping | No production mutation has been made. Verify the exact S25U plan-to-QR association through the supported Admin UI without exposing payment data. If missing or ambiguous, Admin must select/re-upload the intended QR for that exact plan. Do not infer the legacy singleton mapping, expose the QR publicly, or mutate hosted data without a separately reviewed and authorized task. Record plan ID association and Viewer-readable result; this is separate from mock QA and CI. |
| V021-10 | P1 | Integrate, review, and pass release CI | Tech Lead + QA Engineer | PR CI passed; post-merge `main` CI in progress | V021-02–08 | Feature PR #41 merged to `main` at `f302dce088a2879cee177e295312ce53668894f2`; required push run [#47075658718](https://github.com/kietdt99/shopee-lin/actions/runs/47075658718) passed (bundle check and 550 E2E passed, 8 skipped, 0 failed). Progress contrast PR #47 merged to `main` at `bd3358d`; its PR build/E2E run [#47108464906](https://github.com/kietdt99/shopee-lin/actions/runs/47108464906) passed. Latest post-merge push run [#47110964983](https://github.com/kietdt99/shopee-lin/actions/runs/47110964983) is in progress and must pass before release. CI does not close V021-07 remaining manual/device evidence or V021-09 production QR association. |
| V021-11 | P1 | Cut immutable release branch and stage deployment | Tech Lead | Planned — not started | V021-07, V021-09, V021-10 | Only after release evidence is reviewed, cut `release/v0.2.1` from the exact green `main` commit; update version/changelog as required, record rollback target and smoke steps, and keep the branch immutable. Do not push or deploy until blockers are closed and deploy authorization is explicit. |
| V021-12 | P1 | Production deploy and post-deploy smoke | PM + Tech Lead + QA | Blocked — QA, QR-data, and release-branch gates remain | V021-11 | The customer explicitly authorized production deployment for v0.2.1 on 2026-12-03. Deployment remains blocked until code, CI, QA, QR-data, and release-branch gates are complete. Then verify public Pages response and authenticated Viewer/Admin smoke where available; record hosted QR association and rollback decision. Tag only after successful deploy/smoke. |

## Integration and branch ownership

- Continue this feature on the existing isolated branch `feature/v020-viewer-visual-refresh`; integrate through PR to `main`. QA-only tests and coverage-map updates belong on `test/v021-viewer-visual-refresh`.
- Keep `src/App.tsx` and global `src/styles.css` with one integration owner. Component-scoped CSS may be independently reviewed, but no parallel agents edit the same worktree/file without explicit hunk ownership and isolated worktrees.
- Keep Admin selectors/markup outside Viewer-specific selectors. Review the compiled DOM and diffs for unintended Admin styling before approval.
- Do not edit immutable `release/v0.2.0`. Do not deploy or tag from the feature branch.
- UI UX Pro Max source pin/license and adoption scope are already recorded in `docs/third-party-resources.md` and `docs/ui-ux-pro-max-adoption.md`; no install, update command, dependency, or persisted design-system tokens are needed for this release.

## Release gates and known blockers

- **Production S25U QR:** current v0.2.0 Viewer screenshot showed “Admin chưa thiết lập QR cho khoản này” although the customer reports uploading the correct QR earlier. The existing v0.2.1 work has not verified or repaired production data. Do not infer the legacy singleton-to-plan mapping or write hosted data without an explicit reviewed task and authorization.
- **Responsive evidence:** browser-emulated viewport screenshots/state coverage are recorded in `docs/test-plan.md`; these do not establish physical S23 Ultra rendering or touch behavior. Keep physical-device verification separate and do not claim it passed.
- **CI:** feature PR #41 is merged to `main`; push run #47075658718 passed bundle and full E2E (550 passed, 8 skipped, 0 failed). Older run #47071964336 is superseded.
- **Production deployment:** the customer explicitly authorized deployment of v0.2.1 on 2026-12-03. This authorization does not waive code, CI, QA, QR-data, release-branch, or production smoke gates; deploy only after those gates are complete.
- **No-go conditions:** any P0/P1 visual, data, accessibility, QR association, role, navigation, build, or CI failure; unresolved/ambiguous production QR; unreviewed changes on release branch; or production deploy authorization is revoked.

