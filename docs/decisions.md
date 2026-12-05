# Decisions

## 2026-11-23 — Orders payment totals use applied cycle selection

Show **Tổng Đã Thanh Toán** and **Tổng Chưa Thanh Toán** above the Orders list for every role. These figures follow only the applied billing-cycle filter, not staged filter selections, search text, or applied status filters. An empty applied cycle selection means all cycles; show the cycle context beside the figures, including the date range when exactly one cycle is selected.

Calculate totals from active orders assigned to the selected order cycle(s). Exclude soft-deleted and cancelled orders and their allocations. **Tổng Đã Thanh Toán** is the sum of payment allocations attached to those active orders, including historical allocations on orders that still have an unpaid balance. **Tổng Chưa Thanh Toán** is the sum of `max(0, order amount - allocations)` for active orders whose status is unpaid. All calculations use whole-VND integers. These order-cycle totals are not grouped by payment receipt date and are independent of the current search/status result count.

## 2026-11-21 — Minimal payment flow

The app shows a static TPBank VietQR card using the `compact` image template, which retains VietQR, NAPAS, and bank logos without repeating transfer details. Show the recipient name, bank, and account once below the QR, with the account grouped for readability. Bé Lin tells the Admin after transferring. The Admin confirms and allocates payment to orders manually. Bank APIs, transfer notifications, and receipt uploads are out of scope.

## 2026-11-21 — Data source

Supabase Postgres is the source of truth. The supplied Excel workbook is a one-time historical import source only. After release, the Admin enters and maintains all new records in the application; Excel may be used only as an exported report.

## 2026-11-21 — Branching and release

Each application feature uses a `feature/...` branch; test-only infrastructure and QA work use a `test/...` branch. Both merge into `main`. A `release/vX.Y.Z` branch is cut from `main` for production deployment. Production deploys only from `release/*`; releases are tagged after deployment.

Protect `main` with pull requests, the passing `build-and-e2e` check, up-to-date branches, and resolved review conversations; block force-pushes and deletion. Do not require an approval because this repository has one maintainer. Protect release branches from direct pushes, force-pushes, and deletion. Limit the GitHub Pages environment to `release/*` branches.

## 2026-12-03 — Production hotfixes

Use the expedited, production-safe procedure in [Production Hotfix Process](production-hotfix-process.md) for verified P0/P1 production defects. A hotfix starts from the deployed production tag, gets its own `hotfix/*` branch, and ships from a new immutable patch `release/*` branch cut from the same green commit. Never patch or force-push an existing release branch. Preserve the normal authorization, security, data-safety, production-smoke, and rollback requirements; urgent scope does not itself grant production deployment approval.

## 2026-11-21 — Browser testing

Use Playwright for deterministic browser E2E tests only on Chrome and Edge. Run desktop, mobile viewport emulation, and QR fallback projects in both supported browsers. Mock Supabase Auth and REST at the browser boundary; do not add app-level auth bypasses or use production credentials in mocked tests. Use a separate local authenticated API/RLS probe and keep hosted RLS, email-link expiry, and deployed Auth configuration as explicit release checks.

## 2026-11-21 — User provisioning

Neither user is created manually in the Supabase dashboard. Passwordless first sign-in self-provisions only the two allowlisted email addresses through a database trigger. The trigger assigns Kiet Do the admin role and Bé Lin the viewer role. Unknown email addresses are rejected.

## 2026-11-21 — Viewer test account

A Gmail plus-alias is a third allowlisted identity with the viewer role. It delivers to the Admin inbox, while Supabase treats it as an independent account for testing the Viewer experience.

## 2026-11-21 — Password login after one-time email activation

Use email/password for routine sign-in so users do not need to open email on every login. A first-time password setup or password reset uses a Supabase email link; the existing allowlist trigger remains the authority for which identities may receive profiles. Supabase's default persistent browser session remains enabled.

