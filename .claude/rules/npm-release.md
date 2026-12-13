# Releasing npm packages

Packages in this repo publish from GitHub Actions through npm trusted publishing. npm checks the workflow's GitHub OIDC token, so a release needs no npm token, no `npm login` and no one-time code. Never run `npm publish` locally, and never add an `NPM_TOKEN` secret.

Today one package publishes this way: `@siriwatknp/mui-cli`, from `.github/workflows/release-mui-cli.yml`.

## Release a new version

1. Bump `version` in `packages/mui-cli/package.json` in a PR, and merge it.
2. Tag the merged commit and push the tag:

   ```bash
   git fetch origin master
   git tag mui-cli@v<version> origin/master && git push origin mui-cli@v<version>
   ```

3. Watch the run: `gh run watch $(gh run list --workflow release-mui-cli.yml --limit 1 --json databaseId --jq '.[0].databaseId')`.

The workflow refuses to publish when the tag doesn't match the package version. Before publishing it runs the unit tests, `pnpm vendor` and `check-pins`, so it publishes with `--ignore-scripts` instead of running `prepublishOnly` again.

After the run passes, npm takes a few minutes to show the version ("Your package is being processed"). Check with `npm view @siriwatknp/mui-cli dist-tags --prefer-online`; without `--prefer-online`, npm and `npx` may answer from a stale local cache and report the version as missing.

## Add another package

1. Copy `release-mui-cli.yml` and change the tag pattern, the package path and the filter. Keep these, which trusted publishing needs:
   - `permissions: id-token: write` on the job.
   - A GitHub-hosted runner. Self-hosted runners don't work.
   - Node 22.14.0 or later and npm 11.5.1 or later. Node 22 ships npm 10, so the workflow installs `npm@^11.5.1`.
   - No `NODE_AUTH_TOKEN` secret in the publish step.
2. On npmjs.com, open the package's Settings, then Trusted publisher, and choose GitHub Actions:
   - Organization or user: `siriwatknp`. Repository: `mui-treasury`. Workflow filename: the new file's name, including `.yml`.
   - Environment name and label: leave empty. Both are optional; the label only names the entry.
   - Allowed actions: check "allow `npm publish`", because the workflow runs `npm publish`. Without it npm only allows `npm stage publish`, and each staged release needs a maintainer's 2FA approval. Leave "allow `npm dist-tag`" unchecked.
3. Release within 2 days. npm deletes a trusted publisher that hasn't published in that time.
4. After the first release passes, set Publishing access to "Require two-factor authentication and disallow tokens". Trusted publishing keeps working, and npm tokens can no longer publish the package.

## Why not tokens

npm revoked classic tokens in December 2025 and caps granular write tokens at 90 days. Tokens that bypass 2FA stop publishing directly around January 2027. Because this repo is public, each release also gets a signed provenance record linking the version to its commit and workflow.

Source: https://docs.npmjs.com/trusted-publishers/
