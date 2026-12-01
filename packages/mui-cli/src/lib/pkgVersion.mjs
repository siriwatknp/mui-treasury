import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const PINNED_PR_BUILD = /^https:\/\/pkg\.pr\.new\/(?:[\w.-]+\/)*@mui\/material@([0-9a-f]{7,40})$/;

export const PKG_VERSION_USAGE = 'an exact version (9.3.0) or a pkg.pr.new link pinned to a commit (https://pkg.pr.new/mui/material-ui/@mui/material@4db06d1)';

export function parsePkgVersion(input) {
  const value = String(input ?? '').trim();
  if (EXACT_VERSION.test(value)) {
    return { spec: `@mui/material@${value}`, label: value, folder: value };
  }
  const pinned = value.match(PINNED_PR_BUILD);
  if (pinned) {
    return { spec: value, label: pinned[1], folder: `pr-${pinned[1]}` };
  }
  throw new Error(`--pkg-version takes ${PKG_VERSION_USAGE}, got "${value}"`);
}

export function cacheRoot(env = process.env) {
  return path.join(env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'mui-cli');
}

export function materialCacheRoot(env = process.env) {
  return path.join(cacheRoot(env), 'material');
}

const installedVersion = (dir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'node_modules/@mui/material/package.json'), 'utf8')).version;
  } catch {
    return null;
  }
};

export async function ensureMaterial(input, { step } = {}) {
  const { spec, label, folder } = parsePkgVersion(input);
  const dir = path.join(materialCacheRoot(), folder);
  const cached = installedVersion(dir);
  if (cached) {
    return { dir, version: cached, label };
  }
  const installing = step?.('📦', `installing @mui/material ${label}…`);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const temp = fs.mkdtempSync(`${dir}.installing-`);
  try {
    fs.writeFileSync(path.join(temp, 'package.json'), '{ "private": true }\n');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const args = ['install', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund', '--no-package-lock', '--loglevel=error', spec];
    await promisify(execFile)(npm, args, { cwd: temp, shell: process.platform === 'win32', maxBuffer: 16 * 1024 * 1024 }).catch((err) => {
      const reason = String(err.stderr ?? '')
        .split('\n')
        .find((line) => line.startsWith('npm error') && !/^npm error code |complete log/.test(line));
      throw new Error(`could not install ${spec}: ${reason ? reason.replace(/^npm error (\w+ )?/, '') : err.message}`);
    });
    if (!installedVersion(temp)) {
      throw new Error(`could not install ${spec}: npm finished without @mui/material`);
    }
    try {
      fs.renameSync(temp, dir);
    } catch (err) {
      if (!installedVersion(dir)) {
        throw err;
      }
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  const version = installedVersion(dir);
  installing?.done(`@mui/material ${version} installed`);
  return { dir, version, label };
}
