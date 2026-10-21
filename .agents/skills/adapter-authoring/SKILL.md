---
name: adapter-authoring
description: Use when building a new FormulaBuilder grid adapter or a new example in this repo — feature inventory, page contract, and the conformance done-signal.
---

# Adapter authoring

Workflow:
1. Read `references/features.md` — the feature inventory: every adapter feature, the
   `IGridAdapter` members behind it, the conformance scenarios proving it, and tips.
2. Read `references/page-contract.md` — your done-signal is the conformance suite green.
3. Read the reference implementation: `examples/plain-table/src/adapter/` (smallest
   complete IGridAdapter) and its example wiring in `examples/plain-table/src/`.
4. If targeting ag-grid, mui-data-grid, or tanstack-table — or whenever host events
   behave strangely (editor closing itself, stale geometry, stolen focus) — check
   `references/gotchas.md`: bug-won, grid-specific traps with evidence pointers.
5. Implement your adapter inside your example (`src/adapter/`), wire the demo page,
   register a descriptor in `e2e/tests/examples.ts`.
   The page SHELL (h1, hint line, `.app`/`.grid-wrap` layout, bar-to-grid gap) must be
   1:1 with the existing examples — copy an existing example's shell markup + CSS
   verbatim and only restyle the grid area; see page-contract's Chrome conventions.
6. Run `pnpm test:e2e` until green; port-specific unit tests only for behavior the
   suite cannot reach. For adapter-internal pure-logic pieces — index/coordinate
   mapping, edit-session state, pick routing — write the failing unit test FIRST
   (engine fakes only, no real HyperFormula), then implement against it. Port/adapt
   the nearest existing example's test shapes rather than inventing new ones.
