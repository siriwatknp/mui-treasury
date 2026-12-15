import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimText, tokenText, winningDeclarations } from '../src/lib/authoredTokens.mjs';

test('tokenText: token names, fallbacks and calc() dropped, units and numbers kept', () => {
  assert.equal(tokenText('calc(var(--density-touchTarget, 32px) + var(--density-spacing-xxSmall))'), 'touchTarget + xxSmall');
  assert.equal(tokenText('var(--density-spacing-xSmall, 8px)'), 'xSmall');
  assert.equal(tokenText('var(--density-iconSize, calc(1em + 2px))'), 'iconSize');
  assert.equal(tokenText('calc((var(--density-touchTarget) - 1lh) / 2)'), '(touchTarget - 1lh) / 2');
  assert.equal(tokenText('calc(2 * var(--mui-spacing, 8px))'), '2 * spacing');
  assert.equal(tokenText('max(var(--density-spacing-xSmall), 4px)'), 'max(xSmall, 4px)');
  assert.equal(tokenText('8px'), '8px');
});

test('tokenText: a private variable becomes its own expression, grouped inside a larger one; unset, its fallback', () => {
  const restY = (name) => (name === '--_restY' ? '(touchTarget - 1lh) / 2' : null);
  assert.equal(tokenText('var(--_restY)', restY), '(touchTarget - 1lh) / 2');
  assert.equal(tokenText('calc(var(--_restY) + var(--density-spacing-xxSmall))', restY), '((touchTarget - 1lh) / 2) + xxSmall');
  assert.equal(tokenText('var(--_unset, var(--density-spacing-small))', restY), 'small');
});

test('winningDeclarations: later wins, !important holds, var() shorthands split per side', () => {
  const won = winningDeclarations([
    { name: 'padding', value: 'var(--a) var(--b)', important: false },
    { name: 'padding-top', value: '', important: false },
    { name: 'padding-left', value: '9px !important', important: true },
    { name: 'padding-left', value: '7px', important: false },
    { name: 'padding-block-end', value: '3px', important: false },
    { name: 'gap', value: 'var(--r)', important: false },
  ]);
  assert.deepEqual(Object.fromEntries(won), {
    'padding-top': 'var(--a)',
    'padding-right': 'var(--b)',
    'padding-bottom': '3px',
    'padding-left': '9px',
    'row-gap': 'var(--r)',
    'column-gap': 'var(--r)',
  });
});

test('claimText: per-side padding with a private variable set on an ancestor', () => {
  const levels = [
    new Map([['padding-top', 'var(--_restY)'], ['padding-bottom', 'var(--_restY)'], ['padding-left', '8px'], ['padding-right', 'auto']]),
    new Map([['--_restY', 'calc((var(--density-touchTarget) - 1lh) / 2)']]),
  ];
  assert.deepEqual(claimText({ aspect: 'padding', axis: 'block' }, { levels, computed: {} }), { top: '(touchTarget - 1lh) / 2', bottom: '(touchTarget - 1lh) / 2', left: '8px' });
});

test('claimText: size names the CSS only when it is the measured box', () => {
  const levels = [new Map([['height', 'var(--density-touchTarget)'], ['min-height', 'var(--density-spacing-large)']])];
  const box = { 'padding-top': '4px', 'padding-bottom': '4px', 'min-height': '24px', height: '32px' };
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels, computed: { ...box, 'box-sizing': 'border-box' } }), 'touchTarget');
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels, computed: { ...box, 'box-sizing': 'content-box' } }), undefined, 'padding adds to a content-box height');
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels, computed: { ...box, 'box-sizing': 'border-box', 'min-height': '32px' } }), 'large', 'a min-height that sets the height');
});

test('claimText: an icon of 1em reads the font-size it inherits', () => {
  const levels = [new Map([['height', '1em'], ['font-size', 'inherit']]), new Map(), new Map([['font-size', 'var(--density-iconSize, 20px)']])];
  assert.equal(claimText({ aspect: 'icon' }, { levels, computed: {} }), 'iconSize');
});
