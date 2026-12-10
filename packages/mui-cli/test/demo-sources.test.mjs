import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(fileURLToPath(import.meta.url), '../../bin/mui.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'demo-sources-')));
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const mui = (cwd, ...args) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: { ...process.env, XDG_CACHE_HOME: path.join(root, 'cache') } });
  return { ...r, data: r.stdout.startsWith('{') ? JSON.parse(r.stdout).data : null };
};
const copyVersion = JSON.parse(fs.readFileSync(path.resolve(BIN, '../../data/material/demos/index.json'), 'utf8')).demoSource.replace(/^v/, '');
const copy = `the CLI's copy of the Material UI ${copyVersion.replaceAll('.', '\\.')} docs`;
const fence = (lang, body) => ['```' + lang, body, '```'].join('\n');

const WIDGET_PAGE = `---
productId: material-ui
title: React Widget component
components: Widget, WidgetItem
---

# Widget

## Basic widget

A [widget](/x) shows one thing. It has more to say.

${fence('tsx', "import Widget from '@mui/material/Widget';\n\nexport default function BasicWidget() {\n  return <Widget />;\n}")}

Use it like this:

${fence('jsx', '<Widget dense />')}

### Plain JavaScript

Some demos only have JavaScript.

${fence('jsx', 'function JsOnlyWidget() {\n  return null;\n}\nexport default JsOnlyWidget;')}

## Responsive

A widget declared first and exported after.

${fence('tsx', 'function ResponsiveWidget() {\n  return null;\n}\nexport default ResponsiveWidget;')}

## Accessibility

A snippet, not a demo:

${fence('jsx', 'export default function MyApp() {\n  return <Widget />;\n}')}
`;

const project = path.join(root, 'project');
write(path.join(project, 'package.json'), '{ "private": true }\n');
write(path.join(project, 'node_modules/@mui/material/package.json'), JSON.stringify({ name: '@mui/material', version: '9.9.0' }));
write(path.join(project, 'node_modules/@mui/material/docs/material-ui/react-widget.md'), WIDGET_PAGE);

const older = path.join(root, 'older');
write(path.join(older, 'package.json'), '{ "private": true }\n');
write(path.join(older, 'node_modules/@mui/material/package.json'), JSON.stringify({ name: '@mui/material', version: '9.4.0' }));

const clone = path.join(root, 'material-ui');
const components = path.join(clone, 'docs/data/material/components');
write(path.join(clone, 'vitest.shared.mts'), 'export const alias = {};\n');
write(path.join(clone, 'packages/mui-material/package.json'), JSON.stringify({ name: '@mui/material', version: '10.0.0-alpha.1' }));
write(path.join(components, 'widget/widget.md'), '---\ncomponents: Widget\n---\n\n# Widget\n\n## Basic widget\n\nThe widget from source.\n\n{{"demo": "BasicWidget.js"}}\n');
write(path.join(components, 'widget/BasicWidget.tsx'), 'export default function BasicWidget(): React.ReactNode {\n  return null;\n}\n');
write(path.join(components, 'widget/BasicWidget.js'), 'export default function BasicWidget() {\n  return null;\n}\n');
write(path.join(components, 'gadget/gadget.md'), '---\ncomponents: Gadget, GadgetItem\n---\n\n# Gadget\n\n## Basic gadget\n\nA gadget in a demo folder.\n\n{{"component": "file://./demos/basic/index.ts"}}\n');
write(path.join(components, 'gadget/demos/basic/index.ts'), "import { createDemo } from '@mui/internal-core-docs/utils/createDemo';\n\nimport BasicGadget from './BasicGadget';\nimport ClientProvider from './client';\n\nexport default createDemo(import.meta.url, BasicGadget, { ClientProvider });\n");
write(path.join(components, 'gadget/demos/basic/BasicGadget.tsx'), 'export default function BasicGadget() {\n  return null;\n}\n');

