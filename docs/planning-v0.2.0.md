# ShopeeLin v0.2.0 — Viewer UX refresh

Status: Planning
Planning date: 2026-11-23
Product scope: Viewer-first experience; Admin workflows and authorization remain intact.

## Goal

Make the first screen useful to Bé Lin without navigation: show the current Shopee order debt and the S25 Ultra installment balance as two distinct amounts, each with its own payment action. The S25 Ultra balance must be plan-specific and must match the installment QR; never pair a fixed S25 Ultra QR with an aggregate balance that includes other plans. Keep order, installment, and report details available below the summary or through clear secondary links. Improve visual polish with restrained motion and a less empty layout.

The first viewport should answer only three questions: **How much Shopee debt remains? How much remains on the S25 Ultra plan? Which QR action applies to each?** Keep the amounts separate, keep details one tap away, and do not fill whitespace with charts, activity feeds, or decorative data.

The user requested work in this order: (1) simplify the Viewer UI, (2) redesign the debt overview based on the attached two-card sketch, and (3) add animation and visual interest. Optional features come after these goals.

## Current product baseline

- The app currently has shared primary tabs for Overview, Orders, Installments, and Reports; Admin also has Accounts and Payment Settings.
- Overview already calculates Shopee outstanding and installment remaining separately. It currently emphasizes one Shopee balance card and renders installments as a plain metric without a Viewer payment action.
- The current Overview calculates installment remaining by aggregating `plans` (plural). Do not assume there is only one plan because current data may show one. The requested fixed QR is specifically for S25 Ultra and must be bound to that plan's remaining balance via stable plan identity/purpose, not a display-name substring.
- Viewer can read orders, balances, reports, installments, and payment details; Viewer has no write authority. Supabase RLS/RPC remains the authorization boundary.
- Shopee QR settings and S25 Ultra installment payments are distinct concepts. Showing a QR or pressing a payment CTA must never record a payment or imply bank reconciliation.
- Tab selection is encoded in the `tab` query parameter, so refresh and browser history can restore the view. GitHub Pages does not provide an SPA path fallback.
- Existing product-polish backlog already calls for motion, visual consistency, reduced-motion behavior, and desktop/mobile review. v0.2.0 should absorb and complete those related items rather than duplicate them.

## Team review and recommendation

The UX, visual design, and QA reviews recommend a **Viewer-only simplified overview**:

1. Put two equally prominent balance cards at the top: “Dư nợ Shopee” and “Còn trả góp S25 Ultra”. Show a clearly formatted whole-VND amount and one separate CTA on each card.
2. Make the two payment actions open the correct payment image/flow: Shopee debt uses the ordinary Shopee QR; installment debt uses the installment-specific QR. Do not combine the balances or reuse the wrong QR.
3. Move detail discovery below the balances. Use short sections and links such as “Xem đơn hàng”, “Xem trả góp”, and “Xem báo cáo”; do not duplicate entire tables on the overview.
4. Simplify Viewer navigation and its mobile shell so navigation/profile controls do not push the balances below the opening view. Keep Orders, Installments, and Reports one clear action away; preserve deep links, refresh, Back/Forward, and Admin navigation/workflows.
5. Follow the sketch on wide screens with two side-by-side cards. Stack them on narrow screens so labels, amounts, and buttons remain aligned and usable.

This keeps the first screen focused on the action Bé Lin described while preserving access to history and reports. It avoids the risk of removing useful features simply to reduce visible tabs.

### Confirmed facts vs planning assumptions

