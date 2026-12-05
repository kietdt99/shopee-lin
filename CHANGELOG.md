# Changelog

## [0.2.1] — Unreleased

### Fixed

- Read the transfer note from full-frame VietQR card images when the QR fills most of the image; preserve the original uploaded image.
- Keep snapshot-backed product details consistent when editing an order by making those details read-only while preserving supported date/amount edits.

### Changed

- Refresh the Viewer visual hierarchy across Overview, navigation, Orders, and Installments for clearer debt and payment scanning.
- Remove Reports from Viewer navigation and redirect Viewer Reports deep links/history to Orders; keep the Admin Báo Cáo tab and replace its old report/export view with the live-data New Report preview.
- Hide fully paid installment plans from Viewer Overview while keeping their records and contribution history available in Trả Góp.
- Apply the selected Sen Vườn logo, ShopeeLin tab title, and mint/pink Viewer colors to distinguish Shopee debt from installment balances.
- Remove duplicate Viewer detail shortcuts so Orders and Trả Góp remain direct navigation items.
- Remove the Admin Excel/PDF export controls from the report view. The preview and confirmation flow do not send email; provider and delivery setup are not approved or configured.

### Added

- Add delivery-confirmed Shopee order entry with local screenshot OCR as the primary assisted-entry path, editable review-before-save fields, structured product snapshots, and retry-safe create behavior. The Shopee URL is optional reference metadata only; no automatic link access or extraction is performed. Buyer-order integration is deferred and does not block this candidate.
- Add Admin New Report preview using current Shopee cycle balances and outstanding installment plans. Intended recipient controls are Admin and Viewer role toggles, both on by default in every environment, with confirmation listing selected roles and no arbitrary email-address entry. The customer approved the confirmation popup mockup; its UI implementation is recorded in `f4c6999` and focused E2E is pending/re-running. The current confirmation explicitly says no email is sent, and no delivery provider or live sending is configured.

### Quality

- Add regression coverage for responsive layouts, reduced motion, keyboard focus, touch-target sizing, Viewer Reports redirect/history behavior, product snapshots, paid-plan Overview visibility, and the New Report preview/no-send behavior. Automated and mocked checks do not establish hosted data/security, physical-device behavior, or production release status. Buyer-order link extraction is intentionally deferred from v0.2.1.

## [0.2.0] — 2026-12-03

### Added

- Replace the Viewer-first landing screen with separate Shopee debt and per-installment-plan balance cards, matching payment actions, and a compact “Xem chi tiết” area.
- Add a distinct QR image association for every installment plan. Extract and display only the QR transfer note as read-only metadata; keep the fixed 1,800,000 VND QR amount separate from the remaining balance and warn before transfer when it exceeds the balance.
- Support same-phone QR use with download/share guidance, browser sharing where supported, explicit fallback and retry states, and no claim that a downloaded image will appear in Gallery.
- Add Admin per-plan QR selection/upload preview and preserve the currently configured QR when replacement validation or save fails.
- Add the requested Add Order date label, raw-digit amount entry, immediate row/total refresh, and success/failure toast behavior.

### Changed

- Keep the Viewer navigation compact while preserving Orders, Installments, and Reports through “Xem chi tiết”; retain Admin navigation and workflows.
- Add restrained motion with reduced-motion support and expand phone/tablet/desktop responsive and accessibility coverage.

### Quality

- Full E2E: 496 passed, 8 intentional performance skips, 0 failed; unit: 44/44; build and bundle budgets pass; local API/RLS and read-only per-plan QR catalog/ACL checks pass.
- The per-plan QR production migration and its read-only security verifier passed on 2026-12-03 through the authenticated Dashboard SQL Editor. The customer confirms the correct QR asset was uploaded previously; hosted verification that it is associated with the intended plan and readable by Viewer, production app smoke, and physical Android/banking-app verification remain outstanding.
- The production migration ledger contains 12 entries through `20261123100000`; Dashboard SQL execution did not record the manually applied `20261202110000` migration. Reconcile the ledger before the next CLI-managed migration; do not run `db push` blindly.

## [0.1.3] — 2026-11-23

### Added

- Add a separate Admin-configured installment QR and Viewer payment dialog. The 1,800,000 VND amount and transfer note are fixed display information; QR payload is not decoded or verified.
- Show paid and unpaid totals for the applied order billing-cycle selection, with an explicit cycle context.
- Add a password visibility control and a full-screen loading state during sign-in and app initialization.
- Add unit coverage for billing-cycle order summaries and expand cross-browser auth, filter, search, and reduced-motion checks.

### Fixed

- Keep ordinary sign-in and expired activation links on the correct auth screen; restore the requested tab after refresh or browser navigation.
- Improve cycle summary helper text contrast to meet WCAG AA.
- Make password-field browser tests target the textbox rather than the adjacent visibility button.

### Quality

- Derive test redirects from the active Playwright port and include a desktop-only synthetic Orders performance baseline.
- Add a local API configuration guard that refuses hosted or non-loopback Supabase URLs.
