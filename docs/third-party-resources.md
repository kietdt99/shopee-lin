# Third-party agent resources

## ECC applicability review

- **Source:** [affaan-m/ECC](https://github.com/affaan-m/ECC)
- **Reviewed version:** `v2.2.3` (peeled commit `c05b2d6614f62f6db0047669aa4eefb223d478f9`)
- **License:** MIT; copyright © 2026 Affaan Mustafa. The two selected skill files are retained verbatim, and the full license is included in this repository.
- **Reviewed:** 2026-12-03
- **Adopted skills:** `.agents/skills/contract-first/SKILL.md` and `.agents/skills/security-review/SKILL.md`, copied unmodified from the pinned upstream tag. Their activation stages and project-rule precedence are documented in `AGENTS.md`.
- **Why these two:** Contract-first supports independently developed frontend/backend work and typed Supabase RPC/Storage boundaries. Security-review gives a focused checklist for authentication, input, uploads, payment, credentials, and external inputs. Security-review supplements, and never replaces, ShopeeLin's database/security playbook.
- **Excluded:** The full plugin is not installed because it includes editor/global configuration and MCP synchronization surfaces. No hooks, MCP servers, scripts, global Codex settings, or runtime dependencies were added. ECC's TDD and verification-loop skills were deliberately excluded: their blanket 80% coverage and full-suite expectations conflict with ShopeeLin's scoped QA strategy. No blanket coverage target or full-suite requirement is adopted.
- **Precedence:** ShopeeLin product specifications, approved decisions, implementation notes, security requirements, and release gates take precedence over general or example guidance in upstream skills.
- **License:** Full MIT text and attribution are retained in `docs/licenses/ECC-MIT-LICENSE.txt`.
- **Upstream references:** [ECC v2.2.3](https://github.com/affaan-m/ECC/tree/v2.2.3), [contract-first source](https://github.com/affaan-m/ECC/blob/v2.2.3/skills/contract-first/SKILL.md), [security-review source](https://github.com/affaan-m/ECC/blob/v2.2.3/skills/security-review/SKILL.md), [Codex repository guidance](https://github.com/affaan-m/ECC/blob/v2.2.3/.codex/AGENTS.md).