- **Confirmed by existing product rules:** Overview is the default tab; Viewer is read-only; Shopee and installment debts are separate; Viewer may open orders/installments/reports; Admin navigation and RLS/RPC authorization remain in place.
- **Confirmed product decision:** simplify Viewer navigation to a compact Overview plus a clearly labeled “Xem chi tiết” area linking to Orders, Installments, and Reports. Keep Admin navigation intact. On mobile, use a compact account menu so profile controls do not push balances below the first viewport.
- **v0.1.3 installment QR baseline (confirmed by release source audit):** `payment_settings.installment_qr_image_path` already stores a separate installment QR image path. Admin uploads to the private `payment-qr` bucket and `update_installment_payment_settings(path)` immediately switches the singleton path. The current model has no pending/approved revisions, version/hash history, or plan binding; authenticated users can read stored QR objects. Do not describe QR upload/configuration as a net-new feature. Any approval workflow, immutable revision metadata, or stricter pending-object access is a proposed extension that depends on V020-01 and an audit of hosted state. The release source audit did not verify the live database schema or current stored rows.
- **Confirmed product decision:** there is exactly one Admin. Admin uploads and publishes installment QR replacements immediately; no second-Admin approval workflow is needed. Preserve atomic consistency between image and fixed metadata, using a transaction or atomic pointer switch if technically required.
- **Confirmed product decision:** each installment plan has its own QR, bound directly to that plan's record/ID, not to a device/model name or display-name substring. In the Viewer installment details, render one distinct card per plan with that plan's remaining balance and matching QR action. Keep plans, balances, and QR assets separate; never aggregate them or route one plan's CTA to another plan's QR. The Overview's S25 Ultra summary links to the S25 Ultra plan card/details.
- **Confirmed QR amount:** each installment plan's QR transfer amount is fixed at 1,800,000 VND, even when its positive remaining balance is lower; show fixed QR amount and plan balance separately. The app does not decode or verify QR payload/destination.
- **PM implementation recommendation (not an additional customer-confirmed business rule):** do not hardcode or display the S25U transfer note for every plan. Admin uploads each plan's original QR image, which retains its embedded transfer information. Omit a separate external note line by default because the app cannot decode it and Admin uploads only the QR image. Preserve the image as-is; do not crop, re-encode, or claim the embedded note was verified.
- **Confirmed product decision:** the fixed 1,800,000 VND QR remains available even when that plan's positive remaining balance is lower. Show “Số tiền theo QR: 1.800.000 đ” separately from “Còn lại” so the difference is visible. This can result in a transfer greater than the outstanding balance; do not imply that the app reconciles or automatically credits any excess, and do not change the QR amount to match the balance.
- At zero remaining, show “Đã góp đủ” and no QR action. A missing plan QR has an explicit unavailable state, never a successful/payment-ready appearance.
- **P0 product/data contract:** support multiple installment plans with a separate QR per plan. Bind each QR to its installment plan record/`plan_id`, not a device/model label. Audit duplicate/mis-mapping behavior. Zero plan match means no-plan/no CTA; ambiguous duplicate matches fail closed with integrity error/no CTA. Never aggregate balances or select an arbitrary plan.

## Proposed information architecture

### Viewer

- **Overview / Thanh toán** is the default landing screen.
- First viewport: two separate debt cards and two corresponding payment actions. The installment card is specifically for S25 Ultra; never label an all-plans aggregate as its remaining balance or show the S25 Ultra QR beside another plan's debt. Use a compact mobile header/profile control; keep account/profile/sign-out actions available without a tall profile panel above the content.
- Below the first viewport: current-cycle context and, only if useful after usability review, concise order/installment context with links to full details. Do not add a chart or activity feed just to occupy space.
- Secondary destinations remain available through a clearly labeled “Xem chi tiết” area with explicit Orders, Installments, and Reports links. Profile/sign-out remain available from the compact account control.
- Direct query-tab links remain valid. A Viewer opening an Admin-only query tab is routed to Overview as today.

### Admin

- Retain existing Overview, Orders, Installments, Reports, Accounts, and Payment Settings access and write affordances.
- Do not alter database authorization or financial workflows as part of a visual-only change.

## Design direction

- **Desktop:** two balanced cards in a two-column row, matching the attached sketch’s hierarchy. Keep enough whitespace for legibility while adding only useful context.
- **Mobile:** cards stack vertically; amount and CTA must not collide or wrap awkwardly. With valid Shopee and S25 Ultra QR fixtures at 320×568, 384×854, and 390×844, loaded Overview shows both labels, complete VND amounts, and their QR actions without scrolling. Installment details show a separate card/QR per plan. Test missing-QR and zero-balance states separately. When remaining is positive but below 1,800,000 VND, the fixed QR remains available and both fixed QR amount and remaining balance are legible.
- Use existing Shopee orange and neutral design tokens, consistent type scale, border radius, and spacing. Prefer clear labels and stable amount alignment over decoration.
- Add subtle entrance/section transitions and immediate CTA press/focus feedback. Avoid count-up effects on money, animated layout dimensions, decorative motion that competes with amounts, or any delay before an action works.
- Honor `prefers-reduced-motion`; reduced-motion mode removes nonessential motion. Reserve image and card dimensions before data arrives to prevent layout shift.
- Include explicit loading, empty, and error states. A missing QR must not silently appear as a successful payment-ready state.
- When QR is opened on the same phone, offer **Tải ảnh QR** and, where supported, **Chia sẻ QR** using the original image. Explain that the user may choose the image in a bank app if that bank supports it, or open ShopeeLin on another device and scan. Do not promise all banking apps support image import. Show Share only in a secure context when file sharing is supported. If sharing is cancelled, keep the QR dialog open without starting a download; if sharing is unsupported, keep download available. If loading/downloading fails due to an expired signed URL or CORS/network error, allow retry and a clear “Mở ảnh QR” fallback; never leave a blank tab.

