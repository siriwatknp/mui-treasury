import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliMaterial, resolveBuild } from './build.mjs';
import { cacheRoot, contentHash, runTag } from './cache.mjs';
import { DATA_DIR } from './data.mjs';

const EXTRACTOR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'record');
const CLI_ROOT = path.resolve(EXTRACTOR, '../../..');
const PEERS = ['react', 'react-dom', '@emotion/react', '@emotion/styled'];

const peerFolders = () => {
  const requireFromCli = createRequire(path.join(CLI_ROOT, 'package.json'));
  const folderOf = (pkg) => path.resolve(path.dirname(requireFromCli.resolve(`${pkg}/package.json`)), pkg.split('/').map(() => '..').join('/'));
  return [...new Set(PEERS.map(folderOf))].join(path.delimiter);
};

/** Run the extractor on the @mui/material that resolves from `root`, or on an MUI X product's package. */
export function extract(root, { product, stdio = 'pipe' } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mui-cli-record-'));
  const out = path.join(temp, 'record.json');
  try {
    execFileSync(process.execPath, ['--import', path.join(EXTRACTOR, 'register.mjs'), path.join(EXTRACTOR, 'extract.mjs'), root, out, ...(product ? [product] : [])], {
      stdio: ['ignore', stdio, stdio === 'pipe' ? 'pipe' : stdio],
      env: { ...process.env, NODE_PATH: peerFolders(), ...(product ? { MUI_CLI_EXTRACT_X: '1' } : {}) },
      maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(fs.readFileSync(out, 'utf8'));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

const extractorStamp = () =>
  fs
    .readdirSync(EXTRACTOR)
    .sort()
    .map((file) => `${file}:${fs.statSync(path.join(EXTRACTOR, file)).mtimeMs}`)
    .join(',');

/** The folder holding this build's style record (seams.json + graph.json), recorded on first use; null for the CLI's own copy, whose record ships. */
export async function recordFor(build) {
  if (build.path === cliMaterial()) {
    return null;
  }
  const stamp = `${build.path}|${build.version}|${fs.statSync(path.join(build.path, 'package.json')).mtimeMs}|${extractorStamp()}`;
  const dir = path.join(cacheRoot(), 'records', contentHash(stamp));
  if (fs.existsSync(path.join(dir, 'graph.json'))) {
    return dir;
  }
  const { step } = await import('./progress.mjs');
  const recording = step('📒', `recording the style record of @mui/material ${build.version}…`);
  const data = extract(build.path);
  const shipped = new Map(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'material/seams.json'), 'utf8')).rows.map((row) => [row.id, row]));
  for (const row of data.rows) {
    const same = shipped.get(row.id);
    row.verified = same && JSON.stringify(same.value) === JSON.stringify(row.value) ? (same.verified ?? null) : null;
  }
  const { graph, components, ...seams } = data;
  const temp = `${dir}.${runTag()}`;
  fs.mkdirSync(temp, { recursive: true });
  try {
    fs.writeFileSync(path.join(temp, 'seams.json'), JSON.stringify(seams));
    fs.writeFileSync(path.join(temp, 'graph.json'), JSON.stringify({ $source: data.$source, components, graph }));
    try {
      fs.renameSync(temp, dir);
    } catch (err) {
      if (!fs.existsSync(path.join(dir, 'graph.json'))) {
        throw err;
      }
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  recording.done(`style record of @mui/material ${build.version}: ${data.rows.length} rows`);
  return dir;
}

/** Resolve this run's build and read its style record from here on. */
export async function selectBuild(options) {
  const build = await resolveBuild(options);
  const { useRecord } = await import('./seams.mjs');
  useRecord(await recordFor(build));
  return build;
}
