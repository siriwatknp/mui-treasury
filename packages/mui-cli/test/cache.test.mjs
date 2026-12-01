import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { viteCacheFor } from '../src/lib/cache.mjs';

test('a Vite cache is published once, and a dead run\'s private copy is removed while a live one stays', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mui-cli-cache-'));
  const previous = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = home;
  try {
    const root = path.join(home, 'mui-cli/vite');
    const deps = (dir) => {
      fs.mkdirSync(path.join(dir, 'deps'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'deps/_metadata.json'), '{}');
    };
    const first = viteCacheFor('build');
    deps(first.dir);
    first.release();
    const second = viteCacheFor('build');
    assert.ok(fs.existsSync(path.join(second.dir, 'deps/_metadata.json')), 'a new run starts from the published cache');
    fs.writeFileSync(path.join(second.dir, 'deps/extra.js'), '');
    second.release();
    assert.deepEqual(fs.readdirSync(path.join(root, 'build/deps')), ['_metadata.json'], 'a published cache never changes');

    const dead = path.join(root, 'build.run-999999999-abc');
    const live = path.join(root, `build.run-${process.pid}-abc`);
    [dead, live].forEach(deps);
    viteCacheFor('build').release();
    assert.deepEqual([fs.existsSync(dead), fs.existsSync(live), fs.existsSync(path.join(root, 'build'))], [false, true, true]);
  } finally {
    if (previous === undefined) {
      delete process.env.XDG_CACHE_HOME;
    } else {
      process.env.XDG_CACHE_HOME = previous;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
});
