import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliMaterial, resolveBuild } from './build.mjs';
import { contentHash, publishDir, recordsDir, runTag } from './cache.mjs';
import { DATA_DIR } from './data.mjs';

const EXTRACTOR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'record');
const CLI_ROOT = path.resolve(EXTRACTOR, '../../..');
const PEERS = ['react', 'react-dom', '@emotion/react', '@emotion/styled'];

const peerFolders = () => {
  const requireFromCli = createRequire(path.join(CLI_ROOT, 'package.json'));
  const folderOf = (pkg) => {
    try {
      return path.resolve(path.dirname(requireFromCli.resolve(`${pkg}/package.json`)), pkg.split('/').map(() => '..').join('/'));
    } catch {
      return null;
    }
  };
  return [...new Set(PEERS.map(folderOf).filter(Boolean))].join(path.delimiter);
};

export async function extract(root, { product, checkout, stdio = 'pipe' } = {}) {
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mui-cli-record-'));
  const out = path.join(temp, 'record.json');
  try {
    execFileSync(process.execPath, ['--import', path.join(EXTRACTOR, 'register.mjs'), path.join(EXTRACTOR, 'extract.mjs'), root, out, ...(product ? [product] : [])], {
      stdio: ['ignore', stdio, stdio],
      env: { ...process.env, NODE_PATH: peerFolders(), ...(product ? { MUI_CLI_EXTRACT_X: '1' } : {}), ...(checkout ? { MUI_CLI_EXTRACT_CHECKOUT: checkout } : {}) },
      maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(fs.readFileSync(out, 'utf8'));
  } catch (err) {
    const reason = String(err.stderr ?? '')
      .split('\n')
      .reverse()
      .find((line) => /^\w*Error: /.test(line));
    throw reason ? new Error(reason.replace(/^\w*Error: /, '')) : err;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

export function recordFiles(data, previous = []) {
  const confirmed = new Map(previous.map((row) => [row.id, row]));
  for (const row of data.rows) {
    const same = confirmed.get(row.id);
    row.verified = same && JSON.stringify(same.value) === JSON.stringify(row.value) ? (same.verified ?? null) : null;
  }
  const { graph, components, ...seams } = data;
  return { seams, graph: { $source: data.$source, components, graph } };
}

const extractorCode = () =>
  [...fs.readdirSync(EXTRACTOR).sort().map((file) => path.join(EXTRACTOR, file)), path.join(EXTRACTOR, '../xStyled.mjs'), path.join(CLI_ROOT, 'package.json')]
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\0');

const shippedVersion = () => JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'material/graph.json'), 'utf8')).$source.mui;

export async function recordFor(build) {
  if (build.path === cliMaterial() && build.version === shippedVersion()) {
    return null;
  }
  const fromSource = build.repo === 'material-ui';
  const { checkoutAlias, sourceStamp } = await import('./checkout.mjs');
  const sources = fromSource ? sourceStamp(await checkoutAlias(build.root)) : fs.statSync(path.join(build.path, 'package.json')).mtimeMs;
  const stamp = `${fs.realpathSync(CLI_ROOT)}|${build.path}|${build.version}|${sources}|${extractorCode()}`;
  const dir = path.join(recordsDir(), contentHash(stamp));
  const complete = (folder) => fs.existsSync(path.join(folder, 'graph.json'));
  if (complete(dir)) {
    const now = new Date();
    fs.utimesSync(dir, now, now);
    return dir;
  }
  const { step } = await import('./progress.mjs');
  const recording = step('📒', `recording the style record of @mui/material ${build.version}…`);
  const data = await extract(fromSource ? build.root : build.path, fromSource ? { checkout: build.root } : {});
  const files = recordFiles(data, JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'material/seams.json'), 'utf8')).rows);
  const temp = `${dir}.${runTag()}`;
  fs.mkdirSync(temp, { recursive: true });
  fs.writeFileSync(path.join(temp, 'seams.json'), JSON.stringify(files.seams));
  fs.writeFileSync(path.join(temp, 'graph.json'), JSON.stringify(files.graph));
  publishDir(temp, dir, complete);
  recording.done(`style record of @mui/material ${build.version}: ${data.rows.length} rows`);
  return dir;
}

export async function selectBuild(options) {
  const build = await resolveBuild(options);
  if (build.kind === 'checkout') {
    const { aliasCovers, checkoutAlias, existingEntries } = await import('./checkout.mjs');
    (await import('./renders.mjs')).useSourcePackages(aliasCovers(existingEntries(await checkoutAlias(build.root))));
  }
  const { useRecord } = await import('./seams.mjs');
  try {
    useRecord(await recordFor(build));
  } catch (err) {
    const { note } = await import('./progress.mjs');
    note('⚠', `could not record the style record of @mui/material ${build.version} (${err.message.split('\n')[0]}) — reading the one this CLI ships instead`);
    useRecord(null);
  }
  return build;
}