## 2026-11-21 — Reserve Supabase email quota for production users

Supabase's built-in email provider is limited to two emails per hour. Reserve that quota for the Admin and Bé Lin production accounts. Do not request new activation or recovery emails for the Viewer test account or during routine QA; use its existing confirmed account and password login. Routine application sign-in must remain email/password and must not send email.

## 2026-11-21 — Admin-assisted password recovery

For a provisioned Viewer who cannot receive a reset email, Admin can generate a single-use Supabase recovery link without sending email. The link is a bearer credential and must be shared privately; the app does not retain it. Set the project's global Email OTP expiration to 300 seconds before describing the link as a five-minute link. This also shortens other Auth email links, including activation and self-service recovery. The reset endpoint runs in an Edge Function and authorizes Admin from the database profile role.

## 2026-11-21 — Per-user display names

Profiles use the requested default display names, and each authenticated user can update only their own display name through a constrained database function. Role changes remain unavailable through this profile edit flow.

## 2026-11-21 — Legacy date normalization

During the one-time Excel import, date cells parsed as `mm/dd/yyyy` are normalized to `dd/mm/yyyy`, matching the Vietnamese billing cycles and the confirmed source convention.

## 2026-11-21 — Historical debt sign convention

Purchases and received payments are separate positive records. A signed ledger entry represents opening credit or a historical adjustment; the initial 5,000,000 VND is a -5,000,000 VND debt offset. Imported payment allocations are assigned oldest outstanding order first. The import must reconcile to 2,999,619 VND Shopee debt and 18,000,000 VND S25U remaining.

## 2026-11-21 — Cycle reports and exports

Cycles use the ending month label for a 21st-to-20th range. Closing stores a read-only snapshot; only Admin may reopen. Reports export an Excel-compatible workbook and PDF via the browser print dialog.

## 2026-11-21 — Shopee-inspired UI palette

Use Shopee orange as the app's accent color with white cards and neutral gray backgrounds/text. Keep the app's own compact layout and identity rather than copying Shopee's full interface or logo.

## 2026-11-22 — Desktop navigation and product identity

Use a vertical left navigation sidebar on desktop and a compact horizontal navigation on mobile. Show a clickable ShopeeLin wordmark that returns to Tổng Quan. Use Title Case labels for the main navigation tabs.

## 2026-11-22 — No hard deletion and retained close history

Application records are never hard-deleted. Admin can soft-delete an unpaid order only when it has no payment allocations; the row remains visible as “Đã Xóa”, is excluded from debt totals, and can be restored while its cycle is open. Orders with any allocation, including paid orders, use the cancellation/refund flow. Reopening a billing cycle marks its closing snapshot as reopened and retains it; a later close creates a new snapshot version. App database roles must not have direct DELETE access to business tables.

The restore confirmation dialog shows the order description in a compact preview, explains that the restored order returns to **Chưa Thanh Toán**, and uses an X close control. Its actions remain easy to tap on mobile.

## 2026-11-22 — Optional Shopee order URL

An order may store a validated Shopee purchase URL. Admin can open it using the View action in a new tab. Historical workbook rows do not include regular Shopee order URLs, so their View actions remain disabled until a URL is added.

## 2026-11-22 — Orders table scan and required fields

Put the selection checkbox before the order date, and show billing cycle in its own column after amount so long descriptions remain readable. Mark required order fields (description, date, and amount) with an asterisk in both create and edit dialogs; keep Shopee URL explicitly optional. Use a ChevronDown icon for the cycle/status filter control. The billing-cycle choices use a searchable, fixed-height scroll area and still require the explicit Apply Filter action.

## 2026-11-22 — Private user avatars

Profiles may store a private avatar object path. Each signed-in user can read/upload only within their own UUID folder; only JPEG, PNG, and WebP up to 2 MiB are accepted. The UI stores the object path and uses a short-lived signed URL for display. No client delete policy exists; replaced and abandoned uploads remain retained to honor the no-hard-delete rule. Profile name and avatar path update through a self-only RPC.