const xClone = path.join(root, 'mui-x');
const grid = path.join(xClone, 'docs/data/data-grid');
write(path.join(xClone, 'vitest.shared.mts'), 'export const alias = {};\n');
write(path.join(xClone, 'packages/x-data-grid/package.json'), JSON.stringify({ name: '@mui/x-data-grid', version: '9.99.0' }));
write(path.join(grid, 'overview/overview.md'), '# Data Grid - Overview\n\n## Basic\n\nThe simplest grid.\n\n{{"demo": "SimpleGrid.js", "bg": "inline"}}\n');
write(path.join(grid, 'overview/SimpleGrid.tsx'), "import { DataGrid } from '@mui/x-data-grid';\n\nexport default function SimpleGrid() {\n  return <DataGrid rows={[]} columns={[]} />;\n}\n");
write(path.join(grid, 'filtering/index.md'), '# Data Grid - Filtering\n\n## Quick filter\n\nFilter as you type.\n\n{{"demo": "QuickFilterGrid.js"}}\n');
write(path.join(grid, 'filtering/QuickFilterGrid.tsx'), "import { DataGridPro } from '@mui/x-data-grid-pro';\n\nexport default function QuickFilterGrid() {\n  return <DataGridPro rows={[]} columns={[]} />;\n}\n");
write(path.join(grid, 'filtering/header-filters.md'), '# Data Grid - Header filters\n\n## Basic\n\nFilters in the header.\n\n{{"demo": "HeaderFilterGrid.js"}}\n');
write(path.join(grid, 'filtering/HeaderFilterGrid.tsx'), "import { DataGridPremium } from '@mui/x-data-grid-premium';\n\nexport default function HeaderFilterGrid() {\n  return null;\n}\n");

test('inside a mui-x clone, MUI X demos come from its docs source, with features, sub-page sections and plans', () => {
  const list = mui(xClone, '--json', 'demos', 'DataGrid');
  assert.equal(list.status, 0, list.stderr);
  assert.deepEqual(
    list.data.demos.map((d) => [d.name, d.feature, d.plan, d.section]),
    [
      ['QuickFilterGrid', 'filtering', 'pro', 'Quick filter'],
      ['HeaderFilterGrid', 'filtering', 'premium', 'Header filters › Basic'],
      ['SimpleGrid', 'overview', 'community', 'Basic'],
    ],
  );
  assert.match(mui(xClone, 'demos', 'DataGrid').stderr, /demos from the mui-x clone at .* \(MUI X 9\.99\.0\)/);
  assert.match(mui(xClone, 'demos', 'DataGrid', 'QuickFilterGrid').stdout, /export default function QuickFilterGrid/);
  assert.match(mui(xClone, 'demos', 'DataGrid', 'filtering').stdout, /HeaderFilterGrid/);
  assert.match(mui(xClone, 'demos', 'Button').stderr, new RegExp(copy));
});

test('a build that ships its docs gives its own demos, with sections, descriptions and the source', () => {
  const list = mui(project, '--json', 'demos', 'Widget');
  assert.equal(list.status, 0, list.stderr);
  assert.deepEqual(
    list.data.demos.map(({ name, section, description }) => [name, section, description]),
    [
      ['BasicWidget', 'Basic widget', 'A widget shows one thing.'],
      ['JsOnlyWidget', 'Basic widget › Plain JavaScript', 'Some demos only have JavaScript.'],
      ['ResponsiveWidget', 'Responsive', 'A widget declared first and exported after.'],
    ],
  );
  assert.deepEqual(list.data.from, { kind: 'package', version: '9.9.0', path: path.join(project, 'node_modules/@mui/material/docs/material-ui/react-widget.md') });
  assert.match(mui(project, 'demos', 'Widget').stderr, /demos from the docs shipped with @mui\/material 9\.9\.0/);
  assert.match(mui(project, 'demos', 'WidgetItem', 'BasicWidget').stdout, /export default function BasicWidget\(\) \{\n {2}return <Widget \/>;/);
});

test('--js prints a demo the docs wrote in JavaScript, and says so when there is none', () => {
  assert.match(mui(project, 'demos', 'Widget', 'JsOnlyWidget', '--js').stdout, /export default JsOnlyWidget;/);
  const missing = mui(project, 'demos', 'Widget', 'BasicWidget', '--js');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /BasicWidget has no JavaScript version in the docs shipped with @mui\/material 9\.9\.0/);
});

