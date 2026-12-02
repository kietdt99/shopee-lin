# v0.2.0 QA preparation — proposed, not executed

**Status: Proposed; no tests have been implemented or run from this artifact.** The product decisions recorded in V020-01 are reflected below; technical/data contracts and implementation remain to be completed. Keep official coverage and execution evidence in `docs/test-plan.md` after tests exist and run.

## Gates and test layers

| Layer | What it can establish | Evidence to retain | Does not establish |
|---|---|---|---|
| Mocked Playwright UI | Viewer/Admin-visible behavior, rendered balance/CTA mapping, UI states, navigation, keyboard, viewport, share/download branches with browser API stubs | Test report, screenshots/traces for failures, viewport and reduced-motion results | Live Auth/RLS, Storage policy, database atomicity, real browser/device sharing, bank-app compatibility |
| Local-live Supabase | Migration behavior, Postgres invariants, Authenticated API/RLS/RPC/Storage role denials and allowed reads/writes in isolated fixtures | Migration status, SQL/API probe output, fixture IDs and cleanup confirmation | Hosted configuration or production behavior |
| Hosted non-production | Deployment/configuration and hosted Auth/API/RLS/Storage checks with isolated test accounts/data | Environment, role, request/result, cleanup evidence; no credentials/tokens | Production readiness unless environment parity is demonstrated |
| Production read-only smoke | Public app availability, signed-in read paths and rendering after an explicitly authorized release | Release SHA, timestamp, device/browser, status and redacted evidence | Unsafe mutations, migration safety, or untested role paths |
| Physical device | Actual phone layout, QR save/share handoff, bank app's image-import capability if manually checked | Device/model, OS/browser/app versions, steps, observed result; stop before transferring money | General support across all banks/devices |

Never describe mocked checks as proof of RLS or a visual QR review as decoding/destination validation. No production data mutation is proposed by this matrix.

## Proposed fixture and behavior matrix

All fixtures below use integer VND amounts. Each installment QR is bound directly to its installment plan record/ID, not a device/model name or display-name substring. In installment details, each plan has its own card, remaining balance, and matching QR action. Never aggregate balances or cross-map one plan to another plan's QR. If record integrity makes a plan-to-QR mapping ambiguous, fail closed and report the integrity issue rather than guessing.

| Case | Fixture | Proposed expected observation |
|---|---|---|
| Multiple plans, isolated mapping | S25 Ultra remaining `18,000,000`; another plan remaining `5,000,000`; each record has a different QR | Render one card per plan in installment details; each card shows only its own balance and opens only the QR bound to that plan record/ID. Overview's S25 Ultra summary maps to that S25 Ultra record. |
| Missing plan record or association | No installment plan, or a plan has no associated QR | Show explicit no-plan/QR-unavailable state; no substitute QR or aggregate balance. |
| Ambiguous data mapping | A QR association cannot be resolved unambiguously to one plan record | Fail closed with an integrity/unavailable state; do not choose first/latest or match on model/display name. |
| Positive balance at fixed amount | Remaining `1,800,000` | QR action is available; show fixed “Số tiền theo QR: 1.800.000 đ” separately from “Còn lại: 1.800.000 đ”. Do not show a decoded/external note line by default. |
| Positive balance below fixed amount | Remaining `1,799,999` | QR action remains available at fixed `1,800,000` VND. Display both values clearly; note factually that transfer can exceed displayed remaining by `1` VND. Preserve the original image; do not imply automatic excess reconciliation or show a hardcoded S25U note. |
| Positive minimal remainder | Remaining `1` | QR action remains available at fixed `1,800,000` VND; show fixed amount and balance separately with a neutral excess explanation. No automatic overpayment reconciliation is implied. |
| Fully contributed | Remaining `0` | “Đã góp đủ”/approved localized equivalent and no QR action. |
| Missing plan QR | Plan exists but no associated QR is configured | Explicit unavailable state and no payment-ready CTA. |
| Admin replacement | Sole Admin replaces a plan's QR | Admin upload/publish takes effect immediately for that plan; ensure image association does not change other plans. No second-Admin approval, pending revision, or reviewer flow. |
| Order debt semantics | Paid-status Shopee order without allocation; deleted/cancelled order; allocations; positive/negative ledger adjustments | Match documented outstanding formula; paid-on-Shopee does not imply debt-settled; deleted/cancelled orders excluded; allocation and adjustment signs are applied correctly |

## Proposed mocked UI checks

### Summary, navigation, and state coverage

