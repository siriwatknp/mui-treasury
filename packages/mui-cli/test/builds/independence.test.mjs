import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { materialCacheRoot, parseBuild } from '../../src/lib/build.mjs';
import { CLI_ROOT, project, projectServers } from '../helpers/cli.mjs';
import { BUILD_CACHE, BUILDS, mui, muiAsync } from './matrix.mjs';

const cwd = project('build-independence');
const coldCache = path.join(cwd, 'cache');
const coldRoot = materialCacheRoot({ XDG_CACHE_HOME: coldCache });
const buildOf = (kind) => BUILDS.find((build) => build.kind === kind);
const release = buildOf('version');
const pr = buildOf('pr');
const COLD = '9.2.0';
const cold = { args: ['--build', COLD] };
const annotateButton = (build, options) => muiAsync(cwd, ['--json', 'annotate', 'Button', ...build.args], options);
const materialOf = (runs) => runs.map((r) => r.data?.renderedWith.material);

const serverPidOf = (build) => {
  const dir = fs.realpathSync(path.join(materialCacheRoot({ XDG_CACHE_HOME: BUILD_CACHE }), parseBuild(build.args[1]).folder, 'node_modules/@mui/material'));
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
  ...fs.readdirSync(path.join(CLI_ROOT, 'node_modules')).filter((entry) => entry.startsWith('.vite') || entry === '.cache').map((entry) => path.join('node_modules', entry)),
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

test('1. two runs on different builds, started together, each get their own build', async () => {
  assert.deepEqual(materialOf(await Promise.all([annotateButton(release), annotateButton(pr)])), [release.material, pr.material]);
});

test('2. a run on build B leaves the server of build A running', async () => {
  mui(cwd, ['server', 'stop']);
  assert.equal((await annotateButton(release, { inProcess: false })).status, 0);
  const pid = serverPidOf(release);
  assert.ok(pid, 'build A has a server');
  assert.equal((await annotateButton(pr, { inProcess: false })).status, 0);
  assert.equal(alive(pid), true);
});

test('2. a run that needs another theme folder leaves the first server running', async () => {
  mui(cwd, ['server', 'stop']);
  const themes = ['a', 'b'].map((name) => {
    const dir = path.join(cwd, `theme-${name}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'theme.mjs'), 'export default {};\n');
    return dir;
  });
  const withTheme = (dir) => muiAsync(cwd, ['--json', 'annotate', 'Button', '--theme', path.join(dir, 'theme.mjs')], { inProcess: false });
  assert.equal((await withTheme(themes[0])).status, 0);
  const pid = projectServers(cwd).find((lock) => lock.themeDirs.includes(themes[0]))?.pid;
  assert.ok(pid, 'the first theme folder has a server');
  assert.equal((await withTheme(themes[1])).status, 0);
  assert.equal(alive(pid), true);
});

test('2. a run past the server cap renders in its own process and stops no server', async () => {
  mui(cwd, ['server', 'stop']);
  assert.equal((await annotateButton(release, { inProcess: false })).status, 0);
  const pid = serverPidOf(release);
  const capped = await muiAsync(cwd, ['--json', 'annotate', 'Button', ...pr.args], { inProcess: false, env: { MUI_CLI_SERVER_CAP: '0' } });
  assert.equal(capped.data?.renderedWith.material, pr.material);
  assert.match(capped.stderr, /rendering in-process/);
  assert.equal(alive(pid), true);
});

test('2. an idle server does not count toward the cap, and the status names each server build', async () => {
  mui(cwd, ['server', 'stop']);
  assert.equal((await annotateButton(release, { inProcess: false })).status, 0);
  const pid = serverPidOf(release);
  const next = await muiAsync(cwd, ['--json', 'annotate', 'Button', ...pr.args], { inProcess: false, env: { MUI_CLI_SERVER_CAP: '1' } });
  assert.equal(next.data?.renderedWith.material, pr.material);
  assert.doesNotMatch(next.stderr, /rendering in-process/);
  assert.equal(alive(pid), true);
  const listed = mui(cwd, ['--json', 'server']).data.servers.map((server) => `${server.build.kind} ${server.build.version}`).sort();
  assert.deepEqual(listed, [`pr ${pr.material}`, `version ${release.material}`]);
});

test('3. two cold runs of the same build end on one install and leave nothing half-written', async () => {
  const runs = await Promise.all([annotateButton(cold, { cache: coldCache }), annotateButton(cold, { cache: coldCache })]);
  assert.deepEqual(materialOf(runs), [COLD, COLD]);
  assert.deepEqual(fs.readdirSync(coldRoot), [parseBuild(COLD).folder]);
});

test('4. two in-process runs in parallel on a cold Vite cache both finish', async () => {
  fs.rmSync(path.join(coldCache, 'mui-cli/vite'), { recursive: true, force: true });
  const inProcess = { cache: coldCache, inProcess: true };
  assert.deepEqual(materialOf(await Promise.all([annotateButton(cold, inProcess), annotateButton(cold, inProcess)])), [COLD, COLD]);
});

test('5. a run with a cold user cache writes nothing into the CLI install', async () => {
  const before = installSnapshot();
  assert.equal((await annotateButton(buildOf('cli'), { cache: path.join(cwd, 'cold-user-cache') })).status, 0);
  assert.deepEqual(installSnapshot(), before);
});
