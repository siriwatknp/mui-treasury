import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bin/mui.mjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'annotate-'));
const annotate = (...args) => {
  const r = spawnSync(process.execPath, [BIN, '--json', 'annotate', ...args, '--shot', path.join(dir, 'a.png')], { encoding: 'utf8' });
  return { status: r.status, data: r.stdout ? JSON.parse(r.stdout).data : null, shot: fs.existsSync(path.join(dir, 'a.png')) };
};

test('annotate draws the measured size and padding of a component', () => {
  const { status, data, shot } = annotate('Button', '--props', 'size=medium,variant=contained');
  assert.equal(status, 0);
  assert.ok(shot);
  const labels = Object.fromEntries(data.items.map((i) => [`${i.kind === 'band' ? i.tone : 'size'}-${i.measures}`, i.label]));
  assert.deepEqual(labels, { 'size-y': '36.5px', 'padding-y': '6px', 'padding-x': '16px' }, 'no width by default');
  assert.deepEqual(data.items.map((i) => i.gutter).sort(), ['left', 'right', 'top'], 'three labels on three sides, none crossing the component');
  assert.deepEqual(data.collisions, { labelOverLabel: [], labelOverComponent: [] });
});

test('gap and icon appear when the component has them; a shared side ladders outward', () => {
  const { data } = annotate('Alert');
  assert.deepEqual(data.items.filter((i) => i.gutter === 'top').map((i) => [i.label, i.rung]), [['16px', 0], ['22px', 1]]);
  assert.ok(data.items.some((i) => i.tone === 'gap' && i.label === '12px'));
  assert.ok(data.items.some((i) => i.icon && i.label === '22px'));
});

test('margin is drawn by default when the component styles a margin, and on request with --aspects', () => {
  const margins = (data) => data.items.filter((i) => i.tone === 'margin').map((i) => `${i.measures}=${i.label}`);
  const middle = annotate('Divider', '--props', 'variant=middle');
  assert.equal(middle.status, 0);
  assert.deepEqual(margins(middle.data), ['x=16px']);
  assert.deepEqual(margins(annotate('Divider', '--props', 'variant=middle', '--aspects', 'height').data), []);
  assert.deepEqual(margins(annotate('Divider', '--props', 'variant=middle', '--aspects', 'height,margin').data), ['x=16px']);
  assert.deepEqual(margins(annotate('DialogTitle', '--props', 'gutterBottom=true').data), ['y=7px'], 'a margin the component inherits from Typography counts');
});

test('labels name the theme tokens the CSS uses; values without one, and variables a component sets itself, stay px', () => {
  const fixture = (name) => path.resolve(BIN, `../../test/fixtures/${name}`);
  const labelsOf = (data) => Object.fromEntries(data.items.map((i) => [`${i.kind === 'band' ? i.tone : i.icon ? 'icon' : 'size'}-${i.measures}`, i.label]));
  const labels = (...args) => labelsOf(annotate(...args).data);
  const density = annotate('IconButton', '--theme', fixture('density.theme.ts'));
  assert.deepEqual(labelsOf(density.data), { 'size-y': 'touchTarget (32px)', 'padding-y': '(touchTarget - 24px) / 2 (4px)', 'padding-x': 'xxSmall (4px)', 'icon-y': '24px' });
  assert.deepEqual(density.data.collisions, { labelOverLabel: [], labelOverComponent: [] }, 'a long label on a side pushes the next one past it');
  assert.equal(labels('Toolbar', '--aspects', 'padding', '--theme', fixture('cssVariables.theme.ts'))['padding-x'], '3 * spacing (24px)');
  assert.equal(labels('DataGrid', '--slot', 'cell', '--aspects', 'height')['size-y'], '52px', 'the grid sets --height on the cell itself');
});

test('--strict exits 1 when routes force labels onto each other', () => {
  const routes = path.join(dir, 'routes.json');
  fs.writeFileSync(routes, JSON.stringify({ 'padding-block': { gutter: 'right' }, height: { gutter: 'right' } }));
  const loose = annotate('Button', '--props', 'size=medium', '--routes', routes);
  assert.equal(loose.status, 0);
  assert.ok(loose.data.collisions.labelOverLabel.length > 0);
  assert.equal(annotate('Button', '--props', 'size=medium', '--routes', routes, '--strict').status, 1);
});

