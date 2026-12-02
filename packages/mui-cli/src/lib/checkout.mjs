import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheRoot, contentHash, writeAtomic } from './cache.mjs';

const CLI_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const REPOS = { 'material-ui': 'packages/mui-material/package.json', 'mui-x': 'packages/x-data-grid/package.json' };
const MATERIAL_SOURCES = ['mui-material', 'mui-system', 'mui-utils', 'mui-styled-engine', 'mui-private-theming'];

export function checkoutAt(cwd) {
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'vitest.shared.mts'))) {
      const repo = Object.keys(REPOS).find((name) => fs.existsSync(path.join(dir, REPOS[name])));
      if (repo) {
        return { root: fs.realpathSync(dir), repo };
      }
    }
    if (path.dirname(dir) === dir) {
      return null;
    }
  }
}

export const viteOf = async () => import(createRequire(path.join(CLI_ROOT, 'package.json')).resolve('vite'));

const aliasFile = (root) => path.join(cacheRoot(), 'checkouts', `${contentHash(`${root}|${fs.readFileSync(path.join(root, 'vitest.shared.mts'), 'utf8')}`)}.json`);

export const cachedAlias = (root) => JSON.parse(fs.readFileSync(aliasFile(root), 'utf8'));

export async function checkoutAlias(root) {
  const file = path.join(root, 'vitest.shared.mts');
  const cached = aliasFile(root);
  if (fs.existsSync(cached)) {
    return JSON.parse(fs.readFileSync(cached, 'utf8'));
  }
  const { createServer } = await viteOf();
  const loader = await createServer({ root, configFile: false, logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  let alias;
  try {
    ({ alias } = await loader.ssrLoadModule(file));
  } finally {
    await loader.close();
  }
  if (!alias || typeof alias !== 'object') {
    throw new Error(`${file} no longer exports \`alias\` (an object, or a list of { find, replacement }): checkout builds resolve packages through it`);
  }
  const entries = (Array.isArray(alias) ? alias : Object.entries(alias).map(([find, replacement]) => ({ find, replacement }))).map(({ find, replacement }) =>
    find instanceof RegExp ? { find: find.source, flags: find.flags, replacement } : { find, replacement },
  );
  writeAtomic(cached, JSON.stringify(entries));
  return entries;
}

export const aliasCovers = (entries) => (id) =>
  entries.some(({ find, flags }) => (flags === undefined ? id === find || id.startsWith(`${find}/`) : new RegExp(find, flags).test(id)));

export function sourceStamp(root) {
  const parts = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
      } else {
        const { size, mtimeMs } = fs.statSync(file);
        parts.push(`${path.relative(root, file)}:${size}:${mtimeMs}`);
      }
    }
  };
  MATERIAL_SOURCES.map((pkg) => path.join(root, 'packages', pkg, 'src')).filter((dir) => fs.existsSync(dir)).forEach(walk);
  return contentHash(parts.join('\n'));
}
