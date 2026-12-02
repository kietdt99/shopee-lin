# ShopeeLin debugging limits

This note is a required project-specific overlay for `SKILL.md` and its
references. ShopeeLin rules and the user's/system's instructions take
precedence over upstream examples and mandates.

- Use the workflow to reproduce a bug or unexpected behavior, gather safe
  evidence, trace the data/control path, state one testable hypothesis, and
  make the smallest root-cause fix.
- Do not add/run tests, scripts, instrumentation, or production probes solely
  because the upstream skill says to. Test and runtime actions must be
  authorized by the user's request and project instructions; select the
  narrowest relevant check when authorized.
- Never log or expose personal information, emails, order/payment records,
  payment amounts tied to a person, QR images/payloads, access tokens,
  credentials, or secrets. Prefer redacted metadata and synthetic local data.
  Do not copy upstream examples that print secret values or private records.
- `find-polluter.sh` is intentionally excluded because it repeatedly runs
  `npm test` without project-specific safety checks. If isolating a test side
  effect is authorized, use a QA/Tech Lead-approved project-specific selector
  only after checking its environment and reset behavior.
- Ignore the upstream hard stop after three failed fixes. There is no fixed
  attempt quota. Reassess evidence after each failed hypothesis; involve the
  Tech Lead when architecture or safety is unclear, and involve the PM/customer
  only when the next step needs a product decision.
- The upstream skill links to separate Superpowers TDD and verification skills
  that are not installed here. Use ShopeeLin QA and `test-value` guidance
  instead; those links do not require additional installations or tests.
- A debugging checklist is not permission to change architecture, product
  behavior, financial rules, Supabase data, or production configuration.

The full Superpowers MIT license and attribution are retained at
`docs/licenses/Superpowers-MIT-LICENSE.txt`. Source pin and adaptation history
are recorded in `docs/third-party-resources.md`.
