import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { cacheRoot } from './cache.mjs';

export function stripTypes(source, file) {
  const emit = process.emitWarning;
  process.emitWarning = (warning, ...rest) => {
    if (!/Type Stripping|stripTypeScriptTypes/i.test(String(warning))) {
      emit.call(process, warning, ...rest);
    }
  };
  try {
    return stripTypeScriptTypes(source);
  } catch (err) {
    throw new Error(`could not read ${file} as TypeScript (${err.code ?? err.message})`);
  } finally {
    process.emitWarning = emit;
  }
}

const TS = /\.(ts|mts|tsx|jsx)$/;
const BARE = /((?:from|import)\s*\(?\s*)(['"])([^'"./][^'"]*)\2/g;
const resolvedFromCli = (spec) => {
  try {
    return import.meta.resolve(spec);
  } catch {
    return null;
  }
};
const RESOLVE_EXT = ['', '.ts', '.mts', '.tsx', '.js', '.mjs', '.jsx', '/index.ts', '/index.tsx', '/index.js'];

/**
 * Compiled the way the app's bundler would: Vite drops imports used only as types (`import { ThemeComponents }` without
 * `type`) and compiles JSX (icons in defaultProps, a ThemeProvider next to the theme). Without Vite, types are stripped.
 */
async function toModule(abs) {
  const source = fs.readFileSync(abs, 'utf8');
  const vite = await import('./renderEngine.mjs').then(({ importPeer }) => importPeer('vite')).catch(() => null);
  if (!vite) {
    return stripTypes(source, abs);
  }
  const { code } = vite.transformWithOxc
    ? await vite.transformWithOxc(source, abs, { jsx: { runtime: 'automatic' } })
    : await vite.transformWithEsbuild(source, abs, { loader: /\.[jt]sx$/.test(abs) ? 'tsx' : 'ts', jsx: 'automatic' });
  return code;
}

/**
 * A .ts module as an importable .mjs in the user cache, types stripped. A moved module resolves nothing on its own, so
 * bare specifiers (@mui/material) are pinned to what the CLI itself resolves, and relative imports (a theme's own tokens
 * file) point back at the original files, TypeScript ones stripped the same way, since Node only imports .ts from 22.18.
 */
async function stripToCache(abs, dir, made) {
  const source = await toModule(abs);
  const pattern = /((?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\2/g;
  const urls = new Map();
  for (const [, , , spec] of source.matchAll(pattern)) {
    const target = RESOLVE_EXT.map((ext) => path.resolve(path.dirname(abs), spec + ext)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    if (target && !urls.has(spec)) {
      urls.set(spec, pathToFileURL(TS.test(target) ? await stripToCache(target, dir, made) : target).href);
    }
  }
  const out = source
    .replace(pattern, (whole, lead, quote, spec) => (urls.has(spec) ? `${lead}${quote}${urls.get(spec)}${quote}` : whole))
    .replace(BARE, (whole, lead, quote, spec) => {
      const url = resolvedFromCli(spec);
      return url ? `${lead}${quote}${url}${quote}` : whole;
    });
  const tmp = path.join(dir, `theme-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmp, out);
  made.push(tmp);
  return tmp;
}

async function importThemeModule(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    throw new Error(`no such file: ${file}`);
  }
  const made = [];
  try {
    let importPath = abs;
    if (TS.test(abs)) {
      const dir = path.join(cacheRoot(), 'theme-modules');
      fs.mkdirSync(dir, { recursive: true });
      importPath = await stripToCache(abs, dir, made);
    }
    const mod = await import(`${pathToFileURL(importPath).href}?t=${Date.now()}`);
    if (!mod.default || typeof mod.default !== 'object') {
      throw new Error(`--theme file must default-export a theme options object: ${file}`);
    }
    return mod.default;
  } finally {
    made.forEach((tmp) => fs.rmSync(tmp, { force: true }));
  }
}

/** A createTheme() RESULT (not options): runtime methods only a built theme has. */
export const isCreatedTheme = (obj) =>
  Boolean(obj) &&
  (typeof obj.applyStyles === 'function' || typeof obj.palette?.getContrastText === 'function');

/** Default export of a --theme module (options OR a created theme). */
export async function loadThemeModule(file) {
  return importThemeModule(file);
}

