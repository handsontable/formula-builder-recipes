# Switch @hfe/core from local link to npm

## Context

Every example's `package.json` declares `"@hfe/core": "^0.0.1"`, but that package is
not yet published to any registry. Installs work only because the root
`package.json`'s `pnpm.overrides` redirects `@hfe/core` to a local checkout of the
core package on the maintainer's machine. Consequences: a fresh clone on any other
machine cannot `pnpm install`, and this repo cannot go public in this state. The
`TODO(publish)` markers in README.md and
`.claude/skills/adapter-authoring/references/features.md` track the same debt.

## Preconditions

`@hfe/core` published to the npm registry at a version satisfying `^0.0.1` (or bump
every example's range to whatever version ships — they must all move together).

## Steps

1. Delete the `@hfe/core` entry from `pnpm.overrides` in the root `package.json`.
2. `pnpm install` — lockfile now resolves `@hfe/core` from the registry.
3. `pnpm verify` — full gate must stay green. Watch for: features that relied on the
   linked build's unpublished state (fn-help metadata needs hyperformula >= 3.4.0's
   instance API — already a registry dependency, should be unaffected).
4. Remove the `TODO(publish)` paragraph from README.md and the `TODO(publish)`
   marker in features.md (grep `TODO(publish)` — all hits must go).
5. Fresh-clone test on a clean machine or temp dir outside any workspace:
   `git clone … && pnpm install && pnpm verify` must pass with no local siblings.

## Acceptance

`grep -rn "link:" package.json` empty; `grep -rn "TODO(publish)" --include='*.md' .`
empty (excluding node_modules); fresh-clone verify green.
