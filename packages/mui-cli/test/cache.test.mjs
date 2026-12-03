import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildKey, cacheRoot, pruneUnused, viteCacheFor, writeOnce } from '../src/lib/cache.mjs';

const HOST = os.hostname().replace(/[^\w-]/g, '_');

function withCacheHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mui-cli-cache-'));
  const previous = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = home;
  try {
    return fn(path.join(home, 'mui-cli'));
  } finally {
    if (previous === undefined) {
      delete process.env.XDG_CACHE_HOME;
    } else {
      process.env.XDG_CACHE_HOME = previous;
    }
    fs.rmSync(home, { recursive: true, force: true });
  }
}

const withDeps = (dir) => {
  fs.mkdirSync(path.join(dir, 'deps'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'deps/_metadata.json'), '{}');
};

test('a Vite cache is published once, and a new run starts from it', () =>
  withCacheHome((root) => {
    const first = viteCacheFor('build');
    withDeps(first.dir);
    first.release();
    const second = viteCacheFor('build');
    assert.ok(fs.existsSync(path.join(second.dir, 'deps/_metadata.json')));
    fs.writeFileSync(path.join(second.dir, 'deps/extra.js'), '');
    second.release();
    assert.deepEqual(fs.readdirSync(path.join(root, 'vite/build/deps')), ['_metadata.json']);
  }));

test('only a dead run of this host loses its private Vite cache', () =>
  withCacheHome((root) => {
    const vite = path.join(root, 'vite');
    const dead = path.join(vite, `build.run.${HOST}.999999999.abc`);
    const live = path.join(vite, `build.run.${HOST}.${process.pid}.abc`);
    const elsewhere = path.join(vite, 'build.run.other-host.999999999.abc');
    [dead, live, elsewhere].forEach(withDeps);
    viteCacheFor('build').release();
    assert.deepEqual([dead, live, elsewhere].map((dir) => fs.existsSync(dir)), [false, true, true]);
  }));

test('published caches and generated renders unused for a week are pruned, recent ones stay', () =>
  withCacheHome((root) => {
    const old = path.join(root, 'vite/old-build');
    const recent = path.join(root, 'vite/recent-build');
    [old, recent].forEach(withDeps);
    const render = path.join(root, 'renders/MuiChip.0123456789ab.jsx');
    writeOnce(render, 'export const Render = () => null;\n');
    const weekAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    fs.utimesSync(old, weekAgo, weekAgo);
    fs.utimesSync(render, weekAgo, weekAgo);
    pruneUnused();
    assert.deepEqual([fs.existsSync(old), fs.existsSync(recent), fs.existsSync(render)], [false, true, false]);
  }));

test('the first write of a write-once file wins and is never changed', () =>
  withCacheHome((root) => {
    const file = path.join(root, 'renders/a.jsx');
    writeOnce(file, 'first');
    writeOnce(file, 'second');
    assert.equal(fs.readFileSync(file, 'utf8'), 'first');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['a.jsx']);
  }));

test('a cache folder that cannot be written falls back to the temp folder', () => {
  const locked = fs.mkdtempSync(path.join(os.tmpdir(), 'mui-cli-locked-'));
  fs.chmodSync(locked, 0o500);
  try {
    assert.equal(path.dirname(cacheRoot({ XDG_CACHE_HOME: locked })), os.tmpdir());
  } finally {
    fs.chmodSync(locked, 0o700);
    fs.rmSync(locked, { recursive: true, force: true });
  }
});

test('the build key changes with the cache folder, so runs with different caches never share a server', () => {
  const keys = ['a', 'b'].map((name) =>
    withCacheHome(() => {
      process.env.XDG_CACHE_HOME = path.join(process.env.XDG_CACHE_HOME, name);
      return buildKey('/project');
    }),
  );
  assert.notEqual(keys[0], keys[1]);
});
