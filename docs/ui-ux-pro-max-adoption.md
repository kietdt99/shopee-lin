# UI/UX Pro Max adoption

ShopeeLin vendors the `ui-ux-pro-max` skill from [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), pinned to tag `v2.15.0` at commit `a38d04c3d5c298c851dbe5e6ee1965ee3de42cb5`. Upstream `skill.json` at that tag declares `version: 2.13.0`; the repository tag is the source pin. The skill is MIT-licensed; retain the accompanying `LICENSE` and upstream attribution when updating it.

Use it as **supplementary design guidance** for focused UI/UX work. ShopeeLin's product specification, approved decisions, existing design tokens, business rules, coding rules, and release/QA gates take precedence. A search result is a recommendation, not approval to change product direction or visual identity.

For ShopeeLin, prefer targeted local searches for React, mobile/responsive layout, accessibility, and interaction topics, for example `python .agents/skills/ui-ux-pro-max/scripts/search.py "mobile touch target" --domain ux` or `python .agents/skills/ui-ux-pro-max/scripts/search.py "React rendering" --stack react`. If a Python runtime is unavailable, inspect the bundled data/references directly; do not install one just to use the skill. Do not auto-retone the application, replace the approved ShopeeLin palette, generate a second design system, or persist new design tokens based only on this skill. Keep normal implementation review and QA/release gates.

Use generic query terms only. Never include private customer information, email addresses, account identifiers, order or payment records, QR payloads, or payment images in search queries or send them to external services. Do not run upstream installers/update commands or install packages as part of using the vendored guidance. The vendored skill and its bundled data/references/scripts are the pinned local source; updates require an explicit reviewed task.

For repository hygiene, trailing whitespace was stripped from `scripts/design_system.py` after vendoring. This is a formatting-only adaptation; the source tag and functional code remain unchanged.
