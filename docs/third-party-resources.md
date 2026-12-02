# Third-party agent resources

Reviewed 2026-12-03. Tech Lead reviews this inventory before each release-planning cycle and before adopting another skill. Check source, current version/commit, license, maintenance, overlap, and fit; then update the disposition and `.agents/skills/README.md`. A star ranking is discovery context, not a trust or quality signal. No automatic updater or hooks are enabled.

## Ten repositories from the customer reference

| Repository and reviewed pin | License | ShopeeLin disposition and activation stage |
| --- | --- | --- |
| [obra/superpowers](https://github.com/obra/superpowers/tree/v7.0.2), tag `v7.0.2`, peeled commit `22f0b463e7a5e579904dd6211a520321035526f7` | MIT; full notice at `docs/licenses/Superpowers-MIT-LICENSE.txt` | **Adopted, adapted:** only `systematic-debugging`, for reproducible bug/build/test-failure triage before a fix. The optional `find-polluter.sh` helper was excluded because it repeatedly runs `npm test` and suppresses output. ShopeeLin overlay bars unauthorized tests/instrumentation, private data in logs, and the upstream hard three-fix stop. Do not install the wider workflow bundle. |
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail), tag `v5.3.3`, commit `7801d061243d7b753bad0e0b3c057cd250b11755` | MIT | **Rejected:** its general workflow and coding guidance overlap ShopeeLin's role-specific playbooks; no distinct gap justified another always-available skill. |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), tag `v2.15.0`, commit `a38d04c3d5c298c851dbe5e6ee1965ee3de42cb5` | MIT | **Adopted on `feature/v020-uiux-pro-max-skill`; not present in this branch base yet.** Supplementary UI/UX research for design, interaction, accessibility, and responsive reviews. The upstream tag's `skill.json` says `2.13.0`; the tag/commit is the pin. |
| [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify), tag `v1.0.0`, commit `0a31c0862b600d0755b0b8da41d6cdf99df135df` (GitHub latest release observed as `v0.9.125`) | Apache-2.0 | **Rejected for now:** code-graph/MCP runtime and ongoing graph freshness add operational overhead; current repo guidance and targeted code searches suffice. The tag/release version discrepancy is recorded rather than treated as a stable release. |
| [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman), tag `v5.1.0`, commit `35c0b3066f039a5e49f07faec2585270da15e37` | Apache-2.0 | **Rejected:** token-minimal/telegraphic style guidance risks reducing clarity in Vietnamese customer communication and adds no needed ShopeeLin workflow capability. |
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills), tag `0.6.18`, peeled commit `e997ac5b9a74eab332d5e9793bb38a38c8cfdd74` | MIT | **Rejected:** its lifecycle planning, TDD, code review, security, and UI skills substantially overlap the project's current PO, FE, QA, database/security, Tech Lead, and UI/UX playbooks. |
| [Egonex-AI/Understand-Anything](https://github.com/Egonex-AI/Understand-Anything), release `v2.9.8`, commit `b861852dda79273bd9d2e01c3160d42e2df510d2` | MIT | **Rejected for now:** generates a code-knowledge graph and requires tool/runtime plus graph-freshness upkeep; current docs and project size do not justify that maintenance cost. |
| [ComposioHQ/awesome-claude-skills](https://github.com/ComposioHQ/awesome-claude-skills), observed `master` HEAD `be2a406907dbc61b73e6827ded415c96139d13a2` (2026-12-03; no release pin recorded) | GitHub API reports no repository-level SPDX license; README declares Apache-2.0 and says individual skills may have different licenses | **Discovery only; no blanket installation.** It is a catalog plus service-automation skills, not one ShopeeLin workflow. Assess each candidate's exact source, license, permissions, and external-service needs before adopting it. |
| [tt-a1i/archify](https://github.com/tt-a1i/archify), commit `3dccf81688933b5a019b2487c806ccf2c54e840b` (no tag used) | Repository Apache-2.0; selected `test-value` skill has its own MIT license, retained at `.agents/skills/test-value/LICENSE` | **Adopted:** `test-value` for risk/cost-based test selection during feature work or review, and for explicitly requested slow/flaky/brittle/redundant-test audits. It does not authorize weakening financial, security, accessibility, or release protection. The image spelling `tt-ali` returns 404; the repo used here is `tt-a1i` (digit one). |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable), skill tag `skill-v4.13.0`, peeled commit `ffa209d130a8f7dd46f63b461d26c7d3f0a32911` | Apache-2.0 | **Rejected for now:** substantial overlap with UI/UX Pro Max; its visual tooling includes a self-contained binary launcher/download path that would add another toolchain to review. |

All tag-pinned rows include the commit resolved by `git ls-remote`, or the image-supplied pin already reviewed. The catalog row has only an observed `master` HEAD, not a release tag. Recheck upstream before any later adoption.

## ECC (additional reference, not in the image)

- **Source and pin:** [affaan-m/ECC v2.2.3](https://github.com/affaan-m/ECC/tree/v2.2.3), peeled commit `c05b2d6614f62f6db0047669aa4eefb223d478f9`.
- **License:** MIT; full text and attribution at `docs/licenses/ECC-MIT-LICENSE.txt`.
- **Adopted:** `contract-first` for independently developed consumer/provider boundaries (including typed Supabase RPC/Storage assumptions), and `security-review` for authentication, input, uploads, payment, credentials, and external inputs. Both remain subordinate to ShopeeLin playbooks.
- **Excluded:** no global Codex plugin/config, hooks, MCP servers, scripts, dependencies, or broad skill bundle. ECC's TDD/verification-loop were not adopted because their blanket coverage/full-suite requirements conflict with ShopeeLin's scoped QA strategy.
- **Sources:** [contract-first](https://github.com/affaan-m/ECC/blob/v2.2.3/skills/contract-first/SKILL.md), [security-review](https://github.com/affaan-m/ECC/blob/v2.2.3/skills/security-review/SKILL.md).

## Adoption controls

- Product specs, approved decisions, technical/security rules, user authorization, and release gates always take precedence over generic skill text and examples.
- Preserve each adopted skill's exact source pin and required license. Keep project-specific adapters separate from upstream content and record any exclusions or adaptations here.
- Skill review is a manual Tech Lead responsibility before release planning and every new adoption. Do not add automatic skill installers, update checks, or periodic hooks.
