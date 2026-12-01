# Checkouts render through the repo's own test alias

Inside a material-ui or mui-x checkout, the packages are TypeScript source, not built files. The CLI resolves them with the `alias` map that the repo's `vitest.shared.mts` exports. That is the same map MUI's own browser tests use to point each package at its `src` folder. The style record for a checkout is also recorded through Vite, which compiles TypeScript itself, so the runtime still never loads the `typescript` compiler. A checkout changes as people edit it, so its cache is keyed by the package sources' paths, sizes and change times.

## Considered Options

- **Require a local build** with `pnpm release:build` and render its output. Every edit would need a rebuild, and a forgotten rebuild renders old code without any warning.
- **Write the repos' folder layout into the CLI.** This breaks silently when a repo moves or adds a package. The test alias is kept correct by the repo itself, because its own tests fail when it is wrong.

## Consequences

- Checkout builds depend on the name and shape of that export. If either changes, the run must fail with a message naming `vitest.shared.mts`, not fall back to another build.
- In a mui-x checkout, MUI X comes from source and Material UI from the repo's installed release, because that is what the repo's alias resolves to.
- Nothing is written into the checkout. Its caches live in the user cache folder.