## 2026-11-22 — Distinct installment actions

Creating a repayment plan records the liability name and total. Recording a contribution adds one dated amount to that existing plan's history. The UI labels these actions separately; users record S25 Ultra contributions on its existing plan and create a plan only for a new installment liability.

## 2026-11-22 — Preserve financial invariants after allocation

Once an order has any payment allocation, its amount, placed date, and billing cycle are immutable; descriptive text and Shopee URL may be updated without changing debt history. Installment contributions cannot exceed the remaining plan balance, even under concurrent requests. An earlier cycle cannot be reopened while a later cycle is closed; reopen from newest to oldest so stored snapshots remain consistent.

## 2026-11-21 — Serialize order financial writes

`record_order_payment` and `cancel_order` lock billing cycles before order rows in a stable order. Payment allocation locks both the selected orders' cycles and the cycle(s) containing `p_paid_at`, because reports include payments by paid date. This serializes payment allocation with cancellation and cycle close. `cancel_order` also rejects an already-cancelled order before writing a refund adjustment, preventing concurrent or repeated calls from recording duplicate refunds. Apply the migration before relying on these guards in Supabase.

## 2026-11-22 — One-click local test accounts

Local development uses an isolated Supabase stack with seeded Admin and Viewer-test Auth users. The login shortcuts appear only in Vite development when the configured Supabase API is loopback on port 54321. They authenticate against local Supabase using a local-only password; production builds and hosted Supabase URLs never show the shortcuts. Local test accounts use the same allowlisted emails to exercise the real role trigger and RLS, but local data and passwords are separate from production. The stack starts from the checked-in schema snapshot in a generated, ignored local workspace so it does not replay the unresolved hosted migration history.


## 2026-11-22 — Wide desktop content frame

Cap the centered application shell at 2048px instead of 1480px. This uses large desktop displays more effectively while preserving a centered frame and the existing 900px tablet/mobile layout behavior.

## 2026-11-22 — Sidebar panel and footer

Give the left navigation its own white bordered card surface so it reads separately from the page canvas. Show a larger profile card at the bottom with an avatar, display name, and two compact side-by-side actions labeled `Hồ Sơ` and `Đăng Xuất`. Use a bundled default avatar for every account without an uploaded image. Place the `v0.1.0` label below and left-aligned. Constrain sidebar children to the panel width so long action text cannot stretch the navigation column. At mobile widths, preserve horizontal tabs and adapt the profile card to a compact row with actions below it.

Keep profile email read-only for all roles and give it a visible read-only treatment. Mark the required display name with `*` in the Hồ Sơ dialog.

## 2026-11-22 — Required marker stays with its label

Required field labels use a single inline title wrapper containing both the label text and `*`. Do not place the marker as a separate grid child of a `<label>`, because the shared label layout is a CSS grid and would move it onto another row.

## 2026-11-22 — Test maintenance is part of QA

For every change, QA checks whether related tests still match the current UI, product rules, and API behavior, searches for stale selectors and assertions, and adds regression coverage for confirmed defects. A passing suite is not treated as proof that the changed requirements are covered; material gaps remain explicit in the coverage map.


## 2026-11-22 — Role and current-period card hierarchy

Show the signed-in role centered beneath the display name in the sidebar profile, using smaller gray text. Keep profile actions neutral by default with consistent icon/text alignment and prevent labels from wrapping. Do not repeat the Admin role as a badge in the current-period card; role context belongs in the profile card.


## 2026-11-22 — Current-period card label

Style “Kỳ Hiện Tại” as a neutral gray metric label and show the cycle label with its full 21st-to-20th date range beneath it; the label already supplies the word “Kỳ”. Include the range in the cycle filter and report selector, but keep the Orders table cycle column compact with only the month/year label.

## 2026-11-22 — Persistent Orders filters and select-all

