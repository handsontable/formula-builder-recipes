# plain-table example

Smallest possible FormulaBuilder integration: a plain `<table>` host with no grid library.
The adapter (`src/adapter/`) implements `IGridAdapter` against raw DOM `<td>` cells.

## Run

```bash
pnpm install
pnpm --filter plain-table-example dev
```

Open http://localhost:5173/. Double-click a cell to edit it inline; type a formula
(e.g. `=1+1`) and press Enter to commit.

## Structure

- `src/adapter/` — `PlainTableAdapter`, the adapter for a plain `<table>`. It lives inside the
  example, so the example stays copy-paste self-contained.
- `src/plainTableSheet.ts` — wires the adapter, selection, and `FormulaBuilder` together.
- `src/data.ts` — sample dataset + HyperFormula engine setup.
- `src/main.ts` — entry point.
