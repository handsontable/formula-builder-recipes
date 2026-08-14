---
name: regenerate-adapter-docs
description: Use when regenerating or refreshing features.md after a @hfe/core version bump or IGridAdapter API change — the wholesale-rewrite procedure and the canonical spec for the doc's structure.
---

# Regenerating adapter docs

`features.md` (`.claude/skills/adapter-authoring/references/features.md`) is derived from `@hfe/core` sources, not hand-maintained incrementally. When core's `IGridAdapter` surface, keymap, or conformance suite changes, rewrite the whole file from these inputs — never patch a paragraph in place. This skill is the structure's canonical home: if features.md and this skill ever disagree on shape, fix features.md to match this skill, not the reverse.

## Inputs

Read these, all package-relative (never a `formula-builder` repo path — that repo is not this repo's dependency; `@hfe/core` ships as an installed npm package):

- `@hfe/core` — `src/adapter/types.ts` (the full `IGridAdapter` surface: roles, optional members, data types), `src/formulaEditor/keymap.ts` (commit-direction mapping, point-mode bindings, Escape ladder), and `src/theme/cssText.ts` (the `--hfe-*` CSS custom property set, for the design-token-parity section).
- `e2e/tests/conformanceSuite.ts` — every scenario title, grouped by describe scope; the doc's only source for "Proven by" claims.
- `examples/plain-table/src/adapter/` — the reference implementation; every "Reference" line points into this directory (or `examples/plain-table/src/*.ts` for host-owned wiring like `plainTableSheet.ts`, `main.ts`).
- `.claude/skills/adapter-authoring/references/page-contract.md` — the conformance scopes and capability/selector fields; cross-check feature-map scenario grouping against it.

Core's architecture invariants (`ARCHITECTURE.md` in the core repo) are NOT shipped in the `@hfe/core` npm package today — TODO(publish): link once core docs get a public home. Until then, the invariants live restated in features.md's "What core owns vs what you own" section; carry that section forward as-is unless the current `types.ts`/`keymap.ts` contradicts a specific claim, in which case fix only the contradicted line.

## Required output structure

This is the spec, not a description — a regenerated features.md must match it exactly, and stay **≤200 LOC**: compress prose (single dense sentences/lines, not multi-sentence paragraphs), never drop a fact — every member, scenario, tip, and appendix entry the current file has must survive the rewrite in some line.

1. **Header.** One dense paragraph (behavior-first, black-box, named source of truth) ending with "The appendix indexes every member to its section." (required, not free prose — it's the reader's pointer to the appendix's regeneration-checklist role), then the link-policy sentence in spirit: repo-relative for this repo's files; `@hfe/core` references name the file within the installed package (e.g. "`@hfe/core` — `src/adapter/types.ts`"), never a path into the `formula-builder` repo.
2. **Feature map table** — columns exactly: `Feature | User behavior | IGridAdapter members | Conformance scenarios (e2e/tests/conformanceSuite.ts) | plain-table reference`. One row per section below, same order.
3. **One section per feature**, titled from the user's point of view (verb phrase describing what they see/do, never a member/class name). Each section is one dense paragraph followed by 0-1 tip bullet(s), covering in order: the user-visible behavior + mechanics; `Members:` the exact list (mark optional `?`/"(optional)"; for a feature with no dedicated members, "Members: none on `IGridAdapter`" + what the host does instead — a renderer convention, a negative obligation); `Proven by:` the exact quoted scenario title(s) matching `conformanceSuite.ts` verbatim, **or**, for a feature with no scenario yet, the literal phrase "not suite-verified" — state the gap honestly, never invent coverage; `Reference:` the plain-table file(s)/member names implementing it. Tip bullet(s): source-derivable facts only (a constraint, a reusable helper, a scenario that catches a specific mistake) — no war stories; compress multiple tips into one bullet with semicolons rather than dropping any.
4. **"What core owns vs what you own"** — the carried-forward architecture invariants (see Inputs): what core owns, what the adapter/host owns, the `commentsToN`/`nToComments` boundary, HF-space addressing. 4 one-line bullets.
5. **"Appendix: member coverage index"** — grouped compact lines, not a per-member table: one line per section, `**Section title:** member, member, ...` (mark optional members "(optional)"), covering every `IGridAdapter` member exactly once (state the total + per-role breakdown in the intro line, e.g. "32: 13 GridPickSurface, 4 GridNavigation, 13 GridEditLifecycle, 1 optional GridHeaderPickSurface, destroy"). Then one line for the `GridGeometry` provider list (attributed to "Mounting the editor on a grid", which consumes it entirely), then one flat unattributed line for the remaining exported data types (`Direction`, `CellAddress`, `GridSelection`, etc. — cross-cutting shapes with no owning section; a plain enumeration is correct, not a gap). This appendix is the regeneration checklist for "Verify" step 2 below — every member must appear exactly once, in exactly one group.

## Rules

- Rewrite wholesale. Never patch a paragraph, table row, or tip in isolation — regenerate the whole file from the inputs so structure and content can't drift section-by-section.
- **features.md stays ≤200 LOC.** When the source inputs grow (a new feature, a new tip), compress existing prose further before considering a rewrite that would exceed the budget — density over length, never a dropped fact to make room.
- Never touch `gotchas.md`. War stories, bug-won grid-specific traps, and "we hit this live" evidence belong there, not in features.md — leave any surfaced during the rewrite out of it entirely.
- User-perspective framing is mandatory: section titles, the feature-map's "User behavior" column, and each section's opening clause describe what the user sees/does, not which method fired.
- Every claim must be greppable against a real source file — a member name against `types.ts`, a scenario title against `conformanceSuite.ts`, a reference path against the actual file tree, a CSS variable against `cssText.ts`. No claim survives the rewrite unless the grep in "Verify" passes.
- Keep the link-policy note: repo-relative for this repo's files, package-relative (`@hfe/core` — `src/...`) for core's; never a `formula-builder` repo path anywhere.
- No dates in this file or features.md — git history carries chronology, not prose.
- Output lands as a PR/diff for human review — never a silent overwrite. Present the full rewritten file as a diff; do not commit or merge without review.

## Verify

Run every check before presenting the diff:

1. Extract the full `IGridAdapter` surface from `@hfe/core`'s `src/adapter/types.ts`: every member per role, every optional member, every exported data type.
2. Diff both directions against the appendix's grouped member lines: every extracted member appears exactly once across all groups (catches a dropped member); every appendix entry still names a member that exists in `types.ts` (catches a stale one after a core rename/removal).
3. Grep every quoted "Proven by" scenario title against `e2e/tests/conformanceSuite.ts` verbatim — a title that doesn't match exactly is stale/paraphrased and must be fixed to the real title; a feature with no scenario must say "not suite-verified", not a fabricated title.
4. Grep every "Reference" path (file and named function/member) against the actual `examples/plain-table/src/adapter/` and `examples/plain-table/src/` tree, and every CSS-variable claim against `@hfe/core`'s `src/theme/cssText.ts` — a moved/renamed/misnamed reference fails silently otherwise.
5. Grep the file for any `formula-builder` repo-relative path, any link that isn't this-repo-relative or `@hfe/core` package-relative, or any bare `20\d\d` date — zero matches required for all three.
6. `wc -l` the file — must be ≤200.
