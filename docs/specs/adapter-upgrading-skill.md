# adapter-upgrading skill

## Context

The skills are the product; examples are worked proofs. When `@hfe/core` (or a grid
library) ships a new version, the examples and skill docs drift. The
`adapter-upgrading` skill is the documented workflow for burning that drift down.
Deliberately NOT written yet: it needs a real upgrade to validate against, and none
has happened. Write it during the first real `@hfe/core` version bump — the bump is
the test fixture.

## What the skill should contain (draft scope)

1. Trigger: core or grid-library version bump lands (or `pnpm verify` reddens after
   a dependency update).
2. Workflow: bump the dependency everywhere it's pinned (examples' package.json
   ranges move together) → `pnpm install` → `pnpm verify` → for each failure,
   root-cause against the changelog before touching example code (upstream behavior
   change vs. genuine breakage — the hyperformula 3.4.0 fn-help-popup-size incident
   is the canonical example: taller popup relocated a test's drag-start cell) → run
   the `regenerate-adapter-docs` skill so features.md reflects the new core surface
   → append version-specific traps to gotchas.md.
3. Rules it must carry: dependency-version parity matters (byte-equal adapter code
   behaves differently across library majors — the MUI v7/v8 Enter-newline case);
   kill long-lived dev servers after a bump (Vite only re-optimizes deps at
   startup); suite scenarios may encode size/geometry assumptions a version bump
   invalidates — fix the scenario's assumption, don't pin the old version. The
   ported adapter unit suites (`ag-grid-adapter`, `mui-data-grid-example` tests)
   are the version-bump early-warning layer: a unit failure localizes exactly
   which mapping/session/routing piece broke, something an e2e timeout can't.

## Acceptance

Skill file at `.claude/skills/adapter-upgrading/SKILL.md` (≤200 LOC, no dates, no
comments-in-code rules apply to any code snippets), validated by actually driving
one real version bump with it; AGENTS.md TODO entry removed.