Keep the cycle and status filter controls visible beside Orders search; there is no separate parent filter open/close control. When entering Orders, select and apply the newest billing cycle for both roles; the status selector starts with no statuses checked, meaning all statuses. Both selectors expose a **Chọn Tất Cả** checkbox. Keep **Áp Dụng Bộ Lọc** explicit so users can stage multiple choices. Give desktop selectors stable widths so changing the selected-count label does not move adjacent controls; let mobile selectors fill their grid columns. Cycle and status option menus are mutually exclusive to prevent overlap; retain the searchable, fixed-height cycle list and existing outside-click/Escape behavior. Show both option groups as single-column lists.

Keep each filter selector summary at a fixed 46px height. Summary text remains on one line and truncates with an ellipsis when needed; the full selection summary remains available to assistive technology. Selection changes must not wrap text or shift adjacent controls.

Treat an empty cycle or status selection as no restriction, so all cycles or statuses match. If there are no cycles, do not restrict the list. Keep **Áp Dụng Bộ Lọc** available when nothing is selected; selecting **Chọn Tất Cả** explicitly checks every option. After the user clears the default newest-cycle selection and applies, keep the staged cycle selection empty so reopening the menu leaves its options visibly unchecked.

## 2026-11-22 — Cycle range filter layout

Render cycle filter options in a single-column scroll list. Put the checkbox at the left, cycle label on the first line, and a smaller date range on the second line so dates remain associated with the correct option on narrow screens.

## 2026-11-22 — Admin deleted-order filter

Always show the **Đã Xóa** status choice in the Admin order filter, including when there are currently no deleted orders. Viewer remains read-only and does not get this Admin-only filter choice unless retained deleted history is present in their order list.

## 2026-11-22 — Shopee completion and cancellation

“Chưa Thanh Toán” corresponds to a Shopee order waiting for delivery/transport. “Đã Thanh Toán” means the Shopee order is complete, so the app must disable editing and must not offer cancellation or refunds. Cancellation is available only for an unpaid order stopped by Shopee before completion; any refund entry is limited to the amount previously allocated to that order. Enforce this rule in both UI and `cancel_order` RPC.

## 2026-11-22 — Overview payment metric

Remove the Overview “Tổng đã thanh toán” metric. Payment totals remain available in period reports, where they are tied to a billing cycle and can be reconciled against its ledger.

## 2026-11-22 — Whole-order payment confirmation

One payment may cover multiple selected orders, but each selected order must be settled for its full outstanding balance. The app derives the amount, shows a custom confirmation dialog with order count and total, and records nothing if the user dismisses it. The database RPC rejects underpayment/overpayment against selected outstanding balances. Preserve historical imported allocations as-is; any historical remainder stays “Chưa Thanh Toán”. Do not show “Trả Một Phần” as a status/filter. Orders status labels are “Chưa Thanh Toán” and “Đã Thanh Toán”.

## 2026-11-22 — Custom action dialogs

Application confirmations, prompts, and errors use in-app ShopeeLin dialogs or inline form messages. Do not use native browser `alert`, `confirm`, or `prompt` for product actions. Browser print remains native because PDF export uses the print dialog.

## 2026-11-22 — Shopee orange action contrast

Use Shopee orange as the shared brand accent and a closely related, accessible darker orange for primary action backgrounds with white text. Hover and active states use a darker shade from the same orange family. Keep the palette centralized in CSS tokens; automated UI checks cover primary action contrast and its relationship to the brand accent.

## 2026-11-22 — Tab navigation URL state

Store the active application tab in the `tab` query parameter so refresh and browser Back/Forward restore the selected view. Keep Overview at the clean root URL. Use query state instead of nested paths because the app is hosted on GitHub Pages without an SPA fallback; preserve unrelated query parameters and the hash used by Supabase Auth callbacks. Allow only known tab keys, and route a Viewer away from the Admin-only Accounts tab.

