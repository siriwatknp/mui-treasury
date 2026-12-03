import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { materialCacheRoot, parsePkgVersion } from '../src/lib/pkgVersion.mjs';

test('an exact version installs from npm and names files after itself', () => {
  assert.deepEqual(parsePkgVersion('9.3.0'), { spec: '@mui/material@9.3.0', label: '9.3.0', folder: '9.3.0' });
  assert.equal(parsePkgVersion('10.0.0-alpha.0').spec, '@mui/material@10.0.0-alpha.0');
});

test('a pkg.pr.new link pinned to a commit installs from the link and names files after the commit', () => {
  const url = 'https://pkg.pr.new/mui/material-ui/@mui/material@4db06d1';
  assert.deepEqual(parsePkgVersion(url), { spec: url, label: '4db06d1', folder: 'pr-4db06d1' });
});

test('anything that can change under the same name is refused', () => {
  for (const input of ['9.3', '^9.3.0', 'latest', 'https://pkg.pr.new/mui/material-ui/@mui/material@47123', 'https://pkg.pr.new/mui/material-ui/@mui/system@4db06d1', '']) {
    assert.throws(() => parsePkgVersion(input), /--pkg-version takes an exact version/, input);
  }
});

test('installs live under XDG_CACHE_HOME, else ~/.cache', () => {
  const xdg = fs.mkdtempSync(path.join(os.tmpdir(), 'xdg-'));
  assert.equal(materialCacheRoot({ XDG_CACHE_HOME: xdg }), path.join(xdg, 'mui-cli', 'material'));
  assert.match(materialCacheRoot({}), /\.cache[/\\]mui-cli[/\\]material$/);
});
