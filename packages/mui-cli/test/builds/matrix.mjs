import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { materialCacheRoot } from '../../src/lib/build.mjs';
import { CLI_ROOT, mui as run, muiAsync as runAsync } from '../helpers/cli.mjs';

export const BUILD_CACHE = path.join(os.tmpdir(), 'mui-cli-builds-cache', crypto.createHash('sha1').update(CLI_ROOT).digest('hex').slice(0, 8));
const cliMaterialDir = fs.realpathSync(path.dirname(createRequire(path.join(CLI_ROOT, 'package.json')).resolve('@mui/material/package.json')));
const cliMaterial = JSON.parse(fs.readFileSync(path.join(cliMaterialDir, 'package.json'), 'utf8')).version;
const MENU2_DEMO = 'https://github.com/mui/material-ui/blob/4a3b079/docs/data/material/components/menu2/demos/basic/BasicMenu2.tsx';

function installedProject(version) {
  const dir = path.join(BUILD_CACHE, `project-${version}`);
  if (fs.existsSync(path.join(dir, 'node_modules/@mui/material/package.json'))) {
    return dir;
  }
  fs.mkdirSync(BUILD_CACHE, { recursive: true });
  const temp = fs.mkdtempSync(`${dir}.installing-`);
  try {
    fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ private: true, dependencies: { '@mui/material': version } }));
    execFileSync('npm', ['install', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: temp, stdio: 'inherit', shell: process.platform === 'win32' });
    try {
      fs.renameSync(temp, dir);
    } catch (err) {
      if (!fs.existsSync(path.join(dir, 'node_modules/@mui/material/package.json'))) {
        throw err;
      }
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  return dir;
}

const projectDir = fs.realpathSync(installedProject('9.3.0'));
const materialCache = path.join(fs.realpathSync(BUILD_CACHE), path.relative(BUILD_CACHE, materialCacheRoot({ XDG_CACHE_HOME: BUILD_CACHE })));

function checkoutRow(kind, variable, needs, materialOf) {
  if (!process.env[variable]) {
    return { kind, unavailable: `set ${variable} to ${needs}` };
  }
  const root = fs.realpathSync(process.env[variable]);
  const material = fs.realpathSync(materialOf(root));
  return {
    kind,
    buildKind: 'checkout',
    args: [],
    cwd: root,
    checkout: root,
    material: JSON.parse(fs.readFileSync(path.join(material, 'package.json'), 'utf8')).version,
    loadedFrom: (dir) => dir === material,
  };
}

export const BUILDS = [
  { kind: 'cli', args: [], material: cliMaterial, shippedRecord: true, loadedFrom: (dir) => dir === cliMaterialDir },
  { kind: 'version', args: ['--build', '9.3.0'], material: '9.3.0', loadedFrom: (dir) => dir.startsWith(materialCache) },
  { kind: 'pr', args: ['--build', 'https://pkg.pr.new/mui/material-ui/@mui/material@4a3b079'], material: '10.0.0-alpha.0', menu2Demo: MENU2_DEMO, loadedFrom: (dir) => dir.startsWith(materialCache) },
  { kind: 'project', args: [], material: '9.3.0', cwd: projectDir, loadedFrom: (dir) => dir.startsWith(projectDir) },
  { ...checkoutRow('checkout-material', 'MUI_CLI_CHECKOUT_MATERIAL', 'a material-ui clone at v9.6.0 with its dependencies installed', (root) => path.join(root, 'packages/mui-material')), recordsFromSource: true },
  checkoutRow('checkout-x', 'MUI_CLI_CHECKOUT_X', 'a mui-x clone at v9.19.0 with its dependencies installed', (root) =>
    path.dirname(createRequire(path.join(root, 'package.json')).resolve('@mui/material/package.json')),
  ),
];

export const mui = (cwd, args, options) => run(cwd, args, { cache: BUILD_CACHE, ...options });
export const muiAsync = (cwd, args, options) => runAsync(cwd, args, { cache: BUILD_CACHE, ...options });