## 2026-11-22 — Admin-managed payment display

Expose payment display settings in a dedicated Admin-only **Thanh Toán** tab. Admin can upload the full QR image and edit its note. Display that uploaded image without repeating bank/account details beneath it. Validate that the upload is a supported readable image within the limit, but do not decode or claim to verify the QR destination. Persist current settings in Supabase; store each QR revision in private Storage and retain old objects rather than hard-deleting them. All authenticated users may read current settings and the QR image; only Admin may write them.

## 2026-11-22 — Scan payment QR from the same phone

Offer a **Tải ảnh QR** action beside the Viewer payment QR. Explain that the Viewer can save it and select it from the banking app's QR image/library picker. Keep the original full QR image; do not try to decode or modify it. If the browser cannot fetch the image for download, show a designed inline error with a second-device fallback.

## 2026-11-23 — Separate installment QR baseline (v0.1.3)

The v0.1.3 release adds a separate Admin-managed installment QR in `payment_settings.installment_qr_image_path`, stored in the private `payment-qr` bucket and updated through an Admin-guarded RPC. This is a single global path with no plan association; v0.2.0 adds the per-plan association while preserving the legacy setting. This source audit does not establish current hosted database state.

## 2026-12-02 — v0.2.0 Viewer shell and per-plan installment QR

Use a compact Viewer Overview with a clearly labeled “Xem chi tiết” area for Orders, Installments, and Reports; retain the Admin shell. There is exactly one Admin, so installment QR uploads publish immediately and no second-Admin review flow is required. Each installment plan record owns its own QR; bind the QR directly to that record/ID, never to a device/model or display name. In installment details, show one distinct card per plan with its matching balance and QR action. The QR amount is fixed at 1,800,000 VND; display it separately from the plan's remaining balance. Keep the fixed QR available when positive remaining is below 1,800,000 VND, visibly showing both values and a clear warning to the Viewer before QR handoff/transfer that the fixed amount exceeds the remaining balance. Keep the existing RPC guard unchanged: contributions above remaining are rejected. The app does not automatically reconcile or credit any excess transfer. At zero remaining, show “Đã góp đủ” and no QR action. For each plan QR, extract only its transfer-content/note and show it read-only in Admin preview and the Viewer dialog; keep the note bound to that plan and never hardcode the S25U note across plans. The fixed 1,800,000 VND display is product configuration, not a value decoded from the QR. Do not extract recipient/bank/account identity or claim QR destination/validity/payment verification.

PM implementation recommendation for v0.2.0 (not an additional customer-confirmed business rule): if note extraction fails or is ambiguous, show an actionable correction message and do not publish the replacement; keep the currently active QR and extracted note unchanged, or leave the plan unavailable if it has no active QR. Preserve the original uploaded image. This note-only extraction does not establish that the amount, recipient, destination, or QR itself is valid.

## 2026-12-02 — Add Order date label, amount entry, and save feedback

Use **Ngày Giao** for the Admin Add Order date field as requested, and keep Add/Edit labels consistent. **PM data-safety recommendation:** preserve `placed_at` as the stored business date and billing-cycle assignment source; do not reinterpret historical values, reassign cycles, or add an actual-delivery timestamp in this UI-only change. Keep Orders list and Reports date headings neutral as **Ngày**. If the customer means the physical delivery event rather than the existing order date, that requires a separate date field and an approved history/cycle rule. While typing an amount, show only the raw digits with no live thousands separators; validate and store a positive whole-VND integer on save. On server-confirmed success, close Add Order, show a small right-side toast with exact text **“Vừa thêm 1 đơn hàng mới”**, and immediately show the new row and refresh affected totals without F5, regardless of prior filters. **PM interaction recommendation:** clear search/status filters and select the new order's cycle, preserving unrelated sort preferences. On backend error, close Add Order and show a right-side toast with exact text **“Thêm đơn hàng không thành công, vui lòng thử lại.”** Do not claim success or update the list/totals on failure. Client-side validation remains inline and keeps the dialog open.

