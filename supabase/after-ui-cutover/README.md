# Stage 3: revoke legacy order writes after the UI cutover

This SQL is intentionally stored outside `supabase/migrations/`. Supabase CLI `db push` applies every discovered migration, so putting the revoke step in the migration folder before Stage 2 would break the currently deployed Add Order UI.

## Required sequence

1. **Stage 1 — additive database support:** apply the numbered snapshot, RPC, URL-ID, and idempotency migrations through `20261205120000_require_order_create_attestation_and_idempotency.sql`. These leave the legacy Admin direct order and billing-cycle inserts plus `update_order` available. The legacy Add Order flow creates a billing cycle on demand before inserting the order; both required INSERT grants must remain until cutover. As a Stage 1 regression check, use a disposable/scratch project with the old UI to add a delivered order dated in a billing period that has no cycle yet; confirm the cycle and order are both created. Do not use production for this test. Because the old UI does not send item details, pause Add Order use during the brief Stage 1-to-Stage 2 window if every new order must include a product snapshot.

    The idempotency migration preflights invalid and duplicate Shopee IDs, then builds a regular unique index that blocks writes during the build. If a duplicate appears after preflight, index creation fails safely. Migration runners may use autocommit; if the index statement fails, earlier idempotent DDL in that file may already have committed. Resolve the data issue, inspect the database catalog for partial state, and rerun only after confirming the retry is safe.
2. **Stage 2 — frontend cutover:** deploy the frontend that creates orders through `create_order_with_snapshot` and edits through `update_order_for_delivery`. Verify the deployed frontend version. Confirm Add and Edit Order no longer call direct `billing_cycles`/`orders` insert or the legacy `update_order` RPC. Refresh old browser tabs before the cutover.
3. **Brief write pause:** ask the Admin not to add/edit orders or cycles during the final permission change. Move this SQL into `supabase/migrations/` in a follow-up reviewed commit, then run `supabase db push` only after confirming no unrelated pending migrations will be applied.
4. **Stage 3 — permission cutover:** apply the moved migration, verify authenticated direct INSERT on both `orders` and `billing_cycles` and legacy `update_order`/create overloads are denied, and verify the new Admin RPCs remain callable. Refresh any open app tabs and resume writes.

## Rollback

There is no automatic rollback. After Stage 3, restoring direct INSERT or the legacy `update_order` permission requires a separate reviewed **forward ACL-restore migration** and explicit approval. Restoring those paths can bypass the required attestation, idempotency key, and current RPC contract. Do not restore them as an emergency shortcut.

Do not apply this file to production in the current feature task.
