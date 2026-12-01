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

const envFor = ({ cache, inProcess } = {}) => {
  const env = { ...process.env, ...(cache && { XDG_CACHE_HOME: cache }) };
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

const parsed = ({ status, stdout, stderr }) => ({ status, stdout, stderr, out: `${stdout}${stderr}`, data: dataOf(stdout) });

export function mui(cwd, args, options) {
  return parsed(spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', timeout: 300000, env: envFor(options) }));
}

export function muiAsync(cwd, args, options) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env: envFor(options) });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d;
    });
    child.stderr.on('data', (d) => {
      stderr += d;
    });
    child.on('close', (status) => resolve(parsed({ status, stdout, stderr })));
  });
}

export const label = (data, kind, measures, tone = null) => data?.items.find((i) => i.kind === kind && i.measures === measures && i.tone === tone && !i.icon)?.label;

export function projectServers(cwd) {
  const dir = path.join(os.tmpdir(), 'mui-cli');
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('render-'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
    .filter((lock) => lock.hostRoot === cwd);
}