- Viewer sees distinct Shopee and S25 Ultra balances and corresponding payment actions in Overview; installment details render one separate card and QR action for each installment plan. Admin sees existing management workflows and payment settings.
- Order and installment debts never combine. Neither QR action writes payments, allocations, installment contributions, or settlement state.
- Loading reserves card/QR dimensions; verify no first-screen layout shift after data arrives. Cover loaded, loading, error, empty/no-plan, missing QR, zero, ambiguous mapping integrity, and unavailable states. Do not invent a pending-review state for Admin QR replacement.
- Each detail destination remains discoverable; direct query tabs, refresh, Back/Forward, and Viewer guards for Admin-only tabs retain current behavior after shell changes.
- Summary labels/copy should follow the V020-01-approved semantics; do not freeze the planning suggestions as approved copy before that gate.

### Viewport assertions

For valid Shopee and S25 Ultra QR fixtures with any positive S25 Ultra remaining balance, after the loaded state:

| CSS viewport | Proposed assertion |
|---|---|
| 320 × 568 | Both debt labels, full VND amounts, and available QR actions fit in first viewport; no horizontal overflow, clipping, overlap, or vertical scroll required (`scrollY = 0`, element top ≥ 0, bottom ≤ `innerHeight`) |
| 384 × 854 | Same first-viewport assertions |
| 390 × 844 | Same first-viewport assertions |
| 1366 × 768 | Two balanced cards in a row; details do not crowd the summary |
| 2560 × 1440 | Content retains a readable max-width and does not stretch into an impractical line length |

Repeat first-viewport checks after loading settles, not only against mocked skeletons. Test 1,799,999, 1, zero, missing-plan, ambiguous mapping, and missing QR separately. At `1,799,999` and `1`, confirm the fixed `1,800,000` QR remains available and both values are visible; at zero, no QR action appears. Use the exact project viewport and portrait/landscape QR fixtures to check aspect-ratio preservation.

### Same-phone QR and fallback checks

- Download returns the original image bytes without crop or re-encode; no ledger or payment mutation occurs.
- Share control is exposed only when secure context and file-sharing capability checks pass.
- User cancels native share: dialog remains open and no automatic download starts.
- Share unsupported: download remains available.
- Fetch, signed URL, CORS, or network failure: visible retry and full-image/open-image fallback; never a blank new tab or misleading success state.
- Screen-reader name and keyboard access for share, download, retry, and close controls; focus stays usable when a share attempt is cancelled.
- Browser mocks prove branch behavior only. A separate physical-phone run must record whether a chosen banking app can import the saved image; never claim that all banks support import and stop before initiating a transfer.

### Accessibility and reduced motion

- Keyboard-only traversal for account control, detail links, both payment CTAs, dialog open/close, download/share/retry; visible focus and no keyboard trap.
- Accessible name/value for each amount and explicit distinction between “còn lại” and “số tiền theo QR”; icon-only controls have names; dialogs announce title and preserve focus behavior.
- Check contrast, touch target reachability, text zoom/long Vietnamese labels, and error/disabled explanations at narrow width.
- Emulate `prefers-reduced-motion: reduce`; verify nonessential entrance/section transitions are absent or reduced and content/actions remain visible and immediate. Do not animate money/counts or layout dimensions.

## Proposed role and security matrix

UI checks are supplemental. Validate via direct authenticated API/PostgREST and Storage calls against an isolated local-live project. There is exactly one Admin; Admin upload publishes immediately for the selected plan. No second-Admin approver or pending-review workflow is required.

| Actor | Read configured plan QR | Upload/replace |
|---|---|---|
| Anonymous | Denied | Denied |
| Viewer | Allowed for configured plans only | Denied |
| Admin | Allowed | Allowed; upload/publish immediately for selected plan |

For denied anonymous/viewer upload attempts, assert the configured image+plan association is unchanged. For Admin upload, assert the original QR image is attached only to the selected plan and the fixed displayed amount remains 1,800,000 VND. Do not assert or invent a separate transfer note; the image is not decoded. Preserve prior files according to the no-hard-delete policy. Verify private Storage objects cannot be read by unauthorized users. Check Viewer cannot mutate payment, installment, order, ledger, or profile records beyond documented read/profile contract.

## Proposed release evidence and exit criteria

- Record test commit/branch, exact command, browser/channel, viewport, result count, and links to artifacts.
- Keep mocked, local-live, hosted, production-read-only, and physical evidence in separate sections; explicitly state untested layers.
- QA does not mark green until each approved V020 acceptance rule has an observable assertion or a documented manual gate, all P0/P1 findings are resolved, and integrated tests are rerun after merge.
- After V020-01, Tech Lead maps this proposal to the official test plan and assigns test-only implementation to `test/v020-viewer-ux`; this prep file alone is not a release gate and contains no claim of execution.
