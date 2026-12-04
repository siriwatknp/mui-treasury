# Foundations: test every build kind before building on it

The architecture work happens in six steps: run independence, scene measurement, `--build`, style records per build, checkout builds, and moving MUI class names out of the engine. Before step 1 starts, one test suite has to show what the core does on every kind of build. Each step then turns some of its checks from failing to passing, and no change may turn a passing check red on any build.

The decisions behind this plan are in [docs/adr](./adr). The terms are in [GLOSSARY.md](../GLOSSARY.md).

## The build matrix

One test helper prepares a build of each kind once and caches it in the test cache folder. Every check below runs once per build.

| Build kind | Fixture | Needs | Available today |
| --- | --- | --- | --- |
| CLI's own copy | the `@mui/material` the CLI is installed with | nothing | yes |
| Release version | `9.3.0`, installed from npm | network on first run | yes, through `--build` |
| PR build | `https://pkg.pr.new/mui/material-ui/@mui/material@4a3b079`, a v10 alpha that adds Menu2 | network on first run | yes, through `--build` |
| Project | a temporary project with `@mui/material@9.3.0` installed | network on first run | yes, the default inside a project |
| material-ui checkout | a material-ui clone at tag `v9.4.0` with its dependencies installed | a clone path in `MUI_CLI_CHECKOUT_MATERIAL` | yes, the default inside the clone, or `--build checkout` |
| mui-x checkout | a mui-x clone at tag `v9.14.0` with its dependencies installed | a clone path in `MUI_CLI_CHECKOUT_X` | yes, the default inside the clone, or `--build checkout` |

The `vendor/` copies cannot stand in for checkouts. They are sparse and have no installed dependencies.

A check for a build kind that does not exist yet is written now and marked as a known gap with `test.todo`. That way the matrix always shows what is missing, and the step that adds the kind turns its checks on.

## Checks every build must pass

1. **The run names the build it rendered.** The page reports the version of the `@mui/material` it actually loaded, and it matches the build. The output and `--json` also carry the build's kind, version and the folder it loaded, which tells a project install apart from a release of the same version.
2. **A theme override reaches the component.** A `MuiButton` padding override is measured as given, which fails when the page loads a second copy of the theme context. Counting the copies of React, Emotion and `@mui/material` on the page is not checked yet.
3. **Slots are found on the live page.** Button's root is measured. Chip's delete icon is found when `onDelete` is set.
4. **The scene is framed.** A popup that lands at the left edge of the page, such as a Menu with no anchor, gives a picture with every label inside it and a blank margin around it. Labels go around the menu's other items, and a label pinned onto them with `--routes` is reported as a collision.
5. **The style record matches the build.** The shipped record lists Button's slots and has no `MuiMenu2Item`. The PR build's own record, recorded on first use, includes `MuiMenu2Item`'s root slot.
6. **A component the recipes don't know.** On the PR build, `annotate Menu2Item --demo <BasicMenu2.tsx>` passes, and without `--demo` it fails with a message that asks for one.
7. **A stale recipe fails loudly.** When a shipped recipe does not render on a build, the run fails with a message naming the recipe and asking for `--demo`.

## Independence checks

These follow [ADR 0002](./adr/0002-runs-never-affect-each-other.md) and run on two builds at once.

1. Two runs on different builds, started together, both finish with their own build's results.
2. After a run on build B, the server of build A is still running. The same holds after a run that needs another theme folder, and after a run past the server cap, which renders in its own process. Idle servers don't count toward the cap.
3. Two cold runs of the same uninstalled build end on one install and leave nothing half-written. Both may install it, because neither may wait on the other.
4. Two runs with `MUI_CLI_NO_SERVER=1` in parallel on a cold Vite cache both finish.
5. A run with a cold user cache writes nothing into the CLI's install folder. The test compares the CLI's own files, `node_modules/.cache` and the Vite cache folders before and after. The contract checks that `git status` in a checkout stays clean.

Parallel `diff`, `recommend --show` and verify-cache runs are covered where those commands are tested, in `test/browser/diff.test.mjs` and `test/verifyCache.test.mjs`.

## How to run

```bash
pnpm test:builds
```

- The suite lives in `test/builds/`. `matrix.mjs` lists the build kinds, `contract.test.mjs` runs the checks per build, and `independence.test.mjs` runs the parallel-run checks.
- It needs Google Chrome and network access. The release, PR and project builds install once per worktree into `mui-cli-builds-cache` under the system temp folder, in a folder named after the CLI's path. Independence checks 3 and 4 install 9.2.0 into a fresh folder on every run, so they need network every time.
- A check for a known gap is a `todo` that names the step fixing it. The run exits 0 while todos fail, and the summary counts them. When a step lands, remove the `todo` from the checks it fixed so they guard the fix.
- Two independence checks guard against a race that only shows when the timing lines up: runs on two builds started together, and two in-process runs on a cold Vite cache. A failure there is real even when a rerun passes.
- The checkout rows read a clone from `MUI_CLI_CHECKOUT_MATERIAL` or `MUI_CLI_CHECKOUT_X` and stay todo when the variable is unset. Each row ends by checking that `git status` in the clone is clean: the tests keep their files, themes and pictures in a scratch folder.
- A CI job that runs `test:browser` and the whole matrix, with both clones at their pinned tags, is on hold until mui-cli is ready for production. Until then, run both suites locally before landing a mui-cli change. The repo's one workflow, `.github/workflows/visual-tests.yml`, runs only `pnpm test` for mui-cli.

## Order

0. Write this suite. Expect failures exactly where the table says "no" and where checks 4, 6 and 7 or the independence checks describe today's known bugs.
1. ~~Run independence. This turns the independence checks green.~~ ✅ Done
2. ~~Scene measurement. This turns check 4 green on every build.~~ ✅ Done
3. ~~`--build`, including project builds. This turns check 1 green and the project row on.~~ ✅ Done
4. ~~Style records per build. This turns check 5 green.~~ ✅ Done
5. ~~Checkout builds. This turns on both checkout rows.~~ ✅ Done
6. ~~Moving MUI class names out of the engine. All checks stay green on every build.~~ ✅ Done
