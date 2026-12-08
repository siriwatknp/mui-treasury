# Docs demos

Real runnable usage synced from the Material UI and MUI X docs. Use these instead of writing demo code from scratch.

## One component

```bash
mui demos Button                          # DEMO / SECTION / DESCRIPTION table
mui demos Switch ControlledSwitches       # prints the .tsx source
mui demos Switch ControlledSwitches --js  # the docs' own JavaScript version
mui demos tag                             # aliases resolve: tag → Chip, input → TextField
```

## MUI X (data-grid, charts, date-pickers, tree-view)

```bash
mui demos data-grid                       # every demo of the product, with its FEATURE
mui demos data-grid filtering             # one feature's demos (SECTION column)
mui demos data-grid filtering QuickFilteringGrid [--js]
```

PLAN (community / pro / premium) comes from the packages each demo imports. A `pro` or `premium` demo needs a commercial license; say so before handing it over. Feature names can hold a `/` (`rich-tree-view/editing`).

Demo names are the DEMO column **verbatim: case-sensitive PascalCase**. A miss prints the valid candidates; use one of those, don't guess variants. `--copy` writes the user's system clipboard (only useful when the user asked for that).

## Several demos → ONE runnable file

```bash
mui demos Button BasicButtons,OutlinedButtons                  # one component: a comma list
mui demos data-grid filtering QuickFilteringGrid,ServerFilterGrid
mui demos Switch:BasicSwitches Checkbox:Checkboxes Tabs:BasicTabs \
  --theme ./src/theme.ts -o composed-demos.tsx                 # across components: Component:Demo picks
mui demos data-grid/filtering:QuickFilteringGrid charts/lines:LineDataset -o demos.tsx
```

When composing, every argument is a `Component:Demo` pick (MUI X: `<product>/<feature>:<Demo>`), or the demo slot holds a comma list. `--theme` or `-o` with one demo composes that demo too.

- Imports dedupe. Name collisions get a suffix (`label` → `label2`) with every usage rewritten; strings and property keys are left alone. Trust the rename notes it prints.
- `--js` composes the docs' own JavaScript versions.
- `--theme` wraps everything in `<ThemeProvider>`, imported relative to `-o`.
- A `needs:` note lists packages beyond `react` + `@mui/material` that the file imports (e.g. `@mui/icons-material`, `@mui/x-data-grid`). No note means the file runs on `@mui/material` alone. Install the listed packages where the file will run; the CLI reports them, it doesn't install them.
- Demos that import docs **data files** (`./top100Films`, MUI X's shared `../dataset/weather`) pull them in, flattened next to the output with the imports rewritten to `./<name>`. With `-o` the files are written next to the output (`emitted: top100Films.ts (data file of ComboBox)`). Without `-o`, a `data file needed:` note says to rerun with `-o` or take the sources from `--json` (`data.assets`). An `unresolved:` note means the data file was never captured, so the output won't run as is; tell the user.
- Without `-o`, the source goes to stdout and the notes to stderr, so pipes stay clean.
