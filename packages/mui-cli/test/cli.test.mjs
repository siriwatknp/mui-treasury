import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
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

const mui = (args, experimental) => {
  const env = { ...process.env };
  delete env.MUI_CLI_EXPERIMENTAL;
  return spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env: experimental ? { ...env, MUI_CLI_EXPERIMENTAL: '1' } : env });
};
const listed = (help) => [...help.split('Commands:')[1].matchAll(/^ {2}([a-z-]+)/gm)].map((m) => m[1]);

test('without MUI_CLI_EXPERIMENTAL only the public commands exist', () => {
  assert.deepEqual(listed(mui(['--help']).stdout), ['doctor', 'demos', 'install', 'annotate', 'help']);
  for (const args of [['verify', 'Button'], ['--json', 'verify'], ['help', 'verify']]) {
    const held = mui(args);
    assert.equal(held.status, 1, args.join(' '));
    assert.match(held.stderr, /`mui verify` is experimental: set MUI_CLI_EXPERIMENTAL=1/);
  }
  const shorthand = mui(['Button']);
  assert.equal(shorthand.status, 1);
  assert.match(shorthand.stderr, /short for the experimental `mui component Button`.*try `mui demos Button`/);
});

test('MUI_CLI_EXPERIMENTAL=1 adds the experimental commands', () => {
  const commands = listed(mui(['--help'], true).stdout);
  for (const name of ['verify', 'diff', 'recommend', 'component', 'search', 'showcase', 'compile-theme', 'wizard', 'server']) {
    assert.ok(commands.includes(name), name);
  }
  assert.ok(!commands.includes('compose'), 'compose lives in demos now');
});
