<br>
<p align="center">
  <a href="https://hyperformula.handsontable.com/">
    <picture>
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/handsontable/hyperformula/develop/resources/hyperformula-logo-black.svg"/>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/handsontable/hyperformula/develop/resources/hyperformula-logo-white.svg"/>
      <img width="420" alt="HyperFormula" src="https://raw.githubusercontent.com/handsontable/hyperformula/develop/resources/hyperformula-logo-black.svg"/>
    </picture>
  </a>
</p>

<p align="center">
  <strong>FormulaBuilder adapter recipes: add a formula editor to any data grid</strong>
</p>

<p align="center">
  <a href="https://npmjs.com/package/hyperformula"><img src="https://img.shields.io/npm/v/hyperformula.svg?label=hyperformula" alt="hyperformula on npm"></a>
  <a href="https://npmjs.com/package/hyperformula-ui"><img src="https://img.shields.io/npm/v/hyperformula-ui.svg?label=hyperformula-ui" alt="hyperformula-ui on npm"></a>
</p>

---

Worked recipes for connecting FormulaBuilder, the [HyperFormula](https://hyperformula.handsontable.com/) formula editor, to popular data grids. Each recipe is a small working app with an adapter you can copy into your own project. The repo also includes agent skills that help you or your coding agent write an adapter for a grid that isn't covered here.

## What's inside

| Recipe | Grid | Framework |
| --- | --- | --- |
| [`plain-table`](examples/plain-table) | HTML `<table>`, the minimal reference | vanilla TS |
| [`tanstack/react`](examples/tanstack/react) | TanStack Table | React |
| [`mui-data-grid`](examples/mui-data-grid) | MUI X Data Grid | React |
| [`ag-grid/{js,react,vue,angular}`](examples/ag-grid) | AG Grid, one shared adapter | JS, React, Vue, Angular |

- Each recipe is a self-contained app. Its adapter lives in `src/adapter/` and can be copied into your app as is.
- [`e2e/`](e2e) is a black-box conformance suite of 36 scenarios that every recipe passes.
- [`.agents/skills/`](.agents/skills) holds adapter-authoring guidance for agents: a feature inventory, the page contract, gotchas learned the hard way, and a docs-regeneration skill.

Using Handsontable? It ships FormulaBuilder as a built-in plugin, so you don't need an adapter.

## Build an adapter for your own grid

Open this repo in your coding agent and ask it to build an adapter for your grid. The [`adapter-authoring`](.agents/skills/adapter-authoring/SKILL.md) skill drives the workflow.

To work by hand, read these in order:

1. [`features.md`](.agents/skills/adapter-authoring/references/features.md): what to build.
2. [`page-contract.md`](.agents/skills/adapter-authoring/references/page-contract.md): how the suite verifies it.
3. The page contract's copy-out section: how to run the conformance suite in your app (three files and one descriptor).

## Installation and usage

```bash
pnpm install
pnpm --filter plain-table-example dev   # run one recipe
pnpm verify                             # build + lint + typecheck + unit + e2e
```

## Support policy

Recipes are examples, not supported products. Copy them into your app and change them freely; example code has no semver contract. Every recipe passes the conformance suite and matches the feature set of the adapter it shows.

## License

The recipes are MIT. See [`LICENSE.txt`](LICENSE.txt). Copy them into your app under that license.

The packages they install keep their own licenses: [`hyperformula-ui`](https://www.npmjs.com/package/hyperformula-ui) is MIT, and the [HyperFormula](https://hyperformula.handsontable.com/) engine is GPL-3.0-only or commercial. Each grid library has its own license as well.
