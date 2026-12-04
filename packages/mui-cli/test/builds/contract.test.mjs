import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { label, project } from '../helpers/cli.mjs';
import { BUILDS, mui } from './matrix.mjs';

const scratch = project('build-contract');
const folders = [...new Set([scratch, ...BUILDS.map((build) => build.cwd).filter(Boolean)])];
const THEME = path.join(scratch, 'theme.mjs');
const ONTO_ITEMS = path.join(scratch, 'onto-items.json');
fs.writeFileSync(THEME, `export default { components: { MuiButton: { styleOverrides: { root: { padding: '9px 21px' } } } } };\n`);
fs.writeFileSync(ONTO_ITEMS, JSON.stringify({ 'padding-inline': { gutter: 'bottom', out: -3 } }));
let shots = 0;
const started = Date.now();
const changedSince = (root) =>
  fs
    .readdirSync(root, { recursive: true })
    .filter((file) => file !== '.git' && !file.startsWith('.git/') && fs.lstatSync(path.join(root, file)).mtimeMs > started);

after(() => {
  folders.forEach((folder) => mui(folder, ['server', 'stop']));
  fs.rmSync(scratch, { recursive: true, force: true });
});

const SOURCE_EDITS = {
  'checkout-material': {
    file: 'packages/mui-material/src/Button/Button.js',
    from: "padding: '6px 8px'",
    to: "padding: '6px 18px'",
    args: ['Button'],
    read: (data) => label(data, 'band', 'x', 'padding'),
    before: '8px',
    after: '18px',
  },
  'checkout-x': {
    file: 'packages/x-tree-view/src/TreeItem/TreeItem.tsx',
    from: 'padding: theme.spacing(0.5, 1)',
    to: 'padding: theme.spacing(1.5, 1)',
    args: ['TreeItem', '--slot', 'content'],
    read: (data) => label(data, 'band', 'y', 'padding'),
    before: '4px',
    after: '12px',
  },
};

const once = (fn) => {
  let result;
  return () => (result ??= fn());
};

async function inkOnEdges(file, cssMargin) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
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
        const inked = (x0, x1, y0, y1) => {
          const { data } = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
          let count = 0;
          for (let i = 0; i < data.length; i += 4) {
            count += Number(data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245);
          }
          return count;
        };
        const { width: w, height: h } = img;
        return { top: inked(0, w, 0, band), right: inked(w - band, w, 0, h), bottom: inked(0, w, h - band, h), left: inked(0, band, 0, h) };
      },
      { src: `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`, band: cssMargin * 2 },
    );
  } finally {
    await browser.close();
  }
}

