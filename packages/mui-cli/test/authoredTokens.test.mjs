import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimText, tokenText, winningDeclarations } from '../src/lib/authoredTokens.mjs';

const text = (value, resolve) => tokenText(value, resolve).text;

test('tokenText: token names, fallbacks and calc() dropped, units and numbers kept', () => {
  assert.deepEqual(tokenText('calc(var(--density-touchTarget, 32px) + var(--density-spacing-xxSmall))'), { text: 'touchTarget + xxSmall', tokens: ['touchTarget', 'xxSmall'] });
  assert.equal(text('var(--density-iconSize, calc(1em + 2px))'), 'iconSize');
  assert.equal(text('calc((var(--density-touchTarget) - 1lh) / 2)'), '(touchTarget - 1lh) / 2');
  assert.equal(text('calc(2 * var(--mui-spacing, 8px))'), '2 * spacing');
  assert.equal(text('max(var(--density-spacing-xSmall), 4px)'), 'max(xSmall, 4px)');
  assert.deepEqual(tokenText('8px'), { text: '8px', tokens: [] });
});

test('tokenText: a resolved variable becomes its own expression, grouped inside a larger one; an unset private one, its fallback', () => {
  const restY = (name) => (name === '--_restY' ? { text: '(touchTarget - 1lh) / 2', tokens: ['touchTarget'] } : null);
  assert.equal(text('var(--_restY)', restY), '(touchTarget - 1lh) / 2');
  assert.deepEqual(tokenText('calc(var(--_restY) + var(--density-spacing-xxSmall))', restY), { text: '((touchTarget - 1lh) / 2) + xxSmall', tokens: ['touchTarget', 'xxSmall'] });
  assert.equal(text('var(--_unset, var(--density-spacing-small))', restY), 'small');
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

test('claimText: a variable set on the root is a token; one the component sets is replaced by its value; plain values get no text', () => {
  const levels = [
    new Map([['height', 'var(--height)'], ['padding-top', 'calc(2 * var(--mui-spacing))'], ['padding-bottom', '8px'], ['padding-left', 'var(--_restX)']]),
    new Map([['--height', '52px'], ['--_restX', 'calc(var(--density-touchTarget) / 4)']]),
    new Map([['--mui-spacing', '8px'], ['--density-touchTarget', '32px']]),
  ];
  const styles = { levels, computed: { 'box-sizing': 'border-box' } };
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, styles), undefined, '--height is the component\'s own: 52px names no token');
  assert.deepEqual(claimText({ aspect: 'padding', axis: 'block' }, styles), { top: '2 * spacing' });
  assert.deepEqual(claimText({ aspect: 'padding', axis: 'inline' }, styles), { left: 'touchTarget / 4' });
});

test('claimText: a variable set nowhere gives way to its fallback, as in the browser', () => {
  const own = new Map([['min-height', 'var(--Button-height, calc(5 * var(--mui-spacing)))'], ['height', 'var(--Button-height)']]);
  const root = new Map([['--mui-spacing', '8px']]);
  const computed = { 'min-height': '40px', height: '40px', 'box-sizing': 'border-box' };
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels: [own, root], computed }), '5 * spacing');
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels: [own, root], computed: { ...computed, 'min-height': '0px' } }), undefined, 'no fallback, no token');
});

test('claimText: size names the CSS only when it is the measured box', () => {
  const levels = [new Map([['height', 'var(--density-touchTarget)'], ['min-height', 'var(--density-spacing-large)']]), new Map([['--density-touchTarget', '32px'], ['--density-spacing-large', '24px']])];
  const box = { 'padding-top': '4px', 'padding-bottom': '4px', 'min-height': '24px', height: '32px' };
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels, computed: { ...box, 'box-sizing': 'border-box' } }), 'touchTarget');
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels, computed: { ...box, 'box-sizing': 'content-box' } }), undefined, 'padding adds to a content-box height');
  assert.equal(claimText({ aspect: 'size', axis: 'block' }, { levels, computed: { ...box, 'box-sizing': 'border-box', 'min-height': '32px' } }), 'large', 'a min-height that sets the height');
});

test('claimText: an icon of 1em reads the font-size it inherits', () => {
  const levels = [new Map([['height', '1em'], ['font-size', 'inherit']]), new Map(), new Map([['font-size', 'var(--density-iconSize, 20px)']]), new Map([['--density-iconSize', '20px']])];
  assert.equal(claimText({ aspect: 'icon' }, { levels, computed: {} }), 'iconSize');
});
