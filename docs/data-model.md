# Data model

- `profiles`: authenticated users and their `admin` or `viewer` role.
- `billing_cycles`: start/end dates, opening balance, status, and closing snapshot.
- `orders`: a purchase tied to a billing cycle. Amount is a positive whole VND value.
- `payments`: a transfer that the Admin has confirmed receiving.
- `payment_allocations`: connects one payment to one or more orders, including partial settlement support.
- `installment_plans`: a separate financed purchase such as S25 Ultra. Each plan may have its own private payment QR image path and Admin update audit fields; the path is nullable until Admin uploads a QR for that specific plan, and one image path cannot be assigned to multiple plans.
- `installment_payments`: payments made against an installment plan.
- `payment_settings`: current ordinary payment note/QR and the legacy singleton installment QR path, readable by authenticated users and writable only through Admin-guarded RPCs; uploaded QR revisions remain in private Storage. Per-plan installment QR paths live on `installment_plans`; they are assigned through an Admin-only RPC and are exposed by the authenticated `installment_summary` view. The installment transfer amount and content are fixed display constants, not database fields.

