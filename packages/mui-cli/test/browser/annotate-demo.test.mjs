import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bin/mui.mjs');
const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'annotate-demo-')));
const mui = (...args) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: project, encoding: 'utf8', timeout: 240000, env: { ...process.env, XDG_CACHE_HOME: path.join(project, 'cache') } });
  return { ...r, out: r.stdout + r.stderr };
};
const measured = (out, what) => out.match(new RegExp(`${what}\\s+(\\S+)`))?.[1];
const writeFile = (name, text) => fs.writeFileSync(path.join(project, name), text);

after(() => {
  mui('server', 'stop');
  fs.rmSync(project, { recursive: true, force: true });
});

test('--demo draws the component inside a local demo, under the theme', () => {
  writeFile(
    'Toolbar.tsx',
    `import * as React from 'react';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';

export default function Toolbar() {
  return (
    <Stack direction="row" spacing={2}>
      <Button variant="contained">Save</Button>
      <Button variant="outlined">Cancel</Button>
    </Stack>
  );
}
`,
  );
  writeFile('theme.mjs', `export default { components: { MuiButton: { styleOverrides: { root: { padding: '9px 21px' } } } } };\n`);
  const r = mui('annotate', 'Button', '--demo', 'Toolbar.tsx', '--theme', 'theme.mjs');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /in Toolbar\.tsx/);
  assert.equal(measured(r.out, 'padding top/bottom'), '9px');
  assert.equal(measured(r.out, 'padding left/right'), '21px');
});

test('a demo wider than the page is measured at the width it is pictured at', () => {
  writeFile(
    'WideDemo.tsx',
    `import * as React from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';

export default function WideDemo() {
  return (
    <Box sx={{ width: 1300, display: 'flex', justifyContent: { xs: 'flex-end', lg: 'flex-start' } }}>
      <Button variant="outlined">Save</Button>
    </Box>
  );
}
`,
  );
  writeFile('wide-theme.mjs', `export default { components: { MuiButton: { styleOverrides: { root: ({ theme }) => ({ padding: '4px 4px', [theme.breakpoints.up('lg')]: { padding: '12px 12px' } }) } } } };\n`);
  const r = mui('annotate', 'Button', '--demo', 'WideDemo.tsx', '--theme', 'wide-theme.mjs');
  assert.equal(r.status, 0, r.out);
  assert.equal(measured(r.out, 'padding top/bottom'), '12px');
});

test('a component only a PR build has renders from the PR demo link, menu opened, theme applied', () => {
  const link = 'https://github.com/mui/material-ui/blob/4a3b079/docs/data/material/components/menu2/demos/basic/BasicMenu2.tsx';
  assert.match(mui('annotate', 'Menu2Item').out, /pass --demo/);

  writeFile('menu2-theme.mjs', `export default { components: { MuiMenu2Item: { styleOverrides: { root: { padding: '11px 20px' } } } } };\n`);
  const r = mui('annotate', 'Unstable_Menu2Item', '--demo', link, '--theme', 'menu2-theme.mjs');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /rendering @mui\/material 10\.0\.0-alpha\.0/);
  assert.equal(measured(r.out, 'padding top/bottom'), '11px');
  assert.equal(measured(r.out, 'padding left/right'), '20px');
  assert.ok(fs.existsSync(path.join(project, 'annotate-Menu2Item@4a3b079.png')));
});
