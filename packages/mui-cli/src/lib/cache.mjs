import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { xStyledProducts } from './xStyled.mjs';

const PKG_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const RENDER_CODE = ['data/material/facts.json', 'src/lib/renderServer.mjs', 'src/lib/renderEngine.mjs', 'src/lib/cache.mjs', 'src/lib/renders.mjs', 'src/lib/xFixtures.mjs', 'src/lib/xStyled.mjs', 'harness/capture-main.jsx', 'harness/annotations.jsx', 'harness/vite.config.mjs', 'data/material/renders.json', 'data/material/graph.json'];
const LOCKFILES = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const UNUSED_DAYS = 7;
const HOST = os.hostname().replace(/[^\w-]/g, '_');

const processAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};
export const contentHash = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
const cliVersion = () => JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8')).version;
const mtimes = (files) => files.map((f) => fs.statSync(path.join(PKG_ROOT, f)).mtimeMs).join(',');

function lockfileStamp() {
  for (let dir = path.join(PKG_ROOT, 'harness'); ; dir = path.dirname(dir)) {
    const found = LOCKFILES.map((name) => path.join(dir, name)).find((file) => fs.existsSync(file));
    if (found) {
      return `${found}:${fs.statSync(found).mtimeMs}`;
    }
    if (path.dirname(dir) === dir) {
      return '';
    }
  }
}

const writable = new Map();
const canWrite = (dir) => {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

/** ~/.cache/mui-cli ($XDG_CACHE_HOME if set), or a folder in the system temp folder when that can't be written. */
export function cacheRoot(env = process.env) {
  const preferred = path.join(env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'mui-cli');
  if (!writable.has(preferred)) {
    writable.set(preferred, canWrite(preferred));
  }
  return writable.get(preferred) ? preferred : path.join(os.tmpdir(), `mui-cli-cache-${os.userInfo().username}`);
}

/** One key per CLI code and install, cache folder, project and Material UI build: a render server and a Vite cache are shared only within it. */
export function buildKey(hostRoot, materialDir = null, checkoutRoot = null) {
  const code = mtimes([...RENDER_CODE, ...xStyledProducts().flatMap((p) => [`data/x/${p}/renders.json`, `data/x/${p}/graph.json`])]);
  return contentHash(`${fs.realpathSync(PKG_ROOT)}|${cliVersion()}|${lockfileStamp()}|${cacheRoot()}|${hostRoot}|${materialDir ? `${materialDir}:${fs.statSync(path.join(materialDir, 'package.json')).mtimeMs}` : ''}|${checkoutRoot ? `${checkoutRoot}:${contentHash(fs.readFileSync(path.join(checkoutRoot, 'vitest.shared.mts'), 'utf8'))}` : ''}|${code}`);
}

const stale = (file) => {
  try {
    return Date.now() - fs.statSync(file).mtimeMs > UNUSED_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
};
const touch = (file) => {
  const now = new Date();
  fs.utimesSync(file, now, now);
};

/** Published Vite caches and generated renders nothing used for a week. */
export function pruneUnused() {
  for (const dir of [path.join(cacheRoot(), 'vite'), rendersDir(), recordsDir()]) {
    for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      const file = path.join(dir, name);
      if (!name.includes('.run.') && stale(file)) {
        fs.rmSync(file, { recursive: true, force: true });
      }
    }
  }
}

/**
 * A Vite cache only this engine writes to: a copy of the build's published cache when there is one. On release it is
 * published if the build has none yet, by one rename, and dropped otherwise, so a published cache never changes.
 * A private copy is named after its host and process, so one left by a killed run on this host is removed.
 */
export function viteCacheFor(build) {
  const root = path.join(cacheRoot(), 'vite');
  const shared = path.join(root, build);
  const complete = (dir) => fs.existsSync(path.join(dir, 'deps', '_metadata.json'));
  fs.mkdirSync(root, { recursive: true });
  for (const name of fs.readdirSync(root)) {
    const [, host, pid] = name.match(/\.run\.([\w-]+)\.(\d+)\./) ?? [];
    if (host === HOST && !processAlive(Number(pid))) {
      fs.rmSync(path.join(root, name), { recursive: true, force: true });
    }
  }
  const own = fs.mkdtempSync(path.join(root, `${build}.run.${HOST}.${process.pid}.`));
  if (complete(shared)) {
    try {
      touch(shared);
      fs.cpSync(shared, own, { recursive: true });
    } catch {
      fs.rmSync(own, { recursive: true, force: true });
      fs.mkdirSync(own);
    }
  }
  return {
    dir: own,
    release() {
      if (!fs.existsSync(shared) && complete(own)) {
        try {
          fs.renameSync(own, shared);
          return;
        } catch (err) {
          if (!fs.existsSync(shared)) {
            throw err;
          }
        }
      }
      fs.rmSync(own, { recursive: true, force: true });
    },
  };
}

export const demosDir = () => path.join(cacheRoot(), 'demos');
export const rendersDir = () => path.join(cacheRoot(), 'renders');
export const recordsDir = () => path.join(cacheRoot(), 'records');

export const runTag = () => `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

/** Files a run named with runTag() and left behind when it was killed: `pattern` captures the pid. */
export function sweepDeadRuns(dir, pattern) {
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const pid = Number(name.match(pattern)?.[1]);
    if (pid && !processAlive(pid)) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
  }
}

export function publishDir(temp, dir, complete) {
  try {
    fs.renameSync(temp, dir);
  } catch (err) {
    if (!complete(dir)) {
      throw err;
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${runTag()}`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}

/** The first writer wins and the file never changes afterwards; a later writer only marks it as used. */
export function writeOnce(file, text) {
  if (fs.existsSync(file)) {
    touch(file);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${runTag()}`;
  fs.writeFileSync(temp, text);
  try {
    fs.linkSync(temp, file);
  } catch (err) {
    if (err.code !== 'EEXIST') {
      throw err;
    }
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
