# Pictures: annotate

Open every PNG it prints and look at it before you describe the result. `--shot <file>` sets the path. `--theme <file>` renders under a theme module; when the theme names a custom font family, pass `--font <package>` (e.g. `@fontsource/inter`) or `--font "Family=<file>"`, or `--skip-font` to accept the fallback fonts.

```bash
mui annotate Button --props size=small --theme ./src/theme.ts  # the component with its height, padding, gap and icon drawn on it, plus its margin when it styles one (--aspects adds width or margin)
```

MUI X Data Grid: `--slot` names the theme key (`styleOverrides.<slot>`, e.g. `cell`, `columnHeader`, `toolbar`, `cellCheckbox`, `skeletonLoadingOverlay`, `editInputCell`, `root--densityCompact`). Each slot renders on a grid set up to show it (checkbox selection, loading, editing, column groups, the column menu or columns panel opened…). A slot only Pro/Premium, a drag or a focus shows says so instead of drawing; a slot not in the render, hidden or 0-sized exits 1 with which one. `DataGridPro` / `DataGridPremium` share the `MuiDataGrid` key. Slots only they render (pinned columns/rows, row grouping, aggregation, tree data, detail panel, reorder, header filters, cell selection, pivot sidebar, AI assistant) draw on a `DataGridPremium` when the project has `@mui/x-data-grid-premium` (else annotate names the package to add); without a license key MUI's "missing license" watermark shows in the picture.

MUI X Date Pickers: annotate the part, by its theme key — `DateCalendar`, `DayCalendar --slot weekNumber`, `PickerDay`, `PickersCalendarHeader`, `TimeClock`, `ClockPointer --slot thumb`, `DigitalClock --slot item`, `PickersTextField`, `PickersOutlinedInput`, `PickersLayout --slot actionBar`, `DatePickerToolbar`, `PickerPopper --slot paper` (opened); with `@mui/x-date-pickers-pro`, `DateRangeCalendar`, `DateRangePickerDay`, `MultiInputDateRangeField`, the range toolbars and tabs. `DatePicker` itself styles nothing; annotate prints its parts. Renders pin "now" to 2026-04-17 10:30 so the today mark doesn't move.

MUI X Charts: annotate the part by its theme key — `ChartsLegend`, `ChartsXAxis`, `ChartsGrid --slot horizontalLine`, `BarPlot`, `BarLabel`, `LinePlot`, `MarkElement`, `PieArc`, `PieArcLabel`, `Gauge --slot valueArc`, `ChartsTooltip --slot paper` (held open on the second bar), `ChartsAxisHighlight`. SVG parts have no padding or gap: draw `height,width`. `BarChart`, `LineChart`… style nothing themselves; annotate lists their parts.

MUI X Tree View: `mui annotate TreeItem --slot content` (also `label`, `iconContainer`, `groupTransition`, `checkbox`, `labelInput` — drawn with the label in edit mode), `SimpleTreeView`, `RichTreeView`.

```bash
mui annotate DataGrid --slot cell --aspects padding,height --theme ./src/theme.ts
```

If `annotate` reports a label collision, pin that label with `--routes <file>` (JSON keyed by aspect, e.g. `{"padding-block": {"gutter": "right", "shift": 20}}`) and re-run.

Each label names the theme tokens its CSS uses, followed by the measured px: `touchTarget + xxSmall (36px)`, or `2 * spacing (16px)` under `cssVariables: true`. `annotate` reads the CSS rule that wins on each part and drops `var()` fallbacks and `calc()`. A variable set on `:root`, or set nowhere, counts as a token. A variable the component sets on itself or a parent, and a private one such as `--_restY`, is replaced by its own expression. A value that names no token keeps its px label.

Working in a material-ui or mui-x clone (any branch, a checked-out PR too): run `mui` inside it and it renders the clone's source, no flag needed; nothing is written into the clone.

Testing a Material UI PR or another release: `--build` renders with that build instead of the project's, e.g. `mui annotate Button --build https://pkg.pr.new/mui/material-ui/@mui/material@<commit>` (pinned link) or `--build 9.3.0`. Run it once per version and compare the PNGs, which are named `…@<version>.png`. Every run prints its build, and `--json` carries it as `build` (kind, version, folder), so check it to confirm which build rendered. The first use installs the build (~5s); after that it's cached.

A component the PR adds (one this CLI's release doesn't know, e.g. Menu2) needs a demo that renders it: pass the PR's docs demo link, pinned to the commit, with `--demo`, e.g. `mui annotate Menu2Item --demo https://github.com/mui/material-ui/blob/<commit>/docs/data/material/components/menu2/demos/basic/BasicMenu2.tsx`. The link also picks that commit's PR build (unless `--build` or `"mui-cli".build` in package.json picks another; the run then says so), and a closed menu is opened by clicking its trigger. `--demo` also takes a local `.tsx` file, to annotate a component inside your own composition.