## Payment and amount semantics

- The current `outstanding` selector is `max(0, active order amounts − allocations on those orders + ledger adjustments)`, where active excludes cancelled and soft-deleted orders. It does not filter on order status `unpaid`: `paid` in the product means the order was completed on Shopee, not necessarily that the debt was settled in ShopeeLin. Preserve this meaning unless a separate ledger audit approves a change. Avoid the inaccurate helper “Cập nhật từ các đơn chưa thanh toán”; a candidate is “Sau các khoản thanh toán và điều chỉnh đã ghi nhận.” QA must include paid-status order without allocation, cancelled/deleted order, allocated amount, and ledger adjustment sign cases.
- Installment remaining is calculated independently from installment plan total minus recorded contributions. Never add it to Shopee debt or a Shopee payment amount.
- Each CTA only opens its relevant QR/payment instructions. Neither CTA creates a ledger entry or marks a debt paid.
- The supplied S25U installment QR image is known to carry a fixed amount of 1,800,000 VND, but the app does not decode or validate the payload. Display the fixed amount separately from plan remaining. As a PM implementation recommendation, omit a separate note line and preserve each original uploaded per-plan image; do not hardcode the S25U note on other plans. With one Admin, upload publishes immediately; no pending-review flow is planned. Preserve image/plan association atomically so a failed update leaves the prior image in place.
- Keep Admin’s existing Shopee payment settings separate from installment QR configuration. v0.1.3 already has a separate mutable singleton installment QR path and an Admin upload flow in Payment Settings. Reuse this configuration; extend it only if V020-01 and the baseline/hosted-state audit confirm versioning, approval, or plan binding is required. Do not create a second QR setting or alter the existing Shopee QR contract as a shortcut.

## Task breakdown

Each task starts **Planned**; owners below are roles, not assigned team members. Keep engineering status separate from evidence artifacts; replace each Pending evidence cell with a report, review, screenshot, or run link when work completes. Keep `src/App.tsx` and global `src/styles.css` under one integration owner by default. Build isolated components first, then integrate sequentially. QA owns `test/v020-viewer-ux` and test-plan files only. Feature work belongs on separate `feature/...` branches; integrate to `main`; production release work must use an immutable `release/v0.2.0` branch.

