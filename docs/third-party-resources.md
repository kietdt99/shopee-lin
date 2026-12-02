# Third-party agent resources

## ECC applicability review

- **Source:** [affaan-m/ECC](https://github.com/affaan-m/ECC)
- **Reviewed version:** `v2.2.3` (peeled commit `c05b2d6614f62f6db0047669aa4eefb223d478f9`)
- **License:** MIT; copyright © 2026 Affaan Mustafa. No ECC source files are vendored by this review.
- **Reviewed:** 2026-12-03
- **Decision:** Do not install the full plugin or copy an ECC skill at this time. ShopeeLin's repository-local playbooks already provide more specific frontend, database/security, migration, QA, and tech-lead/release guidance. ECC's generic verification guidance includes coverage and tool expectations that do not map to this project's approved workflow. Its memory integration depends on a global CLI/MCP, while the broader package contains editor/global configuration and MCP synchronization surfaces.
- **Scope boundary:** This is an applicability and provenance record only. No hooks, MCP servers, scripts, global Codex settings, or third-party runtime dependencies were added. ShopeeLin's product specifications, decisions, security rules, and release gates remain authoritative.
- **Upstream references:** [ECC v2.2.3](https://github.com/affaan-m/ECC/tree/v2.2.3), [MIT license](https://github.com/affaan-m/ECC/blob/v2.2.3/LICENSE), [Codex repository guidance](https://github.com/affaan-m/ECC/blob/v2.2.3/.codex/AGENTS.md).
