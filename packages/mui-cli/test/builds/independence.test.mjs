import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { materialCacheRoot, parsePkgVersion } from '../../src/lib/pkgVersion.mjs';
import { CLI_ROOT, project, projectServers } from '../helpers/cli.mjs';
import { BUILD_CACHE, BUILDS, mui, muiAsync } from './matrix.mjs';

const cwd = project('build-independence');
const coldCache = path.join(cwd, 'cache');
const coldRoot = materialCacheRoot({ XDG_CACHE_HOME: coldCache });
const buildOf = (kind) => BUILDS.find((build) => build.kind === kind);
const release = buildOf('version');
const pr = buildOf('pr');
const COLD = '9.2.0';
const cold = { args: ['--pkg-version', COLD] };
const annotateButton = (build, options) => muiAsync(cwd, ['--json', 'annotate', 'Button', ...build.args], options);
const materialOf = (runs) => runs.map((r) => r.data?.renderedWith.material);

const serverPidOf = (build) => {
  const dir = path.join(materialCacheRoot({ XDG_CACHE_HOME: BUILD_CACHE }), parsePkgVersion(build.args[1]).folder);
  return projectServers(cwd).find((lock) => lock.materialDir === dir)?.pid;
};
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const ownFolders = () => [
  ...fs.readdirSync(CLI_ROOT).filter((entry) => entry !== 'node_modules' && entry !== 'vendor'),
  ...fs.readdirSync(path.join(CLI_ROOT, 'node_modules')).filter((entry) => entry.startsWith('.vite')).map((entry) => path.join('node_modules', entry)),
];
const installSnapshot = () =>
  ownFolders()
    .flatMap((entry) => (fs.lstatSync(path.join(CLI_ROOT, entry)).isDirectory() ? fs.readdirSync(path.join(CLI_ROOT, entry), { recursive: true }).map((file) => path.join(entry, file)) : [entry]))
    .map((file) => `${file} ${fs.lstatSync(path.join(CLI_ROOT, file)).mtimeMs}`)
    .sort();

after(() => {
  mui(cwd, ['server', 'stop']);
  fs.rmSync(cwd, { recursive: true, force: true });
});

test('1. two runs on different builds, started together, each get their own build', { todo: 'step 1 (independence)' }, async () => {
  assert.deepEqual(materialOf(await Promise.all([annotateButton(release), annotateButton(pr)])), [release.material, pr.material]);
});

test('2. a run on build B leaves the server of build A running', { todo: 'step 1 (independence): asking for another version stops the previous one' }, async () => {
  mui(cwd, ['server', 'stop']);
  assert.equal((await annotateButton(release, { inProcess: false })).status, 0);
  const pid = serverPidOf(release);
  assert.ok(pid, 'build A has a server');
  assert.equal((await annotateButton(pr, { inProcess: false })).status, 0);
  assert.equal(alive(pid), true);
});

test('3. two cold runs of the same build install it once and both use it', { todo: 'step 1 (independence): each cold run installs on its own' }, async () => {
  const runs = await Promise.all([annotateButton(cold, { cache: coldCache }), annotateButton(cold, { cache: coldCache })]);
  assert.deepEqual(materialOf(runs), [COLD, COLD]);
  assert.equal(runs.filter((r) => /installing @mui\/material/.test(r.stderr)).length, 1);
});

test('4. two in-process runs in parallel on a cold Vite cache both finish', { todo: 'step 1 (independence): in-process runs share one Vite cache folder' }, async () => {
  fs.rmSync(path.join(coldRoot, parsePkgVersion(COLD).folder, '.vite'), { recursive: true, force: true });
  const inProcess = { cache: coldCache, inProcess: true };
  assert.deepEqual(materialOf(await Promise.all([annotateButton(cold, inProcess), annotateButton(cold, inProcess)])), [COLD, COLD]);
});

test('5. a run writes nothing into the CLI install', { todo: 'step 1 (independence): generated renders are written into harness/_renders' }, async () => {
  fs.rmSync(path.join(CLI_ROOT, 'harness/_renders/MuiButton.jsx'), { force: true });
  const before = installSnapshot();
  assert.equal((await annotateButton(buildOf('cli'))).status, 0);
  assert.deepEqual(installSnapshot(), before);
});
