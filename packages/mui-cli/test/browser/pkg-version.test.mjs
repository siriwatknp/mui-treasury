import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { materialCacheRoot } from '../../src/lib/pkgVersion.mjs';
import { label, mui as run, project as makeProject, projectServers } from '../helpers/cli.mjs';

const project = makeProject('pkg-version');
const cache = path.join(project, 'cache');
const mui = (...args) => run(project, args, { cache });
const muiWithServer = (...args) => run(project, args, { cache, inProcess: false });
const verticalPadding = (r) => label(r.data, 'band', 'y', 'padding');

after(() => {
  mui('server', 'stop');
  fs.rmSync(project, { recursive: true, force: true });
});

test('--pkg-version renders with that install of Material UI, not the project one', () => {
  const first = mui('--json', 'annotate', 'Button', '--pkg-version', '9.3.0');
  assert.equal(first.status, 0, first.out);
  assert.deepEqual(first.data.renderedWith, { material: '9.3.0' });
  assert.match(first.stderr, /rendering @mui\/material 9\.3\.0 from --pkg-version/);
  assert.ok(fs.existsSync(path.join(project, 'annotate-Button@9.3.0.png')), 'the version is in the default file name');

  const installed = path.join(materialCacheRoot({ XDG_CACHE_HOME: cache }), '9.3.0');
  const button = path.join(installed, 'node_modules/@mui/material/Button/Button.mjs');
  fs.writeFileSync(button, fs.readFileSync(button, 'utf8').replace("padding: '6px 8px'", "padding: '21px 8px'"));
  fs.rmSync(path.join(installed, '.vite'), { recursive: true, force: true });
  mui('server', 'stop');

  assert.equal(verticalPadding(mui('--json', 'annotate', 'Button', '--pkg-version', '9.3.0')), '21px');
  const plain = mui('--json', 'annotate', 'Button');
  assert.deepEqual([verticalPadding(plain), plain.data.renderedWith.material], ['6px', '9.4.0']);
});

test('asking for another version stops the previous version server', () => {
  assert.equal(muiWithServer('annotate', 'Button', '--pkg-version', '9.3.0').status, 0);
  const switched = muiWithServer('annotate', 'Button', '--pkg-version', '9.2.0');
  assert.equal(switched.status, 0, switched.out);
  assert.deepEqual(
    projectServers(project).filter((lock) => lock.materialDir).map((lock) => path.basename(lock.materialDir)),
    ['9.2.0'],
  );
});
