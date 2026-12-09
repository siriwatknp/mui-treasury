import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheRoot, publishDir } from './cache.mjs';
import { checkoutAt } from './checkout.mjs';

const CLI_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const PINNED_PR_BUILD = /^https:\/\/pkg\.pr\.new\/(?:[\w.-]+\/)*@mui\/material@([0-9a-f]{7,40})$/;

const BUILD_USAGE = 'project, cli, checkout, an exact version (9.3.0) or a pkg.pr.new link pinned to a commit (https://pkg.pr.new/mui/material-ui/@mui/material@4db06d1)';

export function parseBuild(input, source = '--build') {
  const value = String(input ?? '').trim();
  if (value === 'project' || value === 'cli' || value === 'checkout') {
    return { kind: value };
  }
  if (EXACT_VERSION.test(value)) {
    return { kind: 'version', spec: `@mui/material@${value}`, label: value, folder: value };
  }
  const pinned = value.match(PINNED_PR_BUILD);
  if (pinned) {
    return { kind: 'pr', spec: value, label: pinned[1], folder: `pr-${pinned[1]}` };
  }
  throw new Error(`${source} takes ${BUILD_USAGE}, got "${value}"`);
}

export function materialCacheRoot(env = process.env) {
  return path.join(cacheRoot(env), 'material');
}

export const materialIn = (from) => {
  try {
    return fs.realpathSync(path.dirname(createRequire(path.join(from, 'package.json')).resolve('@mui/material/package.json')));
  } catch {
    return null;
  }
};

const installedIn = (dir) => {
  const material = path.join(dir, 'node_modules/@mui/material');
  return fs.existsSync(path.join(material, 'package.json')) ? fs.realpathSync(material) : null;
};

const versionAt = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;

const loaded = (kind, dir) => ({ kind, version: versionAt(dir), path: dir });

let cliCopy;
export const cliMaterial = () => (cliCopy ??= materialIn(CLI_ROOT));

const cliBuild = () => {
  const own = cliMaterial();
  if (!own) {
    throw new Error('no @mui/material to render: install it in this project, or pass --build <version|pkg.pr.new link>');
  }
  return loaded('cli', own);
};

export function buildSetting(cwd) {
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'package.json');
    if (fs.existsSync(file)) {
      let manifest;
      try {
        manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (err) {
        throw new Error(`cannot read ${file}: ${err.message}`);
      }
      const value = manifest['mui-cli']?.build;
      return value === undefined ? null : parseBuild(value, `"mui-cli".build in ${file}`);
    }
    if (path.dirname(dir) === dir) {
      return null;
    }
  }
}

async function install({ spec, label, folder }) {
  const dir = path.join(materialCacheRoot(), folder);
  const cached = installedIn(dir);
  if (cached) {
    return cached;
  }
  const { step } = await import('./progress.mjs');
  const installing = step('📦', `installing @mui/material ${label}…`);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const temp = fs.mkdtempSync(`${dir}.installing-`);
  try {
    fs.writeFileSync(path.join(temp, 'package.json'), '{ "private": true }\n');
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const args = ['install', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund', '--no-package-lock', '--loglevel=error', spec];
    await promisify(execFile)(npm, args, { cwd: temp, shell: process.platform === 'win32', maxBuffer: 16 * 1024 * 1024 }).catch((err) => {
      const reason = String(err.stderr ?? '')
        .split('\n')
        .find((line) => line.startsWith('npm error') && !/^npm error code |complete log/.test(line));
      if (spec.startsWith('https://pkg.pr.new/') && /\b404\b|Not Found/.test(reason ?? '')) {
        throw new Error(
          `pkg.pr.new has no build for commit ${label}: the PR's CI publishes one per commit, and the newest commit may not have one yet. ` +
            'Run inside a checkout of the PR to render its source, or pin a commit whose build exists (the pkg.pr.new comment on the PR lists them)',
        );
      }
      throw new Error(`could not install ${spec}: ${reason ? reason.replace(/^npm error (\w+ )?/, '') : err.message}`);
    });
    if (!installedIn(temp)) {
      throw new Error(`could not install ${spec}: npm finished without @mui/material`);
    }
    publishDir(temp, dir, installedIn);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  const installed = installedIn(dir);
  installing.done(`@mui/material ${versionAt(installed)} installed`);
  return installed;
}

export async function resolveBuild({ flag, cwd = process.cwd(), demoLink = null } = {}) {
  const chosen = flag !== undefined ? parseBuild(flag) : (buildSetting(cwd) ?? (demoLink ? parseBuild(demoLink) : null));
  if (chosen?.kind === 'version' || chosen?.kind === 'pr') {
    return { ...loaded(chosen.kind, await install(chosen)), label: chosen.label };
  }
  if (chosen?.kind === 'cli') {
    return cliBuild();
  }
  const root = !chosen || chosen.kind === 'checkout' ? checkoutAt(cwd) : null;
  if (root) {
    const { checkoutAlias, materialSource } = await import('./checkout.mjs');
    const entries = await checkoutAlias(root).catch((err) => {
      if (chosen?.kind === 'checkout') {
        throw err;
      }
      return [];
    });
    const source = materialSource(entries);
    const repo = source ? 'material-ui' : entries.some(({ find }) => String(find).startsWith('@mui/x-')) ? 'mui-x' : null;
    if (repo) {
      const material = source ? path.dirname(source) : materialIn(root);
      if (!material) {
        throw new Error(`${root} is a mui-x clone whose @mui/material is not installed: run pnpm install there`);
      }
      return { ...loaded('checkout', material), repo, root };
    }
  }
  if (chosen?.kind === 'checkout') {
    throw new Error(`--build checkout: ${path.resolve(cwd)} is not inside a material-ui or mui-x clone (a folder whose vitest.shared.mts exports an alias for @mui/material or an @mui/x-* package)`);
  }
  const project = materialIn(cwd);
  if (project) {
    return loaded('project', project);
  }
  if (chosen?.kind === 'project') {
    throw new Error(`no @mui/material installed in ${path.resolve(cwd)}`);
  }
  return cliBuild();
}
