# v0.2.0 QA preparation and evidence snapshot

**Status: Focused evidence passed; release QA remains partial.** QA commit `b41abc7` reports QR UI **24/24**, Add Order UI **9/9**, QR parser unit tests **7/7**, `pnpm build` passed, and the scoped local API security verifier passed. These checks have different scopes: browser tests mock Supabase; the local API verifier covers only its documented probes and made no row or Storage writes. A supplied installment QR PNG was also spot-checked in Chromium and displayed the exact note **`be Lin tra gop s25u`**. Full-suite baseline remains **440 passed, 20 failed, 8 skipped** and has not been rerun after these changes. Physical-device/bank-app and hosted gates remain pending. This is not a release sign-off. Keep exact commands, results, artifacts, and evidence context in `docs/test-plan.md`; do not infer hosted, production, or physical-device results from focused or mocked checks.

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
| Multiple plans, isolated mapping | Two plans with distinct IDs, names, balances and QR paths | Render one card per plan in installment details; each card shows only its own balance and opens only the QR bound to that plan record/ID. Never use model/display-name matching. |
| Missing plan QR | Plan exists but has no associated QR | Show explicit QR-unavailable state; no substitute QR or aggregate balance. |
| Duplicate QR assignment | Attempt to attach one QR path to two plans | Database rejects the duplicate assignment; existing plan-to-QR associations remain unchanged. |
| Positive balance at fixed amount | Remaining `1,800,000` | QR action is available; show fixed “Số tiền theo QR: 1.800.000 đ” separately from “Còn lại: 1.800.000 đ”. No overage warning because the amounts are equal. Show only the note extracted from this plan's QR, read-only. |
| Positive balance below fixed amount | Remaining `1,799,999` | QR action remains available at fixed `1,800,000` VND. Before QR handoff/transfer, show a clear Viewer warning and both values; state that the fixed QR amount exceeds remaining by `1` VND and ask the Viewer to check the transfer amount. Preserve the original image and show only the extracted note associated with this plan; never hardcode the S25U note or imply automatic excess reconciliation. |
| Positive minimal remainder | Remaining `1` | QR action remains available at fixed `1,800,000` VND; before QR handoff/transfer, show the warning and both amounts. The existing RPC still rejects recording a contribution above remaining; the app does not automatically reconcile or credit excess. |
| Fully contributed | Remaining `0` | “Đã góp đủ”/localized equivalent and no QR action. |
| Missing plan QR | Plan exists but no associated QR is configured | Explicit unavailable state and no payment-ready CTA. |
| Admin replacement | Sole Admin replaces a plan's QR | Admin upload/publish takes effect immediately for that plan; ensure image association does not change other plans. No second-Admin approval, pending revision, or reviewer flow. |
| Per-plan note extraction | Upload synthetic QR fixtures with distinct transfer notes for separate plan IDs | Extract only each QR's note; show it read-only in that plan's Admin preview and Viewer dialog. Do not hardcode or cross-map notes. The fixed displayed amount remains configured at 1,800,000 VND even if payloads contain a different amount; do not decode/use amount, recipient, bank, or account data. |
| Unreadable/ambiguous QR note | QR payload with no unambiguous transfer note | Show actionable correction feedback and reject publishing; existing active image/note remain unchanged. If no active QR exists, leave the plan unavailable. This is the PM fail-safe recommendation. |
| Order debt semantics | Paid-status Shopee order without allocation; deleted/cancelled order; allocations; positive/negative ledger adjustments | Match documented outstanding formula; paid-on-Shopee does not imply debt-settled; deleted/cancelled orders excluded; allocation and adjustment signs are applied correctly |

### Implementation evidence checklist

| Check | Status | Evidence / scope |
|---|---|---|
| Supplied installment QR PNG decoded in Chromium and note shown | Passed; single-image spot-check | Displayed exact note `be Lin tra gop s25u`. Confirms only this image/flow; not destination, amount, or payment validity. |
| Focused Viewer/Admin QR UI | Passed 24/24 (`b41abc7`) | Synthetic distinct-note fixtures, plan association, Admin upload/preview, Viewer display, failed-save preservation, and rejection of unreadable/no-note images. Mocked Supabase calls. |
| QR note parser unit coverage | Passed 7/7 (`b41abc7`) | TLV note extraction, missing note, malformed payload, and unreadable image. |
| Fixed QR amount remains configured at 1,800,000 VND, independent of payload | Pending explicit focused assertion | Existing passing scope does not prove all encoded amount variants; ensure amount remains configuration-only. |
| Add Order success/error toast, filter visibility, date/amount behavior | Passed 9/9 focused UI checks (`b41abc7`) | Exact right-side toast copy, immediate visibility under old search/status filters, target-cycle totals, sort preservation, whole-VND request, `Ngày Giao`, and no orphan on cycle-insert failure. Mocked browser/API; history semantics not proven by mocks. |
| Scoped local API security verifier | Passed (`b41abc7` evidence) | Partial local API probes including role denial and Admin invalid-path validation; no row or Storage writes. Not full live RLS/Storage or hosted coverage. |
| Full E2E regression | Pending rerun | Baseline was 440 passed, 20 failed, 8 skipped; full run has not been rerun after focused fixes. |
| Physical-device / bank-app / hosted gates | Pending | Maintain evidence separately; focused suites, local probes, and one PNG spot-check do not satisfy these gates. |

