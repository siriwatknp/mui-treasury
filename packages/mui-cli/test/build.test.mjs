import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { materialCacheRoot, parseBuild, resolveBuild } from '../src/lib/build.mjs';
import { checkoutAlias } from '../src/lib/checkout.mjs';

const CLI_MATERIAL = fs.realpathSync(path.dirname(createRequire(import.meta.url).resolve('@mui/material/package.json')));
const PR_LINK = 'https://pkg.pr.new/mui/material-ui/@mui/material@4a3b079';

const folder = (prefix) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`)));
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
};
const projectWith = (version, setting) => {
  const dir = folder('build-project');
  writeJson(path.join(dir, 'package.json'), { private: true, ...(setting && { 'mui-cli': { build: setting } }) });
  writeJson(path.join(dir, 'node_modules/@mui/material/package.json'), { name: '@mui/material', version });
  return dir;
};

test('an exact version installs from npm and names files after itself', () => {
  assert.deepEqual(parseBuild('9.3.0'), { kind: 'version', spec: '@mui/material@9.3.0', label: '9.3.0', folder: '9.3.0' });
  assert.equal(parseBuild('10.0.0-alpha.0').spec, '@mui/material@10.0.0-alpha.0');
});

test('a pkg.pr.new link pinned to a commit installs from the link and names files after the commit', () => {
  assert.deepEqual(parseBuild(PR_LINK), { kind: 'pr', spec: PR_LINK, label: '4a3b079', folder: 'pr-4a3b079' });
});

test('anything that can change under the same name is refused', () => {
  for (const input of ['9.3', '^9.3.0', 'latest', 'https://pkg.pr.new/mui/material-ui/@mui/material@47123', 'https://pkg.pr.new/mui/material-ui/@mui/system@4db06d1', '']) {
    assert.throws(() => parseBuild(input), /--build takes project, cli, checkout, an exact version/, input);
  }
});

test('installs live under XDG_CACHE_HOME, else ~/.cache', () => {
  const xdg = folder('xdg');
  assert.equal(materialCacheRoot({ XDG_CACHE_HOME: xdg }), path.join(xdg, 'mui-cli', 'material'));
  assert.match(materialCacheRoot({}), /\.cache[/\\]mui-cli[/\\]material$/);
});

test('outside a project the build is the CLI copy, inside one it is the project install', async () => {
  assert.deepEqual(await resolveBuild({ cwd: folder('no-project') }), {
    kind: 'cli',
    version: JSON.parse(fs.readFileSync(path.join(CLI_MATERIAL, 'package.json'), 'utf8')).version,
    path: CLI_MATERIAL,
  });
  const project = projectWith('9.0.0');
  assert.deepEqual(await resolveBuild({ cwd: path.join(project, 'src') }), { kind: 'project', version: '9.0.0', path: path.join(project, 'node_modules/@mui/material') });
});

const cacheAt = (t, xdg) => {
  const before = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = xdg;
  t.after(() => {
    if (before === undefined) {
      delete process.env.XDG_CACHE_HOME;
    } else {
      process.env.XDG_CACHE_HOME = before;
    }
  });
};

test('the flag beats the package.json setting, which beats a pinned demo link, which beats the project', async (t) => {
  const xdg = folder('xdg');
  writeJson(path.join(materialCacheRoot({ XDG_CACHE_HOME: xdg }), 'pr-4a3b079/node_modules/@mui/material/package.json'), { name: '@mui/material', version: '10.0.0-alpha.0' });
  cacheAt(t, xdg);

  const plain = projectWith('9.0.0');
  assert.equal((await resolveBuild({ cwd: plain, demoLink: PR_LINK })).kind, 'pr');
  const pinnedToCli = projectWith('9.0.0', 'cli');
  assert.equal((await resolveBuild({ cwd: pinnedToCli, demoLink: PR_LINK })).kind, 'cli');
  assert.equal((await resolveBuild({ cwd: pinnedToCli, flag: 'project' })).kind, 'project');
});

test('a build that cannot be found or read names where it came from', async () => {
  const empty = folder('no-project');
  await assert.rejects(resolveBuild({ cwd: empty, flag: 'project' }), new RegExp(`no @mui/material installed in ${empty}`));
  const bad = projectWith('9.0.0', 'latest');
  await assert.rejects(resolveBuild({ cwd: bad }), new RegExp(`"mui-cli".build in ${path.join(bad, 'package.json')} takes project, cli`));
  const broken = projectWith('9.0.0');
  fs.writeFileSync(path.join(broken, 'package.json'), '{ "private": true,');
  await assert.rejects(resolveBuild({ cwd: broken }), new RegExp(`cannot read ${path.join(broken, 'package.json')}`));
});

test('a version build installs into its own folder, never reusing a copy found above the cache', async (t) => {
  const project = projectWith('0.0.0-missing');
  cacheAt(t, path.join(project, 'cache'));
  await assert.rejects(resolveBuild({ cwd: folder('no-project'), flag: '0.0.0-missing' }), /could not install @mui\/material@0\.0\.0-missing/);
});

test('a PR commit with no build says how to render the PR another way', async (t) => {
  cacheAt(t, path.join(folder('no-build-cache'), 'cache'));
  await assert.rejects(
    resolveBuild({ cwd: folder('no-project'), flag: 'https://pkg.pr.new/mui/material-ui/@mui/material@0000000' }),
    /pkg\.pr\.new has no build for commit 0000000.*checkout of the PR/,
  );
});

const fakeCheckout = (shared) => {
  const root = folder('material-ui');
  fs.writeFileSync(path.join(root, 'vitest.shared.mts'), shared(root));
  writeJson(path.join(root, 'packages/mui-material/package.json'), { name: '@mui/material', version: '9.9.9' });
  return root;
};

test('inside a material-ui clone the build is the checkout, read through its vitest.shared.mts alias', async (t) => {
  const xdg = folder('xdg');
  cacheAt(t, xdg);
  const root = fakeCheckout((dir) => `export const alias: Record<string, string> = { '@mui/material': '${dir}/packages/mui-material/src' };\n`);
  assert.deepEqual(await resolveBuild({ cwd: path.join(root, 'docs') }), { kind: 'checkout', version: '9.9.9', path: path.join(root, 'packages/mui-material'), repo: 'material-ui', root });
  assert.deepEqual(await checkoutAlias(root), [{ find: '@mui/material', replacement: `${root}/packages/mui-material/src` }]);
  await assert.rejects(resolveBuild({ cwd: folder('no-project'), flag: 'checkout' }), /is not inside a material-ui or mui-x clone/);
});

test('a vitest.shared.mts without the alias export fails naming the file', async (t) => {
  cacheAt(t, folder('xdg'));
  const root = fakeCheckout(() => 'export const somethingElse = 1;\n');
  await assert.rejects(checkoutAlias(root), /vitest\.shared\.mts no longer exports `alias`/);
});

test('a vitest.shared.mts that is not a material-ui or mui-x alias leaves the project build in charge', async (t) => {
  cacheAt(t, folder('xdg'));
  const monorepo = projectWith('9.0.0');
  fs.writeFileSync(path.join(monorepo, 'vitest.shared.mts'), 'export default { test: {} };\n');
  assert.equal((await resolveBuild({ cwd: monorepo })).kind, 'project');
  assert.deepEqual(await checkoutAlias(monorepo), []);
  await assert.rejects(resolveBuild({ cwd: monorepo, flag: 'checkout' }), /is not inside a material-ui or mui-x clone \(a folder whose vitest\.shared\.mts exports an alias/);
});

test('a mui-x clone without its @mui/material installed says to install it', async (t) => {
  cacheAt(t, folder('xdg'));
  const root = folder('mui-x');
  fs.writeFileSync(path.join(root, 'vitest.shared.mts'), `export const alias = [{ find: '@mui/x-data-grid', replacement: '${root}/packages/x-data-grid/src' }];\n`);
  await assert.rejects(resolveBuild({ cwd: root }), /is a mui-x clone whose @mui\/material is not installed: run pnpm install there/);
});
