import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BUILDS, CLI_ROOT, mui, muiAsync, project } from './matrix.mjs';

const cwd = project('build-independence');
const coldCache = path.join(cwd, 'cache');
const [, release, pr] = BUILDS;
const annotateButton = (build, options) => muiAsync(cwd, ['--json', 'annotate', 'Button', ...build.args], options);

const serverPidFor = (build) => {
  const dir = path.join(os.tmpdir(), 'mui-cli');
  const locks = fs.readdirSync(dir).filter((f) => f.startsWith('render-')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  return locks.find((lock) => lock.hostRoot === cwd && lock.materialDir?.endsWith(path.sep + (build.commit ? `pr-${build.commit}` : build.material)))?.pid;
};
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

after(() => {
  mui(cwd, ['server', 'stop']);
  fs.rmSync(cwd, { recursive: true, force: true });
});

test('1. two runs on different builds, started together, each get their own build', { todo: 'step 1 (independence)' }, async () => {
  const [a, b] = await Promise.all([annotateButton(release), annotateButton(pr)]);
  assert.deepEqual([a.data?.renderedWith.material, b.data?.renderedWith.material], [release.material, pr.material]);
});

test('2. a run on build B leaves the server of build A running', { todo: 'step 1 (independence): asking for another version stops the previous one' }, async () => {
  mui(cwd, ['server', 'stop']);
  assert.equal((await annotateButton(release)).status, 0);
  const pid = serverPidFor(release);
  assert.ok(pid, 'build A has a server');
  assert.equal((await annotateButton(pr)).status, 0);
  assert.equal(alive(pid), true);
});

test('3. two cold runs of the same build install it once and both use it', async () => {
  const cold = { ...release, args: ['--pkg-version', '9.2.0'], material: '9.2.0' };
  const runs = await Promise.all([annotateButton(cold, { cache: coldCache }), annotateButton(cold, { cache: coldCache })]);
  assert.deepEqual(runs.map((r) => r.data?.renderedWith.material), ['9.2.0', '9.2.0']);
  assert.deepEqual(fs.readdirSync(path.join(coldCache, 'mui-cli/material')), ['9.2.0']);
});

test('4. two in-process runs in parallel on a cold Vite cache both finish', { todo: 'step 1 (independence): in-process runs share one Vite cache folder' }, async () => {
  const cold = { ...release, args: ['--pkg-version', '9.2.0'], material: '9.2.0' };
  fs.rmSync(path.join(coldCache, 'mui-cli/material/9.2.0/.vite'), { recursive: true, force: true });
  const runs = await Promise.all([annotateButton(cold, { cache: coldCache, inProcess: true }), annotateButton(cold, { cache: coldCache, inProcess: true })]);
  assert.deepEqual(runs.map((r) => r.data?.renderedWith.material), ['9.2.0', '9.2.0']);
});

test('5. a run writes nothing into the CLI install', { todo: 'step 1 (independence): generated renders go to harness/_renders' }, async () => {
  const generated = path.join(CLI_ROOT, 'harness/_renders/MuiButton.jsx');
  fs.rmSync(generated, { force: true });
  assert.equal((await annotateButton(BUILDS[0])).status, 0);
  assert.equal(fs.existsSync(generated), false);
});
