import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkoutAlias, viteOf } from '../checkout.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SWAPS = [
  [/\/mui-material\/src\/styles\/styled\.[jt]s$/, path.join(HERE, 'recorder.mjs')],
  [/\/mui-material\/src\/utils\/memoTheme\.[jt]s$/, path.join(HERE, 'memo.mjs')],
];

export async function sourceLoader(root) {
  const alias = (await checkoutAlias(root)).map(({ find, flags, replacement }) => ({ find: flags === undefined ? find : new RegExp(find, flags), replacement }));
  const { createServer, transformWithOxc } = await viteOf();
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias, extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'] },
    ssr: { noExternal: [/^@mui\//] },
    plugins: [
      {
        name: 'mui-cli-record-styled',
        enforce: 'pre',
        async resolveId(source, importer, options) {
          const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
          const swap = resolved && SWAPS.find(([pattern]) => pattern.test(resolved.id));
          return swap ? swap[1] : resolved;
        },
      },
      {
        name: 'mui-cli-checkout-jsx',
        enforce: 'pre',
        transform(code, id) {
          return id.startsWith(root) && id.endsWith('.js') && !id.includes('/node_modules/') ? transformWithOxc(code, id, { lang: 'jsx', jsx: { runtime: 'automatic' } }) : null;
        },
      },
    ],
  });
  return { load: (file) => server.ssrLoadModule(file), close: () => server.close() };
}