test('default placement fills every empty side before any side takes a second label', async () => {
  const { variants: matrix } = await import('../fixtures/variants.mjs');
  const problems = [];
  for (const [component, keys] of Object.entries(matrix)) {
    const props = keys[0];
    const { status, data } = annotate(component.replace(/^Mui/, ''), ...(props === 'base' ? [] : ['--props', props]));
    // a closed tooltip is not on the page: annotate says so instead of drawing nothing
    if (component === 'MuiTooltip') {
      assert.equal(status, 1);
      continue;
    }
    const count = { top: 0, right: 0, bottom: 0, left: 0 };
    data.items.forEach((i) => {
      count[i.gutter] += 1;
    });
    const doubled = Object.entries(count).filter(([, n]) => n > 1).map(([side]) => side);
    const empty = Object.entries(count).filter(([, n]) => n === 0).map(([side]) => side);
    const heightCanUse = data.items.some((i) => i.kind === 'bound' && !i.icon) ? ['left', 'right'] : [];
    const avoidable = doubled.length && empty.some((side) => data.items.some((i) => i.gutter && (i.kind !== 'bound' || i.icon || heightCanUse.includes(side))));
    if (avoidable) {
      problems.push(`${component} [${props}]: ${doubled.join(', ')} doubled while ${empty.join(', ')} empty`);
    }
    for (const side of doubled) {
      const rungs = data.items.filter((i) => i.gutter === side).map((i) => i.rung);
      if (new Set(rungs).size !== rungs.length) {
        problems.push(`${component} [${props}]: labels sharing the ${side} side are on the same rung ${JSON.stringify(rungs)}`);
      }
    }
    if (data.collisions.labelOverLabel.length) {
      problems.push(`${component} [${props}]: labels collide ${JSON.stringify(data.collisions.labelOverLabel)}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('MUI X Data Grid: every slot a density theme sets draws on a real grid render, popups opened', () => {
  const expected = {
    cell: ['padding', 'height'],
    columnHeader: ['padding', 'height'],
    columnHeaderTitleContainer: ['gap'],
    toolbar: ['padding', 'gap'],
    menuList: ['padding'],
    panelContent: ['height'],
    footerContainer: ['height'],
  };
  for (const [slot, aspects] of Object.entries(expected)) {
    const { status, data, shot } = annotate('DataGrid', '--slot', slot, '--aspects', aspects.join(','));
    assert.equal(status, 0, slot);
    assert.ok(shot, slot);
    const drawn = new Set(data.items.map((i) => (i.kind === 'band' ? i.tone : 'height')));
    assert.deepEqual(aspects.filter((a) => !drawn.has(a)), [], `${slot}: something not drawn`);
    assert.deepEqual(data.collisions, { labelOverLabel: [], labelOverComponent: [] }, slot);
  }
});

test('a popup from an earlier render on the same page is not the next render\'s match', () => {
  const height = () => annotate('DataGrid', '--slot', 'menuList', '--aspects', 'height').data.items.map((i) => i.label);
  const first = height();
  assert.equal(first.length, 1);
  assert.deepEqual(height(), first);
});

test('MUI X Data Grid: the theme reaches the grid (styleOverrides.cell)', () => {
  const padding = (...args) => annotate('DataGrid', '--slot', 'cell', '--aspects', 'padding', ...args).data.items.find((i) => i.measures === 'x').label;
  assert.equal(padding(), '10px');
  assert.equal(padding('--theme', path.resolve(BIN, '../../test/fixtures/grid.theme.ts')), '24px');
});

test('MUI X: every slot of every theme key draws on a render that shows it, or says why it cannot', async () => {
  const { drawSlot } = await import('../../src/commands/annotate.run.mjs');
  const { loadXRenders, slotsOf } = await import('../../src/lib/renders.mjs');
  const { withCapture } = await import('../../src/lib/capture.mjs');
  const { X_STYLED, xStyledProducts } = await import('../../src/lib/xStyled.mjs');
  const failed = [];
  const drawn = {};
  await withCapture(async (runCapture, helpers) => {
    for (const product of xStyledProducts()) {
      for (const component of X_STYLED[product].keys) {
        const unreachable = loadXRenders(product).components[component]?.unreachable ?? {};
        for (const slot of (await slotsOf(component)).filter((s) => !unreachable[s])) {
          // a clean page per slot, as each `mui annotate` call gets
          await helpers.clear();
          const { out } = await drawSlot(runCapture, helpers, { component, slot, aspects: ['height', 'width'] });
          if (out.absent || !out.items.length) {
            failed.push(`${component} ${slot}: ${out.absent ?? 'nothing drawn'}`);
          }
          drawn[product] = (drawn[product] ?? 0) + 1;
        }
      }
    }
  });
  assert.deepEqual(failed, []);
  assert.ok(drawn['data-grid'] >= 192 && drawn['tree-view'] >= 9 && drawn['date-pickers'] >= 102 && drawn.charts >= 35, JSON.stringify(drawn));
});