### Add Order acceptance checks

- Add/Edit date control is labeled **Ngày Giao**, but retains the existing `placed_at` meaning and billing-cycle assignments; historical cycle boundaries (including 20th/21st) do not shift. Orders and Reports keep the neutral date label **Ngày**. A separate physical delivery timestamp is out of scope.
- While editing amount, show a plain digit string without live thousands separators; reject invalid/non-positive values inline and keep the dialog open for client-side validation.
- On server-confirmed success, close the dialog, show a small right-side toast exactly **“Vừa thêm 1 đơn hàng mới”**, and make the new row immediately visible with refreshed totals without F5. Verify prior search/status/cycle filters cannot hide it; recommended behavior is clear search/status and select the created order's cycle while preserving unrelated sort preferences. Focused mock coverage passed 9/9; re-run after integration changes and keep full regression pending.
- On backend insert error, close the dialog and show a right-side toast exactly **“Thêm đơn hàng không thành công, vui lòng thử lại.”** Assert no phantom row/totals change. Client validation errors remain inline and keep the dialog open. The focused suite covers 4xx insert and cycle-insert failures; transport abort during cycle lookup remains unverified.

## Proposed mocked UI checks

### Summary, navigation, and state coverage

- Viewer sees Shopee debt separately from every installment plan's balance and matching payment action; installment details render one separate card and QR action for each plan. Admin sees existing management workflows and per-plan QR upload.
- Order and installment debts never combine. Neither QR action writes payments, allocations, installment contributions, or settlement state.
- Loading reserves card/QR dimensions; verify no first-screen layout shift after data arrives. Cover loaded, loading, error, no-plan, missing QR, zero, and unavailable states. Do not invent a pending-review state for Admin QR replacement.
- Each detail destination remains discoverable; direct query tabs, refresh, Back/Forward, and Viewer guards for Admin-only tabs retain current behavior after shell changes.
- Summary labels/copy follow the product decisions recorded in V020-01.

### Viewport assertions

For a valid Shopee QR and one or more configured installment plan QR fixtures with positive balances, after the loaded state:

| CSS viewport | Proposed assertion |
|---|---|
| 320 × 568 | Shopee summary and the first available installment plan card/action remain readable without horizontal overflow, clipping, or overlap. |
| 384 × 854 | Same summary/readability assertions; all visible actions remain usable. |
| 390 × 844 | Same summary/readability assertions; all visible actions remain usable. |
| 1366 × 768 | Shopee summary and per-plan cards form a balanced layout; details do not crowd balances. |
| 2560 × 1440 | Content retains a readable max-width and does not stretch into an impractical line length |

Repeat first-viewport checks after loading settles, not only against mocked skeletons. Test 1,800,000, 1,799,999, 1, zero, missing-plan, ambiguous mapping, and missing QR separately. At `1,799,999` and `1`, confirm the fixed `1,800,000` QR remains available, both values and the pre-handoff overage warning are visible; at exactly `1,800,000` no overage warning appears; at zero, no QR action appears. Confirm the contribution RPC still rejects an amount above remaining. Use the exact project viewport and portrait/landscape QR fixtures to check aspect-ratio preservation.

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

For denied anonymous/viewer upload attempts, assert the configured image+plan association is unchanged. For Admin upload, assert the original QR image is attached only to the selected plan and the fixed displayed amount remains 1,800,000 VND; only the transfer note is decoded, displayed read-only, and associated with that plan. Preserve prior files according to the no-hard-delete policy. Verify private Storage objects cannot be read by unauthorized users. Check Viewer cannot mutate payment, installment, order, ledger, or profile records beyond documented read/profile contract.

## Proposed release evidence and exit criteria

- Record test commit/branch, exact command, browser/channel, viewport, result count, and links to artifacts.
- Keep mocked, local-live, hosted, production-read-only, and physical evidence in separate sections; explicitly state untested layers.
- QA does not mark green until each approved V020 acceptance rule has an observable assertion or a documented manual gate, all P0/P1 findings are resolved, and integrated tests are rerun after merge.
- Tech Lead maps remaining proposed scenarios to the official test plan and assigns new test-only changes to `test/v020-viewer-ux`; this file is not a release sign-off.
