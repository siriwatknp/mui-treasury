import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtWith } from '../src/lib/data.mjs';

const BIN = path.resolve(fileURLToPath(import.meta.url), '../../bin/mui.mjs');
const { version } = JSON.parse(fs.readFileSync(path.resolve(BIN, '../../package.json'), 'utf8'));

test('--version reports the CLI version and data build', () => {
  const out = execFileSync(process.execPath, [BIN, '--version'], { encoding: 'utf8' });
  assert.equal(out.trim(), `${version} (data built with ${JSON.stringify(builtWith())})`);
});
