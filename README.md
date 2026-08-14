# formula-builder-recipes

Worked examples ("recipes") of FormulaBuilder grid adapters, plus Claude skills that
help you — or your coding agent — build an adapter for your own grid.

## Support policy

Recipes are examples, not supported products. Copy them into your app and adapt
freely; there is no semver contract on example code. The quality bar every example
meets: the shared black-box conformance suite (36 scenarios) passes, and the demo is
feature-faithful to the adapter it showcases.

## What's here

- `examples/<grid>[/<framework>]` — one self-contained app per recipe:
  `plain-table` (the minimal reference), `tanstack/react`, `mui-data-grid`, and
  `ag-grid/{js,react,vue,angular}` sharing one framework-agnostic adapter.
  Adapter code lives inside each example under `src/adapter/`, cleanly separable.
- `e2e/` — the conformance suite every example page must pass.
- `.claude/skills/` — adapter-authoring guidance for agents: feature inventory,
  page contract, hard-won gotchas, and a doc-regeneration skill.

## Building an adapter for your own grid

Start a Claude session in this repo and ask it to build an adapter for your grid —
the `adapter-authoring` skill drives the workflow. Working by hand instead: read
`.claude/skills/adapter-authoring/references/features.md` (what to build),
`references/page-contract.md` (how the suite verifies it), and copy the conformance
suite into your app per the page contract's copy-out section (three files + one
descriptor literal).

## Running

`pnpm install`, then `pnpm --filter <example> dev` for one demo, `pnpm verify` for
the full gate (build + lint + typecheck + unit + e2e).

TODO(publish): `@hfe/core` currently resolves via a local `link:` override in the
root package.json. Before this repo goes public it must come from the npm registry —
examples already declare real semver ranges, only the override goes.
