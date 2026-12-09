# Docs demos

Real runnable usage synced from the Material UI and MUI X docs. Use these instead of writing demo code from scratch.

## One component

```bash
mui demos Button                          # DEMO / SECTION / DESCRIPTION table
mui demos Switch ControlledSwitches       # prints the .tsx source
mui demos Switch ControlledSwitches --js  # the docs' own JavaScript version
```

Names are PascalCase, the way they're exported: `Chip`, `TextField`.

## Which docs

The first line on stderr names the source:

- inside a material-ui or mui-x clone (any branch, a PR's too): its docs source (`docs/data/material/components`, `docs/data/<product>`), so a component the branch adds has its demos
- else the markdown docs the project's `@mui/material` ships (9.5.0 and later, PR builds included), so the demos match the installed version
- else the CLI's copy of the Material UI 9.4.0 docs

`--build <spec>` picks another: `--build https://pkg.pr.new/mui/material-ui/@mui/material@<commit>` reads that PR build's docs, `--build cli` the CLI's copy. `--json` carries the source as `from` (kind, version, page path). `--js` works when that source has a JavaScript version of the demo. MUI X packages ship no docs, so outside a mui-x clone MUI X demos come from the CLI's copy (MUI X 9.14.0). Composing (below) always uses the CLI's copy.

## MUI X (DataGrid, Charts, DatePickers, TreeView)

```bash
mui demos DataGrid                        # every demo of the product, with its FEATURE
mui demos DataGrid filtering              # one feature's demos (SECTION column)
mui demos DataGrid QuickFilteringGrid [--js]
```

A component name resolves to its product too (`BarChart` → Charts, `DatePicker` → DatePickers, `RichTreeView` → TreeView). A few demo names appear on more than one feature page; for those the CLI asks for the feature: `mui demos TreeView rich-tree-view/ordering FileExplorer`.

PLAN (community / pro / premium) comes from the packages each demo imports. A `pro` or `premium` demo needs a commercial license; say so before handing it over. Feature names are the docs URL segments and can hold a `/` (`rich-tree-view/editing`).

Demo names are the DEMO column **verbatim: case-sensitive PascalCase**. A miss prints the valid candidates; use one of those, don't guess variants. `--copy` writes the user's system clipboard (only useful when the user asked for that).

## Several demos → ONE runnable file

```bash
mui demos Button BasicButtons,OutlinedButtons                  # one component: a comma list
mui demos DataGrid QuickFilteringGrid,ServerFilterGrid
mui demos Switch:BasicSwitches Checkbox:Checkboxes Tabs:BasicTabs \
  --theme ./src/theme.ts -o composed-demos.tsx                 # across components: Component:Demo picks
mui demos DataGrid:QuickFilteringGrid Charts:LineDataset -o demos.tsx
```

When composing, every argument is a `Name:Demo` pick (`DataGrid/<feature>:<Demo>` only for a name on several pages), or the demo slot holds a comma list. `--theme` or `-o` with one demo composes that demo too.

- Imports dedupe. Name collisions get a suffix (`label` → `label2`) with every usage rewritten; strings and property keys are left alone. Trust the rename notes it prints.
- `--js` composes the docs' own JavaScript versions.
- `--theme` wraps everything in `<ThemeProvider>`, imported relative to `-o`.
- A `needs:` note lists packages beyond `react` + `@mui/material` that the file imports (e.g. `@mui/icons-material`, `@mui/x-data-grid`). No note means the file runs on `@mui/material` alone. Install the listed packages where the file will run; the CLI reports them, it doesn't install them.
- Demos that import docs **data files** (`./top100Films`, MUI X's shared `../dataset/weather`) pull them in, flattened next to the output with the imports rewritten to `./<name>`. With `-o` the files are written next to the output (`emitted: top100Films.ts (data file of ComboBox)`). Without `-o`, a `data file needed:` note says to rerun with `-o` or take the sources from `--json` (`data.assets`). An `unresolved:` note means the data file was never captured, so the output won't run as is; tell the user.
- Without `-o`, the source goes to stdout and the notes to stderr, so pipes stay clean.
