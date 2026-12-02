# ShopeeLin v0.2.0 — Viewer UX refresh

Status: Planning
Planning date: 2026-11-23
Product scope: Viewer-first experience; Admin workflows and authorization remain intact.

## Goal

Make the first screen useful to Bé Lin without navigation: show current Shopee order debt and installment plan balances separately. Every installment plan has its own payment QR, paired by stable plan record ID; never attach a QR to the wrong plan or treat its display name as an identifier. Keep order, installment, and report details available below the summary or through clear secondary links. Improve visual polish with restrained motion and a less empty layout.

The first viewport should answer: **How much Shopee debt remains? What is left on each installment plan? Which QR action belongs to each plan?** Keep the amounts separate, keep details one tap away, and do not fill whitespace with charts, activity feeds, or decorative data.

The user requested work in this order: (1) simplify the Viewer UI, (2) redesign the debt overview based on the attached two-card sketch, and (3) add animation and visual interest. Optional features come after these goals.

## Current product baseline

- The app currently has shared primary tabs for Overview, Orders, Installments, and Reports; Admin also has Accounts and Payment Settings.
- Overview already calculates Shopee outstanding and installment remaining separately. It currently emphasizes one Shopee balance card and renders installments as a plain metric without a Viewer payment action.
- The current Overview calculates installment remaining by aggregating `plans` (plural). Do not assume there is only one plan. Pair each plan's amount and QR via its stable row ID, never by model/name matching.
- Viewer can read orders, balances, reports, installments, and payment details; Viewer has no write authority. Supabase RLS/RPC remains the authorization boundary.
- Shopee QR settings and installment payments are distinct concepts. Showing a QR or pressing a payment CTA must never record a payment or imply bank reconciliation.
- Tab selection is encoded in the `tab` query parameter, so refresh and browser history can restore the view. GitHub Pages does not provide an SPA path fallback.
- Existing product-polish backlog already calls for motion, visual consistency, reduced-motion behavior, and desktop/mobile review. v0.2.0 should absorb and complete those related items rather than duplicate them.

## Team review and recommendation

The UX, visual design, and QA reviews recommend a **Viewer-only simplified overview**:

1. Put the Shopee debt card and separate installment plan cards at the top. Show a clearly formatted whole-VND balance and corresponding QR action for each available plan.
2. Shopee debt uses the ordinary Shopee QR; each installment card uses only the QR attached to that plan record. Do not combine the balances or reuse the wrong QR.
3. Move detail discovery below the balances. Use short sections and links such as “Xem đơn hàng”, “Xem trả góp”, and “Xem báo cáo”; do not duplicate entire tables on the overview.
4. Simplify Viewer navigation and its mobile shell so navigation/profile controls do not push the balances below the opening view. Keep Orders, Installments, and Reports one clear action away; preserve deep links, refresh, Back/Forward, and Admin navigation/workflows.
5. Follow the sketch on wide screens with balanced cards. Stack them on narrow screens so labels, amounts, and buttons remain aligned and usable.

This keeps the first screen focused on the action Bé Lin described while preserving access to history and reports. It avoids the risk of removing useful features simply to reduce visible tabs.

### Confirmed facts vs planning assumptions

