import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BUILDS, inkOnEdges, label, mui, project } from './matrix.mjs';

const cwd = project('build-contract');
const MENU2_DEMO = 'docs/data/material/components/menu2/demos/basic/BasicMenu2.tsx';
fs.writeFileSync(path.join(cwd, 'theme.mjs'), `export default { components: { MuiButton: { styleOverrides: { root: { padding: '9px 21px' } } } } };\n`);

after(() => {
  mui(cwd, ['server', 'stop']);
  fs.rmSync(cwd, { recursive: true, force: true });
});

for (const build of BUILDS) {
  const name = (check) => `${check} [${build.kind}]`;
  if (build.unavailable) {
    test.todo(name(`every check: ${build.unavailable}`));
    continue;
  }
  const annotate = (...args) => mui(cwd, ['--json', 'annotate', ...args, ...build.args]);

  test(name('1. the page loaded this build'), () => {
    const r = annotate('Button');
    assert.equal(r.status, 0, r.out);
    assert.equal(r.data.renderedWith.material, build.material);
  });

  test(name('1. the output names the build'), { todo: 'step 3 (--build)' }, () => {
    assert.equal(annotate('Button').data.build?.kind, build.kind);
  });

  test(name('2. a theme override reaches the component'), () => {
    const r = annotate('Button', '--theme', 'theme.mjs');
    assert.equal(r.status, 0, r.out);
    assert.deepEqual([label(r.data, 'band', 'y', 'padding'), label(r.data, 'band', 'x', 'padding')], ['9px', '21px']);
  });

  test(name('3. slots are found on the live page'), () => {
    const button = annotate('Button');
    assert.deepEqual([label(button.data, 'bound', 'y'), label(button.data, 'band', 'y', 'padding'), label(button.data, 'band', 'x', 'padding')], ['36.5px', '6px', '8px']);
    const chip = annotate('Chip', '--slot', 'deleteIcon');
    assert.equal(chip.status, 0, chip.out);
    assert.equal(label(chip.data, 'bound', 'y'), '22px');
  });

  test(name('4. a popup at the page edge is framed with a margin'), { todo: 'step 2 (scene measurement)' }, async () => {
    const r = annotate('MenuItem');
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(await inkOnEdges(r.data.shot, 8), { top: 0, right: 0, bottom: 0, left: 0 });
  });

  if (build.commit) {
    test(name('4. a label on a neighbouring item is a collision'), { todo: 'step 2 (scene measurement)' }, () => {
      const r = annotate('Menu2Item', '--demo', `https://github.com/mui/material-ui/blob/${build.commit}/${MENU2_DEMO}`);
      assert.equal(r.status, 0, r.out);
      assert.notDeepEqual(r.data.collisions.labelOverComponent, []);
    });
  }

  const recordedSlots = (component) => {
    const r = mui(cwd, ['--json', 'component', component, ...build.args]);
    return new Set(r.data?.rows.map((row) => row.slot));
  };
  if (build.kind === 'cli') {
    test(name('5. the style record lists the component slots'), () => {
      const slots = recordedSlots('Button');
      assert.deepEqual(['endIcon', 'root', 'startIcon'].filter((slot) => slots.has(slot)), ['endIcon', 'root', 'startIcon']);
    });
  }
  if (build.commit) {
    test(name('5. the style record comes from this build'), { todo: 'step 4 (style records per build)' }, () => {
      assert.ok(recordedSlots('Menu2Item').has('root'));
    });
  }

  if (build.commit) {
    test(name('6. a component only this build has renders from its demo'), () => {
      const r = annotate('Menu2Item', '--demo', `https://github.com/mui/material-ui/blob/${build.commit}/${MENU2_DEMO}`);
      assert.equal(r.status, 0, r.out);
      assert.equal(label(r.data, 'bound', 'y'), '36px');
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
}
