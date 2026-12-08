# @siriwatknp/mui-cli

A command-line tool, with an agent skill, that renders Material UI and MUI X components in headless Chrome and reports what they really compute. An agent uses it to check a theme against real renders instead of guessing from the source, and to review a Material UI change before it ships.

Alpha: the API and output can still change.

## Requirements

- Node.js 22.13 or later
- Google Chrome
- Material UI v9 (and MUI X v9, if you use it). The CLI's major version follows Material UI's: 9.x renders Material UI v9 only.

## Install

In a project that uses Material UI v9:

```bash
npm i -D @siriwatknp/mui-cli@next vite @vitejs/plugin-react playwright-core @mui/icons-material
npx mui install --skill   # writes the skill to .claude/skills/mui-cli (Claude Code)
npx mui doctor            # checks the project and the setup
```

The CLI renders through the project's own `react`, `react-dom`, `@emotion/react` and `@emotion/styled`. `@mui/icons-material` is needed for the docs demos `verify --all` renders; skip it if the project already has it. Restart the agent session after installing the skill.

## Try it

```bash
# check what a theme computes, in every case you list
npx mui verify Button --theme src/theme.ts --props variant=contained --state "" --state :hover --values

# the accessibility and layout gate over every component the theme touches
npx mui verify --all --theme src/theme.ts

# a picture of a component with its height, padding, margin, gap and icon drawn on it
npx mui annotate Button --theme src/theme.ts

# a component from an unreleased Material UI PR, rendered from the PR's own build and docs demo
npx mui annotate Menu2Item --demo https://github.com/mui/material-ui/blob/f350a0f/docs/data/material/components/menu2/demos/basic/BasicMenu2.tsx
```

Run inside a material-ui or mui-x clone and the same commands render that clone's source, so a source edit shows in the next run. `--build 9.3.0` or `--build <pkg.pr.new link>` renders another release or PR build. Every run prints the build it rendered.

`mui --help` lists every command: `component` and `search` show where Material UI sets a style and which selector wins, `diff` shows every side effect of a theme edit, and `recommend` lists modern theme options your browser targets support.

## Limits

- Material UI v9 and MUI X v9 only. Base UI isn't covered.
- `mui install --skill` writes the Claude Code skill. Other agents can read the same `SKILL.md` from that folder.
- Renders are tested on macOS. Linux runs only the unit tests in CI, and Windows is untested.

## How it compares to an agent without it

[`evals/TODO.md`](./evals/TODO.md) records the same theming brief given to an agent with the CLI and skill and to one without, each theme scored by a neutral Playwright judge. So far the CLI ties or wins on the result: its gate caught a regression the other agent shipped, and it reported side effects the other missed. It took 1.2 to 2.4 times as long.