- **Confirmed by existing product rules:** Overview is the default tab; Viewer is read-only; Shopee and installment debts are separate; Viewer may open orders/installments/reports; Admin navigation and RLS/RPC authorization remain in place.
- **Confirmed product decision:** simplify Viewer navigation to a compact Overview plus a clearly labeled “Xem chi tiết” area linking to Orders, Installments, and Reports. Keep Admin navigation intact. On mobile, use a compact account menu so profile controls do not push balances below the first viewport.
- **v0.1.3 installment QR baseline (confirmed by release source audit):** `payment_settings.installment_qr_image_path` already stores a separate installment QR image path. Admin uploads to the private `payment-qr` bucket and `update_installment_payment_settings(path)` immediately switches the singleton path. It is global and has no plan binding; authenticated users can read stored QR objects. Do not describe QR image upload as net-new. Preserve the singleton path for compatibility, but do not auto-map it to a plan. The release source audit did not verify live database rows.
- **Confirmed product decision:** there is exactly one Admin. Admin uploads and publishes installment QR replacements immediately; no second-Admin approval workflow is needed. Preserve atomic consistency between image and fixed metadata, using a transaction or atomic pointer switch if technically required.
- **Confirmed product decision:** each installment plan has its own QR, bound directly to that plan's record/ID, not to a device/model name or display-name substring. Render each plan with its own remaining balance and matching QR action. Keep plans, balances, and QR assets separate; never aggregate them beside one plan's QR or route one plan's CTA to another plan's QR. A device/model label is display text only, not a canonical selector.
- **Confirmed QR amount:** each installment plan's QR transfer amount is fixed at 1,800,000 VND, even when its positive remaining balance is lower; show fixed QR amount and plan balance separately. The app does not decode or verify QR payload/destination.
- **PM implementation recommendation (not an additional customer-confirmed business rule):** do not hardcode or display the S25U transfer note for every plan. Admin uploads each plan's original QR image, which retains its embedded transfer information. Omit a separate external note line by default because the app cannot decode it and Admin uploads only the QR image. Preserve the image as-is; do not crop, re-encode, or claim the embedded note was verified.
- **Confirmed product decision:** the fixed 1,800,000 VND QR remains available even when that plan's positive remaining balance is lower. Show “Số tiền theo QR: 1.800.000 đ” separately from “Còn lại” so the difference is visible. This can result in a transfer greater than the outstanding balance; do not imply that the app reconciles or automatically credits any excess, and do not change the QR amount to match the balance.
- **Confirmed overage handling:** do not change the existing Admin installment-payment RPC or its financial guard; it continues to reject recorded contributions above the plan's remaining amount. If the fixed 1,800,000 VND QR exceeds a positive plan balance, warn the Viewer before handing off/opening the QR for transfer and show both amounts. The warning informs the Viewer to check the transfer amount; it does not block the fixed QR. The app does not record, reconcile, or credit any excess transfer automatically.
- At zero remaining, show “Đã góp đủ” and no QR action. A missing plan QR has an explicit unavailable state, never a successful/payment-ready appearance.
- **P0 product/data contract:** support multiple installment plans with a separate QR per plan. Bind each QR to its installment plan record/`plan_id`, not a device/model label. Enforce one QR path per plan association and fail safely if a plan has no configured QR. Never aggregate balances beside a single plan QR or select a plan by display name.

## Proposed information architecture

### Viewer

- **Overview / Thanh toán** is the default landing screen.
- First viewport: the Shopee debt card and distinct installment plan balances with matching per-plan payment actions. Never label an all-plans total as one plan's balance or show one plan's QR beside another plan's debt. Use a compact mobile header/profile control; keep account/profile/sign-out actions available without a tall profile panel above the content.
- Below the first viewport: current-cycle context and, only if useful after usability review, concise order/installment context with links to full details. Do not add a chart or activity feed just to occupy space.
- Secondary destinations remain available through a clearly labeled “Xem chi tiết” area with explicit Orders, Installments, and Reports links. Profile/sign-out remain available from the compact account control.
- Direct query-tab links remain valid. A Viewer opening an Admin-only query tab is routed to Overview as today.

### Admin

- Retain existing Overview, Orders, Installments, Reports, Accounts, and Payment Settings access and write affordances.
- Do not alter database authorization or financial workflows as part of a visual-only change.

## Design direction

- **Desktop:** two balanced cards in a two-column row, matching the attached sketch’s hierarchy. Keep enough whitespace for legibility while adding only useful context.
- **Mobile:** cards stack vertically; amount and CTA must not collide or wrap awkwardly. At 320×568, 384×854, and 390×844, the loaded Overview keeps the Shopee summary and installment plan balances/actions legible without overlap or horizontal scrolling. Installment details show a separate card/QR per plan. Test missing-QR and zero-balance states separately. When remaining is positive but below 1,800,000 VND, the fixed QR remains available and both fixed QR amount and remaining balance are legible.
- Use existing Shopee orange and neutral design tokens, consistent type scale, border radius, and spacing. Prefer clear labels and stable amount alignment over decoration.
- Add subtle entrance/section transitions and immediate CTA press/focus feedback. Avoid count-up effects on money, animated layout dimensions, decorative motion that competes with amounts, or any delay before an action works.
- Honor `prefers-reduced-motion`; reduced-motion mode removes nonessential motion. Reserve image and card dimensions before data arrives to prevent layout shift.
- Include explicit loading, empty, and error states. A missing QR must not silently appear as a successful payment-ready state.
- When QR is opened on the same phone, offer **Tải ảnh QR** and, where supported, **Chia sẻ QR** using the original image. Explain that the user may choose the image in a bank app if that bank supports it, or open ShopeeLin on another device and scan. Do not promise all banking apps support image import. Show Share only in a secure context when file sharing is supported. If sharing is cancelled, keep the QR dialog open without starting a download; if sharing is unsupported, keep download available. If loading/downloading fails due to an expired signed URL or CORS/network error, allow retry and a clear “Mở ảnh QR” fallback; never leave a blank tab.

