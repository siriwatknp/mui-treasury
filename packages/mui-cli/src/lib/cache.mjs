import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const RENDER_GENERATORS = ['src/lib/renders.mjs', 'src/lib/xFixtures.mjs', 'src/lib/xStyled.mjs'];

export function cacheRoot(env = process.env) {
  return path.join(env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'mui-cli');
}

export const demosDir = () => path.join(cacheRoot(), 'demos');

export function rendersDir() {
  const version = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8')).version;
  const code = RENDER_GENERATORS.map((f) => fs.statSync(path.join(PKG_ROOT, f)).mtimeMs).join(',');
  const key = crypto.createHash('sha1').update(`${fs.realpathSync(PKG_ROOT)}|${version}|${code}`).digest('hex').slice(0, 12);
  return path.join(cacheRoot(), 'renders', key);
}

export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}

export function writeOnce(file, text) {
  if (!fs.existsSync(file)) {
    writeAtomic(file, text);
  }
}
