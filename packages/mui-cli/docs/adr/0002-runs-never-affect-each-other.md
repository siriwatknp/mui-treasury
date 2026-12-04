# Runs never affect each other

Many agents run mui-cli at the same time, in different sessions and folders, often against different builds. So a run never stops, changes or waits on anything another run uses. The build a run renders depends only on that run's flag, folder and files, never on state a previous run left behind. Shared files, such as installed builds, downloaded demos, Vite caches and style records, are written to a temporary path, renamed into place, and never changed afterwards. Warm render servers are keyed by everything that affects a render: the build, the theme folders and the CLI's own code. A server exits only when it has been idle for its timeout, never because another run asked for something different. When the number of a project's servers that are rendering reaches a cap, a new run renders in its own process instead of stopping someone else's server. Idle servers don't count toward the cap, because they exit on their own: counting them let one ordinary session of `verify`, `annotate` and `diff` push the next build into slow in-process renders.

## Considered Options

- **Share servers and let an interrupted run retry.** This uses less memory, but with many agents in parallel it turns into lost runs, retries and waiting, and agents cannot tell a real failure from an interruption.

## Consequences

- This replaces two earlier behaviors that break the rule. Asking for a new `--pkg-version` stopped the previous version's server for the project, and a run that needed a wider set of theme folders restarted the shared server.
- The CLI writes nothing into its own install folder or into a checkout. Generated render files and Vite caches move to the user cache folder, which a global install also needs.
- The foundation checks in [foundations.md](../foundations.md) include runs in parallel on different builds.
