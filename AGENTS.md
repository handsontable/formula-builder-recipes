# formula-builder-recipes — agent guide

Examples of FormulaBuilder grid adapters. Skills are the product; examples are
worked proofs. Demo is source of truth: adapter code lives inside its example under
`src/adapter/`, cleanly separable for copy-out.

## Layout

- `examples/<grid>[/<framework>]/` — framework segment ONLY for grids that are
  multi-framework by nature (tanstack, ag-grid). plain-table and mui-data-grid stay flat.
  A multi-framework grid's shared `examples/<grid>/adapter/` needs its own `package.json` +
  `tsconfig.json` to resolve imports, and exposes one `withFormulaBuilder(options)` factory each
  framework demo calls with an explicit `container` — see `features.md`'s "Multi-framework grid
  families" section.
- `examples/plain-table/` — the reference example: smallest possible adapter, fullest tests.
- `e2e/` — shared conformance suite, black-box, parameterized by per-example descriptor.
- `.claude/skills/adapter-authoring/` — start here to build a new adapter.

## Commands

- `pnpm build` / `pnpm test` / `pnpm typecheck` — all packages (`pnpm --filter <name>` scopes).
- `pnpm test:e2e` — conformance suite (starts example dev servers itself).
- `pnpm verify` — full gate (build + lint + typecheck + unit + e2e).
- `pnpm --filter <example> dev` — run one example (long-running; humans only).

## Rules

- Examples are copy-paste self-contained: real semver in every example package.json,
  never `workspace:*`; no shared workspace packages — duplicate small helpers/datasets.
- New example = new page satisfying `.claude/skills/adapter-authoring/references/page-contract.md`
  + a descriptor in `e2e/tests/examples.ts` + conformance suite green.
- Biome formats/lints everything: `pnpm check`.
- No comments of any kind — no inline comments, no JSDoc (this repo has no public API).
- Skill/reference markdown (`.claude/skills/**/*.md`) stays under 200 LOC per file — density over length; compress prose, never drop a fact.
- Adapter-logic changes are test-first: write a failing unit test in the adapter's `tests/`
  first (engine fakes only, no real HyperFormula), then implement. The e2e suite stays the
  black-box contract; units own the logic e2e can't reach (index/coordinate mapping, edit-session
  state, pick routing).

## TODO (follow-ups for a fresh session)

Each item has a full-context spec in `docs/specs/` — read it before starting;
nothing here depends on any prior conversation.

- [npm switch](docs/specs/npm-switch.md) — replace the local `@hfe/core` link
  override with the published registry package; kills all TODO(publish) markers.
- [Publish checklist](docs/specs/publish-checklist.md) — steps for making the repo
  public (depends on npm switch).
- [adapter-upgrading skill](docs/specs/adapter-upgrading-skill.md) — write during
  the first real `@hfe/core` version bump (the bump is the test fixture); draft
  scope + hard-won rules are in the spec.
- [Core-invariants reference](docs/specs/core-invariants-reference.md) — features.md
  points at a doc that isn't shipped in the npm package; recommended fix is
  declaring features.md's own invariants section canonical (decision pending).
