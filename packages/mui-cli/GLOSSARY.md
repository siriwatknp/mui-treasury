# mui-cli

A developer tool for Material UI and MUI X that renders components in a real browser and reports what they compute. It serves two jobs: checking a theme against a release, and reviewing a Material UI or MUI X change before it ships.

## Language

**Build**:
The exact Material UI and MUI X code one run renders, as one place resolves it: a project's installed packages, a release version, a PR build, or a material-ui or mui-x checkout's source.
_Avoid_: pkg version, target, and MUI version when it means more than a version number

**Checkout**:
A local clone of material-ui or mui-x on any branch, whose packages render from their source.
_Avoid_: repo, workspace, PR branch, since a checkout may be on any branch

**Style record**:
What a build's own code declares for each component: its slots, theme keys and the styles each applies.
_Avoid_: seams, data, metadata

**Recipe**:
How a component is put on the page for a render: the props it needs, the parent around it, or the demo it renders in.
_Avoid_: fixture, setup, render defaults

**Demo**:
A module whose default export renders one or more components; either a docs demo from the Material UI or MUI X docs, or one given to a run.
_Avoid_: example, and case, which means a hand-written demo the gate checks

**Scene**:
Everything one render paints on the page: the component, and any portal, popup or backdrop it opens, wherever it lands.
_Avoid_: stage, mount, canvas
