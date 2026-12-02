import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demosDir } from '../../src/lib/cache.mjs';
import { withCapture } from '../../src/lib/capture.mjs';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bin/mui.mjs');

test('composed MUI X demos, with data files from sibling folders, render', async () => {
  fs.mkdirSync(demosDir(), { recursive: true });
  const dir = fs.mkdtempSync(path.join(demosDir(), 'compose-x-'));
  const composed = path.join(dir, 'Composed.tsx');
  try {
    execFileSync(process.execPath, [BIN, 'compose', 'charts/lines:LineDataset', 'tree-view/rich-tree-view/editing:LabelEditingAllItems', 'date-pickers/date-picker:BasicDatePicker', 'data-grid/overview:DataGridDemo', '-o', composed], { stdio: 'ignore' });
    assert.deepEqual(fs.readdirSync(dir).sort(), ['Composed.tsx', 'products.ts', 'worldElectricityProduction.ts']);
    const out = await withCapture(
      async (run) => {
        const rendered = await run({ gate: 'render', probeUrl: `/@fs${composed}`, component: 'MuiCheckbox', propsKey: 'base' });
        await run({ gate: 'done' });
        return rendered;
      },
      { demoFile: composed },
    );
    assert.equal(out.error, undefined);
    assert.ok(out.instances > 0, 'the data grid renders its selection checkboxes');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
