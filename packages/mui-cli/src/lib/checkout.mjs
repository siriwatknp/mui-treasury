import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheRoot, contentHash, writeAtomic } from './cache.mjs';

const CLI_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const MATERIAL_CORE = /^@mui\/(material|system|utils|styled-engine|private-theming)$/;
const NOT_SHIPPED = /\.(test|spec)\.|\.d\.ts$/;

export function checkoutAt(cwd) {
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'vitest.shared.mts'))) {
      return fs.realpathSync(dir);
    }
    if (path.dirname(dir) === dir) {
      return null;
    }
  }
}

export const viteOf = async () => import(createRequire(path.join(CLI_ROOT, 'package.json')).resolve('vite'));

export async function loaderServer(root, options = {}) {
  const { createServer } = await viteOf();
  return createServer({ root, configFile: false, logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, ...options });
}

export const existingEntries = (entries) => entries.filter(({ replacement }) => fs.existsSync(replacement.split('$')[0]));

export const viteAlias = (entries) => entries.map(({ find, flags, replacement }) => ({ find: flags === undefined ? find : new RegExp(find, flags), replacement }));

export const aliasCovers = (entries) => {
  const alias = viteAlias(entries);
  return (id) => alias.some(({ find }) => (typeof find === 'string' ? id === find || id.startsWith(`${find}/`) : find.test(id)));
};

export const materialSource = (entries) => entries.find(({ find }) => find === '@mui/material')?.replacement ?? null;

export const checkoutJsx = (root, transformWithOxc, jsx = { runtime: 'automatic' }) => ({
  name: 'mui-cli-checkout-jsx',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0];
    return file.startsWith(`${root}/`) && file.endsWith('.js') && !file.includes('/node_modules/') ? transformWithOxc(code, file, { lang: 'jsx', jsx }) : null;
  },
});

const aliasFile = (root) => path.join(cacheRoot(), 'checkouts', `${contentHash(`${root}|${fs.readFileSync(path.join(root, 'vitest.shared.mts'), 'utf8')}`)}.json`);

export const cachedAlias = (root) => JSON.parse(fs.readFileSync(aliasFile(root), 'utf8'));

export async function checkoutAlias(root) {
  const file = path.join(root, 'vitest.shared.mts');
  const cached = aliasFile(root);
  if (fs.existsSync(cached)) {
    return JSON.parse(fs.readFileSync(cached, 'utf8'));
  }
  const loader = await loaderServer(root);
  let alias;
  try {
    ({ alias } = await loader.ssrLoadModule(file));
  } finally {
    await loader.close();
  }
  if (!alias || typeof alias !== 'object') {
    writeAtomic(cached, '[]');
    throw new Error(`${file} no longer exports \`alias\` (an object, or a list of { find, replacement }): checkout builds resolve packages through it`);
  }
  const entries = (Array.isArray(alias) ? alias : Object.entries(alias).map(([find, replacement]) => ({ find, replacement }))).map(({ find, replacement }) =>
    find instanceof RegExp ? { find: find.source, flags: find.flags, replacement } : { find, replacement },
  );
  writeAtomic(cached, JSON.stringify(entries));
  return entries;
}

export function sourceStamp(entries) {
  const parts = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
      } else if (!NOT_SHIPPED.test(entry.name)) {
        const { size, mtimeMs } = fs.statSync(file);
        parts.push(`${file}:${size}:${mtimeMs}`);
      }
    }
  };
  entries
    .filter(({ find, replacement }) => typeof find === 'string' && MATERIAL_CORE.test(find) && fs.existsSync(replacement))
    .forEach(({ replacement }) => walk(replacement));
  return contentHash(parts.join('\n'));
}
