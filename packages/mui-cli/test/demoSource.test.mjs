import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { parseDemo } from '../src/lib/demoSource.mjs';

const PR_DEMO = 'docs/data/material/components/menu2/demos/basic/BasicMenu2.tsx';

test('a local file resolves from the working directory', () => {
  assert.deepEqual(parseDemo('demos/Menu.tsx', '/project'), { file: path.resolve('/project', 'demos/Menu.tsx'), label: 'Menu.tsx' });
});

test('a material-ui link pinned to a commit downloads raw and implies that commit\'s PR build', () => {
  const demo = parseDemo(`https://github.com/mui/material-ui/blob/4a3b079/${PR_DEMO}#L5`);
  assert.equal(demo.url, `https://raw.githubusercontent.com/mui/material-ui/4a3b079/${PR_DEMO}`);
  assert.equal(demo.label, 'BasicMenu2.tsx');
  assert.equal(demo.impliedPkgVersion, 'https://pkg.pr.new/mui/material-ui/@mui/material@4a3b079');
  assert.equal(parseDemo(`https://raw.githubusercontent.com/mui/material-ui/4a3b079/${PR_DEMO}`).impliedPkgVersion, demo.impliedPkgVersion);
});

test('a branch link or another repo implies no build', () => {
  const branch = parseDemo(`https://github.com/mui/material-ui/blob/master/${PR_DEMO}`);
  assert.equal(branch.pinned, false);
  assert.equal(branch.impliedPkgVersion, null);
  assert.equal(parseDemo(`https://github.com/someone/fork/blob/4a3b079/${PR_DEMO}`).impliedPkgVersion, null);
});

test('anything that is not a module file or a GitHub file link is refused', () => {
  for (const input of ['Menu.md', 'https://example.com/Menu.tsx', `https://github.com/mui/material-ui/tree/4a3b079/docs`]) {
    assert.throws(() => parseDemo(input), /--demo takes/, input);
  }
});
