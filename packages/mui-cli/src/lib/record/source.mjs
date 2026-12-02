import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkoutAlias, checkoutJsx, loaderServer, viteAlias, viteOf } from '../checkout.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const withoutExtension = (id) => id.replace(/\.[jt]sx?$/, '');

export async function sourceLoader(root, muiDir) {
  const swaps = new Map([
    [path.join(muiDir, 'styles/styled'), path.join(HERE, 'recorder.mjs')],
    [path.join(muiDir, 'utils/memoTheme'), path.join(HERE, 'memo.mjs')],
  ]);
  const { transformWithOxc } = await viteOf();
  const server = await loaderServer(root, {
    logLevel: 'error',
    resolve: { alias: viteAlias(await checkoutAlias(root)), extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'] },
    ssr: { noExternal: [/^@mui\//] },
    plugins: [
      {
        name: 'mui-cli-record-styled',
        enforce: 'pre',
        async resolveId(source, importer, options) {
          const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
          return (resolved && swaps.get(withoutExtension(resolved.id))) ?? resolved;
        },
      },
      checkoutJsx(root, transformWithOxc),
    ],
  });
  return { load: (file) => server.ssrLoadModule(file), close: () => server.close() };
}
