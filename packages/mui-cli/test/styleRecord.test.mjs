import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliMaterial } from '../src/lib/build.mjs';
import { loadSeams } from '../src/lib/seams.mjs';
import { extract, recordFor, selectBuild } from '../src/lib/styleRecord.mjs';

const MATERIAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/material');
const shipped = (file) => JSON.parse(fs.readFileSync(path.join(MATERIAL, file), 'utf8'));

test('recording the CLI copy at run time gives the shipped record', async () => {
  const recorded = await extract(cliMaterial());
  const valueOf = (rows) => new Map(rows.map((row) => [row.id, JSON.stringify(row.value)]));
  assert.deepEqual(valueOf(recorded.rows), valueOf(shipped('seams.json').rows));
  assert.deepEqual(recorded.graph, shipped('graph.json').graph);
});

test('a build whose style record cannot be recorded falls back to the shipped record', async (t) => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'record-fallback-')));
  fs.writeFileSync(path.join(project, 'package.json'), '{ "private": true }');
  fs.mkdirSync(path.join(project, 'node_modules/@mui/material'), { recursive: true });
  fs.writeFileSync(path.join(project, 'node_modules/@mui/material/package.json'), JSON.stringify({ name: '@mui/material', version: '7.0.0' }));
  const before = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = path.join(project, 'cache');
  t.after(() => {
    if (before === undefined) {
      delete process.env.XDG_CACHE_HOME;
    } else {
      process.env.XDG_CACHE_HOME = before;
    }
  });
  const build = await selectBuild({ cwd: project });
  assert.equal(build.kind, 'project');
  assert.equal(loadSeams().$source.mui, shipped('seams.json').$source.mui);
});

test('a build none of whose components load says why, instead of blaming a moved file', async () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'record-unloadable-')));
  const material = path.join(project, 'node_modules/@mui/material');
  fs.mkdirSync(path.join(material, 'Button'), { recursive: true });
  fs.writeFileSync(path.join(material, 'package.json'), JSON.stringify({ name: '@mui/material', version: '9.0.0' }));
  fs.writeFileSync(path.join(material, 'Button/index.mjs'), "import 'a-package-this-build-lacks';\nexport default null;\n");
  await assert.rejects(extract(project), /1 of 1 components failed to load.*a-package-this-build-lacks/);
});

test('the CLI copy reads the shipped record only while it is the version that record describes', async (t) => {
  const xdg = fs.mkdtempSync(path.join(os.tmpdir(), 'record-cli-copy-'));
  const before = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = xdg;
  t.after(() => {
    if (before === undefined) {
      delete process.env.XDG_CACHE_HOME;
    } else {
      process.env.XDG_CACHE_HOME = before;
    }
  });
  const shippedBuild = { kind: 'cli', version: shipped('graph.json').$source.mui, path: cliMaterial() };
  assert.equal(await recordFor(shippedBuild), null);
  const installedBeside = await recordFor({ ...shippedBuild, kind: 'project', version: '9.3.0' });
  assert.ok(fs.existsSync(path.join(installedBeside, 'graph.json')), installedBeside);
});
