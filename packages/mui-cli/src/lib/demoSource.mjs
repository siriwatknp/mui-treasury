import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cacheRoot } from './pkgVersion.mjs';

const GITHUB_FILE = /^https:\/\/(?:github\.com\/([\w.-]+)\/([\w.-]+)\/blob|raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+))\/([^/]+)\/(.+)$/;
const COMMIT = /^[0-9a-f]{7,40}$/;
const MODULE_FILE = /\.(tsx|jsx|ts|js)$/;

export const DEMO_USAGE = 'a .tsx/.jsx file, or a GitHub link to one (https://github.com/mui/material-ui/blob/<commit>/docs/…/Demo.tsx)';

export function parseDemo(input, cwd = process.cwd()) {
  const value = String(input ?? '').trim().replace(/[?#].*$/, '');
  if (!MODULE_FILE.test(value)) {
    throw new Error(`--demo takes ${DEMO_USAGE}, got "${input}"`);
  }
  if (!/^https?:\/\//.test(value)) {
    return { file: path.resolve(cwd, value), label: path.basename(value) };
  }
  const link = value.match(GITHUB_FILE);
  if (!link) {
    throw new Error(`--demo takes ${DEMO_USAGE}, got "${input}"`);
  }
  const [, blobOwner, blobRepo, rawOwner, rawRepo, ref, filePath] = link;
  const owner = blobOwner ?? rawOwner;
  const repo = blobRepo ?? rawRepo;
  const pinned = COMMIT.test(ref);
  return {
    url: `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${filePath}`,
    label: path.basename(filePath),
    pinned,
    impliedPkgVersion: pinned && owner === 'mui' && repo === 'material-ui' ? `https://pkg.pr.new/mui/material-ui/@mui/material@${ref}` : null,
  };
}

export async function ensureDemo(input, { step } = {}) {
  const demo = parseDemo(input);
  if (!demo.url) {
    if (!fs.existsSync(demo.file)) {
      throw new Error(`--demo file not found: ${demo.file}`);
    }
    return demo;
  }
  const folder = crypto.createHash('sha1').update(demo.url).digest('hex').slice(0, 12);
  const file = path.join(cacheRoot(), 'demos', folder, demo.label);
  if (demo.pinned && fs.existsSync(file)) {
    return { ...demo, file };
  }
  const downloading = step?.('⬇', `downloading ${demo.label}…`);
  const res = await fetch(demo.url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) {
    throw new Error(`could not download --demo ${demo.url}: ${res.status} ${res.statusText}`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await res.text());
  downloading?.done(`${demo.label} downloaded`);
  return { ...demo, file };
}