## 2026-12-03 — Retire Viewer Reports

**Source:** Customer direction, approved by PM for v0.2.1: Viewer does not use Reports; preserve Admin Reports. Remove Reports from Viewer navigation and Overview detail links. A Viewer who enters `?tab=reports` directly, refreshes on that URL, or reaches it through browser history is routed to Orders and the URL is normalized to the Orders tab. Admin Report access and behavior remain unchanged. Keep billing-cycle context reachable through the existing Orders cycle filter/date range and per-plan contribution history through Installments; do not add a replacement Viewer report summary in this scope.

## 2026-12-05 — Direct Viewer navigation and Sen Vườn identity

**Source:** Customer's explicit correction and selected logo sample. Remove the “Xem chi tiết” dropdown/disclosure; show Orders and Trả Góp as direct Viewer navigation items. Preserve Overview, allowed-tab URL/history behavior, and the Viewer Reports redirect. Use the selected Sen Vườn lotus mark as the ShopeeLin identity, set the document/tab title to “ShopeeLin”, and provide a simplified favicon that remains recognizable at 16 px. This approves the selected logo direction and app title; it does not by itself approve a full app-wide palette replacement.

## 2026-12-05 — New Report design review gate

**Source:** Customer requested the Admin Reports tab to preview the email content and a send-confirmation popup; customer also asked for a designer mockup before development. A static desktop/mobile concept is available for review and is not application behavior; all displayed data is illustrative, and no email has been sent. Wait for customer review of that mockup before changing the Admin Reports page, removing Excel/PDF controls, or implementing email delivery. Provider selection, recipient addresses, authorization/privacy and send/error semantics remain separate technical decisions before real mail delivery.

## 2026-12-05 — New Report UI approval

**Source:** Customer reviewed the revised desktop/mobile New Report concept and approved UI development. Replace the Admin Reports content with a live-data email preview: show the existing Shopee outstanding total and outstanding amount per cycle, newest cycle first; show installment plans that still have a balance with total/paid/remaining and a progress bar; label the data refresh time; link to ShopeeLin instead of including a QR. Keep the separate Admin Reports tab and remove Excel/PDF export controls. Preserve cycle close/reopen access in a collapsed utility section. The “Gửi Báo Cáo” confirmation is UI only: until a provider, sender/domain, recipient source, server authorization, duplicate-send/error handling, and send-log retention are reviewed and implemented, confirmation must clearly say no email will be sent. This approval does not authorize a live send, provider integration, or email transmission.

## 2026-12-06 — New Report confirmation mockup approval

**Source:** Customer approved the recipient-toggle confirmation popup mockup. Implement its approved interaction with Admin and Viewer role toggles both enabled by default in every environment, allow selection only through those role-bound destinations, and show selected roles in the confirmation. UI implementation is recorded in `f4c6999` on `feature/v021-report-recipients`; focused E2E is pending/re-running. This design approval does not authorize or configure email delivery: the UI must continue to state that no email will be sent until provider, sender, secrets, authorization, duplicate-send/error handling, and retention are implemented and reviewed.

## 2026-12-03 — v0.2.0 release authorization

The customer authorized the v0.2.0 production release and explicitly said not to wait for another confirmation during this release. This authorizes deployment when release gates pass; it does not waive migration safety, QA, security verification, or production smoke requirements.

## 2026-12-03 — v0.3.0 mobile application direction

The customer confirmed that v0.3.0 will focus on a mobile application. Keep native app scope out of v0.2.0 so its Viewer UI refresh and bug fixes can ship independently. Treat Android APK as the initial planning assumption based on the customer's earlier Android build question; confirm platform coverage, distribution/update path, authentication/session behavior, and mobile QR handoff during v0.3.0 discovery before implementation.
