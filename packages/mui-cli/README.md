# @siriwatknp/mui-cli

A command-line tool, with an agent skill, for Material UI and MUI X:

- **`mui demos`** gives an agent the real usage code from the docs: one demo, or several composed into one runnable file.
- **`mui annotate`** renders a component in headless Chrome and draws its measured height, padding, margin, gap and icon on a PNG. A label names the theme token the CSS uses when there is one, such as `touchTarget (32px)`. It also renders a Material UI PR build, or the source of a material-ui or mui-x clone, so a change can be reviewed before it ships.

Early version (0.x): the commands and their output can still change.

## Requirements

- Node.js 22.13 or later
- Google Chrome
- Material UI v9 (and MUI X v9, if you use it). The CLI's recipes and its copy of the docs come from Material UI 9.6.0 and MUI X 9.19.0: `annotate` renders other versions too and warns that parts may differ, and `demos` reads a newer version's own docs.

## Install

In a project that uses Material UI v9:

```bash
npm i -D @siriwatknp/mui-cli vite @vitejs/plugin-react playwright-core @mui/icons-material
npx mui install --skill   # writes the skill to .claude/skills/mui-cli (Claude Code)
npx mui doctor            # checks the project and the setup
```

The CLI renders through the project's own `react`, `react-dom`, `@emotion/react` and `@emotion/styled`. `@mui/icons-material` is needed to render docs demos that import icons; skip it if the project already has it. Restart the agent session after installing the skill.

## Try it

```bash
# docs demos: the list, one demo's code, or several composed into one runnable file
npx mui demos Button
npx mui demos Button BasicButtons
npx mui demos Button:BasicButtons Chip:BasicChips -o demos.tsx

# a picture of a component with its measurements drawn on it
npx mui annotate Button --props size=small

# a component from an unreleased Material UI PR, from the PR's own build and docs demo
npx mui annotate Menu2Item --demo https://github.com/mui/material-ui/blob/f350a0f/docs/data/material/components/menu2/demos/basic/BasicMenu2.tsx
```

`demos` reads the docs of the build you work with: inside a material-ui or mui-x clone its docs source, else the docs the project's `@mui/material` ships (9.5.0 and later), else the CLI's copy of the 9.6.0 docs; `--build <pkg.pr.new link>` reads a PR build's docs. Inside a material-ui or mui-x clone, `annotate` renders the clone's source, so a source edit shows in the next run. `--build 9.3.0` or `--build <pkg.pr.new link>` renders another release or PR build, and every run prints the build it rendered. `--theme <file>` renders under your theme.

## Limits

- Material UI v9 and MUI X v9 only. Base UI isn't covered.
- `mui install --skill` writes the Claude Code skill. Other agents can read the same `SKILL.md` from that folder.
- Renders are tested on macOS. Linux runs only the unit tests in CI, and Windows is untested.

## Experimental commands

More commands are in the package but not settled yet. Set `MUI_CLI_EXPERIMENTAL=1` to use them:

- `verify`, `verify --all`: what a theme really computes, and a gate over every component it touches
- `diff`: every side effect of a theme edit
- `recommend`: modern theme options the project's browser targets support
- `component`, `search`: where Material UI sets a style and which selector wins
- `wizard`, `compile-theme`, `showcase`: write a DESIGN.md, compile it into a theme, and check it
- `server`: status of the warm render server, or stop it

The [evals](https://github.com/siriwatknp/mui-treasury/blob/master/packages/mui-cli/evals/TODO.md) compare an agent theming with these commands to one without them.
