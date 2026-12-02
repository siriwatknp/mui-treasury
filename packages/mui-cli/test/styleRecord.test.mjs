import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliMaterial } from '../src/lib/build.mjs';
import { extract } from '../src/lib/styleRecord.mjs';

const MATERIAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/material');
const shipped = (file) => JSON.parse(fs.readFileSync(path.join(MATERIAL, file), 'utf8'));

test('recording the CLI copy at run time gives the shipped record', async () => {
  const recorded = await extract(cliMaterial());
  const valueOf = (rows) => new Map(rows.map((row) => [row.id, JSON.stringify(row.value)]));
  assert.deepEqual(valueOf(recorded.rows), valueOf(shipped('seams.json').rows));
  assert.deepEqual(recorded.graph, shipped('graph.json').graph);
});