test('inside a material-ui clone, demos come from its docs source, in either page format', () => {
  const legacy = mui(path.join(clone, 'docs'), '--json', 'demos', 'Widget');
  assert.equal(legacy.status, 0, legacy.stderr);
  assert.deepEqual(legacy.data.demos.map((d) => [d.name, d.section, d.description]), [['BasicWidget', 'Basic widget', 'The widget from source.']]);
  assert.equal(legacy.data.from.kind, 'checkout');
  assert.match(mui(clone, 'demos', 'Widget', 'BasicWidget').stdout, /React\.ReactNode/);
  assert.doesNotMatch(mui(clone, 'demos', 'Widget', 'BasicWidget', '--js').stdout, /React\.ReactNode/);
  assert.match(mui(clone, 'demos', 'GadgetItem', 'BasicGadget').stdout, /export default function BasicGadget/);
});

test('a build without shipped docs, or --build cli, falls back to the CLI copy of the docs', () => {
  const plain = mui(older, '--json', 'demos', 'Button');
  assert.equal(plain.data.from.kind, 'copy');
  assert.match(mui(older, 'demos', 'Button').stderr, new RegExp(`${copy} \\(@mui/material 9\\.4\\.0 ships no docs\\)`));
  assert.equal(mui(project, '--json', 'demos', 'Button', '--build', 'cli').data.from.kind, 'copy');
  assert.equal(mui(project, '--json', 'demos', 'Widget', '--build', 'cli').status, 1);
});

test('composing works on the CLI copy only, and says so', () => {
  const composed = mui(project, 'demos', 'Button', 'BasicButtons,OutlinedButtons');
  assert.equal(composed.status, 0, composed.stderr);
  assert.match(composed.stderr, new RegExp(`composing uses ${copy}`));
  const onlyInBuild = mui(project, 'demos', 'Widget', 'BasicWidget,JsOnlyWidget');
  assert.equal(onlyInBuild.status, 1);
  assert.match(onlyInBuild.stderr, new RegExp(`composing uses ${copy}, which has no demos for Widget`));
});

test('a build of the copy version reads the copy for the pages it has, so --js still works', () => {
  const same = path.join(root, 'same');
  write(path.join(same, 'package.json'), '{ "private": true }\n');
  write(path.join(same, 'node_modules/@mui/material/package.json'), JSON.stringify({ name: '@mui/material', version: copyVersion }));
  write(path.join(same, 'node_modules/@mui/material/docs/material-ui/react-widget.md'), WIDGET_PAGE);
  const js = mui(same, 'demos', 'Button', 'BasicButtons', '--js');
  assert.equal(js.status, 0, js.stderr);
  assert.doesNotMatch(js.stdout, /: React\./);
  assert.match(js.stderr, new RegExp(copy));
  assert.equal(mui(same, '--json', 'demos', 'Button').data.from.kind, 'copy');
  assert.equal(mui(same, '--json', 'demos', 'Widget').data.demos[0].name, 'BasicWidget');
});

test('without an installed @mui/material, demos read the CLI copy instead of failing', () => {
  const empty = path.join(root, 'empty');
  fs.mkdirSync(empty, { recursive: true });
  const material = mui(empty, 'demos', 'Button');
  assert.equal(material.status, 0, material.stderr);
  assert.match(material.stderr, new RegExp(`${copy} \\(no @mui/material installed here\\)`));
  assert.equal(mui(empty, 'demos', 'DataGrid').status, 0);
});

test('"mui-cli".build: "checkout" in package.json reads the clone docs like --build checkout', () => {
  write(path.join(clone, 'package.json'), JSON.stringify({ private: true, 'mui-cli': { build: 'checkout' } }));
  try {
    assert.equal(mui(path.join(clone, 'docs'), '--json', 'demos', 'Widget').data.from.kind, 'checkout');
  } finally {
    fs.rmSync(path.join(clone, 'package.json'));
  }
});
