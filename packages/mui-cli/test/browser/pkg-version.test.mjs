import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bin/mui.mjs');
const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-version-')));
const cache = path.join(project, 'cache');
const run = (env, args) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: project, encoding: 'utf8', timeout: 240000, env: { ...env, XDG_CACHE_HOME: cache } });
  return { ...r, out: r.stdout + r.stderr };
};
const mui = (...args) => run(process.env, args);
const serverEnv = { ...process.env };
delete serverEnv.MUI_CLI_NO_SERVER;
const muiWithServer = (...args) => run(serverEnv, args);
const verticalPadding = (out) => out.match(/padding top\/bottom\s+(\S+)/)?.[1];
const versionServers = () =>
  fs
    .readdirSync(path.join(os.tmpdir(), 'mui-cli'))
    .filter((f) => f.startsWith('render-'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'mui-cli', f), 'utf8')))
    .filter((lock) => lock.hostRoot === project && lock.materialDir);

after(() => {
  mui('server', 'stop');
  fs.rmSync(project, { recursive: true, force: true });
});

test('--pkg-version renders with that install of Material UI, not the project one', () => {
  const renderedWith = (...args) => JSON.parse(mui('--json', 'annotate', 'Button', ...args).stdout).data.renderedWith;
  assert.deepEqual(renderedWith('--pkg-version', '9.3.0'), { material: '9.3.0' });
  assert.deepEqual(renderedWith(), { material: '9.4.0' });

  const first = mui('annotate', 'Button', '--pkg-version', '9.3.0');
  assert.equal(first.status, 0, first.out);
  assert.match(first.out, /rendering @mui\/material 9\.3\.0 from --pkg-version/);
  assert.ok(fs.existsSync(path.join(project, 'annotate-Button@9.3.0.png')), 'the version is in the default file name');

  const installed = path.join(cache, 'mui-cli/material/9.3.0');
  const button = path.join(installed, 'node_modules/@mui/material/Button/Button.mjs');
  fs.writeFileSync(button, fs.readFileSync(button, 'utf8').replace("padding: '6px 8px'", "padding: '21px 8px'"));
  fs.rmSync(path.join(installed, '.vite'), { recursive: true, force: true });
  mui('server', 'stop');

  assert.equal(verticalPadding(mui('annotate', 'Button', '--pkg-version', '9.3.0').out), '21px');
  assert.equal(verticalPadding(mui('annotate', 'Button').out), '6px');
});

test('asking for another version stops the previous version server', () => {
  assert.equal(muiWithServer('annotate', 'Button', '--pkg-version', '9.3.0').status, 0);
  const switched = muiWithServer('annotate', 'Button', '--pkg-version', '9.2.0');
  assert.equal(switched.status, 0, switched.out);
  assert.deepEqual(
    versionServers().map((lock) => path.basename(lock.materialDir)),
    ['9.2.0'],
  );
});
