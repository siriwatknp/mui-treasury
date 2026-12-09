---
name: mui-cli
description: Material UI and MUI X docs demos and measured pictures with the `mui` CLI. `demos` lists a component's docs demos, prints one as code, or composes several into one runnable file. `annotate` renders a component in Chrome and draws its height, padding, margin, gap and icon on a PNG, also from a Material UI PR build or inside a material-ui or mui-x clone. Use when you need real usage code for a Material UI or MUI X component, when checking how a component looks or measures, or when reviewing a Material UI or MUI X change before it ships.
allowed-tools: Bash(mui:*) Bash(npx:*)
---

# Material UI docs demos and pictures with mui-cli

Run `mui doctor` first in a new project. It checks Material UI v9, Google Chrome and the packages rendering needs, and prints the install command for anything missing.

## Docs demos

Real usage synced from the Material UI and MUI X docs. Use them instead of writing demo code from scratch.

```bash
mui demos Button                               # the DEMO / SECTION / DESCRIPTION table
mui demos Button BasicButtons                  # one demo's .tsx source (--js for the docs' JavaScript)
mui demos Button BasicButtons,OutlinedButtons  # several demos composed into ONE runnable file
mui demos Button:BasicButtons Chip:BasicChips -o demos.tsx --theme ./src/theme.ts
```

The demos come from the build you're working with, and the first line on stderr says which: inside a material-ui or mui-x clone, its docs source (a component the branch adds included); else, for Material UI, the docs the project's `@mui/material` ships (9.5.0 and later); else the CLI's copy. `--build <pkg.pr.new link>` reads a PR build's docs. Composing always uses the CLI's copy.

Details, MUI X products and the notes a composed file prints: `references/demos.md`.

## Pictures

```bash
mui annotate Button --props size=small          # height, padding, margin, gap and icon drawn on the component
mui annotate MenuItem --demo ./MyMenu.tsx       # the component inside your own demo file
```

Open every PNG it prints and look at it before you describe the result. Quote the measured values from the output; don't estimate them from the picture.

## Reviewing a Material UI or MUI X change

- Inside a material-ui or mui-x clone, `mui annotate` renders the clone's source. An edit shows in the next run, and nothing is written into the clone.
- `--build <pkg.pr.new link pinned to a commit>` renders a PR's build; `--build 9.3.0` renders a release. Run once per build and compare the PNGs. Every run prints the build it rendered.
- `mui demos <NewComponent>` inside the PR's clone, or with `--build <its pkg.pr.new link>`, lists the PR's own demos for a component it adds.
- A component the PR adds needs `--demo` to annotate: the PR's docs demo file, or its link pinned to the commit. The link also picks that commit's PR build.

Slots, MUI X parts, label collisions and builds: `references/pictures.md`.
