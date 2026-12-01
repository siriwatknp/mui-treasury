# Only style records are made per build; recipes ship with the CLI

mui-cli renders any build: a release, a PR build, a project's install or a checkout. To render one it needs two kinds of knowledge. The style record says what the build's code declares for each component. A recipe says how to put a component on the page. We record the style record for every build on first use and cache it per build, because it takes seconds and comes only from the build's own files. Recipes come only from the recording shipped with the CLI, which is made from one release and its docs. A component with no recipe, such as one a PR adds, renders only from a demo the run is given with `--demo`.

## Considered Options

- **Work out recipes per build from the build's types.** Required props come from `.d.ts`, missing slots are revealed by retrying with the props their styles depend on, and parents are guessed from which component renders which. Today about 75 of 109 components render this way during the offline recording. Doing it on every first run turns a few seconds into a retry loop whose failures are hard to explain. It still cannot build compound components such as Menu2, whose nesting is written only in the docs.
- **Fetch docs demos from GitHub at the build's commit.** This would find Menu2's demo without `--demo`. We deferred it to keep the CLI simple. It can be added later behind the same recipe lookup.

## Consequences

- A shipped recipe can stop working on another build. It must then fail with a message that names the recipe and asks for `--demo`, never render something else quietly.
- Measurements always come from the build that rendered. Only the way the component is put on the page comes from the shipped release.
- The foundation checks in [foundations.md](../foundations.md) run every recipe check against every build kind.