## Payment and amount semantics

- The current `outstanding` selector is `max(0, active order amounts − allocations on those orders + ledger adjustments)`, where active excludes cancelled and soft-deleted orders. It does not filter on order status `unpaid`: `paid` in the product means the order was completed on Shopee, not necessarily that the debt was settled in ShopeeLin. Preserve this meaning unless a separate ledger audit approves a change. Avoid the inaccurate helper “Cập nhật từ các đơn chưa thanh toán”; a candidate is “Sau các khoản thanh toán và điều chỉnh đã ghi nhận.” QA must include paid-status order without allocation, cancelled/deleted order, allocated amount, and ledger adjustment sign cases.
- Installment remaining is calculated independently for each plan from its total minus recorded contributions. Never add it to Shopee debt or a Shopee payment amount; do not aggregate several plans beside a single QR.
- Each CTA only opens its relevant QR/payment instructions. Neither CTA creates a ledger entry or marks a debt paid.
- Each plan's original installment QR is preserved. The QR amount is fixed at 1,800,000 VND; show it separately from that plan's remaining balance. When the fixed QR amount is greater than a positive remaining balance, show a clear Viewer warning before QR handoff/transfer; at an equal or greater balance, do not show the overage warning. As a PM implementation recommendation, omit a separate note line because the app does not decode the image and the note may differ per plan. Do not hardcode the S25U note on other plans. With one Admin, per-plan uploads publish immediately; no pending-review flow is planned. Preserve image/plan association atomically so a failed update leaves the prior image in place.
- Keep Admin’s existing Shopee payment settings separate from installment QR configuration. v0.1.3's singleton installment QR remains for compatibility, but v0.2.0 adds a separate path on each installment plan. Do not copy the legacy singleton QR to an arbitrary plan; there is no safe mapping without Admin selection. Do not alter the existing Shopee QR contract.

## Task breakdown

Each task starts **Planned**; owners below are roles, not assigned team members. **Implemented** means the code is present in the current candidate, not that release verification is complete. Keep engineering status separate from evidence artifacts; replace each Pending evidence cell with a report, review, screenshot, or run link when work completes. Keep `src/App.tsx` and global `src/styles.css` under one integration owner by default. Build isolated components first, then integrate sequentially. QA owns `test/v020-viewer-ux` and test-plan files only. Feature work belongs on separate `feature/...` branches; integrate to `main`; production release work must use an immutable `release/v0.2.0` branch.