| ID | Priority | Work item | Status | Suggested owner | Dependencies | Acceptance criteria | Evidence artifact/status |
|---|---|---|---|---|---|---|---|
| V020-01 | P0 | Record Viewer navigation, plan identity, amount semantics, and QR configuration decisions | In progress | PO records; PM owns final decisions; Tech Lead defines technical contract | None | Record compact Viewer Overview + “Xem chi tiết”; exactly one Admin with immediate upload/publish; each installment plan record owns its own QR; fixed read-only 1,800,000 VND QR remains available for any positive balance, including balances below 1,800,000 VND; zero balance has no CTA. Explain possible excess transfer neutrally; no automatic reconciliation. Existing debt formula remains unchanged. Update product spec/decisions. | Pending; add decision/spec link on completion |
| V020-05a | P0 | Audit/implement canonical S25 Ultra plan identity | Planned | Backend Engineer implements identity/schema only if missing; Database/Security independently reviews | V020-01 | Audit existing plans, schema, and creation path for stable `plan_id`/purpose. Record stable purpose/identity when plans are created. Zero canonical match yields no-plan/no CTA; duplicate canonical matches fail closed with integrity error/no CTA. Add uniqueness only after auditing existing cardinality/duplicates. Do not include or block on installment QR storage/config work. | Pending; add identity/schema review link on completion |
| V020-02 | P0 | Define/reuse plan-specific balance selectors and explicit UI states | Planned | Frontend owner; QA owns independent fixtures/assertions | V020-01, V020-05a | Show S25 Ultra remaining from stable plan identity, never `plans.reduce()` beside its QR. Zero match yields no-plan/no CTA; duplicate match yields integrity error/no CTA. Verify active/deleted/cancelled/allocation/ledger semantics; keep other plans separate; cover loading/error/empty/zero. | Pending; add selector/fixture link on completion |
| V020-03 | P0 | Build isolated Viewer summary and debt-card components | Planned | Frontend component owner; no `App.tsx` or global CSS edits | V020-01, V020-02 | Build prop-driven responsive header/summary/card components with distinct Shopee and S25 Ultra balances and CTA callbacks. Reserve loading dimensions and support unavailable/disabled/zero states. Independently review before route-level integration. | Pending; add component review link on completion |
| V020-04 | P0 | Build isolated Shopee QR dialog component | Planned | Frontend component owner; no `App.tsx` edits | V020-01 | Shopee QR dialog accepts configured image/note, dismisses cleanly, and never writes payment/settlement records. Missing asset has an explicit unavailable state. Expose a stable prop contract to integration owner. | Pending; add component review link on completion |
| V020-05b | P0 | Audit/implement per-plan QR configuration only if baseline requires it | Planned | Backend Engineer implements; Database/Security independently reviews | V020-01, V020-05a | Audit release/hosted baseline first; each plan maps to its own QR and fixed metadata atomically. Admin publishes immediately as the sole Admin; no second-review state. Preserve old files/history per no-hard-delete policy. Viewer/anon cannot write; unauthorized writes leave active image+metadata unchanged. No QR decoding/validity claim. | Pending; add baseline/hosted audit, API/Storage/RLS and independent review evidence on completion |
| V020-05c | P0 | Build isolated installment QR dialog component | Planned | Frontend component owner; no `App.tsx` edits | V020-02, V020-05b | Resolve the QR using the selected plan record/ID, never a device/model name. Display fixed 1,800,000 VND separately from that plan's remaining balance. For any positive balance, including below 1,800,000 VND, the fixed QR action remains available and the difference is visibly stated; at zero show “Đã góp đủ” and no QR action. Missing/duplicate plan or missing QR is not payment-ready. Preserve the original image and do not display a separate note by default; do not claim excess is auto-reconciled or QR decoded. | Pending; add component/state review link on completion |
| V020-05d | P0 | Extend existing Admin Payment Settings for per-plan QR selection/upload | Planned | Frontend component owner; no `App.tsx` edits | V020-01, V020-05b | Reuse the existing Payment Settings surface. Admin selects an installment plan, uploads that plan's original QR image, and publishes it immediately for that plan. Fixed amount is displayed read-only as 1,800,000 VND; no separate transfer-note field is required by default. No second-Admin approval state. Never claim QR decoding/validation. | Pending; add Admin component/state review link on completion |
| V020-06 | P0 | Support same-phone QR use | Planned | Frontend component owner; integration owner wires into dialogs | V020-04, V020-05c | Download original QR image; show file sharing only when secure context and file-share capability checks pass. Cancellation keeps dialog open without auto-download; unsupported share leaves download. Failed fetch offers retry and full-image fallback, never blank tab. Explain bank-app image import depends on bank. No crop/re-encode, transfer, or ledger mutation. Separate browser-mock and physical-device/bank-app evidence. | Pending; add browser/device link on completion |
| V020-05e | P0 | Integrate Viewer shell, debt cards, and QR flows | Planned | One Frontend integration owner for `src/App.tsx` and global styles | V020-03, V020-04, V020-05c, V020-05d, V020-06 | Wire reviewed components/selectors. With valid Shopee and S25 Ultra QR fixtures and S25U remaining ≥1,800,000, at 320×568, 384×854, and 390×844, both labels, complete values, and CTAs fit the viewport (`top >= 0`, `bottom <= innerHeight`), `scrollY=0`, with no overflow, clipping, or overlap. Check loading-to-loaded layout shift. At 1366×768 and 2560×1440 use balanced two-column cards. Verify zero-match, duplicate-match integrity error, other-plan-only, missing/pending QR, zero, and below-fixed-amount states. Admin shell remains intact; extend its existing Payment Settings section only as required by the approved contract. | Pending; add integration/screenshots/viewport link on completion |
| V020-07 | P1 | Preserve compact detail discovery and tab/query behavior | Planned | Frontend integration owner | V020-05e | Add visible “Xem chi tiết” links for Orders, Installments, Reports; preserve query URLs, refresh, Back/Forward, Viewer Admin-tab guards. No duplicate tables on Overview. | Pending; add navigation link on completion |
| V020-08 | P1 | Add concise progressive details below balances | Planned | Frontend component owner | V020-02, V020-07 | Show current-cycle context and at most one concise teaser for recent orders/installment progress; empty/populated states work; no chart/feed filler. Other plans remain separate from S25 Ultra balance/QR. | Pending; add UI link on completion |
| V020-09 | P1 | Complete visual consistency and motion backlog | Planned | Frontend owner after layout freeze + QA | V020-05e, V020-07 | Shared spacing/type/color/states are consistent; opacity/transform/button transitions 120–180 ms; no money/count or layout-dimension animation; actions are immediate; reduced-motion removes nonessential motion; no layout shift. | Pending; add motion/accessibility link on completion |
| V020-10 | P1 | Accessibility and interaction review | Planned | QA | V020-03, V020-04, V020-05a–e, V020-06 through V020-09 | Review keyboard/focus, CTA names, touch targets, contrast, reduced motion, 320/360/390/768/1024/1366/2560 viewports, and QR fallback. Capture evidence and findings by severity. | Pending; add QA report link on completion |
| V020-11 | P1 | Role, data, and regression verification | Planned | QA + Database/Security reviewer | V020-02 through V020-09, including V020-05a–e | Verify role matrix below; assert every plan record maps only to its own image and fixed metadata; immediate Admin publish. Unauthorized writes fail without changing active image/metadata; old files follow retention policy. Test QR display as a static image without implying decode/destination validation. Verify debt semantics and ledger signs. Test S25U 18,000,000 plus unrelated 5,000,000 plan: distinct cards/QRs and no cross-mapping. Missing/duplicate plan fails closed. Cover balances 1,800,000, 1,799,999, 1, 0; for every positive balance show fixed 1,800,000 QR and the actual remaining balance; test zero has no QR. Document the potential excess transfer; no automatic reconciliation. Distinguish mocked, local-live, physical-device, and hosted evidence. | Pending; add QA/API/RLS/Storage and device evidence links on completion |
| V020-12 | P1 | Release readiness and production smoke | Planned | Tech Lead + QA | All P0/P1 tasks | Record build/focused/full E2E and viewport/browser matrix; update coverage/spec/decision/changelog; attach RLS/API and approved-QR evidence; no unresolved P0/P1. Production deploy/smoke requires separate explicit PM decision and user authorization; planning/development approval is not deployment authorization. | Pending; add release evidence only after separate authorization |
### Installment QR access and state matrix

