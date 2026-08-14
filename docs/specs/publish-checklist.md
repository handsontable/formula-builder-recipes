# Publish checklist — making this repo public

Run top to bottom the day the repo goes public. Most items depend on
[npm-switch](npm-switch.md) landing first.

1. [npm-switch](npm-switch.md) complete (registry install, no link overrides, no
   TODO(publish) markers).
2. Fresh-clone `pnpm install && pnpm verify` green on a machine with no sibling
   checkouts (also part of npm-switch acceptance — re-confirm on the publish day).
3. LICENSE file added (choice pending — match the core package's license).
4. Repo description + topics set on the hosting platform; README is the landing
   page — re-read it for staleness (example list, commands).
5. Decide public issue policy: recipes are unsupported examples (README states
   this) — consider disabling issues or adding a template pointing at the support
   policy.
6. FormulaBuilder product docs link here (the repo's reason to exist) — coordinate
   the docs PR.
7. Delete this file's completed items or the whole file once done; update the
   AGENTS.md TODO section.

## Acceptance

Public clone by an outsider: install + verify green; README accurately describes
what they get; no dead links in any .md (`grep -rn "](" --include='*.md' .` spot
check).
