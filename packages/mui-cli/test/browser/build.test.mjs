import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { materialCacheRoot } from '../../src/lib/build.mjs';
import { label, mui as run, project as makeProject } from '../helpers/cli.mjs';

const outside = makeProject('build');
const cache = path.join(outside, 'cache');
const app = path.join(outside, 'app');
const mui = (cwd, ...args) => run(cwd, args, { cache });
const verticalPadding = (r) => label(r.data, 'band', 'y', 'padding');
const installed = path.join(materialCacheRoot({ XDG_CACHE_HOME: cache }), '9.3.0', 'node_modules/@mui/material');

after(() => {
  mui(outside, 'server', 'stop');
  mui(app, 'server', 'stop');
  fs.rmSync(outside, { recursive: true, force: true });
});

test('--build renders with that install of Material UI and names it', () => {
  const first = mui(outside, '--json', 'annotate', 'Button', '--build', '9.3.0');
  assert.equal(first.status, 0, first.out);
  assert.deepEqual(first.data.build, { kind: 'version', version: '9.3.0', path: fs.realpathSync(installed), label: '9.3.0' });
  assert.match(first.stderr, /build: version @mui\/material 9\.3\.0/);
  assert.ok(fs.existsSync(path.join(outside, 'annotate-Button@9.3.0.png')), 'the version is in the default file name');

  const button = path.join(installed, 'Button/Button.mjs');
  fs.writeFileSync(button, fs.readFileSync(button, 'utf8').replace("padding: '6px 8px'", "padding: '21px 8px'"));
  fs.rmSync(path.join(cache, 'mui-cli/vite'), { recursive: true, force: true });
  mui(outside, 'server', 'stop');

  assert.equal(verticalPadding(mui(outside, '--json', 'annotate', 'Button', '--build', '9.3.0')), '21px');
  const plain = mui(outside, '--json', 'annotate', 'Button');
  assert.equal(plain.data.build.kind, 'cli');
  assert.equal(verticalPadding(plain), '6px');
});

test('inside a project its install renders, package.json can pin another build, and --build beats both', () => {
  fs.mkdirSync(path.join(app, 'node_modules/@mui'), { recursive: true });
  fs.symlinkSync(installed, path.join(app, 'node_modules/@mui/material'));
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ private: true }));

  const own = mui(app, '--json', 'annotate', 'Button');
  assert.equal(own.status, 0, own.out);
  assert.equal(own.data.build.kind, 'project');
  assert.equal(verticalPadding(own), '21px');

  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ private: true, 'mui-cli': { build: 'cli' } }));
  const pinned = mui(app, '--json', 'annotate', 'Button');
  assert.equal(pinned.data.build.kind, 'cli');
  assert.equal(verticalPadding(pinned), '6px');

  const flagged = mui(app, '--json', 'annotate', 'Button', '--build', 'project');
  assert.equal(flagged.data.build.kind, 'project');
  assert.equal(verticalPadding(flagged), '21px');
});