V020-11 must verify these permissions through direct API/RLS/Storage calls, not just hidden UI controls:

| Actor | Read active approved QR | Read pending QR | Upload/replace | Approve/publish |
|---|---|---|---|---|
| Anonymous | Denied | Denied | Denied | Denied |
| Viewer | Allowed, active image and matching fixed metadata only | N/A | Denied | Denied |
| Admin | Allowed | N/A; immediate publication | Allowed; publish image and metadata atomically | Immediate publish by sole Admin |

Unauthenticated/unauthorized upload or replacement attempts must fail and leave the active image+metadata unchanged. Private QR objects must not be readable by unauthorized users.

P0 items define the core experience. P1 items complete detail discovery, visual polish, accessibility, and release quality. Do not begin optional work until P0 is accepted.

### Parallel work and file ownership

Agents sharing the same branch and worktree must not edit one file concurrently: switching branches in a shared checkout changes the same working tree, so separate branch names do not isolate edits. Different branches may edit the same file concurrently only in isolated Git worktrees with agreed file/hunk ownership and integration order; still review textual and semantic conflicts and retest after integration. Keep a single integration owner for shared files by default. After V020-01 defines contracts:

1. A single Viewer-shell integration owner handles `src/App.tsx`, shell/navigation wiring, global styles, and the assembled first viewport on `feature/v020-viewer-overview`.
2. A UI component agent may implement isolated card/QR dialog files and component-scoped styles in its own feature branch, with no edits to `App.tsx` or global `styles.css`; the integration owner wires these in after review.
3. Backend owns any approved installment QR schema/API/Storage extension on a feature branch only after the v0.1.3 and hosted-state audit proves a gap; Database/Security reviews it independently on a separate branch/worktree. Existing singleton QR upload/path is reused; no agent creates a duplicate configuration or changes the existing Shopee QR contract as a shortcut.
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
- **Potential excess transfer:** when positive remaining is below the fixed 1,800,000 VND QR amount, the QR can result in a transfer larger than the remaining balance. Show both values clearly; the app does not automatically reconcile or credit excess. Do not alter the QR amount or imply settlement based on opening/scanning it.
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