for (const build of BUILDS) {
  const name = (check) => `${check} [${build.kind}]`;
  if (build.unavailable) {
    test.todo(name(`every check: ${build.unavailable}`));
    continue;
  }
  const cwd = build.cwd ?? scratch;
  const annotate = (...args) => mui(cwd, ['--json', 'annotate', ...args, ...build.args, '--shot', path.join(scratch, `${build.kind}-${(shots += 1)}.png`)]);
  const button = once(() => annotate('Button'));

  test(name('1. the page loaded this build'), () => {
    assert.equal(button().status, 0, button().out);
    assert.equal(button().data.renderedWith.material, build.material);
  });

  test(name('1. the output names the build'), () => {
    const named = button().data.build;
    assert.equal(named?.kind, build.buildKind ?? build.kind);
    assert.equal(named.version, build.material);
    assert.equal(JSON.parse(fs.readFileSync(path.join(named.path, 'package.json'), 'utf8')).version, build.material);
    assert.ok(build.loadedFrom(named.path), named.path);
  });

  test(name('2. a theme override reaches the component'), () => {
    const r = annotate('Button', '--theme', THEME);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual([label(r.data, 'band', 'y', 'padding'), label(r.data, 'band', 'x', 'padding')], ['9px', '21px']);
  });

  test(name('3. slots are found on the live page'), () => {
    assert.deepEqual([label(button().data, 'bound', 'y'), label(button().data, 'band', 'y', 'padding'), label(button().data, 'band', 'x', 'padding')], ['36.5px', '6px', '8px']);
    const chip = annotate('Chip', '--slot', 'deleteIcon');
    assert.equal(chip.status, 0, chip.out);
    assert.equal(label(chip.data, 'bound', 'y'), '22px');
  });

  test(name('4. a popup at the page edge is framed with a margin'), async () => {
    const r = annotate('MenuItem');
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(await inkOnEdges(r.data.shot, 8), { top: 0, right: 0, bottom: 0, left: 0 });
  });

  const recordedSlots = (component, ...args) => new Set(mui(cwd, ['--json', 'component', component, ...args]).data?.rows.map((row) => row.slot));
  if (build.shippedRecord) {
    test(name('5. the style record lists the component slots'), () => {
      const slots = recordedSlots('Button');
      assert.ok(['endIcon', 'root', 'startIcon'].every((slot) => slots.has(slot)), [...slots].join(', '));
      assert.equal(recordedSlots('Menu2Item').size, 0);
    });
  }

  if (build.menu2Demo) {
    const menu2 = once(() => annotate('Menu2Item', '--demo', build.menu2Demo));

    test(name('4. labels go around neighbouring items, and one pinned onto them is a collision'), () => {
      assert.equal(menu2().status, 0, menu2().out);
      assert.deepEqual(menu2().data.collisions.labelOverComponent, []);
      const pinned = annotate('Menu2Item', '--demo', build.menu2Demo, '--routes', ONTO_ITEMS);
      assert.equal(pinned.status, 0, pinned.out);
      assert.deepEqual(pinned.data.collisions.labelOverComponent, ['16px']);
    });

    test(name('5. the style record comes from this build'), () => {
      assert.ok(recordedSlots('Menu2Item', ...build.args).has('root'));
    });

    test(name('6. a component only this build has renders from its demo'), () => {
      assert.equal(menu2().status, 0, menu2().out);
      assert.equal(label(menu2().data, 'bound', 'y'), '36px');
      const bare = annotate('Menu2Item');
      assert.equal(bare.status, 1);
      assert.match(bare.out, /pass --demo/);
    });
  } else {
    test(name('6. a component this build lacks asks for a demo'), () => {
      const r = annotate('Menu2Item');
      assert.equal(r.status, 1);
      assert.match(r.out, /unknown component: Menu2Item .*pass --demo/);
    });
  }

  test.todo(name('7. a stale recipe fails loudly: no build in the matrix has one yet, needs a fixture'));

  if (build.recordsFromSource && !build.unavailable) {
    test(name('5. the style record is recorded from the checkout source'), () => {
      const valuesOf = (r) => r.data.rows.map((row) => `${row.slot}|${JSON.stringify(row.selector)}|${row.prop}|${JSON.stringify(row.value)}`).sort();
      const fromSource = mui(cwd, ['--json', 'component', 'Button', '--all']);
      assert.doesNotMatch(fromSource.stderr, /could not record/);
      assert.deepEqual(valuesOf(fromSource), valuesOf(mui(scratch, ['--json', 'component', 'Button', '--all'])));
    });
  }

  if (build.checkout) {
    test(name('a source edit shows in the next run, and its revert in the one after'), () => {
      const edit = SOURCE_EDITS[build.kind];
      const file = path.join(build.checkout, edit.file);
      const original = fs.readFileSync(file, 'utf8');
      const { atime, mtime } = fs.statSync(file);
      const shot = path.join(scratch, `${build.kind}-source-edit.png`);
      const measured = (warm = true) => {
        const r = mui(cwd, ['--json', 'annotate', ...edit.args, ...build.args, '--shot', shot], { inProcess: false });
        assert.equal(r.status, 0, r.out);
        if (warm) {
          assert.match(r.stderr, /render server warm/);
        }
        return edit.read(r.data);
      };
      const seen = [measured(false)];
      try {
        for (let round = 0; round < 3; round += 1) {
          fs.writeFileSync(file, original.replace(edit.from, edit.to));
          seen.push(measured());
          fs.writeFileSync(file, original);
          seen.push(measured());
        }
      } finally {
        fs.writeFileSync(file, original);
        fs.utimesSync(file, atime, mtime);
      }
      assert.deepEqual(seen, [edit.before, ...Array(3).fill([edit.after, edit.before]).flat()]);
    });

    test(name('nothing is written into the checkout'), () => {
      assert.equal(execFileSync('git', ['-C', build.checkout, 'status', '--porcelain'], { encoding: 'utf8' }), '');
      assert.deepEqual(changedSince(build.checkout), []);
    });
  }
}
