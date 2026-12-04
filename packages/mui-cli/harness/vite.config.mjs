import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { normalizePath, searchForWorkspaceRoot, transformWithOxc } from 'vite';
import { aliasCovers, cachedAlias, checkoutJsx, existingEntries, materialSource, viteAlias } from '../src/lib/checkout.mjs';
import { X_STYLED, xStyledProducts } from '../src/lib/xStyled.mjs';

// Every Material UI entry a render may import, bundled in one pass up front: renders import components lazily, and
// a later optimizer pass would bundle a second copy of the theme context (the theme then never reaches the component).
const record = path.resolve(fileURLToPath(import.meta.url), '../../data/material/renders.json');
const rendered = Object.keys(JSON.parse(fs.readFileSync(record, 'utf8')).components);
// composites with no styles of their own (TextField) render too: every graph component the project's Material UI exports
const { graph } = JSON.parse(fs.readFileSync(path.resolve(record, '../graph.json'), 'utf8'));
const requireFromHost = createRequire(path.join(process.env.MUI_CLI_HOST_ROOT ?? process.cwd(), 'package.json'));
const CLI_ROOT = path.resolve(fileURLToPath(import.meta.url), '../..');
const materialDir = process.env.MUI_CLI_MATERIAL_DIR || null;
const rendersDir = process.env.MUI_CLI_RENDERS_DIR;
const cliWritten = [rendersDir, process.env.MUI_CLI_DEMOS_DIR].filter(Boolean);
const cliWrittenPrefixes = cliWritten.map((dir) => `${normalizePath(dir)}/`);
const isBare = (id) => !id.startsWith('.') && !id.startsWith('/') && !id.startsWith('\0') && !/^[a-z]+:/.test(id);
const MATERIAL_CORE = /^@mui\/(material|system|utils|styled-engine|private-theming|types|core-downloads-tracker)(\/|$)/;
const ONE_COPY = /^@mui\/(material|system|utils|styled-engine|private-theming|types|core-downloads-tracker|icons-material)(\/|$)/;
const requireMaterial = materialDir ? createRequire(path.join(materialDir, 'package.json')) : null;
const materialInstall = materialDir?.split(`${path.sep}node_modules${path.sep}`)[0];
const checkoutRoot = process.env.MUI_CLI_CHECKOUT_ROOT || null;
const checkoutEntries = checkoutRoot ? existingEntries(cachedAlias(checkoutRoot)) : [];
const sourceAlias = viteAlias(checkoutEntries);
const fromSource = aliasCovers(checkoutEntries);
const materialFolder = materialSource(checkoutEntries);
const asGlob = (file) => normalizePath(file).replace(/[()[\]{}*?!+@]/g, '\\$&');
const indexIn = (dir) => ['index.js', 'index.ts', 'index.tsx'].map((file) => path.join(dir, file)).find((file) => fs.existsSync(file)) ?? [];
const componentFolders = (dir) =>
  fs.statSync(dir).isDirectory() ? fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && /^[A-Z]/.test(entry.name)).map((entry) => path.join(dir, entry.name)) : [];
const everySourceComponentIndex = checkoutEntries
  .filter(({ find, replacement }) => typeof find === 'string' && find.startsWith('@mui/') && !replacement.includes('node_modules'))
  .flatMap(({ replacement }) => [replacement, ...componentFolders(replacement)].flatMap(indexIn))
  .map(asGlob);
