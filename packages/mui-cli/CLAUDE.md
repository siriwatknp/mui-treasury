# CLAUDE.md — mui-cli

Agent-facing CLI for theming Material UI. Major version = Material UI major (CLI 9.x ⇔ Material UI v9 + MUI X v9). Each build records the exact versions its data was generated from in `data/meta.json` (`builtWith`).

## Material UI source

- The source for the pinned versions lives in `vendor/<lib>@<version>/` (sparse, read-only, gitignored). Run `pnpm vendor` if missing.
- Read MUI code ONLY from `vendor/` — never from another checkout. Versions come from `versions.json`; installed `@mui/*` must equal the pins (`pnpm check-pins`).
- Bumping MUI: edit `versions.json` → `pnpm vendor` → update the exact devDependency → `pnpm check-pins` → regenerate data. Old vendor folders stay for side-by-side diffs.

## Verify before claiming done

```bash
pnpm test            # unit
pnpm test:browser    # renders in headless Chrome (needs Google Chrome)
pnpm test:builds     # the same foundation checks on every build kind (docs/foundations.md); needs network
pnpm check-pins
```

Regenerate data after a pin bump: `pnpm sync-demos` / `pnpm sync-demos-x` (Material UI / MUI X docs demos + compose analysis), `pnpm sync-seams` (seams, extracted by running MUI's style code; checks the derived graph against generated renders), `pnpm sync-seams-x` (the same for MUI X products in `src/lib/xStyled.mjs` → `data/x/<product>/{seams,graph}.json`; records `@mui/system` styled too and marks values MUI X writes from JS as `category: 'dynamic'`; `data/x/<product>/renders.json` is the hand-kept recipe of props and clicks that show each slot), then `pnpm sync-renders` (~20 min with `JOBS=6` parallel pages, default 4: confirms every row in a real render — generated `<Component>` renders first, docs demos for the rest — writes `data/material/renders.json`, ships the demos it relies on to `data/material/render-demos/`, records each component's default owner props, sets `verified` in seams.json; exits 1 on any mismatch). Run `sync-renders` after `sync-seams`, which keeps `verified` only for unchanged rows. Nothing renders through hand-written setups: generated renders (`src/lib/renders.mjs`, `ICON_CONTENT` for icon-bodied components) or recorded docs demos, slots found through element tags. `ONLY=MuiChip,MuiTab pnpm sync-renders` for a quick partial run (merges into the existing record). Then `pnpm sync-compositions` (~1 min): per component up to 4 docs demos that render it in context (core packages only, never a demo restyling it), confirmed to render it, plus up to 6 demos from its own docs page (`own`, core-only, not restyling it, confirmed; run by `verify <C> --all` only, not the whole-theme gate), written to `data/material/compositions.json` and shipped to `data/material/composition-demos/` — the cases `verify --all` runs beyond the record's variants; it also records which docs demos render each component directly (`direct`, shown by `mui component` for bases like InputBase). Real-content cases are hand-written, not synced: `data/material/content-cases/<Component>/<Case>.tsx` (a real usage; `export const type`/`typeInto` to type into it like a user; wrap fields that must share one height in `data-same-height="<group>"`; a case spanning components lives in `content-cases/_shared/` with `export const components = [...]` and runs once) — add files to cover more components; plain MUI must pass every one.

## Performance

Lookups must stay ≤ 40ms (Node alone is ~21ms); commands given a user theme (`--theme`) ≤ 150ms — load `createTheme` directly (`src/lib/userTheme.mjs`), never the `@mui/material/styles` barrel. Do version-fixed work at sync time, not per call: the runtime never loads `typescript` (sync only), and lookup commands never load `@mui/material`, `vite` or `playwright` — `test/module-graph.test.mjs` enforces it. Data is JSON behind `src/lib/data.mjs` / `src/lib/demos.mjs` / `src/lib/seams.mjs`. Which Material UI a render uses is the run's build (`src/lib/build.mjs`): `--build`, else `"mui-cli".build` in the nearest package.json, else the PR build a pinned `--demo` link names, else the project's installed `@mui/material`, else the CLI's own copy; every run prints it and `--json` carries it as `build`. Renders go through a warm background server (`src/lib/renderServer.mjs` + `renderEngine.mjs`, one per build key from `src/lib/cache.mjs` (CLI path, version and harness code, project, Material UI build) and set of theme folders, so editing the harness starts a fresh one; exits after 5 idle minutes; at most `MUI_CLI_SERVER_CAP` (4) per project, past that a run renders in-process; `mui server stop`). Runs never affect each other ([docs/adr/0002](docs/adr/0002-runs-never-affect-each-other.md)): a run never stops another's server, generated renders, compiled theme copies, downloaded demos and Vite caches live in `~/.cache/mui-cli` and are written once by rename, and each engine works on its own copy of the build's Vite cache. Don't edit harness files while `sync-renders` runs: Vite reloads the page and in-flight checks are lost; `MUI_CLI_NO_SERVER=1` renders in-process — run the browser suite both ways after touching rendering. Commands follow one pattern: `src/commands/<name>.mjs` declares name/description/options only; the implementation lives in `<name>.run.mjs` and is imported when that command runs.

`mui verify --all --emit <dir>` (`src/lib/emit.mjs`) writes the cases it checked as live React modules for a page to render: `cases/<Component>.tsx` + `cases/index.ts`, the `renders/` and `demos/` they import, and `results.json`; `--emit-assets <public dir>` also copies the docs' static files those demos reference (shipped in `data/material/public/` by `sync-compositions`, served to the harness as Vite's `publicDir`). Keep its output deterministic (sorted, no timestamps or measured values): a theme change should only touch `results.json`, and only when an outcome changes.

With `--theme`, `verify --all` renders each failing docs-demo case once more in plain Material UI (`setApartPlainFailures` in `src/lib/gate.mjs`); failures found again there move to `plain` and don't fail the gate. Content cases are not rechecked: plain MUI must pass them.

## Rules

- Data access goes through `src/lib/data.mjs` (`loadData(lib, name)`, `builtWith()`), with data under `data/material/` and `data/x/`.
- No local machine paths in shipped code.
- No code comments unless the why is non-obvious.

`mui recommend` reads `data/material/recommendations.json` (hand-written): each entry names the theme options it covers, a `since` taken from MUI's release notes (never guessed), `requires` as web-features ids, and an `adopted`/`default` check on the created theme. `pnpm check-pins` fails when the pinned Material UI declares a theme option that is neither in an entry's `options` nor in `reviewed`, so a pin bump forces a decision on new options. Targets come from `src/lib/targets.mjs` (browserslist config → Electron → Vite build target / Next.js default → assumed `defaults`).
