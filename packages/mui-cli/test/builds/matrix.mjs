import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLI_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BIN = path.join(CLI_ROOT, 'bin/mui.mjs');
export const BUILD_CACHE = path.join(os.tmpdir(), 'mui-cli-builds-cache');
const cliMaterial = JSON.parse(fs.readFileSync(createRequire(path.join(CLI_ROOT, 'package.json')).resolve('@mui/material/package.json'), 'utf8')).version;

export const BUILDS = [
  { kind: 'cli', args: [], material: cliMaterial },
  { kind: 'version', args: ['--pkg-version', '9.3.0'], material: '9.3.0' },
  { kind: 'pr', args: ['--pkg-version', 'https://pkg.pr.new/mui/material-ui/@mui/material@4a3b079'], material: '10.0.0-alpha.0', commit: '4a3b079' },
  { kind: 'project', unavailable: 'step 3 (--build): renders use the CLI copy, never the project install' },
  { kind: 'checkout-material', unavailable: 'step 5: checkout builds are not supported yet; they will read a clone from MUI_CLI_CHECKOUT_MATERIAL' },
  { kind: 'checkout-x', unavailable: 'step 5: checkout builds are not supported yet; they will read a clone from MUI_CLI_CHECKOUT_X' },
];

export function project(prefix) {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`)));
}

const envFor = ({ cache = BUILD_CACHE, inProcess = false } = {}) => {
  const env = { ...process.env, XDG_CACHE_HOME: cache };
  delete env.MUI_CLI_NO_SERVER;
  return inProcess ? { ...env, MUI_CLI_NO_SERVER: '1' } : env;
};

const parsed = (r) => {
  const out = `${r.stdout}${r.stderr}`;
  try {
    return { status: r.status, out, data: JSON.parse(r.stdout).data };
  } catch {
    return { status: r.status, out, data: null };
  }
};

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

export async function inkOnEdges(file, cssMargin, scale = 2) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    const src = `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
    return await page.evaluate(
      async ({ src, band }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, img.width, img.height);
        const inked = (x, y) => {
          const i = (y * img.width + x) * 4;
          return data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245;
        };
        const edges = { top: 0, right: 0, bottom: 0, left: 0 };
        for (let y = 0; y < img.height; y += 1) {
          for (let x = 0; x < img.width; x += 1) {
            if (inked(x, y)) {
              edges.top += Number(y < band);
              edges.bottom += Number(y >= img.height - band);
              edges.left += Number(x < band);
              edges.right += Number(x >= img.width - band);
            }
          }
        }
        return edges;
      },
      { src, band: cssMargin * scale },
    );
  } finally {
    await browser.close();
  }
}