const sourceVersion = materialFolder ? JSON.parse(fs.readFileSync(path.join(materialFolder, '../package.json'), 'utf8')).version : null;
const [release, prerelease] = sourceVersion ? sourceVersion.split(/-(.*)/) : [];
const [major, minor, patch] = release ? release.split('.') : [];
const sourceDefines = {
  'process.env.NODE_ENV': JSON.stringify('development'),
  ...(sourceVersion && {
    'process.env.MUI_VERSION': JSON.stringify(sourceVersion),
    'process.env.MUI_MAJOR_VERSION': JSON.stringify(major),
    'process.env.MUI_MINOR_VERSION': JSON.stringify(minor),
    'process.env.MUI_PATCH_VERSION': JSON.stringify(patch),
    'process.env.MUI_PRERELEASE': JSON.stringify(prerelease),
  }),
};
const requireFor = (entry) => (requireMaterial && MATERIAL_CORE.test(entry) ? requireMaterial : requireFromHost);
const exported = (c) => {
  try {
    requireFor('@mui/material').resolve(`@mui/material/${c.replace(/^Mui/, '')}`);
    return true;
  } catch {
    return false;
  }
};
const composites = Object.keys(graph).filter((c) => !rendered.includes(c) && exported(c));
// …and every package entry the shipped docs demos import (Box, Stack, colors…): one found mid-run re-bundles and reloads every page
const demoDirs = ['render-demos', 'composition-demos', 'content-cases'].map((d) => path.resolve(record, '..', d)).filter((d) => fs.existsSync(d));
const demoImports = demoDirs
  .flatMap((dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')))
  .flatMap((src) => [...src.matchAll(/from '(@mui\/(?:material|icons-material|system|utils)(?:\/[\w/-]+)?)'/g)].map((m) => m[1]));
const resolvable = (entry) => {
  try {
    requireFor(entry).resolve(entry);
    return true;
  } catch {
    return false;
  }
};
// MUI X packages with style rows, when the project has them (a project without MUI X renders Material UI only)
const xEntries = xStyledProducts().map((p) => X_STYLED[p].package).filter(resolvable);
const buildEntries = materialDir
  ? Object.keys(JSON.parse(fs.readFileSync(requireMaterial.resolve('@mui/material/package.json'), 'utf8')).exports ?? {})
      .filter((key) => /^\.\/\w+$/.test(key))
      .map((key) => `@mui/material/${key.slice(2)}`)
      .filter(resolvable)
  : [];
const renderedEntries = rendered.map((c) => `@mui/material/${c.replace(/^Mui/, '')}`).filter((entry) => !materialDir || resolvable(entry));
const muiEntries = [...new Set(['@mui/material/styles', '@mui/material/SvgIcon', '@mui/material/version', ...renderedEntries, ...composites.map((c) => `@mui/material/${c.replace(/^Mui/, '')}`), ...demoImports.filter(resolvable), ...xEntries, ...buildEntries])].filter((entry) => !fromSource(entry));

export default {
  plugins: [
    react(),
    ...(checkoutRoot ? [checkoutJsx(normalizePath(checkoutRoot), transformWithOxc, { runtime: 'automatic', development: true })] : []),
    {
      name: 'mui-cli-generated-renders',
      enforce: 'pre',
      async resolveId(id, importer, options) {
        if (id.startsWith('/_renders/')) {
          return path.join(rendersDir, id.slice('/_renders/'.length));
        }
        if (isBare(id) && importer && cliWrittenPrefixes.some((prefix) => normalizePath(importer).startsWith(prefix))) {
          return this.resolve(id, path.join(CLI_ROOT, 'package.json'), { ...options, skipSelf: true });
        }
        return null;
      },
    },
  ],
  cacheDir: process.env.MUI_CLI_VITE_CACHE,
  ...(checkoutRoot ? { define: sourceDefines } : {}),
  resolve: {
    alias: [
      ...sourceAlias,
      {
        find: ONE_COPY,
        replacement: '@mui/$1$2',
        customResolver(source, importer, options) {
          const from = materialDir && MATERIAL_CORE.test(source) ? materialDir : CLI_ROOT;
          return this.resolve(source, path.join(from, 'package.json'), { ...options, skipSelf: true });
        },
      },
    ],
    dedupe: ['react', 'react-dom', '@emotion/react', '@emotion/styled'],
  },
  // the docs' static files the demos reference (avatars, card images), shipped by sync-compositions
  publicDir: path.resolve(fileURLToPath(import.meta.url), '../../data/material/public'),
  optimizeDeps: {
    ...(checkoutRoot ? { rolldownOptions: { moduleTypes: { '.js': 'jsx' } }, entries: ['capture.html', ...everySourceComponentIndex] } : {}),
    include: ['prop-types', 'react-is', 'hoist-non-react-statics', 'react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', ...new Set(muiEntries)],
  },
  server: {
    // theme files and a checkout's source are not Vite's to watch: the render engine drops their modules and reloads a page between renders
    // (renderEngine `ready`); a Vite reload could land in the middle of one
    watch: { ignored: [...(process.env.MUI_CLI_THEME_DIR ? process.env.MUI_CLI_THEME_DIR.split(path.delimiter) : []), ...cliWritten, process.env.MUI_CLI_VITE_CACHE, checkoutRoot].filter(Boolean).map((dir) => `${asGlob(dir)}/**`) },
    fs: {
      // /@fs/ + raw-file serves: package root, the host project and its workspace root (peer deps and the
      // font packages --font names live there; pnpm keeps them in the workspace root's store), and the --theme dir
      allow: [
        CLI_ROOT,
        rendersDir,
        process.env.MUI_CLI_VITE_CACHE,
        ...(process.env.MUI_CLI_HOST_ROOT ? [process.env.MUI_CLI_HOST_ROOT, searchForWorkspaceRoot(process.env.MUI_CLI_HOST_ROOT)] : []),
        ...(process.env.MUI_CLI_THEME_DIR ? process.env.MUI_CLI_THEME_DIR.split(path.delimiter) : []),
        ...(materialInstall ? [materialInstall] : []),
        ...(checkoutRoot ? [checkoutRoot] : []),
      ],
    },
  },
};
