import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { xStyledProducts } from './xStyled.mjs';

const PKG_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const RENDER_GENERATORS = ['src/lib/renders.mjs', 'src/lib/xFixtures.mjs', 'src/lib/xStyled.mjs'];
// the server's own code, the harness it serves, and what decides Vite's up-front bundle (a later re-bundle splits the
// theme context): an edit to any of them (development, a data sync) is a new build key
const RENDER_CODE = ['src/lib/renderServer.mjs', 'src/lib/renderEngine.mjs', 'src/lib/cache.mjs', ...RENDER_GENERATORS, 'harness/capture-main.jsx', 'harness/annotations.jsx', 'harness/vite.config.mjs', 'data/material/renders.json', 'data/material/graph.json'];

const processAlive = (pid) => {
  if (!pid) {
    return true;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};
const hash = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
const cliVersion = () => JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8')).version;
const mtimes = (files) => files.map((f) => fs.statSync(path.join(PKG_ROOT, f)).mtimeMs).join(',');

/** One key per CLI code, project and Material UI build: a render server and a Vite cache are shared only within it. */
export function buildKey(hostRoot, materialDir = null) {
  const code = mtimes([...RENDER_CODE, ...xStyledProducts().flatMap((p) => [`data/x/${p}/renders.json`, `data/x/${p}/graph.json`])]);
  return hash(`${fs.realpathSync(PKG_ROOT)}|${cliVersion()}|${hostRoot}|${materialDir ?? ''}|${code}`);
}

/**
 * A Vite cache only this engine writes to: a copy of the build's published cache when there is one. On release it is
 * published if the build has none yet, by one rename, and dropped otherwise, so a published cache never changes.
 */
export function viteCacheFor(build) {
  const root = path.join(cacheRoot(), 'vite');
  const shared = path.join(root, build);
  const complete = (dir) => fs.existsSync(path.join(dir, 'deps', '_metadata.json'));
  fs.mkdirSync(root, { recursive: true });
  for (const left of fs.readdirSync(root).filter((name) => !processAlive(Number(name.match(/\.run-(\d+)-/)?.[1])))) {
    fs.rmSync(path.join(root, left), { recursive: true, force: true });
  }
  const own = fs.mkdtempSync(path.join(root, `${build}.run-${process.pid}-`));
  if (complete(shared)) {
    fs.cpSync(shared, own, { recursive: true });
  }
  return {
    dir: own,
    release() {
      if (!fs.existsSync(shared) && complete(own)) {
        try {
          fs.renameSync(own, shared);
          return;
        } catch {
          // another engine published first
        }
      }
      fs.rmSync(own, { recursive: true, force: true });
    },
  };
}

export function cacheRoot(env = process.env) {
  return path.join(env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'mui-cli');
}

export const demosDir = () => path.join(cacheRoot(), 'demos');

export function rendersDir() {
  return path.join(cacheRoot(), 'renders', hash(`${fs.realpathSync(PKG_ROOT)}|${cliVersion()}|${mtimes(RENDER_GENERATORS)}`));
}

export const runTag = () => `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${runTag()}`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}

export function writeOnce(file, text) {
  if (!fs.existsSync(file)) {
    writeAtomic(file, text);
  }
}