| ID | Priority | Work item | Status | Suggested owner | Dependencies | Acceptance criteria | Evidence artifact/status |
|---|---|---|---|---|---|---|---|
| V020-01 | P0 | Record Viewer navigation, plan identity, amount semantics, and QR configuration decisions | Complete | PO records; PM owns final decisions; Tech Lead defines technical contract | None | Record compact Viewer Overview + “Xem chi tiết”; exactly one Admin with immediate upload/publish; each installment plan record owns its own QR; fixed 1,800,000 VND QR remains available for any positive balance, including balances below that amount; when fixed amount exceeds remaining, warn Viewer before QR handoff/transfer and ask them to check both amounts; preserve the RPC guard that rejects recording a contribution above remaining; zero balance has no CTA. No automatic excess recording/reconciliation. Existing debt formula remains unchanged. | [Decisions](decisions.md#2026-12-02--v020-viewer-shell-and-per-plan-installment-qr); [planning](planning-v0.2.0.md) |
| V020-02 | P0 | Define per-plan balance selectors and explicit UI states | Implemented | Frontend owner; QA owns independent fixtures/assertions | V020-01 | Each plan uses its own stable record ID, remaining balance, QR, and payment action. Never use display-name matching or `plans.reduce()` beside a plan QR. Keep Shopee debt separate; cover loading/error/empty/missing-QR/zero states. | Viewer state/plan-ID handling is in the integrated candidate (`081c04c`, `6f01006`, `a9125c6`); focused mocked Viewer QR suite passed 18/18 and `pnpm build` passed (QA-reported). Full-suite status is tracked under V020-05e/V020-10/V020-11. |
| V020-03 | P0 | Build isolated Viewer summary and debt-card components | Implemented | Frontend component owner; no `App.tsx` or global CSS edits | V020-01, V020-02 | Build prop-driven responsive header/summary/card components with a Shopee card and distinct per-plan balances/actions. Reserve loading dimensions and support unavailable/zero states. Independently review before route-level integration. | `DebtSummaryGrid`/`DebtSummaryCard` and responsive Viewer overview are in `3cb682e`; focused mocked Viewer QR suite passed 18/18 and build passed (QA-reported). |
| V020-04 | P0 | Build isolated Shopee QR dialog component | Implemented | Frontend component owner; no `App.tsx` edits | V020-01 | Shopee QR dialog accepts configured image/note, dismisses cleanly, and never writes payment/settlement records. Missing asset has an explicit unavailable state. Expose a stable prop contract to integration owner. | Shopee QR dialog shell is in `c944566` and integrated in the current candidate; focused mocked Viewer QR suite passed 18/18 (QA-reported). |
| V020-05b | P0 | Add per-plan QR storage and Admin-only update RPC | In progress | Backend Engineer; Database/Security independently reviews | V020-01 | Each `plan_id` maps to one unique QR path. Admin publishes immediately; no second-review state. Preserve prior objects. Viewer/anon cannot write; unauthorized writes leave associations unchanged. No QR decoding/validity claim. Do not auto-assign the legacy singleton QR. | Backend implementation is integrated (`92f1a8c`); branch-local migration/API/duplicate-path checks and independent DB/Security review were reported passed. Integrated local-live migration/RLS/RPC/Storage rerun remains pending; do not treat mocked checks as backend validation. See [verification SQL](../supabase/verification/per_installment_plan_payment_qr_security.sql). |
| V020-05c | P0 | Build isolated installment QR dialog component | Implemented | Frontend component owner; no `App.tsx` edits | V020-02, V020-05b | Resolve the QR using the selected plan record/ID, never a device/model name. Display fixed 1,800,000 VND separately from that plan's remaining balance. For any positive balance, including below 1,800,000 VND, the fixed QR action remains available. If the fixed QR amount exceeds the balance, show a clear warning before QR handoff/transfer with both amounts; do not block the QR. At zero show “Đã góp đủ” and no QR action. Missing plan or missing QR is not payment-ready. Preserve the original image and do not display a separate note by default; do not claim excess is auto-reconciled or QR decoded. Keep the RPC guard unchanged. | Per-plan retrieval, retry, malformed URL handling, and warning are in `081c04c`, `6f01006`, and `a9125c6`; focused mocked Viewer QR suite passed 18/18 and build passed (QA-reported). |
| V020-05d | P0 | Add Admin per-plan QR upload to installment management | Implemented | Frontend component owner; no `App.tsx` edits | V020-01, V020-05b | Admin selects a specific plan, uploads its original QR image, and publishes it immediately for that plan. Keep the ordinary Shopee QR settings separate. Fixed QR amount is shown read-only as 1,800,000 VND; no separate transfer-note field is required by default. Never claim QR decoding/validation. | Admin per-plan selection/upload UI and plan-ID RPC binding are present in the candidate (`3cb682e`); focused mocked Admin/Viewer QR suite passed 18/18 (QA-reported). Live upload/Storage policy verification remains under V020-05b/V020-11. |
| V020-06 | P0 | Support same-phone QR use | In progress | Frontend component owner; integration owner wires into dialogs | V020-04, V020-05c | Download original QR image; show file sharing only when secure context and file-share capability checks pass. Cancellation keeps dialog open without auto-download; unsupported share leaves download. Failed fetch offers retry and full-image fallback, never blank tab. Explain bank-app image import depends on bank. No crop/re-encode, transfer, or ledger mutation. Separate browser-mock and physical-device/bank-app evidence. | Browser download/share/fallback branches are implemented and covered by focused mocked QR checks (18/18 QA-reported); actual phone and bank-app image-import verification remains pending. |
| V020-05e | P0 | Integrate Viewer shell, debt cards, and QR flows | In progress | One Frontend integration owner for `src/App.tsx` and global styles | V020-02, V020-03, V020-04, V020-05b–d, V020-06 | Each plan card keeps its own matching QR and remaining balance. At 320×568, 384×854, and 390×844, first-screen amounts/actions are readable without overlap or horizontal overflow. Check loading shift. At 1366×768 and 2560×1440 retain balanced cards and max-width. Verify multiple plans do not cross-map; missing QR and zero states are clear; positive balances below 1.8m retain fixed QR amount and show both values. Admin shell remains intact. | Integrated candidate focused mocked Viewer/Admin E2E passed 18/18 and `pnpm build` passed (QA-reported). Full E2E is still partial/ongoing with stale failures; fix/update stale assertions and rerun integrated regression before completion. |
| V020-07 | P1 | Preserve compact detail discovery and tab/query behavior | Implemented | Frontend integration owner | V020-05e | Add visible “Xem chi tiết” links for Orders, Installments, Reports; preserve query URLs, refresh, Back/Forward, Viewer Admin-tab guards. No duplicate tables on Overview. | “Xem chi tiết” links and compact Viewer navigation are integrated in `3cb682e`; covered by the focused mocked Viewer suite (18/18 QA-reported). Full integrated regression remains pending under V020-05e. |
| V020-08 | P1 | Add concise progressive details below balances | Implemented | Frontend component owner | V020-02, V020-07 | Show current-cycle context and at most one concise teaser for recent orders/installment progress; empty/populated states work; no chart/feed filler. Every plan remains separate from other plans' balances/QRs. | Overview includes current-cycle context and detail affordances in `3cb682e`; focused mocked Viewer suite passed 18/18 (QA-reported). No unrequested teaser feed was added. |
| V020-09 | P1 | Complete visual consistency and motion backlog | In progress | Frontend owner after layout freeze + QA | V020-05e, V020-07 | Shared spacing/type/color/states are consistent; opacity/transform/button transitions 120–180 ms; no money/count or layout-dimension animation; actions are immediate; reduced-motion removes nonessential motion; no layout shift. | Initial card/dialog transitions and reduced-motion rules are implemented in the candidate; focused motion/reduced-motion assertions are included in the 18/18 mocked run (QA-reported). Full design/accessibility review and regression remain pending. |
| V020-10 | P1 | Accessibility and interaction review | In progress | QA | V020-03, V020-04, V020-05b–e, V020-06 through V020-09 | Review keyboard/focus, CTA names, touch targets, contrast, reduced motion, 320/360/390/768/1024/1366/2560 viewports, and QR fallback. Capture evidence and findings by severity. | Focused mocked QR/accessibility cases passed within 18/18 and build passed (QA-reported); full E2E remains partial with stale failures. Final viewport/device review remains pending; see V020-05e/V020-11. |
| V020-11 | P1 | Role, data, and regression verification | In progress | QA + Database/Security reviewer | V020-02 through V020-09, including V020-05b–e | Verify role matrix below; assert each plan record maps only to its unique image and fixed amount; Admin publishes immediately. Unauthorized writes fail without changing associations; old files follow retention policy. Test QR display as a static image without implying decode/destination validation. Verify debt semantics and ledger signs. Use at least two plans with distinct balances/QRs and assert no cross-mapping. Confirm duplicate QR assignment is rejected. Cover balances 1,800,000, 1,799,999, 1, 0; for every positive balance show fixed 1,800,000 QR and actual remaining balance; warn before QR handoff/transfer only when fixed amount exceeds remaining; zero has no QR. Assert RPC still rejects contribution above remaining. The warning must not imply automatic recording, reconciliation, or excess credit. Distinguish mocked, local-live, physical-device, and hosted evidence. | Focused mocked suite passed 18/18 and build passed (QA-reported); full suite remains partial with stale failures. Integrated local-live DB/RLS/RPC/Storage verification and physical-device/bank-app check are still pending. Do not mark release ready until integrated regression and required live/manual gates are resolved. |
| V020-12 | P1 | Release readiness and production smoke | Planned | Tech Lead + QA | All P0/P1 tasks | Record build/focused/full E2E and viewport/browser matrix; update coverage/spec/decision/changelog; attach RLS/API and per-plan QR association evidence; no unresolved P0/P1. Production deploy/smoke requires separate explicit PM decision and user authorization; planning/development approval is not deployment authorization. | Pending; add release evidence only after separate authorization |
### Installment QR access and state matrix

V020-11 must verify these permissions through direct API/RLS/Storage calls, not just hidden UI controls:

| Actor | Read configured plan QR | Upload/replace per-plan QR |
|---|---|---|
| Anonymous | Denied | Denied |
| Viewer | Allowed for configured plan only | Denied |
| Admin | Allowed | Allowed; publishes immediately for the selected plan |

Unauthenticated/unauthorized upload or replacement attempts must fail and leave the active image+metadata unchanged. Private QR objects must not be readable by unauthorized users.

P0 items define the core experience. P1 items complete detail discovery, visual polish, accessibility, and release quality. Do not begin optional work until P0 is accepted.

### Parallel work and file ownership

Agents sharing the same branch and worktree must not edit one file concurrently: switching branches in a shared checkout changes the same working tree, so separate branch names do not isolate edits. Different branches may edit the same file concurrently only in isolated Git worktrees with agreed file/hunk ownership and integration order; still review textual and semantic conflicts and retest after integration. Keep a single integration owner for shared files by default. After V020-01 defines contracts:

1. A single Viewer-shell integration owner handles `src/App.tsx`, shell/navigation wiring, global styles, and the assembled first viewport on `feature/v020-viewer-overview`.
2. A UI component agent may implement isolated card/QR dialog files and component-scoped styles in its own feature branch, with no edits to `App.tsx` or global `styles.css`; the integration owner wires these in after review.
3. Backend owns the confirmed per-plan QR schema/API/Storage extension on a feature branch; Database/Security reviews it independently on a separate branch/worktree. Preserve the v0.1.3 singleton QR for compatibility, but do not copy it to a plan or reuse it as the per-plan mapping. Keep the Shopee QR contract unchanged.
4. QA owns `test/v020-viewer-ux`, limited to E2E fixtures/specs and `docs/test-plan.md`. Start from the confirmed UI/data contract; rebase after component integration and verify tests prove user-visible behavior rather than CSS internals.
5. Merge in DAG order: decision/data contract → backend QR/plan identity implementation + independent security review → isolated Viewer/Admin components → final shell integration → QA/release gate. The Tech Lead reviews each diff, resolves textual/semantic conflicts, and requires relevant retests after integration.

## Optional feature discussion

These are candidates only, not v0.2.0 commitments. Team review recommends deferring new feeds/charts until the core screen is proven; useful whitespace should come from hierarchy and short cycle context, not decorative data:

- **P2 — Cycle spending summary / previous-cycle comparison:** Reuse report/cycle data to answer “kỳ này đã mua bao nhiêu?” Keep purchase total, current Shopee debt, and payments visibly distinct.
- **P2 — Payment reminder date/preferences:** Consider only after Bé Lin confirms a useful schedule; notifications need consent and backend scope.

Defer gamification, charts that repeat report data, bank API/automatic verification, and receipt upload. They add scope or could imply automatic reconciliation that the product does not currently provide.

## Risks and release gates

- **Navigation discoverability:** fewer tabs can hide reports/details; verify all remain findable and direct query links still work.
- **Wrong QR:** separate buttons must map to separate QR assets and explanatory copy; test this independently for Viewer and Admin.
- **Per-plan QR association:** replacement must update only the selected plan's original image; continue showing the fixed 1,800,000 VND amount separately from its balance. Do not carry an external note from another image or imply that embedded QR information was decoded.
- **Potential excess transfer (confirmed handling):** when positive remaining is below the fixed 1,800,000 VND QR amount, warn the Viewer before QR handoff/transfer and show both values. The warning does not block the fixed QR. The existing RPC continues to reject recorded contributions above remaining. Do not alter the QR amount or imply the app records, reconciles, or credits an excess transfer.
- **Misleading balances:** never merge debt types, include deleted/cancelled orders, or imply that displaying/scanning a QR settles a ledger entry.
- **Authorization:** Viewer visibility is not authorization. Any new persistence or upload path needs database RLS/Storage policy review and direct API denial evidence.
- **Evidence quality:** mocked Playwright is useful for presentation and interaction but does not prove live Auth, RLS, Storage, or financial ledger behavior. Report each evidence type separately.
- **Responsive and motion quality:** test narrow layouts and reduced-motion before release; desktop screenshots alone are insufficient.
- **Same-device QR usability:** a phone cannot point its camera at its own screen. Validate save/share on an Android and/or iOS device if available, but stop before a real transfer; mocked download tests do not prove a banking app can import the image.

## Success criteria

1. At 320×568, 384×854, and 390×844 loaded CSS viewports, Bé Lin sees both outstanding amounts and all currently available matching QR actions without scrolling; initial loading does not shift them below the fold. Physical-device behavior is a separate check.
2. Orders, installment history, and reports remain easy to find and work through direct links, refresh, and browser history.
3. Admin’s current management capabilities remain intact and Viewer remains read-only at the database boundary.
4. The overview has no overlap, clipping, or surprising layout shift on agreed mobile and desktop widths; motion respects reduced-motion and never blocks actions.
5. Release evidence separates mock, local-live, and production checks and contains no unresolved P0/P1 defects.
