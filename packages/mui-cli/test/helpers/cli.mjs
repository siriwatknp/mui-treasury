import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLI_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BIN = path.join(CLI_ROOT, 'bin/mui.mjs');

export function project(prefix) {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`)));
}

const envFor = ({ cache, inProcess, env: extra } = {}) => {
  const env = { ...process.env, ...(cache && { XDG_CACHE_HOME: cache }), ...extra };
  if (inProcess === false) {
    delete env.MUI_CLI_NO_SERVER;
  }
  return inProcess ? { ...env, MUI_CLI_NO_SERVER: '1' } : env;
};

const dataOf = (stdout) => {
  try {
    return JSON.parse(stdout).data;
  } catch {
    return null;
  }
};

const parsed = ({ status, signal, error, stdout = '', stderr = '' }) => ({
  status,
  signal,
  error,
  stdout,
  stderr,
  out: `${stdout}${stderr}${signal ? `\n[killed by ${signal}]` : ''}${error ? `\n[${error.message}]` : ''}`,
  data: dataOf(stdout),
});

const TIMEOUT_MS = 300000;

export function mui(cwd, args, options) {
  return parsed(spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', timeout: TIMEOUT_MS, env: envFor(options) }));
}

export function muiAsync(cwd, args, options) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env: envFor(options), timeout: TIMEOUT_MS });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => {
      stdout += d;
    });
    child.stderr.setEncoding('utf8').on('data', (d) => {
      stderr += d;
    });
    child.on('error', (error) => resolve(parsed({ status: null, error, stdout, stderr })));
    child.on('close', (status, signal) => resolve(parsed({ status, signal, stdout, stderr })));
  });
}

export const label = (data, kind, measures, tone = null) => data?.items.find((i) => i.kind === kind && i.measures === measures && i.tone === tone && !i.icon)?.label;

const readLock = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

export function projectServers(cwd) {
  const dir = path.join(os.tmpdir(), 'mui-cli');
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir)
    .filter((f) => /^render-\w+\.json$/.test(f))
    .map((f) => readLock(path.join(dir, f)))
    .filter((lock) => lock?.hostRoot === cwd);
}
