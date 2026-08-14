# Resolving the ARCHITECTURE.md reference in features.md

## Context

features.md points adapter authors at core's `ARCHITECTURE.md` for the invariants
behind "what core owns vs what you own" (errors render through the host; selection
UX is host-owned; the comment-metadata boundary is core-internal). That file lives
in core's source repository but is NOT shipped inside the `@hfe/core` npm package
(`files: ["dist", "src"]` — the `.ai/` docs directory is excluded), so once users
install core from the registry the reference is a dead end. A `TODO(publish)`
marker in features.md tracks it.

## Options

1. **Inline as canonical (recommended, zero external changes):** features.md's
   "What core owns vs what you own" section already restates every invariant an
   adapter author needs. Declare it canonical for this repo: delete the external
   reference and the TODO marker; the `regenerate-adapter-docs` skill already
   carries the invariants forward on regeneration ("carry forward unless core
   source contradicts").
2. Ship the doc in the core package (`files` gains the doc path) — requires a core
   repo change and keeps a cross-repo dependency alive; only worth it if the core
   team wants the doc public anyway.

## Acceptance (option 1)

features.md has no reference to ARCHITECTURE.md and no TODO(publish) on it; the
"What core owns" section header notes it is the canonical invariant statement for
adapter authors; regenerate-adapter-docs SKILL.md's input list drops the
ARCHITECTURE.md TODO line the same way.
